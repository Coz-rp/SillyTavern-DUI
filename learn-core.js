// DUI: learning from what you do. Pure functions (no SillyTavern imports), shared by the extension and the Gym. There's no training
// and no GPU in it: it's counting, examples, and suggestions you approve. Everything stays in your SillyTavern settings.
//   Each Keep, Undo, Good catch, and Wrong is recorded with its rule and a little context, and can be replayed in the Gym (cases.mjs).
//   A fix you keep undoing drops to a mark, and says so. The same phrase undone or called wrong twice in a chat is left alone there.
//   Phrases you keep cutting by hand become suggestions for your slop list.
import { FUNCTION_WORDS, words } from './editor-core.js';
import { diffHunks, fixIdsOf } from './changes-core.js';

const MAX_EVENTS = 150, SHORT = 160, CONTEXT = 300;
const short = (s, n = SHORT) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export const newLearning = () => ({ events: [], fixes: {}, down: {}, exceptions: {}, phrases: {}, dismissed: [] });
export const learningOf = s => ({ ...newLearning(), ...s.learn });

// The regex fixes are the same habits as these style sheet rules, so what you say about one teaches the other.
const RULE_OF_FIX = { 'fix:banlist': 'stock-words', 'fix:contrast': 'not-x-but-y', 'fix:staccato': 'chopped-dialogue', 'fix:fragments': 'staccato', 'fix:echo': 'echo', 'fix:authorship': 'acting-for-you', 'fix:restatements': 'said-twice', 'fix:closingQuestion': 'closing-question', 'fix:cum': 'come-cum' };
const sheetRule = id => RULE_OF_FIX[id] || (id.startsWith('fix:') ? '' : id);

/** A change you can see, as the ids it counts under. */
export const idsOfChange = op => fixIdsOf(op);

// ------------------------------------------------------------------ recording

/** One call: a fix kept or undone, a mark called good or wrong. A changed mind replaces the old call, so it counts once. */
export function recordDecision(learn, { key, id, verdict, from = '', to = '', context = '', chat = '', phrase = '' }, at = Date.now()) {
    const events = learn.events.filter(e => !(e.key === key && e.id === id));
    events.push({ key, id, verdict, from: short(from), to: short(to), context: short(context, CONTEXT), chat, phrase: normalize(phrase || from), at });
    return { ...learn, events: events.slice(-MAX_EVENTS) };
}
export const forgetDecision = (learn, key, id) => ({ ...learn, events: learn.events.filter(e => !(e.key === key && e.id === id)) });

// ------------------------------------------------------------------ turning a rule down

/** A fix landed. Each rule keeps its last five, so "3 of the last 5" counts the ones you let stand too. */
export function recordFixLanded(learn, id, key) {
    const list = [...(learn.fixes[id] || []).filter(f => f.key !== key), { key, undone: false }].slice(-5);
    return { ...learn, fixes: { ...learn.fixes, [id]: list } };
}
export function recordFixUndone(learn, id, key, undone = true) {
    const list = (learn.fixes[id] || []).map(f => (f.key === key ? { ...f, undone } : f));
    return { ...learn, fixes: { ...learn.fixes, [id]: list } };
}

/** How many of a rule's last five fixes you undid, if that's enough to turn it down. */
export function shouldTurnDown(learn, id, { undone = 3 } = {}) {
    if (learn.down[id]) return null;
    const list = learn.fixes[id] || [];
    const n = list.filter(f => f.undone).length;
    return n >= undone ? { undone: n, of: list.length } : null;
}
export const turnDown = (learn, id, how, at = Date.now()) => ({ ...learn, down: { ...learn.down, [id]: { ...how, at } } });
/** Back on, with a clean slate, so the old undos can't turn it straight back down. */
export function bringBack(learn, id) {
    const down = { ...learn.down };
    delete down[id];
    return { ...learn, down, fixes: { ...learn.fixes, [id]: [] } };
}

// ------------------------------------------------------------------ exceptions in one chat

export function normalize(s) {
    return String(s ?? '').toLowerCase().replace(/[*_"“”‘’'`.,!?…;:—–-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** The same phrase undone, or marked wrong, twice in a chat: true when this call is the second. */
export function repeatedUndo(learn, chat, id, phrase) {
    const p = normalize(phrase);
    if (p.replace(/[^a-z]/g, '').length < 4 || p.length > 120) return false;
    if (learn.exceptions[chat]?.[id]?.includes(p)) return false;
    return learn.events.filter(e => e.chat === chat && e.id === id && (e.verdict === 'undo' || e.verdict === 'wrong') && e.phrase === p).length >= 2;
}
export function addException(learn, chat, id, phrase) {
    const here = learn.exceptions[chat] || {};
    const list = [...new Set([...(here[id] || []), normalize(phrase)])];
    return { ...learn, exceptions: { ...learn.exceptions, [chat]: { ...here, [id]: list } } };
}
export function removeException(learn, chat, id, phrase) {
    const here = learn.exceptions[chat] || {};
    return { ...learn, exceptions: { ...learn.exceptions, [chat]: { ...here, [id]: (here[id] || []).filter(p => p !== normalize(phrase)) } } };
}
/** Does this text hold a phrase you've said to leave alone here, under any of these ids? */
export function isExcepted(learn, chat, ids, text) {
    const here = learn.exceptions[chat];
    if (!here) return false;
    const t = normalize(text);
    return ids.some(id => (here[id] || []).some(p => t.includes(p)));
}

// ------------------------------------------------------------------ what the reviewer gets told

/**
 * The rules the reviewer reads, with what to leave alone in this chat. That's all it gets told. Your calls as examples ("don't flag
 * lines like these") were tested and didn't earn a place: the reviewer dropped as many fair marks as unfair ones and got no better
 * at either (tools/gym/results/learn-train.md). An exact phrase can't be misread that way, so that's what carries over.
 */
export function withLearning(rules, learn, { chat = '' } = {}) {
    const exceptions = Object.entries(learn.exceptions[chat] || {});
    if (!exceptions.some(([, list]) => list.length)) return rules;
    return rules.map(r => {
        const here = exceptions.filter(([id]) => sheetRule(id) === r.id).flatMap(([, list]) => list);
        return here.length ? { ...r, learned: { here } } : r;
    });
}

// ------------------------------------------------------------------ your own edits

const COUNT_FOR_WORD = 5, COUNT_FOR_PHRASE = 3;

/**
 * What a hand edit took out: short phrases you cut or replaced, counted across chats. A whole sentence you removed says something
 * about the scene, not about a habit, so only stretches of one to six words count.
 */
export function learnFromEdit(learn, before, after, { names = [] } = {}) {
    if (before === after) return learn;
    const skip = new Set(names.flatMap(n => words(n)));
    const phrases = { ...learn.phrases };
    for (const h of diffHunks(before, after)) {
        const cut = before.slice(h.start, h.end);
        const list = words(cut);
        if (!list.length || list.length > 6) continue;
        if (list.every(w => FUNCTION_WORDS.has(w)) || list.some(w => skip.has(w))) continue;
        const p = list.join(' ');
        phrases[p] = (phrases[p] || 0) + 1;
    }
    const keys = Object.keys(phrases);
    if (keys.length > 300) for (const k of keys.sort((a, b) => phrases[a] - phrases[b]).slice(0, keys.length - 300)) delete phrases[k];
    return { ...learn, phrases };
}

/** Phrases you keep cutting that aren't on your list and that you haven't said no to. Nothing is added without your yes. */
export function editSuggestions(learn, personal = []) {
    const listed = new Set((personal || []).map(normalize));
    return Object.entries(learn.phrases)
        .filter(([p, n]) => n >= (p.includes(' ') ? COUNT_FOR_PHRASE : COUNT_FOR_WORD) && !listed.has(normalize(p)) && !learn.dismissed.includes(p))
        .sort((a, b) => b[1] - a[1]).slice(0, 3).map(([phrase, count]) => ({ phrase, count }));
}
export const dismissSuggestion = (learn, phrase) => ({ ...learn, dismissed: [...new Set([...learn.dismissed, phrase])].slice(-200) });
