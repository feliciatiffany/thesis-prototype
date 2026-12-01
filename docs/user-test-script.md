# User test script: chat study (Prototype 1, wording)

For 3 to 5 people tonight, about 10 minutes each.

## What to run

- **Prototype:** the chat study at https://feliciatiffany.github.io/thesis-prototype/, as it is. It's the e-bike conversation: Volta S2 vs Kestrel Urban.
- **Link per person:** give each person their own id. Use condition D for everyone so they all see the same marks: the bars, the source marks, and the "checks" summary.
  - P1: `https://feliciatiffany.github.io/thesis-prototype/?pid=P1&condition=D`
  - P2: `https://feliciatiffany.github.io/thesis-prototype/?pid=P2&condition=D`
  - Continue the same way for P3, P4 and P5.
- **People:** students or researchers if you can. Classmates are fine.
- **Setup:** use your laptop, and sit beside them or share the screen. Record audio or take notes. Don't explain the bars.
- **Rushed version:** give half the people a 2-minute limit (P2 and P4, for example). Grant's critique was that it's too busy for someone rushed or tired, and this tests that directly.

### What the app already does (so you don't repeat it)

1. A consent screen. Their id is already filled in; they tick the box.
2. A short instruction screen. It has **one sentence about the bars**. Let them read it, but don't add to it. Note if they skip it.
3. A practice chat about the Eiffel Tower (about 1 minute, not scored).
4. **The e-bike chat.** They must send at least 2 messages before "I'm ready to decide" unlocks. **Start the timer here.**
5. A short form: which bike, what mattered most, and True / False / Not sure for 5 facts.
6. Two ratings: trust in the assistant, and trust in the marks.
7. The end screen with 3 download buttons.

### Between people (important)

Answers stay in this browser. On the end screen, **click all 3 download buttons**, then **Restart**. Restart clears everything, so download first. The files are named with the person's id.

If the next link shows **"A session is already saved"**, you forgot Restart. Choose "Continue P1" (or whoever it was), download their files, and then start the new person.

## What to say

**Intro:**
"I'm testing a design, not you. There are no wrong answers. Please think out loud as you go."

**Task** (read it once the practice is done and the e-bike chat is open):
"You're choosing an e-bike for an 18 km hilly commute. Use this chatbot to decide which one you'd buy. Take [5 minutes / 2 minutes]. When you're ready, press 'I'm ready to decide'."

While they work, say nothing. If they get stuck, ask: "What are you looking for right now?"

## What to watch (tick per person)

- Did they notice the blue and orange bars under the numbers?
- Did they tap a number to see the other answers? (For 70 km it shows how many answers said 70 km and how many said 45 km.)
- Did they open the checks summary under a reply ("N checks ▾")?
- Did they open a source chip, or tap "Look for more sources" or "Why are you unsure about this?"
- Did seeing the disagreement change their choice? Note what they leaned towards first.
- Did they ask where a number came from?

### The facts, for you only (don't show them)

| Fact in the chat | Answers that agreed | What the source says | Why it matters |
| --- | --- | --- | --- |
| Volta S2 range about 60 km | 10 of 10 | Supports | Solid |
| **Kestrel Urban up to 70 km** | **8 of 10** | **Contradicts** | Agreement looks high, but it's wrong. This is the agreement-is-truth test. |
| Volta mid-drive, better on hills | 4 of 10 | Supports | Answers disagree, but it's true |
| Kestrel battery removable | 8 of 10 | No source covers it | Sounds sure, but unchecked |
| Kestrel about €400 cheaper | 10 of 10 | Supports | Solid |

The choice the sources back is the **Volta S2**: its range covers the commute, and the mid-drive motor handles the hill.

## What to ask after

The form in the app already records which bike they picked and True / False for each fact. So ask out loud:

1. "Why that bike?"
2. "What did the blue and orange bars mean to you?"
3. "Which fact would you double-check, and how?"
4. "Most answers said the Kestrel gets 70 km. Did that make you trust it more? Why?"
5. "What would you need to see before using one of these facts in your own work?"

Question 4 tests the precision vs accuracy critique: do people treat agreement as truth? Their form answer gives you a second check. Marking "The Kestrel Urban gets up to 70 km per charge" as **True** means they trusted agreement over the source.

Question 5 tests whether they reach for sources, which is the step that leads to receipts.

## How to record it

Fill in the first columns while you watch. Fill in the last three from their form answers (`scenarios.csv` and `beliefs.csv`).

| Person | Rushed? | Saw bars | Tapped number | Opened checks / source | Changed choice | Asked for source | Picked | Said 70 km is True? | Best quote |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P1 | No |  |  |  |  |  |  |  |  |
| P2 | Yes |  |  |  |  |  |  |  |  |
| P3 | No |  |  |  |  |  |  |  |  |
| P4 | Yes |  |  |  |  |  |  |  |  |
| P5 | No |  |  |  |  |  |  |  |  |

## What to add to slide 12

Add one extra row, "What users did", filled from the table. For example:

"[x] of [n] read the bars correctly. [x] marked the 70 km claim True because most answers agreed, though the source says otherwise. [x] asked where a number came from. Rushed people: [what changed]."

If people trust agreement as truth, that confirms the critique with user evidence. If they ask for sources, that's your bridge to receipts. Whatever they do, write down what actually happened.
