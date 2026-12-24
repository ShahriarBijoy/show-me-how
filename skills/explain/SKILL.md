---
name: explain
description: Explain a feature, module, or concept from this repo as a storybook — as many mascot panels as the topic needs, with captions — shown in chat and saved under docs/show-me-how/<topic>/<topic>.md.
disable-model-invocation: true
---

# /show-me-how:explain $ARGUMENTS

TOPIC = "$ARGUMENTS". If empty, ask the user for a topic and stop — do not guess one.

## 1. Gather (read-only, at most 5 files)

1. Pick the 1-4 words that name the thing (from a whole sentence, only the nouns that matter) and grep the repo for them (case-insensitive, short ones as whole words: `sync` is not `async`) across `*.md`, `docs/`, and code files (`*.ts`, `*.tsx`, `*.js`, `*.mjs`, `*.py`, `*.go`, `*.rs`, `*.java`, `*.cs`, `*.rb`, `*.php`), excluding tests, `node_modules`, `dist`, `build`, `.git`, `.superpowers/`, `**/plans/`, `**/specs/`, and `*-report.md` — planning and report files describe work about the topic, not the topic. Grep only — never edit or write during this step.
2. Rank hits: README > `docs/` > ADR > the code that does the work > everything else. The code that does the work has most of the words in its file name, comments and function names; the number of matching lines says little. Follow an import when the README or a hit points at a better file.
3. Read the top 5 files, or just the relevant sections of larger ones. Record each path read as SOURCES.
4. If nothing matches, tell the user exactly what you searched (the terms and the globs) and ask them to point at a file or folder instead. Stop.

## 2. Brief

Write BRIEF (<=200 words): what it is, who uses it, the ideas a newcomer must get (as many as the topic really has), the one gotcha.

## 3. Illustrate

Invoke the `illustrate` skill (`skills/illustrate/SKILL.md`) from its step 0, with this brief block:

```
MODE: explain
TOPIC: <TOPIC>
SOURCES: <the paths from step 1.3>
BRIEF: <the text from step 2>
MAX_IMAGES: 8
```

Illustrate prints the finished storybook in chat and saves it as `<docs>/<slug>/<slug>.md`; do not duplicate its output.
