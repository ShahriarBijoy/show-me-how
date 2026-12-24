# Image models

Panels are drawn in code unless `backend:` in `show-me-how.md` pins one of these. Worth it for one thing: a mascot that must look exactly like existing artwork.

| `backend:` | Ready when | Needs | Refs | Cost |
|---|---|---|---|---|
| codex | `codex` >= 0.149 on PATH **and** `codex login` done | paid ChatGPT plan (Plus or higher) -- codex's image tool is not available on Free or API-key logins | yes (`--ref`) | covered by the plan |
| gemini-api | `GEMINI_API_KEY` set | Gemini API key (https://aistudio.google.com/apikey); no free tier for image models | yes, sent as inline image parts | ~$0.03-0.13/panel by `image_model` |
| openai-api | `OPENAI_API_KEY` set | OpenAI API key (https://platform.openai.com/api-keys) | yes, via `images/edits` | ~$0.01-0.30/panel by `image_model` + `image_api_quality` |
| openrouter | `OPENROUTER_API_KEY` set | OpenRouter key (https://openrouter.ai/keys); one key for Gemini, GPT Image, FLUX, Seedream, ... | yes, as data-URL `input_references` | vendor list price; the real `usd` is reported per panel |
| manual | always | any image tool the user has (ChatGPT, Gemini, ...) | user's tool | -- |

`node "$PLUGIN/scripts/backend.mjs" detect --cwd "REPO"` checks the pinned one (`codex --version` and `codex login status`, or that the key variable is present) and prints what is missing. A wrong key shows up as `HTTP 401/403 ... check GEMINI_API_KEY` on the first generate, and that panel falls back to manual. Codex is never installed on the user's behalf: `/show-me-how:init` asks first.

`show-me-how.md ## Output` fields: `backend:` (`auto | codex | gemini-api | openai-api | openrouter | manual`; `auto` = drawn in code), `image_model:` (empty = the backend's default: `gemini-3.1-flash-image` / `gpt-image-2` / `google/gemini-3.1-flash-image`; openrouter accepts any `vendor/model` id), `image_api_quality:` (`low | medium | high`, openai-api only), plus the existing `codex_model:` / `codex_reasoning:`. Costs are approximate list prices as of 2026-08; the generate JSON carries `estimatedUsd` per panel for API backends, and `usd` (the real charge) for openrouter.

Generate one panel (`<scratch>` = `<repo>/.show-me-how/<slug>`):
```
node "$PLUGIN/scripts/backend.mjs" generate --prompt-file <scratch>/NN.prompt.txt --out <scratch>/NN.png --ref <img> [--ref <img>] --cwd <repo root>
```
The CLI always exits 0; read success from the JSON `ok` field, never from the exit code. When run in the background, redirect stdout to `<scratch>/NN.result.json` and poll that file until the JSON line appears (a missing or empty file means still running) -- do not wait for a shell completion notification; it may never arrive.

**Running inside Codex itself:** the outer session's default sandbox turns the network off and hides `codex` from nested commands, so `detect` prints `codex unavailable: running inside the Codex sandbox ...`. Use the harness's native `image_gen` tool instead (step 3a.3a in `image-models.md`; available when codex was started with `--enable image_generation`), or have the user approve running the generate command outside the sandbox. The API-key backends need network too, so the same applies to them.

codex runs sandboxed to the panel's output folder; it cannot write elsewhere in your repo. The codex backend requires codex >= 0.149 (`--enable image_generation`, bundled `$imagegen` skill). It reads two optional `## Output` fields from `show-me-how.md`: `codex_model:` (empty = codex's own default; passed as `-m`) and `codex_reasoning:` (default `low`; passed as `-c model_reasoning_effort=`). These pick the codex *agent* model and how hard it thinks — the image model itself is chosen by codex's built-in `image_gen` tool and is not configurable here, so `low` is usually right and cheapest.

Result is a JSON line. `ok:true` → continue to labels. `ok:false` with `promptFile` (manual) → tell the user: "Prompt saved to <promptFile>. Paste it into ChatGPT/Gemini, save the image as `<out>`, then re-run the same slash command (e.g. `/show-me-how:explain <topic>`); the saved panel is picked up and labelled." and continue building the doc with `![<title> — pending](<rel>/.show-me-how/<slug>/NN.png)` (`<rel>` = one `..` per segment of the doc folder relative to the repo root). `ok:false` with `stderr` (the backend failed) → show the last 5 lines of stderr and fall back to manual for this panel.

Compatible: users who have `openai/codex-plugin-cc` installed can alternatively ask `/codex:rescue` to run the same prompt; not required.

## Setting one up

`/show-me-how:init` comes here when the user needs their exact artwork.

1. Put the reference images under `references:` in `## Mascot`.
2. Ask **one** question:

   "Your exact artwork needs an image model. One of: (a) the Codex CLI signed in with a **paid ChatGPT plan** (Plus or higher) -- no per-image cost; (b) a **Gemini API key** -- about $0.03-0.13 per panel; (c) an **OpenAI API key** -- about $0.01-0.30 per panel; (d) an **OpenRouter key** -- one key for Gemini, GPT Image, FLUX, Seedream and more at vendor prices; (e) none / not now -- I write prompt files you paste into ChatGPT or Gemini yourself (manual). Prices are approximate list prices as of 2026-08."

   - (a): fix only what the detect line said is missing, in this order, then rerun detect and show the new line:
     - not found -> run `npm i -g @openai/codex` yourself (ask permission first), then re-check.
     - too old -> run `npm i -g @openai/codex@latest` yourself (ask permission first), then re-check.
     - not logged in -> `codex login` is interactive and opens a browser, so you cannot run it. Tell the user to run it in their terminal (Claude Code: `! codex login`; Codex: a second terminal), wait for them to say it is done, then re-check.
     Write `backend: codex` into `## Output` first; detect only checks what is pinned. If detect still does not say `backend: codex` after one round, say so, keep the pin and say that panels start working once codex is ready; `backend: auto` goes back to drawing in code.
   - (b): ask one more question, the model: "Nano Banana 2 (`gemini-3.1-flash-image`, ~$0.07/panel, ~$0.35 per 5-panel doc; best character consistency) / Nano Banana 2 Lite (`gemini-3.1-flash-lite-image`, ~$0.03/panel, ~$0.17 per doc) / Nano Banana Pro (`gemini-3-pro-image`, ~$0.13/panel, ~$0.67 per doc)". Write `backend: gemini-api` and `image_model: <id>` into `## Output` of `REPO/show-me-how.md`. Then say: get a key at https://aistudio.google.com/apikey and set `GEMINI_API_KEY` in the environment (the agent must be restarted from a shell where it is exported). Re-run detect. If it now says `backend: gemini-api`, continue; otherwise say the key is not visible yet, leave the pin in place, and skip the test panel -- the next run picks it up.
   - (c): ask one more question, the model and quality: "GPT Image 2 (`gpt-image-2`; medium ~$0.10/panel, low ~$0.02, high ~$0.30) / GPT Image 1.5 (`gpt-image-1.5`; same tiers) / GPT Image 1 mini (`gpt-image-1-mini`; medium ~$0.02/panel, low ~$0.01, high ~$0.05)". Write `backend: openai-api`, `image_model: <id>` and `image_api_quality: <tier>` into `## Output`. Then say: get a key at https://platform.openai.com/api-keys and set `OPENAI_API_KEY` (same restart note). Re-run detect and proceed exactly as in (b).
   - (d): ask one more question, the model: "Nano Banana 2 (`google/gemini-3.1-flash-image`, ~$0.07/panel, ~$0.35 per 5-panel doc; best character consistency per dollar, recommended) / GPT Image 2 (`openai/gpt-image-2`, ~$0.10/panel, ~$0.50 per doc; top of the image-edit arena) / Seedream 5.0 Pro (`bytedance-seed/seedream-5-0-pro`, ~$0.05/panel, ~$0.23 per doc; best price-to-quality) / Nano Banana 2 Lite (`google/gemini-3.1-flash-lite-image`, ~$0.03/panel, ~$0.17 per doc; budget) / another id from https://openrouter.ai/api/v1/images/models". Write `backend: openrouter` and `image_model: <id>` into `## Output`. Then say: get a key at https://openrouter.ai/keys and set `OPENROUTER_API_KEY` (same restart note). Re-run detect and proceed exactly as in (b). Each panel reports the real charge.
   - (e): set `backend: manual` in `## Output` of `REPO/show-me-how.md`. `auto` goes back to drawing in code any time.

   Never ask for, echo, or write the key itself anywhere.
3. Label font (only image-model panels need it installed): `node "$PLUGIN/scripts/font.mjs" check --design-cwd "REPO"` -> one JSON line. `ok:true` -> nothing to do. `ok:false` means sharp cannot use the font file on this machine (macOS: it resolves fonts through CoreText and ignores font files, so every label would come out in Helvetica). Then:
   - If `installDir` is non-null, ask one question: "The label font (`<font>`) has to be installed for your user on this machine, or labels will render in the system font. Copy it into `<installDir>` now? (a) Yes (b) No, I'll do it myself." On (a) run `node "$PLUGIN/scripts/font.mjs" install --design-cwd "REPO"` and show its `ok` result; if still `ok:false`, show the `hint` line. On (b) show the `hint` line and continue.
   - If `installDir` is null, show the `hint` line and continue.
