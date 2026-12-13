/* Cleana – Seiten Teil 3: Verlauf, Speicherplatz-Karte, Duplikate & große Dateien, Sicherheit, Wächter & Einstellungen */
'use strict';

const dateFmt = t => new Date(t * 1000).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
const dayTimeFmt = t => new Date(t * 1000).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' });

/* =================================================================== Verlauf */
Pages.history = async (v, rng) => {
  rng = rng || 'history24h';
  const R = rng.replace('history', '');
  v.innerHTML = `
  <div class="row between" style="margin-bottom:16px">
    <div class="tabs" style="margin:0" id="hTabs">${[['1h', '1 Stunde'], ['24h', '24 Stunden'], ['7d', '7 Tage'], ['30d', '30 Tage']].map(([k, l]) => `<button data-r="${k}" class="${k === R ? 'on' : ''}">${l}</button>`).join('')}</div>
    <span class="muted" id="hFirst"></span></div>
  <div class="grid g4" id="hStats">${'<div class="card"><div class="skeleton"></div></div>'.repeat(4)}</div>
  <div class="grid g2">
    <div class="card"><h3>${icon('cpu')} Prozessor <span class="right legend"><span><i style="background:${C.violet}"></i>Mittel</span><span><i style="background:${C.pink}"></i>Spitze</span></span></h3><canvas class="chart" id="hCpu"></canvas></div>
    <div class="card"><h3>${icon('layers')} Arbeitsspeicher & Swap <span class="right legend"><span><i style="background:${C.cyan}"></i>RAM</span><span><i style="background:${C.amber}"></i>Swap</span></span></h3><canvas class="chart" id="hMem"></canvas></div>
  </div>
  <div class="grid g2">
    <div class="card"><h3>${icon('thermo')} Temperaturen <span class="right legend"><span><i style="background:${C.amber}"></i>CPU</span><span><i style="background:${C.pink}"></i>Grafikkarte</span></span></h3><canvas class="chart" id="hTemp"></canvas></div>
    <div class="card"><h3>${icon('monitor')} Grafikkarte <span class="right legend"><span><i style="background:${C.pink}"></i>Mittel</span><span><i style="background:${C.violet}"></i>Spitze</span></span></h3><canvas class="chart" id="hGpu"></canvas></div>
  </div>
  <div class="grid g2">
    <div class="card"><h3>${icon('wifi')} Netzwerk <span class="right legend"><span><i style="background:${C.cyan}"></i>Download</span><span><i style="background:${C.pink}"></i>Upload</span></span></h3><canvas class="chart" id="hNet"></canvas></div>
    <div class="card"><h3>${icon('disk')} Laufwerks-Aktivität <span class="right legend"><span><i style="background:${C.green}"></i>Lesen</span><span><i style="background:${C.orange}"></i>Schreiben</span></span></h3><canvas class="chart" id="hDisk"></canvas></div>
  </div>
  <div class="card"><h3>${icon('disk')} Speicherplatz & Prognose</h3><p class="sub">Cleana speichert stündlich die Belegung jedes Laufwerks und berechnet daraus, wann es voll wäre.</p><div id="hDisks" class="grid g3" style="margin:0"></div></div>`;
  $('#hTabs').onclick = e => { const b = e.target.closest('button'); if (b) Pages.history(v, 'history' + b.dataset.r); };
  const [d, dd] = await Promise.all([api('/api/history?range=' + R), api('/api/history/disks')]);
  if (current !== 'history') return;
  const fmt = R === '1h' || R === '24h' ? null : (R === '7d' ? dayTimeFmt : dateFmt);
  const mk = (id, series, data, unit, max) => {
    const ch = new LineChart($('#' + id), { series, unit, max, points: Math.max(2, d.t.length), times: d.t, timeFmt: fmt });
    ch.set(data);
  };
  const pctU = x => nf0.format(x) + ' %', degU = x => nf0.format(x) + ' °C', rU = x => bytes(x, 0) + '/s';
  if (!d.t.length) {
    $('#hFirst').textContent = '';
    $('#hStats').innerHTML = `<div class="card" style="grid-column:1/-1"><div class="empty">${icon('clock')}<div>Der Verlauf beginnt gerade. Cleana speichert jede Minute einen Mittelwert – schon in wenigen Minuten erscheinen hier die ersten Kurven.</div></div></div>`;
  } else {
    $('#hFirst').textContent = `Aufzeichnung seit ${new Date(d.first * 1000).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}`;
    const sm = d.summary, st = (k, u) => sm[k].avg == null ? '–' : `${nf0.format(sm[k].avg)}<small>${u}</small>`;
    $('#hStats').innerHTML = `
      <div class="card"><div class="stat"><span class="l">Prozessor Ø / Spitze</span><span class="v">${st('cpu', '%')}</span><span class="l">Spitze ${sm.cpu.max != null ? nf0.format(sm.cpu.max) + ' %' : '–'}</span></div></div>
      <div class="card"><div class="stat"><span class="l">CPU-Temperatur Ø / Spitze</span><span class="v">${st('cpuTemp', '°C')}</span><span class="l">Spitze ${sm.cpuTemp.max != null ? nf0.format(sm.cpuTemp.max) + ' °C' : '–'}</span></div></div>
      <div class="card"><div class="stat"><span class="l">Arbeitsspeicher Ø / Spitze</span><span class="v">${st('mem', '%')}</span><span class="l">Spitze ${sm.mem.max != null ? nf0.format(sm.mem.max) + ' %' : '–'}</span></div></div>
      <div class="card"><div class="stat"><span class="l">Datenverkehr im Zeitraum</span><span class="v" style="font-size:20px">↓ ${bytes(sm.rxTotal)}</span><span class="l">↑ ${bytes(sm.txTotal)}</span></div></div>`;
  }
  mk('hCpu', [{ label: 'Mittel', color: C.violet }, { label: 'Spitze', color: C.pink }], [d.cpu, d.cpuMax], pctU, 100);
  mk('hMem', [{ label: 'RAM', color: C.cyan }, { label: 'Swap', color: C.amber }], [d.mem, d.swap], pctU, 100);
  mk('hTemp', [{ label: 'CPU', color: C.amber }, { label: 'GPU', color: C.pink }], [d.cpuTemp, d.gpuTemp], degU, 100);
  mk('hGpu', [{ label: 'Mittel', color: C.pink }, { label: 'Spitze', color: C.violet }], [d.gpuUtil, d.gpuUtilMax], pctU, 100);
  mk('hNet', [{ label: 'Download', color: C.cyan }, { label: 'Upload', color: C.pink }], [d.rx, d.tx], rU);
  mk('hDisk', [{ label: 'Lesen', color: C.green }, { label: 'Schreiben', color: C.orange }], [d.diskR, d.diskW], rU);
  $('#hDisks').innerHTML = dd.length ? dd.map((x, i) => {
    const pct = x.used / x.total * 100;
    const warn = x.daysLeft != null && x.daysLeft < 30;
    return `<div class="card hover" style="padding:16px"><div class="row between"><b>${esc(x.mount)}</b><span class="num">${nf0.format(pct)} %</span></div>
      <div class="meter ${meterCls(pct)}" style="margin:8px 0"><i data-w="${pct}"></i></div>
      <div class="muted" style="font-size:12.5px">${bytes(x.total - x.used)} frei von ${bytes(x.total)}</div>
      <canvas class="spark" id="dk${i}" style="height:54px"></canvas>
      <div style="font-size:12.5px;margin-top:6px;color:${warn ? 'var(--amber)' : 'var(--muted)'}">${x.trendPerDay != null && x.trendPerDay > 0 ? `+${bytes(x.trendPerDay)} pro Tag · ` : ''}${esc(x.forecastNote)}${x.fullAt ? `<br>Voraussichtlich voll am <b>${new Date(x.fullAt * 1000).toLocaleDateString('de-DE')}</b>` : ''}</div></div>`;
  }).join('') : `<div class="empty">${icon('disk')}<div>Noch keine Messung – die erste folgt innerhalb einer Stunde.</div></div>`;
  animateMeters($('#hDisks'));
  dd.forEach((x, i) => { const c = miniChart($('#dk' + i), C.cyan, x.total); c.points = Math.max(2, x.points.length); c.set([x.points.map(p => p[1])]); });
};

/* =================================================================== Speicherplatz-Karte */
function squarify(items, x, y, w, h) {
  const out = [];
  const total = items.reduce((a, i) => a + i.value, 0);
  if (!total || !items.length) return out;
  let rest = items.map(i => ({ ...i, area: i.value / total * w * h }));
  const worst = (row, len) => { const s = row.reduce((a, r) => a + r.area, 0), mx = Math.max(...row.map(r => r.area)), mn = Math.min(...row.map(r => r.area)); return Math.max(len * len * mx / (s * s), (s * s) / (len * len * mn)); };
  while (rest.length) {
    const len = Math.min(w, h);
    let row = [rest[0]], i = 1;
    while (i < rest.length && worst([...row, rest[i]], len) <= worst(row, len)) { row.push(rest[i]); i++; }
    const s = row.reduce((a, r) => a + r.area, 0);
    if (w >= h) { const cw = s / h; let cy = y; row.forEach(r => { const ch = r.area / cw; out.push({ ...r, x, y: cy, w: cw, h: ch }); cy += ch; }); x += cw; w -= cw; }
    else { const ch = s / w; let cx = x; row.forEach(r => { const cw2 = r.area / ch; out.push({ ...r, x: cx, y, w: cw2, h: ch }); cx += cw2; }); y += ch; h -= ch; }
    rest = rest.slice(row.length);
  }
  return out;
}
const TM_COLORS = { dir: ['#7c3aed', '#0891b2'], Bild: ['#db2777', '#f472b6'], Video: ['#ea580c', '#fb923c'], Audio: ['#16a34a', '#34d399'],
  Dokument: ['#2563eb', '#60a5fa'], Archiv: ['#ca8a04', '#fbbf24'], Datei: ['#475569', '#64748b'], loose: ['#334155', '#475569'], mount: ['#0f766e', '#14b8a6'] };
let dmRO = null;
// Pfade je Betriebssystem: Windows mit Laufwerksbuchstaben und „\\“, sonst „/“
const isWinPath = p => /^[A-Za-z]:/.test(p || '');
function pathRoots(st, parts, withSystem) {
  const home = st.home || `/home/${st.user}`;
  if (st.platform === 'windows')
    return [[home, 'Benutzerordner'], ...parts.map(p => [p.mount, 'Laufwerk ' + p.mount.replace(/\\$/, '')])];
  const ext = st.platform === 'macos' ? '/Volumes/' : '/media';
  return [[home, 'Benutzerordner'], ...(withSystem ? [['/', 'System (/)']] : []),
    ...parts.filter(p => p.mount.startsWith(ext)).map(p => [p.mount, p.mount.split('/').pop()])];
}
function pathCrumbs(start) {
  if (isWinPath(start)) {
    const segs = start.split(/[\\/]/).filter(Boolean);
    return segs.map((c, i) => [c, i === 0 ? c + '\\' : segs.slice(0, i + 1).join('\\')]);
  }
  const segs = start.split('/').filter(Boolean);
  return [['/', '/'], ...segs.map((c, i) => [c, '/' + segs.slice(0, i + 1).join('/')])];
}
const dmView = () => { try { return localStorage.getItem('cleana-dmview') || 'tiles'; } catch (e) { return 'tiles'; } };
Pages.diskmap = async (v, path) => {
  const rid = Pages.diskmap.rid = (Pages.diskmap.rid || 0) + 1;   // nur die neueste Anzeige darf zeichnen
  const stale = () => rid !== Pages.diskmap.rid || current !== 'diskmap';
  if (dmRO) { dmRO.disconnect(); dmRO = null; }
  const st = (await api('/api/system')).static;
  const parts = (await api('/api/disks')).partitions;
  if (stale()) return;
  const roots = pathRoots(st, parts, true);
  const start = path || roots[0][0];
  const activeRoot = roots.map(r => r[0]).filter(r => start.startsWith(r)).sort((a, b) => b.length - a.length)[0];
  v.innerHTML = `
  <div class="card"><div class="row between" style="margin-bottom:14px">
      <div class="chips" id="dmRoots">${roots
        .map(([p, l]) => `<button class="chip ${p === activeRoot ? 'on' : ''}" data-p="${esc(p)}">${esc(l)}</button>`).join('')}</div>
      <div class="row"><div class="tabs" id="dmViews" style="margin:0">${[['tiles', 'Kacheln', 'grid'], ['ring', 'Ring', 'disk'], ['bars', 'Balken', 'list']].map(([k, l, ic]) => `<button data-view="${k}" class="${dmView() === k ? 'on' : ''}">${icon(ic)} ${l}</button>`).join('')}</div>
        <button class="btn sm" id="dmOpen">${icon('folder')} Im Dateimanager öffnen</button></div></div>
    <div class="crumbs" id="dmCrumbs"></div>
    <div class="treemap" id="dmMap" style="margin-top:12px"><div class="empty" style="padding-top:180px"><div class="scanner" style="width:110px;height:110px"><span id="dmScan">…</span></div>Messe Ordnergrößen …</div></div>
    <div class="legend" style="margin-top:12px">${[['Ordner', 'dir'], ['Bilder', 'Bild'], ['Videos', 'Video'], ['Audio', 'Audio'], ['Dokumente', 'Dokument'], ['Archive', 'Archiv'], ['Sonstige Dateien', 'Datei'], ['Anderes Laufwerk', 'mount']].map(([l, k]) => `<span><i style="background:linear-gradient(135deg,${TM_COLORS[k][0]},${TM_COLORS[k][1]})"></i>${l}</span>`).join('')}</div>
  </div>
  <div class="card"><h3>${icon('list')} Inhalt <span class="right" id="dmSum"></span></h3><div class="list" id="dmList"></div></div>`;
  $('#dmRoots').onclick = e => { const b = e.target.closest('[data-p]'); if (b) Pages.diskmap(v, b.dataset.p); };
  $('#dmCrumbs').innerHTML = pathCrumbs(start).map(([c, p], i) => `${i ? '<span class="dim">›</span>' : ''}<a data-p="${esc(p)}">${esc(c)}</a>`).join('');
  $('#dmCrumbs').onclick = e => { const a = e.target.closest('[data-p]'); if (a) Pages.diskmap(v, a.dataset.p); };
  $('#dmOpen').onclick = () => api('/api/open', { path: start });
  let res = await api('/api/files/last?kind=' + encodeURIComponent('map:' + start));
  if (stale()) return;
  if (!res || Date.now() / 1000 - (res.t || 0) > 600) {
    const j = await runJob('/api/files/map', { path: start }, { quiet: true, title: 'Ordnergrößen messen', onTick: x => { const el = $('#dmScan'); if (el && x.result?.scanned) el.textContent = nf0.format(x.result.scanned); } });
    if (stale()) return;
    if (!j || j.status !== 'done') { $('#dmMap').innerHTML = `<div class="empty" style="padding-top:180px">${icon('alert')}<div>${esc(j?.log?.slice(-1)[0] || 'Ordner konnte nicht gelesen werden.')}</div></div>`; return; }
    res = j.result; res.t = Date.now() / 1000;
  }
  const items = res.children.filter(c => c.size > 0);
  const total = items.reduce((a, c) => a + c.size, 0);
  $('#dmSum').textContent = `${bytes(total)} in ${res.children.length} Einträgen${res.fs ? ` · Laufwerk: ${bytes(res.fs.free)} frei von ${bytes(res.fs.total)}` : ''}`;
  const colorOf = r => {
    const k = r.mount ? 'mount' : r.loose ? 'loose' : r.dir ? 'dir' : (r.kind || 'Datei');
    let [c1, c2] = TM_COLORS[k];
    if (k === 'dir') { let hh = 0; for (const ch of r.name) hh = (hh * 31 + ch.charCodeAt(0)) % 997; const hue = 200 + hh % 90; c1 = `hsl(${hue} 70% 52%)`; c2 = `hsl(${hue + 35} 75% 42%)`; }
    return [c1, c2];
  };
  const tipOf = r => `${r.name}\n${bytes(r.size)} · ${nf1.format(r.size / total * 100)} %${r.dir ? `\n${nf0.format(r.count)} Dateien` : ''}${r.dir ? '\nKlicken zum Öffnen' : ''}`;
  const openItem = r => { if (r && r.dir) Pages.diskmap(v, r.path); };
  const drawTiles = map => {
    map.className = 'treemap';
    const W = map.clientWidth, Hh = map.clientHeight;
    const rects = squarify(items.slice(0, 120).map(c => ({ ...c, value: c.size })), 0, 0, W, Hh);
    map.innerHTML = rects.map((r, i) => {
      const [c1, c2] = colorOf(r);
      const small = r.w < 80 || r.h < 44;
      return `<div class="tm ${small ? 'small' : ''}" data-i="${i}" ${r.loose ? '' : `data-path="${esc(r.path)}" data-dir="${r.dir ? 1 : 0}"`} style="left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;background:linear-gradient(135deg,${c1},${c2});animation-delay:${Math.min(i, 40) * 12}ms"
        title="${esc(tipOf(r))}"><b>${esc(r.name)}</b><span>${bytes(r.size)}</span></div>`;
    }).join('') || `<div class="empty" style="padding-top:180px">Dieser Ordner ist leer.</div>`;
    map.onclick = e => { const t = e.target.closest('.tm'); if (t) openItem(rects[+t.dataset.i]); };
  };
  const drawRing = map => {
    map.className = 'dm-ring';
    const top = items.slice(0, 14), restSize = items.slice(14).reduce((a, c) => a + c.size, 0);
    const segs = restSize > 0 ? [...top, { name: `${items.length - 14} weitere`, size: restSize, loose: true, rest: true }] : top;
    const R = 120, SW = 46, C = 2 * Math.PI * R;
    let acc = 0;
    const arcs = segs.map((r, i) => {
      const frac = r.size / total, len = Math.max(0, frac * C - (segs.length > 1 ? 2 : 0));
      const [c1] = colorOf(r);
      const a = `<circle class="dm-seg" data-i="${i}" cx="160" cy="160" r="${R}" fill="none" stroke="${c1}" stroke-width="${SW}" stroke-dasharray="0 ${C}" data-len="${len}" stroke-dashoffset="${-acc * C}" style="transition:stroke-dasharray .9s cubic-bezier(.2,.8,.2,1) ${i * 45}ms"></circle>`;
      acc += frac;
      return a;
    }).join('');
    map.innerHTML = segs.length ? `<div class="dm-ring-svg"><svg viewBox="0 0 320 320">
        <circle cx="160" cy="160" r="${R}" fill="none" stroke="rgba(255,255,255,.05)" stroke-width="${SW}"/>
        <g transform="rotate(-90 160 160)">${arcs}</g></svg>
        <div class="dm-ring-center"><b id="rcBig">${bytes(total)}</b><span id="rcSmall">${items.length} Einträge</span></div></div>
      <div class="dm-legend">${segs.map((r, i) => { const [c1, c2] = colorOf(r); return `<div class="dm-leg ${r.dir ? 'clickable' : ''}" data-i="${i}" ${r.loose ? '' : `data-path="${esc(r.path)}" data-dir="${r.dir ? 1 : 0}"`} title="${esc(tipOf(r))}">
        <i style="background:linear-gradient(135deg,${c1},${c2})"></i><span class="nm">${esc(r.name)}</span><span class="pc">${nf1.format(r.size / total * 100)} %</span><span class="sz">${bytes(r.size)}</span></div>`; }).join('')}</div>`
      : `<div class="empty" style="padding-top:180px">Dieser Ordner ist leer.</div>`;
    requestAnimationFrame(() => requestAnimationFrame(() => $$('.dm-seg', map).forEach(c => { c.style.strokeDasharray = `${c.dataset.len} ${C}`; })));
    const hi = i => {
      $$('.dm-seg', map).forEach(c => c.classList.toggle('dim', i != null && c.dataset.i !== String(i)));
      $$('.dm-leg', map).forEach(l => l.classList.toggle('on', l.dataset.i === String(i)));
      const r = i != null ? segs[+i] : null;
      $('#rcBig').textContent = r ? bytes(r.size) : bytes(total);
      $('#rcSmall').textContent = r ? `${r.name.length > 26 ? r.name.slice(0, 25) + '…' : r.name} · ${nf1.format(r.size / total * 100)} %` : `${items.length} Einträge`;
    };
    map.onmouseover = e => { const t = e.target.closest('[data-i]'); hi(t ? t.dataset.i : null); };
    map.onmouseleave = () => hi(null);
    map.onclick = e => { const t = e.target.closest('[data-i]'); if (t) openItem(segs[+t.dataset.i]); };
  };
  const drawBars = map => {
    map.className = 'dm-bars';
    const list = items.slice(0, 40), mx = Math.max(1, ...list.map(c => c.size));
    map.innerHTML = list.map((r, i) => { const [c1, c2] = colorOf(r); return `<div class="dm-bar ${r.dir ? 'clickable' : ''}" data-i="${i}" ${r.loose ? '' : `data-path="${esc(r.path)}" data-dir="${r.dir ? 1 : 0}"`} title="${esc(tipOf(r))}">
        <span class="nm">${icon(r.dir ? 'folder' : 'file')}<span>${esc(r.name)}</span></span>
        <span class="track"><i style="background:linear-gradient(90deg,${c1},${c2});transition-delay:${Math.min(i, 30) * 25}ms" data-w="${r.size / mx * 100}"></i></span>
        <span class="sz">${bytes(r.size)}</span><span class="pc">${nf1.format(r.size / total * 100)} %</span></div>`; }).join('')
      + (items.length > 40 ? `<p class="muted" style="margin:10px 0 0;font-size:12.5px">Die 40 größten von ${items.length} Einträgen.</p>` : '')
      || `<div class="empty">Dieser Ordner ist leer.</div>`;
    requestAnimationFrame(() => requestAnimationFrame(() => $$('.dm-bar .track i', map).forEach(x => { x.style.width = x.dataset.w + '%'; })));
    map.onclick = e => { const t = e.target.closest('.dm-bar'); if (t) openItem(list[+t.dataset.i]); };
  };
  let lastView = null, lastW = 0;
  const draw = force => {
    const map = $('#dmMap'); if (!map) return;
    const view = dmView();
    // Ring/Balken nur bei Ansichtswechsel neu zeichnen (sonst würde jede Größenänderung die Animation neu starten)
    if (!force && view === lastView && view !== 'tiles' && Math.abs(map.clientWidth - lastW) < 40) return;
    lastView = view; lastW = map.clientWidth;
    map.onmouseover = map.onmouseleave = null;
    ({ tiles: drawTiles, ring: drawRing, bars: drawBars })[view](map);
  };
  $('#dmViews').onclick = e => {
    const b = e.target.closest('[data-view]'); if (!b) return;
    try { localStorage.setItem('cleana-dmview', b.dataset.view); } catch (x) { /* */ }
    $$('#dmViews button').forEach(x => x.classList.toggle('on', x === b));
    draw(true);
  };
  draw();
  dmRO = new ResizeObserver(() => { if (!stale()) draw(); }); dmRO.observe($('#dmMap')); onLeave(() => { if (dmRO) { dmRO.disconnect(); dmRO = null; } });
  $('#dmList').innerHTML = res.children.slice(0, 80).map(c => `<div class="li">
    <div class="app-ic" style="background:linear-gradient(135deg,${TM_COLORS[c.mount ? 'mount' : c.loose ? 'loose' : c.dir ? 'dir' : (c.kind || 'Datei')].join(',')})">${icon(c.dir ? 'folder' : 'file')}</div>
    <div class="grow"><div class="ttl" style="overflow-wrap:anywhere">${esc(c.name)}</div><div class="desc">${c.mount ? 'eigenes Laufwerk' : c.dir ? nf0.format(c.count) + ' Dateien' : esc(c.kind || '')}</div>
      <div class="meter thin" style="margin-top:6px"><i data-w="${total ? c.size / total * 100 : 0}"></i></div></div>
    <span class="size">${bytes(c.size)}</span>
    ${c.dir && !c.mount ? `<button class="btn sm" data-dm-open="${esc(c.path)}">Öffnen</button>` : ''}
    ${!c.loose ? `<button class="icon-btn" data-reveal="${esc(c.path)}" title="Im Dateimanager zeigen">${icon('folder')}</button>
      <button class="icon-btn" data-trash="${esc(c.path)}" title="In den Papierkorb verschieben">${icon('trash')}</button>` : ''}</div>`).join('');
  animateMeters($('#dmList'));
  $('#dmList').onclick = async e => {
    const g = e.target.closest('[data-dm-open]'); if (g) { Pages.diskmap(v, g.dataset.dmOpen); return; }
    const r = e.target.closest('[data-reveal]'); if (r) { api('/api/open', { path: r.dataset.reveal }); return; }
    const t = e.target.closest('[data-trash]');
    if (t && await confirmBox('In den Papierkorb?', `<p class="mono" style="overflow-wrap:anywhere">${esc(t.dataset.trash)}</p><p class="muted">Lässt sich aus dem Papierkorb wiederherstellen.</p>`, 'In den Papierkorb', true)) {
      const x = await api('/api/files/trash', { paths: [t.dataset.trash] });
      if (x.ok.length) { toast('In den Papierkorb verschoben', 'ok'); Pages.diskmap(v, start); } else toast(esc(x.failed[0]?.why || 'Fehlgeschlagen'), 'err');
    }
  };
};

/* =================================================================== Duplikate & große Dateien */
Pages.files = (v, tab) => {
  tab = tab || 'dupes';
  v.innerHTML = `<div class="tabs" id="fTabs"><button data-t="dupes">Doppelte Dateien</button><button data-t="large">Große, alte Dateien</button></div><div id="fBody"></div>`;
  $$('#fTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
  $('#fTabs').onclick = e => { const b = e.target.closest('button'); if (b) Pages.files(v, b.dataset.t); };
  (tab === 'dupes' ? filesDupes : filesLarge)($('#fBody'));
};

async function rootChips() {
  const parts = (await api('/api/disks')).partitions;
  return pathRoots((await api('/api/system')).static, parts, false);
}

async function filesDupes(el) {
  const roots = await rootChips();
  const sel = new Set([roots[0][0]]);
  let minMb = 1;
  const last = await api('/api/files/last?kind=dupes');
  el.innerHTML = `<div class="card glow"><div class="row between">
      <div><h3 style="margin-bottom:6px">${icon('copy')} Doppelte Dateien finden</h3><p class="sub" style="margin:0">Vergleicht den Inhalt (nicht nur Namen). Gelöscht wird nur, was du auswählst – und zwar in den Papierkorb.</p></div>
      <button class="btn primary big" id="dStart">${icon('search')} Suche starten</button></div>
    <div class="row" style="margin-top:16px"><span class="muted">Wo suchen:</span><div class="chips" id="dRoots">${roots.map(([p, l]) => `<button class="chip ${sel.has(p) ? 'on' : ''}" data-p="${esc(p)}" title="${esc(p)}">${esc(l)}</button>`).join('')}</div>
      <span class="muted" style="margin-left:12px">Mindestgröße:</span><div class="chips" id="dMin">${[[0.1, '100 KB'], [1, '1 MB'], [10, '10 MB'], [100, '100 MB']].map(([m, l]) => `<button class="chip ${m === minMb ? 'on' : ''}" data-m="${m}">${l}</button>`).join('')}</div></div></div>
  <div id="dRes"></div>`;
  $('#dRoots').onclick = e => { const b = e.target.closest('[data-p]'); if (!b) return; sel.has(b.dataset.p) ? sel.delete(b.dataset.p) : sel.add(b.dataset.p); b.classList.toggle('on'); };
  $('#dMin').onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; minMb = +b.dataset.m; $$('#dMin .chip').forEach(c => c.classList.toggle('on', c === b)); };
  const render = res => {
    const chosen = new Set();
    $('#dRes').innerHTML = `<div class="card"><div class="row between" style="margin-bottom:12px">
        <div><b style="font-size:18px">${nf0.format(res.groupCount)} Gruppen</b> <span class="muted">· ${bytes(res.wasted)} doppelt belegt · ${nf0.format(res.scanned)} Dateien geprüft · ${ago(res.finished)}</span></div>
        <div class="row"><button class="btn sm" id="dKeepOld" title="In jeder Gruppe bleibt die älteste Datei, alle anderen werden ausgewählt">Alle außer ältester wählen</button>
        <button class="btn sm" id="dKeepNew" title="In jeder Gruppe bleibt die neueste Datei, alle anderen werden ausgewählt">Alle außer neuester wählen</button>
        <button class="btn sm" id="dNone">Auswahl leeren</button></div></div>
      <div class="row between" style="margin-bottom:10px"><span class="muted" id="dSel">Nichts ausgewählt</span><button class="btn danger" id="dTrash" disabled>${icon('trash')} Ausgewählte in den Papierkorb</button></div>
      <div id="dGroups">${res.groups.slice(0, 300).map((g, gi) => `<div class="clean-cat open" style="padding:12px 14px">
        <div class="row" style="margin-bottom:8px">${g.kind === 'Bild' ? `<img class="thumb" loading="lazy" src="/api/thumb?token=${TOKEN}&path=${encodeURIComponent(g.files[0].path)}" alt="">` : `<div class="app-ic" style="background:linear-gradient(135deg,${TM_COLORS[g.kind] ? TM_COLORS[g.kind].join(',') : '#475569,#64748b'})">${icon('file')}</div>`}
          <div class="grow" style="flex:1"><b>${esc(g.files[0].path.split('/').pop())}</b><div class="muted" style="font-size:12.5px">${g.files.length}× ${bytes(g.size)} · ${esc(g.kind)} · ${bytes(g.wasted)} doppelt</div></div></div>
        ${g.files.map((f, fi) => `<label class="clean-item"><input type="checkbox" data-g="${gi}" data-f="${fi}"><div style="flex:1;min-width:0"><div class="mono ell" title="${esc(f.path)}">${esc(f.path)}</div><div class="dim" style="font-size:11.5px">geändert ${dt(f.mtime)}${fi === 0 ? ' · älteste' : fi === g.files.length - 1 ? ' · neueste' : ''}</div></div>
          <button class="icon-btn" data-reveal="${esc(f.path)}" title="Im Dateimanager zeigen">${icon('folder')}</button></label>`).join('')}</div>`).join('')}
        ${res.groups.length > 300 ? `<p class="muted">Es werden die 300 größten Gruppen angezeigt.</p>` : ''}</div></div>`;
    if (!res.groups.length) { $('#dRes').innerHTML = `<div class="card"><div class="empty">${icon('check')}<div>Keine doppelten Dateien gefunden.</div></div></div>`; return; }
    const update = () => {
      chosen.clear();
      let size = 0;
      $$('#dGroups input[data-g]').forEach(c => { if (c.checked) { const f = res.groups[+c.dataset.g].files[+c.dataset.f]; chosen.add(f.path); size += res.groups[+c.dataset.g].size; } });
      $('#dSel').textContent = chosen.size ? `${chosen.size} Dateien ausgewählt · ${bytes(size)}` : 'Nichts ausgewählt';
      $('#dTrash').disabled = !chosen.size;
      // Schutz: nie alle Exemplare einer Gruppe
      res.groups.slice(0, 300).forEach((g, gi) => {
        const boxes = $$(`#dGroups input[data-g="${gi}"]`);
        const all = boxes.every(b => b.checked);
        if (all && boxes.length) { boxes[boxes.length - 1].checked = false; toast('Mindestens ein Exemplar jeder Datei bleibt erhalten', ''); update(); }
      });
    };
    const pick = keepNewest => { res.groups.slice(0, 300).forEach((g, gi) => $$(`#dGroups input[data-g="${gi}"]`).forEach((b, i) => { b.checked = keepNewest ? i !== g.files.length - 1 : i !== 0; })); update(); };
    $('#dKeepOld').onclick = () => pick(false);
    $('#dKeepNew').onclick = () => pick(true);
    $('#dNone').onclick = () => { $$('#dGroups input[data-g]').forEach(b => { b.checked = false; }); update(); };
    $('#dGroups').onchange = update;
    $('#dGroups').onclick = e => { const r = e.target.closest('[data-reveal]'); if (r) { e.preventDefault(); api('/api/open', { path: r.dataset.reveal }); } };
    $('#dTrash').onclick = async () => {
      if (!await confirmBox('In den Papierkorb verschieben?', `<p>${chosen.size} Dateien werden in den Papierkorb verschoben und lassen sich von dort wiederherstellen.</p>`, 'In den Papierkorb', true)) return;
      const r = await api('/api/files/trash', { paths: [...chosen] });
      toast(`${r.ok.length} Dateien im Papierkorb${r.failed.length ? `, ${r.failed.length} übersprungen` : ''}`, r.failed.length ? 'err' : 'ok');
      res.groups = res.groups.map(g => ({ ...g, files: g.files.filter(f => !r.ok.includes(f.path)) })).filter(g => g.files.length > 1);
      res.groupCount = res.groups.length; res.wasted = res.groups.reduce((a, g) => a + g.size * (g.files.length - 1), 0);
      render(res);
    };
  };
  if (last) render(last);
  $('#dStart').onclick = async () => {
    if (!sel.size) { toast('Bitte mindestens einen Ort wählen', 'err'); return; }
    $('#dRes').innerHTML = `<div class="card" style="text-align:center"><div class="scanner"><span id="dProg">0 %</span></div><p class="muted" id="dPhase">Suche Dateien …</p></div>`;
    const j = await runJob('/api/files/dupes', { roots: [...sel], minMb }, { quiet: true, title: 'Duplikatsuche', onTick: x => {
      const p = $('#dProg'); if (p) p.textContent = nf0.format(x.progress * 100) + ' %';
      const ph = $('#dPhase'); if (ph && x.result) ph.textContent = x.result.phase ? `${x.result.phase} · ${nf0.format(x.result.files || x.result.groups || 0)}` : '';
    } });
    if (current === 'files' && j?.status === 'done') render(j.result);
  };
}

async function filesLarge(el) {
  const roots = await rootChips();
  const sel = new Set(roots.map(r => r[0]));
  let minMb = 500, days = 365;
  const last = await api('/api/files/last?kind=large');
  el.innerHTML = `<div class="card glow"><div class="row between">
      <div><h3 style="margin-bottom:6px">${icon('clock')} Große, lange unbenutzte Dateien</h3><p class="sub" style="margin:0">Findet Platzfresser, die du seit langem nicht geöffnet oder geändert hast.</p></div>
      <button class="btn primary big" id="lStart">${icon('search')} Suche starten</button></div>
    <div class="row" style="margin-top:16px;gap:14px"><span class="muted">Wo:</span><div class="chips" id="lRoots">${roots.map(([p, l]) => `<button class="chip on" data-p="${esc(p)}" title="${esc(p)}">${esc(l)}</button>`).join('')}</div>
      <span class="muted">Größer als:</span><div class="chips" id="lMin">${[[100, '100 MB'], [500, '500 MB'], [1024, '1 GB'], [5120, '5 GB']].map(([m, l]) => `<button class="chip ${m === minMb ? 'on' : ''}" data-m="${m}">${l}</button>`).join('')}</div>
      <span class="muted">Unbenutzt seit:</span><div class="chips" id="lDays">${[[90, '3 Monaten'], [180, '6 Monaten'], [365, '1 Jahr'], [730, '2 Jahren']].map(([d, l]) => `<button class="chip ${d === days ? 'on' : ''}" data-d="${d}">${l}</button>`).join('')}</div></div></div>
  <div id="lRes"></div>`;
  $('#lRoots').onclick = e => { const b = e.target.closest('[data-p]'); if (!b) return; sel.has(b.dataset.p) ? sel.delete(b.dataset.p) : sel.add(b.dataset.p); b.classList.toggle('on'); };
  $('#lMin').onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; minMb = +b.dataset.m; $$('#lMin .chip').forEach(c => c.classList.toggle('on', c === b)); };
  $('#lDays').onclick = e => { const b = e.target.closest('[data-d]'); if (!b) return; days = +b.dataset.d; $$('#lDays .chip').forEach(c => c.classList.toggle('on', c === b)); };
  const render = res => {
    if (!res.files.length) { $('#lRes').innerHTML = `<div class="card"><div class="empty">${icon('check')}<div>Nichts gefunden (größer als ${bytes(res.minMb * 1048576)}, ${res.days} Tage unbenutzt).</div></div></div>`; return; }
    $('#lRes').innerHTML = `<div class="card"><div class="row between" style="margin-bottom:12px"><div><b style="font-size:18px">${nf0.format(res.count)} Dateien · ${bytes(res.total)}</b> <span class="muted">· ${ago(res.finished)}</span></div>
      <div class="row"><span class="muted" id="lSel">Nichts ausgewählt</span><button class="btn danger" id="lTrash" disabled>${icon('trash')} In den Papierkorb</button></div></div>
      <div class="table-wrap" style="max-height:calc(100vh - 380px)"><table><thead><tr><th style="width:36px"></th><th>Datei</th><th>Art</th><th class="r">Größe</th><th class="r">Zuletzt benutzt</th><th style="width:50px"></th></tr></thead><tbody>
      ${res.files.map((f, i) => `<tr><td><input type="checkbox" data-i="${i}"></td><td><b>${esc(f.path.split('/').pop())}</b><span class="ell dim mono" title="${esc(f.path)}">${esc(f.path)}</span></td><td><span class="badge gray">${esc(f.kind)}</span></td>
        <td class="r">${bytes(f.size)}</td><td class="r">${new Date(f.last * 1000).toLocaleDateString('de-DE')}</td><td><button class="icon-btn" data-reveal="${esc(f.path)}" title="Im Dateimanager zeigen">${icon('folder')}</button></td></tr>`).join('')}</tbody></table></div></div>`;
    const upd = () => { const c = $$('#lRes input[data-i]').filter(x => x.checked); const s = c.reduce((a, x) => a + res.files[+x.dataset.i].size, 0); $('#lSel').textContent = c.length ? `${c.length} ausgewählt · ${bytes(s)}` : 'Nichts ausgewählt'; $('#lTrash').disabled = !c.length; };
    $('#lRes').onchange = upd;
    $('#lRes').onclick = async e => {
      const r = e.target.closest('[data-reveal]'); if (r) { api('/api/open', { path: r.dataset.reveal }); return; }
      if (e.target.closest('#lTrash')) {
        const paths = $$('#lRes input[data-i]').filter(x => x.checked).map(x => res.files[+x.dataset.i].path);
        if (!await confirmBox('In den Papierkorb verschieben?', `<p>${paths.length} Dateien werden in den Papierkorb verschoben (wiederherstellbar).</p>`, 'In den Papierkorb', true)) return;
        const x = await api('/api/files/trash', { paths });
        toast(`${x.ok.length} Dateien im Papierkorb${x.failed.length ? `, ${x.failed.length} übersprungen` : ''}`, x.failed.length ? 'err' : 'ok');
        res.files = res.files.filter(f => !x.ok.includes(f.path)); res.count = res.files.length; res.total = res.files.reduce((a, f) => a + f.size, 0);
        render(res);
      }
    };
  };
  if (last) render(last);
  $('#lStart').onclick = async () => {
    if (!sel.size) { toast('Bitte mindestens einen Ort wählen', 'err'); return; }
    $('#lRes').innerHTML = `<div class="card" style="text-align:center"><div class="scanner"><span id="lProg">…</span></div><p class="muted">Durchsuche Laufwerke …</p></div>`;
    const j = await runJob('/api/files/large', { roots: [...sel], minMb, days }, { quiet: true, title: 'Große Dateien suchen', onTick: x => { const p = $('#lProg'); if (p && x.result?.files) p.textContent = nf0.format(x.result.files); } });
    if (current === 'files' && j?.status === 'done') render(j.result);
  };
}

/* =================================================================== Sicherheit */
Pages.security = async v => {
  v.innerHTML = `<div class="skeleton" style="height:180px"></div>`;
  const d = await api('/api/security');
  if (current !== 'security') return;
  const lbl = { ok: 'In Ordnung', info: 'Hinweis', warn: 'Warnung', crit: 'Kritisch' };
  v.innerHTML = `
  <div class="grid g-12">
    <div class="card glow health-hero">${ringHTML('sr')}<div class="health-label">${d.score >= 90 ? 'Gut geschützt' : d.score >= 60 ? 'Verbesserungswürdig' : 'Handlungsbedarf'}</div>
      <div class="row" style="justify-content:center">${['crit', 'warn', 'info', 'ok'].map(k => `<span class="badge ${{ crit: 'red', warn: 'amber', info: 'cyan', ok: 'green' }[k]}">${d.counts[k]} ${lbl[k]}</span>`).join('')}</div>
      <button class="btn sm" id="secRe">${icon('refresh')} Neu prüfen</button></div>
    <div class="card"><h3>${icon('shield')} Prüfpunkte</h3><div class="list">${d.items.map(i => `<div class="li">
      <span class="status-dot st-${i.status}"></span>
      <div class="grow"><div class="ttl">${esc(i.title)} <span class="badge ${{ crit: 'red', warn: 'amber', info: 'cyan', ok: 'green' }[i.status]}">${lbl[i.status]}</span></div><div class="desc">${esc(i.detail)}</div></div>
      ${i.fix ? `<button class="btn sm ${i.status === 'crit' ? 'primary' : ''}" data-fix="${i.fix}">${esc(i.fixLabel || 'Beheben')}</button>` : i.page ? `<button class="btn sm" data-go="${i.page}">${esc(i.fixLabel || 'Öffnen')}</button>` : ''}</div>`).join('')}</div></div>
  </div>`;
  setRing('sr', d.score);
  $('#sr-v').nextElementSibling.textContent = 'Sicherheitswert';
  $('#secRe').onclick = async () => { await api('/api/refresh', {}); Pages.security(v); };
  v.onclick = async e => {
    const g = e.target.closest('[data-go]'); if (g) { go(g.dataset.go); return; }
    const f = e.target.closest('[data-fix]'); if (!f) return;
    const r = await api('/api/security/fix', { fix: f.dataset.fix });
    if (r.job) { await runJob(null, null, { title: 'Sicherheit', existing: r.job }); Modal.onClose = () => current === 'security' && Pages.security(v); }
    else { toast(esc(r.msg || ''), r.ok ? 'ok' : 'err'); setTimeout(() => current === 'security' && Pages.security(v), 800); }
  };
};

/* =================================================================== Wächter & Einstellungen */
Pages.settings = async v => {
  const [st, ev] = await Promise.all([api('/api/settings'), api('/api/events')]);
  if (current !== 'settings') return;
  const n = st.notify, sp = st.speedtest, m = st.maintenance;
  const tog = (path, on) => `<button role="switch" aria-checked="${!!on}" class="toggle ${on ? 'on' : ''}" data-set="${path}"></button>`;
  const rng = (path, val, min, max, stp, unit) => `<div class="range"><input type="range" min="${min}" max="${max}" step="${stp}" value="${val}" data-set="${path}" data-num><output>${val} ${unit}</output></div>`;
  const num = (path, val, unit) => `<div class="row" style="gap:8px"><input class="field" type="number" min="0" value="${val}" data-set="${path}" data-num><span class="muted">${unit}</span></div>`;
  const row = (ttl, desc, ctrl) => `<div class="setting"><div class="grow"><div class="ttl">${ttl}</div><div class="desc">${desc}</div></div>${ctrl}</div>`;
  const lvl = { crit: 'red', warn: 'amber', info: 'cyan' };
  v.innerHTML = `
  <div class="grid g2 settings-grid">
    <div class="card"><h3>${icon('bell')} Benachrichtigungen</h3>
      ${row('Benachrichtigungen anzeigen', 'Meldungen erscheinen oben rechts auf dem Bildschirm – auch wenn das Fenster geschlossen ist.', tog('notify.enabled', n.enabled))}
      ${row('Laufwerk fast voll', 'Warnen ab dieser Belegung.', rng('notify.diskPct', n.diskPct, 70, 99, 1, '%'))}
      ${row('Prozessor zu heiß', 'Warnen ab dieser CPU-Temperatur.', rng('notify.cpuTemp', n.cpuTemp, 60, 100, 1, '°C'))}
      ${row('Grafikkarte zu heiß', 'Warnen ab dieser GPU-Temperatur.', rng('notify.gpuTemp', n.gpuTemp, 60, 100, 1, '°C'))}
      ${row('Arbeitsspeicher fast voll', 'Warnen ab dieser Belegung.', rng('notify.ramPct', n.ramPct, 70, 99, 1, '%'))}
      ${row('Volllaufen absehbar', 'Warnen, wenn ein Laufwerk laut Prognose bald voll ist.', rng('notify.diskForecastDays', n.diskForecastDays, 3, 60, 1, 'Tage'))}
      ${row('Updates warten zu lange', 'Erinnern, wenn Updates länger offen sind als:', rng('notify.updatesDays', n.updatesDays, 1, 30, 1, 'Tage'))}
      ${row('SMART-Warnungen', 'Melden, wenn ein Laufwerk Probleme meldet (nach einer SMART-Prüfung).', tog('notify.smart', n.smart))}
      ${row('Fehlgeschlagene Dienste', 'Melden, wenn ein Systemdienst ausfällt.', tog('notify.services', n.services))}
      ${row('Neues Gerät im Heimnetz', 'Melden, wenn ein unbekanntes Gerät auftaucht.', tog('notify.newDevice', n.newDevice))}
      ${row('Wiederholung frühestens nach', 'Gleiche Meldung nicht öfter als alle:', rng('notify.cooldownMin', n.cooldownMin, 10, 720, 10, 'Min'))}
    </div>
    <div>
      <div class="card"><h3>${icon('eye')} Darstellung</h3>
        ${Appearance.controls()}
        <div class="setting zoom-setting"><div><div class="ttl">Ansichtsgröße</div>
          <div class="desc">Strg + Plus oder Minus für 70–150 %. Strg + 0 setzt die Größe zurück.</div></div>
          ${Zoom.controls()}</div>
        ${row('Seitenleiste', 'Ein- und ausklappen – auch mit Strg+B.', `<button class="btn sm" id="sideBtn">Umschalten</button>`)}
        ${row('Vollbild', 'Auch mit F11.', `<button class="btn sm" id="fullBtn2">Vollbild</button>`)}
      </div>
      <div class="card"><h3>${icon('monitor')} Symbol neben der Uhr</h3>
        ${row('Symbol anzeigen', 'Cleana zeigt neben der Uhr ein Symbol mit Gesundheitswert und Schnellzugriff. Wirkt nach dem nächsten Start von Cleana.', tog('tray.enabled', st.tray.enabled))}
        ${row('Beim Schließen weiterlaufen', 'Das Fenster verschwindet beim Schließen ins Symbol, der Wächter arbeitet weiter. „Beenden“ im Symbol-Menü schließt Cleana ganz.', tog('tray.closeToTray', st.tray.closeToTray))}
        ${row('Beim Anmelden im Hintergrund starten', 'Cleana startet unsichtbar mit dem System und wacht im Hintergrund.', tog('tray.autostart', st.tray.autostart))}
      </div>
      <div class="card"><h3>${icon('gauge')} Geplanter Speedtest</h3>
        ${row('Automatisch messen', 'Misst regelmäßig im Hintergrund. Jede Messung lädt einige hundert MB.', `<select class="field" data-set="speedtest.intervalHours" data-num>${[[0, 'aus'], [1, 'stündlich'], [3, 'alle 3 Stunden'], [6, 'alle 6 Stunden'], [24, 'täglich']].map(([h, l]) => `<option value="${h}" ${sp.intervalHours === h ? 'selected' : ''}>${l}</option>`).join('')}</select>`)}
        ${row('Vertrag: Download', 'Laut Vertrag mit deinem Anbieter (für den Vergleich).', num('speedtest.contractDown', sp.contractDown, 'Mbit/s'))}
        ${row('Vertrag: Upload', '', num('speedtest.contractUp', sp.contractUp, 'Mbit/s'))}
        <p class="muted" style="font-size:12px;margin:8px 0 0">Letzte geplante Messung: ${sp.last ? dt(sp.last) : 'noch keine'}</p>
      </div>
    </div>
  </div>
  <div class="grid g2">
    <div class="card"><h3>${icon('sparkles')} Automatische Pflege</h3>
      ${row('Automatisch aufräumen', 'Räumt im gewählten Abstand auf – ohne Passwort, nur in deinem Benutzerordner.', tog('maintenance.enabled', m.enabled))}
      ${row('Abstand', '', rng('maintenance.intervalDays', m.intervalDays, 1, 30, 1, 'Tage'))}
      ${row('Programm-Zwischenspeicher', '~/.cache (ohne Browser und KI-Modelle).', tog('maintenance.cache', m.cache))}
      ${row('Vorschaubilder', '~/.cache/thumbnails', tog('maintenance.thumbs', m.thumbs))}
      ${row('Papierkorb', 'Nur Einträge, die vor mehr als der eingestellten Zeit gelöscht wurden.', tog('maintenance.trash', m.trash))}
      ${row('Papierkorb-Alter', '', rng('maintenance.trashDays', m.trashDays, 7, 180, 1, 'Tage'))}
      ${row('Temporäre Dateien', 'Eigene Dateien in /tmp, älter als 7 Tage.', tog('maintenance.tmp', m.tmp))}
      <div class="row between" style="margin-top:12px"><span class="muted" style="font-size:12.5px">Zuletzt: ${m.last ? dt(m.last) : 'noch nie'}</span><button class="btn sm" id="mtRun">${icon('play')} Jetzt ausführen</button></div>
    </div>
    <div>
      <div class="card"><h3>${icon('shield')} Sicherung mit Timeshift</h3>
        ${row('Vor riskanten Aktionen sichern', 'Vor Updates, Paket-Reparaturen und Deinstallationen automatisch einen Timeshift-Wiederherstellungspunkt anlegen (dauert je nach System einige Minuten).', tog('timeshift.beforeRisky', st.timeshift.beforeRisky))}
        <div class="row" style="margin-top:10px"><button class="btn sm" id="tsNow">${icon('shield')} Jetzt Wiederherstellungspunkt anlegen</button></div>
      </div>
      <div class="card"><h3>${icon('pdf')} Gesundheitsbericht</h3><p class="sub">Ein schön gestalteter Bericht mit allen Werten als PDF – zum Archivieren oder Weitergeben. Er wird im Ordner „Dokumente“ gespeichert.</p>
        <button class="btn primary" id="repBtn">${icon('pdf')} Bericht als PDF erstellen</button></div>
    </div>
  </div>
  <div class="card"><h3>${icon('bell')} Meldungen des Wächters <span class="right">${ev.length} Einträge <button class="btn sm" id="evClear">Leeren</button></span></h3>
    ${ev.length ? `<div class="list">${ev.slice(0, 200).map(e => `<div class="li"><span class="badge ${lvl[e.level] || 'gray'}">${{ crit: 'Kritisch', warn: 'Warnung', info: 'Info' }[e.level] || e.level}</span><div class="grow"><div class="ttl">${esc(e.title)}</div><div class="desc">${esc(e.text)}</div></div><span class="dim num" style="white-space:nowrap">${dt(e.t)}</span></div>`).join('')}</div>`
    : `<div class="empty" style="padding:20px">${icon('check')}<div>Noch keine Meldungen.</div></div>`}</div>`;
  Zoom.render();
  Appearance.sync();
  const fillRange = input => input.style.setProperty('--progress', (input.value - input.min) * 100 / (input.max - input.min) + '%');
  $$('.range input', v).forEach(fillRange);
  $$('.setting', v).forEach(setting => {
    const control = $('input, .toggle', setting);
    if (control) control.setAttribute('aria-label', $('.ttl', setting).textContent);
  });
  let saveT = null;
  const save = (path, value) => {
    const patch = {}; let o = patch; const ks = path.split('.');
    ks.slice(0, -1).forEach(k => { o[k] = {}; o = o[k]; }); o[ks[ks.length - 1]] = value;
    clearTimeout(saveT);
    api('/api/settings', patch).then(() => { saveT = setTimeout(() => toast('Gespeichert', 'ok'), 250); });
  };
  v.onclick = async e => {
    const t = e.target.closest('.toggle[data-set]');
    if (t) { const on = !t.classList.contains('on'); t.classList.toggle('on', on); t.setAttribute('aria-checked', String(on)); save(t.dataset.set, on); return; }
    const mode = e.target.closest('#themeChips button');
    if (mode) { Appearance.select({theme: mode.dataset.mode}); return; }
    const world = e.target.closest('#worldChoices button');
    if (world) { Appearance.select({world: world.dataset.choice}); return; }
    if (e.target.closest('#sideBtn')) { setCollapsed(!document.body.classList.contains('side-collapsed')); return; }
    if (e.target.closest('#fullBtn2')) { toggleFullscreen(); return; }
    if (e.target.closest('#repBtn')) { runJob('/api/report', {}, { title: 'Gesundheitsbericht erstellen' }); return; }
    if (e.target.closest('#mtRun')) { runJob('/api/maintenance/run', {}, { title: 'Automatische Pflege', onDone: () => { Modal.onClose = () => current === 'settings' && Pages.settings(v); } }); return; }
    if (e.target.closest('#tsNow')) { runJob('/api/repair', { id: 'timeshift_create' }, { title: 'Timeshift-Wiederherstellungspunkt' }); return; }
    if (e.target.closest('#evClear')) { await api('/api/events/clear', {}); Pages.settings(v); }
  };
  v.oninput = e => {
    const r = e.target.closest('input[type=range][data-set]');
    if (r) { fillRange(r); const o = r.nextElementSibling; o.textContent = o.textContent.replace(/^[\d.]+/, r.value); }
  };
  v.onchange = e => {
    const x = e.target.closest('[data-set]:not(.toggle)');
    if (x) save(x.dataset.set, x.hasAttribute('data-num') ? +x.value : x.value);
  };
};
