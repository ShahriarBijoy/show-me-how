---
name: init
description: "Set up show-me-how for this repo: creates show-me-how.md (mascot, font, colors, tone, output folder) and draws one test panel."
disable-model-invocation: true
---

# /show-me-how:init

`REPO` = absolute path of the git root (`git rev-parse --show-toplevel`). Run every command from there.

`PLUGIN` = the plugin's install folder: the `CLAUDE_PLUGIN_ROOT` environment variable if set (Claude Code), otherwise two directories above this SKILL.md (Codex, OpenCode, others). If that folder has no `scripts/` (`npx skills add` copies only the skills), `PLUGIN` is `<home folder>/.show-me-how/plugin`: run `git -C "PLUGIN" pull --quiet --ff-only` if it exists, else `git clone --quiet --depth 1 https://github.com/ShahriarBijoy/show-me-how.git "PLUGIN"`.

Questions below: use your harness's question tool when it has one (Claude Code: `AskUserQuestion`; Codex: `request_user_input`); otherwise ask in plain text and wait for the reply before continuing.

## 0. Existing config

Run `node "$PLUGIN/scripts/design.mjs" "REPO"` and read its `file` field. Do not look for the file yourself: a repo may have its own unrelated `design.md` (a product design doc), and that is not ours -- `file` is `null` in that case and you proceed as if no config exists. Never read, edit or overwrite a `design.md` that `file` does not point at.

- `file` is `null`: continue to step 1.
- `file` ends in `show-me-how.md`: say so and ask one question: overwrite, or edit by hand? If they choose edit, stop. Only proceed on an explicit "overwrite" answer.
- `file` ends in `design.md` (a legacy show-me-how config, recognised by its `# show-me-how design` first line): say that the config file is now called `show-me-how.md` and ask the same overwrite-or-edit question. On "overwrite", write `REPO/show-me-how.md` in step 2 and tell the user the old `design.md` can be deleted; do not delete it yourself.

## 1. Ask (one at a time)

1. Mascot: (a) Flow, the default (recommended) (b) Describe your own (c) I have 1-3 reference images. For (b) ask for 1-2 sentences describing shape, eyes, limbs, expression. For (c) ask for the paths and look at them, then propose that description yourself.
2. Everything else: "Colors orange / red / blue, a handwritten font, a deadpan tone, files in `docs/show-me-how/`. Keep these?" (a) Keep (recommended) (b) Change some. Only for (b), ask which, and for the values: three hex colors for flow / warn / note; a local `.ttf`/`.otf` path; 2-3 words of tone; a folder.

## 2. Write show-me-how.md

Copy `$PLUGIN/templates/show-me-how.md` to `REPO/show-me-how.md` and edit in the answered fields; keep all comments and every field the user did not change.

## 3. Dependencies, mascot, cartoons

1. If `$PLUGIN/node_modules/sharp` or `$PLUGIN/node_modules/opentype.js` is missing, run `npm install --silent` with cwd `$PLUGIN`.
2. `node "$PLUGIN/scripts/work.mjs" start --dir "REPO/.show-me-how/init" --cwd "REPO"` makes a work folder that git does not see.
3. Only for a mascot of their own: panels and cartoons are drawn in code, by a puppet. Turn the description into a rig line (see "Cast" in `$PLUGIN/skills/video/references/storyboard.md`) and write it as `rig:` under `## Video`. Then `node "$PLUGIN/scripts/video.mjs" mascot --out "REPO/.show-me-how/init/mascot.png" --cwd "REPO"` draws it in twelve poses. Look at it, improve the line until it resembles the description, show the user the picture and ask **one** question: "This is <name> as a puppet. (a) Good (b) Change something (c) I need my exact artwork." For (b) ask what, and draw it again. For (c) read "Setting one up" in `$PLUGIN/skills/illustrate/references/backends.md` and follow it; cartoons still use the puppet.
4. Cartoons (`/show-me-how:video`): `node "$PLUGIN/scripts/video.mjs" check --cwd "REPO"` -> one JSON line. Show its `ffmpeg` and `voice` values. `ok:false` with `install`: ffmpeg is missing, say so in one line and run that command (about 80 MB, once, no admin rights). `ok:false` with `stderr`: a setting under `## Video` is wrong, fix it. If `needsKey` is true, say: "Cartoons will have text and music, but no narrator. For the narrator, get a free Gemini API key, it takes a minute:" and how to: create it at https://aistudio.google.com/apikey, then in Claude Code run `/plugin configure show-me-how@show-me-how`, paste it there and start a new session (Claude Code keeps it with its own login); in any other agent set `GEMINI_API_KEY` in the environment and restart the agent. Both are optional here: continue either way.

## 4. Test panel

OUTDIR = `REPO/.show-me-how/init/test`: this panel is only there to be looked at, so it stays out of the docs.

Invoke the `illustrate` skill (`skills/illustrate/SKILL.md`) from its step 0, with this brief block:

```
MODE: explain
TOPIC: show-me-how test
SOURCES: (none)
BRIEF: A mascot hands a reader one clear picture instead of three paragraphs.
MAX_IMAGES: 1
OUTDIR: <that value>
```

Per illustrate step 0.3, OUTDIR is used as DIR instead of the slug-derived path.

## 5. Report

Show the user the test picture (`OUTDIR/01.webp`; give its path if you cannot show it) and ask **one** question with your harness's question tool: "This is how your pictures will look. (a) Good (b) Change something". For (b) change `show-me-how.md`, draw it again and ask again. No question tool or nobody to answer: go on.

Then `node "$PLUGIN/scripts/work.mjs" clean --dir "REPO/.show-me-how/init" --made "REPO/show-me-how.md" --cwd "REPO"`: `show-me-how.md` is the only file this command leaves. Print exactly: its path, and these next commands:

```
/show-me-how:explain <topic>
/show-me-how:write-doc <path or topic>
/show-me-how:video <topic, path or PR number>
/show-me-how:init          (rerun any time to change show-me-how.md)
```
