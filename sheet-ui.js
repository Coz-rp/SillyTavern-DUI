// DUI: the reviewer's marks, and the style sheet editor. The rules themselves live in style-sheet.js; this file only shows
// them and saves your changes on top. index.js hands over what it owns through initSheetUi: the settings, the save, and a
// way to try a rule on the last reply. changes-ui.js puts the marks in the list under a reply.
import { MINE, PACKS, addRule, allRules, activeRules, editRule, exportPack, importPack, keepMine, removePack, removeRule, resetRule, setOffHere, setPackOn, setRuleAction, setRuleOn } from './style-sheet.js';
import { locateQuote } from './reviewer-core.js';
import { fixNameOf } from './changes-core.js';

const ctx = () => SillyTavern.getContext();
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const WHERE = { both: 'Narration and speech', narration: 'Narration only', dialogue: 'Speech only' };
let deps = null;
export const initSheetUi = d => { deps = d; };

// ------------------------------------------------------------------ marks on a reply

/** The findings on a message that still match its text. An edited reply can leave some behind; those simply stop showing. */
export function liveFindings(msg) {
    return (msg?.extra?.dui_review?.findings || []).map((f, i) => ({ ...f, i })).filter(f => msg.mes && locateQuote(msg.mes, f.quote));
}

function bumpStat(s, rule, from, to) {
    s.sheet.stats ??= {};
    const st = (s.sheet.stats[rule] ??= { good: 0, wrong: 0 });
    if (from && st[from] > 0) st[from]--;
    if (to) st[to] = (st[to] || 0) + 1;
}

const TRIED = { refused: 'DUI tried a fix, and it wasn\'t better than what\'s there, so nothing changed.', left: 'DUI looked for a fix, and leaving it was the better call.', failed: 'The fix didn\'t come back in a usable form. Try again if you like.' };

export const findingHtml = (f, allowCharacter, { canFix = false, canRewrite = false, busy = false } = {}) => `<div class="dui-finding" data-i="${f.i}">
    <div class="dui-finding-head"><b>${esc(f.ruleName)}</b><span class="dui-badge dui-${esc(f.severity)}">${esc(f.severity)}</span></div>
    <blockquote>${esc(f.quote)}</blockquote>
    <p>${esc(f.why)}</p>
    ${f.tried ? `<p class="dui-dim">${esc(TRIED[f.tried] || '')}</p>` : ''}
    <div class="dui-finding-actions">
        ${canFix && f.tried !== 'refused' && f.tried !== 'left' ? `<span class="menu_button dui-fix-mark${busy ? ' dui-busy' : ''}" role="button" tabindex="0">${busy ? 'Fixing…' : 'Fix this'}</span>` : ''}
        ${canRewrite ? '<span class="menu_button dui-rewrite-here" role="button" tabindex="0" title="Keep the reply up to here, and have your writer carry on from there. The reply you have stays one swipe back.">Rewrite from here</span>' : ''}
        <span class="menu_button dui-verdict${f.verdict === 'good' ? ' dui-picked' : ''}" data-v="good" role="button" tabindex="0">Good catch</span>
        <span class="menu_button dui-verdict${f.verdict === 'wrong' ? ' dui-picked' : ''}" data-v="wrong" role="button" tabindex="0">Wrong</span>
        <span class="menu_button dui-off" data-scope="chat" role="button" tabindex="0">Not in this chat</span>
        ${allowCharacter ? '<span class="menu_button dui-off" data-scope="character" role="button" tabindex="0">Not for this character</span>' : ''}
    </div>
</div>`;

/** Good catch, Wrong, and Not in this chat on the marks inside `root`. `msgOf` finds the message a button belongs to. */
export function bindFindings(root, msgOf, characterOf, onChange = () => { }) {
    root.on('click keydown', '.dui-verdict', async function (e) {
        if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        e.stopPropagation();
        const el = $(this);
        const f = msgOf(el).extra.dui_review.findings[Number(el.closest('.dui-finding').data('i'))];
        const v = String(el.data('v'));
        const next = f.verdict === v ? undefined : v;
        bumpStat(deps.settings(), f.rule, f.verdict, next);
        f.verdict = next;
        deps.save();
        onChange(el, f);
        await ctx().saveChat();
    });
    root.on('click keydown', '.dui-off', function (e) {
        if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        e.stopPropagation();
        const f = msgOf($(this)).extra.dui_review.findings[Number($(this).closest('.dui-finding').data('i'))];
        const scope = String($(this).data('scope'));
        const s = deps.settings();
        s.sheet = setOffHere(s.sheet, scope, scope === 'chat' ? deps.chatKey() : characterOf(), f.rule);
        deps.save();
        deps.renderPanel();
        toastr.success(`${f.ruleName} is off ${scope === 'chat' ? 'in this chat' : 'for this character'}. Bring it back from the style sheet.`);
        $(this).addClass('dui-picked');
    });
}

// ------------------------------------------------------------------ the style sheet

const lines = t => String(t || '').split('\n').map(x => x.trim()).filter(Boolean);
const examplesToText = ex => (ex || []).map(e => (e.better ? `${e.bad} => ${e.better}` : e.bad)).join('\n');
const textToExamples = t => lines(t).map(l => { const [bad, better = ''] = l.split(/\s*=>\s*/); return { bad, better }; });

function ruleForm(r) {
    const mineList = r.id === 'my-phrases';
    return `<div class="dui-rule-form" hidden>
        <label>Name<input class="text_pole" data-f="name" value="${esc(r.name)}" maxlength="60"></label>
        <label>Applies to<select class="text_pole" data-f="where">${Object.entries(WHERE).map(([k, v]) => `<option value="${k}"${r.where === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
        <label>When a reply breaks it<select class="text_pole" data-f="action"><option value="mark"${r.action !== 'fix' ? ' selected' : ''}>Mark it and change nothing</option><option value="fix"${r.action === 'fix' ? ' selected' : ''}>Try to fix it right away</option></select></label>
        <label>What it catches<textarea class="text_pole" data-f="catches" rows="5" maxlength="800">${esc(r.catches)}</textarea></label>
        <label>What never counts<textarea class="text_pole" data-f="never" rows="4" maxlength="500">${esc(r.never)}</textarea></label>
        <label>${mineList ? 'Your phrases (your slop list), one per line' : 'Phrases to look for, one per line (optional)'}<textarea class="text_pole" data-f="phrases" rows="2">${esc((r.phrases || []).join('\n'))}</textarea></label>
        <label>Examples, one per line: a bad line => a better one (optional)<textarea class="text_pole" data-f="examples" rows="2">${esc(examplesToText(r.examples))}</textarea></label>
        <div class="dui-rule-actions">
            <span class="menu_button dui-save" role="button" tabindex="0">Save</span>
            <span class="menu_button dui-try" role="button" tabindex="0" title="Runs only this rule on the last reply, as written here. Uses your model once.">Try on last reply</span>
            ${r.source === 'custom' ? '<span class="menu_button dui-delete" role="button" tabindex="0">Delete</span>' : ''}
            ${r.edited ? '<span class="menu_button dui-reset" role="button" tabindex="0">Put back the original</span>' : ''}
        </div>
        ${r.updateAvailable ? '<div class="dui-update">This rule has a new version, and you\'ve edited yours. <span class="menu_button dui-reset" role="button" tabindex="0">Take the new version</span> <span class="menu_button dui-keep" role="button" tabindex="0">Keep mine</span></div>' : ''}
        <div class="dui-try-result"></div>
    </div>`;
}

function ruleHtml(r, stats) {
    const st = stats[r.id];
    const score = st && (st.good || st.wrong) ? `${st.good || 0} good, ${st.wrong || 0} wrong` : '';
    return `<div class="dui-rule" data-rule="${esc(r.id)}">
        <div class="dui-rule-row">
            <label class="dui-switch" title="On or off"><input type="checkbox" class="dui-rule-on"${r.on ? ' checked' : ''}></label>
            <button type="button" class="dui-rule-name"><b>${esc(r.name)}</b>${r.edited ? ' <span class="dui-badge">edited</span>' : ''}${r.updateAvailable ? ' <span class="dui-badge dui-major">update</span>' : ''}${score ? ` <small>${score}</small>` : ''}</button>
        </div>
        ${ruleForm(r)}
    </div>`;
}

function packsList(s) {
    const shared = (s.sheet.imported || []).map(p => ({ ...p, imported: true }));
    return [...PACKS, ...shared, ...((s.sheet.custom || []).length ? [MINE] : [])];
}

function sheetBody() {
    const s = deps.settings();
    const rules = allRules(s.sheet, { personal: s.personal });
    const chat = deps.chatKey(), character = deps.characterKey();
    const here = [...(s.sheet.off?.chat?.[chat] || []).map(id => ({ id, scope: 'chat', label: 'this chat' })), ...(character ? (s.sheet.off?.character?.[character] || []).map(id => ({ id, scope: 'character', label: 'this character' })) : [])];
    const name = id => rules.find(r => r.id === id)?.name || fixNameOf(id) || id;
    const on = activeRules(s.sheet, { chat, character, personal: s.personal }).length;
    const stats = s.sheet.stats || {};
    const packOn = p => (s.sheet.packs?.[p.id] !== undefined ? !!s.sheet.packs[p.id] : p.on !== false);
    return `<p class="dui-dim" title="DUI reads each reply against these rules and marks what breaks them. Each rule is plain text, so change whatever you like or write your own. A rule can also fix what it finds right away: every fix is checked first, and you can undo it."><b>${on} rules on here.</b></p>
        <div class="dui-sheet-top">
            <span class="menu_button dui-new" role="button" tabindex="0"><i class="fa-solid fa-plus"></i> New rule</span>
            <span class="menu_button dui-import" role="button" tabindex="0"><i class="fa-solid fa-file-import"></i> Import a pack</span>
            <input type="file" class="dui-import-file" accept=".json,application/json" hidden>
        </div>
        ${here.length ? `<div class="dui-here"><b>Switched off here:</b> ${here.map(h => `<span class="dui-here-chip" data-id="${esc(h.id)}" data-scope="${h.scope}" role="button" tabindex="0" title="Turn it back on">${esc(name(h.id))} (${h.label}) <i class="fa-solid fa-xmark"></i></span>`).join(' ')}</div>` : ''}
        <div class="dui-new-form" hidden></div>
        ${packsList(s).map(p => {
        const list = rules.filter(r => r.pack === p.id);
        return `<details class="dui-pack" data-pack="${esc(p.id)}"><summary>
                <span class="dui-pack-name"><b>${esc(p.name)}</b><small>${esc(p.blurb || '')}</small></span>
                ${p.id === MINE.id ? '' : `<label class="dui-switch" title="This whole pack on or off"><input type="checkbox" class="dui-pack-on"${packOn(p) ? ' checked' : ''}></label>`}
            </summary>
            ${list.map(r => ruleHtml(r, stats)).join('')}
            <div class="dui-pack-actions"><span class="menu_button dui-export" role="button" tabindex="0">Export this pack</span>${p.imported ? '<span class="menu_button dui-remove-pack" role="button" tabindex="0">Remove this pack</span>' : ''}</div>
        </details>`;
    }).join('')}`;
}

function readForm(form) {
    const get = f => String(form.find(`[data-f="${f}"]`).val() || '');
    return { name: get('name'), where: get('where'), action: get('action'), catches: get('catches'), never: get('never'), phrases: lines(get('phrases')), examples: textToExamples(get('examples')) };
}

async function showTry(form, draft, id) {
    const out = form.find('.dui-try-result').text('Reading the last reply…');
    const res = await deps.tryRule({ ...draft, id: id || 'draft' });
    if (res.error) { out.text(res.error); return; }
    out.html(res.findings.length ? res.findings.map(f => `<div class="dui-try-hit"><blockquote>${esc(f.quote)}</blockquote><small>${esc(f.why)}</small></div>`).join('') : '<small>Nothing caught in the last reply.</small>');
}

export async function openSheet() {
    const c = ctx();
    const s0 = deps.settings();
    s0.sheet ??= {};
    const popup = c.callGenericPopup('<div class="dui-settings dui-sheet"><h3>Style sheet</h3><div class="dui-sheet-body"></div></div>', c.POPUP_TYPE?.TEXT ?? 1, '', { wide: true, large: true, allowVerticalScrolling: true, okButton: 'Close' });
    setTimeout(() => {
        const root = $('.dui-sheet').last();
        const body = root.find('.dui-sheet-body');
        const paint = () => {
            const open = body.find('details[open]').map((_, d) => $(d).data('pack')).get();
            body.html(sheetBody());
            for (const id of open) body.find(`.dui-pack[data-pack="${id}"]`).attr('open', true);
            deps.renderPanel();
        };
        const change = fn => { const s = deps.settings(); s.sheet = fn(s.sheet); deps.save(); paint(); };
        const press = (sel, fn) => root.on('click keydown', sel, function (e) {
            if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            fn.call(this, $(this));
        });
        const idOf = el => String(el.closest('.dui-rule').data('rule'));
        paint();

        // Inside a summary, a switch mustn't also open or close the pack.
        root.on('click', 'summary .dui-switch', e => e.stopPropagation());
        root.on('change', '.dui-pack-on', function () { const on = this.checked; const id = String($(this).closest('.dui-pack').data('pack')); change(u => setPackOn(u, id, on)); });
        root.on('change', '.dui-rule-on', function () { const on = this.checked; const id = idOf($(this)); change(u => setRuleOn(u, id, on)); });
        press('.dui-rule-name', el => { const f = el.closest('.dui-rule').find('.dui-rule-form'); f.prop('hidden', !f.prop('hidden')); });
        press('.dui-save', el => {
            const id = idOf(el);
            const draft = readForm(el.closest('.dui-rule-form'));
            const s = deps.settings();
            if (id === 'my-phrases') { s.personal = draft.phrases; delete draft.phrases; }
            change(u => setRuleAction(editRule(u, id, draft), id, draft.action));
            toastr.success('Saved. The next reply uses it.');
        });
        press('.dui-try', el => { const form = el.closest('.dui-rule-form'); showTry(form, readForm(form), idOf(el)); });
        press('.dui-reset', el => { const id = idOf(el); change(u => resetRule(u, id)); });
        press('.dui-keep', el => { const id = idOf(el); change(u => keepMine(u, id)); });
        press('.dui-delete', el => { const id = idOf(el); change(u => removeRule(u, id)); });
        press('.dui-here-chip', el => { const id = String(el.data('id')), scope = String(el.data('scope')); change(u => setOffHere(u, scope, scope === 'chat' ? deps.chatKey() : deps.characterKey(), id, false)); });
        press('.dui-new', () => {
            const f = root.find('.dui-new-form');
            f.prop('hidden', !f.prop('hidden'));
            if (f.prop('hidden')) return;
            f.html(`<div class="dui-rule-form">${ruleForm({ name: '', where: 'both', catches: '', never: '', phrases: [], examples: [] }).replace(/^<div class="dui-rule-form" hidden>/, '').replace(/<span class="menu_button dui-save"[^>]*>Save<\/span>/, '<span class="menu_button dui-create" role="button" tabindex="0">Add this rule</span>')}</div>`);
            f.find('[data-f="catches"]').attr('placeholder', 'In plain words, what should it catch? "Anyone checking a phone in the middle of a scene."');
            f.find('[data-f="never"]').attr('placeholder', 'What should it leave alone? "A phone the story is about."');
            f.find('[data-f="name"]').trigger('focus');
        });
        press('.dui-create', el => {
            const draft = readForm(el.closest('.dui-rule-form'));
            if (!draft.catches.trim()) { toastr.warning('Say what the rule catches first.'); return; }
            change(u => { const next = addRule(u, draft); return setRuleAction(next, next.custom[next.custom.length - 1].id, draft.action); });
            body.find(`.dui-pack[data-pack="${MINE.id}"]`).attr('open', true);
            toastr.success('Added. The next reply uses it.');
        });
        press('.dui-export', el => {
            const id = String(el.closest('.dui-pack').data('pack'));
            const pack = exportPack(deps.settings().sheet, id);
            const url = URL.createObjectURL(new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' }));
            const a = document.createElement('a');
            a.href = url;
            a.download = `DUI pack - ${pack.name}.json`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        });
        press('.dui-remove-pack', el => { const id = String(el.closest('.dui-pack').data('pack')); change(u => removePack(u, id)); });
        press('.dui-import', () => root.find('.dui-import-file').trigger('click'));
        root.on('change', '.dui-import-file', async function () {
            const file = this.files?.[0];
            this.value = '';
            if (!file) return;
            let data;
            try { data = JSON.parse(await file.text()); } catch { toastr.error('That file isn\'t valid JSON.'); return; }
            const s = deps.settings();
            const res = importPack(s.sheet, data);
            if (res.error) { toastr.error(res.error); return; }
            // Rule text goes to your model as instructions, so you see what's in a shared pack before it's on.
            const yes = await c.callGenericPopup(`<div class="dui-settings"><h3>Add "${esc(res.pack.name)}"?</h3><p>${res.pack.rules.length} rules: ${res.pack.rules.map(r => esc(r.name)).join(', ')}.</p><p class="dui-dim">These rules go to your model as written. You can read and edit each one after adding it.</p></div>`, c.POPUP_TYPE?.CONFIRM ?? 2);
            if (!yes) return;
            s.sheet = res.sheet;
            deps.save();
            paint();
            body.find(`.dui-pack[data-pack="${res.pack.id}"]`).attr('open', true);
        });
    }, 0);
    await popup;
    deps.renderAll();
}
