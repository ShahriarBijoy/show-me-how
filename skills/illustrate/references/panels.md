# Panel format

One JSON file. A panel is one scene of a cartoon, stopped at its best moment: things stand on a floor, somebody acts, and the picture is taken in the middle of that act.

```json
{
  "title": "What happens when you hit save",
  "sets": { "desk": { "props": { "disk": { "is": "drawer", "x": 0.86, "label": "disk" } } } },
  "panels": [
    {
      "caption": "You press save, and nothing is on disk yet.",
      "set": "desk",
      "actors": { "mascot": { "x": 0.3, "mood": "deadpan" } },
      "props": { "btn": { "is": "button", "x": 0.55, "label": "save" } },
      "do": [
        { "who": "mascot", "act": "use", "what": "btn", "set": { "down": 1 } },
        { "act": "label", "text": "still empty", "on": "disk", "side": "top", "color": "note" }
      ]
    },
    {
      "caption": "Pull the plug now and the save is gone.",
      "tint": "warn",
      "actors": { "mascot": { "x": 0.4 } },
      "props": { "plug": { "is": "plug", "x": 0.75, "in": 0 }, "box": { "is": "box", "x": 0.12, "label": "bytes" } },
      "do": [ { "who": "mascot", "act": "faint" }, { "act": "word", "text": "GONE", "x": 0.4, "y": 0.5, "color": "warn" } ]
    }
  ]
}
```

## A panel

- `caption`: one line, 12 words at most. It is drawn under the picture.
- `actors` and `props`: what is there when the scene starts. Nothing carries over from the panel before, so list it again, or write it once under `sets` and name it with `set`. `x` runs from 0 (left) to 1 (right) and is the middle of the thing. `on: "<prop id>"` puts it on top of something, `y` is height above the floor: the mascot's head is at about 0.3, the top edge of the panel at 0.71.
- `do`: usually one act of the mascot, plus labels. Acts happen in the order you write them. The picture is taken of the last one done by somebody or something (`who`) that is not a face or lettering, so write the mascot's act last, or give it a `shot`.
- `"shot"` on an act: take the picture of this one instead, and how far through it, 0..1. `{ "act": "push", ..., "shot": 0.3 }` stops the box early. Left out, every act stops where it reads best: a push half way, a throw in the air, a faint on the floor.
- `say`, `mood`, `look`, `word`, `label`, `arrow`, `cross`, `check` and `circle` are simply there in the picture, whatever their place in the list.
- `place` (a note in the corner: "BEFORE", "MONDAY, 09:04"), `tint` (`flow`, `warn`, `note`: a light wash, for one panel at most), `camera` (`{ "on": "disk", "to": 1.6 }` moves in).
- `cast` at the top level is only needed for a second character or a mascot that is not Flow.

Side characters and rig lines are in `$PLUGIN/skills/video/references/storyboard.md` ("Cast"). There are no beats, no `say` lines for a narrator and no transitions here.

## A thing the catalog does not have

`{ "is": "custom", "x": 0.6, "w": 260, "h": 200, "shapes": [ { "d": "M-130 0L0 -200L130 0Z", "fill": "paper" } ] }`

- `d` is an SVG path. The origin is the bottom middle of the thing, so it lives in negative y. `w` and `h` are its size in the same numbers; everything is drawn 1.3x bigger than they say (a panel is 1920 wide, the floor at 800).
- `fill`: `paper`, `ink`, `flow`, `warn`, `note` or `none`; `stroke` the same, `ink` if left out. A few closed outlines, 40 at most. Words go on it as a `text` prop.
- The mascot takes hold of it, pushes it or works on it like any other prop, at about three quarters of its height. Put a handle there.

## What is in front

Props are drawn in the order you list them, and characters in front of props. `"behind": true` puts a prop behind everything, `"front": true` in front of the characters too. For anything finer there is `"z"`: props are 0, things standing `on` something 2, characters 10.

## What makes a panel work

- Room: the mascot is 0.14 of the width, a box or database 0.15, a desk 0.33. Leave 0.05 between things and one side of the picture empty.
- A move needs distance: put the box at 0.35 and push it to 0.65, not to 0.4.
- Cause on the left, effect on the right. The mascot walks over to what it works with by itself.
- A jump needs the room above it: nothing hanging at 0.4 or higher over somebody who jumps.
- One prop carries the point. Three props is a lot, five is a diagram.
- The reader looks at the mascot's face first: give it a `mood` that says whether this is good news.
