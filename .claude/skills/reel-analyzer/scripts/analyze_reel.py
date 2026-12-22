#!/usr/bin/env python3
"""Measure one short-form video (reel, TikTok, Short) so its style can be studied.

Usage:
  python3 analyze_reel.py VIDEO --out DIR [--ocr-langs eng+deu+ara] [--no-transcript]

Writes into DIR:
  report.json      every measurement (numbers only come from here)
  hook_sheet.jpg   the first 3 seconds as 6 frames (0, 0.5, 1, 1.5, 2, 3 s)
  shots_sheet.jpg  one frame from the middle of each shot, labelled with its start time
  summary.md       a readable summary of report.json

Needs ffmpeg/ffprobe, OpenCV, numpy, Pillow, tesseract. Transcription uses
faster-whisper when its model can be loaded; otherwise it is skipped and the
report says so (never guessed).
"""
import argparse, json, os, re, subprocess, sys, shutil
import numpy as np
import cv2
from PIL import Image, ImageDraw


def run(cmd):
    return subprocess.run(cmd, capture_output=True, text=True)


def probe(path):
    r = run(["ffprobe", "-v", "error", "-print_format", "json", "-show_streams", "-show_format", path])
    if r.returncode != 0:
        sys.exit(f"ffprobe could not read {path}: {r.stderr.strip()}")
    info = json.loads(r.stdout)
    v = next((s for s in info["streams"] if s["codec_type"] == "video"), None)
    a = next((s for s in info["streams"] if s["codec_type"] == "audio"), None)
    if v is None:
        sys.exit("No video stream found.")
    num, den = (v.get("avg_frame_rate") or "0/1").split("/")
    fps = float(num) / float(den) if float(den) else 0.0
    w, h = int(v["width"]), int(v["height"])
    rot = 0
    for sd in v.get("side_data_list", []) or []:
        if "rotation" in sd:
            rot = int(sd["rotation"])
    if abs(rot) in (90, 270):
        w, h = h, w
    dur = float(info["format"].get("duration") or v.get("duration") or 0)
    return {"duration_s": round(dur, 2), "width": w, "height": h, "fps": round(fps, 2),
            "aspect": f"{w}:{h}", "vertical_9_16": abs(w / h - 9 / 16) < 0.03 if h else False,
            "has_audio": a is not None}


def sample_frames(path, step=0.1, width=160):
    """Small grey frames every `step` seconds, for cut and motion detection."""
    cap = cv2.VideoCapture(path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    every = max(1, int(round(fps * step)))
    frames, times, i = [], [], 0
    while True:
        ok = cap.grab()
        if not ok:
            break
        if i % every == 0:
            ok, f = cap.retrieve()
            if ok:
                hh = int(f.shape[0] * width / f.shape[1])
                frames.append(cv2.resize(f, (width, hh), interpolation=cv2.INTER_AREA))
                times.append(i / fps)
        i += 1
    cap.release()
    return frames, times


def detect_cuts(frames, times, thresh=0.45, min_gap=0.3):
    cuts = [0.0]
    prev_hist = None
    diffs = []
    for f, t in zip(frames, times):
        hsv = cv2.cvtColor(f, cv2.COLOR_BGR2HSV)
        hist = cv2.calcHist([hsv], [0, 1], None, [32, 32], [0, 180, 0, 256])
        cv2.normalize(hist, hist)
        if prev_hist is not None:
            d = cv2.compareHist(prev_hist, hist, cv2.HISTCMP_BHATTACHARYYA)
            diffs.append(d)
            if d > thresh and t - cuts[-1] >= min_gap:
                cuts.append(round(t, 2))
        prev_hist = hist
    return cuts


def motion_per_second(frames, times):
    """Mean absolute pixel change between samples, grouped by second (0-255 scale)."""
    out = {}
    for i in range(1, len(frames)):
        a = cv2.cvtColor(frames[i - 1], cv2.COLOR_BGR2GRAY)
        b = cv2.cvtColor(frames[i], cv2.COLOR_BGR2GRAY)
        if a.shape != b.shape:
            continue
        sec = int(times[i])
        out.setdefault(sec, []).append(float(np.mean(cv2.absdiff(a, b))))
    return {s: round(float(np.mean(v)), 2) for s, v in sorted(out.items())}


def grab(path, t, out_file, max_w=540):
    r = run(["ffmpeg", "-v", "error", "-y", "-ss", f"{max(t,0):.3f}", "-i", path, "-frames:v", "1",
             "-vf", f"scale='min({max_w},iw)':-2", "-q:v", "3", out_file])
    return r.returncode == 0 and os.path.exists(out_file)


def contact_sheet(images, labels, out_file, cols=6, thumb_w=270):
    ims = [Image.open(p).convert("RGB") for p in images]
    if not ims:
        return False
    th = int(ims[0].height * thumb_w / ims[0].width)
    rows = (len(ims) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * thumb_w, rows * (th + 26)), "white")
    d = ImageDraw.Draw(sheet)
    for i, (im, lab) in enumerate(zip(ims, labels)):
        x, y = (i % cols) * thumb_w, (i // cols) * (th + 26)
        sheet.paste(im.resize((thumb_w, th)), (x, y + 26))
        d.text((x + 6, y + 6), lab, fill="black")
    sheet.save(out_file, quality=85)
    return True


def _ocr_once(img_file, langs):
    r = run(["tesseract", img_file, "-", "-l", langs, "--psm", "11"])
    txt = re.sub(r"[ \t]+", " ", r.stdout or "")
    lines = [l.strip() for l in txt.splitlines() if len(re.sub(r"\W", "", l)) >= 3]
    return " | ".join(lines)


def ocr(img_file, langs):
    """Captions sit on any colour, so try the frame as is, then grey thresholded
    both ways round, and keep the reading with the most letters."""
    img = cv2.imread(img_file)
    if img is None:
        return ""
    big = cv2.resize(img, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
    grey = cv2.cvtColor(big, cv2.COLOR_BGR2GRAY)
    _, bw = cv2.threshold(grey, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    cands = [_ocr_once(img_file, langs)]
    for k, variant in enumerate((bw, 255 - bw)):
        p = f"{img_file}.v{k}.png"
        cv2.imwrite(p, variant)
        cands.append(_ocr_once(p, langs))
        os.remove(p)
    return max(cands, key=lambda s: len(re.sub(r"\W", "", s)))


def audio_profile(path, tmpdir, duration):
    wav = os.path.join(tmpdir, "audio.wav")
    r = run(["ffmpeg", "-v", "error", "-y", "-i", path, "-ac", "1", "-ar", "16000", "-vn", wav])
    if r.returncode != 0:
        return None, None
    import wave
    with wave.open(wav) as w:
        data = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    sr = 16000
    per_s = []
    for s in range(int(np.ceil(len(data) / sr))):
        seg = data[s * sr:(s + 1) * sr]
        rms = float(np.sqrt(np.mean(seg ** 2))) if len(seg) else 0.0
        per_s.append(round(20 * np.log10(rms + 1e-9), 1))
    # silence = < -45 dBFS in 0.25 s windows
    win = sr // 4
    silent = []
    for i in range(0, len(data), win):
        seg = data[i:i + win]
        if len(seg) and 20 * np.log10(np.sqrt(np.mean(seg ** 2)) + 1e-9) < -45:
            silent.append(round(i / sr, 2))
    loud = run(["ffmpeg", "-v", "info", "-i", wav, "-af", "ebur128", "-f", "null", "-"])
    m = re.findall(r"I:\s+(-?[\d.]+) LUFS", loud.stderr)
    prof = {"loudness_lufs": float(m[-1]) if m else None,
            "level_db_per_second": per_s,
            "silent_quarter_seconds": len(silent),
            "silence_share": round(min(1.0, len(silent) * 0.25 / duration), 2) if duration else None,
            "starts_with_sound_in_first_0_5s": bool(per_s and per_s[0] > -40)}
    return prof, wav


def transcribe(wav, model_name):
    try:
        from faster_whisper import WhisperModel
        model = WhisperModel(model_name, device="cpu", compute_type="int8")
        segs, info = model.transcribe(wav, vad_filter=True)
        out = [{"start": round(s.start, 2), "end": round(s.end, 2), "text": s.text.strip()} for s in segs]
        return {"status": "ok", "language": info.language, "segments": out}
    except Exception as e:  # model blocked, not installed, etc.
        return {"status": "skipped", "reason": f"{type(e).__name__}: {str(e)[:200]}"}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video")
    ap.add_argument("--out", required=True)
    ap.add_argument("--ocr-langs", default="eng+deu+ara")
    ap.add_argument("--no-transcript", action="store_true")
    ap.add_argument("--whisper-model", default="small")
    a = ap.parse_args()

    os.makedirs(a.out, exist_ok=True)
    tmp = os.path.join(a.out, "_frames")
    os.makedirs(tmp, exist_ok=True)
    meta = probe(a.video)
    dur = meta["duration_s"]

    frames, times = sample_frames(a.video)
    cuts = detect_cuts(frames, times)
    bounds = cuts + [dur]
    shots = [{"start": round(bounds[i], 2), "end": round(bounds[i + 1], 2),
              "length": round(bounds[i + 1] - bounds[i], 2)} for i in range(len(cuts))]
    lengths = [s["length"] for s in shots if s["length"] > 0]
    motion = motion_per_second(frames, times)

    # hook frames
    hook_t = [t for t in (0, 0.5, 1, 1.5, 2, 3) if t < dur]
    hook_files = []
    for t in hook_t:
        f = os.path.join(tmp, f"hook_{t:04.1f}.jpg")
        if grab(a.video, t + (0.05 if t == 0 else 0), f):
            hook_files.append(f)
    contact_sheet(hook_files, [f"{t:.1f}s" for t in hook_t], os.path.join(a.out, "hook_sheet.jpg"))

    # one frame per shot, OCR each
    shot_files = []
    for i, s in enumerate(shots):
        mid = s["start"] + s["length"] / 2
        f = os.path.join(tmp, f"shot_{i:03d}.jpg")
        if grab(a.video, mid, f):
            shot_files.append(f)
            s["on_screen_text"] = ocr(f, a.ocr_langs)
    contact_sheet(shot_files, [f"#{i+1} {s['start']:.1f}s" for i, s in enumerate(shots)],
                  os.path.join(a.out, "shots_sheet.jpg"))
    hook_text = ocr(hook_files[min(2, len(hook_files) - 1)], a.ocr_langs) if hook_files else ""

    audio, wav = (audio_profile(a.video, tmp, dur) if meta["has_audio"] else (None, None))
    if wav and not a.no_transcript:
        tr = transcribe(wav, a.whisper_model)
    else:
        tr = {"status": "skipped", "reason": "no audio" if not wav else "--no-transcript"}

    words = sum(len(s["text"].split()) for s in tr.get("segments", [])) if tr["status"] == "ok" else None
    first_speech = tr["segments"][0]["start"] if tr["status"] == "ok" and tr["segments"] else None
    hook_words = (" ".join(s["text"] for s in tr["segments"] if s["start"] < 3.0)
                  if tr["status"] == "ok" else None)
    report = {
        "file": os.path.basename(a.video),
        "meta": meta,
        "pacing": {
            "shots": len(shots),
            "cuts_per_second": round((len(shots) - 1) / dur, 2) if dur else None,
            "cuts_in_first_3s": sum(1 for c in cuts[1:] if c < 3),
            "mean_shot_s": round(float(np.mean(lengths)), 2) if lengths else None,
            "median_shot_s": round(float(np.median(lengths)), 2) if lengths else None,
            "longest_shot_s": max(lengths) if lengths else None,
            "first_cut_at_s": cuts[1] if len(cuts) > 1 else None,
        },
        "motion_by_second": motion,
        "hook": {"on_screen_text_at_1s": hook_text, "spoken_first_3s": hook_words,
                 "first_speech_at_s": first_speech},
        "text_on_screen_share": round(sum(1 for s in shots if s.get("on_screen_text")) / len(shots), 2) if shots else None,
        "shots": shots,
        "audio": audio,
        "speech": {"words": words,
                   "words_per_minute": round(words / dur * 60) if words and dur else None},
        "transcript": tr,
    }
    with open(os.path.join(a.out, "report.json"), "w") as fh:
        json.dump(report, fh, ensure_ascii=False, indent=2)

    p = report["pacing"]
    md = [f"# {report['file']}", "",
          f"- Length {dur}s, {meta['aspect']}{' (9:16)' if meta['vertical_9_16'] else ''}, {meta['fps']} fps",
          f"- Shots {p['shots']}, cuts/s {p['cuts_per_second']}, cuts in first 3 s {p['cuts_in_first_3s']}, "
          f"median shot {p['median_shot_s']}s, first cut at {p['first_cut_at_s']}s",
          f"- On-screen text in {report['text_on_screen_share']} of shots; text at 1 s: {hook_text or '(none read)'}"]
    if audio:
        md.append(f"- Loudness {audio['loudness_lufs']} LUFS, silence share {audio['silence_share']}, "
                  f"sound in first 0.5 s: {audio['starts_with_sound_in_first_0_5s']}")
    if tr["status"] == "ok":
        md.append(f"- Speech {words} words ({report['speech']['words_per_minute']} wpm), first word at {first_speech}s, language {tr['language']}")
        md.append(f"- Spoken hook (first 3 s): {hook_words}")
    else:
        md.append(f"- Transcript skipped: {tr['reason']}")
    md += ["", "Look at hook_sheet.jpg and shots_sheet.jpg for the visual style."]
    with open(os.path.join(a.out, "summary.md"), "w") as fh:
        fh.write("\n".join(md) + "\n")
    shutil.rmtree(tmp, ignore_errors=True)
    print("\n".join(md))


if __name__ == "__main__":
    main()
