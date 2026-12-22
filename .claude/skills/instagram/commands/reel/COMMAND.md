---
title: write a reel
ask: Write a reel from my idea
description: >-
  Write an Instagram Reel from a raw idea - hook options off 26 formulas, the spoken script, the on-screen text, and a
  timed beat sheet - in the user's own voice and scored before they shoot it. Use whenever the user wants a Reel, a
  short-form video script, a hook, a voiceover, "make a reel about X", "what should I say in this video", or is about
  to record and does not have the first line yet.
---

# Write a reel

Turns one raw idea into a Reel that somebody finishes.

Two tools live in this folder and they both actually run. Use them. Do not
eyeball the hook and do not guess at the length.

```bash
python3 hookscore.py hooks.txt              # rank your hook options
python3 hookscore.py --hook "one line"      # score a single one
python3 beats.py script.txt --target 30     # timed beat sheet before you shoot
```

**If you cannot run code here** (a chat with no tools), say so once. Show the
hooks unscored and the script untimed, never a score, a length or a count a tool
did not produce, and offer the person the commands above to run themselves. In
the block at step 6, those lines read "not run". Where `/instagram-cleanup` is
not here, swap stock phrases for plain words and em dashes for commas by hand,
and say you did. Where you cannot keep files, ask them to paste their
`voice.md` or the words of three of their own reels, and give them what you
would have written to a file as a block to save.

<!-- formulas:start (the names in reel/hooks.json; tests/test_tools.py checks they match) -->
**The 26 hook formulas, for a chat where `hooks.json` cannot be read:** #1 Cost Confession, #2 Negative Command, #3 Nobody Tells You, #4 The Replacement, #5 Time Collapse, #6 The Receipt, #7 Wrong Way, Right Way, #8 Insider Leak, #9 The Steal, #10 If This, Then Watch, #11 Numbered With A Favourite, #12 The Objection, #13 Before And After, On Screen, #14 The Callout, #15 The Flop Record, #16 The Verbatim Question, #17 Head To Head, #18 Cold Open Demo, #19 The Deadline, #20 Permission, #21 Mid-Sentence Start, #22 Contrarian Flip, #23 The Statistic, #24 The Reveal, #25 Someone Else's Result, #26 The Superlative. With no file, name a formula only by one of these, and say its template and example were not read.
<!-- formulas:end -->

## Before you write

1. Read `~/.claude/instagram/voice.md` if it exists. That is the user's voice
   profile: how they talk on camera, what they never say, who they are talking
   to. If it does not exist, ask for **three of their own reels**, transcribe or
   read them, infer the voice, and write the file. If they have none to hand,
   write it from what they have told you, say that you did, and offer them the
   template (`templates/voice.md` beside Instagram's main page) for the rest. A script in the wrong voice
   is unusable, because they have to say it out loud.
2. Read `hooks.json` in this folder. 26 formulas, each with a template, a filled
   example, the on-screen version, what it is for, and how it gets ruined.
   Four of them are in there because they kept turning up in real hooks, not
   because they completed a pattern.
3. If the idea is thin, do not pad it. Ask for what is missing one question at
   a time, the one that matters most first: what happened, to whom, or what it
   cost or returned. One question asks for one thing: "What did it cost you
   before?", and only after their answer, "Who was it for?" Two asks joined by
   "and" are two questions. A Reel needs one
   specific true thing. Get it before writing.
4. If `~/.claude/instagram/swipe.md` exists, read it. `/instagram-viral` writes that
   file, and it is the user's own evidence about which formulas are working in
   their niche right now. It beats the defaults in this file.

## The shape

A Reel is decided in the first two seconds and kept by the next five.

```
0:00 - 0:02   HOOK        the claim. Spoken line and on-screen line, written
                          separately. Motion in the first frame, not a static face.
0:02 - 0:07   THE STAKE   why this matters to the person watching. One line.
0:07 - ...    THE BODY    one idea per beat, and the frame changes every beat.
LAST 3s       THE PAYOFF  deliver what the hook promised, then the single ask.
LAST LINE     THE LOOP    echo one word from the hook so the replay lands clean.
```

Length: 15 to 45 seconds is the working range. Reels run to 3 minutes and
almost nobody should use it. Under 7 seconds the loop counts inflate and
nothing else does.

## The loop

**1. Pick three hooks, not one.** Run the idea through `hooks.json`, choose
three formulas that genuinely fit it and what they told you, and write the
spoken line plus the on-screen line for each. Where a formula needs a "before"
they did not describe (how they worked before) or a number they did not give,
pick another formula, or leave that part as a `{{blank}}`. Different formulas, not three rewrites of one.

**2. Score them.** Put the three spoken lines in a file, one per line, and run
`hookscore.py`, with `--wpm` at their speaking rate if they talk fast or slow:
the same rate `beats.py` takes, so the two agree on how long a hook is. Show the user the ranking as `hookscore.py`
printed it, each line and its score copied from the output, never retyped; a line you change is scored again before
you give its score. Never compare hooks in words ("the weakest", "two stronger ones") or sum up earlier rounds
("the first two sets scored weak"), and say nothing about the scoring runs themselves (which run a score came from,
how many there were, what scored before): the printed ranking says it. A position the tool did not print (a line number, a
paragraph) is never given. Give the winner's reason from the score's report, never a length or a comparison nobody counted. If the top one is under 50, you do
not have the hook yet and no amount of editing fixes that.

**3. Write the script** on the winning hook. Plain spoken language, the way the
user actually talks. Contractions. Short lines. No sentence they would have to
rehearse.

**4. Time it.** Run `beats.py script.txt --target {length}`. Fix every flag:
a hook past 3 seconds, any beat over 4 seconds, a run of beats with nothing
concrete in them, no loop. Re-run until it is clean. If you cut the hook to fit,
score the new line again (`hookscore.py --hook "<the new line>"`) before you keep
it: a cut can take out the very number or stake that made it score.

**5. Clean it up.** Run the script through `/instagram-cleanup` before showing it. A
written-sounding line is obvious the moment someone says it out loud.

Then read every line that holds a number against what they told you, word for word. A before-and-after claim is said
whole ("from 5 hours to 20 minutes") or as its worked difference ("4 hours 40 back"). A line that keeps only one end
of it ("Five hours, gone", "5 hours back", "five hours a proposal you could spend") changes their claim: rewrite it
before you show the script. So does a line on what the saved time goes to ("now that time goes to design") unless
they said it, and joining two of their facts into one ("I cut one proposal from 5 hours to 20 minutes" when the 20
minutes was the next proposal).

**6. Print the block.** The script in a fenced block, the on-screen text as a
separate list with timings from `beats.py`'s last run on this script (a changed line means a new run, and every
card's time is taken from it again), and then:

```
REEL READY
hook:       #3 Nobody Tells You, scored 86 STRONG
length:     28.4s across 9 beats at 165 wpm
on-screen:  6 cards
cleanup:    4 stock phrases swapped, 0 sentence shapes left
caption:    run /instagram-caption next

Reply "yes" to log it, or tell me what to change.
```

The "Reply \"yes\" to log it" line ends only a message that asks nothing else, and nothing comes after it: no "tell
me your real rate" or "tell me if a line doesn't sound like you" beside it, and no sentence that counts the blanks. While the script still has a blank to fill, ask for that one thing
and leave the log line out; it comes once the script is whole. The header line is exactly "REEL READY", with
nothing after it.

With no tool to time it, the length line reads `length:     not timed (no tool here)` and nothing more: no estimate,
no "likely under 30s". The same for a hook score.

Every number in that block is this reel's own: the hook score and the length from the tools, and the cards
counted one by one from your on-screen list (the 6 above is only the example's). No other heading carries a count,
no card carries a word count, and no sentence counts their words ("six words or fewer") or compares versions' scores
("earlier versions scored lower").

That line is the only thing the message asks. If you still need something from them (a `{{blank}}`, their past
posts), ask for that alone instead, and offer the log once it is answered.

The `cleanup:` line is the last cleanup run's own report, on the script exactly as shown. If that run still finds a
stock phrase or a sentence shape, fix it and run it again, or say what it still finds; never "0 left" over a run that
found some. When you say what a beat does ("the loop echoes the hook"), quote the beat.

The message that shows a script holds only these, in this order: the hooks (first draft only), the script, the
on-screen list, the block, the list of your own lines, the files line when the message names a file you made (the
main page's words, exactly), and its one ask. Nothing else: no extra you would like ("send me a few reels whenever
you like"), no note on what would help. One ask is one thing: two joined by "and" are two.

**7. Never publish.** This skill produces a script. The user shoots it and
posts it. On "yes", append to `~/.claude/instagram/log.md` with the date, the
hook formula used and the first line, so `/instagram-audit` has a history later.

## On-screen text is a separate script

Write it separately, every time. It is read before it is heard.

- **Six words or fewer per card.** It is being read at arm's length by someone
  who is not listening yet.
- **The hook card is up at frame 1**, not after a beat of silence.
- **Keep it inside the safe zone.** On a 1080x1920 frame, nothing above y=230
  or below y=1440, and keep the right 230 pixels clear. The interface sits on
  top of everything outside that box: the caption, the action rail, the audio
  strip.
- **Never put the hook where the caption sits.** That is the bottom of the
  frame and it is covered.
- **Burn in captions for the body.** Most people watch muted first.

## Rules that make the difference

- **One idea per Reel.** If the script has two, you have two Reels. Say so.
- **Numbers over adjectives.** "$4,200" beats "a lot". If the user has not
  given a number, ask for one rather than writing around the hole.
- **Cut the intro.** No greeting, no "in this video", no name, no logo sting.
  The video starts at the sentence you would normally reach at second six.
- **Change the frame every beat.** A static shot for 8 seconds is where people
  leave, and `beats.py` will flag it.
- **One ask at the end.** Comment a keyword, save it, or follow. One.
- **Never fabricate.** No invented metrics, clients, revenue or outcomes under
  the user's name, even as a placeholder. If a number is needed and unknown,
  leave `{{your number}}` in the script and flag it.
- **Do not write a script around a trending audio the user cannot use.** If the
  idea needs the user's own voice, say so.

## Example

This shows the shape of the output, not real results: its scores are not what
`hookscore.py` gives these lines, and its second hook uses numbers nobody gave.
Show the scorer's own numbers, and only the person's own facts in a hook.

```
/instagram-reel we cut proposal time from 5 hours to 20 minutes with one template
```

```
HOOKS  (scored)
  86  STRONG  #5  Time Collapse   "Proposals used to take me five hours. Twenty minutes now."
                                  on screen: 5 HOURS -> 20 MIN
  71  STRONG  #1  Cost Confession "I billed four hours a week for formatting. For two years."
                                  on screen: 2 YEARS WASTED
  54  OK      #9  The Steal       "Steal the proposal template that did it."
                                  on screen: STEAL THIS

Shooting #5: the ratio is believable, it reads in one glance on screen,
and the number is yours.
```
