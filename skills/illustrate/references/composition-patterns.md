# Composition Patterns and Originality Rules

## Basic structure types

Pick one structure; don't mix too many. Drawn in code, a panel is one scene on one floor.

### Workflow

Good for: input -> process -> output, content production, AI workflows, automation chains.

How: input on the left, the mascot or a strange machine processing in the middle, output on the right, `flow`-colored arrows for the main path.

### System part

Good for: information sources, filters, databases, renderers, a local part of an agent system.

How: draw only 3-5 core modules; the mascot takes part in one key action.

### Before / After

Good for: chaos/order, manual/automatic, scattered/gathered, anxious/stable.

How: chaos on the left, stable on the right, `flow`-colored arrow in between. Characters may be more exaggerated.

### Character states

Good for: user pain points, creator states, too many tools, information anxiety, stuck -> running.

How: 2-4 small states, one short label each.

### Concept metaphor

Good for: content factory, information warehouse, black box in the head, workflow machine, automatic daily report.

How: one big strange object or machine, a little input, one output. Must be memorable.

### Layered method

Good for: methodology frameworks, system layers, capability stacks, content-system layering.

How: stacked boxes, not a formal pyramid; the mascot hauls bricks or builds beside it.

### Map route

Good for: idea -> launch, user journey, content handoff path, learning path.

How: drawn in code, one panel per stop, with the mascot arriving at each. From an image model, one winding path, few nodes, the mascot leading a line or walking.

### Mini comic panels

Good for: failure -> success, the real process, complaints, before/after using something.

How: drawn in code, each small scene is a panel of its own. From an image model, 2-4 small scenes, one action each.

## Beat sheet (what each panel of a storybook does)

Panels are read in order, like a short comic. Each panel is one beat:

1. **Setup** — the thing exists, or the request arrives. Establish the object and the mascot.
2. **Action** — the mechanism: what actually happens. May split into two panels for a big feature.
3. **Twist** — the gotcha, the failure, the surprising rule. Only if the brief has one.
4. **Payoff** — the result, or what the reader must now do.

Panel count follows the beats, not the other way round: 1 = a single before/after; 2 = setup + action; 3 = setup + action + (twist or payoff); 4-6 = all beats, action split into its real steps; up to 8 for a feature with several distinct mechanisms. If a beat would need two pictures to be understood, it is two beats.

Continuity rule: one mascot, one drawing style, and the main object may carry across panels. What must change every panel is the mascot's physical action. A twist panel is the one place to introduce a second object (the thing that goes wrong).

What usually earns a beat in a codebase: before/after a change; the path a request takes (3-5 nodes max); the one gotcha (expiry, race, retry, cache miss); a state change (draft -> review -> merged); an ownership handoff.

## Original-metaphor method

Reinvent the metaphor from the current article every time; never reuse old images.

### Three steps

1. Replace the abstract concept with a physical action: stuck, leaking, getting heavy, sorting, settling, fermenting, opening a door, folding, unpacking, flowing back.
2. Replace the system structure with a low-tech object: broken machine, cardboard box, drawer, water pipe, mailbox, strange dial, scale, well, ladder, odd workstation.
3. Let the mascot carry the action: not standing beside, but stuck in the machine, pulling the wrong line, guarding a gate, carrying, patching, weighing, holding the ladder, recording, stuffing things into some strange device.

### Object pool

- Cardboard box, drawer, old machine, funnel, scale, mailbox, door, well, ladder, water pipe, ball of string, sluice gate, turntable, black box, hole punch, pasta press, clothesline, odd workstation.
- Pick only 1-2 per image; don't pile up. Drawn in code, the catalog is the pool; something it lacks can be a `custom` prop made of a few shapes.

### Mascot action pool

- Pull, carry, stuff, scoop, press, weigh, sew, cut, twist, guard, push, catch, dismantle, mark, recycle.
- The action must serve the core meaning; don't be strange for the sake of strange.

## Anti-copy rules

Across panels of one storybook, keep the mascot and main object consistent; change the mascot's action every panel. Invent a fresh metaphor per storybook, not per panel.
