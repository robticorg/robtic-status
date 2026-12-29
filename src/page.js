// The public page (status.robtic.org): a headline, then each group's services with their state, response time and
// 90-day uptime bars. Server-rendered HTML, no scripts needed (the bars' tooltips are CSS); refreshes every minute.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const LABEL = { operational: 'Operational', degraded: 'Degraded', down: 'Down' };
const HEADLINE = { operational: 'All systems operational', partial: 'Some systems are having problems', major: 'Major outage' };
const ICON = {
    operational: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    degraded: '<path d="M12 7v6M12 17h.01"/>',
    down: '<path d="M7 7l10 10M17 7L7 17"/>',
};
const icon = (status) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[status] ?? ICON.operational}</svg>`;
const fmtDay = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function bar(b) {
    const tip = !b.total ? 'No data' : b.level === 'ok' ? 'No problems' : `${b.down ? `${b.down * 5} min down` : ''}${b.down && b.degraded ? ', ' : ''}${b.degraded ? `${b.degraded * 5} min degraded` : ''}`;
    return `<i class="b ${b.level}" tabindex="0"><em><b>${esc(fmtDay(b.day))}</b>${esc(tip)}${b.pct != null ? ` · ${b.pct.toFixed(2)}%` : ''}</em></i>`;
}

/**
 * @param {{ services: { id: string, name: string, group: string, status: string, ms: number | null }[],
 *           bars: Record<string, { bars: any[], pct: number | null }>, updated: number, headline: string }} data
 */
export function renderPage(data) {
    const groups = new Map();
    for (const s of data.services) groups.set(s.group, [...(groups.get(s.group) ?? []), s]);
    const updated = data.updated ? new Date(data.updated).toUTCString().replace(' GMT', ' UTC') : 'not yet';
    const head = data.headline in HEADLINE ? data.headline : 'operational';
    const tone = head === 'operational' ? 'operational' : head === 'major' ? 'down' : 'degraded';
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="60">
<title>RobTic Status</title>
<meta name="description" content="Live status of Robtic's website, sign-in, Discord dashboard, bots and hosting.">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Robtic">
<meta property="og:title" content="RobTic Status">
<meta property="og:description" content="Live status of Robtic's website, sign-in, Discord dashboard, bots and hosting.">
<meta property="og:url" content="https://status.robtic.org/">
<meta property="og:image" content="https://robtic.org/rl/robtic/og/card-status.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Robtic Status: is Robtic up? See it live">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="https://robtic.org/favicon.ico">
<style>
:root { --bg:#f7f8fa; --card:#fff; --line:#e6e8ec; --text:#14161a; --muted:#677080; --ok:#1f9d55; --warn:#c98a04; --err:#d93636; --none:#d9dce1; --blue:#1793ff; color-scheme: light dark; }
@media (prefers-color-scheme: dark) { :root { --bg:#0b0d10; --card:#13161b; --line:#232830; --text:#eef0f3; --muted:#8a93a3; --ok:#3ccf7a; --warn:#f0b232; --err:#f2545b; --none:#2a2f38; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; -webkit-font-smoothing: antialiased; }
.wrap { max-width: 760px; margin: 0 auto; padding: 40px 20px 64px; }
header { display: flex; align-items: center; gap: 10px; margin-bottom: 28px; }
header img { width: 28px; height: 28px; border-radius: 8px; }
header b { font-size: 17px; letter-spacing: -.01em; }
header a { margin-inline-start: auto; color: var(--muted); text-decoration: none; font-size: 13.5px; }
header a:hover { color: var(--text); }
.headline { display: flex; align-items: center; gap: 12px; padding: 18px 20px; border-radius: 14px; background: var(--card); border: 1px solid var(--line); margin-bottom: 28px; }
.headline h1 { margin: 0; font-size: 19px; letter-spacing: -.01em; }
.headline small { display: block; color: var(--muted); font-size: 13px; margin-top: 2px; }
.dot { flex: none; display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; color: #fff; }
.dot svg, .st svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }
.operational .dot { background: var(--ok); } .degraded .dot { background: var(--warn); } .down .dot { background: var(--err); }
section { background: var(--card); border: 1px solid var(--line); border-radius: 14px; margin-bottom: 16px; overflow: hidden; }
section h2 { margin: 0; padding: 12px 20px; font-size: 13px; font-weight: 600; color: var(--muted); border-bottom: 1px solid var(--line); }
.svc { padding: 14px 20px; border-top: 1px solid var(--line); }
section h2 + .svc { border-top: 0; }
.row { display: flex; align-items: center; gap: 10px; }
.row b { font-weight: 600; }
.ms { color: var(--muted); font-size: 12.5px; font-variant-numeric: tabular-nums; }
.st { margin-inline-start: auto; display: inline-flex; align-items: center; gap: 5px; font-size: 13px; font-weight: 600; }
.st svg { width: 15px; height: 15px; }
.st.operational { color: var(--ok); } .st.degraded { color: var(--warn); } .st.down { color: var(--err); }
.bars { display: flex; gap: 2px; height: 30px; margin-top: 10px; }
.b { position: relative; flex: 1; min-width: 2px; border-radius: 2px; background: var(--ok); outline: none; }
.b.degraded { background: var(--warn); } .b.partial { background: color-mix(in srgb, var(--err) 60%, var(--warn)); } .b.down { background: var(--err); } .b.none { background: var(--none); }
.b em { display: none; position: absolute; bottom: calc(100% + 8px); left: 50%; transform: translateX(-50%); z-index: 3; padding: 7px 10px; border-radius: 8px; background: var(--text); color: var(--bg); font: 500 12px/1.4 system-ui, sans-serif; font-style: normal; white-space: nowrap; pointer-events: none; }
.b em b { display: block; font-weight: 700; }
.b:hover em, .b:focus em { display: block; }
.b:first-child em { left: 0; transform: none; } .b:last-child em { left: auto; right: 0; transform: none; }
.legend { display: flex; justify-content: space-between; margin-top: 6px; color: var(--muted); font-size: 12px; }
footer { margin-top: 28px; color: var(--muted); font-size: 12.5px; text-align: center; }
@media (max-width: 560px) {
  .wrap { padding: 24px 14px 48px; }
  .bars { height: 26px; gap: 1px; }
  .bars .b:nth-child(-n+60) { display: none; }
  .legend .full { display: none; } .legend .short { display: inline; }
}
.legend .short { display: none; }
</style>
</head>
<body>
<div class="wrap">
<header><img src="https://robtic.org/favicon.ico" alt=""><b>RobTic Status</b><a href="https://robtic.org/">robtic.org →</a></header>
<div class="headline ${tone}"><span class="dot">${icon(tone)}</span><div><h1>${esc(HEADLINE[head])}</h1><small>Checked every 5 minutes · last check ${esc(updated)}</small></div></div>
${[...groups.entries()].map(([group, list]) => `<section><h2>${esc(group)}</h2>${list.map((s) => {
        const b = data.bars[s.id];
        return `<div class="svc"><div class="row"><b>${esc(s.name)}</b>${s.ms != null ? `<span class="ms">${s.ms} ms</span>` : ''}<span class="st ${esc(s.status)}">${icon(s.status)}${esc(LABEL[s.status] ?? s.status)}</span></div>${b ? `<div class="bars" role="img" aria-label="${esc(s.name)} uptime, last 90 days${b.pct != null ? `: ${b.pct.toFixed(2)}%` : ''}">${b.bars.map(bar).join('')}</div><div class="legend"><span><span class="full">90 days ago</span><span class="short">30 days ago</span></span><span>${b.pct != null ? `${b.pct.toFixed(2)}% uptime` : 'No data yet'}</span><span>Today</span></div>` : ''}</div>`;
    }).join('')}</section>`).join('\n')}
<footer>RobTic Status runs outside Robtic’s servers, so it keeps working during an outage.</footer>
</div>
</body>
</html>`;
}
