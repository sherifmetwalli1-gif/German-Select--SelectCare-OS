#!/usr/bin/env python3
"""Instagram Today: the day's Instagram round, and its page. Standard library only.

It reads the week's plan (`plan.md`, from /instagram-plan), keeps the day's written posts, stories and comments in
`today/history.json` (the last 8 days), and builds the page. It never posts, and nothing here touches Instagram: the
person posts each one by hand, and an item is marked posted only when they say so.

    python3 today.py round [--dir ~/.claude/instagram] [--date YYYY-MM-DD]
        today's line of the plan, the stories line and the engagement list, word for word, and who was already
        commented on in the last 7 days
    python3 today.py add ITEMS.json [--dir ...] [--date ...]
        today's written items onto the list, numbered: [{kind: post | story | comment, title, link, text, hook}]
    python3 today.py list [--dir ...] [--date ...]
        today's items, numbered, with their kind and title: read it before done
    python3 today.py done "1-3" [--dir ...] [--date ...]
        those items posted ("1-3", "1,3", "all", "all but 2"); each gets one line in log.md
    python3 today.py page [--dir ...] [--date ...] [--out "instagram/Instagram Today.html"]
        Instagram Today, in the working folder by default
"""
from __future__ import annotations

import argparse
import datetime
import json
import os
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True        # never leave a __pycache__ in the skill's own folder
sys.path.insert(0, str(Path(__file__).resolve().parent))
import today_page  # noqa: E402  (the one Today page design, beside this file)

D = datetime.date
DAYS_KEPT = 8
TITLE = "Instagram Today"
DAYS = ("MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN")
KINDS = {"post": ("To post", "Copy caption", "Open Instagram"), "story": ("Stories", "Copy story", "Open Instagram"),
         "comment": ("Comments", "Copy comment", "Open post")}
INSTAGRAM = "https://www.instagram.com/"


def load(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return default


def save(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    tmp.replace(path)


# ── the plan ─────────────────────────────────────────────────────────────────────────────────────────────────────────
def plan_today(text: str, today: D) -> dict:
    """Today's line of /instagram-plan's week, the stories line and the engagement list, as the plan wrote them."""
    lines = text.splitlines()
    day = DAYS[today.weekday()]
    slot = next((ln.strip() for ln in lines if re.match(rf"^\s*{day}\b", ln)), "")
    stories = next((ln.strip() for ln in lines if re.match(r"^\s*STORIES\b", ln)), "")
    engage, on = [], False
    for ln in lines:
        if re.match(r"^\s*ENGAGE\b", ln):
            on = True
            continue
        if on:
            if not ln.strip() or re.match(r"^\s*[A-Z]{3,}\b", ln) and not ln.strip().startswith("@"):
                if engage:
                    break
                continue
            engage.append(ln.strip(" -*\t"))
    return {"day": day, "slot": re.sub(rf"^{day}\s+", "", slot), "stories": re.sub(r"^STORIES\s+", "", stories),
            "engage": [e for e in engage if e and e != "..."]}


def recent_comments(history: dict, today: D, days: int = 7) -> list[str]:
    """The accounts already commented on (posted) in the last 7 days: commenting on the same few every day shows."""
    since = (today - datetime.timedelta(days=days)).isoformat()
    seen = []
    for d in history.get("days", []):
        if since <= d["date"] <= today.isoformat():
            for i in d.get("items", []):
                if i.get("kind") == "comment" and i.get("status") == "posted" and i.get("title") not in seen:
                    seen.append(i["title"])
    return seen


# ── the day's list ───────────────────────────────────────────────────────────────────────────────────────────────────
def _day(history: dict, d: str) -> dict:
    day = next((x for x in history.setdefault("days", []) if x.get("date") == d), None)
    if day is None:
        day = {"date": d, "items": []}
        history["days"].append(day)
    return day


def trim(history: dict) -> dict:
    history["days"] = sorted(history.get("days", []), key=lambda x: x["date"], reverse=True)[:DAYS_KEPT]
    return history


def add(history: dict, items: list, d: str) -> list:
    """Adds today's items, numbered after what the day holds. An empty one, one with a [fill: ...] left in it, or a
    comment without the post's link is refused, and then nothing is added."""
    bad = [n for n, it in enumerate(items, 1)
           if not (it.get("text") or "").strip() or "[fill:" in (it.get("text") or "")
           or it.get("kind") not in KINDS or (it.get("kind") == "comment" and not it.get("link"))]
    if bad:
        return bad
    day = _day(history, d)
    n = max([i["n"] for i in day["items"]] or [0])
    have = {(i["kind"], i.get("title", ""), i["text"]) for i in day["items"]}
    for it in items:
        if (it["kind"], it.get("title", ""), it["text"]) in have:   # added twice is still once
            continue
        have.add((it["kind"], it.get("title", ""), it["text"]))
        n += 1
        day["items"].append({"n": n, "kind": it["kind"], "title": it.get("title", ""), "link": it.get("link") or "",
                             "text": it["text"], "hook": it.get("hook", ""), "status": "to_post", "at": None})
    trim(history)
    return []


def numbers(said: str, count: int) -> list[int]:
    """The items a "done" names: "1-3", "1,3", "all", "all but 2"."""
    s = said.strip().lower()
    every = list(range(1, count + 1))
    if s in ("all", "done", "all of them"):
        return every
    m = re.fullmatch(r"(?:all )?(?:but|except) (.+)", s.replace("all but", "but").strip())
    if m:
        out = {int(x) for x in re.findall(r"\d+", m.group(1))}
        return [i for i in every if i not in out]
    got = set()
    for a, b in re.findall(r"(\d+)\s*(?:-|to)\s*(\d+)", s):
        got |= set(range(int(a), int(b) + 1))
    got |= {int(x) for x in re.findall(r"\d+", re.sub(r"\d+\s*(?:-|to)\s*\d+", " ", s))}
    return sorted(i for i in got if 1 <= i <= count)


def done(history: dict, said: str, d: str, at: str) -> list[dict]:
    """Marks the named items posted, on the person's word. Returns the items newly marked."""
    day = _day(history, d)
    marked = []
    for n in numbers(said, len(day["items"])):
        item = next(i for i in day["items"] if i["n"] == n)
        if item["status"] == "posted":
            continue
        item["status"], item["at"] = "posted", at
        marked.append(item)
    return marked


def log_lines(items: list, d: str) -> list[str]:
    """One line each for log.md, as the other commands write it: the date, what it was, the hook, the first line."""
    out = []
    for i in items:
        first = (i.get("text") or "").strip().splitlines()[0][:120]
        what = {"post": "posted", "story": "story", "comment": f"commented on {i.get('title', '')}"}[i["kind"]]
        hook = f" (hook {i['hook']})" if i.get("hook") else ""
        out.append(f"- {d} {what}{hook}: {first}")
    return out


# ── the page ─────────────────────────────────────────────────────────────────────────────────────────────────────────
def _when(at) -> str:
    try:
        t = datetime.datetime.fromisoformat(str(at))
        return f"{t.hour % 12 or 12}:{t:%M} {'AM' if t.hour < 12 else 'PM'}"
    except (ValueError, TypeError):
        return ""


def _long(d: str) -> str:
    x = D.fromisoformat(d)
    return f"{x:%a} {x:%b} {x.day}, {x.year}"


def _href(i: dict) -> str:
    return i.get("link") or INSTAGRAM


def page_doc(history: dict, today: D, plan: dict | None = None) -> dict:
    d = today.isoformat()
    days = sorted(history.get("days", []), key=lambda x: x["date"], reverse=True)[:DAYS_KEPT]
    items = next((x for x in days if x["date"] == d), {"items": []})["items"]
    waiting = [i for i in items if i["status"] == "to_post"]
    posted = sorted([i for i in items if i["status"] == "posted"], key=lambda i: str(i.get("at") or ""), reverse=True)

    def card(i: dict) -> dict:
        _, copy, open_ = KINDS[i["kind"]]
        # Two items can share a link (a caption and a story both open Instagram): the number keeps each check its own.
        return {"day": d, "n": i["n"], "title": i.get("title", ""), "meta": [f"hook {i['hook']}" if i.get("hook") else ""],
                "text": i["text"], "copy": copy, "open": {"label": open_, "href": _href(i)},
                "href": f"{_href(i)}#{i['n']}", "done": False}

    sections = [{"heading": KINDS[k][0], "items": [card(i) for i in waiting if i["kind"] == k],
                 "empty": {"post": "Nothing to post today.", "story": "No stories written yet today.",
                           "comment": "No comments written yet today."}[k]} for k in KINDS]
    sections.append({"heading": "Posted", "items": [
        {"row": True, "day": d, "title": i.get("title") or i["kind"], "href": f"{_href(i)}#{i['n']}",
         "right": f"Posted {_when(i.get('at'))}".strip(), "done": True} for i in posted],
        "empty": 'None yet today. Say "done 1-3", or "done all but 2", in the chat.'})
    banner = {"text": f"Today's plan: {plan['slot']}", "tone": "accent"} if plan and plan.get("slot") else None
    return {
        "title": TITLE,
        "date": _long(d),
        "counts": [[len(waiting), "to post"], [len(posted), "posted"]],
        "banner": banner,
        "sections": sections,
        "past": {"heading": f"The last {DAYS_KEPT} days", "days": [
            {"day": x["date"],
             "label": f"{_long(x['date'])}: {len(x['items'])} written, "
                      f"{sum(1 for i in x['items'] if i['status'] == 'posted')} posted",
             "rows": [{"title": i.get("title") or i["kind"], "href": f"{_href(i)}#{i['n']}", "text": i["text"],
                       "status": "posted" if i["status"] == "posted" else "not posted",
                       "done": i["status"] == "posted"} for i in x["items"]]}
            for x in days if x["date"] != d]},
    }


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("round")
    a_ = sub.add_parser("add")
    a_.add_argument("items", type=Path)
    sub.add_parser("list")
    d_ = sub.add_parser("done")
    d_.add_argument("said")
    g = sub.add_parser("page")
    g.add_argument("--out", type=Path, default=Path("instagram/Instagram Today.html"))
    for s in sub.choices.values():
        s.add_argument("--dir", default="~/.claude/instagram", help="where the notes are (default ~/.claude/instagram)")
        s.add_argument("--date", default="", help="YYYY-MM-DD; today by default")
    a = ap.parse_args(argv)
    try:
        today = D.fromisoformat(a.date) if a.date else D.today()
    except ValueError:
        print(f"today.py: --date {a.date!r} is not YYYY-MM-DD", file=sys.stderr)
        return 2
    home = Path(os.path.expanduser(a.dir))
    hist_path = home / "today" / "history.json"
    history = load(hist_path, {"days": []})
    plan_path = home / "plan.md"
    plan = plan_today(plan_path.read_text(encoding="utf-8"), today) if plan_path.exists() else None
    d = today.isoformat()
    if a.cmd == "round":
        out = {"date": d, "plan": plan, "commented_this_week": recent_comments(history, today)}
        print(json.dumps(out, indent=1, ensure_ascii=False))
        if plan is None:
            print(f"No plan at {plan_path}: /instagram-plan writes the week's.", file=sys.stderr)
        else:
            print(f"{plan['day']}: {plan['slot'] or 'nothing planned'}; {len(plan['engage'])} account(s) on the "
                  f"engagement list", file=sys.stderr)
        return 0
    if a.cmd == "add":
        bad = add(history, load(a.items, []), d)
        if bad:
            print(f"not added: item(s) {', '.join(map(str, bad))} are empty, still have a [fill: ...], have no kind "
                  f"(post, story or comment), or are a comment without the post's link", file=sys.stderr)
            return 1
        save(hist_path, history)
        print(f"added to {d} in {hist_path}")
        return 0
    if a.cmd == "list":
        items = _day(history, d)["items"]
        for i in items:
            print(f"{i['n']}. {i['kind']}: {i.get('title') or ''}{' [posted]' if i['status'] == 'posted' else ''}")
        print(f"{len(items)} item(s) on {d}")
        return 0
    if a.cmd == "done":
        marked = done(history, a.said, d, datetime.datetime.now().strftime("%Y-%m-%dT%H:%M"))
        save(hist_path, trim(history))
        lines = log_lines(marked, d)
        if lines:
            log = home / "log.md"
            before = log.read_text(encoding="utf-8") if log.exists() else ""
            with log.open("a", encoding="utf-8") as fh:
                fh.write(("\n" if before and not before.endswith("\n") else "") + "\n".join(lines) + "\n")
        print("posted: " + ("; ".join(f"{i['n']}. {i['kind']}: {i.get('title') or ''}" for i in marked) or "none new")
              + f"; {len(lines)} line(s) added to the log")
        return 0
    out = a.out
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(today_page.render(page_doc(history, today, plan)), encoding="utf-8")
    print(f"{TITLE}: {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
