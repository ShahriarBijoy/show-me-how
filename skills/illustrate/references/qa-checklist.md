# QA checklist

Look at every panel on its own, as somebody who has not read the code.

## Must pass

- Cover the caption: the picture alone still says what happens.
- The mascot does the thing the panel is about. It is not standing next to it, pointing at it, or thinking about it (one of those per storybook is fine).
- Its act is different from every earlier panel.
- One idea, one main object, at least a third of the picture empty.
- Every word can be read: nothing covers a label, no label sits on a line, nothing runs out of the frame.
- An arrow goes the way the data goes, and `flow` / `warn` / `note` mean movement / trouble / side note.
- Names and numbers on the props are the real ones from the sources.

## What to do about it

- Ordinary: swap the prop for something low-tech and slightly wrong (a cookie jar for a cache, a bouncer's gate for auth), or let the act fail.
- Crowded: delete a prop, then a label. Split the panel if two things happen.
- Reads as a diagram: remove arrows until the mascot's act has to explain it.
- The moment is wrong (already over, not started): move `shot` on that act, or give the move more distance.
- Something is hidden behind something: change `x`, or label the other side with `side`.

The first thought should be "that's a bit odd", the second "ah, I get it", within a second or two. If it looks like a slide, it failed.

## Only for image models

- 16:9, clean white background, no texture, shadow or gradient.
- No text, letters or numbers inside the generated image: labels are added afterwards.
- Same mascot and drawing style as the panel before.
- Too cute: ask for deadpan, blank, serious. Too much like a slide: no title, borders or grid, a hand-drawn scene.
- Repeats an earlier action: keep the meaning and the main object, ask for a different physical action.
- Text appeared: regenerate with a stronger no-text instruction; do not try to edit it out.
