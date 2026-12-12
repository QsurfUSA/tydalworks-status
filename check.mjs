/**
 * Runs the checks in checks.json and writes site/data/state.json for the status page.
 * The previous state comes from the live site (STATE_URL), so nothing is committed on each run.
 * A check fails when the page doesn't answer 200 with the expected text within 15 s; a failure is tried again
 * after 20 s before it counts, so a single blip doesn't show as an outage. Slower than 4 s counts as "slow".
 *
 *   node check.mjs                      (as in the workflow)
 *   STATE_URL= node check.mjs           (start fresh)
 *   CHECKS=test/checks.json node check.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const STATE_URL = process.env.STATE_URL ?? 'https://status.tydalworks.com/data/state.json';
const CHECKS = JSON.parse(readFileSync(process.env.CHECKS ?? 'checks.json', 'utf8'));
const OUT = process.env.OUT ?? 'site/data/state.json';
const DAYS = 90, TIMEOUT = 15_000, SLOW = 4_000, RETRY_AFTER = Number(process.env.RETRY_AFTER ?? 20_000);
const now = new Date();
const day = now.toISOString().slice(0, 10);

async function previous() {
  if (!STATE_URL) return null;
  try {
    const r = await fetch(STATE_URL + '?t=' + now.getTime(), { signal: AbortSignal.timeout(10_000), headers: { 'cache-control': 'no-cache' } });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

async function once(c) {
  const t0 = performance.now();
  try {
    const r = await fetch(c.url, { redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT), headers: { 'user-agent': 'TydalWorks-Status/1 (+https://status.tydalworks.com)', 'cache-control': 'no-cache' } });
    const body = await r.text();
    const ms = Math.round(performance.now() - t0);
    if (r.status !== 200) return { ok: false, ms, why: `HTTP ${r.status}` };
    if (c.expect && !body.includes(c.expect)) return { ok: false, ms, why: 'Unexpected response' };
    return { ok: true, ms };
  } catch (e) {
    return { ok: false, ms: Math.round(performance.now() - t0), why: e?.name === 'TimeoutError' ? 'Timed out' : 'Not reachable' };
  }
}

async function check(c) {
  let r = await once(c);
  if (!r.ok) { await new Promise((res) => setTimeout(res, RETRY_AFTER)); r = await once(c); }
  return r;
}

const prev = (await previous()) ?? {};
const checks = CHECKS.groups.flatMap((g) => g.checks.map((c) => ({ ...c, group: g.name })));
const results = await Promise.all(checks.map(check));
const cutoff = new Date(now.getTime() - DAYS * 86400_000).toISOString().slice(0, 10);

const components = checks.map((c, i) => {
  const r = results[i];
  const old = (prev.components ?? []).find((x) => x.id === c.id);
  const status = !r.ok ? 'down' : r.ms > SLOW ? 'slow' : 'up';
  // Per-day counts [checks, failures] for the 90-day bars.
  const days = Object.fromEntries(Object.entries(old?.days ?? {}).filter(([d]) => d >= cutoff));
  const today = days[day] ?? [0, 0];
  days[day] = [today[0] + 1, today[1] + (r.ok ? 0 : 1)];
  // Response times for the last 24 hours (one point per run).
  const recent = [...(old?.recent ?? []), [now.toISOString(), r.ok ? r.ms : null]].filter(([t]) => Date.parse(t) > now.getTime() - 86400_000);
  const since = old && (old.status === 'down') === (status === 'down') ? old.since : now.toISOString();
  return { id: c.id, name: c.name, group: c.group, status, ms: r.ms, why: r.why ?? null, since, days, recent };
});

// Outages detected automatically (start and end); kept for 90 days.
const outages = (prev.outages ?? []).filter((o) => !o.end || o.end.slice(0, 10) >= cutoff);
for (const c of components) {
  const open = outages.find((o) => o.id === c.id && !o.end);
  if (c.status === 'down' && !open) outages.push({ id: c.id, name: c.name, start: now.toISOString(), end: null, why: c.why });
  if (c.status !== 'down' && open) open.end = now.toISOString();
}

mkdirSync(OUT.replace(/\/[^/]+$/, ''), { recursive: true });
const state = { updated: now.toISOString(), components, outages };
writeFileSync(OUT, JSON.stringify(state));
for (const c of components) console.log(`${c.status.padEnd(4)} ${String(c.ms).padStart(5)} ms  ${c.group} › ${c.name}${c.why ? ' (' + c.why + ')' : ''}`);
