// DUI: the style sheet. Pure functions (no SillyTavern imports), shared by the extension and the Node tests.
// A copy editor keeps a style sheet for each book: the rules, the exceptions, the words to use and avoid. Here a rule is
// plain text that the reviewer reads, so anyone can change one or write a new one with no code. Shipped packs stay as they
// are in this file; everything you change lives on top of them in your settings, so an update never overwrites your edits.

const rule = (id, name, where, catches, never, extra = {}) => ({ id, name, where, catches, never, examples: [], phrases: [], ...extra });

export const PACKS = [
    {
        id: 'stock', name: 'Stock phrases', on: true,
        blurb: 'The set moves machine prose reaches for.',
        rules: [
            rule('stock-gestures', 'Stock gestures', 'both',
                'The body language machine prose reaches for: a breath hitching or catching, a breath someone didn\'t know they were holding, a shiver down a spine, a muscle ticking in a jaw, a pulse jumping in a throat, swallowing hard, whitening knuckles, a tilted head, a smile that doesn\'t reach the eyes, the ghost of a smile, something unreadable flickering in someone\'s eyes.',
                'A gesture that does real work here: a habit the card or earlier lines give this person, or a physical fact the action depends on.'),
            rule('stock-atmosphere', 'Atmosphere filler', 'narration',
                'Stock mood in place of anything specific: air thick with tension, silence stretching or settling, the world falling away, electricity in the air, the smell of ozone, dust motes, a dog barking somewhere, a distant siren.',
                'A real detail of this place that the scene uses: smoke someone is coughing on, the storm the story is about, a smell someone reacts to.'),
            rule('stock-words', 'Stock phrases', 'both',
                'Set phrases that mean little: for a long moment, a beat, somehow, the weight of it, the kind of thing that, there\'s something about, a mix of X and Y, a wave of relief, unhurried, testament to, tapestry of, barely above a whisper, said quietly, couldn\'t help but, despite herself, of its own accord, palpable.',
                'A phrase doing plain work where nothing better would say it (ordinary time words like "for a while" are fine), or spoken by someone who would really say it.'),
            rule('my-phrases', 'Your phrases', 'both',
                'Any phrase on the list below, which the player has marked as overused.',
                'A use where the phrase means something different from the overused one.'),
        ],
    },
    {
        id: 'constructions', name: 'Constructions', on: true,
        blurb: 'Sentence shapes that read as machine-made.',
        rules: [
            rule('not-x-but-y', 'Not X, but Y', 'both',
                'Defining something by knocking down a rival nobody raised: "It wasn\'t anger. It was grief." "Not a threat, but a promise." "Less a question than an accusation."',
                'A real correction or contrast the reader needs: an answer to what someone actually said, what truly happened against what was assumed, or plain negation ("He didn\'t answer.").'),
            rule('tidy-closer', 'Tidy closers', 'narration',
                'An aphorism or neat summing-up that ends a paragraph or a reply: "And somehow, that was enough." "Some things you can\'t take back." "Which was the whole point."',
                'A line of plain story, such as what happens next, or a character\'s own opinion said aloud.'),
            rule('rule-of-three', 'Threes and echoes', 'both',
                'A list of three built for rhythm rather than content ("soft, warm, and impossibly kind"), or a repeated opening for effect ("One sock is who I am now. One sock is my brand.").',
                'A list as long as the things in it: three real objects on a table, three things someone actually did.'),
            rule('vague-weight', 'Vague significance', 'narration',
                'Narration that announces importance instead of showing it: "something shifts," "something in her breaks," "everything is different now," "that lands."',
                'A line that goes on to say plainly what changed.'),
        ],
    },
    {
        id: 'rhythm', name: 'Rhythm', on: true,
        blurb: 'Prose chopped up for effect.',
        rules: [
            rule('staccato', 'Staccato narration', 'narration',
                'Narration broken into short fragments for effect ("She stops. Looks at the door. Waits. Nothing."), or a verbless fragment tacked on after a sentence ("No siren." "Not yet.").',
                'A complete short sentence stating a plain fact ("He left."). Fragments inside speech belong to Chopped dialogue.'),
            rule('chopped-dialogue', 'Chopped dialogue', 'dialogue',
                'Speech cut into fragments the way nobody talks, one clause per sentence for effect: "I\'ll keep score. From a chair. A far chair."',
                'Real speech: a short answer, two questions in a row, someone interrupted or trailing off, stammering, a list said out loud, or anyone the card or earlier lines show talking in a clipped way.'),
        ],
    },
    {
        id: 'dialogue', name: 'Dialogue', on: true,
        blurb: 'Habits that make everyone sound alike.',
        rules: [
            rule('echo', 'Echoing', 'dialogue',
                'A character saying the other person\'s words back instead of answering: "To judge the pie contest?" "Sit down? You want me to sit down?"',
                'A one- or two-word check that gets a real reply straight after ("Tuesday? No, I work Tuesdays.").'),
            rule('said-twice', 'Saying it twice', 'dialogue',
                'A line that restates itself for emphasis: "You came back. You actually came back." "Three days, Sam. Three whole days."',
                'Someone repeating because they weren\'t heard, or calling out in a real emergency.'),
            rule('quips', 'Quips', 'dialogue',
                'A wisecrack or sitcom one-liner the character was never given, in a voice that could be anyone\'s: "Well, that escalated quickly." "Cool. Totally normal Tuesday."',
                'A person the card or earlier lines show as a joker, or a joke that grows out of this person in this moment.'),
            rule('question-habit', 'Question after question', 'dialogue',
                'A reply that ends on a question when the previous replies did too, or a character who keeps asking instead of saying anything of their own.',
                'A question the scene really needs answered, when replies haven\'t been ending that way.'),
            rule('tag-inside', 'Tags inside a line', 'dialogue',
                'A speech tag splitting one short sentence in two: "I don\'t," she says, "think so."',
                'A tag between two full sentences, or a long line where the pause matters.'),
            rule('names-in-speech', 'Names in speech', 'dialogue',
                'Calling someone by name, or by full name, where a real person wouldn\'t bother.',
                'Using a name to get attention, greet, or scold.'),
            rule('self-narration', 'Narrating themselves', 'dialogue',
                'A character reporting their own state out loud like a readout: "Observation: my pulse just went up."',
                'Anyone the card makes talk that way, such as an android or a joking doctor.'),
            rule('sentence-finishing', 'Sentence finishing and mind-reading', 'both',
                'Characters finishing each other\'s sentences, speaking in eerie unison, or reacting to unspoken facts nobody told them.',
                'Shared catchphrases established on the card or ordinary conversational interruption.'),
        ],
    },
    {
        id: 'repetition', name: 'Repetition', on: true,
        blurb: 'Habits across replies.',
        rules: [
            rule('repeats', 'Repeats from earlier replies', 'both',
                'A distinctive phrase or sentence reused from the earlier replies out of habit.',
                'A catchphrase, a ritual, a named place or object, a callback on purpose, or the same action coming round again because the scene does.'),
        ],
    },
    {
        id: 'manners', name: 'Roleplay manners', on: true,
        blurb: 'Leaving the player\'s character to the player.',
        rules: [
            rule('acting-for-you', 'Acting for you', 'both',
                'Narration or speech that gives the player an action, words, a decision, a thought, or a feeling they didn\'t write: "You nod and take her hand."',
                'What the player\'s own last message says they do, even when the reply restates it; what happens to them; and what they plainly see, hear, or physically feel.'),
            rule('closing-question', 'Asking what you do', 'narration',
                'A closing line of narration asking the player what they do: "What do you do?" "Your move."',
                'A character asking something in speech.'),
            rule('manufactured-interruptions', 'Manufactured interruptions', 'narration',
                'Sudden texts, ringing phones, knocks, alarms, or stray arrivals injected just to break tension or force drama during an active moment.',
                'An arrival or message already set up by the scene or requested by the player.'),
        ],
    },
    {
        id: 'explicit', name: 'Explicit wording', on: false,
        blurb: 'For explicit scenes: plain words over coy ones.',
        rules: [
            rule('come-cum', 'Come for cum', 'both',
                '"Come" or "coming" used for an orgasm.',
                'The ordinary sense of the word.'),
            rule('euphemism', 'Coy euphemisms', 'both',
                'Coy words for bodies or sex where plain ones fit: her core, his length, her heat, her center, member, womanhood, ministrations.',
                'A character whose own way of talking is coy.'),
            rule('purple-erotica', 'Overwritten explicit prose', 'both',
                'Overblown romance metaphors ("molten stars shattering", "ocean of bliss", "electrical storm") drowning out physical action in sex scenes.',
                'A poetically spoken character talking in dialogue.'),
            rule('rushed-climax', 'Rushed climax', 'narration',
                'Skipping straight from first touch or undressing to orgasm in a couple of sentences with no buildup or rhythm.',
                'A fast encounter specifically asked for by the player or established on the card.'),
        ],
    },
];

export const MINE = { id: 'mine', name: 'Your rules', on: true, blurb: 'Rules you wrote.', rules: [] };
const WHERE = new Set(['narration', 'dialogue', 'both']);
const TEXT_FIELDS = ['name', 'where', 'catches', 'never'];
const hashText = s => { let h = 5381; for (const c of String(s)) h = ((h * 33) ^ c.codePointAt(0)) >>> 0; return h.toString(36); };
/** What a rule says, as one comparable value. An edit remembers this for the shipped rule it was made against. */
export const ruleHash = r => hashText(JSON.stringify([r.name, r.where, r.catches, r.never, r.examples || [], r.phrases || []]));

const str = (v, max) => String(v ?? '').replace(/\s+$/g, '').slice(0, max);
/** A rule from an editor or a shared file, cut down to known fields and sane sizes. The reviewer reads this text as rules. */
export function cleanRule(r = {}) {
    const list = (v, max, each) => (Array.isArray(v) ? v : []).slice(0, max).map(each).filter(Boolean);
    return {
        id: str(r.id, 60).replace(/[^\w-]/g, '-') || `rule-${hashText(`${r.name}${r.catches}`)}`,
        name: str(r.name, 60).trim() || 'Untitled rule',
        where: WHERE.has(r.where) ? r.where : 'both',
        catches: str(r.catches, 800).trim(),
        never: str(r.never, 500).trim(),
        examples: list(r.examples, 6, e => (e && String(e.bad || '').trim() ? { bad: str(e.bad, 300).trim(), better: str(e.better, 300).trim() } : null)),
        phrases: list(r.phrases, 200, p => str(p, 120).trim()),
    };
}

const sheetOf = user => ({ packs: {}, rules: {}, custom: [], imported: [], off: { chat: {}, character: {} }, stats: {}, ...user });

function shipped(packs = PACKS) {
    return packs.flatMap(p => p.rules.map(r => ({ ...r, pack: p.id, packName: p.name, source: 'shipped' })));
}

/**
 * Every rule with your changes on top, on or off: { id, name, where, catches, never, examples, phrases, pack, packName,
 * source, on, edited, updateAvailable }. `personal` is the slop list, which is what "Your phrases" looks for.
 */
export function allRules(user, { personal = [], packs = PACKS } = {}) {
    const u = sheetOf(user);
    const packOn = p => (u.packs[p.id] !== undefined ? !!u.packs[p.id] : p.on !== false);
    const out = [];
    for (const r of shipped(packs)) {
        const o = u.rules[r.id];
        const merged = { ...r, ...(o?.text || {}) };
        const pack = packs.find(p => p.id === r.pack);
        out.push({ ...merged, action: o?.action ?? r.action ?? 'mark', on: packOn(pack) && o?.on !== false, edited: !!o?.text, updateAvailable: !!o?.text && o.base !== ruleHash(r) });
    }
    for (const p of u.imported) {
        for (const r of p.rules || []) {
            const o = u.rules[r.id];
            out.push({ ...r, ...(o?.text || {}), action: o?.action ?? 'mark', pack: p.id, packName: p.name, source: 'imported', on: packOn(p) && o?.on !== false, edited: !!o?.text, updateAvailable: false });
        }
    }
    for (const r of u.custom) {
        out.push({ ...r, action: u.rules[r.id]?.action ?? 'mark', pack: MINE.id, packName: MINE.name, source: 'custom', on: r.on !== false, edited: false, updateAvailable: false });
    }
    return out.map(r => (r.id === 'my-phrases' ? { ...r, phrases: (Array.isArray(personal) ? personal : []).map(p => String(p).trim()).filter(p => p && !p.startsWith('#')) } : r));
}

/** The rules the reviewer reads for this chat: on, not switched off here, and with something to look for. */
export function activeRules(user, { chat = '', character = '', personal = [], packs = PACKS } = {}) {
    const u = sheetOf(user);
    const off = new Set([...(u.off.chat[chat] || []), ...(u.off.character[character] || [])]);
    return allRules(u, { personal, packs }).filter(r => r.on && !off.has(r.id) && (r.id !== 'my-phrases' || r.phrases.length));
}

/** Change a rule's text. A shipped rule keeps the hash of the version you edited, so a later update can ask before replacing it. */
export function editRule(user, id, patch, { packs = PACKS } = {}) {
    const u = sheetOf(user);
    const custom = u.custom.findIndex(r => r.id === id);
    if (custom >= 0) {
        u.custom = u.custom.map((r, i) => (i === custom ? { ...cleanRule({ ...r, ...patch, id }), on: r.on } : r));
        return u;
    }
    const base = shipped(packs).find(r => r.id === id) || u.imported.flatMap(p => p.rules || []).find(r => r.id === id);
    if (!base) return u;
    const next = cleanRule({ ...base, ...(u.rules[id]?.text || {}), ...patch, id });
    const text = Object.fromEntries([...TEXT_FIELDS, 'examples', 'phrases'].map(k => [k, next[k]]));
    const same = ruleHash(text) === ruleHash(base);
    u.rules = { ...u.rules, [id]: { ...u.rules[id], text: same ? undefined : text, base: same ? undefined : (u.rules[id]?.base ?? ruleHash(base)) } };
    return u;
}

/** What happens when a reply breaks this rule: `mark` shows it and changes nothing, `fix` tries to fix it right away. */
export function setRuleAction(user, id, action) {
    const u = sheetOf(user);
    u.rules = { ...u.rules, [id]: { ...u.rules[id], action: action === 'fix' ? 'fix' : 'mark' } };
    return u;
}

/** Back to the shipped wording. On or off stays as you set it. */
export function resetRule(user, id) {
    const u = sheetOf(user);
    if (!u.rules[id]) return u;
    const { text, base, ...rest } = u.rules[id];
    u.rules = { ...u.rules, [id]: rest };
    return u;
}

/** A shipped rule changed under your edit: keep yours (and stop asking until it changes again). */
export function keepMine(user, id, { packs = PACKS } = {}) {
    const u = sheetOf(user);
    const base = shipped(packs).find(r => r.id === id);
    if (base && u.rules[id]?.text) u.rules = { ...u.rules, [id]: { ...u.rules[id], base: ruleHash(base) } };
    return u;
}

export function setRuleOn(user, id, on) {
    const u = sheetOf(user);
    if (u.custom.some(r => r.id === id)) u.custom = u.custom.map(r => (r.id === id ? { ...r, on } : r));
    else u.rules = { ...u.rules, [id]: { ...u.rules[id], on } };
    return u;
}
export const setPackOn = (user, id, on) => { const u = sheetOf(user); u.packs = { ...u.packs, [id]: on }; return u; };

/** A new rule written in plain words. It works the moment it's saved, since the reviewer reads it as text. */
export function addRule(user, rule) {
    const u = sheetOf(user);
    const clean = cleanRule(rule);
    const taken = new Set(allRules(u).map(r => r.id));
    let id = clean.id, n = 2;
    while (taken.has(id)) id = `${clean.id}-${n++}`;
    u.custom = [...u.custom, { ...clean, id, on: true }];
    return u;
}
export const removeRule = (user, id) => { const u = sheetOf(user); u.custom = u.custom.filter(r => r.id !== id); return u; };

/** Switch a rule off for one chat or one character ("this character talks in fragments on purpose"), or back on. */
export function setOffHere(user, scope, key, id, off = true) {
    const u = sheetOf(user);
    const list = new Set(u.off[scope]?.[key] || []);
    if (off) list.add(id); else list.delete(id);
    u.off = { ...u.off, [scope]: { ...u.off[scope], [key]: [...list] } };
    return u;
}

/** A pack as a file to share. Your edits to its rules go along; the slop list stays home. */
export function exportPack(user, packId, { packs = PACKS } = {}) {
    const rules = allRules(user, { packs }).filter(r => r.pack === packId && r.id !== 'my-phrases');
    const pack = packs.find(p => p.id === packId) || sheetOf(user).imported.find(p => p.id === packId) || (packId === MINE.id ? MINE : null);
    return { dui_pack: 1, id: pack?.id || packId, name: pack?.name || packId, blurb: pack?.blurb || '', rules: rules.map(cleanRule) };
}

/** A shared pack read from a file, checked and tidied, or an error. Importing it again replaces the earlier copy. */
export function importPack(user, data, { packs = PACKS } = {}) {
    if (!data || data.dui_pack !== 1 || !Array.isArray(data.rules)) return { error: 'That isn\'t a DUI pack file.' };
    const rules = data.rules.slice(0, 100).map(cleanRule).filter(r => r.catches);
    if (!rules.length) return { error: 'That pack has no rules in it.' };
    const u = sheetOf(user);
    const shippedIds = new Set(packs.map(p => p.id));
    const baseId = str(data.id, 40).replace(/[^\w-]/g, '-') || 'pack';
    const id = shippedIds.has(baseId) || baseId === MINE.id ? `shared-${baseId}` : baseId;
    // A rule id can't collide with anything outside this pack, or it would overwrite that rule's text.
    const others = new Set(allRules({ ...u, imported: u.imported.filter(p => p.id !== id) }, { packs }).map(r => r.id));
    const pack = { id, name: str(data.name, 60).trim() || 'Shared pack', blurb: str(data.blurb, 200).trim(), rules: rules.map(r => ({ ...r, id: others.has(r.id) ? `${id}-${r.id}` : r.id })) };
    u.imported = [...u.imported.filter(p => p.id !== id), pack];
    return { sheet: u, pack };
}
export const removePack = (user, id) => { const u = sheetOf(user); u.imported = u.imported.filter(p => p.id !== id); return u; };
