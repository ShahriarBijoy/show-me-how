# How the narrator and the cartoon stay in sync

`/show-me-how:video` has a voice read a script and a puppet act it out. The two are made separately, so something has to make the fall land on the right word.

![Too late](01.webp)

### "Jump!" is no help when it comes after the fall.

A gag has to land on its word. Spread the words evenly over a recording and each one is about half a second off: 480 ms, measured on Windows' own voices.

![One long reading](02.webp)

### The script is read in one go, then cut at long pauses.

With a Gemini or OpenRouter voice, a normal script is one request, with a long pause between lines. The tool cuts there. When it is not sure where a line ends, it has each half read again.

![The voice goes first](03.webp)

### The voice comes first; the film is made just as long.

Every part of the cartoon lasts as long as its spoken line, or its longest act if that takes more time. The words are never stretched or squeezed to fit a picture.

![Listening for commas](04.webp)

### A quiet spot in the voice is where the comma goes.

The recording comes back without word times. Speakers pause at commas and full stops, so the tool matches the quiet spots to the punctuation and works out the words in between. Now each word has an estimated start time.

![One body](05.webp)

### The jump has to wait: Flow is still carrying a piano.

An act can be told to start on a word. But Flow has one body: if the word comes while it is still busy, the next act starts late. Leave room between two big acts.

![Same peel, on the word](06.webp)

### Same peel, but now the word and the jump meet.

If Flow has to walk somewhere first, it sets off early, so the act itself lands on the word. On those Windows voices, the estimates were about 50 ms off on average: a tenth of that half second.

**Remember:** the voice is the clock, but an act only starts on its word if Flow has finished the one before.

<details><summary>Sources</summary>

- README.md
- scripts/lib/video/timeline.mjs
- scripts/lib/video/audio/takes.mjs
- scripts/lib/video/audio/align.mjs
- scripts/lib/video/make.mjs
</details>
