// DUI: voice core. Pure functions (no SillyTavern imports), shared by the extension and the Node tests.
//   steeringNote() reads your recent replies before the next one is written and names what they keep doing: phrases
//   that come back, stock phrases used again and again, replies that all end on a question, short sentences strung
//   together, even sentence lengths, a name in every line. The note goes into the prompt, so the next reply avoids them
//   at no extra cost. It never gives shape orders like "open on something else": those pushed the writer toward filler.
//   freeFixes() makes the fixes that need no model.
// The stock phrases are DUI's own lexicon. They live in code and reach a model only when a reply has already used one.

export const STOCK = [
    String.raw`shiver(?:s|ed)? (?:ran |runs |running |went |goes |crawl\w* )?down (?:his|her|their|my|your|its) spine`,
    String.raw`breath (?:she|he|they|I|you) (?:didn't|did not|hadn't) know (?:she|he|they|I|you) (?:was|were|had been) holding`,
    String.raw`(?:his|her|their|my|your|its) breath (?:hitch|catch)\w*|breath (?:hitched|caught) in (?:his|her|their|my|your|its) throat`,
    String.raw`\bbreathy\b`,
    String.raw`\bsomething \w+ (?:in|behind) (?:his|her|their|my|your|its) (?:eyes|voice|gaze)\b`,
    String.raw`\ba glint in (?:his|her|their|my|your|its) eyes?`,
    String.raw`\bpupils? (?:blown|dilat\w*)|eyes blown wide`,
    String.raw`\b(?:couldn't|could not|can't|cannot) help but\b`,
    String.raw`\bdespite (?:himself|herself|themselves|myself|yourself)\b`,
    String.raw`white-knuckled|knuckles (?:whiten\w*|white)`,
    String.raw`\bmuscle (?:jump|tick|twitch)\w* in (?:his|her|their|my|your|its) jaw|\bjaw (?:ticks|ticked|ticking)\b`,
    String.raw`\bopen(?:s|ed) (?:his|her|their|my|your|its) mouth,? (?:then )?(?:clos|shut)\w* it`,
    String.raw`\bhuff(?:s|ed)? (?:out )?a (?:soft |small |quiet |short )?laugh`,
    String.raw`\bghost of a smile\b`,
    String.raw`\bcard(?:s|ed|ing) (?:his|her|their|my|your|its) fingers through\b`,
    String.raw`\b(?:makes|made|lets out|let out) a (?:small|soft|strangled|low|quiet|little) (?:sound|noise)\b`,
    String.raw`\b(?:washed|washes|crashed|crashes|flooded|floods) (?:over|through) (?:him|her|them|me|you)\b`,
    String.raw`\bsomething (?:deep )?(?:inside|in) (?:him|her|them|me|you) (?:broke|breaks|shifted|shifts|cracked|cracks|stirred|stirs)\b`,
    String.raw`\bsomething shift(?:s|ed)\b`,
    String.raw`\bbefore (?:she|he|they|I|you) (?:could|can) stop (?:himself|herself|themselves|myself|yourself)\b`,
    String.raw`\b(?:caught|catches) (?:himself|herself|themselves|myself|yourself) \w+ing\b`,
    String.raw`\ba lump in (?:his|her|their|my|your|its) throat|\bheart in (?:his|her|their|my|your|its) throat|\bknot in (?:his|her|their|my|your|its) (?:stomach|gut)|\bpool(?:s|ed|ing) (?:low )?in (?:his|her|their|my|your|its) (?:gut|belly|stomach)`,
    String.raw`\btuck(?:s|ed)? (?:a strand of |a lock of )?(?:his|her|their|my|your|its) hair behind (?:his|her|their|my|your|its) ear`,
    String.raw`\btilt(?:s|ed)? (?:his|her|their|my|your|its) head\b`,
    String.raw`\bheart hammer\w*|\bswallow(?:s|ed) hard\b|\bfor a long moment\b|\bsaid quietly\b|\bsays quietly\b`,
    String.raw`\bvoice (?:barely|just) above a whisper|\bbarely a whisper\b|\beyes never leaving\b|\bsmile that (?:didn't|doesn't|did not) reach (?:his|her|their|my|your|its) eyes`,
    String.raw`\b(?:smile|smirk) (?:playing|tugging|tugged|played|plays|tugs) (?:at|on) (?:his|her|their|my|your|its) (?:lips|mouth)`,
    String.raw`\blow chuckle\b|\ba low rumble\b`,
    String.raw`\bthe air (?:was |is |hung |hangs |grew |grows )?(?:thick|heavy) with\b|\b(?:the )?silence (?:stretched|stretches|settled|settles)\b`,
    String.raw`\bthe world (?:seemed to |seems to )?(?:fell|falls|fall) away\b|\bthe world seem(?:s|ed) to \w+`,
    String.raw`\blike a physical (?:thing|blow|weight|presence|force|touch)\b`,
    String.raw`\bozone\b|\bpetrichor\b|\bdust motes\b|\bmetallic tang\b`,
    String.raw`\b(?:smells?|smelled) (?:like|of) (?:cedar|sandalwood|cardamom)\b`,
    String.raw`\b(?:a dog|dogs) bark(?:s|ed|ing)? (?:somewhere|in the distance)|\bsomewhere,? (?:a|an|someone)\b|\bin the distance,\b|\bdistant siren\b`,
    String.raw`\b(?:hung|hangs|hanging) (?:in the air|between them)\b|\b(?:sat|sits) between them\b|\bthat lands\b`,
    String.raw`\btestament to\b|\btapestry of\b|\bsymphony of\b|\bdance as old as time\b`,
    String.raw`\bsomething primal\b|\bpredatory (?:grin|smile|smirk|look)\b|\bferal (?:grin|smile)\b`,
    String.raw`\bheat pool\w*|\bwet heat\b|\bministrations\b`,
    String.raw`\bimpossibly \w+`,
    String.raw`\b(?:after|for) a beat\b|\ba beat (?:passes|later|of silence)\b|\banother beat\b`,
    String.raw`\breckless abandon\b|\bsilent invitation\b|\bunhurried(?:ly)?\b`,
    String.raw`\bseductive(?:ly)? purr|\bpurr(?:s|ed)? seductively|\bsmirk(?:s|ed|ing)? playfully|\bmischievous glint|\bglint of mischief|\bsparkl\w+ with mischief`,
    String.raw`\bthe ritual of\b|\bthe (?:kind|sort) of \w+ (?:that|you|who)\b`,
    String.raw`\bthe weight of (?:it|the moment|that|this|everything|what|his words|her words)\b|\bthe sound of (?:him|her|them|me|you)\b|\bthe shape of (?:it|the moment|things)\b`,
    String.raw`\bnot (?:unwelcome|unkind|unpleasant)\b|\band bad decisions\b`,
    String.raw`\b(?:you|little) (?:gremlin|goblin)\b`,
    String.raw`\bfeeling seen\b|\bfeeling heard\b|\bundeniable connection\b`,
    String.raw`\bweaponi[sz]ed\b|\bshort-circuit\w*|\bload-bearing\b|\brecalibrat\w+|\bfiled (?:that|it|this) away\b|\bnoted and shelved\b`,
    String.raw`\b(?:is|was|are) doing something to\b|\bsa(?:ys|id) it simply\b`,
    String.raw`\ba (?:mix|mixture|blend) of \w+ and \w+\b`,
    String.raw`\b(?:electric|crackling) tension\b|\btension crackl\w+|\bpalpable\b`,
    String.raw`\bmaybe, just maybe\b|\bever the \w+\b|\bfor now, that (?:was|is) enough\b`,
    String.raw`\bcouldn't shake the feeling\b|\bfor what felt like an eternity\b|\ba newfound sense of\b|\bready to face whatever\b`,
    String.raw`\ba (?:wave|surge|rush|flood) of (?:\w+ )?(?:relief|desire|guilt|pleasure|emotion|panic|fear|arousal|lust|warmth|pride|shame|anger|tenderness|affection)\b`,
    String.raw`\bsomehow\b|\bhalf[- ]expect\w*|\bmore than anything\b|\bthere's something about\b|\bthere's a specific kind of\b`,
    String.raw`\b(?:this|that) matters\b|\bearns? its (?:keep|place)\b|\bin short,`,
    String.raw`\bhere's the (?:thing|deal|part|truth)\b|\breal talk\b|\bhonest answer\b|\bbottom line\b`,
    String.raw`\byour call\.|\bwhat do you want to do\?|\bso,? what now\?`,
    String.raw`\bit sounds like you're\b|\bthat's (?:completely |totally )?valid\b|\byou don't have to answer that\b|\bhow are you holding up\b|\bI notice you're\b`,
    String.raw`\bwhich, honestly\b|\bbest night of my life\b|\bnot a question\.`,
    String.raw`\bnobody's ever (?:said|done) that\b|\bno one's ever (?:said|done) that\b|\b(?:nobody|no one)'s ever really seen me\b|\byou really see me\b|\bmost people wouldn't\b|\byou're not like (?:other|anyone)\b`,
];
export const DEFAULT_NAMES = ["Elara","Elias","Kael","Kaelen","Kira","Lyra","Liora","Nova","Astra","Jax","Vesper","Ember","Silas","Aria","Zephyr","Seraphina","Cassian","Lucien","Lysander","Malachi","Valerius","Alastair","Thorne","Vance","Voss","Vane","Blackwood","Ashworth","Hargreaves","Marcus","Elena","Priya","Chloe","Maya"];

// Prose only: HTML, comments, in-world boxes, code, OOC text, scene headers and rules drop out.
const NEUTRAL_LINE = /^\s*(?:(?:[-*_]\s*){3,}|#{0,4}\s*\**\s*\[?\s*📍.*)$/u;
export function proseOf(text) {
    return String(text)
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<details[\s\S]*?<\/details>/gi, ' ')
        .replace(/%%[\s\S]*?%%end%%/gi, ' ')
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/\(\([\s\S]*?\)\)/g, ' ')
        .replace(/<[^>]+>/g, ' ')
        .split('\n').filter(l => !NEUTRAL_LINE.test(l)).join('\n');
}

/** Character ranges a fix must never touch: comments, HTML, in-world boxes, code, OOC text, bracket lines. */
export function protectedRanges(text) {
    const ranges = [];
    for (const re of [/<!--[\s\S]*?-->/g, /<details[\s\S]*?<\/details>/gi, /<([a-z][a-z0-9]*)\b[^>]*>[\s\S]*?<\/\1>/gi, /%%[\s\S]*?%%end%%/gi, /```[\s\S]*?```/g, /\(\([\s\S]*?\)\)/g, /^[ \t]*\[[^\n]*\][ \t]*$/gm]) {
        let m;
        while ((m = re.exec(text))) ranges.push([m.index, m.index + m[0].length]);
    }
    return ranges;
}

/** Apply `fn` to the stretches of `text` outside the protected ranges. */
function outsideProtected(text, fn) {
    const ranges = protectedRanges(text).sort((a, b) => a[0] - b[0]);
    let out = '', pos = 0;
    for (const [s, e] of ranges) {
        if (e <= pos) continue;
        if (s > pos) out += fn(text.slice(pos, s));
        out += text.slice(Math.max(s, pos), e);
        pos = e;
    }
    return out + fn(text.slice(pos));
}

/** The prose as speech and narration, in order. */
export function segments(prose) {
    const out = [];
    const re = /"([^"\n]*)"|“([^”\n]*)”/g;
    let last = 0, m;
    while ((m = re.exec(prose))) {
        if (m.index > last) out.push({ kind: 'narration', text: prose.slice(last, m.index) });
        out.push({ kind: 'speech', text: m[1] ?? m[2] });
        last = re.lastIndex;
    }
    if (last < prose.length) out.push({ kind: 'narration', text: prose.slice(last) });
    return out.map(s => ({ ...s, text: s.kind === 'narration' ? s.text.replace(/[*_]/g, ' ') : s.text })).filter(s => /\w/.test(s.text));
}
const sentences = s => s.split(/(?<=[.!?…])\s+|\n+/).map(x => x.trim()).filter(x => /\w/.test(x));
// The prose cut at sentence ends, quote marks and italics, so a phrase never runs from speech into narration.
const clauses = text => proseOf(text).split(/[.!?…"“”*_\n]+/).filter(x => /\w/.test(x));
const wordsOf = s => s.match(/[A-Za-z][A-Za-z'’]*/g) || [];
const avg = xs => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
const sd = xs => { const m = avg(xs); return Math.sqrt(avg(xs.map(x => (x - m) ** 2))); };

const FUNCTION = new Set(`a an the and or but so as at by for from in into of on onto to with without up down out over under off
    is are was were be been being am do does did has have had it its it's this that these those there here then than
    he she they you i we him her them me us his hers their theirs your yours my mine our ours who whom whose which what
    not no just only still even very too also again now while when where how all any some each every both one ones
    like same own more most less much many if because though although until since i'm you're she's he's it's don't
    can't won't isn't wasn't didn't doesn't i'll you'll she'll he'll we're they're there's that's let's got get gets`.split(/\s+/));
// Capitalized words that aren't names, for the name count in speech.
const NOT_NAMES = new Set(['God', 'Jesus', 'Christ', 'Mom', 'Dad', 'Sir', 'Okay', 'Fine', 'Yeah', 'Yes', 'Fuck', 'Shit', 'Please', 'Thanks', 'Hey', 'Oh', 'Well', 'Just', 'And', 'But', 'The', 'You', 'Your', 'What', 'That', 'This', 'There', 'Then', 'Now', 'Not', 'No',
    'She', 'He', 'They', 'It', 'Her', 'Him', 'His', 'Them', 'Their', 'Its', 'We', 'Our', 'Us', 'Me', 'My', 'Mine']);

/** The shape of one reply: how it ends, sentence lengths, short-sentence runs, names in speech. */
export function analyze(text) {
    const prose = proseOf(text);
    const segs = segments(prose);
    const last = segs[segs.length - 1];
    const ending = !last ? null : last.kind === 'speech' ? (/\?\s*$/.test(last.text.trim()) ? 'question' : 'speech') : 'narration';
    const all = segs.flatMap(s => sentences(s.text).map(t => ({ kind: s.kind, t, n: wordsOf(t).length })));
    const lens = all.map(x => x.n).filter(n => n > 0);
    const cv = lens.length >= 6 ? sd(lens) / avg(lens) : null;
    let run = 0, maxRun = 0;
    for (const s of all) {
        if (s.kind === 'narration' && s.n <= 5 && /[.!?…]$/.test(s.t)) maxRun = Math.max(maxRun, ++run);
        else if (s.kind === 'narration') run = 0;
    }
    const named = {};
    for (const s of segs.filter(x => x.kind === 'speech')) {
        // A capitalized word in mid-sentence ("come here, Sarah"), not one that opens a sentence or a contraction ("She's").
        for (const w of new Set(s.text.match(/(?<=[a-z0-9,;:]\s)[A-Z][a-z]{2,}\b(?!['’])/g) || [])) if (!NOT_NAMES.has(w)) named[w] = (named[w] || 0) + 1;
    }
    const nameRepeats = Object.entries(named).filter(([, n]) => n > 2).sort((a, b) => b[1] - a[1]).map(([w]) => w);
    return { ending, cv, maxRun, nameRepeats, words: lens.reduce((a, b) => a + b, 0) };
}

/** Phrases of three to five words that came back in two or more of the recent replies, longest first. */
export function repeatedPhrases(replies, { exclude = '' } = {}) {
    const avoid = String(exclude).toLowerCase();
    const df = new Map();
    replies.forEach((r, ri) => {
        const seen = new Set();
        for (const chunk of clauses(r)) for (let n = 5, ws = wordsOf(chunk); n >= 3; n--) {
            for (let i = 0; i + n <= ws.length; i++) {
                const win = ws.slice(i, i + n);
                if (win.some((w, k) => /^[A-Z]/.test(w) && !(k === 0 && FUNCTION.has(w.toLowerCase())) && w !== 'I')) continue;
                const lower = win.map(w => w.toLowerCase());
                if (lower.filter(w => !FUNCTION.has(w)).length < 2) continue;
                const key = lower.join(' ');
                if (seen.has(key) || avoid.includes(key)) continue;
                seen.add(key);
                const e = df.get(key) || { n, replies: new Set() };
                e.replies.add(ri);
                df.set(key, e);
            }
        }
    });
    const newest = replies.length - 1;
    const hits = [...df.entries()].filter(([, e]) => e.replies.size >= 2 && (e.replies.has(newest) || e.replies.size >= 3))
        .sort((a, b) => b[1].n - a[1].n || b[1].replies.size - a[1].replies.size);
    const fives = new Set(hits.filter(([, e]) => e.n === 5).map(([k]) => k));
    // A passage repeated whole shows up as a run of overlapping five-word windows: grow the first into the passage.
    const grow = k => {
        let w = k.split(' ');
        for (let more = true; more && w.length < 14;) {
            more = false;
            for (const f of fives) {
                const fw = f.split(' ');
                if (fw.slice(0, 4).join(' ') === w.slice(-4).join(' ')) { w = [...w, fw[4]]; more = true; break; }
                if (fw.slice(1).join(' ') === w.slice(0, 4).join(' ')) { w = [fw[0], ...w]; more = true; break; }
            }
        }
        return w.join(' ');
    };
    const tri = s => { const w = s.split(' '); return w.slice(0, -2).map((_, i) => w.slice(i, i + 3).join(' ')); };
    const chosen = [];
    for (const [k, e] of hits) {
        const phrase = e.n === 5 ? grow(k) : k;
        if (chosen.some(c => tri(phrase).some(t => tri(c).includes(t)))) continue;
        chosen.push(phrase);
        if (chosen.length === 3) break;
    }
    return chosen;
}

let stockRes = null;
/** Stock phrases used more than once across the recent replies, as [phrase, count], most used first. */
export function stockRepeats(replies) {
    stockRes ??= STOCK.map(p => new RegExp(p, 'gi'));
    const count = new Map();
    for (const r of replies) {
        const prose = proseOf(r);
        for (const re of stockRes) for (const m of prose.matchAll(re)) { const k = m[0].toLowerCase(); count.set(k, (count.get(k) || 0) + 1); }
    }
    return [...count.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 3);
}

/**
 * A model's fingerprint across many replies: the passages it keeps coming back to, the stock phrases it uses most, and
 * how often its replies end on a question, run short sentences together or keep every sentence the same length.
 * "Rising" marks a passage the newest quarter of the replies uses at least twice as often as the rest, which is how a
 * substitute shows up after a phrase gets cut.
 * @param {{text: string, exclude?: string}[]} items  one model's replies, oldest first; `exclude` holds text whose
 *   phrases don't count against it (the card, the player's own messages in that chat)
 */
export function phraseProfile(items, { top = 30 } = {}) {
    const n = items.length;
    if (!n) return null;
    const cut = Math.floor(n * 0.75);
    const df = new Map();
    items.forEach((it, idx) => {
        const avoid = String(it.exclude || '').toLowerCase();
        const seen = new Set();
        // Phrases stay inside one sentence or one spoken line.
        for (const chunk of clauses(it.text)) {
            const ws = wordsOf(chunk);
            for (let i = 0; i + 4 <= ws.length; i++) {
                const win = ws.slice(i, i + 4);
                if (win.some((w, k) => /^[A-Z]/.test(w) && !(k === 0 && FUNCTION.has(w.toLowerCase())) && w !== 'I')) continue;
                const lower = win.map(w => w.toLowerCase());
                const content = lower.filter(w => !FUNCTION.has(w)).length;
                if (!content) continue;
                const key = lower.join(' ');
                if (seen.has(key) || (avoid && avoid.includes(key))) continue;
                seen.add(key);
                const e = df.get(key) || { all: 0, recent: 0, strong: content >= 2 };
                e.all++;
                if (idx >= cut) e.recent++;
                df.set(key, e);
            }
        }
    });
    const min = Math.max(5, Math.ceil(n * 0.01));
    // Every common piece can link a chain; only pieces with two content words start one.
    const common = new Map([...df].filter(([, e]) => e.all >= min));
    // Chain overlapping four-word pieces into the passage they come from, keeping the weakest count along the chain.
    const used = new Set();
    const passages = [];
    for (const [k, e] of [...common].sort((a, b) => b[1].all - a[1].all)) {
        if (used.has(k) || !e.strong) continue;
        let words = k.split(' '), all = e.all, recent = e.recent;
        used.add(k);
        for (let grew = true; grew && words.length < 14;) {
            grew = false;
            for (const [k2, e2] of common) {
                if (used.has(k2)) continue;
                const w2 = k2.split(' ');
                if (w2.slice(0, 3).join(' ') === words.slice(-3).join(' ')) { words.push(w2[3]); all = Math.min(all, e2.all); recent = Math.min(recent, e2.recent); used.add(k2); grew = true; break; }
                if (w2.slice(1).join(' ') === words.slice(0, 3).join(' ')) { words.unshift(w2[0]); all = Math.min(all, e2.all); recent = Math.min(recent, e2.recent); used.add(k2); grew = true; break; }
            }
        }
        const recentRate = recent / Math.max(1, n - cut), olderRate = (all - recent) / Math.max(1, cut);
        passages.push({ phrase: words.join(' '), count: all, share: all / n, rising: recent >= 3 && recentRate >= 2 * olderRate + 0.005 });
        if (passages.length >= top) break;
    }
    stockRes ??= STOCK.map(p => new RegExp(p, 'gi'));
    const stock = new Map();
    let words = 0;
    const shapes = { question: 0, speech: 0, shortRuns: 0, even: 0 };
    for (const it of items) {
        const prose = proseOf(it.text);
        words += wordsOf(prose).length;
        for (const re of stockRes) for (const m of prose.matchAll(re)) { const k = m[0].toLowerCase(); stock.set(k, (stock.get(k) || 0) + 1); }
        const a = analyze(it.text);
        if (a.ending === 'question') shapes.question++;
        if (a.ending === 'question' || a.ending === 'speech') shapes.speech++;
        if (a.maxRun >= 3) shapes.shortRuns++;
        if (a.cv !== null && a.cv < 0.4) shapes.even++;
    }
    return {
        replies: n,
        words,
        passages,
        stock: [...stock].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([phrase, count]) => ({ phrase, count, per1k: count / Math.max(1, words) * 1000 })),
        shapes: Object.fromEntries(Object.entries(shapes).map(([k, v]) => [k, v / n])),
    };
}

/**
 * What the recent replies have in common that the next one should avoid, as a short note for the prompt, or ''.
 * @param {string[]} replies  the model's recent replies, oldest first
 * @param {{exclude?: string}} extra  text whose phrases are fair to repeat (the card, your own messages)
 */
export function steeringNote(replies, extra = {}) {
    const recent = replies.slice(-4);
    if (!recent.length) return '';
    const A = recent.map(analyze);
    const lastA = A[A.length - 1];
    const notes = [];
    const rep = repeatedPhrases(recent, extra);
    if (rep.length) notes.push(`These phrases keep coming back in your replies: ${rep.map(p => `"${p}"`).join(', ')}. Find new words for what they say, or leave them out.`);
    const ends = A.slice(-3).map(a => a.ending);
    if (ends.length === 3 && ends.every(e => e === 'question')) notes.push('Your last three replies ended on a question. End this one on an action or a statement.');
    const stock = stockRepeats(replies.slice(-8));
    if (stock.length) notes.push(`You've written ${stock.map(([p, n]) => `"${p}" ${n} times`).join(', ')} in recent replies. Leave ${stock.length > 1 ? 'them' : 'it'} out of this one.`);
    if (lastA.maxRun >= 3) notes.push('Your last reply strung short sentences together. Join each short piece to the sentence it belongs to.');
    if (A.slice(-3).filter(a => a.cv !== null && a.cv < 0.4).length >= 2) notes.push('Your recent sentences all run about the same length. Mix in some long ones and some short ones.');
    if (lastA.nameRepeats.length) notes.push(`${lastA.nameRepeats[0]}'s name came up in most spoken lines. People use a name to get attention, greet or scold, and otherwise leave it out.`);
    const top = notes.slice(0, 3);
    return top.length ? `Notes on your recent replies, for this one:\n${top.map(n => `- ${n}`).join('\n')}` : '';
}

// ------------------------------------------------------------------ fixes that need no model

const SEX = /\b(?:cock|dick|pussy|cunt|clit|thrust\w*|fuck\w*|orgasm\w*|moan\w*|nipples?|tits|inside (?:me|her|him|you)|deeper|harder)\b/i;
const keepCase = (from, to) => (/^[A-Z]/.test(from) ? to[0].toUpperCase() + to.slice(1) : to);
const cumOf = w => ({ come: 'cum', comes: 'cums', coming: 'cumming' })[w.toLowerCase()];
const CUM_RULES = [
    [/\b((?:make|makes|made|making|let|lets|letting) (?:me|you|him|her|them|us) )(come)\b/gi, 2],
    [/\b((?:I'm|I am|you're|you are|she's|she is|he's|he is|they're|we're|I'll|you'll|she'll|he'll|gonna|going to|about to|want to|wanna|need to|have to|almost|nearly|close to) )(come|coming)\b(?! (?:over|back|home|with|to|along|around|down|up|out|here|there|by|in here|through))/gi, 2],
    [/\b(come|comes|coming)( (?:inside|all over|for (?:me|you|him|her|us|them)|on (?:my|your|her|his|their) (?:face|tits|chest|stomach|ass|tongue)))\b/gi, 1],
    [/\b((?:covered in|full of|dripping with|taste of|leaking) )(come)\b/gi, 2],
];

/**
 * Fixes that need no model. Returns { text, applied }.
 * - closingQuestion: a closing line of narration that asks the player what they do;
 * - emDash: em dashes after the first become commas (the preset rule: at most one a reply);
 * - cum: "come" for an orgasm, in a paragraph that is plainly sex, becomes "cum".
 */
// The closing sentence when it is narration asking the player what they do ("*What do you do?*"), dropped with its
// italics if it stood alone; a spoken question is left alone.
function dropClosingQuestion(text) {
    const trimmed = text.replace(/\s+$/, '');
    let end = trimmed.length;
    const closeStar = trimmed[end - 1] === '*' && trimmed[end - 2] !== '*';
    if (closeStar) end--;
    if (trimmed[end - 1] !== '?') return null;
    let s = end - 1;
    while (s > 0 && !/[.!?…"“”\n*]/.test(trimmed[s - 1])) s--;
    const sentence = trimmed.slice(s, end).trim();
    if (!/\byou\b/i.test(sentence) || sentence.split(/\s+/).length > 14) return null;
    const before = trimmed.slice(0, s);
    if ((before.match(/"/g) || []).length % 2 || (before.match(/“/g) || []).length > (before.match(/”/g) || []).length) return null;
    let head = before.replace(/[ \t]+$/, '');
    if (closeStar && head.endsWith('*') && !head.endsWith('**')) head = head.slice(0, -1);
    else if (closeStar) head += '*';
    head = head.replace(/\s+$/, '');
    return head ? { text: head, sentence } : null;
}

export function freeFixes(text, { closingQuestion = true, emDash = true, cum = true } = {}) {
    const applied = [];
    let out = String(text);
    if (closingQuestion) {
        const q = dropClosingQuestion(out);
        if (q) { out = q.text; applied.push({ action: 'FREE', from: q.sentence, reasons: ['asks the player what they do'] }); }
    }
    if (emDash) {
        // The first sentence with dashes keeps them (a pair stays a pair); in later ones, paired dashes become commas,
        // single-dash clauses become semicolons to prevent comma splices, and lone trailing-word dashes stay untouched.
        let kept = false;
        const clauseStart = /^(?:she|he|they|you|it|we|her|his|their|my|your|the|a|an|that|this|there|nobody|nothing|everyone)\b/i;
        out = outsideProtected(out, part => part.replace(/[^.!?…\n]*—[^.!?…\n]*[.!?…]*/g, sentence => {
            if (!kept) { kept = true; return sentence; }
            const dashCount = (sentence.match(/—/g) || []).length;
            if (dashCount >= 2) {
                return sentence.replace(/([A-Za-z0-9)’'])\s*—\s*(?=[a-z])/g, (all, c) => {
                    applied.push({ action: 'FREE', from: all.trim(), to: `${c},`, reasons: ['em dash'] });
                    return `${c}, `;
                });
            }
            return sentence.replace(/([A-Za-z0-9)’'])\s*—\s*([a-z][^.!?,;…]*)/g, (all, c, tail) => {
                const words = tail.trim().split(/\s+/).filter(Boolean);
                if (words.length <= 1) return all;
                if (clauseStart.test(tail.trim()) && words.length >= 3) {
                    applied.push({ action: 'FREE', from: all.trim(), to: `${c}; ${tail}`, reasons: ['em dash'] });
                    return `${c}; ${tail}`;
                }
                applied.push({ action: 'FREE', from: all.trim(), to: `${c}, ${tail}`, reasons: ['em dash'] });
                return `${c}, ${tail}`;
            });
        }));
    }
    if (cum) {
        out = outsideProtected(out, part => part.split('\n').map(para => {
            if (!SEX.test(para)) return para;
            for (const [re, slot] of CUM_RULES) {
                para = para.replace(re, (all, a, b) => {
                    const word = slot === 2 ? b : a;
                    const fixed = keepCase(word, cumOf(word));
                    applied.push({ action: 'FREE', from: all, reasons: ['cum, not come'] });
                    return slot === 2 ? a + fixed : fixed + b;
                });
            }
            return para;
        }).join('\n'));
    }
    return { text: out, applied };
}
