---
name: video
description: Explain a PR, this session's work, a file, a folder or a topic as a narrated cartoon - one story with one example, for people who do not read code, as long as the explanation needs. The mascot acts it out, badly and seriously, while a sarcastic narrator tells it. Writes an .mp4 with captions to docs/show-me-how/<topic>/.
disable-model-invocation: true
---

# /show-me-how:video $ARGUMENTS

One command in, one finished cartoon out. You write a storyboard (JSON); the engine records the narrator, animates the mascot in code, adds sound effects and music, and renders the video. You never draw frames, and you never need an image backend.

Never run `git commit`, `git push` or `gh pr comment`. This command reads the repo, works in `.show-me-how/` (hidden from git, deleted at the end) and leaves one file: the film.

`REPO` = absolute path of the git root (`git rev-parse --show-toplevel`; outside a git repo, the current folder). Run every command from there. `PLUGIN` = the plugin's install folder: the `CLAUDE_PLUGIN_ROOT` environment variable if set (Claude Code), otherwise two directories above this SKILL.md (Codex, OpenCode, others). If that folder has no `scripts/` (`npx skills add` copies only the skills), `PLUGIN` is `<home folder>/.show-me-how/plugin`: run `git -C "PLUGIN" pull --quiet --ff-only` if it exists, else `git clone --quiet --depth 1 https://github.com/ShahriarBijoy/show-me-how.git "PLUGIN"`. Every command below is a plain `node ...` call that works in bash and PowerShell alike.

## 1. Read the request

`$ARGUMENTS` = what to explain, plus optional extras in any order and in plain words:

- a tone: `sarcastic`, `documentary`, `noir`, `hype`, `corporate`, `bedtime`, `plain`
- a length. Nothing said, which is the normal case: the film is as long as the explanation needs, mostly two to five minutes, and the storyboard has no `"length"`. Never shorten it on your own. `short` = 60 s, about 120 spoken words; `long` = 300 s, about 600 words; "90 seconds" or "3 minutes" = that, at 2 words a second. Those counts include the outro and leave time for the acting. Only then put the seconds in the storyboard as `"length"`: lint and preview say when you are off
- `--voice <name>`, `no captions`, `no music`: these go in the storyboard, as `"voice": "<name>"`, `"captions": false` and `"music": "none"`

What is left is the SUBJECT:

1. an existing `.mp4` plus what to change -> a film made earlier. It carries its own storyboard. `DIR` = its folder, `SLUG` = its name without `.mp4`, `SCRATCH` and `BOARD` as in step 2.4. Do steps 2.1 and 2.2, run the `start` command of step 2.4, then `node "$PLUGIN/scripts/work.mjs" open --from "DIR/SLUG.mp4" --out "BOARD" --cwd "REPO"`. Make the change in `BOARD`, `lint` it as in step 4 and go on with step 5. Nothing said about what to change: ask. `ok:false`: a film from before 0.8 has its `SLUG.storyboard.json` next to it, copy that to `BOARD`.
2. an existing `.storyboard.json` -> the same, with that file (and the pictures it names) copied into `SCRATCH`.
3. a number, `#n`, or a GitHub PR URL -> PR. `gh pr view <n> --json number,title,body,files,additions,deletions,commits,url` and `gh pr diff <n>` (over ~1500 lines: the file list and the parts of the diff that carry the idea). Read the design doc or the issue it names too: the why is mostly there. If `gh` is missing or signed out, say: "Run `gh auth login`, then try again." and stop. TOPIC = `pr-<n>-` plus 2-4 words for what it does (not the full title: the folder name is cut at 60 characters).
4. an existing file or folder -> read it (folder: its README/index, then the files that matter, at most 8). TOPIC = its H1 or name.
5. "this session", "what we did", "what you just did" and the like -> the work of this conversation. The conversation is the source: what the user wanted, what was decided and why, what was tried and given up, the results. `git log` and `git diff` show what changed. TOPIC = 2-5 words for what came of it.
6. any other text -> a topic. Grep the repo for its key words (docs, then code, then commit messages) and read at most 8 files that are really about it. If there are none, or only a passing mention, it is a general topic: carry on, explain it from what you know, and say so in the final report.
7. empty -> the work of this conversation, when there is some, with the PR of its branch as one more source; else the PR of the current branch (`gh pr view --json number`); if there is none, ask for a subject and stop.

**This conversation counts for every subject.** People ask while they work. When the subject is something this conversation built, used, chose or ran into, take the example from that work, with its real things, and say what the answer means there: what this work uses, why, and what would be different with the other choice. When the two have nothing to do with each other, leave the conversation out and force no link.

## 2. Set the stage

1. If `$PLUGIN/node_modules/sharp` or `$PLUGIN/node_modules/opentype.js` is missing, run `npm install --silent` with cwd `$PLUGIN`.
2. `node "$PLUGIN/scripts/video.mjs" check --cwd "REPO"` -> one JSON line.
   - `ok:false` with `stderr`: a setting in `show-me-how.md` is wrong. Show the message, which says what is allowed, and stop.
   - `ok:false` with `install`: ffmpeg is missing. Say "Fetching ffmpeg, once, about 80 MB", run the `install` command from the line, then check again. Still `ok:false`: show the `ffmpeg` line and stop, there is no video without it.
   - Show the `voice` line to the user.
   - `needsKey:true`: nobody can narrate yet. Ask **one** question with your harness's question tool: "The narrator needs a Gemini API key. It is free and takes a minute." (a) **I'll get the key** (recommended): tell them to create it at https://aistudio.google.com/apikey, then in Claude Code run `/plugin configure show-me-how@show-me-how`, paste it there and start a new session (Claude Code keeps it with its own login); in any other agent set `GEMINI_API_KEY` in the environment and restart the agent. Then stop: they run the command again. (b) **Text and music, no voice**: carry on, everything below works the same, and the narrator's lines appear on screen. (c) **Always text and music**: the same, and tell them the line that stops this question: `tts: silent` under `## Video` in `show-me-how.md`. No question tool or nobody to answer: (b). Never ask for, echo or write the key itself.
   - `backend:silent` for either reason: the captions are the narration, so skip the tone's voice in the report, and keep every line under 12 words.
3. Tone: the one in the arguments, else `tone` from the check line, else ask **one** question with your harness's question tool (Claude Code: `AskUserQuestion`; Codex: `request_user_input`): "Who narrates?" with Sarcastic (recommended), Nature documentary, Noir detective, Sports commentator, and mention corporate / bedtime / plain. No question tool or nobody to answer: `sarcastic`.
4. `node "$PLUGIN/scripts/slug.mjs" "<TOPIC>"` -> `SLUG`. `node "$PLUGIN/scripts/design.mjs" "REPO"` -> `output.docs`, `mascot`, `video.rig`. `DIR` = `REPO/<output.docs>/SLUG`, `SCRATCH` = `REPO/.show-me-how/SLUG-video` (not `SLUG`: `illustrate` deletes that one), `BOARD` = `SCRATCH/SLUG.storyboard.json`. Then `node "$PLUGIN/scripts/work.mjs" start --dir "SCRATCH" --cwd "REPO"` makes the work folder and hides it from git. Everything you write on the way goes in there; only the finished film goes to `DIR`. A `DIR/SLUG.mp4` from an earlier run is replaced: never make a second name for the same subject, unless the user asks to keep both.

## 3. Plan the lesson

Read `references/lesson.md` (how a film explains) and write `SCRATCH/lesson.md` as it says: the question, who watches, the one example, the plain story, the names it explains, what stands for what in the pictures, the gotcha, the one sentence a viewer must repeat, and for code or work the list of all that matters, each with its proof and the words of the story that say it. Go on only when the story passes the test at the end of that list. Nothing goes in the script that is not in the lesson. A joke may exaggerate a feeling, never a behaviour, number or name.

## 4. Write the storyboard

Cut the story of `lesson.md` into scenes. Read `references/comedy.md` (how to be funny on purpose), `references/storyboard.md` (the format) and `references/example.storyboard.json` (a finished one: note how few acts each line has, and how the props carry the numbers). Do not reuse its jokes, and do not copy how it talks: it is a joke of one minute that explains one word, in lines that stand alone. Yours is a story whose sentences lead to each other, and it explains all it names. Then print the vocabulary: `node "$PLUGIN/scripts/video.mjs" catalog`. Only acts, props, moods and sounds listed there exist.

Write `BOARD`. If `design.mascot` is not Flow and `video.rig` is empty, turn the mascot's description into a rig line (see "Cast" in `references/storyboard.md`), use it as `cast.mascot`, respect its `never:` line, and suggest at the end that the user adds it under `## Video` in `show-me-how.md`: give them the whole line with the quotes, like `rig: "box #8A8F98 one-eye treads"`.

Then check it: `node "$PLUGIN/scripts/video.mjs" lint --storyboard "BOARD"`. Fix every error, and every warning unless you have a reason not to. Repeat until `ok:true`.

## 5. Look at it before anyone hears it

`node "$PLUGIN/scripts/video.mjs" preview --storyboard "BOARD" --scratch "SCRATCH" --out "SCRATCH/sheet.png" --cwd "REPO"` draws a contact sheet of the key moments (no voice needed). Open `sheet.png` and check, tile by tile:

- `notes` in the JSON line: length against the target, acts that start late, things outside the panel or standing inside each other. Fix them, unless the overlap is on purpose.
- Without the captions, can you tell what is going on? If not, the action is decoration: change the act, not the words.
- Nobody stands inside a prop, off the edge, or behind a label. Props have room: about 0.25 of the stage each.
- Text on props, labels and bubbles is readable and not cut off.
- Two tiles in a row never look the same.
- The climax is the biggest picture in the sheet.

Look closer at a moment with `--at 12.4,12.8,13.2` (seconds). Fix, preview again; stop after three full sheets (close-ups are free). Then read only the spoken lines, in order, as the manager of `lesson.md` who has not seen the code: they must be one story, explain each name when it comes up, and say everything on the list of what matters. Put back what is missing, then cut the words that do no work. An explanation is work.

## 6. Record and render

`node "$PLUGIN/scripts/video.mjs" render --storyboard "BOARD" --scratch "SCRATCH" --out "DIR/SLUG.mp4" --cwd "REPO"`

This takes about as long as the video itself; run it in the background when the film is longer than about three minutes, else with a 10-minute timeout, and read the JSON line it prints. The narrator reads about 170 words per request, and reads a line again only when it cannot be cut out cleanly, so a free Google key (ten requests a day per model) is enough for a few videos a day: a film of four minutes takes three or more.

- `ok:false` with `failed` lines: the narrator could not record them (key, quota, network). Show the first `stderr`. Recorded lines are kept, so running the same command again only retries the missing ones. When the day's free requests are used up, it names the options: for a script under about 150 words take `--tts-model` first, then `--tts silent` (text and music); a longer script needs more requests than the lite model has left in a day, so offer the reset time or `--tts silent`. Tell the user which you take, and use the same one for every command of this video. The lite model now and then says words that are not in the script, and nothing here can hear that: ask the user to listen to the whole video before sharing it, or to wait for the reset.
- `warnings` that say a line "takes 9.1 s, but ... should take 3.0 s": the narrator said something else there. Delete the file it names and run the same command again; only that line is recorded.
- `notes` name acts that started late because a character was still busy: fix the ones that spoil a joke (shorten `for`, move the act to another beat) and render again.

Then preview once more with the same command as in step 5: it now uses the real voice timings. If a gag lands on the wrong word, fix its cue and re-render; unchanged lines are not recorded again.

## 7. Clean up

Only when the film is final (`ok:true`, and you are done with it):

1. For a PR: GitHub refuses videos over 10 MB on free plans. If `bytes` is above that, render once more with `--draft --out "DIR/SLUG-small.mp4"`.
2. `node "$PLUGIN/scripts/work.mjs" clean --dir "SCRATCH" --made "DIR/SLUG.mp4" --cwd "REPO"` deletes the storyboard, the contact sheets and everything else made on the way. Nothing is lost: the film carries its storyboard, and the recordings are kept outside the repo for a week. `ok:false`: show the reason and go on.
3. `kept` in its JSON line is what is in `DIR` now. That should be the film, next to whatever other commands or the user put there. If it lists `SLUG.srt` or `SLUG.storyboard.json`, versions before 0.8 left them: say once that they are no longer needed and can be deleted, and leave them.

When a run stops half way, do not clean: the same command picks up from there, and git does not see the folder.

## 8. Report

Print:

1. The path to `DIR/SLUG.mp4`, its length, and the one sentence it teaches.
2. What you left out and why, one line each, if anything that matters had no room.
3. The narrator: tone, voice, backend (without a key: "text and music; a free Gemini key adds the narrator"), and the cost as `~$0.0X` when it is above zero (estimated list price): add up `estimatedUsd` of every `voice` and `render` you ran, each one counts only what it recorded itself.
4. "To change something, tell me, or later run `/show-me-how:video DIR/SLUG.mp4 <what to change>`. Only the changed lines are recorded again." (after a week: all of them)
5. The sources you used, one per line.
6. For a PR: this offer, without running it: "Drag the mp4 into the PR description to share it." (`SLUG-small.mp4`, if you made one)

If `DIR` itself is ignored by git, say that git will not see the video.
