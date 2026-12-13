/* Cleana – Kern: API, Formatierung, Symbole, Diagramme, Router, Aufgaben */
'use strict';

const TOKEN = new URLSearchParams(location.search).get('token') || '';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

async function api(path, body) {
  const opt = { headers: { 'X-Cleana-Token': TOKEN } };
  if (body !== undefined) {
    opt.method = 'POST';
    opt.headers['Content-Type'] = 'application/json';
    opt.body = JSON.stringify(body);
  }
  const r = await fetch(path, opt);
  if (!r.ok) {
    let msg = r.status;
    try { msg = (await r.json()).error; } catch (e) { /* */ }
    throw new Error(msg);
  }
  return r.json();
}

/* ---------- Formatierung */
const nf1 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
function bytes(n, dec = 1) {
  if (n == null || isNaN(n)) return '–';
  const u = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let i = 0;
  while (Math.abs(n) >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return (i === 0 ? nf0.format(n) : n.toLocaleString('de-DE', { maximumFractionDigits: dec, minimumFractionDigits: n < 10 ? dec : 0 })) + ' ' + u[i];
}
const rate = n => bytes(n) + '/s';
/* Rate mit fester Schreibweise (immer 1 Nachkommastelle) – Breite bleibt ruhig */
function rateF(n) {
  if (n == null || isNaN(n)) return '–';
  const u = ['B/s', 'KB/s', 'MB/s', 'GB/s'];
  let i = 0;
  while (n >= 1000 && i < u.length - 1) { n /= 1024; i++; }
  return nf1.format(n) + ' ' + u[i];
}
function mbit(bps) { // Bytes/s → Mbit/s
  const v = bps * 8 / 1e6;
  return v >= 100 ? nf0.format(v) : nf1.format(v);
}
const pct = v => v == null ? '–' : nf0.format(v) + ' %';
const deg = v => v == null ? '–' : nf0.format(v) + ' °C';
function dur(sec) {
  sec = Math.floor(sec);
  const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60);
  if (d) return `${d} T ${h} Std`;
  if (h) return `${h} Std ${m} Min`;
  return `${m} Min`;
}
function ago(ts) {
  if (!ts) return '–';
  const s = Date.now() / 1000 - ts;
  if (s < 60) return 'gerade eben';
  if (s < 3600) return `vor ${Math.floor(s / 60)} Min`;
  if (s < 86400) return `vor ${Math.floor(s / 3600)} Std`;
  return `vor ${Math.floor(s / 86400)} Tagen`;
}
const dt = ts => new Date(ts * 1000).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const levelColor = v => v >= 90 ? 'var(--red)' : v >= 75 ? 'var(--amber)' : null;
const meterCls = v => v >= 90 ? 'crit' : v >= 80 ? 'warn' : '';

/* ---------- Symbole (Lucide-Stil, selbst gezeichnet) */
const ICONS = {
  arrow: '<path d="M4 12h16m-7-7 7 7-7 7"/>',
  diagonal: '<path d="M5 19 19 5M6 5h13v13"/>',
  ram: '<rect x="2" y="5" width="20" height="13" rx="2"/><path d="M6 9v5m4-5v5m4-5v5m4-5v5M6 18v2m4-2v2m4-2v2m4-2v2"/>',
  gpu: '<rect x="3" y="5" width="19" height="13" rx="2"/><circle cx="10" cy="11.5" r="3.5"/><path d="M3 3v17m5-2v2h9v-2m0-8h1m-1 3h1"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  cpu: '<rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  disk: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/><path d="M3 12c0 1.7 4 3 9 3s9-1.3 9-3"/>',
  wifi: '<path d="M5 12.55a11 11 0 0 1 14 0M1.4 9a16 16 0 0 1 21.2 0M8.5 16.4a6 6 0 0 1 7 0"/><circle cx="12" cy="20" r="1"/>',
  gauge: '<path d="M12 14l4-4"/><path d="M3.3 19a10 10 0 1 1 17.4 0"/>',
  sparkles: '<path d="M12 3l1.9 5.8L20 10.7l-6.1 1.9L12 18.4l-1.9-5.8L4 10.7l6.1-1.9z"/><path d="M19 3v4M17 5h4M5 17v4M3 19h4"/>',
  wrench: '<path d="M21 7a6 6 0 0 1-7.9 7.7l-6.3 6.2a2.7 2.7 0 0 1-3.8-3.8l6.3-6.3A6 6 0 0 1 17 3l-4 4 4 4z"/>',
  package: '<path d="M16.5 9.4 7.5 4.2M21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7z"/><path d="M3.3 7 12 12l8.7-5M12 22V12"/>',
  rocket: '<path d="M4.5 16.5c-1.5 1.3-2 5-2 5s3.7-.5 5-2c.7-.8.7-2.1-.1-2.9a2.2 2.2 0 0 0-2.9-.1z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.9A12.9 12.9 0 0 1 22 2c0 2.7-.8 7.5-6 11a22.4 22.4 0 0 1-4 2z"/><path d="M9 12H4s.6-3 2-4c1.6-1.1 5 0 5 0M12 15v5s3-.6 4-2c1.1-1.6 0-5 0-5"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
  bulb: '<path d="M9 18h6M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.3h6c0-1 .4-1.8 1-2.3A7 7 0 0 0 12 2z"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  refresh: '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.2-4 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3.3.4 1.4 1.4 2.8 2.5 2.8z"/>',
  trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  box: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20"/>',
  code: '<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  chev: '<path d="m9 18 6-6-6-6"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  play: '<path d="M6 4l14 8-14 8z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  power: '<path d="M18.4 6.6a9 9 0 1 1-12.8 0M12 2v10"/>',
  folder: '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9l-.8-1.2A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2z"/>',
  down: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  thermo: '<path d="M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0z"/>',
  battery: '<rect x="2" y="7" width="16" height="10" rx="2"/><path d="M22 11v2"/>',
  fan: '<path d="M12 12c0-3 1-7 4-7s3 4 0 6l-4 1zM12 12c3 0 7 1 7 4s-4 3-6 0l-1-4zM12 12c0 3-1 7-4 7s-3-4 0-6l4-1zM12 12c-3 0-7-1-7-4s4-3 6 0l1 4z"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  router: '<rect x="2" y="14" width="20" height="8" rx="2"/><path d="M6.01 18H6M10.01 18H10M15 10v4M17.8 7.2a4 4 0 0 0-5.6 0M20.7 4.3a8 8 0 0 0-11.4 0"/>',
  zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>',
  rec: '<circle cx="12" cy="12" r="8"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  grid: '<rect x=\"3\" y=\"3\" width=\"10\" height=\"18\" rx=\"2\"/><rect x=\"15\" y=\"3\" width=\"6\" height=\"8\" rx=\"2\"/><rect x=\"15\" y=\"13\" width=\"6\" height=\"8\" rx=\"2\"/>',
  copy: '<rect x=\"9\" y=\"9\" width=\"13\" height=\"13\" rx=\"2\"/><path d=\"M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1\"/>',
  bell: '<path d=\"M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9\"/><path d=\"M10.3 21a1.9 1.9 0 0 0 3.4 0\"/>',
  expand: '<path d=\"M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7\"/>',
  shrink: '<path d=\"M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7\"/>',
  pencil: '<path d=\"M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5z\"/>',
  pdf: '<path d=\"M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z\"/><path d=\"M14 2v6h6M9 15h6M9 18h4\"/>',
  sun: '<circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4\"/>',
  moon: '<path d=\"M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z\"/>',
  minus: '<path d=\"M5 12h14\"/>',
  plus: '<path d=\"M12 5v14M5 12h14\"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
};
const icon = (n, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[n] || ICONS.info}</svg>`;

/* ---------- Toasts & Modal */
function toast(msg, kind = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + kind;
  t.innerHTML = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => { t.style.transition = '.4s'; t.style.opacity = 0; t.style.transform = 'translateY(10px)'; }, 4200);
  setTimeout(() => t.remove(), 4700);
}
const Modal = {
  onClose: null,
  open(title, body, foot = '') {
    $('#modalTitle').innerHTML = title;
    $('#modalBody').innerHTML = body;
    $('#modalFoot').innerHTML = foot;
    $('#modal').hidden = false;
    return $('#modalBody');
  },
  close() {
    $('#modal').hidden = true;
    if (this.onClose) { const f = this.onClose; this.onClose = null; f(); }
  },
};
function confirmBox(title, html, okLabel = 'Fortfahren', danger = false) {
  return new Promise(res => {
    Modal.open(title, html, `<button class="btn" data-a="no">Abbrechen</button><button class="btn ${danger ? 'danger' : 'primary'}" data-a="yes">${okLabel}</button>`);
    Modal.onClose = () => res(false);
    $('#modalFoot').onclick = e => {
      const a = e.target.closest('button')?.dataset.a;
      if (!a) return;
      Modal.onClose = null;
      Modal.close();
      res(a === 'yes');
    };
  });
}

function promptBox(title, label, value = '', placeholder = '') {
  return new Promise(res => {
    Modal.open(title, `<label class="muted" style="display:block;margin-bottom:8px">${label}</label><input class="field" id="pbIn" style="width:100%" value="${esc(value)}" placeholder="${esc(placeholder)}">`,
      `<button class="btn" data-a="no">Abbrechen</button><button class="btn primary" data-a="yes">Speichern</button>`);
    const inp = $('#pbIn'); inp.focus(); inp.select();
    Modal.onClose = () => res(null);
    const done = ok => { Modal.onClose = null; const v = inp.value; Modal.close(); res(ok ? v : null); };
    inp.onkeydown = e => { if (e.key === 'Enter') done(true); };
    $('#modalFoot').onclick = e => { const a = e.target.closest('button')?.dataset.a; if (a) done(a === 'yes'); };
  });
}

/* ---------- Tooltips im App-Design (ersetzt die Standard-Tooltips) */
const Tip = {
  el: null, target: null, timer: null,
  init() {
    this.el = document.createElement('div'); this.el.className = 'tip-pop'; document.body.appendChild(this.el);
    document.addEventListener('mouseover', e => {
      let t = e.target.closest('[title], [data-tip], [data-tip-side]');
      if (!t) return;
      if (t.hasAttribute('title')) { const v = t.getAttribute('title'); if (v) t.dataset.tip = v; t.removeAttribute('title'); }
      if (t.matches('svg *')) return;
      const text = t.dataset.tip || (document.body.classList.contains('side-collapsed') ? t.dataset.tipSide : '');
      if (!text || t === this.target) return;
      this.target = t;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.show(t, text), 260);
    });
    document.addEventListener('mouseout', e => { if (this.target && !this.target.contains(e.relatedTarget)) this.hide(); });
    document.addEventListener('mousedown', () => this.hide());
    document.addEventListener('scroll', () => this.hide(), true);
    // neue Elemente mit title sofort umstellen, damit nie der Standard-Tooltip erscheint
    new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => {
      if (n.nodeType !== 1) return;
      [n, ...n.querySelectorAll('[title]')].forEach(x => { if (x.hasAttribute && x.hasAttribute('title')) { const v = x.getAttribute('title'); if (v) x.dataset.tip = v; x.removeAttribute('title'); } });
    }))).observe(document.body, { childList: true, subtree: true });
  },
  show(t, text) {
    if (!t.isConnected) return;
    const el = this.el; el.textContent = text; el.classList.remove('below', 'side');
    const r = Zoom.rect(t), w = el.offsetWidth, h = el.offsetHeight;
    const side = t.dataset.tipSide && !t.dataset.tip;
    let x, y;
    if (side) { x = r.right + 12; y = r.top + r.height / 2 - h / 2; el.classList.add('side'); }
    else {
      x = Math.min(document.body.clientWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2));
      y = r.bottom + 10;
      if (y + h > document.body.clientHeight - 8) { y = r.top - h - 10; el.classList.add('below'); }
      el.style.setProperty('--ax', `${r.left + r.width / 2 - x}px`);
    }
    el.style.left = x + 'px'; el.style.top = y + 'px';
    el.classList.add('show');
  },
  hide() { clearTimeout(this.timer); this.target = null; this.el && this.el.classList.remove('show'); },
};

/* ---------- Seitenleiste, Vollbild, Farbschema */
function layoutSidebar() {
  const narrow = document.body.clientWidth < 860;
  if (narrow === document.body.classList.contains('narrow')) return;
  document.body.classList.toggle('narrow', narrow);
  setCollapsed(narrow || preferredSidebar(), false);
}
function preferredSidebar() {
  try { return localStorage.getItem('cleana-side') === '1'; } catch { return false; }
}
function setCollapsed(on, remember = true) {
  document.body.classList.toggle('side-collapsed', on);
  $('#sideToggle').setAttribute('aria-expanded', String(!on));
  if (!remember || document.body.classList.contains('narrow')) return;
  try { localStorage.setItem('cleana-side', on ? '1' : '0'); } catch (e) { /* */ }
  setTimeout(() => window.dispatchEvent(new Event('resize')), 320);
}
function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen?.(); else document.documentElement.requestFullscreen?.().catch(() => toast('Vollbild wird hier nicht unterstützt', 'err'));
}
function toggleTheme() {
  Appearance.select({theme: document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'});
}

/* ---------- Eigene Auswahlfelder und Zahlenfelder im App-Design (ersetzen die Standard-Elemente) */
const Controls = {
  menu: null, openFor: null,
  enhance(root = document) {
    $$('select:not([data-enh])', root).forEach(s => this.select(s));
    $$('input[type=number]:not([data-enh])', root).forEach(i => this.number(i));
  },
  select(sel) {
    sel.dataset.enh = '1';
    const box = document.createElement('div');
    box.className = 'sel'; box.tabIndex = 0;
    box.style.cssText = sel.getAttribute('style') || '';
    box.innerHTML = `<span class="sel-val"></span>${icon('chev', 'sel-chev')}`;
    sel.style.display = 'none';
    sel.after(box);
    if (sel.dataset.tip || sel.title) box.dataset.tip = sel.dataset.tip || sel.title;
    const sync = () => { const o = sel.options[sel.selectedIndex]; box.querySelector('.sel-val').textContent = o ? o.textContent : ''; };
    // auch programmatisch gesetzte Werte anzeigen
    const desc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    Object.defineProperty(sel, 'value', { get() { return desc.get.call(this); }, set(v) { desc.set.call(this, v); sync(); } });
    sel.addEventListener('change', sync);
    sync();
    box.addEventListener('click', () => this.open(sel, box));
    box.addEventListener('keydown', e => {
      if (['Enter', ' ', 'ArrowDown'].includes(e.key)) { e.preventDefault(); this.open(sel, box); }
    });
  },
  open(sel, box) {
    if (this.openFor === sel) { this.close(); return; }
    this.close();
    const m = document.createElement('div');
    m.className = 'sel-menu';
    m.innerHTML = [...sel.options].map((o, i) => `<div class="sel-opt ${i === sel.selectedIndex ? 'on' : ''}" data-i="${i}">${esc(o.textContent)}${i === sel.selectedIndex ? icon('check') : ''}</div>`).join('');
    document.body.appendChild(m);
    const r = Zoom.rect(box);
    m.style.minWidth = r.width + 'px';
    const h = m.offsetHeight;
    m.style.left = Math.max(6, Math.min(r.left, document.body.clientWidth - m.offsetWidth - 8)) + 'px';
    m.style.top = Math.max(6, r.bottom + h + 8 > document.body.clientHeight ? r.top - h - 6 : r.bottom + 6) + 'px';
    requestAnimationFrame(() => m.classList.add('show'));
    box.classList.add('open');
    this.menu = m; this.openFor = sel; this.box = box;
    let idx = sel.selectedIndex;
    const mark = () => $$('.sel-opt', m).forEach((o, i) => o.classList.toggle('hover', i === idx));
    const pick = i => {
      if (i !== sel.selectedIndex) { sel.selectedIndex = i; sel.dispatchEvent(new Event('change', { bubbles: true })); }
      this.close(); box.focus();
    };
    m.addEventListener('mousedown', e => { e.preventDefault(); const o = e.target.closest('.sel-opt'); if (o) pick(+o.dataset.i); });
    this.keys = e => {
      if (e.key === 'Escape') { this.close(); box.focus(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); idx = Math.min(sel.options.length - 1, idx + 1); mark(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); idx = Math.max(0, idx - 1); mark(); }
      else if (e.key === 'Enter') { e.preventDefault(); pick(idx); }
    };
    document.addEventListener('keydown', this.keys, true);
    this.outside = e => { if (!m.contains(e.target) && !box.contains(e.target)) this.close(); };
    setTimeout(() => document.addEventListener('mousedown', this.outside), 0);
  },
  close() {
    if (!this.menu) return;
    const m = this.menu; m.classList.remove('show'); setTimeout(() => m.remove(), 150);
    this.box && this.box.classList.remove('open');
    document.removeEventListener('keydown', this.keys, true);
    document.removeEventListener('mousedown', this.outside);
    this.menu = this.openFor = this.box = null;
  },
  number(inp) {
    inp.dataset.enh = '1';
    const wrap = document.createElement('div');
    wrap.className = 'num-wrap';
    if (inp.style.width) { wrap.style.width = `calc(${inp.style.width} + 34px)`; inp.style.width = ''; }
    inp.before(wrap);
    wrap.innerHTML = `<button type="button" class="num-btn" data-d="-1" tabindex="-1" title="Weniger">${icon('minus')}</button>`;
    wrap.appendChild(inp);
    wrap.insertAdjacentHTML('beforeend', `<button type="button" class="num-btn" data-d="1" tabindex="-1" title="Mehr">${icon('plus')}</button>`);
    wrap.addEventListener('click', e => {
      const b = e.target.closest('.num-btn'); if (!b) return;
      const step = parseFloat(inp.step) || (Math.abs(+inp.value) >= 100 ? 10 : 1);
      let v = (parseFloat(inp.value) || 0) + step * +b.dataset.d;
      if (inp.min !== '') v = Math.max(+inp.min, v);
      if (inp.max !== '') v = Math.min(+inp.max, v);
      inp.value = v;
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      clearTimeout(inp._chg); inp._chg = setTimeout(() => inp.dispatchEvent(new Event('change', { bubbles: true })), 450);
    });
  },
};

/* ---------- Eigenes Kontextmenü (Rechtsklick) im App-Design */
const CtxMenu = {
  el: null,
  init() {
    document.addEventListener('contextmenu', e => { e.preventDefault(); this.open(e); });
    document.addEventListener('mousedown', e => { if (this.el && !this.el.contains(e.target)) this.close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') this.close(); });
    window.addEventListener('blur', () => this.close());
    document.addEventListener('scroll', e => { if (e.target !== this.el) this.close(); }, true);
  },
  copyText(t) {
    const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('In die Zwischenablage kopiert', 'ok'); } catch (x) { toast('Kopieren nicht möglich', 'err'); }
    ta.remove();
  },
  items(e) {
    const t = e.target, out = [];
    const field = t.closest('input:not([type=checkbox]):not([type=range]), textarea');
    const sel = String(window.getSelection() || '');
    if (field) {
      const ro = field.readOnly || field.disabled;
      out.push({ label: 'Ausschneiden', icon: 'x', key: 'Strg+X', off: ro, run: () => { field.focus(); document.execCommand('cut'); } });
      out.push({ label: 'Kopieren', icon: 'copy', key: 'Strg+C', run: () => { field.focus(); document.execCommand('copy'); } });
      out.push({ label: 'Einfügen', icon: 'download', key: 'Strg+V', off: ro, run: async () => {
        field.focus();
        let ok = false;
        try { ok = document.execCommand('paste'); } catch (x) { /* */ }
        if (!ok && navigator.clipboard?.readText) { try { const txt = await navigator.clipboard.readText(); field.setRangeText(txt, field.selectionStart, field.selectionEnd, 'end'); field.dispatchEvent(new Event('input', { bubbles: true })); } catch (x) { toast('Einfügen bitte mit Strg+V', 'err'); } }
      } });
      out.push({ label: 'Alles auswählen', icon: 'check', key: 'Strg+A', run: () => { field.focus(); field.select(); } });
      out.push('-');
    } else if (sel.trim()) {
      out.push({ label: 'Kopieren', icon: 'copy', key: 'Strg+C', run: () => this.copyText(sel) });
      out.push('-');
    }
    const PSEL = '[data-reveal], [data-dm-open], [data-trash], [data-ta], [data-path]';
    let pathEl = t.closest(PSEL);
    if (!pathEl) { const row = t.closest('.li, tr, .dm-bar, .dm-leg, .tm, .clean-item, .dm-seg'); pathEl = row && (row.matches(PSEL) ? row : row.querySelector(PSEL)); }
    const path = pathEl && (pathEl.dataset.reveal || pathEl.dataset.dmOpen || pathEl.dataset.trash || pathEl.dataset.ta || pathEl.dataset.path);
    if (path) {
      if (pathEl.dataset.dmOpen || (pathEl.dataset.dir === '1' && current === 'diskmap')) out.push({ label: 'Ordner in der Karte öffnen', icon: 'grid', run: () => Pages.diskmap($('#view'), path) });
      out.push({ label: 'Im Dateimanager zeigen', icon: 'folder', run: () => api('/api/open', { path }) });
      out.push({ label: 'Pfad kopieren', icon: 'copy', run: () => this.copyText(path) });
      out.push('-');
    }
    const nav = t.closest('nav a[data-page]');
    if (nav) { out.push({ label: `„${nav.textContent.trim()}“ öffnen`, icon: 'chev', run: () => go(nav.dataset.page) }); out.push('-'); }
    const light = document.documentElement.dataset.theme === 'light';
    const collapsed = document.body.classList.contains('side-collapsed');
    out.push({ label: 'Seite neu laden', icon: 'refresh', key: 'F5', run: () => go(current) });
    out.push({ label: light ? 'Dunkles Design' : 'Helles Design', icon: light ? 'moon' : 'sun', run: toggleTheme });
    out.push({ label: collapsed ? 'Seitenleiste ausklappen' : 'Seitenleiste einklappen', icon: 'chev', key: 'Strg+B', run: () => setCollapsed(!collapsed) });
    out.push({ label: document.fullscreenElement ? 'Vollbild beenden' : 'Vollbild', icon: document.fullscreenElement ? 'shrink' : 'expand', key: 'F11', run: toggleFullscreen });
    return out;
  },
  open(e) {
    this.close();
    Tip.hide(); Controls.close();
    const list = this.items(e);
    const m = document.createElement('div');
    m.className = 'ctx-menu';
    m.innerHTML = list.map((it, i) => it === '-' ? '<div class="ctx-sep"></div>'
      : `<div class="ctx-item ${it.off ? 'off' : ''}" data-i="${i}">${icon(it.icon)}<span>${esc(it.label)}</span>${it.key ? `<kbd>${it.key}</kbd>` : ''}</div>`).join('').replace(/(<div class="ctx-sep"><\/div>)+$/, '');
    document.body.appendChild(m);
    const w = m.offsetWidth, h = m.offsetHeight;
    m.style.left = Math.max(6, Math.min(e.clientX / Zoom.scale(), document.body.clientWidth - w - 6)) + 'px';
    m.style.top = Math.max(6, Math.min(e.clientY / Zoom.scale(), document.body.clientHeight - h - 6)) + 'px';
    requestAnimationFrame(() => m.classList.add('show'));
    m.addEventListener('mousedown', ev => ev.preventDefault());   // Auswahl/Fokus nicht verlieren
    m.addEventListener('click', ev => {
      const it = ev.target.closest('.ctx-item'); if (!it || it.classList.contains('off')) return;
      const entry = list[+it.dataset.i];
      this.close();
      entry.run();
    });
    this.el = m;
  },
  close() {
    if (!this.el) return;
    const m = this.el; this.el = null;
    m.classList.remove('show'); setTimeout(() => m.remove(), 120);
  },
};

/* ---------- Aufgaben mit Live-Protokoll */
async function runJob(startPath, body, { title = 'Aufgabe', onDone, quiet = false, onTick, existing = null } = {}) {
  const { job } = existing ? { job: existing } : await api(startPath, body || {});
  let since = 0;
  if (!quiet) {
    Modal.open(esc(title), `<div class="row between"><b id="jobState">Läuft …</b><span class="muted num" id="jobPct">0 %</span></div>
      <div class="progress"><i id="jobBar"></i></div><div class="log" id="jobLog"></div>
      <p class="muted" style="font-size:12px;margin:10px 0 0">Falls eine Passwortabfrage erscheint: Das ist die Admin-Freigabe von Linux Mint für diese Aktion.</p>`,
      `<button class="btn" id="jobClose">Im Hintergrund weiterlaufen lassen</button>`);
    $('#jobClose').onclick = () => Modal.close();
  }
  return new Promise(resolve => {
    const tick = async () => {
      let j;
      try { j = await api(`/api/job?id=${job}&since=${since}`); } catch (e) { setTimeout(tick, 1000); return; }
      if (!j) { resolve(null); return; }
      since = j.logLen;
      onTick && onTick(j);
      const log = $('#jobLog');
      if (log && j.log.length) {
        for (const l of j.log) {
          const d = document.createElement('div');
          if (l.startsWith('###')) { d.className = 'h'; d.textContent = l.replace(/^###\s*/, ''); }
          else if (l.startsWith('$')) { d.className = 'c'; d.textContent = l; }
          else d.textContent = l;
          log.appendChild(d);
        }
        log.scrollTop = log.scrollHeight;
      }
      const bar = $('#jobBar');
      if (bar) { bar.style.width = (j.progress * 100) + '%'; $('#jobPct').textContent = nf0.format(j.progress * 100) + ' %'; }
      if (j.status === 'running') { setTimeout(tick, 600); return; }
      const st = $('#jobState');
      if (st) st.innerHTML = j.status === 'done' ? `<span style="color:var(--green)">✓ Abgeschlossen</span>` : `<span style="color:var(--red)">Fehlgeschlagen</span>`;
      const cl = $('#jobClose');
      if (cl) { cl.textContent = 'Schließen'; cl.classList.add('primary'); }
      if (quiet) toast(j.status === 'done' ? `✓ ${esc(title)} abgeschlossen` : `${esc(title)} fehlgeschlagen`, j.status === 'done' ? 'ok' : 'err');
      onDone && onDone(j);
      resolve(j);
    };
    tick();
  });
}

/* ---------- Diagramm-Engine (Canvas) */
/* Eine gemeinsame Animationsschleife (60 fps) für alle Live-Diagramme */
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const Anim = {
  items: new Set(), running: false,
  add(x) { this.items.add(x); if (!this.running) { this.running = true; requestAnimationFrame(t => this.loop(t)); } },
  loop(t) {
    for (const x of this.items) { if (!x.c.isConnected) { this.items.delete(x); continue; } if (x.visible) x.frame(t); }
    if (this.items.size) requestAnimationFrame(tt => this.loop(tt)); else this.running = false;
  },
};

class LineChart {
  constructor(canvas, { series, max = null, unit = v => v, grid = 4, smooth = true, points = 120, mini = false, times = null, timeFmt = null }) {
    this.c = canvas; this.ctx = canvas.getContext('2d');
    this.series = chartSeries(canvas, series); this.max = max; this.unit = unit; this.grid = grid; this.smooth = smooth; this.points = points; this.mini = mini;
    this.times = times; this.timeFmt = timeFmt;
    this.data = series.map(() => []);
    this.hover = null;
    this.t0 = 0; this.interval = 1000; this.lastPush = 0; this.dmax = null; this.dirty = true;
    if (!mini) {
      canvas.addEventListener('mousemove', e => { const r = canvas.getBoundingClientRect(); this.hover = (e.clientX - r.left) / Zoom.scale(); this.dirty = true; });
      canvas.addEventListener('mouseleave', () => { this.hover = null; this.dirty = true; });
    }
    const recolor = () => { this.series = chartSeries(canvas, series); this.dirty = true; };
    window.addEventListener('appearancechange', recolor);
    onLeave(() => window.removeEventListener('appearancechange', recolor));
    const resize = new ResizeObserver(() => { this.dirty = true; });
    const visibility = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      this.dirty = true;
    });
    resize.observe(canvas);
    visibility.observe(canvas);
    this.visible = true;
    onLeave(() => {
      resize.disconnect();
      visibility.disconnect();
      Anim.items.delete(this);
    });
    Anim.add(this);
  }
  set(arrays) { this.data = arrays.map(a => a.slice(-(this.points + 1))); this.t0 = 0; this.dirty = true; }
  push(values) {
    const now = performance.now();
    if (this.lastPush) this.interval = Math.max(400, Math.min(2500, this.interval * 0.7 + (now - this.lastPush) * 0.3));
    this.lastPush = now; this.t0 = now;
    values.forEach((v, i) => { this.data[i].push(v); if (this.data[i].length > this.points + 1) this.data[i].shift(); });
    this.dirty = true;
  }
  setLiveWindow(seconds) {
    this.points = seconds + 1;
    const samples = Live.hist.filter(row => row.t >= Live.hist.at(-1).t - seconds);
    this.liveTimes = samples.map(row => row.t);
    this.set(this.series.map(s => samples.map(row => row[s.key])));
    this.dmax = null;
  }
  pushLive(sample) {
    this.liveTimes.push(sample.t);
    this.push(this.series.map(s => sample[s.key]));
    if (this.liveTimes.length > this.points + 1) this.liveTimes.shift();
    while (sample.t - this.liveTimes[0] > this.points) {
      this.liveTimes.shift();
      this.data.forEach(row => row.shift());
    }
  }
  targetMax() {
    if (this.max != null) return this.max;
    let m = Math.max(1, ...this.data.flat().filter(v => v != null));
    if (this.mini) return Math.max(12, m * 1.18);
    const p = Math.pow(10, Math.floor(Math.log10(m)));
    return Math.ceil(m / p * 1.15) * p;
  }
  frame(now) {
    if (!this.dirty && !this.moving) return;
    if (this.dirty) this.target = this.targetMax();
    const tm = this.target;
    if (this.dmax == null || reducedMotion.matches) this.dmax = tm;
    const maxMoving = Math.abs(this.dmax - tm) > tm * 0.002;
    if (maxMoving) this.dmax += (tm - this.dmax) * 0.12; else this.dmax = tm;
    const frac = this.t0 && !reducedMotion.matches ? Math.min(1, (now - this.t0) / this.interval) : 1;
    this.moving = frac < 1 || maxMoving;
    this.draw(frac);
    this.dirty = false;
  }
  draw(frac = 1) {
    const c = this.c, ctx = this.ctx, dpr = (window.devicePixelRatio || 1) * Zoom.scale();
    const w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const padL = this.mini ? 0 : 70, padR = this.mini ? 0 : 8, padT = this.mini ? 3 : 10, padB = this.mini ? 1 : 18;
    const iw = w - padL - padR, ih = h - padT - padB, right = padL + iw;
    const max = this.dmax || this.targetMax();
    if (!this.mini) {
      ctx.font = '11px Inter, sans-serif';
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      for (let i = 0; i <= this.grid; i++) {
        const y = padT + ih - ih * i / this.grid;
        ctx.strokeStyle = 'rgba(130,150,180,.20)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
        ctx.fillStyle = document.documentElement.dataset.theme === 'light' ? '#536782' : '#97a5bc';
        ctx.fillText(this.unit(max * i / this.grid), padL - 8, y);
      }
    }
    const n = this.points, step = iw / (n - 1);
    // Messintervalle können länger als eine Sekunde sein. Der Zeitmaßstab bleibt fest.
    const stamps = this.liveTimes;
    const delta = stamps?.length > 1 ? stamps.at(-1) - stamps.at(-2) : 1;
    const off = this.t0 ? step * Math.min(delta, 2) * (1 - frac) : 0;
    const X = (i, len) => right - step * (stamps ? stamps.at(-1) - stamps[i] : len - 1 - i) + off;
    const Y = v => padT + ih - ih * Math.min(1, Math.max(0, (v || 0) / max));
    ctx.save();
    ctx.beginPath(); ctx.rect(padL, 0, iw, h); ctx.clip();
    this.series.forEach((s, si) => {
      const d = this.data[si], len = d.length;
      if (len < 2) return;
      const pts = d.map((v, i) => [X(i, len), v == null ? null : Y(v)]);
      // Pfad in Abschnitte ohne Lücken zerlegen (Lücke = PC war aus / kein Messwert)
      const path = new Path2D(), fill = new Path2D();
      let segStart = -1;
      const closeSeg = (a, b) => { if (b > a) { fill.lineTo(pts[b][0], padT + ih); fill.lineTo(pts[a][0], padT + ih); fill.closePath(); } };
      for (let i = 0; i < pts.length; i++) {
        if (stamps && segStart >= 0 && stamps[i] - stamps[i-1] > 3) {
          closeSeg(segStart, i - 1);
          segStart = -1;
        }
        if (pts[i][1] == null) { if (segStart >= 0) closeSeg(segStart, i - 1); segStart = -1; continue; }
        if (segStart < 0) { segStart = i; path.moveTo(pts[i][0], pts[i][1]); fill.moveTo(pts[i][0], pts[i][1]); continue; }
        const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
        if (this.smooth) { const mx = (x0 + x1) / 2; path.bezierCurveTo(mx, y0, mx, y1, x1, y1); fill.bezierCurveTo(mx, y0, mx, y1, x1, y1); }
        else { path.lineTo(x1, y1); fill.lineTo(x1, y1); }
      }
      if (segStart >= 0) closeSeg(segStart, pts.length - 1);
      const g = ctx.createLinearGradient(0, padT, 0, padT + ih);
      g.addColorStop(0, s.color + (this.mini ? '44' : '55')); g.addColorStop(1, s.color + '00');
      ctx.fillStyle = g; ctx.fill(fill);
      ctx.strokeStyle = s.color; ctx.lineWidth = this.mini ? 1.8 : 2.2;
      ctx.stroke(path);
      // Leuchtpunkt genau am rechten Rand, gleitet auf der Kurve mit
      const [x1, y1] = pts[len - 1], [x0, y0] = pts[len - 2];
      if (y1 == null || y0 == null) return;
      let dy = y1;
      if (x1 > right && x1 !== x0) {
        const t = (right - x0) / (x1 - x0), e = t * t * (3 - 2 * t); // gleiche Glättung wie die Bezier-Kurve
        dy = y0 + (y1 - y0) * e;
      }
      if (!this.mini) { ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(Math.min(x1, right) - 1, dy, 3.5, 0, 7); ctx.fill(); }
    });
    ctx.restore();
    if (!this.mini && this.times && this.times.length > 1) {
      ctx.fillStyle = document.documentElement.dataset.theme === 'light' ? '#536782' : '#97a5bc'; ctx.font = '11px Inter, sans-serif'; ctx.textBaseline = 'alphabetic';
      const len = this.times.length, ticks = Math.min(6, len, Math.floor(iw / 80));
      if (ticks < 2) return;
      for (let k = 0; k < ticks; k++) {
        const i = Math.round(k * (len - 1) / (ticks - 1)), x = X(i, len);
        ctx.textAlign = k === 0 ? 'left' : k === ticks - 1 ? 'right' : 'center';
        ctx.fillText((this.timeFmt || (t => new Date(t * 1000).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })))(this.times[i]), x, h - 3);
      }
    }
    if (!this.mini && this.hover != null && this.hover > padL) {
      const len = this.data[0].length;
      const k = Math.round((right + off - this.hover) / step);
      const i = stamps ? stamps.findIndex((t, j) => Math.abs(X(j, len) - this.hover) <= step * .55) : len - 1 - k;
      if (i >= 0 && i < len) {
        const x = X(i, len);
        ctx.strokeStyle = 'rgba(140,155,190,.65)'; ctx.setLineDash([3, 4]);
        ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + ih); ctx.stroke(); ctx.setLineDash([]);
        const lines = this.series.map((s, si) => [s, this.data[si][i]]);
        const tl = this.times && this.times[i] ? (this.timeFmt || (t => new Date(t * 1000).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })))(this.times[i]) : null;
        if (tl) lines.unshift([{ label: '', color: 'transparent', time: tl }, null]);
        const bw = 170, bh = 12 + lines.length * 18;
        const bx = Math.min(x + 10, w - bw - 4), by = padT + 4;
        ctx.fillStyle = 'rgba(13,18,44,.92)'; ctx.strokeStyle = 'rgba(148,163,255,.25)';
        ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 8); ctx.fill(); ctx.stroke();
        ctx.textAlign = 'left'; ctx.font = '11px Inter, sans-serif';
        lines.forEach(([s, v], kk) => {
          if (s.time) { ctx.fillStyle = '#9aa3cf'; ctx.fillText(s.time, bx + 10, by + 12 + kk * 18); return; }
          ctx.fillStyle = s.color; ctx.fillRect(bx + 10, by + 12 + kk * 18 - 4, 8, 8);
          ctx.fillStyle = '#eef1ff'; ctx.fillText(`${s.label}: ${v == null ? '–' : this.unit(v)}`, bx + 24, by + 12 + kk * 18);
        });
      }
    }
  }
}

class BarChart {
  constructor(canvas, { series, unit = v => v, labels = [] }) {
    this.c = canvas; this.ctx = canvas.getContext('2d'); this.series = chartSeries(canvas, series); this.unit = unit; this.labels = labels; this.data = series.map(() => []);
    this.anim = 0;
    const resize = new ResizeObserver(() => this.draw());
    const recolor = () => { this.series = chartSeries(canvas, series); this.draw(); };
    window.addEventListener('appearancechange', recolor);
    onLeave(() => window.removeEventListener('appearancechange', recolor));
    resize.observe(canvas);
    onLeave(() => resize.disconnect());
  }
  set(labels, arrays) { this.labels = labels; this.data = arrays; this.anim = 0; this.animate(); }
  animate() { this.anim = Math.min(1, this.anim + 0.05); this.draw(); if (this.anim < 1) requestAnimationFrame(() => this.animate()); }
  draw() {
    const c = this.c, ctx = this.ctx, dpr = (window.devicePixelRatio || 1) * Zoom.scale(), w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    c.width = w * dpr; c.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const padL = 70, padB = 22, padT = 8, iw = w - padL - 6, ih = h - padB - padT;
    const max = Math.max(1, ...this.data.flat()) * 1.1;
    ctx.font = '11px Inter, sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let i = 0; i <= 4; i++) {
      const y = padT + ih - ih * i / 4;
      ctx.strokeStyle = 'rgba(130,150,180,.20)'; ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w, y); ctx.stroke();
      ctx.fillStyle = document.documentElement.dataset.theme === 'light' ? '#536782' : '#97a5bc'; ctx.fillText(this.unit(max * i / 4), padL - 8, y);
    }
    const n = this.labels.length; if (!n) return;
    const gw = iw / n, bw = Math.max(2, Math.min(18, gw / (this.series.length + 1)));
    const e = 1 - Math.pow(1 - this.anim, 3);
    this.labels.forEach((lb, i) => {
      this.series.forEach((s, si) => {
        const v = this.data[si][i] || 0, bh = ih * v / max * e;
        const x = padL + gw * i + gw / 2 - (bw * this.series.length) / 2 + si * bw, y = padT + ih - bh;
        const g = ctx.createLinearGradient(0, y, 0, padT + ih); g.addColorStop(0, s.color); g.addColorStop(1, s.color + '44');
        ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x, y, bw - 2, bh, [4, 4, 0, 0]); ctx.fill();
      });
      if (n <= 16 || i % Math.ceil(n / 12) === 0) { ctx.fillStyle = document.documentElement.dataset.theme === 'light' ? '#536782' : '#97a5bc'; ctx.textAlign = 'center'; ctx.fillText(lb, padL + gw * i + gw / 2, h - 9); }
    });
  }
}

/* Kleines Live-Diagramm ohne Achsen (gleitet wie die großen) */
function miniChart(canvas, color, max) {
  return new LineChart(canvas, { series: [{ label: '', color }], max, mini: true, points: 60 });
}

/* ---------- Weich laufende Zahlen */
function tweenNum(el, to, fmt, ms = 900) {
  if (!el) return;
  cancelAnimationFrame(el._raf);
  if (to == null || isNaN(to)) { el._v = el._cur = null; el.textContent = fmt(null); return; }
  const from = el._v == null ? to : (el._cur ?? el._v);
  el._v = to;
  if (from === to || reducedMotion.matches) {
    el._cur = to;
    const value = fmt(to);
    if (el.textContent !== value) el.textContent = value;
    return;
  }
  const t0 = performance.now();
  const step = t => {
    const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 2);
    el._cur = from + (to - from) * e;
    const value = fmt(el._cur);
    if (el.textContent !== value) el.textContent = value;
    if (k < 1 && el.isConnected) el._raf = requestAnimationFrame(step);
  };
  el._raf = requestAnimationFrame(step);
}

/* ---------- Konfetti nach Erfolgen */
function confetti() {
  if (reducedMotion.matches) return;
  const c = document.createElement('canvas'); c.className = 'confetti'; document.body.appendChild(c);
  const ctx = c.getContext('2d'); c.width = innerWidth; c.height = innerHeight;
  const cols = ['#a78bfa', '#22d3ee', '#34d399', '#f472b6', '#fbbf24'];
  const ps = Array.from({ length: 160 }, () => ({ x: innerWidth / 2, y: innerHeight / 2.4, vx: (Math.random() - .5) * 16, vy: Math.random() * -14 - 4, r: Math.random() * 6 + 3, c: cols[Math.random() * 5 | 0], a: Math.random() * 6, va: (Math.random() - .5) * .3 }));
  let f = 0;
  (function loop() {
    ctx.clearRect(0, 0, c.width, c.height);
    ps.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += .35; p.vx *= .99; p.a += p.va; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.globalAlpha = Math.max(0, 1 - f / 140); ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore(); });
    if (++f < 150) requestAnimationFrame(loop); else c.remove();
  })();
}
function countUp(el, to, fmt, ms = 1200) {
  if (reducedMotion.matches) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  (function step(t) { const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(to * e); if (k < 1) requestAnimationFrame(step); })(t0);
}

/* ---------- Live-Daten */
const Live = {
  last: null, hist: [], subs: new Set(),
  async start() {
    try {
      const d = await api('/api/live?history=1');
      this.hist = d.history || [];
      this.accept(d);
    } catch { this.status(false); }
    setTimeout(() => this.poll(), 1000);
  },
  status(ok) {
    const state = $('#liveState');
    if (state.dataset.live === String(ok)) return;
    state.dataset.live = String(ok);
    state.textContent = ok ? 'Live' : 'Pausiert';
    state.dataset.tip = ok ? 'Messwerte werden laufend aktualisiert' : 'Keine aktuellen Messwerte. Cleana versucht es erneut.';
  },
  accept(d) {
    const fresh = d.cpu != null && Date.now() / 1000 - d.t < 6;
    this.status(fresh);
    if (!fresh || d.t === this.last?.t) return;
    this.last = d;
    if (this.hist.at(-1)?.t !== d.t) {
      this.hist.push({ t: d.t, cpu: d.cpu, mem: d.mem, swap: d.swap, rx: d.rx, tx: d.tx, diskR: d.diskR, diskW: d.diskW, cpuTemp: d.cpuTemp, gpuUtil: d.gpu?.util, gpuTemp: d.gpu?.temp });
      if (this.hist.length > 600) this.hist.shift();
    }
    tweenNum($('#tbDown'), d.rx, rateF); tweenNum($('#tbUp'), d.tx, rateF);
    tweenNum($('#tbCpu'), d.cpu, pct); tweenNum($('#tbMem'), d.mem, pct);
    this.subs.forEach(f => { try { f(d); } catch (e) { console.error(e); } });
  },
  async poll() {
    try { this.accept(await api('/api/live')); }
    catch { this.status(false); }
    setTimeout(() => this.poll(), 1000);
  },
  on(f) { this.subs.add(f); return () => this.subs.delete(f); },
  series(key, n = 120) { return this.hist.slice(-n).map(h => h[key]); },
};

/* ---------- Router */
const NAV = [
  ['Überblick'],
  ['dashboard', 'Übersicht', 'grid', 'Systeminformationen werden geladen …'],
  ['performance', 'Leistung', 'activity', 'Live-Auslastung von Prozessor, Speicher, Laufwerken und Grafik'],
  ['history', 'Verlauf', 'clock', 'Langzeitverlauf von Auslastung, Temperaturen und Speicherplatz'],
  ['tips', 'Tipps', 'bulb', 'Vorschläge, berechnet aus den aktuellen Messwerten'],
  ['System'],
  ['health', 'Hardware & Sensoren', 'cpu', 'Alle Komponenten, Temperaturen, Lüfter, Grafikkarte und Akku'],
  ['processes', 'Prozesse', 'list', 'Laufende Programme – sortieren, suchen, beenden'],
  ['storage', 'Speicher', 'disk', 'Partitionen, Laufwerke und SMART-Gesundheit'],
  ['diskmap', 'Speicherplatz-Karte', 'grid', 'Welche Ordner wie viel Platz belegen – zum Hineinklicken'],
  ['startup', 'Autostart & Dienste', 'power', 'Was beim Start geladen wird, wie lange es dauert und wie es schneller geht'],
  ['security', 'Sicherheit', 'shield', 'Firewall, Updates, offene Ports und Zugänge als Ampel'],
  ['logs', 'Protokolle', 'file', 'Fehlermeldungen des Systems seit dem letzten Start'],
  ['Netzwerk'],
  ['network', 'Netzwerk', 'wifi', 'Verbindungen, Verkehr pro Programm, Geräte, WLAN und Datenverbrauch'],
  ['speed', 'Speedtest', 'gauge', 'Download, Upload und Latenz – auch automatisch nach Zeitplan'],
  ['Pflege'],
  ['clean', 'Bereinigung', 'sparkles', 'Speicherplatz zurückgewinnen – sicher und nachvollziehbar'],
  ['files', 'Duplikate & große Dateien', 'copy', 'Doppelte Dateien und große, lange unbenutzte Dateien finden'],
  ['repair', 'Reparatur & Updates', 'wrench', 'Probleme automatisch erkennen und beheben'],
  ['programs', 'Programme', 'package', 'Installationen überwachen und restlos deinstallieren'],
  ['Cleana'],
  ['settings', 'Wächter & Einstellungen', 'bell', 'Benachrichtigungen, Zeitpläne, automatische Pflege, Darstellung und Bericht'],
];
const Pages = {};
let current = null, cleanup = [];

/* Navigation mit ausklappbaren Bereichen (Zustand wird gemerkt) */
let navClosed = new Set();
try { navClosed = new Set(JSON.parse(localStorage.getItem('cleana-nav-closed') || '[]')); } catch (e) { /* */ }
function saveNavClosed() { try { localStorage.setItem('cleana-nav-closed', JSON.stringify([...navClosed])); } catch (e) { /* */ } }
function buildNav() {
  const groups = [];
  NAV.forEach(n => { if (n.length === 1) groups.push({ title: n[0], items: [] }); else groups[groups.length - 1].items.push(n); });
  $('#nav').innerHTML = groups.map(g => `<div class="nav-group ${navClosed.has(g.title) ? 'closed' : ''}" data-group="${esc(g.title)}">
      <button class="sect" aria-expanded="${!navClosed.has(g.title)}" data-toggle-group="${esc(g.title)}" title="Bereich ${esc(g.title)} auf-/zuklappen"><span>${g.title}</span><span class="badge grp-badge" hidden></span>${icon('chev', 'sect-chev')}</button>
      <div class="nav-items"><div class="nav-inner">${g.items.map(n => `<a href="#${n[0]}" aria-label="${esc(n[1])}" data-page="${n[0]}" data-tip-side="${esc(n[1])}">${icon(n[2])}<span>${n[1]}</span><span class="badge" id="nb-${n[0]}" hidden></span></a>`).join('')}</div></div>
    </div>`).join('');
  $('#nav').onclick = e => {
    const t = e.target.closest('[data-toggle-group]');
    if (t) {
      if (document.body.classList.contains('side-collapsed')) return;
      const grp = t.closest('.nav-group'), name = t.dataset.toggleGroup;
      grp.classList.toggle('closed');
      t.setAttribute('aria-expanded', String(!grp.classList.contains('closed')));
      grp.classList.contains('closed') ? navClosed.add(name) : navClosed.delete(name);
      saveNavClosed();
      return;
    }
    const a = e.target.closest('a[data-page]'); if (a) { e.preventDefault(); go(a.dataset.page); }
  };
}
function updateGroupBadges() {
  $$('.nav-group').forEach(g => {
    let sum = 0, cls = '';
    $$('a .badge', g).forEach(b => { if (!b.hidden) { sum += parseInt(b.textContent, 10) || 0; if (!cls) cls = b.className.replace('badge', '').trim(); } });
    const gb = g.querySelector('.grp-badge');
    gb.hidden = !sum; gb.textContent = sum; gb.className = 'badge grp-badge ' + cls;
  });
}
function setBadge(page, text, cls = '') {
  const b = document.getElementById('nb-' + page); if (!b) return;
  b.hidden = !text; b.textContent = text; b.className = 'badge ' + cls;
  updateGroupBadges();
}
function go(page, arg) {
  const n = NAV.find(x => x[0] === page) || NAV[1];
  cleanup.forEach(f => f()); cleanup = [];
  current = n[0];
  document.body.dataset.page = current;
  if (document.body.classList.contains('narrow')) setCollapsed(true, false);
  $$('#nav a').forEach(a => {
    const active = a.dataset.page === current;
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  const ag = document.querySelector(`#nav a[data-page="${current}"]`)?.closest('.nav-group');
  if (ag && ag.classList.contains('closed')) { ag.classList.remove('closed'); $('.sect', ag).setAttribute('aria-expanded', 'true'); navClosed.delete(ag.dataset.group); saveNavClosed(); }
  const activeLink = $('#nav a.active');
  if (current === 'dashboard') $('#nav').scrollTop = 0;
  else activeLink?.scrollIntoView({block: 'nearest', inline: 'nearest'});
  $('#pageTitle').textContent = n[1];
  $('#pageSub').textContent = n[3];
  const v = $('#view');
  v.scrollTo({top: 0, left: 0, behavior: 'instant'});
  v.innerHTML = '';
  v.onclick = v.oninput = v.onchange = null;   // Empfänger der vorigen Seite entfernen
  history.replaceState(null, '', `?token=${TOKEN}#${current}`);
  platformNote(current);
  (Pages[current] || (() => { v.innerHTML = '<div class="empty">Seite fehlt</div>'; }))(v, arg);
}

/* ---------- Hinweis auf Seiten, die Linux-Werkzeuge brauchen (unter Windows/macOS) */
const PLATFORM = document.documentElement.dataset.platform || 'linux';
const LINUX_ONLY = {
  repair: 'Reparaturen und Updates nutzen apt, dpkg und systemd.',
  programs: 'Installationsüberwachung und restloses Deinstallieren nutzen apt, flatpak und snap.',
  startup: 'Autostart und Dienste werden über systemd ausgelesen.',
  logs: 'Die Protokolle stammen aus dem systemd-Journal.',
  clean: 'Die Bereinigung kennt bisher nur die Zwischenspeicher und Paket-Reste von Linux.',
};
function platformNote(page) {
  const el = $('#platformNote');
  if (!el) return;
  const why = PLATFORM !== 'linux' && LINUX_ONLY[page];
  el.hidden = !why;
  if (why) el.innerHTML = `${icon('info')}<div><b>Unter ${PLATFORM === 'windows' ? 'Windows' : 'macOS'} noch nicht verfügbar.</b> ${esc(why)} Überwachung, Netzwerk, Speedtest, Prozesse, Speicher, Sicherheit und Verlauf stehen zur Verfügung.</div>`;
}
const onLeave = f => cleanup.push(f);
const every = (ms, f) => { f(); const t = setInterval(f, ms); onLeave(() => clearInterval(t)); };

/* ---------- Gesundheit in der Seitenleiste */
let overviewRequest, overviewTimer;
function refreshMini() {
  if (!overviewRequest) overviewRequest = loadOverview().finally(() => { overviewRequest = null; });
  return overviewRequest;
}

async function loadOverview() {
  clearTimeout(overviewTimer);
  let delay = 30000;
  try {
    const o = await api('/api/overview');
    const s = o.health.score;
    $('#miniScore').textContent = o.pending ? '…' : s + ' / 100';
    $('#miniLabel').textContent = o.pending ? 'wird geprüft' : o.health.label;
    if (o.pending) delay = 5000;
    const bar = $('#miniBar');
    bar.style.strokeDashoffset = 94.25 * (o.pending ? 1 : 1 - s / 100);
    bar.style.stroke = s >= 90 ? 'var(--green)' : s >= 75 ? 'var(--cyan)' : s >= 55 ? 'var(--amber)' : 'var(--red)';
    const warn = o.tips.filter(t => t.level === 'crit' || t.level === 'warn').length;
    setBadge('tips', warn ? String(warn) : '', warn ? 'amber' : '');
    const ups = o.insights.updates || 0;
    const rec = (o.insights.repairs || []).length;
    setBadge('repair', ups + rec ? String(ups + rec) : '', 'cyan');
    if (current === 'dashboard') renderOverview(o);
    return o;
  } catch (error) {
    console.error(error);
    delay = 5000;
    $('#miniLabel').textContent = 'Keine Daten';
    $('#miniScore').textContent = '–';
    $('#miniBar').style.strokeDashoffset = 94.25;
    if (current === 'dashboard') overviewUnavailable();
    return null;
  } finally {
    overviewTimer = setTimeout(refreshMini, delay);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  buildNav();
  Tip.init();
  CtxMenu.init();
  Controls.enhance();
  let enhPending = false;
  new MutationObserver(ms => {
    if (enhPending) return;
    for (const m of ms) for (const n of m.addedNodes) {
      if (n.nodeType === 1 && (n.matches('select, input[type=number]') || n.querySelector('select:not([data-enh]), input[type=number]:not([data-enh])'))) {
        enhPending = true;
        requestAnimationFrame(() => { enhPending = false; Controls.enhance(); });
        return;
      }
    }
  }).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('scroll', e => { if (e.target !== Controls.menu) Controls.close(); }, true);
  $('#themeBtn').onclick = toggleTheme;
  Appearance.apply();
  setCollapsed(preferredSidebar(), false);
  new ResizeObserver(layoutSidebar).observe(document.body);
  $('.main').addEventListener('pointerdown', () => {
    if (document.body.classList.contains('narrow')) setCollapsed(true, false);
  });
  $('#sideToggle').innerHTML = icon('chev');
  $('#sideToggle').style.transform = 'scaleX(-1)';
  $('#sideToggle').onclick = () => setCollapsed(!document.body.classList.contains('side-collapsed'));
  $('#fullBtn').innerHTML = icon('expand');
  $('#fullBtn').onclick = toggleFullscreen;
  document.addEventListener('fullscreenchange', () => {
    const on = !!document.fullscreenElement;
    document.body.classList.toggle('is-full', on);
    $('#fullBtn').innerHTML = icon(on ? 'shrink' : 'expand');
    $('#fullBtn').dataset.tip = on ? 'Vollbild beenden (F11)' : 'Vollbild (F11)';
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'F11') { e.preventDefault(); toggleFullscreen(); }
    if (e.key === 'F5') { e.preventDefault(); go(current); }
    if (e.ctrlKey && e.key.toLowerCase() === 'b') { e.preventDefault(); setCollapsed(!document.body.classList.contains('side-collapsed')); }
  });
  const prefs = api('/api/settings').catch(() => ({})).then(st => {
    Appearance.init(st);
    Zoom.init(st.zoomPercent);
  });
  $('#modalClose').innerHTML = icon('x');
  $('#modalClose').onclick = () => Modal.close();
  $('#modal').addEventListener('mousedown', e => { if (e.target.id === 'modal') Modal.close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').hidden) Modal.close(); });
  $('#refreshBtn').innerHTML = icon('refresh');
  $('#refreshBtn').onclick = async () => {
    const b = $('#refreshBtn'); b.classList.add('spin');
    const page = current;
    b.disabled = true;
    try {
      await api('/api/refresh', {});
      await new Promise(resolve => setTimeout(resolve, 900));
      if (page === current && page !== 'dashboard') go(page);
      await refreshMini();
    } catch { toast('Aktualisierung fehlgeschlagen', 'err'); }
    finally { b.classList.remove('spin'); b.disabled = false; }
  };
  $('#miniHealth').onclick = () => go('dashboard');
  Promise.all([prefs, Live.start()]).then(() => {
    go((location.hash || '#dashboard').slice(1));
    if (current !== 'dashboard') refreshMini();
  });
  window.addEventListener('hashchange', () => { const p = location.hash.slice(1); if (p && p !== current) go(p); });
});
