# Drawing with an image model

Only for a repo whose `show-me-how.md` pins one (`backend: codex | gemini-api | openai-api | openrouter | manual`). These steps replace steps 3 and 4 of `SKILL.md`; steps 1, 2, 5 and 6 stay as they are, with the additions at the end of this file. There is no `BOARD`.

Read once, before drawing: `style-dna.md` and `prompt-template.md`. Read `mascot-flow.md` only if `show-me-how.md` has no `## Mascot` section, and `backends.md` whenever a generate call returns `ok:false`. Never stop the run because one panel failed: mark it pending and keep going.

## 0. Backend and references

1. Echo the `backend: ...` line from step 0.2 to the user verbatim; it already carries the install / login hint when codex is missing, outdated or signed out, so do not add advice of your own. If the line contains `running inside the Codex sandbox` (pinned or not), that is expected inside Codex: continue, and draw with the native image tool in step 3a.3(a). If the command errors instead of printing `backend:`, show the error; it means `show-me-how.md` pins a backend that is not usable (codex not installed / too old / signed out, an API key variable not set, or an unknown `image_model`). Show the error, ask them to fix it, or to set `backend: auto` and have the panels drawn in code, then stop.
2. Mascot refs: `design.mascot.references` (repo-root-relative) if non-empty, else `$PLUGIN/assets/flow/front.png`, `.../working.png`, `.../stuck.png`. Drop any path that does not exist; if none exist, pass no `--ref` at all — the character still comes from the prompt text.

## 3a. Launch every generation at once

1. For every panel, fill every `{slot}` of the template in `prompt-template.md` (including `{previous_panel}`) and write the result to `SCRATCH/NN.prompt.txt`.
2. Skip any panel whose `SCRATCH/NN.png` already exists (the user saved it by hand after a manual run); it goes straight to step 4.
3. Pick **one** of these two ways to draw, for the whole run:

   **(a) Native image tool.** If your harness gives you an image-generation tool directly (Codex: `image_gen` / `image_gen__imagegen`, present when codex runs with `--enable image_generation`), use it — no subprocess, no sandbox trouble. For each remaining panel: call the tool with the full text of `SCRATCH/NN.prompt.txt` as the prompt and the mascot refs from step 0.2 above as reference images (if the tool accepts them), landscape 16:9 (about 1536x1024). Save or copy the returned image to `SCRATCH/NN.png`, then write `SCRATCH/NN.result.json` yourself with exactly `{"ok":true,"backend":"image_gen","out":"<absolute path of NN.png>"}`. If the tool fails for a panel, write `{"ok":false,"backend":"image_gen","out":"...","stderr":"<the error, one line>"}` instead. Run the panels concurrently if the harness allows; sequentially is fine. Tell the user the backend is `image_gen (native)`.

   **(b) The script.** Otherwise start the generate commands **in the same turn, all concurrently, in the background** (Claude Code: Bash with `run_in_background: true`; other harnesses: your background-command feature, or in bash append `&` to each and launch them from one shell call). Redirect each one's stdout to its own result file:
   ```
   node "$PLUGIN/scripts/backend.mjs" generate --prompt-file "SCRATCH/NN.prompt.txt" --out "SCRATCH/NN.png" --ref "<ref1>" --ref "<ref2>" --cwd "REPO" > "SCRATCH/NN.result.json"
   ```
   Each command always exits 0. Read success from the JSON `ok` field in `SCRATCH/NN.result.json`, never from the exit code. Tell the user how many generations are running. If step 0.1 said `codex unavailable: running inside the Codex sandbox`, the script cannot reach codex from here: use (a) if you have the tool; if not, ask the user to approve running the generate command outside the sandbox (network on), or fall through to manual.
4. **Do not end your turn while any generation is running.** Completion notifications for background shells are not guaranteed to reach you (they never reach a subagent), so never rely on them. Instead, poll: read every `SCRATCH/NN.result.json` that is still missing or empty — one shell call can check all of them:
   - bash: `for f in SCRATCH/*.result.json; do echo "$f: $(cat "$f")"; done`
   - PowerShell: `Get-ChildItem SCRATCH/*.result.json | ForEach-Object { "$($_.Name): $(Get-Content $_ -Raw)" }`

   Handle any that now contain a JSON line (step 3b), then check again. A generation takes 1-3 minutes; keep checking, as many times as it takes, until every panel has its JSON line. An empty or missing file means it is still running — never treat it as a failure, and never stop and say you are "waiting".

## 3b. Collect, in whatever order they finish

Handle each result as its shell exits; do not wait for all of them before starting QA on the first.

1. `ok:false` with `promptFile` (manual backend) — collect all such panels, then tell the user once: "Prompts saved to `<promptFile>` (one per panel). Paste each into ChatGPT/Gemini, save the image as `SCRATCH/NN.png`, then re-run the same slash command; saved panels are picked up and labelled." Mark each **pending**.
2. `ok:false` with `stderr` (the backend failed) — show the last 5 lines of `stderr`, then point the user at `SCRATCH/NN.prompt.txt` and the same save path with the same re-run line. Mark **pending**.
3. `ok:true` — view `SCRATCH/NN.png` with the Read tool and check it against every item under "Must pass" and "Only for image models" in `qa-checklist.md`. If any fails, regenerate exactly once, in the background, without blocking other panels:
   - Append the matching line from "What to do about it" or "Only for image models" in `qa-checklist.md` to the end of `SCRATCH/NN.prompt.txt`. For a decorative mascot, append the retry prompt from `prompt-template.md`. For text in the image, append a stronger no-text instruction — never the mascot-central retry text. If no move matches, append the failed line itself as an instruction.
   - The retry text is only ever **appended** to the original filled prompt; never sent alone.
   - Delete `SCRATCH/NN.png` and `SCRATCH/NN.result.json` first, so a failed retry cannot be reported as `ok:true` on the stale file, then draw that panel again the same way as in step 3a.3 (native tool or script) and poll its result file as in 3a.4. If the retry is `ok:false`, handle it exactly like 3b.1/3b.2. Accept whatever the retry gives you. One retry per panel.
4. As soon as a panel's PNG is accepted, label it (step 4) — do not wait for the others.

## 4. Label (once per accepted panel)

1. Look at the PNG and write `SCRATCH/NN.labels.json`:
   ```json
   { "labels": [{ "text": "", "x": 0.0, "y": 0.0, "kind": "black" }],
     "arrows": [{ "from": [0.0, 0.0], "to": [0.0, 0.0], "kind": "flow" }] }
   ```
   `x`/`y` are 0-1 fractions of width/height, placed in empty space next to the object they describe. The canvas is about 1672x941 and a label is centred on its `x`/`y`, so keep every centre within x 0.12-0.88 and y 0.08-0.94. `kind`: `black` (names), `flow` (movement), `warn` (the gotcha or result), `note` (side info). Max 5 labels, 2 arrows. Omit `colors`/`font` — the script fills them from `show-me-how.md`.
2. Overlay:
   ```
   node "$PLUGIN/scripts/label.mjs" --in "SCRATCH/NN.png" --labels "SCRATCH/NN.labels.json" --caption "<caption>" --out "DIR/NN.EXT" --design-cwd "REPO"
   ```
   `--caption` is the panel's one-line caption from step 2; the script adds a white strip below the picture with that line in the brand font. Pass it for every panel. The output format follows the `--out` extension (`EXT` from step 0.1); the finished panel is written in that format at the generated size (a WebP panel is ~45 KB against ~700 KB as PNG).
   The result is a JSON line. If it carries a `hint` field, the labels were drawn in the system font instead of the brand font (this happens on macOS until the font is installed for the user — see `scripts/font.mjs`). Show that `hint` line to the user **once** per run, keep going, and do not try to fix it yourself.
3. View `DIR/NN.EXT` once. If a label sits on line art or runs off the edge, nudge its `x`/`y` and rerun 4.2. At most one nudge per panel.

## Additions to steps 5 and 6

- Write `DOC` only after every panel is either labelled or pending. For a pending panel, write `![<title> — pending](<REL>/.show-me-how/SLUG/NN.png)` where `<REL>` is one `..` per path segment of `DIR` relative to `REPO` (default `docs/show-me-how/<slug>` → `../../..`), followed by one line: `_Pending: prompt at <prompt file>._`
- Keep `SCRATCH` while any panel is pending, and say it is kept for the re-run.
- In the final lines also print: which backend was used (`image_gen (native)` for 3a.3a); when any result carried `usd` or `estimatedUsd`, the sum as `~$X.XX` (say `charged` when every panel had `usd`, else `estimated, approx. list prices 2026-08`); and which panels are pending with each one's prompt file, or "none pending". Then suggest, without editing anything: "Add `.show-me-how/` to your `.gitignore` to keep prompts and unlabelled generations out of the repo."
