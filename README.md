# show-me-how

[![Release](https://img.shields.io/github/v/release/ShahriarBijoy/show-me-how?display_name=tag&sort=semver)](https://github.com/ShahriarBijoy/show-me-how/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node >=20.9](https://img.shields.io/badge/node-%3E%3D20.9-brightgreen.svg)](package.json)
[![Claude Code plugin](https://img.shields.io/badge/Claude%20Code-plugin-D97757.svg)](https://code.claude.com/docs/en/plugins)
[![Tests](https://img.shields.io/badge/tests-node%3Atest-informational.svg)](test)
[![Image model: none](https://img.shields.io/badge/image%20model-none-brightgreen.svg)](#drawn-in-code)

A Claude Code plugin that explains code, features and PRs as short mascot comics, or as narrated cartoons, instead of walls of text. Everything is drawn in code: no image model, no key, no cost. This README is one.

[![Flow looks for Codex everywhere, is told Codex is the room it is standing in, and faints](assets/readme/video/pr-9.webp)](assets/readme/video/pr-9-the-missing-codex.mp4)
A real pull request of this repo, [#9](https://github.com/ShahriarBijoy/show-me-how/pull/9), explained by the plugin: 213 added lines in 92 seconds. [Watch it with sound](assets/readme/video/pr-9-the-missing-codex.mp4). It came from one command: `/show-me-how:video 9`.

[![A narrator shouts JUMP!, but Flow is still carrying a piano](examples/how-the-narrator-and-the-cartoon-stay-in-sync/05.webp)](examples/how-the-narrator-and-the-cartoon-stay-in-sync/how-the-narrator-and-the-cartoon-stay-in-sync.md)
Or as a comic to read: one panel of [How the narrator and the cartoon stay in sync](examples/how-the-narrator-and-the-cartoon-stay-in-sync/how-the-narrator-and-the-cartoon-stay-in-sync.md), made with `/show-me-how:explain`.

## Why

I have a bit of ADHD. A long design doc or a dense README is hard for me to get through, even when I care about what's in it; the attention runs out before the paragraphs do.

![Flow lies flattened under a tower of paper while a clock says page 2 of 40](assets/readme/why/01.webp)

A picture of the idea, with a mascot acting it out, works for me like nothing else: I get it in one glance and it sticks. That's what this tool is for — dev teams handing knowledge to each other: the teammate who joins next week, the reviewer with 10 minutes, and anyone who reads the way I do. Instead of a long document nobody finishes, you share a short storyboard.

![Flow carries a four-panel strip to a teammate, who gets it at once](assets/readme/why/02.webp)

## Install

**Claude Code**: one line in a terminal.

```
claude plugin install show-me-how --marketplace ShahriarBijoy/show-me-how
```

Then open Claude Code in any repo and try `/show-me-how:video why a cache lies`.

Already inside Claude Code? `/plugin install show-me-how --marketplace ShahriarBijoy/show-me-how` does the same. If your version does not know `--marketplace` (it needs 2.1.292), run `claude update`, or use the two older commands: `/plugin marketplace add ShahriarBijoy/show-me-how`, then `/plugin install show-me-how@show-me-how`.

**Codex CLI** (>= 0.149)

```
codex plugin marketplace add ShahriarBijoy/show-me-how
codex plugin add show-me-how@show-me-how
```

Or by hand in `~/.codex/config.toml`:

```toml
[marketplaces.show-me-how]
source_type = "git"
source = "https://github.com/ShahriarBijoy/show-me-how.git"

[plugins."show-me-how@show-me-how"]
enabled = true
```

In Codex, skills are called with `$`, not `/`: `$show-me-how:init`, `$show-me-how:explain label overlay`, or just say it in plain words. It asks once per run to approve writing under the docs folder: say yes.

**OpenCode, Cursor, and any other agent that reads `SKILL.md`**

```
npx skills add ShahriarBijoy/show-me-how
```

This copies the skills into the agent's own folder. The scripts they use are fetched into `~/.show-me-how/` on first run.

Needs Node >=20.9 and nothing else: the npm packages come with the plugin, and the first cartoon fetches ffmpeg if you have none. From a clone: `git clone https://github.com/ShahriarBijoy/show-me-how.git && cd show-me-how && npm install && claude --plugin-dir .`

## Commands

| Command | Does | Example |
|---|---|---|
| `/show-me-how:init` | Optional. Sets up `show-me-how.md` (your mascot, font, colors) and draws one test panel. | `/show-me-how:init` |
| `/show-me-how:explain <topic>` | Explains a feature or concept as a storybook, in chat and on disk. | `/show-me-how:explain label overlay` |
| `/show-me-how:write-doc [path\|folder\|topic]` | Writes the storybook to `docs/show-me-how/<topic>/`. | `/show-me-how:write-doc scripts/` |
| `/show-me-how:pr-review [pr\|url]` | Draws what a PR does. Never posts or commits. | `/show-me-how:pr-review 412` |
| `/show-me-how:video [topic\|path\|pr] [tone]` | Makes a narrated cartoon of it, as long as the explanation needs. | `/show-me-how:video 412 sarcastic` |

## How it works

![Flow walks away from a tower of code with one page held overhead](assets/readme/how/01.webp)
1. Reads the files or commits you point at and writes a brief under 200 words.

![Three sticky notes on the wall, setup, action, twist, and Flow holding up the fourth, payoff](assets/readme/how/02.webp)
2. Turns the brief into beats (setup, action, twist, payoff), one panel each.

![A card that says who: mascot, act: push, what: box, and Flow doing exactly that](assets/readme/how/03.webp)
3. Writes each panel as a few lines of JSON, draws them all in seconds, looks at the result and fixes what does not read.

![One page stands on the left, and Flow throws a pile of paper into a bin marked the rest](assets/readme/how/04.webp)
4. Writes one markdown doc and deletes everything it made on the way. Ask for a single HTML file when you want to send it to somebody.

Output: `docs/show-me-how/<topic>/<topic>.md` with `01.webp`, `02.webp`… inline, and nothing else. Every picture drawn in code carries what it was drawn from, so you can still say "make the box in panel 3 bigger" next month.

What that looks like: [six panels on how the narrator and the cartoon stay in sync](examples/how-the-narrator-and-the-cartoon-stay-in-sync/how-the-narrator-and-the-cartoon-stay-in-sync.md), and [more examples](examples/README.md).

## Cartoons

[![Flow leans on the cache, pleased with itself, until the bill lands on it](assets/readme/video/preview.webp)](assets/readme/video/the-cache-that-lied.mp4)
It does topics too: why a cache lies, [in 67 seconds, with sound](assets/readme/video/the-cache-that-lied.mp4), from the [example storyboard](skills/video/references/example.storyboard.json) that ships with the skill.

`/show-me-how:video` turns a PR, a file or a topic into a cartoon: Flow acts it out and never says a word, a narrator tells the story and enjoys it far too much. With nothing after it, it explains what you and the agent just did.

It is made for the person who has to understand the change and will not read the diff. One example goes through the whole story, first as it was before and then as it is now. When a service or a technical term comes up, the narrator says what it is, what it does here and why it was picked. And the agent lists everything that matters first, so a good story never costs you an important detail.

You get one file, `docs/show-me-how/<topic>/<topic>.mp4` (1080p, captions burned in). The storyboard travels inside it: run `/show-me-how:video docs/show-me-how/<topic>/<topic>.mp4 make the ending shorter`, and only the changed lines are recorded again. (The recordings wait in `~/.show-me-how/` for a week, outside your repo.) While it works, everything else lives in a hidden folder that git does not see and that is deleted at the end.

**Pick the narrator** in the command, or answer the one question it asks: `sarcastic` (default), `documentary`, `noir`, `hype`, `corporate`, `bedtime`, or `plain` for no jokes. A film is as long as its explanation needs, mostly two to five minutes. Add `short` for a minute, `long` for five, or say a time.

| Needs | For |
|---|---|
| `ffmpeg` | writing the video. Yours if it is on PATH; if not, the first cartoon fetches one into `~/.show-me-how/` (about 80 MB, once, no admin rights) |
| a Gemini key ([free, takes a minute](https://aistudio.google.com/apikey)) | the narrator. In Claude Code run `/plugin configure show-me-how@show-me-how`, paste it and start a new session; anywhere else set `GEMINI_API_KEY`. The free tier allows ten requests a day; a one-minute video takes one to three, one of four minutes three or more. On a paid key that is 3 to 8 cents a minute at list price: a line that cannot be cut out cleanly is read again. `OPENROUTER_API_KEY` works too |
| no key at all | nothing is missing but the voice: the script is on screen and the music carries it, like a silent film |

## Drawn in code

![Flow walks past a signpost towards "code: free"; the other arm says "image model"](assets/readme/setup/01.webp)

Flow is a puppet with joints, springs and 46 things it can do (`push`, `faint`, `stare`). The furniture is code too, and so are the music and the sound effects. That makes it the same mascot in every picture, it costs nothing, and it works offline. A panel takes about a second, a one-minute film about a minute.

The one thing a puppet cannot do is look exactly like your existing artwork. For that, pin an image model with `backend:` in `show-me-how.md`:

| `backend:` | Needs | ~Cost per panel |
|---|---|---|
| `auto` | nothing | free, drawn in code |
| `codex` | `npm i -g @openai/codex && codex login` with a **paid ChatGPT plan** | included in the plan |
| `gemini-api` | `GEMINI_API_KEY` ([key](https://aistudio.google.com/apikey)) | $0.03–0.13 · Nano Banana 2 |
| `openai-api` | `OPENAI_API_KEY` ([key](https://platform.openai.com/api-keys)) | $0.01–0.30 · GPT Image 2 |
| `openrouter` | `OPENROUTER_API_KEY` ([key](https://openrouter.ai/keys)) | $0.03–0.10 · Nano Banana 2, GPT Image 2, Seedream 5.0 Pro, 40+ more |
| `manual` | nothing | free · paste the prompt file into any image tool, save the result back |

Prices are list prices as of 2026-08. Details, and how it works inside Codex's sandbox: [backends.md](skills/illustrate/references/backends.md). Up to version 0.6, `auto` used an image model when it found one; pin it to keep that.

## Your own mascot

![A grey robot waves in the spotlight while Flow leaves the stage](assets/readme/setup/02.webp)

`show-me-how.md` at the repo root (run `/show-me-how:init`, or write it by hand):

```markdown
## Mascot
name: Pixel
description: a squat grey robot on tank treads, one big round lens for an eye, stubby claw arms; calm, methodical
never: smiling, humanoid face, wheels instead of treads, standing idle

## Video
rig: "box #8A8F98 one-eye treads claws antenna"
```

`rig:` is the puppet, for panels and cartoons alike; `init` writes it from your description and shows you the character in twelve poses. A body is one of `blob round box tall drop ghost cloud`, then a color, then `one-eye`, `treads`, `wheels` or `no-legs`, `claws`, and any of `antenna`, `ears`, `horns`, `tuft`. Fonts, colors and the output folder live in the same file. (Before 0.5 this file was `design.md`; a legacy one starting with `# show-me-how design` still loads, and any other `design.md` is ignored.)

## Troubleshooting

**macOS labels render in Helvetica instead of Caveat.** Only with a pinned image model: its labels go through sharp, which finds fonts through CoreText, so the font must be installed once for your user: `node "<plugin dir>/scripts/font.mjs" install`.

## Credits

The illustration method is adapted from **Ian Xiaohei Illustrations** by Ian (伊恩): https://github.com/helloianneo/ian-xiaohei-illustrations (MIT). Flow, the default mascot, is original to show-me-how. MIT licensed; see [NOTICE.md](NOTICE.md).
