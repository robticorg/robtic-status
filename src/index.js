import { combine, dayOf, overall, SERVICES, SLOW_MS, uptimeBars, uptimePct } from './core.js';
import { renderPage } from './page.js';

// RobTic Status, a Cloudflare Worker (status.robtic.org).
//   scheduled (every 5 min): check every service, store the result in D1, alert Discord when a state changes.
//   GET /            the public page          GET /api/status   the same as JSON
//
// Bindings: DB (D1). Secrets: HEALTH_URL (admin.robtic.org/api/status/health), STATUS_TOKEN (its bearer token),
// ACCESS_CLIENT_ID / ACCESS_CLIENT_SECRET (Cloudflare Access service token for that path), DISCORD_WEBHOOK (optional).

const TIMEOUT_MS = 10_000;

async function checkUrl(url) {
    const start = Date.now();
    try {
        const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'user-agent': 'RobTicStatus/1.0 (+https://status.robtic.org)' }, cf: { cacheTtl: 0 } });
        const ms = Date.now() - start;
        const ok = res.status < 400;
        return { status: !ok ? 'down' : ms > SLOW_MS ? 'degraded' : 'operational', ms };
    } catch {
        return { status: 'down', ms: null };
    }
}

async function readInternal(env) {
    if (!env.HEALTH_URL || !env.STATUS_TOKEN) return { ok: null, map: null };
    try {
        const headers = { authorization: `Bearer ${env.STATUS_TOKEN}`, 'user-agent': 'RobTicStatus/1.0' };
        if (env.ACCESS_CLIENT_ID && env.ACCESS_CLIENT_SECRET) {
            headers['CF-Access-Client-Id'] = env.ACCESS_CLIENT_ID;
            headers['CF-Access-Client-Secret'] = env.ACCESS_CLIENT_SECRET;
        }
        const res = await fetch(env.HEALTH_URL, { headers, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!res.ok) return { ok: false, map: null };
        const body = await res.json();
        const map = {};
        for (const s of body.services ?? []) if (s && typeof s.id === 'string') map[s.id] = s.status;
        return { ok: true, map };
    } catch {
        return { ok: false, map: null };
    }
}

async function alert(env, changes) {
    if (!env.DISCORD_WEBHOOK || !changes.length) return;
    const lines = changes.map((c) => `${c.to === 'operational' ? '🟢' : c.to === 'degraded' ? '🟡' : '🔴'} **${c.name}**: ${c.from} → ${c.to}`);
    await fetch(env.DISCORD_WEBHOOK, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'RobTic Status', content: `${lines.join('\n')}\nhttps://status.robtic.org`, allowed_mentions: { parse: [] } }),
    }).catch(() => null);
}

export async function runChecks(env, now = Date.now()) {
    const external = {};
    await Promise.all(SERVICES.filter((s) => s.url).map(async (s) => { external[s.id] = await checkUrl(s.url); }));
    const internal = await readInternal(env);
    const results = combine(external, internal.map, internal.ok);
    const day = dayOf(now);
    const prev = new Map(((await env.DB.prepare('SELECT service, status FROM state').all()).results ?? []).map((r) => [r.service, r.status]));
    const stmts = [];
    const changes = [];
    for (const r of results) {
        stmts.push(env.DB.prepare('INSERT INTO checks (ts, service, status, ms) VALUES (?, ?, ?, ?)').bind(now, r.id, r.status, r.ms));
        const col = r.status === 'operational' ? 'ok' : r.status;
        stmts.push(env.DB.prepare(`INSERT INTO daily (day, service, ${col}) VALUES (?, ?, 1) ON CONFLICT (day, service) DO UPDATE SET ${col} = ${col} + 1`).bind(day, r.id));
        const was = prev.get(r.id);
        if (was !== r.status) {
            stmts.push(env.DB.prepare('INSERT INTO state (service, status, since) VALUES (?, ?, ?) ON CONFLICT (service) DO UPDATE SET status = excluded.status, since = excluded.since').bind(r.id, r.status, now));
            if (was) changes.push({ name: r.name, from: was, to: r.status });
        }
    }
    stmts.push(env.DB.prepare('DELETE FROM checks WHERE ts < ?').bind(now - 2 * 86_400_000));
    stmts.push(env.DB.prepare('DELETE FROM daily WHERE day < ?').bind(dayOf(now - 91 * 86_400_000)));
    await env.DB.batch(stmts);
    await alert(env, changes);
    return results;
}

async function snapshot(env) {
    const lastTs = (await env.DB.prepare('SELECT MAX(ts) AS ts FROM checks').first())?.ts ?? 0;
    const latest = lastTs ? (await env.DB.prepare('SELECT service, status, ms FROM checks WHERE ts = ?').bind(lastTs).all()).results ?? [] : [];
    const byId = new Map(latest.map((r) => [r.service, r]));
    const services = SERVICES.filter((s) => byId.has(s.id)).map((s) => ({ id: s.id, name: s.name, group: s.group, status: byId.get(s.id).status, ms: byId.get(s.id).ms }));
    const today = dayOf(Date.now());
    const rows = (await env.DB.prepare('SELECT day, service, ok, degraded, down FROM daily WHERE day >= ?').bind(dayOf(Date.now() - 90 * 86_400_000)).all()).results ?? [];
    const bars = {};
    for (const s of services) {
        const b = uptimeBars(rows.filter((r) => r.service === s.id), today, 90);
        bars[s.id] = { bars: b, pct: uptimePct(b) };
    }
    return { services, bars, updated: lastTs, headline: services.length ? overall(services) : 'operational' };
}

export default {
    async scheduled(_event, env, ctx) {
        ctx.waitUntil(runChecks(env));
    },
    async fetch(req, env) {
        const url = new URL(req.url);
        if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
        if (url.pathname === '/api/status') {
            const s = await snapshot(env);
            return Response.json({ updated: s.updated, headline: s.headline, services: s.services.map((x) => ({ ...x, uptime90: s.bars[x.id]?.pct ?? null })) }, { headers: { 'cache-control': 'public, max-age=60', 'access-control-allow-origin': '*' } });
        }
        if (url.pathname !== '/') return new Response('Not found', { status: 404 });
        return new Response(renderPage(await snapshot(env)), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=60', 'x-content-type-options': 'nosniff' } });
    },
};
