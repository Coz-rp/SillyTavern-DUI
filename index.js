// DUI (Drafting Under the Influence): a SillyTavern extension that makes replies' prose better and cleans up slop.
//   Before a reply is written, it tells the model which style rules your recent replies keep breaking, from what the reviewer
//   found (steer-core.js), so the next reply avoids them at no extra cost. With the reviewer off, it reads your recent replies
//   for what they keep doing instead (voice-core.js steeringNote).
//   After a reply arrives, fixes that need no model come first (voice-core.js freeFixes), then a rule pass
//   (editor-core.js) flags suspect lines: stock phrases, "not X, but Y" framing, chopped dialogue, narration fragments,
//   narration that acts for you, speech that echoes your message or says itself twice. A model you pick rewrites only
//   those lines; nothing else changes. Phrases repeated from recent replies and phrases on your slop list are marked and
//   left as written: rewriting them only swapped in a synonym or another stock gesture.
//   Then the reviewer reads the whole reply against your style sheet and marks what breaks it (reviewer-core.js). A mark
//   changes nothing until you ask for a fix, or its rule is set to fix: a fixer works at the size the problem needs, and a
//   verifier reads the result blind and can refuse it (fixer-core.js).
// The original and each change are kept on the message (extra.dui), so any fix can be undone alone (changes-core.js,
// changes-ui.js), and the pen button in the message menu toggles back all at once. DUI keeps its own record and its own
// button, so it sits beside any preset or other extension without touching their work.
import { ConnectionManagerRequestService } from '../../shared.js';
import { getPresetManager } from '../../../preset-manager.js';
import { DEFAULTS, detect, buildEditorMessages, parseEditorResponse, looksLikeRoleplay, editStep, prepare, fixChecks } from './editor-core.js';
import { steeringNote } from './voice-core.js';
import { recordFixes, recordRun, recordRevert, modelOf, openReport } from './report.js';
import { activeRules, allRules, setOffHere } from './style-sheet.js';
import { locateQuote, reviewStep } from './reviewer-core.js';
import { cutPoint, fixStep } from './fixer-core.js';
import { evidenceNote } from './steer-core.js';
import { fixIdsOf, recordPass, settingsHere, visibleOps, fixNameOf } from './changes-core.js';
import { initSheetUi, openSheet } from './sheet-ui.js';
import { bindReplyUi, closeReplies, initChangesUi, noteLanded, openLog, putBack, renderAll, renderMessage, textSeen } from './changes-ui.js';
import { dismissSuggestion, editSuggestions, isExcepted, learnFromEdit, learningOf, removeException, withLearning } from './learn-core.js';

const MODULE = 'dui';
const LOG = '[DUI]';
// The note goes in as a system message at depth 1, just before your last message.
const STEER_KEY = 'dui_steer';
const IN_CHAT = 1, SYSTEM = 0, STEER_DEPTH = 1;
const SKIP = ['quiet', 'impersonate', 'first_message', 'command'];

const ctx = () => SillyTavern.getContext();

function settings() {
    const all = ctx().extensionSettings;
    if (!all[MODULE]) {
        // DUI used to be called WH Editor: carry its settings, stats and last scan over, once.
        const old = all.wh_editor || {};
        all[MODULE] = Object.fromEntries([...Object.keys(DEFAULTS), 'stats', 'report'].filter(k => old[k] !== undefined).map(k => [k, structuredClone(old[k])]));
        save();
    }
    const s = all[MODULE];
    for (const [k, v] of Object.entries(DEFAULTS)) if (s[k] === undefined) s[k] = structuredClone(v);
    s.checks = { ...DEFAULTS.checks, ...s.checks };
    for (const k of Object.keys(s.checks)) if (!(k in DEFAULTS.checks)) delete s.checks[k];   // retired checks
    s.free = { ...DEFAULTS.free, ...s.free };
    s.review = { ...DEFAULTS.review, ...s.review };
    // Models that think by default (Haiku 5.5 on OpenRouter) spent all of the old 600 on thinking and returned nothing.
    if (s.maxTokens === 600) s.maxTokens = DEFAULTS.maxTokens;
    return s;
}
const save = () => ctx().saveSettingsDebounced();

// One queue, so two replies' fixes never overlap.
let queue = Promise.resolve();
const enqueue = fn => (queue = queue.then(fn).catch(err => console.warn(LOG, err)));

// ------------------------------------------------------------------ model

function profileByName(name) {
    return ctx().extensionSettings.connectionManager?.profiles?.find(p => p.name === name);
}

/** Send messages through a connection profile (Text or Chat Completion). Returns the text, or throws. */
async function askProfile(name, messages, maxTokens, temperature) {
    if (!name) throw new Error('no model picked');
    const profile = profileByName(name);
    if (!profile) throw new Error(`connection profile “${name}” not found`);
    if (profile.mode === 'cc') {
        const custom = { stream: false, extractData: true, includePreset: true, includeInstruct: false };
        const send = overrides => ConnectionManagerRequestService.sendRequest(profile.id, messages, maxTokens, custom, overrides);
        let res;
        try {
            res = await send({ temperature });
        } catch (err) {
            // Some models take no sampler but their default (Claude Opus 5.5 refuses any other temperature); ask again
            // with the profile's own settings.
            if (!/temperature|top_p|sampl/i.test(String(err?.message || err))) throw err;
            res = await send({});
        }
        return typeof res === 'string' ? res : String(res?.content ?? '');
    }
    // A background request ends on the instruct's quiet sequence, which skips the reply-turn prefill some templates
    // need (Gemma's empty thought channel), and the model then returns nothing. End on the normal reply opening.
    const custom = { stream: false, extractData: true, includePreset: true, includeInstruct: true };
    const inst = profile.instruct ? getPresetManager('instruct')?.getCompletionPresetByName(profile.instruct) : null;
    if (inst?.last_output_sequence) custom.instructSettings = { last_system_sequence: inst.last_output_sequence };
    // DRY off: it penalises copying a sentence verbatim, which is exactly what a line fix needs.
    const res = await ConnectionManagerRequestService.sendRequest(profile.id, messages, maxTokens, custom, { temperature, dry_multiplier: 0 });
    return typeof res === 'string' ? res : String(res?.content ?? '');
}

// ------------------------------------------------------------------ editing

function status(text) {
    $('#dui_status').text(text);
    console.log(LOG, text);
}

function lastReplyIndex() {
    const chat = ctx().chat || [];
    for (let i = chat.length - 1; i >= 0; i--) if (!chat[i].is_user && !chat[i].is_system) return i;
    return -1;
}

/** Your last message (for echoes) and the replies before this one (for repeats). */
function editorContext(mesId) {
    const chat = ctx().chat || [];
    let userText = '';
    const previous = [];
    for (let i = mesId - 1; i >= 0 && (previous.length < 3 || !userText); i--) {
        const m = chat[i];
        if (!m || m.is_system) continue;
        if (m.is_user) { if (!userText) userText = m.mes || ''; }
        else if (previous.length < 3) previous.push(m.mes || '');
    }
    return { userText, previous };
}

function writeMessage(msg, text) {
    msg.mes = text;
    if (Array.isArray(msg.swipes) && typeof msg.swipe_id === 'number') msg.swipes[msg.swipe_id] = text;
}

// One record per reply, and a copy on its swipe, so it survives swiping away and back.
function putRecord(msg, rec) {
    msg.extra ??= {};
    msg.extra.dui = rec;
    const info = msg.swipe_info?.[msg.swipe_id];
    if (info) { info.extra ??= {}; info.extra.dui = rec; }
}

const here = () => ({ chat: chatKey(), character: characterKey() });

async function runEditor(mesId, tries = 0) {
    const all = settings();
    const s = settingsHere(all, here());
    const msg = ctx().chat?.[mesId];
    if (!msg || msg.is_user || msg.is_system || !msg.mes) return;
    const original = msg.mes;
    if (!looksLikeRoleplay(original)) { status('Last reply looks like notes or out-of-story work; left alone.'); return; }

    const t0 = performance.now();
    const { context, info } = editorInputs(mesId);
    // Passages already decided (while the reply streamed, or on an earlier pass at this reply) don't go to the model
    // again. An early pass still out gets a few seconds to come back first.
    const key = streamKey(mesId);
    for (let t = 0; early.busy && early.key === key && t < 50; t++) await sleep(100);
    if (early.key !== key) early = { key, decisions: new Map(), busy: false, last: 0 };
    const learn = learningOf(all);
    const leave = c => isExcepted(learn, chatKey(), fixIdsOf({ reasons: c.reasons }), c.text);
    const step = await editStep(original, s, { context, info, decided: early.decisions, leave, ask: messages => askProfile(s.profile, messages, s.maxTokens, s.temperature) });
    const { applied, refused, candidates, marked, called, ops } = step;
    if (refused.length) console.debug(LOG, 'rejected rewrites', refused);
    const failed = !step.error ? '' : s.profile ? `Couldn't reach “${s.profile}”: ${step.error.message}` : 'No model picked (DUI → Model).';

    const now = ctx().chat?.[mesId];
    if (!now) return;
    if (now.mes !== original) {
        // Something changed the reply while it was being checked (you, or another extension). Check the new text instead
        // of overwriting that change; passages already decided aren't asked about again.
        if (tries < 2) return runEditor(mesId, tries + 1);
        status('The reply kept changing while it was being checked, so nothing was applied.');
        return;
    }
    recordRun(all, modelOf(msg), { candidates, applied, refused, called, marked });
    save();

    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    if (marked.length) console.debug(LOG, 'marked, left as written', marked.map(m => ({ text: m.text, reasons: m.reasons })));
    const markNote = marked.length ? ` ${marked.length} marked and left as written (${[...new Set(marked.flatMap(m => m.reasons))].join(', ')}).` : '';
    if (!ops.length) {
        status(failed || (candidates.length ? `Last reply: ${candidates.length} flagged, all kept (${secs}s).${markNote}` : `Last reply: nothing to fix.${markNote}`));
        return;
    }
    const before = new Set((now.extra?.dui?.ops || []).map(o => o.id));
    const rec = recordPass(now.extra?.dui, original, ops, { suggest: s.suggest });
    if (rec.edited !== original) writeMessage(now, rec.edited);
    putRecord(now, rec);
    noteLanded(mesId, rec.ops.filter(o => o.on && !before.has(o.id)));
    if (rec.edited !== original) ctx().updateMessageBlock(mesId, now);
    renderMessage(mesId);
    await ctx().saveChat();
    const n = visibleOps({ ops }).length;
    status(`${failed ? failed + ' ' : ''}Last reply: ${s.suggest ? `${n} suggested` : `${n} fix${n > 1 ? 'es' : ''}`} (${secs}s).${markNote} Tap the pen beside its name to ${s.suggest ? 'apply them' : 'see what changed, or undo it'}.`);
    console.debug(LOG, 'applied', applied);
}

function editorInputs(mesId) {
    const c = ctx();
    const context = { ...editorContext(mesId), userName: c.name1 };
    const info = { charName: c.groupId ? '' : c.name2, userName: c.name1, userText: context.userText };
    return { context, info };
}

// ------------------------------------------------------------------ while a reply streams (with "Show replies once fixed")

// Passages flagged in the finished paragraphs of a reply still streaming go to the model early, so the final pass has
// little left to ask. Decisions are kept by passage text, for this reply and swipe only.
let early = { key: '', decisions: new Map(), busy: false, last: 0 };
const streamKey = mesId => { const c = ctx(); return `${c.getCurrentChatId?.() || ''}:${mesId}:${c.chat?.[mesId]?.swipe_id ?? 0}`; };

function onStreamToken(text) {
    const s = settingsHere(settings(), here());
    if (!s.enabled || !s.hold || s.suggest || !s.profile || early.busy || Date.now() - early.last < 1500) return;
    const c = ctx();
    const mesId = (c.chat?.length || 0) - 1;
    const key = streamKey(mesId);
    if (early.key !== key) early = { key, decisions: new Map(), busy: false, last: 0 };
    const cut = String(text || '').lastIndexOf('\n\n');
    if (cut < 200) return;
    early.last = Date.now();
    const done = prepare(String(text).slice(0, cut), s);
    if (!looksLikeRoleplay(done)) return;
    const { context, info } = editorInputs(mesId);
    const fresh = detect(done, fixChecks(s), context).filter(cd => !early.decisions.has(cd.text));
    if (!fresh.length) return;
    early.busy = true;
    askProfile(s.profile, buildEditorMessages(done, fresh, info), s.maxTokens, s.temperature)
        .then(res => { if (early.key !== key) return; for (const d of parseEditorResponse(res)) if (fresh[d.index]) early.decisions.set(fresh[d.index].text, d); })
        .catch(err => console.debug(LOG, 'early pass failed', err))
        .finally(() => { early.busy = false; });
}

// The reply stays blurred under "Polishing…" from the moment it starts until DUI is done with it, so you read only the
// fixed version. Never longer than 45 seconds.
let holdTimer = null;
function hold(on) {
    $('#chat').toggleClass('dui-holding', !!on);
    clearTimeout(holdTimer);
    if (on) holdTimer = setTimeout(() => hold(false), 45000);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

const editLater = mesId => enqueue(() => runEditor(mesId));

// ------------------------------------------------------------------ the reviewer

const chatKey = () => String(ctx().getCurrentChatId?.() || '');
const characterKey = () => { const c = ctx(); return c.groupId ? '' : String(c.characters?.[c.characterId]?.avatar || ''); };
const reviewProfile = s => s.review.profile || s.profile;

/** What the reviewer reads around a reply: the card, the player's last message, and the two replies before it, oldest first. */
function reviewInfo(mesId) {
    const c = ctx();
    const { userText, previous } = editorContext(mesId);
    return { charName: c.groupId ? '' : c.name2, userName: c.name1, card: cardText(), userText, previous: previous.slice(0, 2).reverse() };
}

/** One review of a message's text with these rules. A model that returns something unreadable (often out of room after thinking) gets one more try. */
async function reviewText(mesId, text, rules, s) {
    const name = reviewProfile(s);
    const once = maxTokens => reviewStep(text, rules, { info: reviewInfo(mesId), personal: s.personal, ask: messages => askProfile(name, messages, maxTokens, s.temperature) });
    const first = await once(s.maxTokens);
    return first.unreadable ? once(s.maxTokens * 4) : first;
}

// Reads the reply and marks what breaks the style sheet. It runs after the fixes and holds nothing up, and it never changes
// the reply: a mark is stored beside the text.
async function runReview(mesId) {
    const s = settings();
    const msg = ctx().chat?.[mesId];
    if (!s.review.on || !msg || msg.is_user || msg.is_system || !msg.mes || !looksLikeRoleplay(msg.mes)) return;
    if (!reviewProfile(s)) { status('No model picked for the reviewer (DUI → Model).'); return; }
    const text = msg.mes;
    const t0 = performance.now();
    const rules = withLearning(activeRules(s.sheet, { chat: chatKey(), character: characterKey(), personal: s.personal }), learningOf(s), { chat: chatKey() });
    const out = await reviewText(mesId, text, rules, s);
    if (out.error) { status(`The reviewer couldn't reach “${reviewProfile(s)}”: ${out.error.message}`); return; }
    if (out.unreadable) { status('The reviewer\'s answer couldn\'t be read, so nothing was marked. A model that can return JSON works best here.'); return; }
    if (out.dropped?.length) console.debug(LOG, 'review findings thrown out', out.dropped);
    const now = ctx().chat?.[mesId];
    if (!now || now.mes !== text) return;   // it changed while being read, so these marks would be about old text
    const rec = { findings: out.findings, at: Date.now(), ms: Math.round(performance.now() - t0), model: reviewProfile(s) };
    now.extra ??= {};
    now.extra.dui_review = rec;
    const info = now.swipe_info?.[now.swipe_id];
    if (info) { info.extra ??= {}; info.extra.dui_review = rec; }
    renderMessage(mesId);
    await ctx().saveChat();
    status(`Reviewed in ${(rec.ms / 1000).toFixed(1)}s: ${rec.findings.length ? `${rec.findings.length} marked` : 'nothing marked'}.`);
    // Rules you've set to fix go straight on to the fixer. Suggest only means nothing changes by itself.
    if (s.suggest) return;
    const toFix = new Set(rules.filter(r => r.action === 'fix').map(r => r.id));
    const auto = rec.findings.map((f, i) => (toFix.has(f.rule) ? i : -1)).filter(i => i >= 0);
    if (auto.length) await runFixes(mesId, auto);
}

// The fixer and the verifier on some of a reply's marks. What lands becomes ordinary changes, which you can undo one at a time.
async function runFixes(mesId, indexes) {
    const s = settings();
    const msg = ctx().chat?.[mesId];
    const all = msg?.extra?.dui_review?.findings;
    if (!all) return { error: 'nothing to fix' };
    if (!s.profile) { status('No model picked for the fixes (DUI → Model).'); return { error: 'no model' }; }
    const text = msg.mes;
    const marks = indexes.map(i => ({ ...all[i], i, at: locateQuote(text, all[i]?.quote) })).filter(f => f.at).map(({ at, ...f }) => ({ ...f, start: at[0], end: at[1] }));
    if (!marks.length) return { fixed: 0 };
    const t0 = performance.now();
    const verifier = s.review.verifier || reviewProfile(s);
    const step = await fixStep(text, marks, {
        info: reviewInfo(mesId),
        rules: withLearning(allRules(s.sheet, { personal: s.personal }), learningOf(s), { chat: chatKey() }),
        personal: s.personal,
        askFix: messages => askProfile(s.profile, messages, s.maxTokens, s.temperature),
        askVerify: messages => askProfile(verifier, messages, s.maxTokens, s.temperature),
    });
    const now = ctx().chat?.[mesId];
    if (!now || now.mes !== text) return { fixed: 0 };   // it changed while the fix was out, so the fix is about old text
    if (step.error) { status(`Couldn't finish the fix: ${step.error.message}`); toastr.warning('DUI couldn\'t reach a model for that fix. The reply is unchanged.'); return { error: step.error }; }
    recordFixes(s, modelOf(now), step);
    const landed = new Set(step.accepted.flatMap(p => p.marks.map(m => m.i)));
    const refused = new Set([...step.rejected, ...step.refused].flatMap(p => (p.marks || []).map(m => m.i)));
    const left = new Set(step.left.map(m => m.i));
    for (const m of marks) {
        if (landed.has(m.i)) continue;
        all[m.i].tried = left.has(m.i) ? 'left' : refused.has(m.i) ? 'refused' : 'failed';
    }
    if (step.ops.length) {
        const before = new Set((now.extra?.dui?.ops || []).map(o => o.id));
        const rec = recordPass(now.extra?.dui, text, step.ops);
        writeMessage(now, rec.edited);
        putRecord(now, rec);
        noteLanded(mesId, rec.ops.filter(o => o.on && !before.has(o.id)));
        ctx().updateMessageBlock(mesId, now);
    }
    renderMessage(mesId);
    save();
    await ctx().saveChat();
    status(`Fixed ${landed.size} of ${marks.length} marked (${((performance.now() - t0) / 1000).toFixed(1)}s).`);
    return { fixed: landed.size };
}
const fixMarks = (mesId, indexes) => enqueue(() => runFixes(mesId, indexes));

// A one-line note to your writer for the next generation only. The steering note goes out with it.
let pendingSteer = '';

/** Keep the reply up to the last good sentence before a mark, and have your writer carry on from there, on a new swipe. */
async function rewriteFromHere(mesId, index) {
    const c = ctx();
    const msg = c.chat?.[mesId];
    const f = msg?.extra?.dui_review?.findings?.[index];
    if (!f || mesId !== c.chat.length - 1) return;
    const at = locateQuote(msg.mes, f.quote);
    const keep = at ? cutPoint(msg.mes, at[0]) : 0;
    if (!keep) { secondTake(mesId, `${f.ruleName}: ${f.why}`); return; }
    const prefix = msg.mes.slice(0, keep);
    msg.swipes ??= [msg.mes];
    msg.swipe_info ??= msg.swipes.map(() => ({ send_date: msg.send_date, extra: { ...msg.extra } }));
    msg.swipes.push(prefix);
    msg.swipe_info.push({ send_date: msg.send_date, gen_started: null, gen_finished: null, extra: {} });
    await c.swipe.to(null, 'right', { forceMesId: mesId, forceSwipeId: msg.swipes.length - 1, source: 'slash_command' });
    pendingSteer = `The reply was cut here because it went wrong after this point (${f.ruleName}: ${f.why}). Carry on from exactly where it stops, in the same voice, and don't do that again.`;
    await c.generate('continue');
}

/** Have your writer try the reply again on a new swipe. The one you have stays one swipe back. */
async function secondTake(mesId, reason = '') {
    const c = ctx();
    const msg = c.chat?.[mesId];
    if (!msg || mesId !== c.chat.length - 1) return;
    const faults = (msg.extra?.dui_review?.findings || []).map(f => `${f.ruleName}: ${f.why}`);
    const list = reason ? [reason] : [...new Set(faults)].slice(0, 5);
    pendingSteer = list.length ? `A reply here was just thrown out for these faults. Write a new one without them. ${list.join(' ')}` : '';
    await c.swipe.to(null, 'right', { forceMesId: mesId, forceSwipeId: (msg.swipes?.length || 1) });
}

/** Try a rule from the editor on the last reply. Nothing is stored. */
async function tryRule(rule) {
    const s = settings();
    const mesId = lastReplyIndex();
    const msg = ctx().chat?.[mesId];
    if (!msg?.mes) return { error: 'There\'s no reply in this chat to try it on.' };
    if (!reviewProfile(s)) return { error: 'Pick a model first (DUI → Model).' };
    const out = await reviewText(mesId, msg.mes, [rule], s);
    if (out.error) return { error: `Couldn't reach “${reviewProfile(s)}”: ${out.error.message}` };
    if (out.unreadable) return { error: 'The model\'s answer couldn\'t be read.' };
    return { findings: out.findings };
}

const reviewLater = mesId => enqueue(() => runReview(mesId));

// A reply you stopped mid-stream is unfinished: fixing it would polish half a sentence. SillyTavern fires
// GENERATION_STOPPED before it delivers the partial reply.
let stopped = false;

// ------------------------------------------------------------------ steering (manifest: generate_interceptor)

/** The card's own text, whose phrases are fair to repeat (a catchphrase, a name for a place). */
function cardText() {
    const c = ctx();
    const ch = c.groupId ? null : c.characters?.[c.characterId];
    const d = ch?.data || ch || {};
    return [d.description, d.personality, d.scenario, d.first_mes].filter(Boolean).join('\n');
}

function putSteer(note) {
    ctx().setExtensionPrompt(STEER_KEY, note, IN_CHAT, STEER_DEPTH, false, SYSTEM);
    $('#dui_steer_note').text(note ? `Right now: ${note}` : 'Right now: no note.');
}

// With the reviewer on, the note comes only from what it found in this chat: a rule that broke in two of the last four reviewed
// replies. In the Gym that cut marks per reply without raising others, where the older note from sentence shapes didn't, and it
// fired half as often. Without a reviewer there's no evidence to go on, so the older note is what's left.
function steerNoteFor(s, msgs, replies, exclude) {
    if (!s.review.on || !reviewProfile(s)) return steeringNote(replies, { exclude });
    const reviews = msgs.filter(m => !m.is_user).slice(-4).map(m => m.extra?.dui_review?.findings).filter(Boolean);
    return evidenceNote(reviews, activeRules(s.sheet, { ...here(), personal: s.personal }));
}

// SillyTavern calls this with the messages that will go into the prompt (a swiped reply is already out of them),
// just before it builds the prompt.
globalThis.duiSteer = async (chat, _contextSize, _abort, type) => {
    const s = settings();
    const quiet = type === 'quiet' || type === 'impersonate';
    const once = quiet ? '' : pendingSteer;
    if (!quiet) pendingSteer = '';
    if (!s.enabled || !s.steer || quiet) { ctx().setExtensionPrompt(STEER_KEY, once, IN_CHAT, STEER_DEPTH, false, SYSTEM); return; }
    const msgs = (chat || []).filter(m => m && !m.is_system && m.mes);
    const recent = msgs.filter(m => !m.is_user).slice(-8).map(m => m.mes);
    // Story replies only. A chat whose replies are notes, card specs or lists (a card-building tool, say) gets no note.
    const replies = recent.filter(looksLikeRoleplay);
    if (!recent.length || !looksLikeRoleplay(recent[recent.length - 1]) || replies.length * 2 < recent.length) { putSteer(once); return; }
    const yours = msgs.filter(m => m.is_user).slice(-4).map(m => m.mes).join('\n');
    putSteer([once, steerNoteFor(s, msgs, replies, `${cardText()}\n${yours}`)].filter(Boolean).join('\n'));
};

function onMessageReceived(mesId, type) {
    const s = settings();
    if (!s.enabled || SKIP.includes(type)) { hold(false); return; }
    if (stopped) { hold(false); status('Last reply was stopped before it finished; left alone.'); return; }
    // A rule set to fix can still change the reply after the review, so holding it waits for that too.
    const fixesAfterReview = s.review.on && !s.suggest && activeRules(s.sheet, { ...here(), personal: s.personal }).some(r => r.action === 'fix');
    editLater(Number(mesId)).then(() => { if (!fixesAfterReview) hold(false); });
    reviewLater(Number(mesId)).then(() => { if (fixesAfterReview) hold(false); });
}

// ------------------------------------------------------------------ the toggle back to the original

async function toggleEdit(mesId, { quiet = false } = {}) {
    const msg = ctx().chat?.[mesId];
    const rec = msg?.extra?.dui;
    if (!rec) { toastr.info('DUI made no changes to this message.'); return; }
    if (rec.edited === rec.original) { toastr.info('None of DUI\'s changes are in this reply right now.'); return; }
    let target;
    if (msg.mes === rec.edited) target = rec.original;
    else if (msg.mes === rec.original) target = rec.edited;
    else { toastr.warning('This message was changed after DUI fixed it, so it can’t be toggled.'); return; }
    // Going back to the original says the fixes in it were false alarms; the report counts them per rule.
    const inForce = (rec.ops ? visibleOps(rec).filter(o => o.on) : rec.applied) || [];
    recordRevert(settings(), modelOf(msg), inForce, target === rec.original ? 1 : -1);
    save();
    writeMessage(msg, target);
    ctx().updateMessageBlock(mesId, msg);
    renderMessage(mesId);
    await ctx().saveChat();
    if (!quiet) toastr.success(target === rec.original ? 'Original reply restored.' : 'Fixes re-applied.');
}

function markEdited(mesId) {
    const msg = ctx().chat?.[mesId];
    $(`#chat .mes[mesid="${mesId}"]`).toggleClass('dui-edited', !!msg?.extra?.dui);
}

function addMessageButton() {
    if (!$('#message_template .dui-undo').length) {
        $('#message_template .mes_buttons .extraMesButtons').prepend('<div title="DUI: show the original / the fixed reply" class="mes_button dui-undo fa-solid fa-pen-nib"></div>');
    }
    $(document).on('click', '.dui-undo', function () { toggleEdit(Number($(this).closest('.mes').attr('mesid'))); });
}

// ------------------------------------------------------------------ settings panel

function renderModelSelect() {
    const s = settings();
    const profiles = ctx().extensionSettings.connectionManager?.profiles || [];
    const fill = (id, blank, value) => {
        const sel = $(id).empty();
        sel.append($('<option></option>').val('').text(blank));
        for (const p of profiles) sel.append($('<option></option>').val(p.name).text(p.name));
        if (value && !profiles.some(p => p.name === value)) sel.append($('<option></option>').val(value).text(`${value} (missing)`));
        sel.val(value || '');
    };
    fill('#dui_profile', '— pick a profile —', s.profile);
    fill('#dui_review_profile', 'Same as the fixes', s.review.profile);
    fill('#dui_verifier_profile', 'Same as the reviewer', s.review.verifier);
    $('#dui_no_profiles').toggle(!profiles.length);
}

function renderPanel() {
    const s = settings();
    $('#dui_enabled').prop('checked', s.enabled);
    $('#dui_personal').val((s.personal || []).join('\n'));
    for (const k of Object.keys(DEFAULTS.checks)) $(`#dui_chk_${k}`).prop('checked', s.checks[k]);
    for (const k of Object.keys(DEFAULTS.free)) $(`#dui_free_${k}`).prop('checked', s.free[k]);
    $('#dui_steer').prop('checked', s.steer);
    $('#dui_hold').prop('checked', s.hold);
    $('#dui_review_on').prop('checked', s.review.on);
    $('#dui_underline').prop('checked', s.alwaysUnderline);
    $('#dui_suggest').prop('checked', s.suggest);
    $('#dui_sheet_count').text(`${activeRules(s.sheet, { chat: chatKey(), character: characterKey(), personal: s.personal }).length} rules on`);
    renderOffHere();
    renderModelSelect();
}

/** The fixes you've switched off for this chat or character, each with a way to bring it back. */
function renderOffHere() {
    const s = settings();
    const { chat, character } = here();
    const list = [...(s.sheet?.off?.chat?.[chat] || []).map(id => ({ id, scope: 'chat', label: 'this chat' })), ...(character ? (s.sheet?.off?.character?.[character] || []).map(id => ({ id, scope: 'character', label: 'this character' })) : [])].filter(x => x.id.startsWith('fix:'));
    const box = $('#dui_off_here').empty();
    const learn = learningOf(s);
    const nameOf = id => fixNameOf(id) || allRules(s.sheet, { personal: s.personal }).find(r => r.id === id)?.name || id;
    const chip = (title, text, attrs) => $(`<span class="dui-here-chip" role="button" tabindex="0" title="${title}"></span>`).attr(attrs).text(`${text} `).append('<i class="fa-solid fa-xmark"></i>');
    const down = Object.entries(learn.down);
    const left = Object.entries(learn.exceptions[chat] || {}).flatMap(([id, phrases]) => phrases.map(p => ({ id, p })));
    box.toggle(!!(list.length || down.length || left.length));
    if (list.length) { box.append('<b>Off here:</b> '); for (const x of list) box.append(chip('Turn it back on', `${fixNameOf(x.id)} (${x.label})`, { 'data-id': x.id, 'data-scope': x.scope }), ' '); }
    if (down.length) { box.append('<div><b>Only marking, because you kept undoing them:</b></div>'); for (const [id, how] of down) box.append(chip('Fix these again', `${nameOf(id)} (${how.undone} of ${how.of} undone)`, { 'data-down': id }), ' '); }
    if (left.length) { box.append('<div><b>Left alone in this chat:</b></div>'); for (const x of left) box.append(chip('Stop leaving this alone', `"${x.p.slice(0, 40)}" (${nameOf(x.id)})`, { 'data-left': x.id, 'data-phrase': x.p }), ' '); }
    renderSuggestions();
}

/** Phrases you keep cutting by hand, offered for your slop list. Nothing is added without your yes. */
function renderSuggestions() {
    const s = settings();
    const box = $('#dui_suggestions').empty();
    const list = editSuggestions(learningOf(s), s.personal);
    box.toggle(!!list.length);
    for (const { phrase, count } of list) {
        const row = $('<div class="dui-suggestion"></div>').text(`You've cut "${phrase}" ${count} times. Add it to your slop list?`);
        row.append(' ', $('<span class="menu_button dui-suggest-add" role="button" tabindex="0">Add it</span>').attr('data-phrase', phrase), ' ', $('<span class="menu_button dui-suggest-no" role="button" tabindex="0">No</span>').attr('data-phrase', phrase));
        box.append(row);
    }
}

// A hand edit, compared with the reply as it stood. SillyTavern fires this before it redraws the message.
function onMessageEdited(id) {
    const mesId = Number(id), c = ctx(), msg = c.chat?.[mesId], before = textSeen(mesId);
    if (!msg || msg.is_user || msg.is_system || before === undefined) return;
    const s = settings();
    s.learn = learnFromEdit(learningOf(s), before, msg.mes, { names: [c.name1, c.name2, msg.name] });
    save();
    renderSuggestions();
}

async function addSettingsPanel() {
    const html = await (await fetch(new URL('./settings.html', import.meta.url))).text();
    $('#extensions_settings2').append(html);
    const root = $('.dui-settings');
    const bind = (id, set) => $(id).on('change', function () { set(this.checked); save(); });
    // The heading's switch: a click on it mustn't also open or close the drawer it sits in.
    root.find('.dui-power').on('click', e => e.stopPropagation());
    bind('#dui_enabled', v => { settings().enabled = v; if (!v) ctx().setExtensionPrompt(STEER_KEY, '', IN_CHAT, STEER_DEPTH, false, SYSTEM); renderPanel(); });
    for (const k of Object.keys(DEFAULTS.checks)) bind(`#dui_chk_${k}`, v => { settings().checks[k] = v; });
    for (const k of Object.keys(DEFAULTS.free)) bind(`#dui_free_${k}`, v => { settings().free[k] = v; });
    bind('#dui_hold', v => { settings().hold = v; if (!v) hold(false); });
    bind('#dui_steer', v => { settings().steer = v; if (!v) ctx().setExtensionPrompt(STEER_KEY, '', IN_CHAT, STEER_DEPTH, false, SYSTEM); });
    bind('#dui_review_on', v => { settings().review.on = v; });
    bind('#dui_underline', v => { settings().alwaysUnderline = v; renderAll(); });
    bind('#dui_suggest', v => { settings().suggest = v; if (v) hold(false); });
    $('#dui_profile').on('change', function () { settings().profile = String($(this).val() || ''); save(); });
    $('#dui_review_profile').on('change', function () { settings().review.profile = String($(this).val() || ''); save(); });
    $('#dui_verifier_profile').on('change', function () { settings().review.verifier = String($(this).val() || ''); save(); });
    $('#dui_personal').on('change', function () { settings().personal = String($(this).val() || '').split('\n').map(x => x.trim()).filter(Boolean); save(); renderPanel(); });
    $('#dui_run').on('click', () => { const i = lastReplyIndex(); if (i >= 0) { editLater(i); reviewLater(i); } });
    $('#dui_sheet').on('click', () => openSheet());
    bindReplyUi();
    $('#dui_log').on('click', () => openLog());
    $('#dui_off_here').on('click keydown', '.dui-here-chip', function (e) {
        if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        const s = settings(), el = $(this);
        if (el.attr('data-down')) { putBack(el.attr('data-down')); return; }
        if (el.attr('data-left')) s.learn = removeException(learningOf(s), chatKey(), el.attr('data-left'), el.attr('data-phrase'));
        else { const scope = String(el.data('scope')); s.sheet = setOffHere(s.sheet, scope, here()[scope], String(el.data('id')), false); }
        save();
        renderPanel();
    });
    $('#dui_suggestions').on('click', '.dui-suggest-add', function () {
        const s = settings(), phrase = String($(this).attr('data-phrase'));
        s.personal = [...(s.personal || []), phrase];
        save();
        renderPanel();
    });
    $('#dui_suggestions').on('click', '.dui-suggest-no', function () {
        const s = settings();
        s.learn = dismissSuggestion(learningOf(s), String($(this).attr('data-phrase')));
        save();
        renderSuggestions();
    });
    $('#dui_report').on('click', () => openReport(settings(), save, renderPanel));
    // (?) opens a short how-to under its heading; tap again to close. Works the same on phones, unlike tooltips.
    root.on('click keydown', '.dui-help-toggle', function (e) {
        if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        e.stopPropagation();
        const key = $(this).data('help');
        const open = !$(this).hasClass('dui-on');
        $(this).toggleClass('dui-on', open);
        root.find(`.dui-help[data-help="${key}"]`).toggleClass('dui-open', open);
    });
    renderPanel();
}

function addSlashCommand() {
    const { SlashCommandParser, SlashCommand, SlashCommandArgument, ARGUMENT_TYPE } = ctx();
    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'dui',
        callback: async (_args, value) => {
            const id = String(value ?? '').trim() ? Number(value) : lastReplyIndex();
            if (id >= 0) { await editLater(id); await reviewLater(id); }
            return '';
        },
        unnamedArgumentList: [SlashCommandArgument.fromProps({ description: 'message id (default: the last reply)', typeList: [ARGUMENT_TYPE.NUMBER], isRequired: false })],
        helpString: 'Run DUI on a message now, even while it is off.',
    }));
}

jQuery(async () => {
    try {
        settings();
        initSheetUi({ settings, save, tryRule, chatKey, characterKey, renderPanel, renderAll });
        initChangesUi({ settings, save, chatKey, characterKey, renderPanel, markEdited, writeMessage, putRecord, toggleEdit, fixMarks, rewriteFromHere, secondTake });
        await addSettingsPanel();
        addMessageButton();
        addSlashCommand();
        const { eventSource, event_types } = ctx();
        eventSource.on(event_types.MESSAGE_RECEIVED, onMessageReceived);
        eventSource.on(event_types.GENERATION_STARTED, (type, _options, dryRun) => {
            stopped = false;
            const s = settings();
            if (!dryRun && s.enabled && s.hold && !s.suggest && !['quiet', 'impersonate'].includes(type)) hold(true);
        });
        eventSource.on(event_types.GENERATION_STOPPED, () => { stopped = true; hold(false); });
        eventSource.on(event_types.STREAM_TOKEN_RECEIVED, onStreamToken);
        eventSource.on(event_types.CHAT_CHANGED, () => { hold(false); closeReplies(); setTimeout(() => { renderAll(); renderPanel(); }, 0); });
        if (event_types.MESSAGE_EDITED) eventSource.on(event_types.MESSAGE_EDITED, onMessageEdited);
        for (const ev of [event_types.CHARACTER_MESSAGE_RENDERED, event_types.MESSAGE_UPDATED, event_types.MESSAGE_SWIPED]) {
            if (ev) eventSource.on(ev, id => setTimeout(() => renderMessage(Number(id)), 0));
        }
        if (event_types.MORE_MESSAGES_LOADED) eventSource.on(event_types.MORE_MESSAGES_LOADED, () => setTimeout(renderAll, 0));
        for (const ev of [event_types.CONNECTION_PROFILE_CREATED, event_types.CONNECTION_PROFILE_DELETED, event_types.CONNECTION_PROFILE_UPDATED]) {
            if (ev) eventSource.on(ev, () => setTimeout(renderModelSelect, 0));
        }
        console.log(LOG, 'loaded');
    } catch (err) {
        console.error(LOG, 'failed to load', err);
    }
});
