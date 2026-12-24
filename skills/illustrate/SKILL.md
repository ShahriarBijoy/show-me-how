---
name: illustrate
description: Engine for show-me-how. Plans as many mascot panels as the story needs (typically 3-6, max 8) for a brief as a short storybook, draws them in code (no image model or key needed), and writes one doc with the panels in sequence. Invoked by /show-me-how:explain, /show-me-how:write-doc and /show-me-how:pr-review; also usable when the user asks to "illustrate", "draw how X works", or "make an explainer image".
---

# illustrate

Input is a brief block:

```
MODE: explain | doc
TOPIC: <text>
SOURCES: <list of files/commits read>
BRIEF: <=200 words
MAX_IMAGES: n   (hard cap; the beat sheet decides the real count)
OUTDIR: <optional, overrides DIR>
```

If you were not given one, build it first: read the files the user points at, write BRIEF (<=200 words: what it is, who it is for, the 3-6 ideas a reader must get, the one gotcha), set `MODE=explain`, `MAX_IMAGES=8`.

`MODE` changes only one thing: `explain` echoes the finished doc in chat (step 6); `doc` prints its path. Both always save the file.

The panels are drawn in code, by the same puppets as `/show-me-how:video`: no image model, no key, no cost. Only when `show-me-how.md` pins an image model do steps 3 and 4 come from `references/image-models.md` instead.

Read once, before drawing: `references/composition-patterns.md`, `references/panels.md` and `references/qa-checklist.md`.

`REPO` below is the absolute path of the git root (`git rev-parse --show-toplevel`). Run every command from there.

`PLUGIN` is the plugin's install folder (the one holding `scripts/`, `assets/`, `skills/`). Resolve it once: if the `CLAUDE_PLUGIN_ROOT` environment variable is set (Claude Code), use that; otherwise it is two directories above this SKILL.md file (Codex, OpenCode and other harnesses). If that folder has no `scripts/` (`npx skills add` copies only the skills), `PLUGIN` is `<home folder>/.show-me-how/plugin`: run `git -C "PLUGIN" pull --quiet --ff-only` if it exists, else `git clone --quiet --depth 1 https://github.com/ShahriarBijoy/show-me-how.git "PLUGIN"`. Shell note: on Windows your shell may be PowerShell — every command below is a plain `node ...` invocation that works in bash and PowerShell alike; where a loop is shown, both forms are given.

## 0. Resolve brand, backend, folders

Before any script call below: if `$PLUGIN/node_modules/sharp` or `$PLUGIN/node_modules/opentype.js` is missing, run `npm install --silent` with cwd `$PLUGIN` first.

1. `node "$PLUGIN/scripts/design.mjs" "REPO"` -> JSON (`file`, `mascot`, `font`, `colors`, `tone`, `output.docs`, `output.imageFormat`, `video.rig`). `EXT` = `output.imageFormat` (`webp` by default; `png` if the user set it). If `file` is `null`, say once: "No show-me-how.md found; using Flow + Caveat defaults. Run /show-me-how:init to customize." Trust `file`, not the disk: a repo's own unrelated `design.md` is not our config.
2. `node "$PLUGIN/scripts/backend.mjs" detect --cwd "REPO"` -> prints `backend: ...`. `backend: code` is the normal case: go on. Anything else, or an error, means `show-me-how.md` pins an image model: read `references/image-models.md` now and follow it for the rest of this step and for steps 3 and 4.
3. `node "$PLUGIN/scripts/slug.mjs" "<TOPIC>"` -> `SLUG`.
   - `DIR` = `<design.output.docs>` joined with `SLUG` with exactly one `/` between them (`output.docs` may end in `/`) (e.g. `docs/show-me-how/label-overlay`), or `OUTDIR` if the brief block has one.
   - `DOC` = `DIR/SLUG.md` (e.g. `docs/show-me-how/label-overlay/label-overlay.md`).
   - `SCRATCH` = `REPO/.show-me-how/SLUG`, `BOARD` = `SCRATCH/panels.json`. `node "$PLUGIN/scripts/work.mjs" start --dir "SCRATCH" --cwd "REPO"` makes the work folder and hides it from git. Everything you write on the way goes in there; `DIR` only gets the finished page and its pictures.

## 1. Beats

Turn BRIEF into a beat sheet using "Beat sheet" in `references/composition-patterns.md`. There is no target number: use as many panels as the story needs, one beat each — a small helper needs 2-3, a multi-step feature 5-6. Never pad to fill and never squeeze two beats into one panel. `MAX_IMAGES` is only a hard cap. Panels form one continuous scene: same mascot, main object may carry over, the mascot's action must change every panel. One panel = one beat.

## 2. Panel list (show it, do not ask)

Print this, then continue without waiting for approval:

```
NN  <beat>  <structure>   "<title>"
    <mascot>: <what it physically does>
    Labels: <0-3 short labels, <=5 words each>
    Caption: <one line, <=12 words — baked into the panel in the brand font>
    Text: <1-2 sentences, <=40 words — the description under the panel in the doc>
```

`NN` is the zero-padded panel number (`01`, `02`, ...). `<beat>` is setup / action / twist / payoff.

## 3. Write the panels

Write `BOARD`, one JSON file with every panel. `references/panels.md` has the format and a finished example. Only acts and props that `node "$PLUGIN/scripts/video.mjs" catalog acts` and `... catalog props` print exist: run both once before writing.

- The mascot's act **is** the idea: it pushes, carries, guards, drops the thing. It never stands beside it. Each panel gets a different act.
- Put the real names and numbers on the props (`label`), and at most three `label`s or arrows around them.
- If `mascot` is not Flow and `video.rig` is empty, turn its description into a rig line (see "Cast" in `$PLUGIN/skills/video/references/storyboard.md`), use it as `cast.mascot`, respect its `never:` line, and suggest at the end that the user adds it as `rig:` under `## Video` in `show-me-how.md`. If the mascot also has `references` images, add: "A puppet is a simple version of your artwork. For the exact artwork, pin an image model with `backend:`."

## 4. Draw and look

```
node "$PLUGIN/scripts/panels.mjs" --panels "BOARD" --out "DIR" --sheet "SCRATCH/sheet.png" --cwd "REPO"
```

It takes seconds and prints one JSON line. `ok:false`: fix every entry in `errors` and run it again. `ok:true`: the panels are `DIR/01.EXT`, `DIR/02.EXT`, ... Read `warnings` and each panel's `notes`: they find what sticks out of the frame, stands inside something else or has a label written across it, and nothing more. The rest needs eyes: open `SCRATCH/sheet.png` for the story, then every `DIR/NN.EXT` on its own (small faults do not show on the sheet), and go through `references/qa-checklist.md`. Fix `BOARD` and draw again until every panel passes. Drawing is free, so do not settle: two or three rounds are normal. `--only 2,4` redraws just those; the sheet still shows all of them.

## 5. Write the storybook

Write `DOC` exactly in this shape — no `##` section headings; each panel is the image, then its caption as a `###` line (so it reads large), then its text:

```
# <Title>

<hook: 1-2 sentences — what this is and why the reader cares>

![<panel 1 title>](01.EXT)

### <caption 1>

<text 1>

![<panel 2 title>](02.EXT)

### <caption 2>

<text 2>

**Remember:** <the one gotcha, one sentence>

<details><summary>Sources</summary>

- <each file/commit from SOURCES, one per line>
</details>
```

Word budget: caption <=12 words, text <=40 words per panel; hook + Remember <=60 words together. Every panel gets a caption and a text — an image alone is not a beat. Plain language, no jargon dumps. Image links are relative to `DIR`, so no folder prefix, and use the real extension (`01.webp` by default).

## 6. Clean up, finish

1. `node "$PLUGIN/scripts/work.mjs" clean --dir "SCRATCH" --made "DIR" --cwd "REPO"` deletes the work folder. Nothing is lost: every panel drawn in code carries what it was drawn from. (Skip this while an image model's panels are pending: the next run needs the folder.) `ok:false`: show the reason in one line and continue.
2. `kept` in its JSON line is what is in `DIR` now: `SLUG.md` and the `NN.EXT` files. Delete an `NN.EXT` left over from an earlier, longer version of this storybook, and what version 0.1 left (`NN-*.png`, `NN-*.svg`, `README.md`, a `raw/` folder). `SLUG.mp4` is the cartoon made by `/show-me-how:video`: leave it, no need to mention it. `SLUG.html`, `SLUG.panels.json`, `SLUG.srt` and `SLUG.storyboard.json` come from versions before 0.8: say once that they are no longer needed and can be deleted, and leave them. Anything else is the user's: leave it and tell them it is there.
3. `MODE=explain`: print the full contents of `DOC` in chat. `MODE=doc`: do not.
4. Print: how many panels were drawn, the path to `DOC`, and "To change a picture or a caption, tell me what is wrong. To send it to somebody, ask me for one HTML file." Then one last line: "Want it as a narrated cartoon? `/show-me-how:video <the same topic, path or PR number>`". Do not commit anything.

## Later: change it, or send it

- Change a storybook that is already there: `start` the work folder as in step 0.3, then `node "$PLUGIN/scripts/work.mjs" open --from "DIR" --out "BOARD" --cwd "REPO"` gets the panels back out of the pictures. Edit `BOARD`, draw again (step 4, `--only` for the panels you touched), update `DOC` if a caption changed, and clean up (step 6). `ok:false`: panels from before 0.8 have their `SLUG.panels.json` next to them, copy that to `BOARD`; an image model's panels have no such file, so draw the one that has to change again from its caption in `DOC`.
- One file to send: `node "$PLUGIN/scripts/export.mjs" --doc "DOC"` writes `DIR/SLUG.html` with every picture inside. Only when somebody asks for it.
