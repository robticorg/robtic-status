// RobTic Status: what is checked and how answers combine. Pure functions (no Cloudflare APIs), tested in test/.
//
// Each public service is checked from outside (its website answering, when it has one) and/or from the server's own
// summary (admin.robtic.org/api/status/health: the state of what has no public address, like the Discord bots).
// The worst answer wins. If the server summary can't be reached, services known only from it count as down.

/** @typedef {'operational' | 'degraded' | 'down'} Status */

/**
 * The public services, in the order the page shows them. `url`: checked from outside (any 2xx/3xx is fine);
 * `internal`: also read from the server summary under this id.
 */
export const SERVICES = [
    { id: 'website', name: 'Website', group: 'Website', url: 'https://robtic.org/', internal: true },
    { id: 'docs', name: 'Docs', group: 'Website', url: 'https://docs.robtic.org/', internal: false },
    { id: 'auth', name: 'Sign-in', group: 'Account', url: 'https://auth.robtic.org/.well-known/openid-configuration', internal: true },
    { id: 'payment', name: 'Payments', group: 'Account', url: null, internal: true },
    { id: 'dashboard', name: 'Discord dashboard', group: 'Discord', url: 'https://robtic.org/discord/api/main/me', internal: true },
    { id: 'system', name: 'Robtic System', group: 'Discord bots', url: null, internal: true },
    { id: 'staff', name: 'Robtic Staff', group: 'Discord bots', url: null, internal: true },
    { id: 'ticket', name: 'Robtic Ticket', group: 'Discord bots', url: null, internal: true },
    { id: 'guard', name: 'Robtic Guard', group: 'Discord bots', url: null, internal: true },
    { id: 'automod', name: 'AutoMod', group: 'Discord bots', url: null, internal: true },
    { id: 'hosting', name: 'Hosting panel', group: 'Hosting', url: null, internal: true },
    { id: 'minecraft', name: 'Minecraft', group: 'Hosting', url: null, internal: true },
];

const RANK = { operational: 0, degraded: 1, down: 2 };

/** @param {Status[]} list */
export function worst(list) {
    return list.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), /** @type {Status} */ ('operational'));
}

/** A response time above this counts as degraded. */
export const SLOW_MS = 5000;

/**
 * @param {Record<string, { status: Status, ms: number | null }>} external  results of the outside checks
 * @param {Record<string, Status> | null} internal  the server summary by service id (null: couldn't be read)
 * @param {boolean | null} internalOk  whether the summary was read (null: not set up)
 */
export function combine(external, internal, internalOk) {
    const out = [];
    for (const s of SERVICES) {
        const answers = [];
        const ext = external[s.id];
        if (ext) answers.push(ext.status);
        // internalOk null: the summary isn't set up (no HEALTH_URL yet): use only the outside checks.
        if (s.internal && internalOk !== null) {
            if (internalOk && internal && internal[s.id]) answers.push(internal[s.id]);
            // Not in the summary while it was read: nothing on the server for it (skip); summary unreachable: down
            // only for services nothing else checks.
            else if (!internalOk && !ext) answers.push('down');
        }
        if (!answers.length) continue;
        out.push({ id: s.id, name: s.name, group: s.group, status: worst(answers), ms: ext?.ms ?? null });
    }
    return out;
}

/** @param {{ status: Status }[]} services */
export function overall(services) {
    const down = services.filter((s) => s.status !== 'operational').length;
    return down === 0 ? 'operational' : down === services.length && services.every((s) => s.status === 'down') ? 'major' : 'partial';
}

/** UTC day (YYYY-MM-DD) of a time. */
export const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);

/**
 * The uptime bars (oldest first, today last). A day with no checks is 'none' (grey), never assumed fine.
 * @param {{ day: string, ok: number, degraded: number, down: number }[]} rows
 */
export function uptimeBars(rows, today, days = 90) {
    const byDay = new Map(rows.map((r) => [r.day, r]));
    const end = Date.parse(`${today}T00:00:00Z`);
    const bars = [];
    for (let i = days - 1; i >= 0; i--) {
        const day = dayOf(end - i * 86_400_000);
        const r = byDay.get(day);
        const total = r ? r.ok + r.degraded + r.down : 0;
        const pct = total ? ((r.ok + r.degraded * 0.5) / total) * 100 : null;
        const level = !total ? 'none' : r.down > 0 ? (r.down / total > 0.05 ? 'down' : 'partial') : r.degraded > 0 ? 'degraded' : 'ok';
        bars.push({ day, pct, level, down: r?.down ?? 0, degraded: r?.degraded ?? 0, total });
    }
    return bars;
}

/** Uptime % over the bars that have data. */
export function uptimePct(bars) {
    const withData = bars.filter((b) => b.total);
    if (!withData.length) return null;
    const ok = withData.reduce((n, b) => n + (b.total - b.down - b.degraded * 0.5), 0);
    const total = withData.reduce((n, b) => n + b.total, 0);
    return (ok / total) * 100;
}
