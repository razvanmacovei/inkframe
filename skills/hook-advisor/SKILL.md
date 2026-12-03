---
name: hook-advisor
description: Score the hook of a long video or a Short against the project's hook bank and record PASS or FIX with concrete rewrites. Use after a script.json is written and before any voice, or when asked to check, rate, improve or rewrite a hook or a first line.
---

# Hook advisor

The first seconds decide whether anyone stays. This skill is the strict reader of those seconds. It does not write the script. It judges the hook that is there, alone, and on FIX hands back two or three rewrites that would pass.

## 0. What is on
Run `inkframe modules` (or read `modules` in `inkframe.config.json`) first. This skill comes with the `hooks` module.
- `hooks` off: this skill is not installed, there is no hook bank and no hook type gate. The `script-advisor` then judges the hook by the same rules.
- `script` off: there is no `inkframe check` and no stamp. Run the checks by reading and write the verdict in `status.md` only.
- `shorts` off: ignore everything here about Shorts.
- `owner` off: skip the feedback file. `analytics` off: skip the lessons command. `topic` off: skip the external outlier data.

Inputs: the `script.json` of the video or the Short, its fact table (`research.md`), the title and thumbnail ideas (`status.md` or `upload-kit.md`), the project's hook bank (setting `bank` of `hooks`, default: `hooks/HOOK_BANK.md` under the data folder; `inkframe hooks` lists its ids with their long and Short flags), the hook type of the previous video (rotation), the owner's feedback file, the lessons (`inkframe lessons list`), and the project's `CLAUDE.md` for the audience.

**Patterns only, never copied text.** A hook type is a format that works on people whatever the subject. When a hook seen elsewhere works, name its type and write a fresh line. A hook that is a near-quote of an outlier is a FIX, however well it scores.

## 1. The score (each item pass or fix; one fix means FIX overall)
| # | Check | Pass when | How to check |
|---|---|---|---|
| 1 | Hook type declared | `hook_type` (long) or `fingerprint.hook` (Short) is an id of the bank's index, allowed for the format | `inkframe hooks`; the `check` stage fails otherwise |
| 2 | Lands in the first seconds | the first line is at most `hook.maxWords` words (default: 15); for a Short at most `short.firstLineMaxWords` (default: 10), aiming for `short.firstLineTargetWords` (default: 7), said inside the cold open's first two seconds | `inkframe check <video>` prints it; count by hand too |
| 3 | No intro | no greeting, no channel name, no "welcome back", no "in this video", no definition or context before the hook | the opener and narrator lists of the lint rules; read it |
| 4 | Concrete image in frame 1 | the first beat's `visual` names one drawable thing that carries the hook, not a title card, not words on paper | read `visual` |
| 5 | One promise | the cold open makes one promise (the title question plus at most the journey), marked `"promise": true` | read the opening |
| 6 | Stakes (long videos) | a `"stakes": true` beat early says why it matters to the viewer | the check |
| 7 | True | the hook's claim is a sourced row of this video's fact table and never stronger than it: a `small study` hook says "one study", a `debated` one says "one idea". The bank's examples are illustrative, never a source | the fact table |
| 8 | Same promise as the package | the hook, the recommended title and the main thumbnail ask the same question; they may say it differently, never contradict | title, thumbnail concept |
| 9 | Fresh | not the previous video's hook type, not a reworded hook of a recent Short, not a near-quote of an external outlier | recent `script.json` files, the scan data |
| 10 | Pattern fits | the line follows its type's pattern in the bank and avoids its "do not use when" | the bank |

A Short's first line is a **statement**, never a question (`short.noQuestionOpen`, default: true), already in the middle of the problem, and its frame 0 already shows the conflict the title promises. The Short's title is that cold open in about six words; it may be a question, and "When [character] [does the thing]" or a number is stronger still (`make-shorts`, section 1). Score the three `titles` options too: one of them should start with "When".

Then one judgement line: would a curious person from the project's audience, thumb on the screen, stop for this? If not, say why in five words and FIX.

## 2. Hook types as patterns (a starter set)
The project's bank is the authority: its index decides which ids exist and which formats may use them. This table is the generic starting point for a bank, and a reminder of what each type must and must not do. The lead-character type is listed under a neutral id; a project names its own.

| Type | Pattern | Why it works | Do not use when |
|---|---|---|---|
| contrarian | "[What everyone assumes about X] is not the point. [The real job it does]." | breaks a belief the viewer holds right now | the belief is a straw man, or the twist is only debated |
| question | "[Why / what happens when] [a moment the viewer has lived]?" | mirrors the search phrase | as the first line of a Short; in a long video it lands best right after a concrete image |
| relatable | "You [do X] [every day]. [What is really going on is stranger]." | recognition first, then the gap | the moment is not truly universal, or the payoff is one small study said as fact |
| doing-it-wrong | "You have been [doing a harmless everyday X] wrong. [The right way, and why]." | a small threat to competence | the right way is advice the project rules out, or the old way is not actually wrong |
| stakes | "Every [day] [something invisible] does [X]. If it stopped, [a vivid, true consequence]." | shows that something invisible matters | the consequence is frightening for its own sake, or rare and dramatized |
| impossible-fact | "[A true fact that sounds impossible]. [One line promising how]." | disbelief holds | the fact needs three caveats to stay true |
| myth-bust | "[The myth, as people say it]. [Not true], and [the real answer is better]." | pays off something the viewer already carries | the myth is obscure, or the real answer is still debated |
| countdown | "[N] [stages] of [X], from [familiar] to [strangest]." | a visible structure and a promise at the end | the items are padding, or the strangest is not last |
| curiosity-gap | "[X] happens for a reason that has nothing to do with [the obvious explanation]." | closes the obvious door, leaves the real one shut | the video never pays it off plainly, or the reason is one idea among several |
| character-in-trouble | "[The lead character] has [a goal] and [a clock or an obstacle]. [The world keeps getting in the way]." | a character with a problem is a story; it sets up the mission | the mission is not paid off at the end |
| bare-statement | "[Subject] [does something strange]." Nothing else. | short, concrete, odd; the strongest Shorts opener | the statement is only strange because a qualifier was dropped |
| cause-effect | "[Ordinary action] and [visible effect] follows. Blame [the hidden cause]." | a chain the viewer can picture, the cause held back a beat | the chain is only a correlation |
| surprising-scope | "[Every / each] [X] [does a tiny thing you never noticed]." | a sudden change of scale | the "every" is not true (use "most" and keep it) |
| count-or-measure | "[One picturable number or comparison]. [The question it raises]." | a number the viewer can picture is an image and a fact at once | the number cannot be pictured, or is one estimate said as exact |
| process-walk | "Follow one [thing] from [start] to [end]." | a journey has a built-in promise | the middle is dull |
| second-person-caught | "You just [did X], and [something hidden happened]." | it happens to the viewer while watching | the viewer may not have done it |
| strange-scene | "[An unnamed person] in [a real moment] [does or sees something odd]." Drop in mid-action. | a scene is a story in one line | it needs a real, named person as a character |

Illustrative lines on neutral subjects, not sourced here and never to be reused: bare-statement, "A zipper cannot close itself."; curiosity-gap, "Bread rises for a reason that has nothing to do with the oven."

**Adding a type to the project's bank:** name the pattern with blanks, not a quote; say why it works in one line; write a fresh example on one of the project's own subjects, true and hedged; say when not to use it; add its id to the bank's index with its long and Short flags, so the gates accept it. Never paste the source hook's text into the bank.

## 3. Output
Write in `status.md` (notes) or, for a Short, in `shorts/metadata.md`:
```
Hook advisor (YYYY-MM-DD): PASS | FIX
hook type: <id>; first line: "<line>" (<n> words); frame 1: <visual>
Fails: <item numbers and one line each>
Rewrites (on FIX): 1. "<line>" (<type>) 2. "<line>" (<type>) 3. ...
```
On FIX the script author rewrites (`research-and-script` or `make-shorts`) and the advisor runs again. Record the verdict on the current script:
```
inkframe review <video> stamp hook-advisor pass --note "<type>, <n> words, <the image>"
inkframe review <video> stamp hook-advisor fix --note "<the main reason in one line>"
```
For a Short, `<video>` is the Short's folder. The stamp is tied to a hash of the narration: any later edit voids it, and the voice is refused without a current pass.

## Do not
- Do not pass a hook because the rest of the script is good. The hook is judged alone.
- Do not "fix" a hook by making the claim stronger than its source.
- Do not add exclamation marks, hype words or a question as a Short's first line to make it punchier.
- Do not write the hook in someone else's words. Patterns only.
- Do not stamp a verdict for a read that did not happen.
