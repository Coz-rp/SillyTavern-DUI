// DUI: what it did to a reply, on screen. A reply reads clean: a small pen beside its name counts what DUI did, and tapping it
// opens the list under the reply and underlines each change while the list is open. The list for a whole chat is here too.
// The changes themselves live in changes-core.js; this file shows them and writes your choices back. index.js hands over
// what it owns through initChangesUi.
import { alignText, fixIdsOf, fixNameOf, inContext, kindOf, screenSpan, setChange, spansOf, visibleOps, widenTiny } from './changes-core.js';
import { locateQuote } from './reviewer-core.js';
import { modelOf, recordKept, recordRevert } from './report.js';
import { setOffHere, setRuleAction, allRules } from './style-sheet.js';
import { bindFindings, findingHtml, liveFindings } from './sheet-ui.js';
import { addException, bringBack, forgetDecision, idsOfChange, learningOf, recordDecision, recordFixLanded, recordFixUndone, removeException, repeatedUndo, shouldTurnDown, turnDown } from './learn-core.js';

const ctx = () => SillyTavern.getContext();
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const unique = list => [...new Set(list)];
const HAND_EDITED = 'This reply was edited after DUI fixed it, so its changes can’t be undone one at a time.';
let deps = null;
export const initChangesUi = d => { deps = d; };

// The replies whose list is open. Nothing here is saved: every reply starts out clean.
const opened = new Set();
export const closeReplies = () => opened.clear();
// The replies being fixed right now, and which mark, or 'all'.
const fixing = new Map();

/** The record, while its changes still describe the reply. A reply edited by hand has moved on from them. */
const liveRecord = msg => { const rec = msg?.extra?.dui; return rec?.ops && msg.mes === rec.edited ? rec : null; };
const showingOriginal = msg => { const rec = msg?.extra?.dui; return !!rec && rec.edited !== rec.original && msg.mes === rec.original; };

// ------------------------------------------------------------------ the pen beside the reply's name

function summaryOf(msg) {
    const parts = [];
    const rec = liveRecord(msg);
    if (rec) {
        const seen = visibleOps(rec);
        const count = (test, label) => { const n = seen.filter(test).length; if (n) parts.push(`${n} ${label}`); };
        count(o => o.on, 'fixed');
        count(o => !o.on && o.suggested, 'suggested');
        count(o => !o.on && !o.suggested, 'undone');
    } else if (showingOriginal(msg)) parts.push('showing the original');
    const marks = liveFindings(msg).length;
    if (marks) parts.push(`${marks} marked`);
    return parts.join(' · ');
}

/** What's still waiting on a look: changes in the reply, suggestions, and marks. */
function countOf(msg) {
    const rec = liveRecord(msg);
    return (rec ? visibleOps(rec).filter(o => o.on || o.suggested).length : 0) + liveFindings(msg).length;
}

function renderCount(mesId) {
    const el = $(`#chat .mes[mesid="${mesId}"]`);
    if (!el.length) return;
    el.find('.dui-count').remove();
    const msg = ctx().chat?.[mesId];
    const summary = summaryOf(msg);
    if (!summary) { opened.delete(mesId); return; }
    const open = opened.has(mesId), n = countOf(msg);
    el.find('.ch_name .flex1').first().append(`<button type="button" class="dui-count${open ? ' dui-open' : ''}" title="DUI: ${esc(summary)}" aria-expanded="${open}"><i class="fa-solid fa-pen-nib"></i>${n ? ` ${n}` : ''}</button>`);
}

// ------------------------------------------------------------------ the underlines

function textNodes(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const out = [];
    let pos = 0;
    while (walker.nextNode()) {
        const n = /** @type {Text} */ (walker.currentNode);
        out.push({ n, a: pos, b: pos + n.data.length });
        pos += n.data.length;
    }
    return out;
}

/** Wrap a stretch of the text on screen, one piece per text node, since it can cross italics or a quote. */
function wrapSpan(root, a, b, make) {
    for (const { n, a: na, b: nb } of textNodes(root)) {
        if (nb <= a || na >= b) continue;
        const s = Math.max(a, na) - na, e = Math.min(b, nb) - na;
        if (!n.data.slice(s, e).trim()) continue;
        if (e < n.data.length) n.splitText(e);
        const node = s > 0 ? n.splitText(s) : n;
        const span = make();
        node.parentNode.insertBefore(span, node);
        span.appendChild(node);
    }
}

/** A marker where text was cut, which has nothing left to underline. */
function placeMarker(root, at, make) {
    for (const { n, a, b } of textNodes(root)) {
        if (at < a || at > b) continue;
        const off = at - a;
        n.parentNode.insertBefore(make(), off < n.data.length ? n.splitText(off) : n.nextSibling);
        return;
    }
}

function clearDecoration(root) {
    root.querySelectorAll('.dui-fixed, .dui-suggested, .dui-marked').forEach(el => el.replaceWith(...el.childNodes));
    root.querySelectorAll('.dui-cut').forEach(el => el.remove());
    root.normalize();
}

const spanMaker = (cls, kind, id, title) => () => {
    const el = document.createElement('span');
    el.className = cls;
    el.dataset.duiKind = kind;
    el.dataset.duiId = String(id);
    el.title = title;
    return el;
};

function decorate(mesId) {
    const root = document.querySelector(`#chat .mes[mesid="${mesId}"] .mes_text`);
    if (!root) return;
    clearDecoration(root);
    const msg = ctx().chat?.[mesId];
    if (!msg?.mes || !(opened.has(mesId) || deps.settings().alwaysUnderline)) return;
    const text = msg.mes;
    const marks = liveFindings(msg).filter(f => f.verdict !== 'wrong').map(f => ({ at: locateQuote(text, f.quote), make: spanMaker('dui-marked', 'mark', f.i, f.ruleName) })).filter(m => m.at);
    const rec = liveRecord(msg);
    const changes = rec ? spansOf(rec).filter(sp => !sp.op.spacing && !sp.op.kept && (sp.on || sp.op.suggested)) : [];
    if (!marks.length && !changes.length) return;
    const map = alignText(text, textNodes(root).map(x => x.n.data).join(''));
    for (const m of marks) {
        const span = screenSpan(map, m.at[0], m.at[1]);
        if (span) wrapSpan(root, span[0], span[1], m.make);
    }
    for (const sp of changes) {
        const name = kindOf(sp.op.reasons?.[0]).name;
        if (sp.on && !sp.op.to.trim()) {
            // On the end of the sentence before it, not in the blank line a cut paragraph left behind.
            let p = sp.start - 1;
            while (p >= 0 && (map[p] < 0 || /\s/.test(text[p]))) p--;
            const at = p >= 0 ? map[p] + 1 : map.find(x => x >= 0);
            if (at !== undefined && at >= 0) placeMarker(root, at, spanMaker('dui-cut', 'fix', sp.op.id, `Cut: ${name}`));
            continue;
        }
        const [a, b] = widenTiny(text, sp.start, sp.end);
        const span = screenSpan(map, a, b);
        if (span) wrapSpan(root, span[0], span[1], spanMaker(sp.on ? 'dui-fixed' : 'dui-suggested', 'fix', sp.op.id, name));
    }
}

// ------------------------------------------------------------------ learning from what you decide

const nameOfId = (id, s) => fixNameOf(id) || allRules(s.sheet, { personal: s.personal }).find(r => r.id === id)?.name || id;
const opKey = (mesId, op) => `${deps.chatKey()}:${mesId}:${ctx().chat?.[mesId]?.swipe_id ?? 0}:${op.id}`;
const paragraphOf = (text, at) => { const a = text.lastIndexOf('\n\n', at - 1), b = text.indexOf('\n\n', at); return text.slice(a < 0 ? 0 : a + 2, b < 0 ? text.length : b); };

/** Fixes that just landed. Each rule keeps its last five, so a rule is judged on the ones you let stand as well. */
export function noteLanded(mesId, ops) {
    const s = deps.settings();
    let learn = learningOf(s);
    for (const op of ops) if (!op.spacing) for (const id of idsOfChange(op)) learn = recordFixLanded(learn, id, opKey(mesId, op));
    s.learn = learn;
}

function decide(mesId, rec, op, verdict) {
    const s = deps.settings(), chat = deps.chatKey(), key = opKey(mesId, op);
    const from = rec.original.slice(op.start, op.end);
    let learn = learningOf(s);
    for (const id of idsOfChange(op)) {
        learn = verdict ? recordDecision(learn, { key, id, verdict, from, to: op.to, context: paragraphOf(rec.original, op.start), chat, phrase: op.matches?.find(m => m.length < 80) || from }) : forgetDecision(learn, key, id);
        learn = recordFixUndone(learn, id, key, verdict === 'undo');
    }
    s.learn = learn;
    if (verdict === 'undo') respondToUndo(op, op.matches?.find(m => m.length < 80) || from);
}

// Both signals an undo can tip over say what they did, and tapping the toast takes it back.
const TOAST = { timeOut: 9000, extendedTimeOut: 3000 };

function leaveAloneIfRepeated(id, phrase, did) {
    const s = deps.settings(), chat = deps.chatKey(), learn = learningOf(s);
    if (!repeatedUndo(learn, chat, id, phrase)) return;
    s.learn = addException(learn, chat, id, phrase);
    const what = did === 'wrong' ? `marked "${phrase.slice(0, 40)}" wrong` : `undone "${phrase.slice(0, 40)}"`;
    toastr.info(`You've ${what} twice here, so ${nameOfId(id, s)} will leave it alone in this chat. Tap to reverse.`, '', { ...TOAST, onclick: () => { deps.settings().learn = removeException(learningOf(deps.settings()), chat, id, phrase); deps.save(); deps.renderPanel(); } });
}

function respondToUndo(op, phrase) {
    const s = deps.settings();
    for (const id of idsOfChange(op)) {
        leaveAloneIfRepeated(id, phrase, 'undone');
        const name = nameOfId(id, s);
        const automatic = id.startsWith('fix:') || allRules(s.sheet, { personal: s.personal }).find(r => r.id === id)?.action === 'fix';
        const how = automatic ? shouldTurnDown(learningOf(s), id) : null;
        if (how) {
            s.learn = turnDown(learningOf(s), id, how);
            if (!id.startsWith('fix:')) s.sheet = setRuleAction(s.sheet, id, 'mark');
            toastr.info(`You've undone ${how.undone} of the last ${how.of} ${name} fixes, so DUI will only mark those now. Tap to put it back.`, '', { ...TOAST, onclick: () => putBack(id) });
        }
    }
    deps.renderPanel();
}

/** A rule that turned itself down, back on as it was. */
export function putBack(id) {
    const s = deps.settings();
    s.learn = bringBack(learningOf(s), id);
    if (!id.startsWith('fix:')) s.sheet = setRuleAction(s.sheet, id, 'fix');
    deps.save();
    deps.renderPanel();
}

function decideMark(mesId, f) {
    const s = deps.settings(), chat = deps.chatKey(), key = `${chat}:${mesId}:${ctx().chat?.[mesId]?.swipe_id ?? 0}:m${f.quote.length}:${f.start}`;
    const text = ctx().chat?.[mesId]?.mes || '';
    let learn = learningOf(s);
    learn = f.verdict ? recordDecision(learn, { key, id: f.rule, verdict: f.verdict, from: f.quote, context: paragraphOf(text, Math.max(0, text.indexOf(f.quote))), chat }) : forgetDecision(learn, key, f.rule);
    s.learn = learn;
    if (f.verdict === 'wrong') { leaveAloneIfRepeated(f.rule, f.quote, 'wrong'); deps.renderPanel(); }
    deps.save();
}

/** What a reply's text was the last time DUI drew it, to compare with a hand edit. */
const seenText = new Map();
export const textSeen = mesId => seenText.get(mesId);

// ------------------------------------------------------------------ changing one

async function setOps(mesId, ids, on) {
    const c = ctx();
    const msg = c.chat?.[mesId];
    const rec = liveRecord(msg);
    if (!rec) { toastr.warning(HAND_EDITED); return false; }
    const s = deps.settings(), model = modelOf(msg);
    const touched = rec.ops.filter(o => ids.includes(o.id));
    // Undoing one says it was a false alarm. Putting it back takes that back. Applying a suggestion is neither.
    recordRevert(s, model, touched.filter(o => o.on && !on));
    recordKept(s, model, touched.filter(o => o.on && !on && o.kept), -1);
    recordRevert(s, model, touched.filter(o => !o.on && on && !o.suggested), -1);
    noteLanded(mesId, touched.filter(o => !o.on && on && o.suggested));
    for (const op of touched) {
        if (op.on && !on) decide(mesId, rec, op, 'undo');
        else if (!op.on && on && !op.suggested) decide(mesId, rec, op, null);
    }
    const next = setChange(rec, ids, on);
    deps.writeMessage(msg, next.edited);
    deps.putRecord(msg, next);
    c.updateMessageBlock(mesId, msg);
    renderMessage(mesId);
    deps.save();
    await c.saveChat();
    return true;
}

async function keepOp(mesId, id) {
    const c = ctx();
    const msg = c.chat?.[mesId];
    const rec = liveRecord(msg);
    if (!rec) return;
    const op = rec.ops.find(o => o.id === id);
    recordKept(deps.settings(), modelOf(msg), [op], op.kept ? -1 : 1);
    decide(mesId, rec, op, op.kept ? null : 'keep');
    deps.putRecord(msg, { ...rec, ops: rec.ops.map(o => (o.id === id ? { ...o, kept: !o.kept } : o)) });
    renderMessage(mesId);
    deps.save();
    await c.saveChat();
}

/** "Not in this chat" on a fix: this kind stops here, and this change goes. */
async function offHere(mesId, id, scope) {
    const msg = ctx().chat?.[mesId];
    const rec = liveRecord(msg);
    const op = rec?.ops.find(o => o.id === id);
    if (!op) return;
    const s = deps.settings();
    const key = scope === 'chat' ? deps.chatKey() : deps.characterKey();
    for (const fix of fixIdsOf(op)) s.sheet = setOffHere(s.sheet, scope, key, fix);
    if (op.on) await setOps(mesId, [id], false);
    deps.save();
    deps.renderPanel();
    toastr.success(`${namesOf(op)} is off ${scope === 'chat' ? 'in this chat' : 'for this character'}. Bring it back from the panel or the style sheet.`);
}

// ------------------------------------------------------------------ the list under a reply

const namesOf = op => unique((op.reasons || []).map(r => kindOf(r).name)).join(', ') || 'Change';
const whyOf = op => op.why || unique((op.reasons || []).map(r => kindOf(r).why)).filter(Boolean).join(' ');
const stateOf = op => (op.on ? (op.kept ? 'kept' : 'fixed') : op.suggested ? 'suggested' : 'undone');

function diffHtml(rec, op) {
    const c = inContext(rec, op);
    // It's read as text here, so a cut paragraph's line breaks and the italics marks go. The reply itself keeps them.
    const flat = s => s.replace(/\s*\n\s*/g, ' ').replace(/\*/g, '');
    const from = flat(c.from), to = flat(c.to);
    return `<blockquote class="dui-diff">${c.moreBefore ? '…' : ''}${esc(flat(c.before))}${from ? `<del>${esc(from)}</del>` : ''}${to ? `<ins>${esc(to)}</ins>` : ''}${esc(flat(c.after))}${c.moreAfter ? '…' : ''}</blockquote>`;
}

function changeHtml(rec, op, { mesId, character, live }) {
    const button = (cls, label, extra = '') => `<span class="menu_button ${cls}" role="button" tabindex="0"${extra}>${label}</span>`;
    return `<div class="dui-finding dui-change" data-mes="${mesId}" data-id="${op.id}">
        <div class="dui-finding-head"><b>${esc(namesOf(op))}</b><span class="dui-badge">${stateOf(op)}</span></div>
        ${diffHtml(rec, op)}
        ${whyOf(op) ? `<p>${esc(whyOf(op))}</p>` : ''}
        ${live ? `<div class="dui-finding-actions">
            ${op.on ? button('dui-op-undo', 'Undo this') : button('dui-op-redo', op.suggested ? 'Apply' : 'Put it back')}
            ${op.on ? button(`dui-op-keep${op.kept ? ' dui-picked' : ''}`, 'Keep') : ''}
            ${fixIdsOf(op).length ? button('dui-op-off', 'Not in this chat', ' data-scope="chat"') : ''}
            ${fixIdsOf(op).length && character ? button('dui-op-off', 'Not for this character', ' data-scope="character"') : ''}
        </div>` : ''}
    </div>`;
}

function replyBody(mesId) {
    const msg = ctx().chat?.[mesId];
    const rec = msg?.extra?.dui?.ops ? msg.extra.dui : null;
    const live = !!liveRecord(msg);
    const character = deps.characterKey();
    const ops = rec ? visibleOps(rec) : [];
    const marks = liveFindings(msg);
    const notes = [];
    if (rec && !live && !showingOriginal(msg)) notes.push(HAND_EDITED);
    if (showingOriginal(msg)) notes.push('You\'re looking at the original. Put the fixes back to undo them one at a time.');
    const canSwap = msg?.extra?.dui && msg.extra.dui.edited !== msg.extra.dui.original && (live || showingOriginal(msg));
    const busy = fixing.get(mesId);
    const fixable = marks.filter(f => f.tried !== 'refused' && f.tried !== 'left');
    const isLast = mesId === (ctx().chat?.length || 0) - 1;
    const foot = [
        fixable.length > 1 ? `<span class="menu_button dui-fix-all${busy === 'all' ? ' dui-busy' : ''}" role="button" tabindex="0">${busy === 'all' ? 'Fixing…' : `Fix all ${fixable.length} marked`}</span>` : '',
        isLast ? '<span class="menu_button dui-second-take" role="button" tabindex="0" title="Have your writer try this reply again. The one you have stays one swipe back.">Second take</span>' : '',
        canSwap ? `<span class="menu_button dui-swap" role="button" tabindex="0">${showingOriginal(msg) ? 'Put the fixes back' : 'Show the original'}</span>` : '',
    ].filter(Boolean);
    return `<div class="dui-drawer-head">
            <span>${esc(summaryOf(msg))}</span>
            <button type="button" class="dui-drawer-close" title="Close"><i class="fa-solid fa-xmark"></i></button>
        </div>
        ${notes.map(n => `<p class="dui-dim">${esc(n)}</p>`).join('')}
        ${ops.map(op => changeHtml(rec, op, { mesId, character, live })).join('')}
        ${marks.map(f => findingHtml(f, !!character, { canFix: !showingOriginal(msg), canRewrite: isLast, busy: busy === f.i })).join('')}
        ${foot.length ? `<div class="dui-drawer-foot dui-finding-actions">${foot.join('')}</div>` : ''}`;
}

function renderDrawer(mesId) {
    const el = $(`#chat .mes[mesid="${mesId}"]`);
    el.find('.dui-drawer').remove();
    if (opened.has(mesId)) el.find('.mes_text').first().after(`<div class="dui-settings dui-findings dui-drawer">${replyBody(mesId)}</div>`);
}

/** Everything DUI shows on a message. Called whenever SillyTavern renders one, since that replaces its text. */
export function renderMessage(mesId) {
    const msg = ctx().chat?.[mesId];
    if (msg) seenText.set(mesId, msg.mes);
    deps.markEdited(mesId);
    renderCount(mesId);
    renderDrawer(mesId);
    try { decorate(mesId); } catch (err) { console.warn('[DUI] couldn\'t underline this reply', err); }
}
export function renderAll() {
    $('#chat .mes').each((_, el) => renderMessage(Number($(el).attr('mesid'))));
}

const press = (root, sel, fn) => root.on('click keydown', sel, function (e) {
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation();
    fn.call(this, $(this));
});

function bindChanges(root, paint) {
    const whose = el => { const row = el.closest('.dui-change'); return { mesId: Number(row.data('mes')), id: Number(row.data('id')) }; };
    press(root, '.dui-op-undo', async el => { const { mesId, id } = whose(el); await setOps(mesId, [id], false); paint(); });
    press(root, '.dui-op-redo', async el => { const { mesId, id } = whose(el); await setOps(mesId, [id], true); paint(); });
    press(root, '.dui-op-keep', async el => { const { mesId, id } = whose(el); await keepOp(mesId, id); paint(); });
    press(root, '.dui-op-off', async el => { const { mesId, id } = whose(el); await offHere(mesId, id, String(el.data('scope'))); paint(); });
}

/** Tapping an underline: the list opens if it wasn't, and that row comes into view. */
function showRow(mesId, kind, id) {
    opened.add(mesId);
    renderMessage(mesId);
    const drawer = $(`#chat .mes[mesid="${mesId}"] .dui-drawer`);
    const row = kind === 'mark' ? drawer.find(`.dui-finding[data-i="${id}"]`) : drawer.find(`.dui-change[data-id="${id}"]`);
    row[0]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    row.addClass('dui-flash');
    setTimeout(() => row.removeClass('dui-flash'), 1200);
}

/** The pen, the list, and the underlines, all inside the chat. Bound once. */
export function bindReplyUi() {
    const chat = $('#chat');
    const mesOf = el => Number(el.closest('.mes').attr('mesid'));
    bindChanges(chat, () => { });
    press(chat, '.dui-count', el => {
        const mesId = mesOf(el);
        if (opened.has(mesId)) opened.delete(mesId); else opened.add(mesId);
        renderMessage(mesId);
    });
    press(chat, '.dui-drawer-close', el => { const mesId = mesOf(el); opened.delete(mesId); renderMessage(mesId); });
    press(chat, '.dui-swap', async el => { await deps.toggleEdit(mesOf(el), { quiet: true }); });
    const runFix = async (mesId, which, marks) => {
        if (fixing.has(mesId)) return;
        fixing.set(mesId, which);
        renderMessage(mesId);
        try { await deps.fixMarks(mesId, marks); } finally { fixing.delete(mesId); renderMessage(mesId); }
    };
    press(chat, '.dui-fix-mark', el => { const i = Number(el.closest('.dui-finding').data('i')); runFix(mesOf(el), i, [i]); });
    press(chat, '.dui-fix-all', el => { const mesId = mesOf(el); runFix(mesId, 'all', liveFindings(ctx().chat?.[mesId]).filter(f => f.tried !== 'refused' && f.tried !== 'left').map(f => f.i)); });
    press(chat, '.dui-rewrite-here', el => deps.rewriteFromHere(mesOf(el), Number(el.closest('.dui-finding').data('i'))));
    press(chat, '.dui-second-take', el => deps.secondTake(mesOf(el)));
    chat.on('click', '[data-dui-kind]', function (e) {
        e.preventDefault();
        e.stopPropagation();
        showRow(mesOf($(this)), String($(this).data('duiKind')), Number($(this).data('duiId')));
    });
    bindFindings(chat, el => ctx().chat?.[mesOf(el)], () => deps.characterKey(), (el, f) => { decideMark(mesOf(el), f); renderMessage(mesOf(el)); });
}

// ------------------------------------------------------------------ the list for a whole chat

function logEntries() {
    const entries = [];
    (ctx().chat || []).forEach((msg, mesId) => {
        if (!msg || msg.is_user || msg.is_system) return;
        const rec = msg.extra?.dui?.ops ? msg.extra.dui : null;
        if (rec) for (const op of visibleOps(rec)) entries.push({ mesId, name: namesOf(op), rec, op, live: !!liveRecord(msg) });
        for (const f of liveFindings(msg)) entries.push({ mesId, name: f.ruleName, finding: f });
    });
    return entries;
}

function logBody(root, filter) {
    const character = deps.characterKey();
    const all = logEntries();
    const names = unique(all.map(e => e.name)).sort();
    const shown = filter ? all.filter(e => e.name === filter) : all;
    const fixes = all.filter(e => e.op);
    const undone = fixes.filter(e => !e.op.on && !e.op.suggested).length, waiting = fixes.filter(e => !e.op.on && e.op.suggested).length;
    const summary = [`${fixes.length - undone - waiting} fixed`, ...(undone ? [`${undone} undone`] : []), ...(waiting ? [`${waiting} suggested`] : []), `${all.length - fixes.length} marked`].join(', ');
    const row = e => (e.op
        ? changeHtml(e.rec, e.op, { mesId: e.mesId, character, live: e.live })
        : `<div class="dui-finding"><div class="dui-finding-head"><b>${esc(e.finding.ruleName)}</b><span class="dui-badge">${e.finding.verdict === 'good' ? 'good catch' : e.finding.verdict === 'wrong' ? 'wrong' : 'marked'}</span></div><blockquote>${esc(e.finding.quote)}</blockquote><p>${esc(e.finding.why)}</p></div>`);
    root.html(`<h3>What DUI did in this chat</h3>
        ${all.length ? `<p class="dui-dim">${summary}.</p>
        <label class="dui-log-filter">Show <select class="text_pole"><option value="">Everything</option>${names.map(n => `<option value="${esc(n)}"${n === filter ? ' selected' : ''}>${esc(n)} (${all.filter(e => e.name === n).length})</option>`).join('')}</select></label>
        ${shown.map(e => `<div class="dui-log-row"><button type="button" class="dui-log-go" data-mes="${e.mesId}" title="Go to this reply">#${e.mesId}</button>${row(e)}</div>`).join('')}` : '<p class="dui-dim">Nothing yet. Fixes and marks in this chat will show up here.</p>'}`);
}

export async function openLog() {
    const c = ctx();
    let filter = '';
    const popup = c.callGenericPopup('<div class="dui-settings dui-findings dui-log"></div>', c.POPUP_TYPE?.TEXT ?? 1, '', { wide: true, large: true, allowVerticalScrolling: true, okButton: 'Close' });
    setTimeout(() => {
        const root = $('.dui-log').last();
        const paint = () => logBody(root, filter);
        paint();
        bindChanges(root, paint);
        root.on('change', '.dui-log-filter select', function () { filter = String($(this).val() || ''); paint(); });
        root.on('click', '.dui-log-go', function () {
            const el = document.querySelector(`#chat .mes[mesid="${Number($(this).data('mes'))}"]`);
            root.closest('.popup').find('.popup-button-ok').trigger('click');
            el?.scrollIntoView({ block: 'center' });
        });
    }, 0);
    await popup;
    renderAll();
}
