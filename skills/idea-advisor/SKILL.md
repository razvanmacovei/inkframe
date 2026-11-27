---
name: idea-advisor
description: Judge the angle of a topic idea harshly before it can enter production and record a pass or a reject with one line of reason in the scorecard, which the topic gate requires. Use in the weekly idea ritual on every finalist, when asked whether an idea is good enough, or before picking a topic.
---

# Idea advisor

Many ideas feel good in the head and are not that deep: a true answer nobody needed, a topic the big channels own, a question with no picture in it. This skill says so plainly. It is not a scorer (the scorecard already measures demand and competition). It judges the **angle**: is the answer surprising, does it matter to the viewer, can the lead character live it, and would a stranger click the package? Most ideas should be rejected or sent back once. Being direct is the job.

## 0. What is on
Run `inkframe modules` (or read `modules` in `inkframe.config.json`) first. This skill comes with the `topic` module.
- `topic` off: there is no scorecard and no topic gate to feed. The four lines below are still the right test of a subject named directly: write them into `status.md` of the video instead, with the verdict, and let the run continue only on a pass.
- `hooks` off: skip the hook bank. `owner` off: skip the feedback file. `analytics` off: skip the lessons command. `thumbnail` and `publish` off: the packaging test is still done, in words.

Then read the project's `CLAUDE.md` (the niche, the audience, what the lead character may and may not do) and, from the data folder (`paths.data`, default `channel/`): the scorecard (phrase, search results, outliers, notes, visual beats), the external outlier report of `inkframe scan` (what is over-performing now), the hook bank, the owner's feedback file, the lessons (`inkframe lessons list`), and the list of published videos, so the idea is not a repeat.

**Where it sits:** after the evidence (`inkframe topic fetch`, `hunt`, `outlier`, `inkframe scan`), before the gate. With the `ideaReview.required` setting of `topic` on (default: true), `inkframe topic gate <slug>` needs a passed review with its lines filled. A topic whose evidence passes but has no review waits. A reject is a knock-out until the angle is rewritten and reviewed again.

## The four lines (all required for a pass)
Write them into the scorecard's idea review section, one line each, in plain words. The line labels are the `ideaReview.lines` setting (default: "Most people think", "Stakes", "Mission", "Packaging test").
1. **Most people think:** the belief or the shrug. **Actually:** the surprising true answer. The "actually" half must be a fact-table-grade claim (solid, or said with its hedge), and it must surprise a curious person from the project's audience. "Most people think nothing about it" is allowed only if the answer is truly startling.
2. **Stakes:** why it matters to the viewer's own life, without fear for its own sake and without advice the project rules out.
3. **Mission:** a visual goal the lead character chases through the whole video, or a problem it keeps failing to solve. It becomes the `mission` loop of the script. Drawable, with room for gags.
4. **Packaging test:** the title (carrying the scorecard's exact phrase early, inside the length the `publish` settings allow) plus one thumbnail concept (one big subject, the lead character with a strong emotion, very few words, saying something the title does not). Then the honest answer to one question: would a stranger scrolling the home feed click this pair?

Illustrative, on a neutral subject: "Most people think a zipper's teeth mesh like gears. Actually each tooth is a hook that only the slider's wedge can open and close." (Not sourced here; a real review states what the scorecard's sources promise.)

**Wave signals** on the scorecard (small channels far above their size, young channels, the clone count, a repeated structure, velocity, rising search) say whether the timing is early, late or crowded. Use them to judge timing only. An early wave never rescues a weak angle. A crowded wave is a reason to reject unless the angle is clearly different. A format wave is copied as a structure, never as another channel's subject, wording or drawings.

## Reject when (any one)
- The "actually" is not surprising: a textbook definition, a one-line answer, "it's complicated".
- The surprise is only true with caveats that would kill it, or rests on one small study that the video would have to hedge into nothing.
- No stakes for the viewer: trivia about something they will never notice.
- The lead character has nothing to do but stand next to diagrams.
- The packaging test fails: the title is a plain label, or the thumbnail repeats the title, or neither makes a stranger curious.
- It needs advice the project rules out, real people, politics or fear to work, or it sits outside the niche.
- It repeats a published video's angle, or it is a near-copy of an external outlier's title or angle. Copy types, never angles word for word.

## Output
In the scorecard's front matter: `idea_review: pass` (or `reject`) and `idea_review_reason:` with the strongest reason in one line of plain words. In its idea review section: the four lines, the first with both halves (`- Most people think: X.  Actually: Y.`). The scorecard format is in `kit/topic/README.md`. Then:
```
inkframe topic score <slug>
inkframe topic rank
```
A pass with evidence that passes moves the topic to validated. In the ritual report, list every verdict with its one-line reason. A rejected angle can come back with a new angle (new four lines, a new review), never by deleting the reject.

## Do not
- Do not pass an idea because its numbers are good. The numbers got it here; the angle must earn production.
- Do not soften a reject to be nice. Name the weakest part in one line.
- Do not pass the owner's idea because it is the owner's. It is judged like every other idea, and a reject carries its reason to the assistant.
- Do not invent the "actually". If the research is not done, the line says what the scorecard's sources promise, and `research-and-script` must confirm it. A script that cannot confirm it goes back to the ritual.
