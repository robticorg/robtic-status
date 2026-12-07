import { describe, expect, test } from 'bun:test';
import { combine, overall, uptimeBars, worst, SERVICES } from '../src/core.js';
import { renderPage } from '../src/page.js';

describe('status', () => {
    test('worst of several answers wins', () => {
        expect(worst(['operational', 'degraded'])).toBe('degraded');
        expect(worst(['operational', 'down', 'degraded'])).toBe('down');
        expect(worst([])).toBe('operational');
    });
    test('a service is checked from outside and/or from the server summary', () => {
        const ext = { website: { status: 'operational', ms: 120 } };
        const internal = { website: 'operational', ticket: 'down' };
        const r = combine(ext, internal, true);
        expect(r.find((s) => s.id === 'website')).toMatchObject({ status: 'operational', ms: 120 });
        expect(r.find((s) => s.id === 'ticket')?.status).toBe('down');
    });
    test('server summary unreachable: server-only services are down, websites keep their own check', () => {
        const r = combine({ website: { status: 'operational', ms: 90 } }, null, false);
        expect(r.find((s) => s.id === 'website')?.status).toBe('operational');
        expect(r.find((s) => s.id === 'ticket')?.status).toBe('down');
    });
    test('overall headline', () => {
        expect(overall([{ status: 'operational' }, { status: 'operational' }])).toBe('operational');
        expect(overall([{ status: 'operational' }, { status: 'down' }])).toBe('partial');
        expect(overall([{ status: 'down' }, { status: 'down' }])).toBe('major');
    });
    test('90 uptime bars, today last; days with no data are empty, not green', () => {
        const today = '2026-12-07';
        const bars = uptimeBars([{ day: today, ok: 287, degraded: 1, down: 0 }], today, 90);
        expect(bars.length).toBe(90);
        expect(bars[89]).toMatchObject({ day: today, level: 'degraded' });
        expect(bars[0]?.level).toBe('none');
        expect(Math.round(bars[89].pct * 10) / 10).toBe(99.8); // (287 + 0.5) / 288
    });
    test('every service has a name and group; the page escapes text and shows the headline', () => {
        for (const s of SERVICES) expect(s.name && s.group).toBeTruthy();
        const html = renderPage({ services: [{ id: 'website', name: 'Web<site>', group: 'Website', status: 'operational', ms: 100 }], bars: {}, updated: 0, headline: 'operational' });
        expect(html).toContain('All systems operational');
        expect(html).toContain('Web&lt;site&gt;');
        expect(html).not.toContain('Web<site>');
    });
});

test('server summary not set up yet: server-only services are left out, not shown as down', () => {
    const r = combine({ website: { status: 'operational', ms: 90 } }, null, null);
    expect(r.map((s) => s.id)).toEqual(['website']);
});
