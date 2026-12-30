// DUI: steering from evidence. Pure functions (no SillyTavern imports), shared by the extension and the Gym.
// The note before a reply comes from what the reviewer actually found in this chat: a rule that broke in two of the last four
// reviewed replies gets restated in plain words, and nothing else gets said. A mark you called wrong doesn't count.

/** Which rules keep breaking, most often first. `reviews` holds each recent reply's findings, oldest first. */
export function brokenRules(reviews, { window = 4, min = 2 } = {}) {
    const counts = new Map();
    reviews.slice(-window).forEach((findings, age) => {
        const here = (findings || []).filter(f => f.verdict !== 'wrong');
        for (const id of new Set(here.map(f => f.rule))) {
            const c = counts.get(id) || { rule: id, replies: 0, latest: 0, quotes: [] };
            c.replies++;
            c.latest = age;
            c.quotes.push(...here.filter(f => f.rule === id).map(f => f.quote));
            counts.set(id, c);
        }
    });
    return [...counts.values()].filter(c => c.replies >= min).sort((a, b) => b.replies - a.replies || b.latest - a.latest);
}

/**
 * The note for the next reply, or '' when nothing has broken often enough to mention. Only rules that are on here count, so
 * one you've switched off for this chat stays out of it.
 */
export function evidenceNote(reviews, rules, { window = 4, min = 2, max = 2, quotes = false } = {}) {
    const byId = new Map((rules || []).map(r => [r.id, r]));
    const lines = brokenRules(reviews, { window, min }).filter(c => byId.has(c.rule)).slice(0, max).map(c => {
        const r = byId.get(c.rule);
        const seen = quotes ? ` You wrote: ${[...new Set(c.quotes)].slice(0, 2).map(q => `"${String(q).slice(0, 80)}"`).join(', ')}.` : '';
        return `- ${r.name}: ${r.catches}${seen} Leave this out of the next reply. ${r.never ? `This is still fine: ${r.never}` : ''}`.trim();
    });
    return lines.length ? `Your recent replies keep breaking these style rules. Write the next reply without them, and say what actually happens instead:\n${lines.join('\n')}` : '';
}
