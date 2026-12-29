# How to be funny on purpose

The format is a double act. **The narrator** is off screen, knows everything, and enjoys the disaster. The enthusiasm is in the voice, so the words stay dry. **The mascot** never speaks, takes the job completely seriously, and does exactly what the system does, by hand. The comedy is the gap between the two. The mascot never finds it funny.

## Build it in this order

1. **Explain first.** That is `lesson.md`: the story with no jokes in it. If that version does not teach the thing, stop and fix that; no joke will.
2. **Then bend each line** until it is dry. Keep the fact in the sentence. A joke that needs its own sentence is usually cut.
3. **Then give the mascot something to do** that makes the line truer, or that proves it wrong.

A joke that costs clarity goes, and so does one that takes the place of a fact.

The test at the end: remove the sarcasm and the video still explains the thing correctly. Remove the narrator and the pictures still tell the story.

## The shape

A film of one minute has 4-7 scenes. A longer one has as many as its ideas need: "How it works" is then several scenes, one for each part the example comes to.

| Scene | Job | Typical length |
|---|---|---|
| Open | Who wants what, and what is in the way. The mascot gets its job. First dry line within 5 seconds. | 1-2 beats |
| How it works | The mechanism as manual labour, one step per beat. A new name gets its explanation here, while the mascot does that very thing | 2-4 beats a scene |
| It gets worse | Same job, bigger: more boxes, faster, higher stack | 1-2 beats |
| Disaster | The gotcha happens to the mascot's body. Biggest picture, then silence. | 1-2 beats |
| The fix / the point | What the code or the reader does about it. Calls back to the open. | 1-2 beats |

Rule of three: set up a pattern twice, break it the third time. Call back once: bring an early prop or line back at the end, changed.

A `card` ("Three weeks later") is worth one laugh per video. Use one, before or after the disaster.

## How to write a dry line

- **Understate the disaster.** "This was not ideal." over a burning server.
- **Praise the wrong thing.** "It fails extremely quickly. So that's something."
- **Be too precise.** "It asks the database. Four hundred times. Per page."
- **Describe the absurd as policy.** "The token expires after fifteen minutes. Nobody tells the token."
- **State the obvious, a beat late.** "The box was, it turns out, empty."
- **Let the picture contradict you.** "A graceful recovery." (falls on its face)
- **End on the funny word.** "a customer bought, for four euros, a yacht" beats "a yacht was bought for four euros by a customer".

What explains is told in whole sentences, 8-25 words, and each joins on to the one before: "so", "but then", "that is why". Read them in a row and they are one story. The punchline is the short one, with a full stop before it. A line of one word is allowed, once or twice: "Twice." A row of fragments is not a story, however dry each of them is.

## What to make fun of

The system, the situation, the industry's habits, the narrator's own patience. **Never** the viewer, a named person, the PR's author, or a team. For a PR the old code can be ridiculous; whoever wrote it had their reasons. No jokes about looks, origin, gender, health, politics or religion.

Do not use: "spoiler alert", "plot twist", "said no one ever", "let that sink in", "hold my beer", "what could possibly go wrong", "buckle up", "chef's kiss", rhetorical "Right?", exclamation marks (except `hype` and `corporate`), puns on names, internet memes, explaining the joke.

## Timing is the joke

- The line ends, **then** the thing falls. Cue the crash on the last word or on `"end"`, never on the first.
- After a disaster: `"hush": "after"` cuts the music, the mascot does `stare`, and nobody speaks for 1-1.5 s (`"pause": 1.2`). Do this once or twice per video; it stops working the third time.
- The mascot reacts late. `look` at the problem, half a second, `look` at the camera.
- A fast `zoom` (`"for": 0.25`) on a blank face is a punchline. A slow one (`"for": 3`) is dread.
- Never let two funny things happen at once. The narrator waits for the anvil.

## Staging

- **Show both sides of a contradiction at once.** If the joke is "the database knew, the cache did not", both are on the set, with their two different numbers readable.
- The thing the line is about is the thing that moves. If the narrator says "the token expired", the ticket tears; the mascot scratching its head is not that.
- One object keeps one meaning for the whole video. The jar is the cache in scene 2 and still the cache in scene 6, in the same spot.
- Put the consequence where the viewer is already looking, and nothing else on that set.

## Acting

- Every beat, somebody does something, but one clear action beats three small ones. About 3 acts per character per beat; more only when they are one movement (grab, throw, nod).
- Vary the body: if it walked in the last beat, now it should push, hide, stack, climb into something, or refuse.
- Effort is funny: `push` something heavy, `carry` something bigger than itself, `sneak` past something harmless.
- Moods carry over. Set one, let it sit, change it at the turn. `deadpan` is home.
- A second character (reviewer, server, user, the cache itself) is worth it when the idea is a conversation between two parties. More than three is a crowd.
- Bubbles and signs are for the mascot's dignity: "fine.", "no.", "again?". Under 5 words.

## Sound it out

It will be spoken, so write how it is said: "four oh four", "max retries" for `maxRetries`, "the config file" for `src/lib/config/index.ts`. No code, symbols, URLs or file paths in a spoken line; put those on a prop or a `card` prop. Spell out acronyms the way people say them. Captions show exactly what is spoken.

You can place voice tags in a line where a human would do it: `<sigh>`, `<short pause>`, `<long pause>`, `<breath>`, `<laugh>`, `<throat-clearing>`. One or two in the whole video. They are not shown in captions. Pauses are otherwise trimmed to about half a second, so a punchline that needs a longer wait needs a tag: `And Flow goes for a walk. <long pause> Again.` The caption waits with the voice, so it never gives the joke away.

## Other narrators

Same rules, different disguise:

- **documentary**: the mascot is an animal in its habitat. Whispered awe at menial work. "Observe. It has found the retry button."
- **noir**: first person, past tense, everything is a case. "She came in through the load balancer. Nobody comes in through the load balancer."
- **hype**: live commentary, stakes far too high for a config change. Exclamation marks allowed.
- **corporate**: relentlessly positive about something terrible. "At Cache, we're a family!"
- **bedtime**: gentle, slow, increasingly worried about the characters.
- **plain**: no irony. Clear, warm, one light touch at most. Slapstick still allowed.
