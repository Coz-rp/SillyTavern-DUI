<h1 align="center">🚨 DUI</h1>

<p align="center">
<b>Drafting Under the Influence.</b> Better prose, less slop. A SillyTavern extension that steers the next reply away from your model's habits, fixes what slips through line by line, and learns your model's fingerprint from your own chats.<br>
It rewrites only the lines it flags, and one tap brings the original back.
</p>

Your model's been drafting under the influence. DUI pulls it over: what you like stays, and the slop goes. It works with any preset, any character, and Chat Completion or Text Completion.

> ⚡ **Keep it fast and cheap.** Give DUI its own model, separate from the one you roleplay with. The reviewer reads a whole reply each time, with the card and the recent scene, so pick a cheap model at low reasoning effort. In testing, GPT-6 Luna marked the most (about $0.03 per 100 replies), Gemini 3.8 Flash marked less with fewer false alarms (about $0.35), and Haiku 5.5 missed far more than either. Local models (KoboldCpp, Ollama, and the like) work too, though they haven't been measured.

## ✨ How it works

**Before a reply is written,** DUI checks what the reviewer found in your last four replies. When a rule broke in two of them, a short note just before your last message restates it, so the next reply avoids it. That costs nothing extra. A mark you called wrong doesn't count, and neither does a rule you've switched off here. With the reviewer off, DUI reads your last few replies for what they keep doing instead: passages that come back word for word, stock phrases used again and again, every reply ending on a question, short sentences strung together, sentences all the same length, a name in every spoken line. Chats whose replies are notes or lists (a card-building tool, say) get no note.

**After a reply arrives,** a few fixes happen with no model at all, then a quick rule pass flags suspect lines. Most replies come back with nothing flagged. When something is, the model you picked rewrites **only those lines**; nothing else in the reply changes.

Rewrites are checked before they're used. One is refused if it would:

- add content the line didn't have;
- bring in another stock phrase;
- leave a sentence cut off.

**You can see every change, when you want to.** A reply reads clean, with only a small pen beside its name counting what DUI did. Tap the pen and a list opens under the reply, with each change underlined above it and a small ✂️ where text was cut. Each row shows what it was and why, with **Undo this**, **Keep**, and **Not in this chat**, which undoes it and stops that kind of fix in this chat. Changes are kept separately, so undoing one leaves the rest alone, and a later pass won't redo what you undid. **What DUI did in this chat**, in the panel, lists every fix and mark in the chat, filtered by rule if you like. Switch on **Always underline** if you'd rather see them as you read.

The ✒️ pen button in a message's menu switches between the original and the fixed version in one go.

**Suggest only** changes nothing by itself. Fixes wait in the reply's list with an **Apply** button.

| Check | What it catches |
|---|---|
| Stock phrases | Common model tells and stock phrasing ("a muscle ticks in her jaw", "for a long moment", "of its own accord") |
| Not X, but Y | "Not a threat, but a promise" framing |
| Chopped dialogue | Dialogue broken into staccato fragments |
| Fragments | Narration in sentence fragments |
| Echoing you | Speech that parrots your words back |
| Acting for you | Narration that opens on you doing something ("You nod.") that your own message didn't say |
| Saying it twice | A line that restates itself ("You did it. You really did it.") |
| Repeats | Phrases repeated from recent replies: **marked only**, never rewritten |

**No model needed:** a closing line of narration asking what you do ("*What do you do?*") goes, em dashes after the first sentence that has them become commas or semicolons without creating comma splices, and "come" for an orgasm becomes "cum" in a plainly sexual paragraph. Each one has its own switch.

Add your own phrases to the **slop list**, one per line. The line fixes leave these as written, because a line-by-line rewrite only traded one phrase for a synonym; the reviewer marks them instead.

It never touches HTML, code, in-world `%%` boxes, out-of-character text (`((OOC: …))`, whole lines in `[brackets]`), or another extension's markup. Replies that read like notes or lists rather than roleplay are left alone, and so is a reply you stopped before it finished. If something else changes a reply while DUI is working on it, DUI checks the new text instead of overwriting it.

## 👓 The reviewer and your style sheet

After the fixes, a model reads the whole reply the way an editor would, with the card, the scene, and your last message in mind, and marks the lines that break your **style sheet**. It knows a catchphrase from a tic, a stammer from chopped prose, and your own action from one written for you. **It changes nothing.** The pen beside the reply's name counts its marks, and tapping it shows each one and why, with a dotted underline in the reply. From there you can say **Good catch** or **Wrong**, which keeps a score beside the rule, or switch the rule off **in this chat** or **for this character**.

The style sheet opens from the panel. Every rule is plain text, so there's no code to learn:

- Switch any rule or whole pack on or off. It ships with Stock phrases, Constructions, Rhythm, Dialogue, Repetition, Roleplay manners, and Explicit wording (off by default).
- Edit what a rule catches and what never counts, and put back the original whenever you like.
- Write your own rule in plain words ("Anyone checking a phone in the middle of a scene"). It works from the next reply.
- **Try on last reply** runs just that rule, so you can see what it catches before you rely on it.
- **Export** a pack as a file to share, and **Import** someone else's. You see what's in a pack before it's added.
- An update to a rule you've edited never overwrites your version. You choose between the new version and yours.

The reviewer costs one extra model call per reply and holds nothing up. It can use its own connection profile.

### Fixing what it marks

Nothing changes until you ask, or until you set a rule to **Try to fix it right away** in the style sheet.

- **Fix this** and **Fix all** send marks to the fixer, which cuts a line or rewrites its sentence, whichever the problem needs. It can restructure a sentence, and it can't add facts, people, or events.
- A **verifier** on a second model then reads both versions without being told which is the fix, and checks that no fact, spoken line, or detail was lost. If the fix doesn't hold up, the reply stays as it was and the mark says so. With Sonnet 5.5 fixing, Gemini 3.8 Flash did this job best in testing, ahead of Sonnet 5.5 checking its own fixes and well ahead of GPT-6 Luna.
- What lands is an ordinary change, so you can undo it like any other.
- **Rewrite from here** keeps the reply up to the last whole sentence before a mark and has your writer carry on from there. **Second take** has your writer try the whole reply again. Both use your roleplay model, only when you tap, and both write on a new swipe, so the reply you have stays one swipe back.

## 🧠 It learns from what you do

There's no training and no GPU in it, just counting and suggestions you approve. It all stays in your SillyTavern settings.

- **A fix you keep undoing turns itself down.** Undo 3 of a kind of fix's last 5 and it drops to a mark, and says so. One tap puts it back.
- **The same phrase twice is left alone.** Undo a phrase twice in a chat, or mark it wrong twice, and DUI leaves it alone in that chat. That's reversible too.
- **Your own edits suggest additions.** Cut a phrase by hand three times (a single word, five) and the panel offers to add it to your slop list. Nothing is added without your yes.

## 👁️ Show replies once they're fixed

Switch this on and a new reply stays blurred under **Polishing…** until its fixes are in, so you only ever read the fixed version. While a reply streams, the paragraphs that are already finished go to the model early, so there's little left to do when it ends. It never holds a reply longer than 45 seconds.

## 📊 Voice report

**Voice report** opens a page per model:

- **What DUI did:** how many replies it checked, what each rule flagged, marked, and fixed, and how often you switched a fix back to the original. Each switch back counts as a false alarm for the rules that changed that reply, so a rule's false-alarm rate sits next to its fixes. Rewrites the guards refused are listed by reason.
- **Fingerprint:** **Scan my chats** reads your recent chats and finds the passages that model keeps coming back to, its stock phrases per 1,000 words, and how often its replies end on a question or run every sentence at one length. Names, the card's own words, and your words don't count. A passage marked **↑** is rising: your newest replies use it at least twice as often as the older ones, which is how a new habit shows up after you cut an old one. **+ slop list** puts it straight onto your list.

The scan runs in your browser, and the report stays in your SillyTavern settings.

## 🚀 Install

1. In SillyTavern, open **Extensions**, choose **Install extension**, and paste `https://github.com/Coz-rp/SillyTavern-DUI`.
2. Open **Extensions → DUI** and pick a connection profile under **Model**. (No profiles yet? Save one in the plug menu under Connection Profile first.)

That's it: the next reply gets checked. If you used WH Editor, DUI's earlier name, your settings, slop list, and report carry over the first time it loads.

## ⚙️ Settings

| Setting | What it does | Default |
|---|---|---|
| Switch in the heading | Turns DUI on or off. Off, replies come through untouched; the pen button still works on ones it already fixed | On |
| DUI model | The connection profile that rewrites flagged lines | (pick one) |
| Steer | The note before each reply about what your recent replies keep doing; the panel shows the last one sent | On |
| Show replies once they're fixed | Blurs a new reply until its fixes are in | Off |
| What it fixes | The checks in the table above, each switchable | All on |
| No model needed | The three fixes that need no model, each switchable | All on |
| Slop list | Phrases DUI watches for, one per line; `#` starts a comment | Empty |
| Voice report | The report above | (button) |
| Run on last reply | Runs it now, even while it's off | (button) |

The panel also has the **Reviewer** switch (on), its **Reviewer model** (the same model as the fixes unless you pick another), and the **Style sheet**.

`/dui` runs it on the last reply, or on a message id (`/dui 42`).

## 🔒 Privacy

When a reply has flagged lines, DUI sends that reply, with the flagged lines marked, your last message, and the character's and persona's names to the connection profile you pick. A reply with nothing flagged is never sent. The steering note goes into your own roleplay prompt; the voice report reads your chats inside your browser. Nothing else leaves your SillyTavern, and there's no telemetry.

## 💜 Credits

DUI by Coz, built with Claude. Project page: [coz-rp.github.io/dui](https://coz-rp.github.io/dui/). The stock-phrase list and the fingerprint draw on published research into AI prose (Antislop, Pangram, Graphite) and Anthropic's prompting guidance.
