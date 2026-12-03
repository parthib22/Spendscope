'use strict';
/* SpendScope UI — no build step, no external requests. Talks to Rust via Tauri `invoke`. */

// ───────────────────────── helpers ─────────────────────────
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const wait = ms => new Promise(r => setTimeout(r, ms));
const buzz = (n = 8) => { try { navigator.vibrate && navigator.vibrate(n); } catch (_) {} };
const store = {
  get(k, d = null) { try { const v = localStorage.getItem('ss.' + k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem('ss.' + k, JSON.stringify(v)); } catch (_) {} },
  del(k) { try { localStorage.removeItem('ss.' + k); } catch (_) {} },
};

const CAT = {
  'Quick Commerce': '#16a34a', 'Food Delivery': '#f59e0b', 'Eating Out': '#0ea5e9', 'Shopping': '#6366f1', 'Transport': '#14b8a6',
  'Entertainment': '#ec4899', 'Groceries': '#84cc16', 'Tea & Snacks': '#a16207', 'Nightlife': '#8b5cf6', 'Subscriptions': '#06b6d4',
  'Personal Care': '#f43f5e', 'Health': '#ef4444', 'Bills & Utilities': '#64748b', 'Travel': '#3b82f6', 'Rent': '#0e0e10', 'Other': '#a1a1aa',
};
const CAT_ICON = {
  'Quick Commerce': 'M13 2L5 14h6l-1 8 8-12h-6z',
  'Food Delivery': 'M4 8l8-4 8 4v8l-8 4-8-4z M4 8l8 4 8-4 M12 12v8',
  'Eating Out': 'M7 3v8 M4 3v5a3 3 0 0 0 6 0V3 M7 11v10 M17 21V3c-2 1-3 4-3 8h3',
  'Shopping': 'M6 8h12l1 12H5z M9 8a3 3 0 0 1 6 0',
  'Transport': 'M5 4h14v12H5z M5 10h14 M8 20v-4 M16 20v-4',
  'Entertainment': 'M4 5h16v14H4z M8 5v14 M16 5v14 M4 9h4 M4 15h4 M16 9h4 M16 15h4',
  'Groceries': 'M3 9h18l-2 11H5z M8 9l3-5 M16 9l-3-5',
  'Tea & Snacks': 'M5 8h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5z M17 10h2a2 2 0 0 1 0 4h-2 M8 3v2 M12 3v2',
  'Nightlife': 'M20 14A8 8 0 1 1 10 4a6 6 0 0 0 10 10z',
  'Subscriptions': 'M8 5v14l11-7z',
  'Personal Care': 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M20 4L8.1 15.9 M14.5 14.5L20 20 M8.1 8.1L12 12',
  'Health': 'M12 20.5l-7.2-7.4a4.6 4.6 0 0 1 6.5-6.5l.7.7.7-.7a4.6 4.6 0 0 1 6.5 6.5z',
  'Bills & Utilities': 'M9 18h6 M10 21h4 M12 3a6 6 0 0 0-4 10c1 1 1 2 1 3h6c0-1 0-2 1-3a6 6 0 0 0-4-10z',
  'Travel': 'M21 3L3 11l7 3 3 7z',
  'Rent': 'M4 11l8-7 8 7v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z M10 21v-6h4v6',
  'Other': 'M5 12h.01 M12 12h.01 M19 12h.01',
};
const UI_ICON = {
  coin: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 7v10 M9.5 9.5h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4',
  moon: 'M20 14A8 8 0 1 1 10 4a6 6 0 0 0 10 10z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v2 M12 20v2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M2 12h2 M20 12h2 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4',
  bolt: 'M13 2L5 14h6l-1 8 8-12h-6z',
  box: 'M4 8l8-4 8 4v8l-8 4-8-4z M4 8l8 4 8-4 M12 12v8',
  cal: 'M4 6h16v14H4z M4 10h16 M8 3v4 M16 3v4',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6',
  spark: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z',
  x: 'M6 6l12 12 M18 6L6 18',
  send: 'M5 12h14 M13 6l6 6-6 6',
};
const colorOf = c => CAT[c] || CAT.Other;
const svgPath = d => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const catIcon = c => svgPath(CAT_ICON[c] || CAT_ICON.Other);
const ico = n => svgPath(UI_ICON[n]);
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAYS_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const state = {
  csv: null, fileName: '', a: null, insights: null, overrides: {}, chat: [],
  ai: 'idle', aiError: '', tab: 'overview', includeRent: false, dailyMode: 'daily',
  settings: Object.assign({ apiKey: '', model: 'gemini-flash-latest', currency: '₹' }, store.get('settings', {})),
};

const nf = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const money = n => state.settings.currency + nf.format(Math.round(n));
const kfmt = n => n >= 100000 ? (n / 100000).toFixed(1).replace(/\.0$/, '') + 'L' : n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'k' : String(Math.round(n));
const pct = (x, d = 0) => (x * 100).toFixed(d) + '%';
const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const dayLabel = s => { const d = pd(s); return `${DAYS[(d.getDay() + 6) % 7]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`; };
const shortDay = s => { const d = pd(s); return `${MONTHS[d.getMonth()]} ${d.getDate()}`; };
const hourLabel = h => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'AM' : 'PM'}`;
const monthName = s => { const d = pd(s); return `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][d.getMonth()]} ${d.getFullYear()}`; };

function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), ms);
}

function countUp(el, to, { dur = 1400, fmt = money, from = 0 } = {}) {
  const t0 = performance.now();
  const ease = x => x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
  (function tick(now) {
    const p = Math.min(1, (now - t0) / dur);
    el.textContent = fmt(from + (to - from) * ease(p));
    if (p < 1) requestAnimationFrame(tick);
  })(t0);
}
function runCounters(root) {
  $$('[data-count]', root).forEach(el => {
    const to = parseFloat(el.dataset.count); const kind = el.dataset.fmt;
    const fmt = kind === 'int' ? v => nf.format(Math.round(v)) : kind === 'pct' ? v => Math.round(v) + '%' : money;
    countUp(el, to, { fmt, dur: +el.dataset.dur || 1400 });
  });
}

// reveal on scroll
let io;
function observeReveal(root) {
  io && io.disconnect();
  io = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('in'); e.target.classList.add('go'); io.unobserve(e.target); runCounters(e.target); runGrowers(e.target); }
  }), { root: root, threshold: .12 });
  $$('.rv', root).forEach(el => io.observe(el));
}
function runGrowers(root) {
  $$('[data-w]', root).forEach(el => { void el.offsetWidth; requestAnimationFrame(() => { el.style.width = el.dataset.w; }); });
  $$('[data-left]', root).forEach(el => { void el.offsetWidth; requestAnimationFrame(() => { el.style.left = el.dataset.left; }); });
  $$('[data-dash]', root).forEach(el => { void el.offsetWidth; requestAnimationFrame(() => { el.style.strokeDasharray = el.dataset.dash; }); });
}

// ───────────────────────── backend bridge ─────────────────────────
const TAURI = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
const PREVIEW = !TAURI;
async function api(cmd, args) {
  if (TAURI) {
    try { return await TAURI(cmd, args); }
    catch (e) { throw new Error(typeof e === 'string' ? e : (e && e.message) || String(e)); }
  }
  // Browser preview (no Rust): serve bundled data so the UI can be developed/tested in any browser.
  if (cmd === 'analyze_csv') {
    const a = await (await fetch('demo.json')).json();
    const ov = args.overrides || {};
    a.expenses.forEach(e => { if (e.category === 'Other' && ov[e.merchant.toLowerCase()]) e.category = ov[e.merchant.toLowerCase()]; });
    const m = {}; a.expenses.forEach(e => { m[e.category] = m[e.category] || { name: e.category, total: 0, count: 0 }; m[e.category].total += e.amount; m[e.category].count++; });
    a.categories = Object.values(m).map(c => ({ ...c, share: c.total / a.total, avg: c.total / c.count })).sort((x, y) => y.total - x.total);
    a.merchants.forEach(x => { const f = a.expenses.find(e => e.merchant === x.name); if (f) x.category = f.category; });
    return a;
  }
  if (cmd === 'generate_insights') {
    if (!/mock/.test(location.search)) throw new Error('Gemini calls only work inside the Android app. (Add ?mock to the URL to preview with sample insights.)');
    await wait(2600); const pv = await (await fetch('preview-insights.json')).json(); pv.model_used = 'gemini-3.8-flash'; return pv;
  }
  if (cmd === 'list_models') {
    await wait(500);
    return [{ id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', description: '' }, { id: 'gemini-3.8-pro', name: 'Gemini 3.8 Pro', description: '' },
            { id: 'gemini-3.8-flash-lite', name: 'Gemini 3.8 Flash-Lite', description: '' }, { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', description: '' }];
  }
  if (cmd === 'ask_question') {
    if (!/mock/.test(location.search)) throw new Error('Gemini calls only work inside the Android app.');
    await wait(1200); return { text: 'Your priciest day (excluding rent) was Nov 2 at ₹2,961 — almost all of it a single ₹2,170 Zepto order. (Preview answer.)', model_used: 'gemini-3.8-flash' };
  }
  throw new Error('Unknown command ' + cmd);
}

// ───────────────────────── loading data ─────────────────────────
async function loadCsv(text, name) {
  try {
    const a = await api('analyze_csv', { csv: text, overrides: {} });
    state.csv = text; state.fileName = name || 'expenses.csv'; state.a = a;
    state.insights = null; state.overrides = {}; state.chat = []; state.ai = 'idle'; state.aiError = '';
    store.set('csv', text); store.set('name', state.fileName); store.del('insights'); store.del('overrides');
    if (a.skipped_rows && a.skipped_rows.length) toast(`Loaded · ${a.skipped_rows.length} row(s) skipped`);
    showMain(); buzz(15);
    if (state.settings.apiKey) generateInsights(true);
  } catch (e) { toast('⚠️ ' + e.message, 4200); }
}

async function restore() {
  const csv = store.get('csv');
  if (!csv) return false;
  try {
    state.csv = csv; state.fileName = store.get('name', '');
    state.overrides = store.get('overrides', {}) || {};
    state.a = await api('analyze_csv', { csv, overrides: state.overrides });
    state.insights = store.get('insights', null); state.ai = state.insights ? 'done' : 'idle';
    return true;
  } catch (_) { return false; }
}

async function generateInsights(auto = false) {
  if (!state.settings.apiKey) { toast('Add your Gemini API key first'); openSheet(); return; }
  if (state.ai === 'loading') return;
  state.ai = 'loading'; state.aiError = '';
  if (state.tab === 'insights') renderTab('insights');
  try {
    const p = await api('generate_insights', { csv: state.csv, apiKey: state.settings.apiKey, model: state.settings.model, currency: state.settings.currency });
    state.insights = p.insights; state.insights._model = p.model_used || ''; state.overrides = p.overrides || {};
    const switched = noteModel(p.model_used);
    store.set('insights', state.insights); store.set('overrides', state.overrides);
    if (Object.keys(state.overrides).length) state.a = await api('analyze_csv', { csv: state.csv, overrides: state.overrides });
    state.ai = 'done'; buzz([12, 40, 12]);
    if (!switched) toast('✨ AI insights are ready');
  } catch (e) { state.ai = 'error'; state.aiError = e.message; }
  renderTab(state.tab, { keepScroll: true });
}

// ───────────────────────── navigation ─────────────────────────
function showMain() {
  $('#home').classList.add('hidden'); $('#main').classList.remove('hidden');
  $('#preview-banner').classList.toggle('hidden', !PREVIEW);
  setTab('overview', true);
}
function setTab(t, first) {
  state.tab = t;
  const names = ['overview', 'insights', 'patterns', 'ask'];
  $('#nav-pill').style.transform = `translateX(${names.indexOf(t) * 100}%)`;
  $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  names.forEach(n => $('#tab-' + n).classList.toggle('hidden', n !== t));
  renderTab(t);
  if (!first) buzz(6);
}
function titleFor(t) {
  const d = pd(state.a.period.start);
  const month = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][d.getMonth()];
  const T = { overview: [`${month}<i> ${d.getFullYear()}</i>`, ''], insights: ['Insights', 'A Gemini read of your month'], patterns: ['Patterns', 'When and how you spend'], ask: ['Ask', 'Chat with your spends'] }[t];
  return `<h1 class="page-title">${T[0]}</h1>` + (T[1] ? `<p class="page-sub">${T[1]}</p>` : '<div style="height:14px"></div>');
}
function renderTab(t, opts = {}) {
  const root = $('#tab-' + t); const st = root.scrollTop;
  root.innerHTML = titleFor(t) + ({ overview: vOverview, insights: vInsights, patterns: vPatterns, ask: vAsk }[t])();
  if (!opts.keepScroll) { root.classList.remove('enter'); void root.offsetWidth; root.classList.add('enter'); root.scrollTop = 0; } else root.scrollTop = st;
  observeReveal(root);
  ({ overview: wireOverview, insights: wireInsights, patterns: wirePatterns, ask: wireAsk }[t])(root);
}

// ───────────────────────── OVERVIEW ─────────────────────────
function vOverview() {
  const a = state.a, h = a.highlights;
  const fixedPct = a.fixed_total / a.total * 100;
  const nsd = h.no_spend_days;
  const topM = a.merchants.filter(m => m.category !== 'Rent').slice(0, 7);
  const maxM = topM[0] ? topM[0].total : 1;
  const topTx = a.top_expenses.filter(e => e.category !== 'Rent').slice(0, 5);
  let i = 0;
  return `
  <div class="card hero rv" style="--i:${i++}">
    <div class="eyebrow">Total spent · ${a.period.days} days</div>
    <div class="big num" data-count="${a.total}">${money(0)}</div>
    <div class="meta">${nf.format(a.count)} transactions · ${money(a.avg_per_day)} a day</div>
    ${sparkSvg(a)}
    <div class="split"><i style="background:rgba(255,255,255,.32)" data-w="calc(${fixedPct}% - 1.5px)"></i><i style="background:var(--green2)" data-w="calc(${100 - fixedPct}% - 1.5px)"></i></div>
    <div class="legend2"><span>Fixed <b>${money(a.fixed_total)}</b></span><span>Flexible <b>${money(a.flex_total)}</b></span></div>
    <button class="play" data-act="story"><svg viewBox="0 0 24 24"><path d="M6 4l14 8-14 8z"/></svg> Play your month</button>
  </div>

  <div class="grid2">
    ${tile('Flexible / day', a.flex_avg_per_day, 'excluding rent', i++)}
    ${tile('Median purchase', a.median_txn, `${h.small_ticket_count} of ${a.count} under ${money(h.small_ticket_threshold)}`, i++)}
    ${tile('Biggest buy', topTx[0] ? topTx[0].amount : a.max_txn, topTx[0] ? `${esc(topTx[0].merchant)} · ${shortDay(topTx[0].date)}` : '', i++)}
    <div class="tile rv" style="--i:${i++}"><div class="eyebrow">No-spend days</div><div class="v num" data-count="${nsd}" data-fmt="int">0</div><div class="d">${nsd ? `longest streak ${h.longest_no_spend_streak} day${h.longest_no_spend_streak > 1 ? 's' : ''}` : 'every day had a purchase'}</div></div>
  </div>

  <div class="card rv" style="--i:0" id="donut-card">${catCardInner()}</div>

  <div class="card rv" style="--i:0">
    <h3>Day by day</h3><p class="sub">Flexible spend, rent excluded · drag to scrub</p>
    <div class="chips" style="margin-bottom:12px">
      <button class="chip ${state.dailyMode === 'daily' ? 'on' : ''}" data-mode="daily">Daily</button>
      <button class="chip ${state.dailyMode === 'cum' ? 'on' : ''}" data-mode="cum">Cumulative</button>
    </div>
    <div class="readout" id="d-readout"></div>
    <div id="d-chart"></div>
  </div>

  <div class="card rv" style="--i:0">
    <h3>Top merchants</h3><p class="sub">Where your money keeps going back to</p>
    ${topM.map((m, k) => `<div class="mrow"><div class="top"><span><span class="rank">${k + 1}</span>${esc(m.name)}</span><span>${money(m.total)} · ${m.count}×</span></div>
      <div class="track"><i style="--i:${k};background:${colorOf(m.category)}" data-w="${m.total / maxM * 100}%"></i></div></div>`).join('')}
  </div>

  <div class="card rv" style="--i:0">
    <h3>Biggest purchases</h3><p class="sub">Excluding rent</p>
    ${topTx.map(e => `<div class="txn"><div class="dot" style="background:${colorOf(e.category)}1a;color:${colorOf(e.category)}">${catIcon(e.category)}</div>
      <div class="t"><b>${esc(e.merchant)}</b><small>${esc(e.category)} · ${shortDay(e.date)}, ${hourLabel(e.hour)}</small></div><div class="a num">${money(e.amount)}</div></div>`).join('')}
  </div>
  ${a.skipped_rows && a.skipped_rows.length ? `<p class="disc">${a.skipped_rows.length} row(s) couldn't be read and were skipped.</p>` : ''}`;
}
function tile(label, value, desc, i) {
  return `<div class="tile rv" style="--i:${i}"><div class="eyebrow">${label}</div><div class="v num" data-count="${value}">${money(0)}</div><div class="d">${desc}</div></div>`;
}
function sparkSvg(a) {
  const W = 320, H = 60; let c = 0; const pts = a.daily.map(d => (c += d.total));
  const max = pts[pts.length - 1] || 1;
  const xy = pts.map((v, i) => [i / (pts.length - 1 || 1) * W, H - 4 - (v / max) * (H - 10)]);
  const line = xy.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
  return `<svg class="spark go" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <defs><linearGradient id="spg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
    <path class="fadein" d="${line}L${W} ${H}L0 ${H}Z" fill="url(#spg)" stroke="none"/>
    <path class="draw" pathLength="1" d="${line}" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
function catData() {
  const list = state.a.categories.filter(c => state.includeRent || c.name !== 'Rent');
  return { list, tot: list.reduce((s, c) => s + c.total, 0) };
}
function catCardInner() {
  const { list, tot } = catData(); const max = list[0] ? list[0].total : 1; const n = list.reduce((s, c) => s + c.count, 0);
  return `<div class="row"><h3>Where it went</h3><span class="sp"></span>
      <button class="toggle" data-act="rent"><span>Include rent</span><span class="sw ${state.includeRent ? 'on' : ''}"></span></button></div>
    <p class="sub">${money(tot)} across ${n} purchases</p>
    <div class="segbar">${list.map(c => `<i style="background:${colorOf(c.name)}" data-w="calc(${c.total / tot * 100}% - 1.5px)"></i>`).join('')}</div>
    ${list.slice(0, 8).map((c, k) => `<div class="crow"><div class="ic" style="background:${colorOf(c.name)}1a;color:${colorOf(c.name)}">${catIcon(c.name)}</div>
      <div><div class="nm">${esc(c.name)}</div><div class="ct">${c.count} purchase${c.count === 1 ? '' : 's'}</div></div>
      <div><div class="am num">${money(c.total)}</div><div class="pc">${pct(c.total / tot)}</div></div>
      <div class="tr"><i style="--i:${k};background:${colorOf(c.name)}" data-w="${c.total / max * 100}%"></i></div></div>`).join('')}`;
}
function wireOverview(root) {
  root.onclick = e => {
    const act = e.target.closest('[data-act]'); const mode = e.target.closest('[data-mode]');
    if (act && act.dataset.act === 'story') return startStory();
    if (act && act.dataset.act === 'rent') { state.includeRent = !state.includeRent; const c = $('#donut-card'); c.innerHTML = catCardInner(); runGrowers(c); buzz(); return; }
    if (mode) { state.dailyMode = mode.dataset.mode; $$('[data-mode]', root).forEach(c => c.classList.toggle('on', c === mode)); drawDaily(); buzz(); }
  };
  drawDaily();
}

function drawDaily() {
  const a = state.a, box = $('#d-chart'), ro = $('#d-readout'); if (!box) return;
  const W = 340, H = 170, pl = 6, pr = 6, pt = 10, pb = 22;
  const days = a.daily; const n = days.length;
  const flex = days.map(d => d.flex); let c = 0; const cum = flex.map(v => (c += v));
  const vals = state.dailyMode === 'daily' ? flex : cum; const max = Math.max(...vals) * 1.08 || 1;
  const bw = (W - pl - pr) / n; const x = i => pl + i * bw; const y = v => pt + (H - pt - pb) * (1 - v / max);
  const avg = a.flex_total / n;
  let body = '';
  if (state.dailyMode === 'daily') {
    body = days.map((d, i) => `<rect class="bar-d" data-i="${i}" style="--i:${i}" x="${x(i) + 1}" y="${y(d.flex)}" width="${Math.max(2, bw - 2.5)}" height="${Math.max(0, H - pb - y(d.flex))}" rx="${Math.min(4, bw / 2.4)}" fill="#0e0e10" opacity="${d.flex ? 1 : 0}"/>
      ${d.count === 0 ? `<circle cx="${x(i) + bw / 2}" cy="${H - pb - 3}" r="2.5" fill="#16a34a"/>` : ''}`).join('');
    body += `<line x1="${pl}" x2="${W - pr}" y1="${y(avg)}" y2="${y(avg)}" stroke="#f59e0b" stroke-dasharray="4 4" stroke-width="1.2"/><text class="axis" x="${W - pr}" y="${y(avg) - 4}" text-anchor="end" fill="#b45309">avg ${money(avg)}</text>`;
  } else {
    const pts = cum.map((v, i) => [x(i) + bw / 2, y(v)]);
    const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
    body = `<path class="fadein" d="${line}L${pts[n - 1][0]} ${H - pb}L${pts[0][0]} ${H - pb}Z" fill="url(#ag1)"/><path class="draw" pathLength="1" d="${line}" fill="none" stroke="#0e0e10" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  const ticks = [0, 7, 14, 21, 28].filter(i => i < n).map(i => `<text class="axis" x="${x(i) + bw / 2}" y="${H - 5}" text-anchor="middle">${shortDay(days[i].date)}</text>`).join('');
  box.innerHTML = `<svg class="chart" id="d-svg" viewBox="0 0 ${W} ${H}"><defs>
    <linearGradient id="ag1" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#0e0e10" stop-opacity=".16"/><stop offset="1" stop-color="#0e0e10" stop-opacity="0"/></linearGradient></defs>
    <line x1="${pl}" x2="${W - pr}" y1="${H - pb}" y2="${H - pb}" stroke="#e4e4e7"/>${body}${ticks}<line id="d-cur" y1="${pt}" y2="${H - pb}" stroke="#0e0e10" stroke-opacity=".3" visibility="hidden"/></svg>`;
  const svg = $('#d-svg');
  if (box.closest('.rv.in')) requestAnimationFrame(() => requestAnimationFrame(() => svg.classList.add('go')));
  const show = i => {
    const d = days[i];
    ro.innerHTML = `<b class="num">${money(state.dailyMode === 'daily' ? d.flex : cum[i])}</b><span>${dayLabel(d.date)} · ${d.count} purchase${d.count === 1 ? '' : 's'}${state.dailyMode === 'cum' ? ' · running total' : ''}${d.count === 0 ? ' · no-spend day' : ''}</span>`;
    const cur = $('#d-cur'); cur.setAttribute('x1', x(i) + bw / 2); cur.setAttribute('x2', x(i) + bw / 2); cur.setAttribute('visibility', 'visible');
    $$('#d-svg .bar-d').forEach(r => r.setAttribute('fill', +r.dataset.i === i ? '#16a34a' : '#0e0e10'));
  };
  let peak = vals.indexOf(Math.max(...vals)); if (state.dailyMode === 'cum') peak = n - 1; setTimeout(() => show(peak), 0);
  let last = -1;
  const move = ev => {
    const r = svg.getBoundingClientRect(); const px = (ev.clientX - r.left) / r.width * W;
    const i = Math.max(0, Math.min(n - 1, Math.floor((px - pl) / bw))); if (i !== last) { last = i; show(i); buzz(3); }
  };
  svg.addEventListener('pointerdown', ev => { svg.setPointerCapture(ev.pointerId); move(ev); });
  svg.addEventListener('pointermove', ev => { if (ev.buttons || ev.pointerType === 'touch') move(ev); });
}

// ───────────────────────── INSIGHTS ─────────────────────────
function vInsights() {
  if (state.ai === 'loading') return `<div class="card thinking"><div class="orbit"><i></i><i></i><i></i></div><h3>Gemini is reading your month…</h3><p id="think-msg">Reading ${state.a.count} transactions</p>
    <div style="width:100%"><div class="skeleton"></div><div class="skeleton" style="width:80%"></div><div class="skeleton" style="width:60%"></div></div></div>`;
  if (state.ai === 'error') return `<div class="card err"><b>Couldn't get insights</b><p class="sub" style="margin:6px 0 14px;color:#ffb3b3">${esc(state.aiError)}</p>
      <button class="primary" data-act="gen">Try again</button> <button class="ghost" style="margin:0 0 0 6px" data-act="settings">Settings</button></div>`;
  const I = state.insights;
  if (!I) return `<div class="card cta rv"><div class="sparkle">${ico('spark')}</div><h2>Let Gemini decode your spending</h2>
      <p>Get a personality read, a habits score, savings ideas, a budget and a forecast — all from your ${state.a.count} transactions.</p>
      <button class="primary block" data-act="gen">${state.settings.apiKey ? 'Generate AI insights' : 'Add API key to start'}</button></div>`;
  let i = 0; const sc = Math.max(0, Math.min(100, I.health_score || 0));
  const scol = sc < 40 ? '#e5484d' : sc < 70 ? '#f59e0b' : '#16a34a';
  const R = 52, C = 2 * Math.PI * R; const totalSave = (I.savings || []).reduce((s, x) => s + (x.monthly_saving || 0), 0);
  const bmax = Math.max(1, ...(I.budget || []).map(b => Math.max(b.current, b.suggested)));
  return `
  <div class="rv" style="--i:${i++}"><div class="eyebrow">AI read of your month</div><div class="headline">${esc(I.headline)}</div><p class="lead">${esc(I.summary)}</p></div>
  ${I.archetype && I.archetype.title ? `<div class="card arch rv" style="--i:${i++}"><div class="em">${esc(I.archetype.emoji || '🧠')}</div><div><div class="eyebrow">Your spender type</div><h3>${esc(I.archetype.title)}</h3><p>${esc(I.archetype.description)}</p></div></div>` : ''}
  <div class="card rv" style="--i:${i++}"><div class="score"><div class="ring"><svg viewBox="0 0 120 120"><circle class="bgc" cx="60" cy="60" r="${R}"/><circle class="fg" cx="60" cy="60" r="${R}" stroke="${scol}" data-dash="${sc / 100 * C} ${C}"/></svg><div class="mid num" data-count="${sc}" data-fmt="int" style="color:${scol}">0</div></div>
    <div><div class="eyebrow">Habits score</div><h3 style="margin:4px 0">${sc >= 70 ? 'Looking healthy' : sc >= 40 ? 'Room to improve' : 'Needs attention'}</h3><p class="sub" style="margin:0">${esc(I.health_reason)}</p></div></div></div>
  <div class="section-title">What stood out</div>
  ${(I.insights || []).map(x => `<div class="ins ${esc(['good', 'warn', 'info'].includes(x.severity) ? x.severity : 'info')} rv" style="--i:${i++ % 4}"><div class="e">${esc(x.emoji || '💡')}</div><div><h4>${esc(x.title)}</h4><p>${esc(x.body)}</p></div><div class="m">${esc(x.metric)}</div></div>`).join('')}
  ${(I.savings || []).length ? `<div class="card rv" style="--i:0;margin-top:14px"><div class="eyebrow">Savings potential</div><p class="save-total"><span class="num" data-count="${totalSave}">${money(0)}</span><small> /month</small></p>
    ${I.savings.map(s => `<div class="save"><div style="flex:1"><h4>${esc(s.title)}</h4><p>${esc(s.body)}</p></div><div class="amt">+${money(s.monthly_saving)}</div></div>`).join('')}</div>` : ''}
  ${(I.budget || []).length ? `<div class="card rv" style="--i:0"><h3>Suggested budget</h3><p class="sub">Bar = this month · white marker = suggested</p>
    ${I.budget.map(b => `<div class="bud"><div class="top"><span>${esc(b.category)}</span><small>${money(b.current)} → <b style="color:var(--ink)">${money(b.suggested)}</b></small></div>
      <div class="tr"><i style="background:${colorOf(b.category)}" data-w="${b.current / bmax * 100}%"></i><u data-left="${b.suggested / bmax * 100}%"></u></div><div class="why">${esc(b.reason)}</div></div>`).join('')}</div>` : ''}
  ${I.next_month_estimate ? `<div class="card rv" style="--i:0"><div class="eyebrow">Next month forecast</div><p class="save-total num" data-count="${I.next_month_estimate}" style="margin:4px 0">${money(0)}</p><p class="sub" style="margin:0">${esc(I.forecast_note)}</p></div>` : ''}
  ${(I.fun_facts || []).length ? `<div class="card rv" style="--i:0"><h3>Fun facts</h3><p class="sub">Swipe →</p><div class="facts">${I.fun_facts.map(f => `<div class="fact">${esc(f)}</div>`).join('')}</div></div>` : ''}
  ${I.challenge && I.challenge.title ? `<div class="card challenge rv" style="--i:0"><div class="eyebrow">30-day challenge</div><h3>${esc(I.challenge.title)}</h3><p>${esc(I.challenge.body)}</p></div>` : ''}
  <p class="disc">AI-generated${I._model ? ' by ' + esc(I._model) : ''} from your data — double-check anything important.</p>
  <div style="text-align:center"><button class="ghost" data-act="gen">↻ Regenerate</button></div>`;
}
function wireInsights(root) {
  root.onclick = e => {
    const act = e.target.closest('[data-act]'); if (!act) return;
    if (act.dataset.act === 'gen') generateInsights(); if (act.dataset.act === 'settings') openSheet();
  };
  if (state.ai === 'loading') {
    const msgs = [`Reading ${state.a.count} transactions`, 'Spotting patterns', 'Weighing the late-night orders', 'Judging your chai habit (kindly)', 'Drafting a budget', 'Almost there'];
    let k = 0; clearInterval(wireInsights._t);
    wireInsights._t = setInterval(() => { const el = $('#think-msg'); if (!el) return clearInterval(wireInsights._t); k = (k + 1) % msgs.length; el.style.opacity = 0; setTimeout(() => { el.textContent = msgs[k] + '…'; el.style.opacity = 1; }, 250); }, 1800);
  }
}

// ───────────────────────── PATTERNS ─────────────────────────
function vPatterns() {
  const a = state.a, h = a.highlights; let i = 0;
  const flexTotal = a.flex_total || 1;
  const wkMax = Math.max(...a.weekday_totals);
  const wmax = Math.max(...a.weeks.map(w => w.flex)) || 1;
  const ratio = h.weekend_flex_per_day / (h.weekday_flex_per_day || 1);
  const qcShare = h.quick_commerce_total / flexTotal;
  return `
  <div class="card rv" style="--i:${i++}"><h3>Your spending clock</h3><p class="sub">When in the day the money leaves · midnight at the top</p>
    <div class="clock" id="clock"></div></div>

  <div class="card rv" style="--i:0"><h3>Week × hour heatmap</h3><p class="sub">Brighter = more spent · tap a cell</p>
    <div class="readout" id="h-readout" style="min-height:34px"><span>Tap a cell to see the amount</span></div>
    <div class="heat" id="heat"></div>
    <div class="heat-x"><span>12a</span><span>6a</span><span>12p</span><span>6p</span></div></div>

  <div class="card rv" style="--i:0"><h3>Busiest weekdays</h3><p class="sub">Total flexible spend by weekday</p>
    <svg class="chart" id="wk" viewBox="0 0 340 130">${a.weekday_totals.map((v, k) => {
      const bh = v / wkMax * 86, bx = 8 + k * 47; const hot = v === wkMax;
      return `<rect class="bar-d" style="--i:${k * 3}" x="${bx}" y="${100 - bh}" width="34" height="${bh}" rx="9" fill="${hot ? '#0e0e10' : '#d9d9dd'}"/>
        <text class="axis" x="${bx + 17}" y="118" text-anchor="middle" ${hot ? 'fill="#0e0e10" font-weight="700"' : ''}>${DAYS[k]}</text><text class="axis" x="${bx + 17}" y="${94 - bh}" text-anchor="middle" fill="${hot ? '#0e0e10' : '#85858c'}">${kfmt(v)}</text>`;
    }).join('')}</svg></div>

  <div class="card rv" style="--i:0"><h3>Week by week</h3><p class="sub">Flexible spend per 7-day block</p>
    ${a.weeks.map((w, k) => {
      const partial = k === a.weeks.length - 1 && a.period.days % 7 !== 0; const prev = k > 0 ? a.weeks[k - 1].flex : null;
      const d = prev && !partial ? (w.flex - prev) / prev : null;
      return `<div class="mrow"><div class="top"><span>${esc(w.label)}${partial ? ' <small style="color:var(--dim)">(partial)</small>' : ''}${d != null ? `<span class="delta ${d > 0 ? 'up' : 'dn'}">${d > 0 ? '▲' : '▼'} ${Math.abs(Math.round(d * 100))}%</span>` : ''}</span><span>${money(w.flex)}</span></div>
      <div class="track"><i style="--i:${k};background:var(--black)" data-w="${w.flex / wmax * 100}%"></i></div></div>`;
    }).join('')}</div>

  <div class="section-title">Habits, measured</div>
  <div class="stat-row rv" style="--i:0"><div class="e">${ico('coin')}</div><p><b>${h.small_ticket_count} purchases under ${money(h.small_ticket_threshold)}</b> — ${pct(h.small_ticket_count / a.count)} of all transactions, adding up to ${money(h.small_ticket_total)}.</p></div>
  <div class="stat-row rv" style="--i:1"><div class="e">${ico('moon')}</div><p><b>${h.late_night_count} late-night buys</b> (midnight–5 AM) totalling <b>${money(h.late_night_total)}</b> — ${pct(h.late_night_total / flexTotal)} of flexible spend.</p></div>
  <div class="stat-row rv" style="--i:2"><div class="e">${ico('bolt')}</div><p><b>${pct(qcShare)} of flexible spend</b> went to quick-commerce apps: ${money(h.quick_commerce_total)} over ${h.quick_commerce_count} orders (${money(h.quick_commerce_total / Math.max(1, h.quick_commerce_count))} each).</p></div>
  <div class="stat-row rv" style="--i:3"><div class="e">${ico('box')}</div><p><b>${h.delivery_count} food-delivery orders</b> cost ${money(h.delivery_total)} — about ${money(h.delivery_total / Math.max(1, h.delivery_count))} per order.</p></div>
  <div class="stat-row rv" style="--i:4"><div class="e">${ico('cal')}</div><p>Weekdays average <b>${money(h.weekday_flex_per_day)}/day</b>, weekends <b>${money(h.weekend_flex_per_day)}/day</b> — weekends are ${ratio >= 1 ? pct(ratio - 1) + ' higher' : pct(1 - ratio) + ' lower'}. ${DAYS_LONG[h.priciest_weekday]} is your costliest day overall.</p></div>
  <div class="stat-row rv" style="--i:5"><div class="e">${ico('receipt')}</div><p><b>${h.same_minute_batches} times</b> you logged several purchases in the same minute — batch logging is fine, but it can hide impulse buys.</p></div>`;
}
function wirePatterns(root) {
  const a = state.a;
  // radial clock
  const S = 300, cx = S / 2, cy = S / 2, r0 = 58, rmax = 92; const max = Math.max(...a.hour_totals) || 1;
  const pol = (r, ang) => [cx + r * Math.cos(ang), cy + r * Math.sin(ang)];
  let svg = `<svg viewBox="0 0 ${S} ${S}" class="go" id="clock-svg">`;
  [r0, r0 + 17, r0 + 34].forEach(r => { svg += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#e4e4e7"/>`; });
  for (let hr = 0; hr < 24; hr++) {
    const ang = hr / 24 * Math.PI * 2 - Math.PI / 2, v = a.hour_totals[hr];
    const len = v ? 5 + (v / max) * (rmax - r0 - 5 + 22) : 2; const [x1, y1] = pol(r0, ang), [x2, y2] = pol(r0 + len, ang);
    const t = v / max; const col = v ? (hr === a.highlights.peak_hour ? '#16a34a' : `rgba(14,14,16,${(.25 + t * .75).toFixed(2)})`) : '#dcdce0';
    svg += `<line class="hb" data-h="${hr}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="9" stroke-linecap="round" pathLength="1" style="stroke-dasharray:1;stroke-dashoffset:1;transition:stroke-dashoffset .9s cubic-bezier(.2,.8,.2,1) ${hr * 35}ms"/>`;
  }
  [[0, '12A'], [6, '6A'], [12, '12P'], [18, '6P']].forEach(([hr, l]) => { const [x, y] = pol(rmax + 40, hr / 24 * Math.PI * 2 - Math.PI / 2); svg += `<text class="axis" x="${x}" y="${y + 3}" text-anchor="middle" style="font-size:11px">${l}</text>`; });
  svg += '</svg><div class="mid" id="clock-mid"></div>';
  const clock = $('#clock', root); clock.innerHTML = svg;
  const setMid = hr => { const v = a.hour_totals[hr], n = a.hour_counts[hr]; $('#clock-mid').innerHTML = `<b class="num">${hourLabel(hr)}</b><span>${money(v)} · ${n} buy${n === 1 ? '' : 's'}</span>`; $$('.hb', clock).forEach(l => l.style.opacity = +l.dataset.h === hr ? 1 : .55); };
  const peak = a.highlights.peak_hour; setMid(peak);
  const reveal = () => $$('.hb', clock).forEach(l => l.style.strokeDashoffset = 0);
  new IntersectionObserver((es, o) => { if (es[0].isIntersecting) { reveal(); o.disconnect(); } }, { root, threshold: .3 }).observe(clock);
  const csvg = $('#clock-svg'); const pick = ev => {
    const r = csvg.getBoundingClientRect(); const x = ev.clientX - r.left - r.width / 2, y = ev.clientY - r.top - r.height / 2;
    let ang = Math.atan2(y, x) + Math.PI / 2; if (ang < 0) ang += Math.PI * 2; const hr = Math.floor(ang / (Math.PI * 2) * 24 + .5) % 24; setMid(hr); buzz(3);
  };
  csvg.addEventListener('pointerdown', ev => { csvg.setPointerCapture(ev.pointerId); pick(ev); });
  csvg.addEventListener('pointermove', ev => { if (ev.buttons) pick(ev); });

  // heatmap
  const hm = a.heatmap, hmax = Math.max(...hm.flat()) || 1; let cells = '';
  hm.forEach((row, d) => {
    cells += `<span class="lbl">${DAYS[d]}</span>`;
    row.forEach((v, hr) => { const t = Math.sqrt(v / hmax); cells += `<i class="c" data-d="${d}" data-h="${hr}" style="--d:${d + Math.floor(hr / 2)};${v ? `background:rgba(14,14,16,${(.07 + t * .93).toFixed(2)})` : ''}"></i>`; });
  });
  const heat = $('#heat', root); heat.innerHTML = cells;
  heat.onclick = ev => {
    const c = ev.target.closest('.c'); if (!c) return; $$('.c.sel', heat).forEach(x => x.classList.remove('sel')); c.classList.add('sel');
    const d = +c.dataset.d, hr = +c.dataset.h, v = hm[d][hr];
    $('#h-readout', root).innerHTML = `<b class="num">${money(v)}</b><span>${DAYS_LONG[d]}s around ${hourLabel(hr)}</span>`; buzz(4);
  };
  const best = (() => { let b = [0, 0, 0]; hm.forEach((r, d) => r.forEach((v, hr) => { if (v > b[2]) b = [d, hr, v]; })); return b; })();
  $('#h-readout', root).innerHTML = `<b class="num">${money(best[2])}</b><span>Hottest slot: ${DAYS_LONG[best[0]]}s around ${hourLabel(best[1])}</span>`;
  $(`.c[data-d="${best[0]}"][data-h="${best[1]}"]`, heat)?.classList.add('sel');
}

// ───────────────────────── ASK ─────────────────────────
const SUGGESTIONS = ['What was my most expensive day, and why?', 'Where could I cut ₹2,000 next month?', 'How much did I spend after midnight?', 'Which app do I use the most?', 'Compare my first week to the rest'];
function vAsk() {
  const msgs = state.chat.map(m => `<div class="bubble ${m.role === 'user' ? 'me' : m.bad ? 'ai bad' : 'ai'}">${esc(m.text)}</div>`).join('');
  return `<div class="msgs" id="msgs">
    ${state.chat.length ? '' : `<div class="card rv in" style="margin:0"><h3>Ask your spends</h3><p class="sub" style="margin:0">Powered by Gemini. Ask anything about this month — totals, comparisons, habits, ideas.</p></div>
    <div class="sugg">${SUGGESTIONS.map(s => `<button data-q="${esc(s.replace('₹', state.settings.currency))}">${esc(s.replace('₹', state.settings.currency))}</button>`).join('')}</div>`}
    ${msgs}</div>
    <form class="composer" id="composer"><input id="q" placeholder="Ask about your spending…" autocomplete="off" enterkeyhint="send"><button type="submit" aria-label="Send">${ico('send')}</button></form>`;
}
function wireAsk(root) {
  const scroll = () => { root.scrollTop = root.scrollHeight; };
  scroll();
  const send = async q => {
    q = (q || '').trim(); if (!q) return;
    if (!state.settings.apiKey) { toast('Add your Gemini API key first'); openSheet(); return; }
    const history = state.chat.filter(m => !m.bad).map(m => ({ role: m.role, text: m.text }));
    state.chat.push({ role: 'user', text: q }); renderTab('ask', { keepScroll: true });
    const list = $('#msgs'); list.insertAdjacentHTML('beforeend', '<div class="bubble ai typing" id="typing"><i></i><i></i><i></i></div>'); root.scrollTop = root.scrollHeight;
    try {
      const ans = await api('ask_question', { csv: state.csv, overrides: state.overrides, apiKey: state.settings.apiKey, model: state.settings.model, currency: state.settings.currency, history, question: q });
      noteModel(ans.model_used);
      state.chat.push({ role: 'model', text: String(ans.text || '').trim() });
    } catch (e) { state.chat.push({ role: 'model', text: e.message, bad: true }); }
    if (state.tab === 'ask') { renderTab('ask', { keepScroll: true }); root.scrollTop = root.scrollHeight; }
  };
  $('#composer', root).onsubmit = e => { e.preventDefault(); const i = $('#q', root); const v = i.value; i.value = ''; send(v); };
  $$('.sugg button', root).forEach(b => b.onclick = () => send(b.dataset.q));
}

// ───────────────────────── STORY MODE ─────────────────────────
const story = { i: 0, slides: [], timer: null, dur: 5200, t0: 0, left: 0 };
function buildSlides() {
  const a = state.a, h = a.highlights, I = state.insights; const S = [];
  const flexCats = a.categories.filter(c => c.name !== 'Rent'); const top = flexCats[0];
  const topM = a.merchants.filter(m => m.category !== 'Rent')[0];
  S.push(`<div class="slide s1"><div class="glow g1"></div><div class="kicker">Your month in money</div><div class="huge" style="font-size:clamp(56px,20vw,104px)">${esc(monthName(a.period.start).split(' ')[0])}<br>${esc(monthName(a.period.start).split(' ')[1])}</div><div class="line">${a.count} purchases. ${a.period.days} days. Let's look at where it all went →</div></div>`);
  S.push(`<div class="slide s2"><div class="glow g1"></div><div class="kicker">You spent</div><div class="huge num" data-count="${a.total}" data-dur="1600">${money(0)}</div><div class="line">That's <b>${money(a.avg_per_day)}</b> a day. Of it, <b>${money(a.fixed_total)}</b> was rent — the other <b>${money(a.flex_total)}</b> was up to you.</div></div>`);
  S.push(`<div class="slide s3"><div class="glow g1"></div><div class="kicker">Your #1 category</div><div class="emoji">${catIcon(top.name)}</div><div class="huge" style="font-size:clamp(40px,14vw,68px)">${esc(top.name)}</div><div class="line"><b>${money(top.total)}</b> across ${top.count} purchases — <b>${pct(top.total / a.flex_total)}</b> of your flexible spending.</div></div>`);
  const mm = flexCats.slice(0, 4), mmax = mm[0].total;
  S.push(`<div class="slide s4"><div class="glow g1"></div><div class="kicker">The podium</div><div class="line" style="font-size:24px;font-weight:800">Top merchant: <b>${esc(topM.name)}</b><br>${money(topM.total)} · ${topM.count} orders</div><div class="mini">${mm.map(c => `<div><span style="width:20px;display:inline-flex">${catIcon(c.name)}</span><i style="width:${Math.max(12, c.total / mmax * 70)}px;flex:none"></i><span style="white-space:nowrap">${esc(c.name)} · ${money(c.total)}</span></div>`).join('')}</div></div>`);
  S.push(`<div class="slide s5"><div class="glow g1"></div><div class="kicker">Rush hour</div><div class="emoji">${ico(h.peak_hour >= 5 && h.peak_hour < 17 ? 'sun' : 'moon')}</div><div class="huge">${esc(hourLabel(h.peak_hour))}</div><div class="line">is when your wallet opens most. And <b>${h.late_night_count}</b> times it opened after midnight — <b>${money(h.late_night_total)}</b>.</div></div>`);
  S.push(`<div class="slide s6"><div class="glow g1"></div><div class="kicker">Biggest day</div><div class="huge" style="font-size:clamp(44px,15vw,72px)">${esc(shortDay(h.busiest_day))}</div><div class="line"><b>${money(h.busiest_day_total)}</b> in a single day (excluding rent). ${h.no_spend_days ? `You also had <b>${h.no_spend_days}</b> no-spend day${h.no_spend_days > 1 ? 's' : ''} 🎉` : ''}</div></div>`);
  if (I && I.archetype && I.archetype.title) {
    const sc = Math.round(I.health_score || 0);
    S.push(`<div class="slide s7"><div class="glow g1"></div><div class="kicker">Gemini says you are</div><div class="emoji txt">${esc(I.archetype.emoji || '🧠')}</div><div class="huge" style="font-size:clamp(34px,11vw,56px);letter-spacing:-1.5px">${esc(I.archetype.title)}</div><div class="line">${esc(I.archetype.description)}</div>${sc ? `<div class="mini"><div><span>Habits score</span><b class="num" data-count="${sc}" data-fmt="int" style="font-size:26px">0</b></div></div>` : ''}</div>`);
  } else {
    S.push(`<div class="slide s7"><div class="glow g1"></div><div class="kicker">Next up</div><div class="emoji">${ico('spark')}</div><div class="huge" style="font-size:clamp(34px,11vw,54px)">Want the AI read?</div><div class="line">Open the Insights tab to get your spender type, habits score, savings ideas and a forecast.</div></div>`);
  }
  return S;
}
function startStory() {
  story.slides = buildSlides(); story.i = 0; const el = $('#story');
  el.classList.remove('hidden', 'paused'); buzz(12);
  let held = false, holdT;
  el.onpointerdown = e => { if (e.target.closest('.story-x')) return; held = false; holdT = setTimeout(() => { held = true; el.classList.add('paused'); clearTimeout(story.timer); story.left = Math.max(300, story.dur - (Date.now() - story.t0)); }, 220); };
  el.onpointerup = e => {
    if (e.target.closest('.story-x')) return; clearTimeout(holdT);
    if (held) { el.classList.remove('paused'); clearTimeout(story.timer); story.t0 = Date.now() - (story.dur - story.left); story.timer = setTimeout(nextSlide, story.left); return; }
    const x = e.clientX / innerWidth; x < .3 ? goSlide(story.i - 1) : goSlide(story.i + 1);
  };
  el.onpointercancel = () => { clearTimeout(holdT); el.classList.remove('paused'); };
  goSlide(0);
}
function nextSlide() { goSlide(story.i + 1); }
function goSlide(i) {
  clearTimeout(story.timer); const el = $('#story');
  if (i < 0) i = 0; if (i >= story.slides.length) return closeStory();
  story.i = i; const dur = story.dur = 5200; story.t0 = Date.now();
  el.innerHTML = `<div class="progress" style="--dur:${dur}ms">${story.slides.map((_, k) => `<i class="${k < i ? 'done' : k === i ? 'cur' : ''}"><b></b></i>`).join('')}</div><button class="story-x" aria-label="Close">${ico('x')}</button>${story.slides[i]}`;
  $('.story-x', el).onclick = e => { e.stopPropagation(); closeStory(); };
  el.dataset.ink = ['light', 'dark', 'light', 'light', 'dark', 'dark', 'light'][i] || 'light';
  runCounters(el); buzz(5);
  story.timer = setTimeout(nextSlide, dur);
}
function closeStory() { clearTimeout(story.timer); $('#story').classList.add('hidden'); $('#story').innerHTML = ''; }

// ───────────────────────── settings sheet ─────────────────────────
const bareModel = m => String(m || '').trim().replace(/^models\//, '');
const STATIC_MODELS = [
  ['auto', 'Auto — newest Flash your key can use (recommended)'],
  ['gemini-flash-latest', 'Flash — always the latest'],
  ['gemini-pro-latest', 'Pro — always the latest (smarter, slower)'],
  ['gemini-flash-lite-latest', 'Flash-Lite — fastest and cheapest'],
];
state.models = store.get('models', []) || [];
function fillModelSelect(current) {
  const sel = $('#set-model-sel'), seen = new Set(); let html = '';
  const add = (v, label) => { if (seen.has(v)) return; seen.add(v); html += `<option value="${esc(v)}">${esc(label)}</option>`; };
  STATIC_MODELS.forEach(([v, l]) => add(v, l));
  if (state.models.length) html += '<option disabled>── available to your key ──</option>';
  state.models.forEach(m => add(m.id, m.name && m.name !== m.id ? `${m.name} (${m.id})` : m.id));
  html += '<option value="__custom__">Custom model name…</option>';
  sel.innerHTML = html;
  current = bareModel(current) || 'auto';
  if (seen.has(current)) sel.value = current; else { sel.value = '__custom__'; $('#set-model-custom').value = current; }
  $('#set-model-custom').classList.toggle('hidden', sel.value !== '__custom__');
}
const pickedModel = () => { const sel = $('#set-model-sel'); return sel.value === '__custom__' ? (bareModel($('#set-model-custom').value) || 'auto') : sel.value; };
async function refreshModels(silent) {
  const key = $('#set-key').value.trim() || state.settings.apiKey; const st = $('#models-status');
  if (!key) { if (!silent) st.textContent = 'Enter your API key first.'; return; }
  const btn = $('#models-refresh'); btn.disabled = true; if (!silent) st.textContent = 'Loading…';
  try {
    const list = await api('list_models', { apiKey: key });
    state.models = list; store.set('models', list); fillModelSelect(pickedModel());
    st.textContent = `${list.length} models available to your key.`;
  } catch (e) { if (!silent) st.textContent = '⚠️ ' + e.message; }
  btn.disabled = false;
}
// if the saved model was retired and the backend switched, remember the working one
function noteModel(used) {
  used = bareModel(used); const cur = bareModel(state.settings.model);
  if (!used || cur === 'auto' || cur === used) return false;
  state.settings.model = used; store.set('settings', state.settings);
  toast(`Model ${cur} isn't available any more — switched to ${used}`, 5000); return true;
}
function openSheet() {
  $('#set-key').value = state.settings.apiKey; $('#set-cur').value = state.settings.currency;
  fillModelSelect(state.settings.model); $('#models-status').textContent = state.models.length ? `${state.models.length} models available to your key.` : 'Auto picks the newest Flash model your key can use. If a model is ever retired, the app switches to a working one by itself.';
  $('#sheet').classList.remove('hidden');
  if (state.settings.apiKey && !state.models.length) refreshModels(true);
}
function closeSheet() { $('#sheet').classList.add('hidden'); }

// ───────────────────────── global wiring ─────────────────────────
document.addEventListener('click', async e => {
  const act = e.target.closest('[data-act]'); const nav = e.target.closest('#nav button');
  if (nav) return setTab(nav.dataset.tab);
  if (!act || act.closest('.tab')) return;
  switch (act.dataset.act) {
    case 'pick': $('#file').click(); break;
    case 'sample': { try { const t = await (await fetch('sample.csv')).text(); await loadCsv(t, 'sample.csv'); } catch (err) { toast('Could not load sample'); } break; }
    case 'settings': openSheet(); break;
    case 'close-sheet': closeSheet(); break;
    case 'save-settings': {
      state.settings = { apiKey: $('#set-key').value.trim(), model: pickedModel(), currency: $('#set-cur').value };
      store.set('settings', state.settings); closeSheet(); toast('Saved ✓');
      if (state.a) renderTab(state.tab, { keepScroll: true }); break;
    }
    case 'clear': ['csv', 'name', 'insights', 'overrides'].forEach(store.del); state.a = null; state.insights = null; closeSheet(); $('#main').classList.add('hidden'); $('#home').classList.remove('hidden'); toast('Saved data cleared'); break;
  }
});
$('#set-model-sel').onchange = () => { const c = $('#set-model-sel').value === '__custom__'; $('#set-model-custom').classList.toggle('hidden', !c); if (c) $('#set-model-custom').focus(); };
$('#models-refresh').onclick = () => refreshModels(false);
$('#key-eye').onclick = () => { const i = $('#set-key'); i.type = i.type === 'password' ? 'text' : 'password'; };
$('#file').onchange = async e => {
  const f = e.target.files && e.target.files[0]; if (!f) return;
  try { await loadCsv(await f.text(), f.name); } finally { e.target.value = ''; }
};
const drop = $('#drop');
['dragenter', 'dragover'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
document.addEventListener('drop', async e => { const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) await loadCsv(await f.text(), f.name); });

(async function init() {
  if (await restore()) showMain();
})();
