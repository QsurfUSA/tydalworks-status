/* TydalWorks Status: reads data/state.json (written every 5 minutes by check.mjs) and data/incidents.json. */
(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (iso) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  const ago = (iso) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };
  const dur = (a, b) => { const m = Math.max(1, Math.round((Date.parse(b ?? new Date().toISOString()) - Date.parse(a)) / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
  const LABEL = { up: 'Working', slow: 'Slow', down: 'Down' };
  $('yr').textContent = new Date().getFullYear();

  // Company name and support email from the one place they're edited (TydalWorks Desk).
  fetch('https://desk.tydalworks.com/company.json').then((r) => r.json()).then((c) => {
    if (c?.name) $('co').textContent = c.name;
    if (c?.emails?.support) { $('support').href = 'mailto:' + c.emails.support; }
  }).catch(() => undefined);

  function days90() {
    const out = [];
    for (let i = 89; i >= 0; i--) out.push(new Date(Date.now() - i * 86400000).toISOString().slice(0, 10));
    return out;
  }

  function render(state, inc) {
    const comps = state.components ?? [];
    const active = (inc.incidents ?? []).filter((i) => i.status !== 'resolved');
    const worst = comps.some((c) => c.status === 'down') || active.some((i) => i.impact === 'major') ? 'down' : comps.some((c) => c.status === 'slow') || active.length ? 'slow' : 'up';
    const o = $('overall');
    o.className = 'overall ' + worst;
    $('overall-text').textContent = worst === 'up' ? 'All systems working' : worst === 'down' ? 'Some services are down' : 'Some services are having problems';

    $('active').innerHTML = active.map(incHtml).join('');

    const groups = [...new Set(comps.map((c) => c.group))];
    const ds = days90();
    $('groups').innerHTML = groups.map((g) => `<div class="card"><h3>${esc(g)}</h3>${comps.filter((c) => c.group === g).map((c) => {
      let total = 0, bad = 0;
      const bars = ds.map((d) => {
        const v = c.days?.[d];
        if (!v) return '<i title="' + d + ': no data"></i>';
        total += v[0]; bad += v[1];
        const pct = 100 * (1 - v[1] / v[0]);
        const cls = v[1] === 0 ? 'up' : pct >= 99 ? 'slow' : 'down';
        return `<i class="${cls}" title="${d}: ${pct.toFixed(2)}% up"></i>`;
      }).join('');
      const up = total ? (100 * (1 - bad / total)).toFixed(2) + '% up over 90 days' : 'No data yet';
      const note = c.status === 'down' ? ` · down for ${dur(c.since)}${c.why ? ' (' + esc(c.why) + ')' : ''}` : c.status === 'slow' ? ` · ${(c.ms / 1000).toFixed(1)} s to answer` : '';
      return `<div class="comp" data-id="${esc(c.id)}"><div class="row"><span class="name">${esc(c.name)}</span><span class="pill ${c.status}">${LABEL[c.status]}</span></div>
        <div class="bars" role="img" aria-label="${esc(c.name)}: ${up}">${bars}</div>
        <div class="scale"><span>90 days ago</span><span>Today</span></div><div class="uptime">${up}${note}</div></div>`;
    }).join('')}</div>`).join('');

    // History: resolved incidents written by us, and outages the checks found on their own (last 14 days).
    const since = Date.now() - 14 * 86400000;
    const resolved = (inc.incidents ?? []).filter((i) => i.status === 'resolved' && Date.parse(i.resolved ?? i.started) > since);
    const outages = (state.outages ?? []).filter((x) => x.end && Date.parse(x.end) > since).reverse(); // ongoing ones show on the service
    const parts = [...resolved.map(incHtml), ...outages.map((x) => `<div class="inc resolved"><h3>${esc(x.name)} was down</h3><div class="muted small">${fmt(x.start)} to ${fmt(x.end)} · ${dur(x.start, x.end)} · found by our checks${x.why ? ' (' + esc(x.why) + ')' : ''}</div></div>`)];
    $('history').innerHTML = parts.length ? parts.join('') : '<p class="muted">No incidents in the last 14 days.</p>';
    $('updated').textContent = `Checked every 5 minutes. Last check ${ago(state.updated)} (${fmt(state.updated)}).`;
  }

  function incHtml(i) {
    const ups = [...(i.updates ?? [])].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    return `<div class="inc ${i.status === 'resolved' ? 'resolved' : esc(i.impact)}"><h3>${esc(i.title)}</h3>
      <div class="muted small">${fmt(i.started)}${i.resolved ? ' to ' + fmt(i.resolved) : ''}</div>
      ${ups.map((u) => `<p class="upd"><b>${esc(u.status)}</b> · <span class="muted small">${fmt(u.at)}</span><br>${esc(u.text)}</p>`).join('')}</div>`;
  }

  async function load() {
    try {
      const [s, i] = await Promise.all(['data/state.json', 'data/incidents.json'].map((p) => fetch(p + '?t=' + Date.now()).then((r) => (r.ok ? r.json() : {}))));
      if (s.components) render(s, i); else $('overall-text').textContent = 'No checks yet.';
    } catch { $('overall-text').textContent = 'Couldn’t load the status. Try again in a minute.'; }
  }
  load();
  setInterval(load, 60000);
})();
