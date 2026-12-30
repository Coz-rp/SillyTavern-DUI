// DUI: the voice report. Counts what DUI flags, marks, fixes and refuses per model, counts each toggle back to the
// original as a false alarm for the rules that fixed it, and scans your chats for each model's fingerprint
// (voice-core.js phraseProfile): the passages it keeps coming back to, which are rising, and its stock phrases.
// Everything stays in your SillyTavern settings.
import { phraseProfile } from './voice-core.js';

const ctx = () => SillyTavern.getContext();
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const bump = (o, k, by = 1) => { o[k] = (o[k] || 0) + by; };

/** The model that wrote a message, as SillyTavern recorded it. */
export const modelOf = msg => String(msg?.extra?.model || msg?.extra?.api || 'unknown');

function statsFor(s, model) {
    s.stats ??= {};
    const st = (s.stats[model] ??= { replies: 0, flagged: 0, calls: 0, flags: {}, marked: {}, applied: {}, refused: {}, reverts: {} });
    st.marked ??= {};
    return st;
}

/** One reply checked: what was flagged, what was only marked, what got fixed, what the guards refused. */
export function recordRun(s, model, { candidates = [], applied = [], refused = [], called = false, marked = [] }) {
    const st = statsFor(s, model);
    st.replies++;
    if (candidates.length) st.flagged++;
    if (called) st.calls++;
    for (const c of candidates) for (const r of c.reasons) bump(st.flags, r);
    for (const c of marked) for (const r of c.reasons) bump(st.marked, r);
    for (const a of applied) for (const r of a.reasons || ['other']) bump(st.applied, r);
    for (const r of refused) bump(st.refused, r.why || 'other');
}

/** A fix of the reviewer's marks: what landed, what the guards refused, and what the verifier turned down. */
export function recordFixes(s, model, { accepted = [], refused = [], rejected = [] }) {
    const st = statsFor(s, model);
    for (const p of accepted) for (const m of p.marks) bump(st.applied, m.ruleName);
    for (const r of refused) bump(st.refused, r.why || 'other');
    for (const p of rejected) bump(st.refused, 'the verifier turned it down');
}

/** Back to the original: each rule that made one of these changes gets a false alarm. `by` -1 takes that back on a redo. */
export function recordRevert(s, model, applied = [], by = 1) {
    const st = statsFor(s, model);
    for (const a of applied) for (const r of a.reasons || ['other']) st.reverts[r] = Math.max(0, (st.reverts[r] || 0) + by);
}

/** You looked at a change and kept it. */
export function recordKept(s, model, applied = [], by = 1) {
    const st = statsFor(s, model);
    st.kept ??= {};
    for (const a of applied) for (const r of a.reasons || ['other']) st.kept[r] = Math.max(0, (st.kept[r] || 0) + by);
}

// ------------------------------------------------------------------ scanning your chats

async function post(url, body) {
    const r = await fetch(url, { method: 'POST', headers: ctx().getRequestHeaders(), body: JSON.stringify(body) });
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return r.json();
}

/**
 * Every reply in your most recent chats with each character, by model, oldest first. Each reply carries the card and
 * your own messages in that chat as text whose phrases don't count against the model.
 */
async function collect({ perCharacter = 12, limit = 4000, onProgress = () => { } } = {}) {
    const chars = (ctx().characters || []).filter(c => c?.avatar);
    const byModel = new Map();
    let total = 0;
    for (let i = 0; i < chars.length && total < limit; i++) {
        const ch = chars[i];
        onProgress(`Reading ${ch.name} (${i + 1} of ${chars.length}), ${total} replies so far…`);
        let files = [];
        try { files = await post('/api/characters/chats', { avatar_url: ch.avatar, simple: true }); } catch { continue; }
        files = (Array.isArray(files) ? files : []).map(f => f.file_id || String(f.file_name || '').replace(/\.jsonl$/, '')).filter(Boolean).sort().reverse().slice(0, perCharacter);
        const card = [ch.description, ch.personality, ch.scenario, ch.first_mes].filter(Boolean).join('\n');
        for (const file of files) {
            let chat;
            try { chat = await post('/api/chats/get', { avatar_url: ch.avatar, file_name: file, ch_name: ch.name }); } catch { continue; }
            const msgs = (Array.isArray(chat) ? chat : []).filter(m => m && typeof m.mes === 'string' && m.mes && !m.is_system && m.name !== undefined);
            const yours = msgs.filter(m => m.is_user).map(m => m.mes).join('\n');
            for (const m of msgs) {
                if (m.is_user) continue;
                const model = modelOf(m);
                if (!byModel.has(model)) byModel.set(model, []);
                byModel.get(model).push({ text: m.mes, exclude: `${card}\n${yours}`, at: Date.parse(m.send_date) || 0 });
                if (++total >= limit) break;
            }
            if (total >= limit) break;
        }
    }
    for (const list of byModel.values()) list.sort((a, b) => a.at - b.at);
    return byModel;
}

let lastScan = null;   // { at, models: { name: profile } }

export async function scan(s, onProgress) {
    const byModel = await collect({ onProgress });
    const models = {};
    for (const [model, items] of byModel) if (items.length >= 20) models[model] = phraseProfile(items);
    lastScan = { at: Date.now(), models };
    // Keep the top of each list, so the report still shows after a reload.
    s.report = { at: lastScan.at, models: Object.fromEntries(Object.entries(models).map(([m, p]) => [m, { ...p, passages: p.passages.slice(0, 30) }])) };
    return lastScan;
}

// ------------------------------------------------------------------ the report

const pct = x => `${Math.round(x * 100)}%`;
const RULE_NAMES = { "writes the player's action": 'acting for you', 'says it twice': 'saying it twice', 'repeats an earlier reply': 'repeats', 'echoes the user': 'echoing you', 'your slop list': 'slop list' };
const rule = r => RULE_NAMES[r] || r;

function statsHtml(st) {
    if (!st) return '<p class="dui-dim">No replies checked with this model yet.</p>';
    const marked = st.marked || {};
    const rows = [...new Set([...Object.keys(st.flags), ...Object.keys(marked), ...Object.keys(st.applied), ...Object.keys(st.reverts)])]
        .sort((a, b) => ((st.flags[b] || 0) + (marked[b] || 0)) - ((st.flags[a] || 0) + (marked[a] || 0)))
        .map(r => {
            const fixed = st.applied[r] || 0, back = st.reverts[r] || 0;
            return `<tr><td>${esc(rule(r))}</td><td>${st.flags[r] || 0}</td><td>${marked[r] || 0}</td><td>${fixed}</td><td>${st.kept?.[r] || 0}</td><td>${back ? `${back} (${pct(back / Math.max(1, fixed))})` : '0'}</td></tr>`;
        }).join('');
    const refused = Object.entries(st.refused).sort((a, b) => b[1] - a[1]).map(([why, n]) => `${esc(why)} ${n}`).join(' · ') || 'none';
    return `<p>${st.replies} replies checked, ${st.flagged} flagged (${pct(st.flagged / Math.max(1, st.replies))}), ${st.calls} model calls.</p>
        <table class="dui-table"><tr><th>Rule</th><th>Flagged</th><th>Marked only</th><th>Fixed</th><th>Kept</th><th>Undone (false alarms)</th></tr>${rows || '<tr><td colspan="6">Nothing flagged yet.</td></tr>'}</table>
        <p class="dui-dim">Rewrites the guards refused: ${refused}</p>`;
}

function profileHtml(p, personal) {
    if (!p) return '<p class="dui-dim">No scan for this model yet. <b>Scan my chats</b> reads your recent chats for it.</p>';
    const listed = new Set(personal.map(x => x.toLowerCase()));
    const add = phrase => listed.has(phrase.toLowerCase()) ? '<span class="dui-dim">on your list</span>' : `<span class="menu_button dui-add-slop" data-phrase="${esc(phrase)}">+ slop list</span>`;
    const passages = p.passages.map(x => `<tr><td>${x.rising ? '<b title="Used at least twice as often lately">↑ </b>' : ''}${esc(x.phrase)}</td><td>${x.count}</td><td>${pct(x.share)}</td><td>${add(x.phrase)}</td></tr>`).join('');
    const stock = p.stock.map(x => `<tr><td>${esc(x.phrase)}</td><td>${x.count}</td><td>${x.per1k.toFixed(2)}</td><td>${add(x.phrase)}</td></tr>`).join('');
    const sh = p.shapes;
    return `<p>${p.replies} replies, ${p.words.toLocaleString()} words. Replies ending on a question: ${pct(sh.question)}; on someone speaking: ${pct(sh.speech)}; with three or more short sentences in a row: ${pct(sh.shortRuns)}; with every sentence about the same length: ${pct(sh.even)}.</p>
        <h4>Passages it keeps coming back to</h4>
        <table class="dui-table"><tr><th>Passage (↑ rising lately)</th><th>Replies</th><th>Share</th><th></th></tr>${passages || '<tr><td colspan="4">Nothing comes back often enough to list.</td></tr>'}</table>
        <h4>Stock phrases</h4>
        <table class="dui-table"><tr><th>Phrase</th><th>Times</th><th>Per 1,000 words</th><th></th></tr>${stock || '<tr><td colspan="4">None found.</td></tr>'}</table>`;
}

/** The report as a popup. `onPersonalChange` re-renders the settings panel after a phrase goes onto the slop list. */
export async function openReport(s, save, onPersonalChange) {
    const c = ctx();
    const models = () => [...new Set([...Object.keys(s.stats || {}), ...Object.keys((lastScan || s.report)?.models || {})])];
    const current = () => $('#dui_report_model').val() || models()[0] || '';
    const render = () => {
        const m = current();
        const scanData = lastScan || s.report;
        $('#dui_report_body').html(`<h3>What DUI did</h3>${statsHtml(s.stats?.[m])}<h3>Fingerprint</h3>${scanData?.at ? `<p class="dui-dim">Scanned ${new Date(scanData.at).toLocaleString()}.</p>` : ''}${profileHtml(scanData?.models?.[m], s.personal || [])}`);
    };
    const options = () => models().map(m => `<option value="${esc(m)}">${esc(m)}</option>`).join('');
    const html = `<div class="dui-report">
        <div class="dui-report-bar"><select id="dui_report_model" class="text_pole">${options()}</select>
        <span id="dui_report_scan" class="menu_button"><i class="fa-solid fa-magnifying-glass-chart"></i> Scan my chats</span></div>
        <div id="dui_report_progress" class="dui-dim"></div>
        <div id="dui_report_body"></div></div>`;
    const popup = c.callGenericPopup(html, c.POPUP_TYPE?.TEXT ?? 1, '', { wide: true, large: true, allowVerticalScrolling: true, okButton: 'Close' });
    setTimeout(() => {
        render();
        $('#dui_report_model').on('change', render);
        $('#dui_report_scan').on('click', async function () {
            $(this).addClass('disabled');
            try {
                await scan(s, msg => $('#dui_report_progress').text(msg));
                save();
                const keep = current();
                $('#dui_report_model').html(options()).val(models().includes(keep) ? keep : models()[0]);
                $('#dui_report_progress').text('');
                render();
            } catch (err) {
                $('#dui_report_progress').text(`Scan failed: ${err.message}`);
            } finally { $(this).removeClass('disabled'); }
        });
        $('.dui-report').on('click', '.dui-add-slop', function () {
            const phrase = String($(this).data('phrase'));
            s.personal = [...(s.personal || []), phrase];
            save();
            onPersonalChange();
            render();
        });
    }, 0);
    return popup;
}
