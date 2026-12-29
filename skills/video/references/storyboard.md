# Storyboard format

One JSON file. The voice is the clock: each beat lasts as long as its spoken line or its longest act, whichever is longer. You never write durations unless you want a pause.

```json
{
  "title": "The cache that lied",
  "subtitle": "a tragedy in one request",
  "tone": "sarcastic",
  "remember": "a cache is a rumour with an expiry date",
  "outro": { "say": "Remember. A cache is a rumour, with an expiry date." },
  "cast": { "mascot": "mascot", "clerk": "box #8A8F98 one-eye treads" },
  "scenes": [
    {
      "id": "open",
      "place": "MONDAY, 09:04",
      "tint": "flow",
      "transition": "slide",
      "actors": { "mascot": { "x": 0.1, "hidden": true, "mood": "deadpan" } },
      "props": {
        "db":   { "is": "database", "x": 0.82, "label": "orders" },
        "desk": { "is": "desk", "x": 0.45 },
        "mug":  { "is": "mug", "on": "desk", "x": 0.42 }
      },
      "beats": [
        {
          "say": "This is Flow. Flow has one job: fetch the answer from the database.",
          "do": [
            { "who": "mascot", "act": "enter", "from": "left", "to": 0.2 },
            { "who": "db", "act": "bounce", "at": "database" }
          ]
        },
        {
          "say": "It has done this four hundred times today.",
          "do": [ { "who": "mascot", "act": "stare", "at": "end" } ],
          "pause": 0.8,
          "hush": "after"
        }
      ]
    },
    { "card": { "text": "Three weeks later", "sub": "nobody told the cache" } }
  ]
}
```

## Top level

| Field | Meaning |
|---|---|
| `title`, `subtitle` | opening card (about 2 s). Title under 6 words. |
| `length` | only when somebody asked for a length: the seconds to aim for, up to 600. `lint` and `preview` compare. Without it the film is as long as its script. |
| `tone` | narrator preset. `voice` (a Google voice name) and `style` (one short sentence on delivery) override it. |
| `music` | `sneaky curious bright noir hype muzak lullaby none`; default comes with the tone. A scene can have its own `music`, which plays on from there: `sneaky` while it goes wrong, `bright` from the fix on |
| `captions` | `false` turns them off |
| `remember` | the one gotcha, shown on the end card, under 40 characters |
| `outro.say` | what the narrator says over it |
| `cast` | every character in the video: id -> `"mascot"` or a rig line |
| `scenes` | played in order |
| `sets` | places used more than once: `"sets": { "kitchen": { "props": {...}, "actors": {...} } }`, then `"set": "kitchen"` in a scene. What the scene lists itself is added or wins; `null` takes a thing away. |

## Scene

`actors` and `props` say what is on the set when the scene starts. Nothing carries over from the previous scene: list it again if it is still there. `x` runs from 0 (left edge) to 1 (right edge) and is the middle of the thing. Everything stands on the floor unless it has `"on": "<prop id>"` or `"y"` (height above the floor; the top edge of the panel is at 0.71, so a head-high thing is at about 0.4).

- Actor: `x`, `mood`, `look` (`left right up down camera` or an id), `scale`, `hidden` (true until `enter`, `appear` or `peek`).
- Prop: `is` (from the catalog), `x`, its knobs, plus `scale`, `hidden` (until `appear`, `grab`, `carry`, `throw` or `fall`), `on`, `y`, `behind` / `front`, `flip`, `rot`.
- `place`: a small note in the corner, comic style ("MEANWHILE", "PRODUCTION, 3 A.M."). Optional.
- `tint`: `flow warn note`, a light wash of that brand colour. Use it to mark a change of place or mood, not on every scene.
- `transition` into this scene: `slide` (default, next comic panel), `cut` (hard, good for a punchline), `wipe`, `iris`, `flash`.
- `camera`: where the scene opens, `{ "on": "db", "to": 1.8 }`. For a reveal: open close, then `reset`. Use `"transition": "cut"` with it.
- A scene can be a black silent-film card instead: `{ "card": { "text", "sub", "say" } }`.

Room: the mascot is about 0.14 of the stage wide and half the panel tall; a box or database is 0.15, a desk 0.33. Leave 0.05 between things, and keep the space above heads free if you use bubbles, labels or `word`. The catalog lists every size in these same units. Numbers on props are drawn as big as fits; words are not, so put numbers on props and keep words few.

## Beat

`say` one spoken line; `do` a list of acts; `pause` seconds of nothing afterwards (default 0.2); `hush` `true` or `"after"` cuts the music during the beat, or from the end of the line on.

A beat without `say` is a silent gag: worth one per video, right after the disaster.

## Acts and cues

`{ "who": "<id>", "act": "<name>", ... }`. Leave `who` out for camera, lettering, sound and labels.

When it starts:

| `at` | Starts |
|---|---|
| left out | right after that character's previous act in this beat (the first one: when the beat starts) |
| `"database"` | when the narrator says that word (must be in the line; a phrase works; `"the#2"` = second time) |
| `"end"` | when the line is over |
| `0.6` | 60% through the line (in a silent beat: seconds) |
| `"after db"` | after the previous act of `db` in this beat. Use it for lettering and sounds that belong to an act: `{ "act": "word", "text": "SLAM", "on": "door", "at": "after door" }` |

`delay` adds seconds to any of these, `for` overrides how long the act takes. `look` and `point` use `at` for *what* to look at, so their cue is called `when`.

A character has one body: acts that use it queue up. So do acts on the same prop: `carry` the box, then `{ "who": "box", "act": "shake" }` waits for the carrying to end. `look`, `mood`, `blink` and `say` can overlap anything. Characters walk over to a prop by themselves before `push`, `grab`, `carry`, `kick`, `use`, `lean` or `throw`, setting off early so that the act itself lands on its cue (with `"after x"` they set off after `x`), and glance at whatever moves near them; you only write `look` when the look is the joke.

After `carry` or `grab` the mascot keeps holding the thing until `drop` or `throw`. It has hands for one thing: a second `grab` puts the first one down. What stands `on` a prop goes where that prop goes, and falls to the floor when it topples or is gone. `throw` and `drop` with `"to": "<prop id>"` put it *inside* that prop (a jar, a door, a bin); `drop` with `"on": "desk"` puts it on top. Thrown or tossed at a character, it bonks off and leaves them dizzy. Things with lettering do not tumble in the air, so a 6 never becomes a 9. After `faint`, `trip`, `melt`, or being hit by a `fall`, it stays down until `getup`.

Marks (`label`, `arrow`, `cross`, `check`) stay until the scene ends or `clear`.

## Cast

`"mascot"` is the repo's own mascot. Anyone else, or a custom mascot, is a rig line: words in any order.

- body: `blob round box tall drop ghost cloud`
- colour: `#rrggbb` (dark bodies get white eyes; light ones get an outline)
- `one-eye`; `treads`, `wheels` or `no-legs`; `claws`; any of `antenna ears horns tuft`

"a squat grey robot on tank treads, one big round lens for an eye, claw arms" -> `"box #8A8F98 one-eye treads claws antenna"`. Give side characters a colour or shape that cannot be confused with the mascot.

A body gives the silhouette and the legs the height: `treads` and `wheels` sit low, sticks stand tall, a `one-eye` is one big lens. Mouths only ever appear in a scream. For the repo's own mascot the line goes under the key `mascot`.

## Your own drawings

- `{ "is": "custom", "w": 260, "h": 200, "shapes": [ { "d": "M-130 0L0 -200L130 0Z", "fill": "paper", "stroke": "ink" } ] }` for a thing the catalog lacks. Origin is the bottom middle, y is negative upwards, and everything comes out 1.3x bigger than the numbers say. Outlines only, few strokes. `set` can swap its `shapes`.
- `{ "is": "image", "src": "<file next to the storyboard, in the work folder>", "w": 420, "h": 300 }` puts a picture on the stage; white paper becomes transparent. A small copy travels inside the finished film, so the film can be changed later. Only worth it for a set piece no prop can stand in for. Only when `show-me-how.md` pins an image model can you make one, with `node "$PLUGIN/scripts/backend.mjs" generate` and the rules in `$PLUGIN/skills/illustrate/references/style-dna.md`: one object, thin black outline, white background, no mascot, no text.
