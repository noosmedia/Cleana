/* Cleana – Seiten Teil 2: Netzwerk, Speedtest, Bereinigung, Reparatur, Programme */
'use strict';

/* =================================================================== Netzwerk */
function signalBars(p) {
  const n = p >= 75 ? 4 : p >= 50 ? 3 : p >= 30 ? 2 : 1;
  return `<span class="signal">${[6, 9, 12, 16].map((h, i) => `<i style="height:${h}px" class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
}
Pages.network = async v => {
  v.innerHTML = `
  <div class="grid g4" id="nStats">${'<div class="card"><div class="skeleton"></div><div class="skeleton"></div></div>'.repeat(4)}</div>
  <div class="grid g-21">
    <div class="card"><h3>${icon('activity')} Datenverkehr live <span class="right"><span class="legend"><span><i style="background:${C.cyan}"></i>Download <b id="nDown" class="num fix-rate">–</b></span><span><i style="background:${C.pink}"></i>Upload <b id="nUp" class="num fix-rate">–</b></span></span></span></h3><canvas class="chart tall" id="nChart"></canvas></div>
    <div class="card"><h3>${icon('router')} Verbindungsqualität <span class="right"><button class="btn sm" id="diagBtn">${icon('play')} Testen</button></span></h3><div id="nDiag"><p class="muted">Misst Ping zum Router, ins Internet und die DNS-Geschwindigkeit.</p></div></div>
  </div>
  <div class="grid g2">
    <div class="card"><h3>${icon('link')} Netzwerkadapter</h3><div id="nIf"></div></div>
    <div class="card"><h3>${icon('wifi')} WLAN</h3><div id="nWifi"></div></div>
  </div>
  <div class="card"><h3>${icon('download')} Datenverbrauch pro Tag <span class="right"><span class="legend"><span><i style="background:${C.cyan}"></i>Download</span><span><i style="background:${C.pink}"></i>Upload</span></span></span></h3><canvas class="chart" id="nDaily"></canvas><div class="sub" id="nDailySum" style="margin:10px 0 0"></div></div>
  <div class="grid g-12">
    <div class="card"><h3>${icon('layers')} Wer nutzt das Netz?</h3><div id="nByProc"></div></div>
    <div class="card"><div class="row" style="margin-bottom:12px"><div class="tabs" style="margin:0" id="cTabs"><button class="on" data-t="established">Aktive Verbindungen</button><button data-t="listening">Offene Ports</button></div><span class="spacer"></span><span class="muted" id="cInfo"></span></div><div id="nConn"></div></div>
  </div>
  <div class="card"><h3>${icon('activity')} Live-Verkehr pro Programm <span class="right" title="Gemessen über die TCP-Statistik des Systems – ohne Admin-Rechte. Verkehr von Systemdiensten und reiner UDP-Verkehr ist nicht zuordenbar.">nur TCP · eigene Programme ${icon('info')}</span></h3><div id="nProc"><div class="skeleton"></div><div class="skeleton"></div></div></div>
  <div class="card"><h3>${icon('monitor')} Geräte im Heimnetz <span class="right">Cleana meldet neue, unbekannte Geräte</span></h3><div id="nNeigh"><div class="skeleton"></div></div></div>`;

  const ch = new LineChart($('#nChart'), { series: [{ label: 'Download', color: C.cyan }, { label: 'Upload', color: C.pink }], unit: v => bytes(v, 0) + '/s', points: 180 });
  ch.set([Live.series('rx', 180), Live.series('tx', 180)]);
  onLeave(Live.on(d => { ch.push([d.rx, d.tx]); tweenNum($('#nDown'), d.rx, rateF); tweenNum($('#nUp'), d.tx, rateF); }));

  const [n, pub] = await Promise.all([api('/api/network'), api('/api/publicip').catch(() => ({}))]);
  if (current !== 'network') return;
  const main = n.interfaces.find(i => n.gateway && i.name === n.gateway.dev) || n.interfaces[0];
  $('#nStats').innerHTML = `
    <div class="card hover"><div class="stat"><span class="l">Öffentliche IP</span><span class="v" style="font-size:20px;white-space:normal;overflow-wrap:anywhere">${esc(pub.ip || '–')}</span><span class="l">${pub.country ? `Land ${esc(pub.country)} · Knoten ${esc(pub.colo)}` : esc(pub.error || '')}${pub.ipv6 ? `<br>IPv6 ${esc(pub.ipv6)}` : ''}</span></div></div>
    <div class="card hover"><div class="stat"><span class="l">Lokale IP</span><span class="v" style="font-size:20px">${esc(main?.ipv4[0]?.addr || '–')}</span><span class="l">${esc(main?.name || '')} · ${esc(main?.kind || '')} · ${main?.speed ? nf0.format(main.speed) + ' Mbit/s' : ''}</span></div></div>
    <div class="card hover"><div class="stat"><span class="l">Router (Gateway)</span><span class="v" style="font-size:20px">${esc(n.gateway?.ip || '–')}</span><span class="l">über ${esc(n.gateway?.dev || '–')}</span></div></div>
    <div class="card hover"><div class="stat"><span class="l">DNS-Server</span><span class="v" style="font-size:16px;overflow-wrap:anywhere;white-space:normal">${esc(n.dns.slice(0, 2).join(', ') || '–')}</span><span class="l">Rechnername ${esc(n.hostname)}</span></div></div>`;
  const ifRow = i => `<div class="li">
    <div class="app-ic" style="background:${i.up ? 'linear-gradient(135deg,#0891b2,#34d399)' : 'rgba(255,255,255,.08)'}">${icon(i.kind === 'WLAN' ? 'wifi' : i.kind === 'Virtuell' ? 'layers' : 'link')}</div>
    <div class="grow"><div class="ttl">${esc(i.name)} <span class="badge ${i.up ? 'green' : 'gray'}">${i.up ? 'verbunden' : 'getrennt'}</span> <span class="badge gray">${esc(i.kind)}</span></div>
      <div class="desc">${i.ipv4.map(a => esc(a.addr)).join(', ') || 'keine IPv4'}${i.mac ? ' · MAC ' + esc(i.mac) : ''}${i.speed ? ' · ' + nf0.format(i.speed) + ' Mbit/s' + (i.duplex !== '–' ? ' ' + esc(i.duplex) + '-Duplex' : '') : ''} · MTU ${i.mtu}</div>
      <div class="desc">↓ ${bytes(i.rx)} · ↑ ${bytes(i.tx)}${i.errin + i.errout + i.dropin + i.dropout ? ` · <span style="color:var(--amber)">${i.errin + i.errout} Fehler, ${nf0.format(i.dropin + i.dropout)} verworfene Pakete</span>` : ''}</div></div></div>`;
  const phys = n.interfaces.filter(i => i.kind !== 'Virtuell'), virt = n.interfaces.filter(i => i.kind === 'Virtuell');
  $('#nIf').innerHTML = `<div class="list">${phys.map(ifRow).join('')}</div>
    ${virt.length ? `<details style="margin-top:8px"><summary class="muted" style="cursor:pointer;padding:6px 0">${virt.length} virtuelle Adapter (Docker, VPN, Bridges) anzeigen</summary><div class="list">${virt.map(ifRow).join('')}</div></details>` : ''}`;
  const w = n.wifi;
  $('#nWifi').innerHTML = !w ? `<div class="empty" style="padding:20px">${icon('wifi')}<div>Kein WLAN-Adapter aktiv – du bist per Kabel verbunden.</div></div>`
    : `${w.active ? `<div class="hint" style="margin-bottom:12px">Verbunden mit <b>${esc(w.active.ssid)}</b> · Signal ${w.active.signal} % · ${esc(w.active.freq)} · Kanal ${esc(w.active.chan)} · ${esc(w.active.rate)} · ${esc(w.active.security)}</div>` : ''}
      <div class="list">${w.networks.map(x => `<div class="li">${signalBars(x.signal)}<div class="grow"><div class="ttl">${esc(x.ssid || '(versteckt)')} ${x.active ? '<span class="badge green">verbunden</span>' : ''}</div><div class="desc">${esc(x.freq)} · Kanal ${esc(x.chan)} · ${esc(x.security || 'offen')}</div></div><span class="size">${x.signal} %</span></div>`).join('')}</div>`;

  // Tagesverbrauch
  const tr = await api('/api/traffic');
  const days = [];
  for (let k = 29; k >= 0; k--) { const d = new Date(Date.now() - k * 86400000); days.push(d.toISOString().slice(0, 10)); }
  const bc = new BarChart($('#nDaily'), { series: [{ color: C.cyan }, { color: C.pink }], unit: v => bytes(v, 0) });
  bc.set(days.map(d => d.slice(8) + '.' + d.slice(5, 7)), [days.map(d => tr[d]?.[0] || 0), days.map(d => tr[d]?.[1] || 0)]);
  const sum = days.reduce((a, d) => [a[0] + (tr[d]?.[0] || 0), a[1] + (tr[d]?.[1] || 0)], [0, 0]);
  $('#nDailySum').textContent = `Letzte 30 Tage: ↓ ${bytes(sum[0])} · ↑ ${bytes(sum[1])} (gezählt, solange Cleana läuft)`;

  let conns = null, tab = 'established';
  const renderConn = () => {
    const rows = conns[tab];
    $('#cInfo').textContent = `${rows.length} Einträge`;
    $('#nConn').innerHTML = `<div class="table-wrap" style="max-height:380px"><table><thead><tr><th>Programm</th><th>Protokoll</th><th>Lokal</th>${tab === 'established' ? '<th>Gegenstelle</th>' : ''}<th>PID</th></tr></thead><tbody>
      ${rows.map(c => `<tr><td><b>${esc(c.proc || '–')}</b></td><td><span class="badge gray">${c.proto}</span></td><td class="mono">${esc(c.local)}</td>${tab === 'established' ? `<td class="mono">${esc(c.remote)}</td>` : ''}<td class="r">${c.pid || ''}</td></tr>`).join('')}</tbody></table></div>`;
  };
  const loadConn = async () => {
    conns = await api('/api/connections');
    if (current !== 'network') return;
    const mx = Math.max(1, ...conns.byProcess.map(p => p.count));
    $('#nByProc').innerHTML = conns.byProcess.length ? conns.byProcess.map(p => `<div class="bar-row"><div class="top"><span>${esc(p.proc)}</span><span>${p.count} Verbindungen</span></div><div class="meter thin"><i data-w="${p.count / mx * 100}"></i></div></div>`).join('') : '<div class="empty">Keine aktiven Verbindungen</div>';
    animateMeters($('#nByProc'));
    renderConn();
  };
  $('#cTabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; tab = b.dataset.t; $$('#cTabs button').forEach(x => x.classList.toggle('on', x === b)); renderConn(); };
  loadConn();
  const t = setInterval(loadConn, 10000); onLeave(() => clearInterval(t));

  // Verkehr pro Programm (alle 2 s)
  const procRows = new Map();
  const loadProc = async () => {
    let d; try { d = await api('/api/netproc'); } catch (e) { return; }
    if (current !== 'network') return;
    const box = $('#nProc'); if (!box) return;
    const items = d.items.filter(i => i.rx + i.tx > 50 || i.rxTotal + i.txTotal > 0).slice(0, 12);
    if (!items.length) { box.innerHTML = `<p class="muted">Messung läuft … (gerade kein messbarer Verkehr)</p>`; procRows.clear(); return; }
    if (box.querySelector('.skeleton') || box.querySelector('p.muted')) box.innerHTML = '';
    const mx = Math.max(1, ...items.map(i => i.rx + i.tx));
    const seen = new Set();
    items.forEach((i, idx) => {
      seen.add(i.name);
      let r = procRows.get(i.name);
      if (!r) {
        r = document.createElement('div'); r.className = 'bar-row';
        r.innerHTML = `<div class="top"><span><b>${esc(i.name)}</b> <span class="dim pc"></span></span><span><span class="fix-rate rx" style="color:var(--cyan)"></span> ↓ &nbsp;<span class="fix-rate tx" style="color:var(--pink)"></span> ↑</span></div><div class="meter thin"><i style="width:0"></i></div><div class="dim tot" style="font-size:11.5px;margin-top:3px"></div>`;
        procRows.set(i.name, r);
      }
      box.appendChild(r);   // Reihenfolge nach aktuellem Verkehr
      r.querySelector('.pc').textContent = `${i.conns} Verbindung${i.conns === 1 ? '' : 'en'}`;
      tweenNum(r.querySelector('.rx'), i.rx, rateF, 1800); tweenNum(r.querySelector('.tx'), i.tx, rateF, 1800);
      r.querySelector('.meter i').style.width = ((i.rx + i.tx) / mx * 100) + '%';
      r.querySelector('.tot').textContent = `seit Messbeginn ↓ ${bytes(i.rxTotal)} · ↑ ${bytes(i.txTotal)}`;
    });
    for (const [k, r] of procRows) if (!seen.has(k)) { r.remove(); procRows.delete(k); }
  };
  loadProc();
  const tp = setInterval(loadProc, 2000); onLeave(() => clearInterval(tp));

  // Geräte im Heimnetz (vom Wächter erfasst, mit eigenen Namen)
  const loadDevices = async () => {
    const [devs, nb] = await Promise.all([api('/api/devices'), api('/api/neighbors')]);
    if (current !== 'network') return;
    const live = new Map(nb.map(x => [x.mac?.toLowerCase(), x]));
    const list = devs.length ? devs : nb.map(x => ({ mac: x.mac, ip: x.ip, host: x.name, name: '', trusted: true, last: Date.now() / 1000 }));
    $('#nNeigh').innerHTML = list.length ? `<div class="grid g3" style="margin:0">${list.map(x => {
      const l = live.get(x.mac); const on = l && l.state === 'REACHABLE';
      const isRouter = x.ip === n.gateway?.ip;
      return `<div class="li" style="border:1px solid ${x.trusted ? 'var(--line)' : 'rgba(251,191,36,.5)'};border-radius:14px;padding:12px">
        <div class="app-ic" style="background:${appColor(x.mac)}">${icon(isRouter ? 'router' : 'monitor')}</div>
        <div class="grow"><div class="ttl">${esc(x.name || x.host || (isRouter ? 'Router' : 'Unbekanntes Gerät'))} ${x.trusted ? '' : '<span class="badge amber">neu</span>'}</div>
          <div class="desc mono">${esc(x.ip)} · ${esc(x.mac)}</div>
          <div class="desc">${on ? '<span style="color:var(--green)">erreichbar</span>' : `zuletzt gesehen ${ago(x.last)}`}${x.first ? ` · erstmals ${dt(x.first)}` : ''}</div></div>
        <div style="display:flex;flex-direction:column;gap:6px">
          <button class="icon-btn" data-dev-name="${esc(x.mac)}" data-cur="${esc(x.name || x.host || '')}" title="Namen vergeben">${icon('pencil')}</button>
          ${x.trusted ? '' : `<button class="icon-btn" data-dev-ok="${esc(x.mac)}" title="Als bekannt markieren">${icon('check')}</button>`}
        </div></div>`;
    }).join('')}</div>` : '<div class="empty">Noch keine Geräte bekannt.</div>';
  };
  loadDevices();
  $('#nNeigh').onclick = async e => {
    const nm = e.target.closest('[data-dev-name]');
    if (nm) { const v2 = await promptBox('Gerät benennen', 'Name für dieses Gerät (z. B. „Mein Handy“, „Drucker Büro“):', nm.dataset.cur); if (v2 !== null) { await api('/api/devices/update', { mac: nm.dataset.devName, name: v2, trusted: true }); loadDevices(); } return; }
    const ok = e.target.closest('[data-dev-ok]');
    if (ok) { await api('/api/devices/update', { mac: ok.dataset.devOk, trusted: true }); toast('Als bekannt markiert', 'ok'); loadDevices(); }
  };

  $('#diagBtn').onclick = async () => {
    $('#nDiag').innerHTML = `<div class="scanner" style="width:110px;height:110px"><span>${icon('router')}</span></div><p class="muted" style="text-align:center">Messe …</p>`;
    const r = await api('/api/netdiag');
    const row = (lbl, p) => !p ? '' : `<div class="bar-row"><div class="top"><span>${lbl}</span><span>${p.ok ? `${nf1.format(p.avg)} ms · Jitter ${nf1.format(p.jitter)} ms · Verlust ${nf0.format(p.loss)} %` : '<span style="color:var(--red)">nicht erreichbar</span>'}</span></div><div class="meter ${!p.ok || p.avg > 80 ? 'crit' : p.avg > 30 ? 'warn' : ''}"><i data-w="${p.ok ? Math.min(100, p.avg) : 100}"></i></div></div>`;
    $('#nDiag').innerHTML = row('Router', r.gateway) + row('Internet (1.1.1.1)', r.internet) + row('Internet (8.8.8.8)', r.google)
      + `<div class="bar-row"><div class="top"><span>DNS-Auflösung</span><span>${r.dnsMs != null ? nf1.format(r.dnsMs) + ' ms' : 'fehlgeschlagen'}</span></div><div class="meter ${r.dnsMs > 150 ? 'warn' : ''}"><i data-w="${Math.min(100, (r.dnsMs || 100) / 2)}"></i></div></div>
      <p class="muted" style="font-size:12px">Unter 20 ms zum Internet ist sehr gut, unter 50 ms gut.</p>`;
    animateMeters($('#nDiag'));
  };
};

/* =================================================================== Speedtest */
const SPEED_STEPS = [0, 5, 10, 25, 50, 100, 250, 500, 1000];
function speedFrac(v) {
  v = Math.max(0, Math.min(1000, v));
  for (let i = 1; i < SPEED_STEPS.length; i++) if (v <= SPEED_STEPS[i]) return (i - 1 + (v - SPEED_STEPS[i - 1]) / (SPEED_STEPS[i] - SPEED_STEPS[i - 1])) / (SPEED_STEPS.length - 1);
  return 1;
}
function speedoSVG() {
  const cx = 170, cy = 170, r = 140, a0 = 200, a1 = -20;
  const pt = (ang, rr) => [cx + rr * Math.cos(ang * Math.PI / 180), cy - rr * Math.sin(ang * Math.PI / 180)];
  const arc = (from, to, rr) => { const [x0, y0] = pt(from, rr), [x1, y1] = pt(to, rr); return `M${x0} ${y0} A${rr} ${rr} 0 ${from - to > 180 ? 1 : 0} 1 ${x1} ${y1}`; };
  const ticks = SPEED_STEPS.map((s, i) => { const ang = a0 - (a0 - a1) * i / (SPEED_STEPS.length - 1); const [x, y] = pt(ang, r - 30); return `<text x="${x}" y="${y}" fill="#9aa3cf" font-size="11" text-anchor="middle" dominant-baseline="middle">${s}</text>`; }).join('');
  return `<svg viewBox="0 0 340 300"><defs><linearGradient id="spg" x1="0" x2="1"><stop offset="0" stop-color="#a78bfa"/><stop offset=".5" stop-color="#22d3ee"/><stop offset="1" stop-color="#34d399"/></linearGradient></defs>
    <path d="${arc(a0, a1, r)}" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="18" stroke-linecap="round"/>
    <path id="spArc" d="${arc(a0, a1, r)}" fill="none" stroke="url(#spg)" stroke-width="18" stroke-linecap="round" pathLength="100" stroke-dasharray="0 100" style="transition:stroke-dasharray .5s cubic-bezier(.2,.8,.2,1);filter:drop-shadow(0 0 10px rgba(34,211,238,.6))"/>
    ${ticks}
    <g class="needle" id="spNeedle" style="transform:rotate(-110deg)"><line x1="170" y1="170" x2="170" y2="68" stroke="#fff" stroke-width="3" stroke-linecap="round"/><circle cx="170" cy="170" r="9" fill="#fff"/></g></svg>`;
}
function setSpeedo(v) {
  const f = speedFrac(v);
  const arc = $('#spArc'), nd = $('#spNeedle');
  if (arc) arc.style.strokeDasharray = `${f * 100} 100`;
  if (nd) nd.style.transform = `rotate(${-110 + 220 * f}deg)`;
}
Pages.speed = async v => {
  v.innerHTML = `
  <div class="grid g-21">
    <div class="card glow" style="text-align:center;padding:28px">
      <div class="speedo">${speedoSVG()}<div class="val"><b id="spVal">0</b><small id="spPhase">Mbit/s</small></div></div>
      <div id="spAction"><button class="go" id="goBtn">START</button></div>
      <div class="sp-results">
        <div class="stat"><span class="l">${icon('clock')} Ping</span><span class="v num" id="rLat">–</span></div>
        <div class="stat"><span class="l">Jitter</span><span class="v num" id="rJit">–</span></div>
        <div class="stat"><span class="l" style="color:var(--cyan)">↓ Download</span><span class="v num" id="rDown">–</span></div>
        <div class="stat"><span class="l" style="color:var(--pink)">↑ Upload</span><span class="v num" id="rUp">–</span></div>
      </div>
      <canvas class="chart small" id="spCurve" style="margin-top:16px"></canvas>
      <p class="muted" style="font-size:12px;margin:10px 0 0">Messung über speed.cloudflare.com (mehrere parallele Verbindungen, ca. 25 Sekunden). Ein laufender Download verfälscht das Ergebnis.</p>
    </div>
    <div>
      <div class="card"><h3>${icon('clock')} Automatisch messen</h3>
        <div class="setting"><div class="grow"><div class="ttl">Zeitplan</div><div class="desc">Misst im Hintergrund, auch bei geschlossenem Fenster.</div></div>
          <select class="field" id="spInt">${[[0, 'aus'], [1, 'stündlich'], [3, 'alle 3 Stunden'], [6, 'alle 6 Stunden'], [24, 'täglich']].map(([h, l]) => `<option value="${h}">${l}</option>`).join('')}</select></div>
        <div class="setting"><div class="grow"><div class="ttl">Vertrag: Download</div><div class="desc">Laut Vertrag mit deinem Anbieter – zum Vergleich.</div></div>
          <div class="row" style="gap:8px"><input class="field" type="number" min="0" id="spCd" style="width:70px"><span class="muted">Mbit/s</span></div></div>
        <div class="setting"><div class="grow"><div class="ttl">Vertrag: Upload</div></div>
          <div class="row" style="gap:8px"><input class="field" type="number" min="0" id="spCu" style="width:70px"><span class="muted">Mbit/s</span></div></div>
        <div id="spContract"></div>
      </div>
      <div class="card"><h3>${icon('clock')} Verlauf</h3><canvas class="chart" id="spHist"></canvas><div id="spList" style="margin-top:14px"></div></div>
    </div>
  </div>`;
  const st = await api('/api/settings');
  $('#spInt').value = st.speedtest.intervalHours; $('#spCd').value = st.speedtest.contractDown || ''; $('#spCu').value = st.speedtest.contractUp || '';
  const saveSp = () => api('/api/settings', { speedtest: { intervalHours: +$('#spInt').value, contractDown: +$('#spCd').value || 0, contractUp: +$('#spCu').value || 0 } }).then(() => { toast('Gespeichert', 'ok'); loadHist(); });
  $('#spInt').onchange = saveSp; $('#spCd').onchange = saveSp; $('#spCu').onchange = saveSp;
  const curve = new LineChart($('#spCurve'), { series: [{ label: 'Download', color: C.cyan }, { label: 'Upload', color: C.pink }], unit: v => nf0.format(v), points: 80 });
  const hist = new BarChart($('#spHist'), { series: [{ color: C.cyan }, { color: C.pink }], unit: v => nf0.format(v) });
  const loadHist = async () => {
    const h = await api('/api/speedhistory');
    const cd = +($('#spCd')?.value || 0), cu = +($('#spCu')?.value || 0);
    const last = h.slice(-14);
    if ($('#spContract')) {
      if (cd && h.length) {
        const recent = h.slice(-20), avgD = recent.reduce((a, x) => a + x.download, 0) / recent.length, avgU = recent.reduce((a, x) => a + x.upload, 0) / recent.length;
        const pD = avgD / cd * 100, pU = cu ? avgU / cu * 100 : null;
        $('#spContract').innerHTML = `<div class="bar-row" style="margin-top:12px"><div class="top"><span>Download im Schnitt (letzte ${recent.length} Messungen)</span><span>${nf0.format(avgD)} von ${nf0.format(cd)} Mbit/s · ${nf0.format(pD)} %</span></div><div class="meter ${pD < 50 ? 'crit' : pD < 80 ? 'warn' : ''}"><i data-w="${Math.min(100, pD)}"></i></div></div>
          ${pU != null ? `<div class="bar-row"><div class="top"><span>Upload im Schnitt</span><span>${nf0.format(avgU)} von ${nf0.format(cu)} Mbit/s · ${nf0.format(pU)} %</span></div><div class="meter ${pU < 50 ? 'crit' : pU < 80 ? 'warn' : ''}"><i data-w="${Math.min(100, pU)}"></i></div></div>` : ''}`;
        animateMeters($('#spContract'));
      } else $('#spContract').innerHTML = '';
    }
    hist.set(last.map(x => new Date(x.t * 1000).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })), [last.map(x => x.download), last.map(x => x.upload)]);
    $('#spList').innerHTML = h.length ? `<div class="table-wrap" style="max-height:360px"><table class="compact"><thead><tr><th>Zeitpunkt</th><th class="r">↓ Mbit/s</th><th class="r">↑ Mbit/s</th><th class="r">Ping</th>${cd ? '<th class="r">Vertrag</th>' : ''}</tr></thead><tbody>
      ${h.slice().reverse().map(x => `<tr><td style="white-space:nowrap">${dt(x.t)}</td><td class="r" style="color:var(--cyan)">${nf1.format(x.download)}</td><td class="r" style="color:var(--pink)">${nf1.format(x.upload)}</td><td class="r">${nf0.format(x.latency)} ms</td>${cd ? `<td class="r" style="color:${x.download / cd < 0.5 ? 'var(--red)' : x.download / cd < 0.8 ? 'var(--amber)' : 'var(--green)'}">${nf0.format(x.download / cd * 100)} %</td>` : ''}</tr>`).join('')}</tbody></table></div>`
      : `<div class="empty">${icon('gauge')}<div>Noch keine Messung. Drück auf START.</div></div>`;
    if (h.length) { const x = h[h.length - 1]; $('#rLat').innerHTML = `${nf0.format(x.latency)}<small>ms</small>`; $('#rJit').innerHTML = `${nf1.format(x.jitter)}<small>ms</small>`; $('#rDown').innerHTML = `${nf1.format(x.download)}<small>Mbit/s</small>`; $('#rUp').innerHTML = `${nf1.format(x.upload)}<small>Mbit/s</small>`; }
  };
  loadHist();
  $('#goBtn').onclick = async () => {
    $('#spAction').innerHTML = `<div style="height:210px;display:flex;align-items:center;justify-content:center"><div class="scanner" style="width:150px;height:150px;margin:0"><span id="spPct">0 %</span></div></div>`;
    ['rLat', 'rJit', 'rDown', 'rUp'].forEach(id => { $('#' + id).textContent = '…'; });
    await runJob('/api/speedtest', {}, {
      quiet: true, title: 'Speedtest',
      onTick: j => {
        const r = j.result || {};
        if ($('#spPct')) $('#spPct').textContent = nf0.format(j.progress * 100) + ' %';
        if (r.latency != null) { $('#rLat').innerHTML = `${nf0.format(r.latency)}<small>ms</small>`; $('#rJit').innerHTML = `${nf1.format(r.jitter)}<small>ms</small>`; }
        const live = r.phase === 'done' ? (r.download || 0) : (r.live || 0);
        tweenNum($('#spVal'), live, v => nf0.format(v), 550);
        $('#spPhase').textContent = r.phase === 'download' ? 'Mbit/s · Download' : r.phase === 'upload' ? 'Mbit/s · Upload' : r.phase === 'done' ? 'Mbit/s · Download' : 'Mbit/s · Ping';
        setSpeedo(live);
        if (r.download != null) $('#rDown').innerHTML = `${nf1.format(r.download)}<small>Mbit/s</small>`;
        if (r.upload != null) $('#rUp').innerHTML = `${nf1.format(r.upload)}<small>Mbit/s</small>`;
        if (r.curve_down) curve.set([r.curve_down, r.curve_up || []]);
      },
      onDone: j => {
        if (current !== 'speed') return;
        $('#spAction').innerHTML = `<button class="go" id="goBtn">NOCHMAL</button>`;
        $('#goBtn').onclick = () => Pages.speed(v);
        if (j.status === 'done') confetti();
        loadHist();
      },
    });
  };
};

/* =================================================================== Bereinigung */
const DEFAULT_OFF = new Set(['trash', 'browser', 'dev']);
Pages.clean = async (v, auto) => {
  const scanned = await api('/api/cleanscan');
  if (!scanned || auto === 'rescan') {
    v.innerHTML = `<div class="card glow" style="text-align:center;padding:50px 30px">
      <div class="scanner"><span>${icon('sparkles')}</span></div>
      <h2 style="margin:0 0 8px;font-size:24px">Bereit zum Aufräumen</h2>
      <p class="muted" style="max-width:520px;margin:0 auto 24px">Cleana sucht nach Zwischenspeichern, temporären Dateien, alten Protokollen, Paket-Resten und nicht mehr benötigten Kerneln. Gelöscht wird erst, wenn du es bestätigst.</p>
      <button class="btn primary big" id="scanBtn">${icon('search')} Jetzt scannen</button></div>`;
    $('#scanBtn').onclick = async () => {
      v.innerHTML = `<div class="card glow" style="text-align:center;padding:50px 30px"><div class="scanner"><span id="scTxt">Suche …</span></div><h2 style="margin:0;font-size:22px">Analysiere dein System …</h2><p class="muted">Das dauert meist 5–20 Sekunden.</p></div>`;
      await runJob('/api/cleanscan', {}, { quiet: true, title: 'Scan', onDone: () => current === 'clean' && Pages.clean(v) });
    };
    return;
  }
  const sel = new Set();
  scanned.categories.forEach(c => c.items.forEach(i => { if (!DEFAULT_OFF.has(c.id) && (i.size > 0 || i.count > 0 || i.pkgs?.length)) sel.add(i.id); }));
  v.innerHTML = `
  <div class="grid g-12">
    <div class="card glow" style="text-align:center;display:flex;flex-direction:column;justify-content:center;gap:6px">
      <div class="muted">Ausgewählt zum Freigeben</div><div class="big-num" id="selSize">0 B</div>
      <div class="muted" style="font-size:12.5px">von insgesamt <b>${bytes(scanned.total)}</b> gefunden · Scan ${ago(scanned.scanned)}</div>
      <div class="row" style="justify-content:center;margin-top:16px"><button class="btn primary big" id="cleanBtn">${icon('sparkles')} Jetzt bereinigen</button></div>
      <button class="btn sm" id="rescanBtn" style="margin:10px auto 0">${icon('refresh')} Neu scannen</button>
    </div>
    <div class="card"><h3>${icon('layers')} Verteilung</h3><canvas class="chart" id="cDist" style="height:200px"></canvas></div>
  </div>
  <div class="card"><h3>${icon('list')} Gefundene Kategorien <span class="right">Klicke auf eine Kategorie für Details</span></h3><div id="cats"></div></div>`;
  const catSize = c => c.items.reduce((a, i) => a + i.size, 0);
  const render = () => {
    $('#cats').innerHTML = scanned.categories.map(c => {
      const all = c.items.length && c.items.every(i => sel.has(i.id)), some = c.items.some(i => sel.has(i.id));
      return `<div class="clean-cat" data-cat="${c.id}"><header>
        <input type="checkbox" data-cat-cb="${c.id}" ${all ? 'checked' : ''} ${!all && some ? 'style="background:rgba(124,58,237,.5)"' : ''}>
        <div class="ic">${icon(c.icon)}</div><div class="grow" style="flex:1;min-width:0"><div class="ttl" style="font-weight:650">${esc(c.title)}</div><div class="desc muted" style="font-size:12.5px">${esc(c.desc)}</div></div>
        <div class="size num" style="font-weight:700">${bytes(catSize(c))}</div>${icon('chev', 'chev')}</header>
        <div class="items">${c.items.length ? c.items.map(i => `<label class="clean-item"><input type="checkbox" data-item="${i.id}" ${sel.has(i.id) ? 'checked' : ''}>
          <div style="flex:1;min-width:0"><div>${esc(i.label)} ${i.safe === false ? `<span class="badge amber">${c.id === 'trash' ? 'endgültig' : 'Achtung'}</span>` : ''}</div><div class="dim ell" style="font-size:12px">${esc(i.desc)}${i.count ? ` · ${nf0.format(i.count)} ${i.pkgs ? 'Pakete' : 'Dateien'}` : ''}</div></div>
          <span class="num" style="font-weight:600">${i.size ? bytes(i.size) : (i.pkgs ? i.pkgs.length + ' Pakete' : '–')}</span></label>`).join('') : '<div class="dim" style="padding:8px 0">Nichts gefunden.</div>'}</div></div>`;
    }).join('');
    const total = scanned.categories.reduce((a, c) => a + c.items.filter(i => sel.has(i.id)).reduce((b, i) => b + i.size, 0), 0);
    $('#selSize').textContent = bytes(total);
  };
  render();
  const dist = new BarChart($('#cDist'), { series: [{ color: C.violet }], unit: v => bytes(v, 0) });
  dist.set(scanned.categories.map(c => c.title.split(/[- ]/)[0]), [scanned.categories.map(catSize)]);
  $('#cats').onclick = e => {
    const cb = e.target.closest('[data-cat-cb]');
    if (cb) { const c = scanned.categories.find(x => x.id === cb.dataset.catCb); c.items.forEach(i => cb.checked ? sel.add(i.id) : sel.delete(i.id)); const open = [...$$('.clean-cat.open')].map(x => x.dataset.cat); render(); open.forEach(id => $(`.clean-cat[data-cat="${id}"]`).classList.add('open')); return; }
    const it = e.target.closest('[data-item]');
    if (it) { it.checked ? sel.add(it.dataset.item) : sel.delete(it.dataset.item); const open = [...$$('.clean-cat.open')].map(x => x.dataset.cat); render(); open.forEach(id => $(`.clean-cat[data-cat="${id}"]`).classList.add('open')); return; }
    if (e.target.closest('label')) return;
    const h = e.target.closest('.clean-cat > header'); if (h) h.parentElement.classList.toggle('open');
  };
  $('#rescanBtn').onclick = () => Pages.clean(v, 'rescan');
  $('#cleanBtn').onclick = async () => {
    if (!sel.size) { toast('Nichts ausgewählt', 'err'); return; }
    const items = scanned.categories.flatMap(c => c.items.filter(i => sel.has(i.id)).map(i => ({ ...i, cat: c })));
    const needsRoot = items.some(i => i.cat.root);
    const ok = await confirmBox('Bereinigung starten?', `<p>Folgendes wird gelöscht:</p><ul style="max-height:260px;overflow:auto;color:var(--muted)">${items.map(i => `<li>${esc(i.cat.title)}: ${esc(i.label)} <b style="color:var(--text)">${i.size ? bytes(i.size) : ''}</b></li>`).join('')}</ul>
      ${needsRoot ? '<div class="hint">Für die Systembereinigung erscheint eine Passwortabfrage.</div>' : ''}
      ${items.some(i => i.safe === false) ? '<div class="hint warn" style="margin-top:10px">Der Papierkorb wird endgültig geleert.</div>' : ''}`, 'Jetzt bereinigen');
    if (!ok) return;
    await runJob('/api/clean', { items: [...sel] }, {
      title: 'Bereinigung', onDone: j => {
        if (j.status !== 'done') return;
        Modal.close();
        const freed = j.result?.freed || 0;
        v.innerHTML = `<div class="card glow" style="text-align:center;padding:60px 30px">
          <div style="font-size:15px" class="muted">Geschafft! Freigegeben:</div><div class="big-num" style="font-size:72px" id="freedNum">0 B</div>
          <p class="muted">Dein System ist aufgeräumt.</p><div class="row" style="justify-content:center;margin-top:18px"><button class="btn" onclick="go('dashboard')">${icon('home')} Zur Übersicht</button><button class="btn primary" id="again">${icon('refresh')} Erneut scannen</button></div></div>`;
        countUp($('#freedNum'), freed, x => bytes(x), 1800);
        confetti();
        $('#again').onclick = () => Pages.clean(v, 'rescan');
        refreshMini();
      },
    });
  };
};

/* =================================================================== Reparatur & Updates */
Pages.repair = async v => {
  v.innerHTML = `<div class="grid g-12"><div class="card"><div class="skeleton"></div><div class="skeleton"></div></div><div class="card"><div class="skeleton"></div><div class="skeleton"></div></div></div>`;
  const [r, u] = await Promise.all([api('/api/repairs'), api('/api/updates')]);
  if (current !== 'repair') return;
  const groups = [...new Set(r.repairs.map(x => x.group))].sort((a, b) => r.repairs.some(x => x.group === b && x.recommended) - r.repairs.some(x => x.group === a && x.recommended));
  const nUp = u.apt.length + u.flatpak.length;
  v.innerHTML = `
  <div class="grid g-12">
    <div class="card glow" style="display:flex;flex-direction:column;gap:12px">
      <h3>${icon('download')} Updates</h3>
      <div class="big-num">${nUp}</div><div class="muted" style="margin-top:-8px">${nUp === 1 ? 'Update verfügbar' : 'Updates verfügbar'} · ${u.apt.length} System, ${u.flatpak.length} Flatpak</div>
      <div class="muted" style="font-size:12.5px">Paketquellen zuletzt eingelesen: ${ago(u.lastRefresh)}${u.rebootRequired ? '<br><span style="color:var(--amber)">Neustart nach Updates erforderlich</span>' : ''}</div>
      <div class="row"><button class="btn primary" data-run="apt_upgrade" ${!u.apt.length ? '' : ''}>${icon('download')} Alle installieren</button><button class="btn" data-run="apt_update">${icon('refresh')} Quellen einlesen</button>
      ${u.flatpak.length ? `<button class="btn" data-run="flatpak_update">${icon('package')} Flatpaks aktualisieren</button>` : ''}</div>
    </div>
    <div class="card"><h3>${icon('list')} Ausstehende Updates</h3>
      ${nUp ? `<div class="table-wrap" style="max-height:260px"><table><thead><tr><th>Paket</th><th>Installiert</th><th>Neu</th></tr></thead><tbody>
        ${u.apt.map(p => `<tr><td><b>${esc(p.name)}</b></td><td class="mono dim">${esc(p.old)}</td><td class="mono" style="color:var(--green)">${esc(p.new)}</td></tr>`).join('')}
        ${u.flatpak.map(p => `<tr><td><b>${esc(p.name)}</b> <span class="badge cyan">Flatpak</span></td><td></td><td class="mono" style="color:var(--green)">${esc(p.new)}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="empty" style="padding:20px">${icon('check')}<div>Alles aktuell.</div></div>`}</div>
  </div>
  <div class="card"><h3>${icon('wrench')} Reparaturen <span class="right">${r.recommendedCount ? `<span class="badge amber">${r.recommendedCount} empfohlen</span>` : '<span class="badge green">keine Probleme erkannt</span>'} geprüft ${ago(r.checked)} <button class="btn sm" id="reDiag">${icon('refresh')} Neu prüfen</button></span></h3>
    <p class="sub">Cleana prüft dein System selbst. Empfohlene Reparaturen sind markiert und begründet. Alle Aktionen sind Standard-Werkzeuge von Linux Mint.</p>
    ${groups.map(g => `<h3 style="font-size:12px;color:var(--dim);text-transform:uppercase;letter-spacing:.1em;margin:20px 0 6px">${esc(g)}</h3><div class="list">
      ${r.repairs.filter(x => x.group === g && !['apt_upgrade', 'apt_update', 'flatpak_update'].includes(x.id)).sort((a, b) => b.recommended - a.recommended).map(x => `<div class="li">
        <div class="app-ic" style="background:${x.recommended ? 'linear-gradient(135deg,#f59e0b,#ef4444)' : 'rgba(167,139,250,.14)'};color:${x.recommended ? '#fff' : 'var(--violet)'}">${icon(x.recommended ? 'alert' : 'wrench')}</div>
        <div class="grow"><div class="ttl">${esc(x.title)} ${x.recommended ? '<span class="badge amber">empfohlen</span>' : ''} ${x.root ? '<span class="badge gray">Admin</span>' : ''}</div>
          <div class="desc">${esc(x.desc)}</div>${x.reason ? `<div class="desc" style="color:var(--amber)">→ ${esc(x.reason)}</div>` : ''}</div>
        <button class="btn sm ${x.recommended ? 'primary' : ''}" data-run="${x.id}">${icon('play')} Ausführen</button></div>`).join('')}</div>`).join('')}</div>`;
  v.onclick = async e => {
    const b = e.target.closest('[data-run]'); if (!b) return;
    const id = b.dataset.run;
    const title = id === 'flatpak_update' ? 'Flatpaks aktualisieren' : (r.repairs.find(x => x.id === id)?.title || id);
    await runJob('/api/repair', { id }, { title, onDone: () => { refreshMini(); } });
    Modal.onClose = () => current === 'repair' && go('repair');
  };
  $('#reDiag').onclick = async () => { await api('/api/repairs/refresh', {}); go('repair'); };
};

/* =================================================================== Programme */
const SRC_BADGE = { APT: 'cyan', Flatpak: '', AppImage: 'amber', Manuell: 'gray' };
Pages.programs = (v, tab) => {
  tab = tab || 'apps';
  v.innerHTML = `<div class="tabs" id="prTabs">
    <button data-t="apps">${'Programme'}</button><button data-t="track">Installationsüberwachung</button><button data-t="left">Rückstände</button><button data-t="pkgs">Alle Pakete</button></div><div id="prBody"></div>`;
  $$('#prTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
  $('#prTabs').onclick = e => { const b = e.target.closest('button'); if (b) Pages.programs(v, b.dataset.t); };
  ({ apps: progApps, track: progTrack, left: progLeft, pkgs: progPkgs })[tab]($('#prBody'));
};

async function uninstallFlow(key, name) {
  Modal.open(`${esc(name)} deinstallieren`, `<div class="skeleton"></div><div class="skeleton"></div><p class="muted">Suche alle zugehörigen Dateien und Reste …</p>`);
  const p = await api('/api/uninstall/preview?key=' + encodeURIComponent(key));
  const lo = p.leftovers || [];
  const body = `
    ${p.warning ? `<div class="hint warn" style="margin-bottom:14px">${esc(p.warning)}</div>` : ''}
    ${p.packages.length ? `<h3 style="font-size:14px">${icon('package')} Paket vollständig entfernen (inkl. Systemeinstellungen)</h3><p class="muted" style="margin-top:-6px">${p.packages.map(esc).join(', ')}${p.files ? ` · ${nf0.format(p.files.count)} Dateien` : ''}${p.alsoRemoved?.length ? `<br>Wird ebenfalls entfernt: ${p.alsoRemoved.map(esc).join(', ')}` : ''}</p>` : ''}
    ${p.flatpaks.length ? `<h3 style="font-size:14px">${icon('package')} Flatpak entfernen (inkl. App-Daten)</h3><p class="muted" style="margin-top:-6px">${p.flatpaks.map(esc).join(', ')}</p>` : ''}
    <h3 style="font-size:14px;margin-top:18px">${icon('folder')} Gefundene Reste & Einstellungen <span class="right muted" style="font-weight:500">${lo.length} Einträge</span></h3>
    ${lo.length ? `<div class="list">${lo.map((l, i) => `<label class="li" style="cursor:pointer"><input type="checkbox" data-lo="${i}" checked>
      <div class="grow"><div class="mono" style="font-size:12.5px;overflow-wrap:anywhere">${esc(l.path)}</div><div class="desc">${l.dir ? 'Ordner' : 'Datei'}${l.count > 1 ? ` · ${nf0.format(l.count)} Dateien` : ''}${l.system ? ' · <span style="color:var(--amber)">Systembereich</span>' : ''}</div></div><span class="size">${bytes(l.size)}</span></label>`).join('')}</div>`
      : '<p class="muted">Keine zusätzlichen Reste gefunden.</p>'}
    ${p.tracked.length ? `<div class="hint" style="margin-top:14px">Es gibt eine Aufzeichnung dieser Installation: ${p.tracked.map(t => `<a href="#" data-track="${t.id}">${esc(t.name)}</a>`).join(', ')}. Dort sind alle bei der Installation angelegten Dateien exakt erfasst.</div>` : ''}
    <label class="row" style="margin-top:16px"><input type="checkbox" id="bk" checked> Sicherung der gelöschten Dateien anlegen (~/.local/share/cleana/backups)</label>`;
  Modal.open(`${esc(name)} restlos deinstallieren`, body, `<button class="btn" id="unCancel">Abbrechen</button><button class="btn danger" id="unGo">${icon('trash')} Restlos entfernen</button>`);
  $('#unCancel').onclick = () => Modal.close();
  $$('[data-track]').forEach(a => a.onclick = e => { e.preventDefault(); Modal.close(); trackDetail(a.dataset.track); });
  $('#unGo').onclick = async () => {
    const paths = $$('[data-lo]').filter(c => c.checked).map(c => lo[+c.dataset.lo].path);
    const backup = $('#bk') ? $('#bk').checked : true;
    Modal.close();
    await runJob('/api/uninstall', { label: name, packages: p.packages, flatpaks: p.flatpaks, paths, backup }, { title: `${name} deinstallieren` });
    Modal.onClose = () => { if (current === 'programs') Pages.programs($('#view')); };
  };
}

async function progApps(el) {
  el.innerHTML = `<div class="card"><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div></div>`;
  const list = await api('/api/programs');
  let q = '', src = 'Alle', showSys = false;
  el.innerHTML = `<div class="card"><div class="row" style="margin-bottom:16px">
      <div class="search">${icon('search')}<input id="apq" placeholder="Programm suchen …"></div>
      <select class="field" id="apSrc">${['Alle', 'APT', 'Flatpak', 'AppImage', 'Manuell'].map(s => `<option>${s}</option>`).join('')}</select>
      <label class="row" style="gap:8px"><input type="checkbox" id="apSys"> Vorinstallierte Systemprogramme zeigen</label>
      <span class="spacer"></span><span class="muted" id="apCount"></span></div>
    <div class="list" id="apList"></div></div>`;
  const render = () => {
    const ql = q.toLowerCase();
    const rows = list.filter(p => (showSys || !p.system) && (src === 'Alle' || p.source === src) && (!ql || p.name.toLowerCase().includes(ql) || (p.package || '').includes(ql) || (p.comment || '').toLowerCase().includes(ql)));
    $('#apCount').textContent = `${rows.length} Programme`;
    $('#apList').innerHTML = rows.map(p => `<div class="li"><div class="app-ic" style="background:${appColor(p.name)}">${esc((p.name[0] || '?').toUpperCase())}</div>
      <div class="grow"><div class="ttl">${esc(p.name)} <span class="badge ${SRC_BADGE[p.source]}">${p.source}</span> ${p.system ? '<span class="badge gray">System</span>' : ''}</div>
        <div class="desc ell">${esc(p.comment || p.package || '')}${p.version ? ' · ' + esc(p.version) : ''}${p.package && p.source === 'APT' ? ' · Paket ' + esc(p.package) : ''}</div></div>
      <span class="size">${p.size ? bytes(p.size) : ''}</span>
      <button class="btn sm danger" data-key="${esc(p.key)}" data-name="${esc(p.name)}">${icon('trash')} Deinstallieren</button></div>`).join('') || '<div class="empty">Keine Treffer</div>';
  };
  render();
  $('#apq').oninput = e => { q = e.target.value; render(); };
  $('#apSrc').onchange = e => { src = e.target.value; render(); };
  $('#apSys').onchange = e => { showSys = e.target.checked; render(); };
  $('#apList').onclick = e => { const b = e.target.closest('[data-key]'); if (b) uninstallFlow(b.dataset.key, b.dataset.name); };
}

async function trackDetail(id) {
  Modal.open('Aufzeichnung', '<div class="skeleton"></div><div class="skeleton"></div>');
  const t = await api('/api/track?id=' + id);
  if (!t || !t.result) { Modal.open('Aufzeichnung', '<p class="muted">Keine Ergebnisse vorhanden.</p>'); return; }
  const r = t.result;
  const ex = r.added.filter(a => a.exists && !a.byPackage);
  Modal.open(`${esc(t.name)} – Aufzeichnung`, `
    <div class="stats" style="margin-bottom:16px">
      <div class="stat"><span class="v num">${r.added.length}</span><span class="l">neue Dateien/Ordner</span></div>
      <div class="stat"><span class="v num">${bytes(r.addedSize)}</span><span class="l">neu belegt</span></div>
      <div class="stat"><span class="v num">${r.packages.length}</span><span class="l">neue Pakete</span></div>
      <div class="stat"><span class="v num">${r.modified.length}</span><span class="l">geänderte Dateien</span></div></div>
    <p class="muted" style="font-size:12.5px">Aufgezeichnet ${dt(t.started)} bis ${dt(t.stopped)}</p>
    ${r.packages.length ? `<h3 style="font-size:14px">${icon('package')} Neu installierte Pakete</h3><p>${r.packages.map(p => `<span class="badge ${r.packagesInstalled.includes(p) ? 'cyan' : 'gray'}">${esc(p)}</span>`).join(' ')}</p>` : ''}
    ${r.flatpaks.length ? `<h3 style="font-size:14px">${icon('package')} Neue Flatpaks</h3><p>${r.flatpaks.map(p => `<span class="badge">${esc(p)}</span>`).join(' ')}</p>` : ''}
    ${r.units.length ? `<h3 style="font-size:14px">${icon('settings')} Neue Systemdienste</h3><p class="mono">${r.units.map(esc).join(', ')}</p>` : ''}
    ${r.upgraded.length ? `<p class="muted" style="font-size:12.5px">Während der Aufzeichnung aktualisiert (wird nicht entfernt): ${r.upgraded.map(esc).join(', ')}</p>` : ''}
    <h3 style="font-size:14px;margin-top:16px">${icon('folder')} Neu angelegte Dateien & Ordner (außerhalb der Pakete) <span class="right muted" style="font-weight:500">${ex.length} vorhanden</span></h3>
    <div class="row" style="margin-bottom:8px"><button class="btn sm" id="tAll">Alle</button><button class="btn sm" id="tNone">Keine</button></div>
    <div class="list" style="max-height:320px;overflow:auto">${r.added.filter(a => !a.byPackage).map((a, i) => `<label class="li" style="cursor:pointer;${a.exists ? '' : 'opacity:.45'}"><input type="checkbox" data-ta="${esc(a.path)}" ${a.exists ? 'checked' : 'disabled'}>
      <div class="grow"><div class="mono" style="font-size:12px;overflow-wrap:anywhere">${esc(a.path)}</div><div class="desc">${a.dir ? 'Ordner' : 'Datei'}${a.system ? ' · Systembereich' : ''}${a.exists ? '' : ' · bereits entfernt'}</div></div><span class="size">${bytes(a.size)}</span></label>`).join('') || '<p class="muted">Keine.</p>'}</div>
    ${r.modified.length ? `<details style="margin-top:14px"><summary class="muted" style="cursor:pointer">${r.modified.length} geänderte vorhandene Dateien anzeigen (werden nicht verändert)</summary><div class="mono dim" style="max-height:200px;overflow:auto;margin-top:8px">${r.modified.slice(0, 500).map(m => esc(m.path)).join('<br>')}</div></details>` : ''}
    <div class="hint warn" style="margin-top:14px">Prüfe die Liste: Programme, die während der Aufzeichnung liefen, können eigene Dateien angelegt haben. Häkchen bei allem entfernen, was nicht zur Installation gehört.</div>
    <label class="row" style="margin-top:12px"><input type="checkbox" id="tbk" checked> Sicherung anlegen</label>`,
  `<button class="btn" id="tClose">Schließen</button><button class="btn danger" id="tRemove">${icon('trash')} Installation restlos entfernen</button>`);
  $('#tClose').onclick = () => Modal.close();
  $('#tAll').onclick = () => $$('[data-ta]:not(:disabled)').forEach(c => { c.checked = true; });
  $('#tNone').onclick = () => $$('[data-ta]').forEach(c => { c.checked = false; });
  $('#tRemove').onclick = async () => {
    const paths = $$('[data-ta]').filter(c => c.checked).map(c => c.dataset.ta);
    const backup = $('#tbk') ? $('#tbk').checked : true;
    const pk = r.packagesInstalled, fp = r.flatpaksInstalled;
    const ok = await confirmBox('Restlos entfernen?', `<p>${pk.length} Paket(e), ${fp.length} Flatpak(s) und ${paths.length} Dateien/Ordner werden entfernt.</p>`, 'Entfernen', true);
    if (!ok) return;
    await runJob('/api/uninstall', { label: t.name, packages: pk, flatpaks: fp, paths, backup }, { title: `${t.name} entfernen` });
  };
}

async function progTrack(el) {
  const tracks = await api('/api/tracks');
  const rec = tracks.find(t => t.state === 'recording');
  el.innerHTML = `
  <div class="grid g-12">
    <div class="card glow">${rec ? `
      <h3><span class="rec-dot"></span> Aufzeichnung läuft</h3>
      <div class="big-num" style="font-size:28px">${esc(rec.name)}</div>
      <p class="muted">Gestartet ${ago(rec.snapshotDone || rec.started)} · ${nf0.format(rec.entries || 0)} Einträge im Schnappschuss.<br>Installiere jetzt das Programm (Paket, Skript, AppImage, Installer …) und starte es einmal. Dann:</p>
      <button class="btn primary big" id="stopRec">${icon('stop')} Aufzeichnung beenden & auswerten</button>
      <button class="btn sm" id="cancelRec" style="margin-top:10px">Aufzeichnung verwerfen</button>`
    : `<h3>${icon('rec')} Neue Installation aufzeichnen</h3>
      <p class="muted" style="margin-top:-6px">Cleana macht einen Schnappschuss des Systems, du installierst das Programm, Cleana vergleicht danach. So weiß Cleana genau, welche Dateien, Pakete und Dienste dazugekommen sind – und kann später alles restlos entfernen.</p>
      <input class="field" id="recName" placeholder="Name des Programms, z. B. „Steam“" style="width:100%;margin-bottom:12px">
      <button class="btn primary big" id="startRec" style="width:100%;justify-content:center">${icon('rec')} Aufzeichnung starten</button>`}</div>
    <div class="card"><h3>${icon('download')} Installieren & automatisch aufzeichnen</h3>
      <p class="sub">Cleana erledigt Schnappschuss, Installation und Vergleich in einem Schritt.</p>
      <div class="list">
        <div class="li"><div class="app-ic" style="background:linear-gradient(135deg,#0891b2,#7c3aed)">${icon('file')}</div><div class="grow"><div class="ttl">.deb-Datei installieren</div><div class="desc">Heruntergeladene Paketdatei auswählen</div></div><button class="btn sm" id="insDeb">Datei wählen …</button></div>
        <div class="li"><div class="app-ic" style="background:linear-gradient(135deg,#22d3ee,#34d399)">${icon('package')}</div><div class="grow"><div class="ttl">Paket aus den Quellen</div><input class="field" id="insApt" placeholder="Paketname, z. B. vlc" style="width:100%;margin-top:6px"></div><button class="btn sm" id="insAptBtn">Installieren</button></div>
        <div class="li"><div class="app-ic" style="background:linear-gradient(135deg,#a78bfa,#f472b6)">${icon('box')}</div><div class="grow"><div class="ttl">Flatpak von Flathub</div><input class="field" id="insFp" placeholder="App-ID, z. B. org.videolan.VLC" style="width:100%;margin-top:6px"></div><button class="btn sm" id="insFpBtn">Installieren</button></div>
      </div></div>
  </div>
  <div class="card"><h3>${icon('clock')} Aufgezeichnete Installationen <span class="right">${tracks.filter(t => t.state === 'done').length}</span></h3>
    ${tracks.filter(t => t.state === 'done').length ? `<div class="list">${tracks.filter(t => t.state === 'done').map(t => `<div class="li">
      <div class="app-ic" style="background:${appColor(t.name)}">${esc((t.name[0] || '?').toUpperCase())}</div>
      <div class="grow"><div class="ttl">${esc(t.name)}</div><div class="desc">${dt(t.started)} · ${t.addedCount} neue Einträge · ${bytes(t.addedSize)} · ${t.packageCount} Pakete · ${t.flatpakCount} Flatpaks · ${t.modifiedCount} geänderte Dateien</div></div>
      <button class="btn sm" data-det="${t.id}">${icon('eye')} Details</button><button class="btn sm danger" data-det="${t.id}">${icon('trash')} Restlos entfernen</button><button class="icon-btn" data-del="${t.id}" title="Aufzeichnung löschen (Programm bleibt)">${icon('x')}</button></div>`).join('')}</div>`
    : `<div class="empty">${icon('rec')}<div>Noch keine Aufzeichnungen. Starte oben die erste.</div></div>`}</div>`;
  const reload = () => current === 'programs' && Pages.programs($('#view'), 'track');
  if (rec) {
    $('#stopRec').onclick = () => runJob('/api/track/stop', { id: rec.id }, { title: 'Installation auswerten', onDone: j => { if (j.status === 'done') { Modal.close(); reload(); trackDetail(rec.id); } } });
    $('#cancelRec').onclick = async () => { if (await confirmBox('Verwerfen?', '<p>Die laufende Aufzeichnung wird gelöscht.</p>', 'Verwerfen', true)) { await api('/api/track/delete', { id: rec.id }); reload(); } };
  } else {
    $('#startRec').onclick = () => {
      const name = $('#recName').value.trim();
      if (!name) { toast('Bitte einen Namen eingeben', 'err'); $('#recName').focus(); return; }
      runJob('/api/track/start', { name }, { title: 'Schnappschuss erstellen', onDone: () => { Modal.close(); reload(); } });
    };
  }
  const inst = (kind, target, name) => runJob('/api/install', { kind, target, name }, { title: `${name} installieren & aufzeichnen`, onDone: j => { if (j.result?.id) { Modal.close(); reload(); trackDetail(j.result.id); } } });
  $('#insDeb').onclick = async () => { const r = await api('/api/pickfile', {}); if (r.path) inst('deb', r.path, r.path.split('/').pop().replace(/_.*|\.deb$/g, '')); else if (r.error) toast(esc(r.error), 'err'); };
  $('#insAptBtn').onclick = () => { const n = $('#insApt').value.trim(); if (n) inst('apt', n, n); };
  $('#insFpBtn').onclick = () => { const n = $('#insFp').value.trim(); if (n) inst('flatpak', n, n.split('.').pop()); };
  el.onclick = async e => {
    const d = e.target.closest('[data-det]'); if (d) { trackDetail(d.dataset.det); return; }
    const x = e.target.closest('[data-del]');
    if (x && await confirmBox('Aufzeichnung löschen?', '<p>Nur das Protokoll wird gelöscht – das Programm bleibt installiert.</p>', 'Löschen', true)) { await api('/api/track/delete', { id: x.dataset.del }); reload(); }
  };
}

async function progLeft(el) {
  el.innerHTML = `<div class="card"><div class="scanner" style="width:120px;height:120px"><span>${icon('search')}</span></div><p class="muted" style="text-align:center">Suche nach Resten deinstallierter Programme …</p></div>`;
  const d = await api('/api/leftovers');
  if (current !== 'programs') return;
  el.innerHTML = `
  <div class="card"><h3>${icon('package')} Paket-Reste <span class="right">${d.residualPackages.length} gefunden</span></h3>
    <p class="sub">Programme wurden entfernt, ihre Systemeinstellungen (Konfigurationsdateien) aber nicht. Gefahrlos löschbar.</p>
    ${d.residualPackages.length ? `<p>${d.residualPackages.map(p => `<span class="badge gray">${esc(p)}</span>`).join(' ')}</p><button class="btn primary" id="purgeRc">${icon('trash')} Alle Paket-Reste entfernen</button>`
    : `<div class="empty" style="padding:16px">${icon('check')}<div>Keine Paket-Reste.</div></div>`}</div>
  <div class="card"><h3>${icon('folder')} Vermutlich verwaiste Ordner <span class="right">${d.orphans.length} gefunden</span></h3>
    <p class="sub">Einstellungs- und Cache-Ordner in deinem Benutzerordner, zu denen Cleana kein installiertes Programm mehr findet und die seit mindestens 30 Tagen unbenutzt sind. Bitte selbst prüfen – nichts ist vorausgewählt.</p>
    ${d.orphans.length ? `<div class="list">${d.orphans.map((o, i) => `<label class="li" style="cursor:pointer"><input type="checkbox" data-or="${i}">
      <div class="grow"><div class="mono" style="font-size:12.5px;overflow-wrap:anywhere">${esc(o.path)}</div><div class="desc">${nf0.format(o.count)} Dateien · zuletzt benutzt vor ${nf0.format(o.ageDays)} Tagen · Sicherheit <span class="badge ${o.confidence === 'hoch' ? 'green' : 'amber'}">${o.confidence}</span></div></div>
      <button class="icon-btn" data-open="${esc(o.path)}" title="Im Dateimanager öffnen">${icon('folder')}</button><span class="size">${bytes(o.size)}</span></label>`).join('')}</div>
      <button class="btn danger" id="delOr" style="margin-top:14px">${icon('trash')} Ausgewählte entfernen (mit Sicherung)</button>`
    : `<div class="empty">${icon('check')}<div>Keine verwaisten Ordner gefunden.</div></div>`}</div>`;
  const reload = () => current === 'programs' && Pages.programs($('#view'), 'left');
  $('#purgeRc') && ($('#purgeRc').onclick = () => runJob('/api/purgerc', {}, { title: 'Paket-Reste entfernen', onDone: () => { Modal.onClose = reload; } }));
  el.onclick = async e => {
    const op = e.target.closest('[data-open]');
    if (op) { e.preventDefault(); api('/api/open', { path: op.dataset.open }); return; }
    if (e.target.closest('#delOr')) {
      const paths = $$('[data-or]').filter(c => c.checked).map(c => d.orphans[+c.dataset.or].path);
      if (!paths.length) { toast('Nichts ausgewählt', 'err'); return; }
      if (!await confirmBox('Ordner entfernen?', `<p>${paths.length} Ordner werden gesichert und dann gelöscht:</p><div class="mono dim">${paths.map(esc).join('<br>')}</div>`, 'Entfernen', true)) return;
      await runJob('/api/uninstall', { label: 'rueckstaende', paths, backup: true }, { title: 'Rückstände entfernen', onDone: () => { Modal.onClose = reload; } });
    }
  };
}

async function progPkgs(el) {
  el.innerHTML = `<div class="card"><div class="skeleton"></div><div class="skeleton"></div></div>`;
  const list = await api('/api/packages');
  let q = '', onlyManual = true;
  el.innerHTML = `<div class="card"><div class="row" style="margin-bottom:14px"><div class="search">${icon('search')}<input id="pkq" placeholder="Paket suchen …"></div>
    <label class="row" style="gap:8px"><input type="checkbox" id="pkMan" checked> Nur selbst installierte</label><span class="spacer"></span><span class="muted" id="pkCount"></span></div>
    <div class="table-wrap" style="max-height:calc(100vh - 320px)"><table><thead><tr><th>Paket</th><th>Version</th><th>Bereich</th><th class="r">Größe</th><th></th></tr></thead><tbody id="pkBody"></tbody></table></div></div>`;
  const render = () => {
    const ql = q.toLowerCase();
    const rows = list.filter(p => (!onlyManual || p.manual) && (!ql || p.name.includes(ql) || p.summary.toLowerCase().includes(ql)));
    const total = rows.reduce((a, p) => a + p.size, 0);
    $('#pkCount').textContent = `${rows.length} Pakete · ${bytes(total)}`;
    $('#pkBody').innerHTML = rows.slice(0, 600).map(p => `<tr><td><b>${esc(p.name)}</b>${p.factory ? ' <span class="badge gray">vorinstalliert</span>' : p.manual ? '' : ' <span class="badge gray">automatisch</span>'}<span class="ell dim" style="font-size:12px">${esc(p.summary)}</span></td>
      <td class="mono dim">${esc(p.version)}</td><td class="dim">${esc(p.section)}</td><td class="r">${bytes(p.size)}</td>
      <td class="r"><button class="btn sm danger" data-key="apt:${esc(p.name)}" data-name="${esc(p.name)}">Entfernen</button></td></tr>`).join('');
  };
  render();
  $('#pkq').oninput = e => { q = e.target.value; render(); };
  $('#pkMan').onchange = e => { onlyManual = e.target.checked; render(); };
  $('#pkBody').onclick = e => { const b = e.target.closest('[data-key]'); if (b) uninstallFlow(b.dataset.key, b.dataset.name); };
}
