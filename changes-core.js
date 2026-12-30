// DUI: changes. Pure functions (no SillyTavern imports), shared by the extension and the Node tests.
// Each fix is kept as its own change against the original reply: { id, start, end, to, action, reasons, matches, on }, where
// start and end are positions in the original and `to` is what stands there instead. Changes never overlap, so any of them
// can be undone and the rest stay. The reply on screen is the original with the changes that are on spliced in.
import { protectedRanges } from './voice-core.js';

const byStart = (a, b) => a.start - b.start || a.end - b.end;
const unique = list => [...new Set(list)];
const isWord = ch => ch !== undefined && /[\w'’-]/.test(ch);

/** The base text with these changes in place. They must be in order and must not overlap. */
export function splice(base, ops) {
    let out = '', pos = 0;
    for (const op of ops) { out += base.slice(pos, op.start) + op.to; pos = op.end; }
    return out + base.slice(pos);
}

/** The one stretch that differs between two texts: { start, end, to }, with start and end in `a`. */
export function spliceOf(a, b) {
    let head = 0;
    while (head < a.length && head < b.length && a[head] === b[head]) head++;
    let tail = 0;
    while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
    return { start: head, end: a.length - tail, to: b.slice(head, b.length - tail) };
}

/**
 * The stretch a cut removed. Cutting "The door creaks. " before "The kettle" looks the same as cutting "door creaks. The ", so
 * when the cut can sit where it was asked for, it sits there.
 */
export function cutOf(a, b, at) {
    const size = a.length - b.length;
    if (size > 0 && a.slice(0, at) + a.slice(at + size) === b) return { start: at, end: at + size, to: '' };
    return spliceOf(a, b);
}

/** How much of a rewrite is the same at each end, so only the words that changed count as changed. Never splits a word. */
export function narrow(from, to) {
    const max = Math.min(from.length, to.length);
    let head = 0;
    while (head < max && from[head] === to[head]) head++;
    while (head > 0 && isWord(from[head - 1]) && (isWord(from[head]) || isWord(to[head]))) head--;
    let tail = 0;
    while (tail < max - head && from[from.length - 1 - tail] === to[to.length - 1 - tail]) tail++;
    while (tail > 0 && isWord(from[from.length - tail]) && (isWord(from[from.length - tail - 1]) || isWord(to[to.length - tail - 1]))) tail--;
    return { head, tail };
}

function foldMeta(hit, meta) {
    const all = [...hit, meta];
    const real = all.filter(m => !m.spacing);
    const kept = real.length ? real : all;
    const out = { ...kept[0], reasons: unique(all.flatMap(m => m.reasons || [])), matches: unique(all.flatMap(m => m.matches || [])), action: kept.every(m => m.action === 'FREE') ? 'FREE' : kept[0].action };
    if (kept.length > 1 && out.action !== 'FREE') out.action = 'REWRITE';
    if (real.length) delete out.spacing;
    return out;
}

/**
 * One more change, given in positions of the text as it stands, stored against the base. Where it overlaps changes already
 * there (`touching`: or only meets them), they fold into one, carrying both reasons. A change that puts the base's own text
 * back disappears.
 */
export function addChange(base, ops, start, end, to, meta = {}, { touching = false } = {}) {
    const out = [];
    let i = 0, delta = 0;
    const size = op => op.to.length - (op.end - op.start);
    while (i < ops.length) {
        const curEnd = ops[i].start + delta + ops[i].to.length;
        if (touching ? curEnd >= start : curEnd > start) break;
        out.push(ops[i]);
        delta += size(ops[i]);
        i++;
    }
    const hit = [];
    let run = delta, j = i;
    while (j < ops.length) {
        const curStart = ops[j].start + run;
        if (touching ? curStart > end : curStart >= end) break;
        hit.push(ops[j]);
        run += size(ops[j]);
        j++;
    }
    const rest = ops.slice(j);
    if (!hit.length) {
        if (start === end && !to) return ops;
        return [...out, { ...meta, start: start - delta, end: end - delta, to }, ...rest];
    }
    const first = hit[0], last = hit[hit.length - 1];
    const curA = first.start + delta, curB = last.start + (run - size(last)) + last.to.length;
    const baseA = start < curA ? start - delta : first.start;
    const baseB = end > curB ? end - run : last.end;
    let cur = base.slice(baseA, first.start);
    hit.forEach((op, k) => { cur += op.to + base.slice(op.end, k + 1 < hit.length ? hit[k + 1].start : baseB); });
    const from = Math.min(start, curA);
    const merged = cur.slice(0, start - from) + to + cur.slice(end - from);
    if (merged === base.slice(baseA, baseB)) return [...out, ...rest];
    return [...out, { ...foldMeta(hit, meta), start: baseA, end: baseB, to: merged }, ...rest];
}

const TOKEN = /[A-Za-z0-9_'’]+|\s+|[^\sA-Za-z0-9_'’]/g;

/** Shortest edit between two lists of words, as the stretches that differ. Null when they're too far apart to be worth it. */
function diffTokens(A, B, limit = 600) {
    const N = A.length, M = B.length, MAX = Math.min(N + M, limit), off = MAX + 1;
    const V = new Int32Array(2 * MAX + 3);
    const trace = [];
    for (let d = 0; d <= MAX; d++) {
        trace.push(V.slice());
        for (let k = -d; k <= d; k += 2) {
            let x = k === -d || (k !== d && V[k - 1 + off] < V[k + 1 + off]) ? V[k + 1 + off] : V[k - 1 + off] + 1;
            let y = x - k;
            while (x < N && y < M && A[x] === B[y]) { x++; y++; }
            V[k + off] = x;
            if (x < N || y < M) continue;
            // Walk back from the end. Everything that isn't a matched pair belongs to a stretch.
            const stretches = [];
            let X = N, Y = M;
            for (let D = d; D > 0; D--) {
                const W = trace[D], K = X - Y;
                const prevK = K === -D || (K !== D && W[K - 1 + off] < W[K + 1 + off]) ? K + 1 : K - 1;
                const prevX = W[prevK + off], prevY = prevX - prevK;
                while (X > prevX && Y > prevY) { X--; Y--; }
                const last = stretches[stretches.length - 1];
                if (last && last.aStart === X && last.bStart === Y) { last.aStart = prevX; last.bStart = prevY; }
                else stretches.push({ aStart: prevX, aEnd: X, bStart: prevY, bEnd: Y });
                X = prevX; Y = prevY;
            }
            return stretches.reverse();
        }
    }
    return null;
}

/** Every stretch that differs between two texts: [{ start, end, to }] with positions in `a`, whole words at a time. */
export function diffHunks(a, b) {
    if (a === b) return [];
    const A = a.match(TOKEN) || [], B = b.match(TOKEN) || [];
    let head = 0;
    while (head < A.length && head < B.length && A[head] === B[head]) head++;
    let tail = 0;
    while (tail < A.length - head && tail < B.length - head && A[A.length - 1 - tail] === B[B.length - 1 - tail]) tail++;
    const posA = [0];
    for (const t of A) posA.push(posA[posA.length - 1] + t.length);
    const part = diffTokens(A.slice(head, A.length - tail), B.slice(head, B.length - tail));
    if (!part) return [spliceOf(a, b)];
    const out = [];
    for (const h of part) {
        const start = posA[head + h.aStart], end = posA[head + h.aEnd];
        const to = B.slice(head + h.bStart, head + h.bEnd).join('');
        const last = out[out.length - 1];
        // Adjacent stretches with only a space between them are one change.
        if (last && !a.slice(last.end, start).trim()) { last.to += a.slice(last.end, start) + to; last.end = end; }
        else out.push({ start, end, to });
    }
    return out;
}

// Spacing left over from a splice. Lines that touch HTML, code, an in-world box or OOC text keep their spacing, since
// indentation there can be the content.
export function tidy(text) {
    const shielded = protectedRanges(text);
    let pos = 0;
    const lines = text.split('\n').map(line => {
        const a = pos, b = pos + line.length;
        pos = b + 1;
        if (shielded.some(([s, e]) => s < b + 1 && e > a)) return line;
        return line.replace(/[ \t]{2,}/g, ' ').replace(/ +([,.!?;:])/g, '$1').replace(/^[ \t]+|[ \t]+$/g, '');
    });
    return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}

// ------------------------------------------------------------------ the record on a message

/** The changes you can see. Spacing cleanup travels with them and is never listed. */
export const visibleOps = rec => (rec?.ops || []).filter(o => !o.spacing);

/** The changes in force. With every real one off, the spacing goes too, so the reply is exactly the original again. */
export function activeOps(rec) {
    const ops = rec?.ops || [];
    return ops.some(o => o.on && !o.spacing) ? ops.filter(o => o.on) : [];
}

export const textOf = rec => splice(rec.original, activeOps(rec));

/** Where each change sits in the reply as it stands: an active one is its new text, the rest the original words. */
export function spansOf(rec) {
    const active = new Set(activeOps(rec));
    let delta = 0;
    return (rec?.ops || []).map(op => {
        const start = op.start + delta;
        if (!active.has(op)) return { op, start, end: start + (op.end - op.start), on: false };
        delta += op.to.length - (op.end - op.start);
        return { op, start, end: start + op.to.length, on: true };
    });
}

/**
 * One pass of fixes added to a message's record. `before` is the reply the pass read and `ops` are its changes to it. A second
 * pass on the same reply, or a Continue, builds on the record, so going back still reaches the first original. Text you
 * undid stays undone: a new change that lands on it is dropped. With `suggest`, new changes wait, off, until you apply them.
 */
export function recordPass(prev, before, ops, { suggest = false, at = Date.now() } = {}) {
    const continued = prev?.ops && before !== prev.edited && before.startsWith(prev.edited);
    const fresh = ops.map(o => ({ ...o, on: !suggest || !!o.spacing, ...(suggest && !o.spacing ? { suggested: true } : {}) }));
    if (!prev?.ops || !(prev.edited === before || continued)) {
        const rec = { original: before, ops: fresh.map((o, i) => ({ ...o, id: i + 1 })), at };
        return { ...rec, edited: textOf(rec) };
    }
    const original = continued ? prev.original + before.slice(prev.edited.length) : prev.original;
    const spans = spansOf(prev);
    let nextId = Math.max(0, ...prev.ops.map(o => o.id || 0)) + 1;
    let active = activeOps(prev);
    const activeSet = new Set(active);
    const waiting = prev.ops.filter(o => !activeSet.has(o));
    for (const op of [...fresh].sort((a, b) => b.start - a.start)) {
        const clash = spans.filter(sp => sp.start < op.end && sp.end > op.start);
        if (clash.some(sp => !sp.on) || (op.spacing && suggest)) continue;
        if (suggest) {
            if (clash.length) continue;
            const shift = spans.filter(sp => sp.on && sp.end <= op.start).reduce((n, sp) => n + sp.op.to.length - (sp.op.end - sp.op.start), 0);
            waiting.push({ ...op, start: op.start - shift, end: op.end - shift, id: nextId++ });
        } else {
            active = addChange(original, active, op.start, op.end, op.to, { ...op, id: nextId++ }, { touching: !!op.spacing });
        }
    }
    const rec = { original, ops: [...active, ...waiting].sort(byStart), at };
    return { ...rec, edited: textOf(rec) };
}

/** Switch changes on or off. */
export function setChange(rec, ids, on) {
    const next = { ...rec, ops: rec.ops.map(o => (ids.includes(o.id) ? { ...o, on, suggested: false, kept: on ? o.kept : false } : o)) };
    return { ...next, edited: textOf(next) };
}

/** A change with a little of the original around it, to show what it did in place. */
export function inContext(rec, op, around = 70) {
    const cut = (s, fromEnd) => {
        if (s.length <= around) return { text: s, more: false };
        const piece = fromEnd ? s.slice(-around) : s.slice(0, around);
        const at = fromEnd ? piece.indexOf(' ') + 1 : piece.lastIndexOf(' ');
        return { text: fromEnd ? piece.slice(at) : piece.slice(0, at > 0 ? at : piece.length), more: true };
    };
    const line = s => s.split('\n');
    const left = line(rec.original.slice(0, op.start)).pop();
    const right = line(rec.original.slice(op.end))[0];
    const before = cut(left, true), after = cut(right, false);
    return { before: before.text, from: rec.original.slice(op.start, op.end), to: op.to, after: after.text, moreBefore: before.more, moreAfter: after.more };
}

// ------------------------------------------------------------------ what each kind of fix is called

const STOCK_KIND = { check: 'banlist', name: 'Stock phrases', why: 'A phrase models lean on.' };
export const FIX_KINDS = {
    'stock phrase': STOCK_KIND,
    'stock reaction': STOCK_KIND,
    'atmosphere filler': STOCK_KIND,
    'Claude tell': STOCK_KIND,
    'contrast framing': { check: 'contrast', name: 'Not X, but Y', why: 'Defines something by knocking down a rival.' },
    'chopped dialogue fragment': { check: 'staccato', name: 'Chopped dialogue', why: 'Speech cut into fragments for effect.' },
    'narration fragment': { check: 'fragments', name: 'Fragments', why: 'A verbless beat after a full sentence.' },
    'echoes the user': { check: 'echo', name: 'Echoing you', why: 'Speech repeating your words back.' },
    "writes the player's action": { check: 'authorship', name: 'Acting for you', why: 'Narration that acted, spoke, or decided for you.' },
    'says it twice': { check: 'restatements', name: 'Saying it twice', why: 'A line that repeated itself.' },
    'asks the player what they do': { free: 'closingQuestion', name: '"What do you do?"', why: 'Narration asking what you do.' },
    'em dash': { free: 'emDash', name: 'Extra em dashes', why: 'Only the first sentence with dashes keeps them.' },
    'cum, not come': { free: 'cum', name: 'Cum, not come', why: '"Come" for an orgasm, in a plainly sexual paragraph.' },
};
/** A rule from the style sheet is named by the rule itself. */
export const kindOf = reason => FIX_KINDS[reason] || { name: reason || 'Change', why: '' };

/** How a kind of fix is stored when it's switched off for one chat or character, beside the style sheet's rules. */
const fixId = kind => `fix:${kind.check || kind.free}`;
export const fixIdsOf = op => unique([...(op.reasons || []).map(kindOf).filter(k => k.check || k.free).map(fixId), ...(op.rules || [])]);
export const fixNameOf = id => Object.values(FIX_KINDS).find(k => (k.check || k.free) && fixId(k) === id)?.name || '';

/** Settings for this chat and character: fixes switched off here don't run here. */
export function settingsHere(s, { chat = '', character = '' } = {}) {
    const off = [...(s.sheet?.off?.chat?.[chat] || []), ...(s.sheet?.off?.character?.[character] || []), ...Object.keys(s.learn?.down || {})].filter(id => id.startsWith('fix:')).map(id => id.slice(4));
    if (!off.length) return s;
    const skip = group => Object.fromEntries(Object.entries(group || {}).map(([k, v]) => [k, off.includes(k) ? false : v]));
    return { ...s, checks: skip(s.checks), free: skip(s.free) };
}

// ------------------------------------------------------------------ finding a change on screen

const SKIP_SOURCE = /[\s*_~`#>]/;

/**
 * For each character of a reply's source, its position in the text on screen, or -1. Markdown marks don't show on screen, and
 * other extensions can add or hide text, so where the two part ways this looks ahead for the next few source characters and
 * picks up from there. A change that can't be found simply gets no underline; the chip still lists it.
 */
export function alignText(src, dom, reach = 800) {
    const map = new Int32Array(src.length).fill(-1);
    let i = 0, j = 0;
    while (i < src.length && j < dom.length) {
        if (src[i] === dom[j]) { map[i++] = j++; continue; }
        if (/\s/.test(dom[j])) { j++; continue; }
        if (SKIP_SOURCE.test(src[i])) { i++; continue; }
        const probe = src.slice(i, i + 6);
        const at = probe.length >= 3 ? dom.slice(j, j + reach).indexOf(probe) : -1;
        if (at >= 0) j += at;
        else i++;
    }
    return map;
}

/** A span's place on screen: [start, end) in the screen text, from the characters of it that could be found, or null. */
export function screenSpan(map, start, end) {
    let a = start, b = end - 1;
    while (a <= b && map[a] < 0) a++;
    while (b >= a && map[b] < 0) b--;
    return a > b ? null : [map[a], map[b] + 1];
}

/** A change too small to tap (a comma for a dash) is underlined with the words on either side of it. */
export function widenTiny(text, start, end) {
    if ((text.slice(start, end).match(/\w/g) || []).length >= 3) return [start, end];
    let a = start, b = end;
    while (a > 0 && text[a - 1] !== '\n' && !isWord(text[a - 1])) a--;
    while (a > 0 && isWord(text[a - 1])) a--;
    while (b < text.length && text[b] !== '\n' && !isWord(text[b])) b++;
    while (b < text.length && isWord(text[b])) b++;
    return [a, b];
}
