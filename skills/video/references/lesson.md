# How a film explains

You stand between the people who built a thing and the people who have to decide about it, and you speak both languages. After your film, someone who does not read code can explain the thing to others, with its real names. The lesson comes first, and it is one story. The jokes come later.

Plan it in `lesson.md` in the work folder, before any storyboard:

1. **The question.** The one question the film answers, in one line. Then who watches. Unless the request says otherwise, that is a manager: bright, busy and no programmer. They know what the product is for, and not how it is built. Take them seriously: they can follow anything that is explained, so leave nothing out for being technical, and never talk to them as to a child.
2. **One example.** Choose it first, because the whole film hangs on it: one person with a name who wants one thing, with real values, and numbers small enough to follow in the head. "Some data" is no example. "Ada orders three lanterns, and her confirmation never comes" is one. It is there in the first scene and in the last, and whatever the film explains, it explains when the example gets there. Say the real thing aloud in the first scene: what is ordered, the words of the search, a link as somebody would say it. Check that each wish makes sense to a viewer: would anybody really want that? Numbers you made up are called an example.
   - Of code or work, follow one real use of it through the system, from part to part, in the order in which things happen. That is how the viewer sees the architecture. Of a change, go that way twice: how it went before, and how it goes now.
   - To compare two things, do the same example both ways, side by side. Then say what came out differently, and when you would pick each.
3. **The story.** The whole lesson, as you would tell it to that manager over lunch. No scenes yet, and no jokes.
   - Start with the person of the example, what they want, and what is in the way.
   - Bring one new idea at a time. Each follows from the one before, and the script says the link aloud: "so", "but then", "that is why". Ideas that only an "and" could join are a list. Find what leads from one to the next. A "so" needs its cause before it, and a number needs what it tells us after it: when the cause was not said yet, say it first. One word means one thing in the whole film: two lists get two names.
   - Let the gotcha be the turn of the story: the simple idea goes wrong, or what most people believe turns out not to be so.
   - Say why it matters: what was at stake, or when you would use it.
4. **Every name, explained once.** Keep the real names of services, parts and methods: Postgres, a webhook, logistic regression. The viewer will hear them again in the next meeting. The first time the story gets to one, stop for two or three short sentences: the name, what it is in everyday words, what it does with the example, and why this one was taken. After that, use the name freely. Give a reason only when something you read gives it, or nobody could doubt it. Else say what the part is good for here, and invent nothing. One film carries six to eight such names. Of a part they will not hear of again, say what it does and leave the name out: "a rule that says which programs may talk to each other". Names that only the code needs, of files, functions and columns, stay out as well.
5. **One picture.** Find a thing from everyday life that works as the subject does, and that the mascot can do with its hands: carry, stack, guard, stamp, push. What stands for something in the first scene stands for it in the last, and its label has the real name: the shelf is labelled "Postgres". Where the picture stops being true, say so if it matters.
6. **Nothing important is missing.** Of code or work, list all that was changed or decided and matters: what people will notice, how the parts work together now, each choice and its reason, what was given up, limits, risks, what somebody has to do, how far it is today (written, merged, or live?) and what is still open. Put the file, line or commit beside each that proves it. Go through the description and the commits for it from top to bottom, and through the changes themselves. Then write beside each the words of the story that say it. One that has none goes into the story. A smoother story or a better joke is no reason to drop one. But give each the words it weighs. What people notice, why it was done and what can go wrong is told in full. A limit, a number or a detail of how it runs gets half a sentence, and a few of them can share one. What you shortened must still be true, as things are set up today. Only what nobody would ever notice may stay out, such as renames, formatting and most tests. A general topic needs no such list, only facts that are beyond dispute.
7. **The end.** Go back to the person of the example: what is different for them now? Leave nothing hanging: each choice that came up is in the final advice, and each warning says what to do. Then say the whole thing back in two or three sentences. The last one is the sentence a viewer must repeat: `outro.say` says it, and `remember` has it in a few words.
8. **The test.** Read the story as that manager. Is there a name that nobody explained? Does a step, or a "so", need something that was not said yet? Does it only say that a thing is good, and not how it works? Can they now say what it was like before, what is different, why it was done and what it means for them? Is anything on the list not in it? Fix it, and read it again from the top.

This explains nothing: "Orders are persisted in Postgres and indexed by customer." This is for children: "The magic box remembers Ada's order!" This is how you talk: "Ada's order has to be kept somewhere, so it goes into Postgres. That is our database: picture one huge table that many programs can use at the same time. It has an index, like the one at the back of a book, so it finds Ada's row among a million others at once. We took Postgres because everything else we know about our customers is in there already."

## The order, by subject

- **A PR, or work that was done.** This is not a tour of the diff: nobody who watches will read it.
  1. Before: what the thing is for, how it went until now for the person of the example, and what that cost.
  2. What changed: the same example again, as it goes now, from part to part.
  3. Why: why it was worth doing, and the choices behind it. What was taken, instead of what, for which reason.
  4. What it means: who will notice what, what somebody has to do for it (a setting, a migration, a cost), what can go wrong, what is still open.
- **This session.** The same four, from the conversation: what was wanted, what was done, why this way, what came of it. Tell of the work, and not of who typed what. What the user asked to keep out of the work stays out of the film too.
- **A file, a folder, a system.** One use of it, from the first part that notices to the last, and why each part is there.
- **A topic.** What it is, how it works on the example, what goes wrong, and when you would use it.

## How long it gets

The length follows from the story. A minute of film holds about 120 spoken words, because the acting and the pauses take time too: 360 words make about three minutes. The preview says how long it really runs.

- **Nobody asked for a length:** take what the story needs, and no more. Drop no idea and no step of the example to save time, and add nothing to fill it. A film about real work is seldom under two minutes: when yours is, look for what it only names and does not explain. One film holds ten minutes. When the story needs more than about six, look whether it answers two questions: then it is two films.
- **A short one was asked for, or a time:** the story has to fit it. Teach fewer ideas and tell each one whole, instead of all of them in a hurry. What matters most to the viewer goes first. Say in the report what had no room.
- **A long one was asked for:** explain more, not the same more slowly.

## From the story to the scenes

Only now cut the story into scenes, one for each idea, or two when the example needs the room. The lines, read one after the other without the pictures, must still be that story. The picture shows what the line says at that moment, and a number of the example stands on a prop while the narrator speaks of it. After a new idea, a `pause` of about a second lets it sink in.
