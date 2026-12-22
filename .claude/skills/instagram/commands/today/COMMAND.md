---
title: run today's Instagram round
ask: Today's Instagram round
description: >-
  Instagram Today. Each day: today's post from the week's plan, written in full, the day's stories, and a comment
  for each post they paste for the engagement round, on one page, Instagram Today, with Copy and Open side by side
  and the last 8 days below. Nothing is posted for them: they post each one by hand. Use when the user says
  "today's Instagram round", "what do I post today", "Instagram Today", "my engagement round", or every day.
argument-hint: "[round | page]"
---

# Today's Instagram round

One round a day, on one page. The helper is `today.py`, beside this file, with nothing installed. It reads the
week's plan, keeps the day's list in `~/.claude/instagram/today/history.json` (the last 8 days), and builds the page.
It never posts and never touches Instagram: they post each one by hand, and an item is marked posted only when
they say so. Run it only as a command (`python3 today.py ...`), never import it: everything it gives, it prints.

## 1. What today holds

`python3 "<this command's folder>/today.py" round`

It prints today's line of the plan, the stories line and the engagement list, word for word, and the accounts
already commented on in the last 7 days. Say today's line as it printed it. No plan yet: say so, and offer
`/instagram-plan` as the one question.

## 2. Write each one

Ask one thing per message and wait for the answer. Write only what today holds:

- **Today's post:** as `/instagram-reel` or `/instagram-carousel` says, on the plan's hook formula and angle, all
  but their log step: here `done` writes the log line when they say it went, so never append to a log yourself. It
  says only what they told you, in their words: "most of an afternoon" stays "most of an afternoon", never "an
  afternoon", and no detail of their story they did not give ("same kind of client", "from scratch", "so I made a
  template"); a detail the story needs is a question. With no story yet, ask only "What happened? One line is enough."  Keep
  the plan's formula even when another scores higher: if it scores under 50, say so in one line and ask whether to
  switch, as that message's one question. The angle comes from what actually happened to them: ask for it if the
  plan does not say it.
- **Stories:** the frames as `/instagram-story` says, when the plan has stories today.
- **Comments:** ask them to paste the 5 to 10 posts for today's round, each with its link, in one message, and
  write one comment each as `/instagram-comment` says. Skip an account already commented on in the last 7 days,
  and say which. A post with no link: ask for the link; a comment needs the post to open.

Write the items as `instagram/today.json` in their working folder, `[{kind: "post" | "story" | "comment", title,
link, text, hook}]` (`title`: the account for a comment, such as "@maria.bakes"; `hook`: the formula number, such as
"#5"), then `python3 "<this command's folder>/today.py" add instagram/today.json`. The helper keeps the day in
`~/.claude/instagram/today/history.json` itself: never write there by hand, and never name it or `log.md` to them:
the page is the file you name, and never say the helper saved or recorded anything. Each message that names the
page carries the files sentence below, even when an earlier message did; a later message that needs no
sentence calls it "the page", with no file name. It refuses an
item that is empty, still has a `[fill: ...]`, or is a comment without its post's link.

## 3. The page

`python3 "<this command's folder>/today.py" page` builds `instagram/Instagram Today.html` in their working folder:
today's plan
on top, To post (the caption in full, Copy caption and Open Instagram side by side), Stories, Comments (Copy comment
and Open post), Posted, and the last 8 days, each with a check box for their own mark.

| Where they are | The page |
|---|---|
| An app that can publish a page and update it by its link | Ask once, at the first round: "Want Instagram Today as a private page you can open on your phone, updated each time?" Only on that yes, publish it, private, titled "Instagram Today", and keep its link in `instagram/today-page.txt`; later rounds publish to that same link. Without that yes, the file. |
| An app that can run code but not publish pages | The file. |
| A chat with no code | Today's round in the chat as the page would show it. |

## 4. Posted, on their word

They post each one themselves, in the Instagram app. When they say which went ("done 1-3", "done all but 2"),
`python3 "<this command's folder>/today.py" done "<their words>"` marks those posted (`python3 "<this command's folder>/today.py" list` shows the numbers with their titles first,
and what `done` prints is what it marked) and adds one line each to their
log, so `/instagram-audit` and next week's plan can read it: say it is logged, never the file's name. Then build the page again.
Never say when one went up (the plan's time is not when they posted), never mark one posted that they did not name,
and never prompt them for it ("tell me which went and I'll
mark them"): they say it when it happened. The page question and the scheduled-task offer each go alone, in a
message that asks nothing else.

**Every day, on its own.** Where their app runs scheduled tasks, offer once to set one up: a daily task that runs
the round and drafts today's post and stories for the page. A scheduled run writes only; it never posts. Set it up
only on their yes.

## Where the files are, word for word

Each time you name a file you made (the page, `today.json`), unless you know it is on their own computer, say
exactly: "These are on a cloud computer, not on yours: `<the folder>`. To keep them, download them if your app
offers it, or copy the text: I can show any of them here in full." If you cannot tell which computer it is, say
"may not be on your computer" in place of "on a cloud computer, not on yours".

## Never

- Never post, comment, follow, like or message on Instagram for them, and never use a browser tool on Instagram.
  Automated engagement breaks Instagram's Terms of Use and gets accounts blocked.
- Never mark anything posted that they did not say they posted.
- Never put a number, a result or a client in a caption or a comment that they did not give you.
