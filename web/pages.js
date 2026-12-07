/* Cleana – Seiten Teil 1: Übersicht, Leistung, Hardware, Prozesse, Speicher, Autostart, Protokolle, Tipps */
'use strict';

const C = { violet: '#a78bfa', cyan: '#22d3ee', pink: '#f472b6', green: '#34d399', amber: '#fbbf24', blue: '#60a5fa', orange: '#fb923c' };

function ringHTML(id) {
  const r = 92, circ = 2 * Math.PI * r;
  return `<div class="ring"><div class="pulse"></div><svg viewBox="0 0 220 220">
    <defs><linearGradient id="hg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a78bfa"/><stop offset=".55" stop-color="#22d3ee"/><stop offset="1" stop-color="#34d399"/></linearGradient></defs>
    <circle cx="110" cy="110" r="104" class="ticks"/>
    <circle cx="110" cy="110" r="${r}" class="track"/>
    <circle cx="110" cy="110" r="${r}" class="bar" id="${id}" stroke-dasharray="${circ}" stroke-dashoffset="${circ}"/></svg>
    <div class="center"><b id="${id}-v">0</b><span>von 100 Punkten</span></div></div>`;
}
function setRing(id, score) {
  const el = document.getElementById(id); if (!el) return;
  const circ = 2 * Math.PI * 92;
  requestAnimationFrame(() => { el.style.strokeDashoffset = circ * (1 - score / 100); });
  countUp(document.getElementById(id + '-v'), score, v => nf0.format(v), 1600);
}
function tipHTML(t) {
  const ic = { crit: 'flame', warn: 'alert', info: 'info', good: 'check' }[t.level];
  return `<div class="tip ${t.level}"><div class="ic">${icon(ic)}</div><div><b>${esc(t.title)}</b><p>${esc(t.text)}</p></div>
    ${t.page ? `<button class="btn sm act" onclick="go('${t.page}')">${esc(t.label || 'Öffnen')}</button>` : ''}</div>`;
}
function partBars(parts) {
  return parts.map(p => `<div class="bar-row"><div class="top"><span><b>${esc(p.mount)}</b> <span class="dim">${esc(p.fs)}</span></span>
    <span>${bytes(p.used)} von ${bytes(p.total)} · ${nf0.format(p.percent)} %</span></div>
    <div class="meter ${meterCls(p.percent)}"><i style="width:0" data-w="${p.percent}"></i></div></div>`).join('');
}
function animateMeters(root = document) {
  requestAnimationFrame(() => $$('.meter > i[data-w]', root).forEach(i => { i.style.width = i.dataset.w + '%'; }));
}
function appColor(name) {
  let h = 0; for (const ch of name || '?') h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `linear-gradient(135deg, hsl(${h} 70% 55%), hsl(${(h + 50) % 360} 75% 45%))`;
}

/* =================================================================== Übersicht */
Pages.dashboard = async v => {
  v.innerHTML = `
  <div class="grid g-hero">
    <div class="card glow health-hero">${ringHTML('hr')}
      <div class="health-label" id="hLabel">Wird geprüft …</div>
      <ul class="reasons" id="hReasons"></ul></div>
    <div class="grid g2" style="margin:0">
      <div class="card hover">${gaugeHTML('gCpu', 'Prozessor', [C.violet, C.cyan])}<canvas class="spark" id="spCpu"></canvas></div>
      <div class="card hover">${gaugeHTML('gMem', 'Arbeitsspeicher', [C.cyan, C.green])}<canvas class="spark" id="spMem"></canvas></div>
      <div class="card hover">${gaugeHTML('gGpu', 'Grafikkarte', [C.pink, C.violet])}<canvas class="spark" id="spGpu"></canvas></div>
      <div class="card hover">${gaugeHTML('gTemp', 'Temperatur', [C.amber, C.pink])}<canvas class="spark" id="spTemp"></canvas></div>
    </div>
  </div>
  <div class="grid g-21">
    <div class="card"><h3>${icon('wifi')} Netzwerk live <span class="right"><span class="legend"><span><i style="background:${C.cyan}"></i>Download <b id="dDown" class="num fix-rate">–</b></span><span><i style="background:${C.pink}"></i>Upload <b id="dUp" class="num fix-rate">–</b></span></span></span></h3>
      <canvas class="chart" id="netChart"></canvas></div>
    <div class="card"><h3>${icon('zap')} Schnellaktionen</h3>
      <div class="grid" style="grid-template-columns:1fr 1fr;gap:10px;margin:0 0 16px">
        <button class="btn" onclick="go('clean')">${icon('sparkles')} Bereinigen</button>
        <button class="btn" onclick="go('speed')">${icon('gauge')} Speedtest</button>
        <button class="btn" onclick="go('repair')">${icon('wrench')} Reparieren</button>
        <button class="btn" onclick="go('programs')">${icon('package')} Programme</button>
        <button class="btn" onclick="go('security')">${icon('shield')} Sicherheit</button>
        <button class="btn" onclick="runJob('/api/report', {}, { title: 'Gesundheitsbericht erstellen' })">${icon('pdf')} Bericht (PDF)</button>
      </div>
      <div class="stats">
        <div class="stat"><span class="v num" id="dUptime">–</span><span class="l">Laufzeit seit Start</span></div>
        <div class="stat"><span class="v num" id="dProcs">–</span><span class="l">Prozesse</span></div>
        <div class="stat"><span class="v num" id="dToday">–</span><span class="l">Datenverkehr heute</span></div>
        <div class="stat"><span class="v num" id="dSpeed">–</span><span class="l">Letzter Speedtest</span></div>
      </div></div>
  </div>
  <div class="grid g-21">
    <div class="card"><h3>${icon('bulb')} Tipps & Vorschläge <span class="right"><button class="btn sm" onclick="go('tips')">Alle ansehen</button></span></h3><div class="tips" id="dTips"><div class="skeleton"></div><div class="skeleton"></div></div></div>
    <div class="card"><h3>${icon('disk')} Laufwerke <span class="right"><button class="btn sm" onclick="go('storage')">Details</button></span></h3><div id="dParts"><div class="skeleton"></div></div></div>
  </div>
  <div class="card" id="dSys"><h3>${icon('monitor')} Dein System</h3><div class="skeleton"></div></div>`;

  const net = new LineChart($('#netChart'), { series: [{ label: 'Download', color: C.cyan }, { label: 'Upload', color: C.pink }], unit: v => bytes(v, 0) + '/s', points: 120 });
  net.set([Live.series('rx'), Live.series('tx')]);
  const sp = { cpu: miniChart($('#spCpu'), C.violet, 100), mem: miniChart($('#spMem'), C.cyan, 100), gpu: miniChart($('#spGpu'), C.pink, 100), temp: miniChart($('#spTemp'), C.amber, 100) };
  sp.cpu.set([Live.series('cpu', 61)]); sp.mem.set([Live.series('mem', 61)]); sp.gpu.set([Live.series('gpuUtil', 61)]); sp.temp.set([Live.series('cpuTemp', 61)]);
  const upd = d => {
    setGauge('gCpu', d.cpu, 100, d.cpu, '%', d.freq ? `${nf1.format(d.freq / 1000)} GHz` : '', `Last ${d.load.map(x => nf1.format(x)).join(' · ')}`);
    setGauge('gMem', d.mem, 100, d.mem, '%', `${bytes(d.memUsed)} / ${bytes(d.memTotal)}`, d.swapTotal ? `Swap ${nf0.format(d.swap)} %` : 'Kein Swap');
    if (d.gpu) setGauge('gGpu', d.gpu.util, 100, d.gpu.util ?? 0, '%', esc(d.gpu.name.replace('NVIDIA GeForce ', '')), d.gpu.memTotal ? `VRAM ${bytes(d.gpu.memUsed * 1048576)} / ${bytes(d.gpu.memTotal * 1048576)}` : '');
    else setGauge('gGpu', 0, 100, '–', '', 'keine Daten', '');
    const t = d.cpuTemp;
    setGauge('gTemp', t || 0, 100, t != null ? t : '–', '°C', 'CPU', d.gpu?.temp != null ? `GPU ${nf0.format(d.gpu.temp)} °C` : '');
    sp.cpu.push([d.cpu]); sp.mem.push([d.mem]); sp.gpu.push([d.gpu?.util]); sp.temp.push([d.cpuTemp]);
    net.push([d.rx, d.tx]);
    tweenNum($('#dDown'), d.rx, rateF); tweenNum($('#dUp'), d.tx, rateF);
    $('#dUptime').textContent = dur(d.uptime); $('#dProcs').textContent = d.procs;
  };
  if (Live.last && Live.last.cpu != null) upd(Live.last);
  onLeave(Live.on(upd));

  const o = await refreshMini();
  if (!o || current !== 'dashboard') return;
  if (o.pending) { $('#hLabel').textContent = 'Wird geprüft …'; setTimeout(() => current === 'dashboard' && go('dashboard'), 6000); return; }
  setRing('hr', o.health.score);
  $('#hLabel').innerHTML = `${esc(o.health.label)}`;
  $('#hReasons').innerHTML = o.health.reasons.length ? o.health.reasons.slice(0, 4).map(r => `<li><b>−${r.points}</b>${esc(r.why)}</li>`).join('')
    : `<li style="justify-content:center;color:var(--green)">${icon('check')} Keine Abzüge – alles bestens</li>`;
  $('#dTips').innerHTML = o.tips.slice(0, 4).map(tipHTML).join('');
  $('#dParts').innerHTML = partBars(o.disks.partitions.slice(0, 6)); animateMeters($('#dParts'));
  const today = new Date().toISOString().slice(0, 10), tr = o.traffic[today];
  $('#dToday').textContent = tr ? bytes(tr[0] + tr[1]) : '–';
  $('#dSpeed').innerHTML = o.speed ? `${nf0.format(o.speed.download)}<small>Mbit/s</small>` : '–';
  const s = o.static;
  $('#dSys').innerHTML = `<h3>${icon('monitor')} Dein System <span class="right"><button class="btn sm" onclick="go('health')">Alle Details</button></span></h3>
    <div class="stats">
      <div class="stat"><span class="l">Betriebssystem</span><b>${esc(s.os)}</b></div>
      <div class="stat"><span class="l">Kernel</span><b>${esc(s.kernel)}</b></div>
      <div class="stat"><span class="l">Prozessor</span><b>${esc(s.cpu)}</b></div>
      <div class="stat"><span class="l">Arbeitsspeicher</span><b>${bytes(s.memTotal, 0)}</b></div>
      <div class="stat"><span class="l">Grafik</span><b>${esc((s.gpus[0] || '–').replace(/\[|\]/g, ''))}</b></div>
      <div class="stat"><span class="l">Mainboard</span><b>${esc(s.board || '–')}</b></div>
      <div class="stat"><span class="l">Rechnername</span><b>${esc(s.hostname)}</b></div>
      <div class="stat"><span class="l">Oberfläche</span><b>${esc(s.desktop)} (${esc(s.session)})</b></div>
    </div>`;
};

/* =================================================================== Leistung */
Pages.performance = v => {
  v.innerHTML = `
  <div class="grid g-21">
    <div class="card"><h3>${icon('cpu')} Prozessor <span class="right num fix-wide" id="pCpuNow"></span></h3><canvas class="chart tall" id="cCpu"></canvas></div>
    <div class="card"><h3>${icon('layers')} Kerne / Threads</h3><div class="cores" id="cores"></div>
      <div class="stats" style="margin-top:18px">
        <div class="stat"><span class="v num" id="pFreq"><span id="pFreqV">–</span><small>GHz</small></span><span class="l">Takt</span></div>
        <div class="stat"><span class="v num" id="pLoad">–</span><span class="l">Last (1/5/15 Min)</span></div>
      </div></div>
  </div>
  <div class="grid g2">
    <div class="card"><h3>${icon('layers')} Arbeitsspeicher & Swap <span class="right"><span class="legend"><span><i style="background:${C.cyan}"></i>RAM</span><span><i style="background:${C.amber}"></i>Swap</span></span></span></h3><canvas class="chart" id="cMem"></canvas><div class="sub" id="pMem" style="margin:10px 0 0"></div></div>
    <div class="card"><h3>${icon('disk')} Laufwerks-Aktivität <span class="right"><span class="legend"><span><i style="background:${C.green}"></i>Lesen</span><span><i style="background:${C.orange}"></i>Schreiben</span></span></span></h3><canvas class="chart" id="cDisk"></canvas><div class="sub" id="pDisk" style="margin:10px 0 0"></div></div>
  </div>
  <div class="grid g2">
    <div class="card"><h3>${icon('monitor')} Grafikkarte <span class="right"><span class="legend"><span><i style="background:${C.pink}"></i>Auslastung %</span><span><i style="background:${C.amber}"></i>Temperatur °C</span></span></span></h3><canvas class="chart" id="cGpu"></canvas><div class="sub" id="pGpu" style="margin:10px 0 0"></div></div>
    <div class="card"><h3>${icon('wifi')} Netzwerk <span class="right"><span class="legend"><span><i style="background:${C.cyan}"></i>Download</span><span><i style="background:${C.pink}"></i>Upload</span></span></span></h3><canvas class="chart" id="cNet"></canvas><div class="sub" id="pNet" style="margin:10px 0 0"></div></div>
  </div>`;
  const N = 300;
  const cpu = new LineChart($('#cCpu'), { series: [{ label: 'CPU', color: C.violet }, { label: 'Temp', color: C.amber }], max: 100, unit: v => nf0.format(v), points: N });
  const mem = new LineChart($('#cMem'), { series: [{ label: 'RAM %', color: C.cyan }, { label: 'Swap %', color: C.amber }], max: 100, unit: v => nf0.format(v) + ' %', points: N });
  const disk = new LineChart($('#cDisk'), { series: [{ label: 'Lesen', color: C.green }, { label: 'Schreiben', color: C.orange }], unit: v => bytes(v, 0) + '/s', points: N });
  const gpu = new LineChart($('#cGpu'), { series: [{ label: 'Auslastung', color: C.pink }, { label: 'Temp', color: C.amber }], max: 100, unit: v => nf0.format(v), points: N });
  const net = new LineChart($('#cNet'), { series: [{ label: 'Download', color: C.cyan }, { label: 'Upload', color: C.pink }], unit: v => bytes(v, 0) + '/s', points: N });
  cpu.set([Live.series('cpu', N), Live.series('cpuTemp', N)]);
  mem.set([Live.series('mem', N), Live.series('swap', N)]);
  disk.set([Live.series('diskR', N), Live.series('diskW', N)]);
  gpu.set([Live.series('gpuUtil', N), Live.series('gpuTemp', N)]);
  net.set([Live.series('rx', N), Live.series('tx', N)]);
  let coresBuilt = false;
  const upd = d => {
    cpu.push([d.cpu, d.cpuTemp]); mem.push([d.mem, d.swap]); disk.push([d.diskR, d.diskW]);
    gpu.push([d.gpu?.util, d.gpu?.temp]); net.push([d.rx, d.tx]);
    tweenNum($('#pCpuNow'), d.cpu, v => `${pct(v)} · ${deg(d.cpuTemp)}`);
    if (!coresBuilt) { $('#cores').innerHTML = d.cores.map((c, i) => `<div class="core"><i></i><span>${i}</span></div>`).join(''); coresBuilt = true; }
    $$('#cores .core').forEach((el, i) => { const c = d.cores[i] || 0; el.firstChild.style.height = c + '%'; el.title = `Thread ${i}: ${nf0.format(c)} %`; });
    if (d.freq) tweenNum($('#pFreqV'), d.freq / 1000, v => nf1.format(v)); else $('#pFreqV').textContent = '–';
    $('#pLoad').textContent = d.load.map(x => nf1.format(x)).join(' / ');
    $('#pMem').textContent = `RAM ${bytes(d.memUsed)} von ${bytes(d.memTotal)} belegt · Swap ${bytes(d.swapUsed)} von ${bytes(d.swapTotal)}`;
    $('#pDisk').textContent = `Lesen ${rate(d.diskR)} · Schreiben ${rate(d.diskW)}`;
    $('#pGpu').textContent = d.gpu ? `${d.gpu.name} · ${nf0.format(d.gpu.util)} % · ${deg(d.gpu.temp)} · ${d.gpu.power != null ? nf0.format(d.gpu.power) + ' W von ' + nf0.format(d.gpu.powerLimit) + ' W' : ''} · Lüfter ${d.gpu.fan != null ? nf0.format(d.gpu.fan) + ' %' : '–'}` : 'Keine Grafikdaten verfügbar';
    $('#pNet').textContent = `Download ${rate(d.rx)} (${mbit(d.rx)} Mbit/s) · Upload ${rate(d.tx)} (${mbit(d.tx)} Mbit/s) · seit Start ↓ ${bytes(d.rxTotal)} ↑ ${bytes(d.txTotal)}`;
  };
  if (Live.last && Live.last.cores) upd(Live.last);
  onLeave(Live.on(upd));
};

/* =================================================================== Hardware & Sensoren */
Pages.health = async v => {
  v.innerHTML = `<div class="skeleton" style="height:200px"></div>`;
  const d = await api('/api/system');
  const s = d.static, g = d.gpu, b = d.battery;
  const kv = rows => `<dl class="kv">${rows.filter(r => r[1] != null && r[1] !== '').map(r => `<dt>${r[0]}</dt><dd>${r[1]}</dd>`).join('')}</dl>`;
  const temps = d.sensors.filter(x => x.kind === 'temp');
  const fans = d.sensors.filter(x => x.kind === 'fan');
  v.innerHTML = `
  <div class="grid g3">
    <div class="card hover"><h3>${icon('monitor')} System</h3>${kv([['Betriebssystem', esc(s.os)], ['Basis', esc(s.osBase)], ['Kernel', esc(s.kernel)], ['Architektur', esc(s.arch)], ['Oberfläche', esc(s.desktop + ' · ' + s.session)], ['Rechnername', esc(s.hostname)], ['Benutzer', esc(s.user)], ['Gestartet', dt(s.bootTime)], ['Shell', esc(s.shell)]])}</div>
    <div class="card hover"><h3>${icon('cpu')} Prozessor & Speicher</h3>${kv([['Modell', esc(s.cpu)], ['Kerne', s.cores], ['Threads', s.threads], ['Max. Takt', s.cpuMaxMHz ? nf1.format(s.cpuMaxMHz / 1000) + ' GHz' : null], ['Arbeitsspeicher', bytes(s.memTotal)], ['Auslagerung', bytes(s.swapTotal)]])}</div>
    <div class="card hover"><h3>${icon('layers')} Mainboard & Gerät</h3>${kv([['Hersteller/Modell', esc(s.product)], ['Mainboard', esc(s.board)], ['BIOS', esc(s.bios)]])}</div>
  </div>
  <div class="grid g2">
    <div class="card hover"><h3>${icon('monitor')} Grafik & Bildschirme</h3>${kv([
      ...s.gpus.map((x, i) => [`Grafik ${i + 1}`, esc(x)]),
      ['Treiber', g ? esc(g.driver) : null], ['Grafikspeicher', g?.memTotal ? bytes(g.memTotal * 1048576) : null],
      ['Auslastung', g ? pct(g.util) : null], ['Temperatur', g ? deg(g.temp) : null],
      ['Leistung', g?.power != null ? `${nf0.format(g.power)} W von ${nf0.format(g.powerLimit)} W` : null],
      ['Takt', g?.clock ? nf0.format(g.clock) + ' MHz' : null], ['Lüfter', g?.fan != null ? pct(g.fan) : null],
      ...s.displays.map(x => [`Bildschirm ${esc(x.name)}`, `${esc(x.res)}${x.primary ? ' · Hauptbildschirm' : ''}`])])}</div>
    <div class="card hover"><h3>${icon('battery')} Energie</h3>${b ? kv([['Ladestand', pct(b.percent)], ['Netzteil', b.plugged ? 'angeschlossen' : 'Akkubetrieb'], ['Restzeit', b.secsLeft ? dur(b.secsLeft) : null], ['Akku-Gesundheit', b.health ? pct(b.health) : null], ['Ladezyklen', b.cycles]])
      : `<div class="empty" style="padding:20px">${icon('zap')}<div>Kein Akku – Desktop-PC am Stromnetz.</div></div>`}</div>
  </div>
  <div class="grid g2">
    <div class="card"><h3>${icon('thermo')} Temperaturen <span class="right">${temps.length} Sensoren</span></h3>
      ${temps.map(t => { const hi = t.critical || t.high || 100; const p = Math.min(100, t.current / hi * 100); return `<div class="bar-row"><div class="top"><span>${esc(t.label)} <span class="dim">${esc(t.chip)}</span></span><span>${deg(t.current)}${t.high ? ' · Grenze ' + deg(t.high) : ''}</span></div><div class="meter ${t.current >= (t.high || 90) ? 'crit' : t.current >= (t.high || 90) - 12 ? 'warn' : ''}"><i data-w="${p}"></i></div></div>`; }).join('') || '<div class="empty">Keine Temperatursensoren gefunden.</div>'}</div>
    <div class="card"><h3>${icon('fan')} Lüfter ${fans.length ? `<span class="right">${fans.filter(f => f.current > 0).length} aktiv von ${fans.length} Anschlüssen</span>` : ''}</h3>
      ${fans.length ? (() => {
        const on = fans.filter(f => f.current > 0), off = fans.filter(f => !(f.current > 0));
        const mx = Math.max(1, ...on.map(f => f.current));
        const row = f => `<div class="bar-row"><div class="top"><span>${esc(f.label)} <span class="dim">${f.custom ? esc(f.base) + ' · ' : ''}${esc(f.chip)}</span> <button class="icon-btn" style="width:24px;height:24px;vertical-align:middle" data-fan="${esc(f.key)}" data-cur="${f.custom ? esc(f.label) : ''}" data-base="${esc(f.base)}" title="Namen vergeben, z. B. „CPU-Kühler“">${icon('pencil')}</button></span><span>${nf0.format(f.current)} U/min</span></div><div class="meter"><i data-w="${f.current / mx * 100}"></i></div></div>`;
        return (on.length ? `<p class="sub">Balkenlänge im Verhältnis zum schnellsten Lüfter.</p>${on.map(row).join('')}` : '<p class="muted">Kein Lüfter meldet gerade eine Drehzahl.</p>')
          + (off.length ? `<details style="margin-top:6px"><summary class="muted" style="cursor:pointer">${off.length} Anschlüsse ohne Drehzahl (vermutlich nicht belegt): ${off.map(f => esc(f.label)).join(', ')}</summary></details>` : '')
          + '<p class="dim" style="font-size:12px;margin:12px 0 0">Der Sensor-Chip liefert nur Nummern, keine Anschlussnamen wie CPU_FAN oder CHA_FAN. Mit dem Stift kannst du jedem Lüfter einen eigenen Namen geben.</p>';
      })()
      : `<div class="empty" style="padding:24px">${icon('fan')}<div>Das Mainboard meldet keine Lüfterdrehzahlen an Linux.<br><span class="dim">Im Terminal „sudo sensors-detect“ ausführen (alles mit yes bestätigen), danach „sudo modprobe nct6775“ – oder den Treiber, den sensors-detect am Ende nennt – bzw. den PC neu starten.</span></div></div>`}</div>
  </div>
  <div class="card"><h3>${icon('monitor')} Programme auf der Grafikkarte <span class="right">Grafikspeicher je Programm</span></h3><div id="gpuProcs"><div class="skeleton"></div></div></div>`;
  animateMeters(v);
  v.onclick = async e => {
    const b = e.target.closest('[data-fan]'); if (!b) return;
    const name = await promptBox('Lüfter benennen', `Eigener Name für „${esc(b.dataset.base)}“ (leer lassen = Standardname):`, b.dataset.cur, 'z. B. CPU-Kühler, Gehäuse vorne …');
    if (name === null) return;
    await api('/api/fanname', { key: b.dataset.fan, name });
    toast('Gespeichert', 'ok'); Pages.health(v);
  };
  const loadGpu = async () => {
    const gp = await api('/api/gpuprocs');
    if (current !== 'health' || !$('#gpuProcs')) return;
    const total = gp.reduce((a, x) => a + x.mem, 0), mx = Math.max(1, ...gp.map(x => x.mem));
    $('#gpuProcs').innerHTML = gp.length ? `<p class="sub">${gp.length} Programme belegen zusammen ${bytes(total)}${g?.memTotal ? ` von ${bytes(g.memTotal * 1048576)}` : ''}.</p>` + gp.map(x => `<div class="bar-row"><div class="top"><span><b>${esc(x.name)}</b> <span class="dim">PID ${x.pid} · ${esc(x.type)}</span></span><span class="num">${bytes(x.mem)}</span></div><div class="meter thin"><i data-w="${x.mem / mx * 100}"></i></div><div class="dim ell mono" style="font-size:11px;margin-top:3px" title="${esc(x.cmd)}">${esc(x.cmd)}</div></div>`).join('')
      : `<div class="empty" style="padding:18px">${icon('monitor')}<div>Keine Programmdaten der Grafikkarte verfügbar (nur bei NVIDIA mit nvidia-smi).</div></div>`;
    animateMeters($('#gpuProcs'));
  };
  loadGpu();
  const tg = setInterval(loadGpu, 5000); onLeave(() => clearInterval(tg));
};

/* =================================================================== Prozesse */
Pages.processes = v => {
  let sort = { k: 'cpu', d: -1 }, filter = '', data = [];
  v.innerHTML = `<div class="card"><div class="row" style="margin-bottom:14px">
      <div class="search">${icon('search')}<input id="pq" placeholder="Prozess suchen (Name, Befehl, PID) …"></div>
      <span class="muted" id="pCount"></span><span class="spacer"></span>
      <span class="muted" style="font-size:12px">Aktualisiert alle 3 Sekunden</span></div>
    <div class="table-wrap" style="max-height:calc(100vh - 260px)"><table class="fixed"><thead><tr>
      <th data-k="name">Name</th><th data-k="pid" class="r" style="width:80px">PID</th><th data-k="user" style="width:120px">Benutzer</th><th data-k="cpu" class="r" style="width:80px">CPU</th>
      <th data-k="mem" class="r" style="width:105px">Speicher</th><th data-k="threads" class="r" style="width:85px">Threads</th><th data-k="started" class="r" style="width:130px">Läuft seit</th><th style="width:110px"></th></tr></thead><tbody id="pBody"></tbody></table></div></div>`;
  const render = () => {
    const q = filter.toLowerCase();
    let rows = data.filter(p => !q || p.name.toLowerCase().includes(q) || String(p.pid) === q || (p.cmd || '').toLowerCase().includes(q));
    rows.sort((a, b) => (a[sort.k] > b[sort.k] ? 1 : a[sort.k] < b[sort.k] ? -1 : 0) * sort.d);
    $('#pCount').textContent = `${rows.length} Prozesse`;
    const now = Date.now() / 1000;
    $('#pBody').innerHTML = rows.slice(0, 400).map(p => `<tr title="${esc(p.cmd)}">
      <td><b>${esc(p.name)}</b><span class="ell dim mono">${esc(p.cmd)}</span></td><td class="r">${p.pid}</td><td style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.user || '')}</td>
      <td class="r" style="color:${p.cpu > 50 ? 'var(--amber)' : ''}">${nf1.format(p.cpu)} %</td><td class="r">${bytes(p.mem)}</td><td class="r">${p.threads}</td>
      <td class="r">${dur(now - p.started)}</td>
      <td class="r"><button class="btn sm danger" data-kill="${p.pid}" data-name="${esc(p.name)}">Beenden</button></td></tr>`).join('');
    $$('th[data-k]').forEach(th => th.classList.toggle('sorted', th.dataset.k === sort.k));
  };
  const load = async () => { try { data = await api('/api/processes'); render(); } catch (e) { /* */ } };
  $('#pq').oninput = e => { filter = e.target.value; render(); };
  $$('th[data-k]').forEach(th => th.onclick = () => { const k = th.dataset.k; sort = { k, d: sort.k === k ? -sort.d : (k === 'name' || k === 'user' ? 1 : -1) }; render(); });
  $('#pBody').onclick = async e => {
    const b = e.target.closest('[data-kill]'); if (!b) return;
    const ok = await confirmBox('Prozess beenden?', `<p><b>${b.dataset.name}</b> (PID ${b.dataset.kill}) wird beendet. Nicht gespeicherte Daten in diesem Programm gehen verloren.</p>`, 'Beenden', true);
    if (!ok) return;
    const r = await api('/api/kill', { pid: +b.dataset.kill });
    toast(esc(r.msg), r.ok ? 'ok' : 'err');
    load();
  };
  every(3000, load);
};

/* =================================================================== Speicher */
function donut(p, size = 120) {
  const r = 46, c = 2 * Math.PI * r, col = p >= 90 ? C.pink : p >= 80 ? C.amber : C.cyan;
  return `<svg viewBox="0 0 120 120" width="${size}" height="${size}" style="transform:rotate(-90deg)"><circle cx="60" cy="60" r="${r}" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="12"/>
    <circle cx="60" cy="60" r="${r}" fill="none" stroke="${col}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c}" class="dn" data-off="${c * (1 - p / 100)}" style="transition:stroke-dashoffset 1.4s cubic-bezier(.2,.8,.2,1);filter:drop-shadow(0 0 6px ${col})"/></svg>`;
}
Pages.storage = async v => {
  v.innerHTML = `<div class="skeleton" style="height:160px"></div>`;
  const d = await api('/api/disks');
  const smartTxt = s => {
    if (!s) return `<span class="badge gray">nicht geprüft</span>`;
    if (s.passed === false) return `<span class="badge red">SMART-Warnung</span>`;
    if ((s.reallocated || 0) > 0 || (s.pending || 0) > 0) return `<span class="badge amber">Defekte Sektoren</span>`;
    return `<span class="badge green">Gesund</span>`;
  };
  v.innerHTML = `
  <div class="grid g3">${d.partitions.map(p => `<div class="card hover"><div class="row" style="gap:18px;flex-wrap:nowrap">
      <div style="position:relative">${donut(p.percent, 110)}<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-weight:750;font-size:20px" class="num">${nf0.format(p.percent)} %</div></div>
      <div style="min-width:0"><b style="font-size:15px">${esc(p.mount)}</b><div class="muted" style="font-size:12px">${esc(p.device)} · ${esc(p.fs)}</div>
      <div style="margin-top:10px" class="num"><b>${bytes(p.free)}</b> <span class="muted">frei von ${bytes(p.total)}</span></div></div></div></div>`).join('')}</div>
  <div class="card"><h3>${icon('disk')} Physische Laufwerke <span class="right"><button class="btn sm primary" id="smartBtn">${icon('shield')} SMART-Gesundheit prüfen</button></span></h3>
    <p class="sub">SMART liest die Selbstdiagnose der Laufwerke (Betriebsstunden, Abnutzung, defekte Sektoren). Dafür ist einmal das Admin-Passwort nötig.</p>
    <div class="list">${d.physical.map(x => { const s = x.smart; return `<div class="li">
      <div class="app-ic" style="background:${x.kind.startsWith('HDD') ? 'linear-gradient(135deg,#f59e0b,#b45309)' : 'linear-gradient(135deg,#7c3aed,#0891b2)'}">${icon('disk')}</div>
      <div class="grow"><div class="ttl">${esc(x.model || x.name)} <span class="badge cyan">${esc(x.kind)}</span> ${smartTxt(s)}</div>
        <div class="desc">/dev/${esc(x.name)} · ${bytes(x.size, 0)} · ${x.children.map(c => esc(c.mount || c.fs || c.name)).filter(Boolean).join(', ') || 'keine Partitionen eingehängt'}</div>
        ${s ? `<div class="desc" style="margin-top:4px">${[s.hours != null ? `${nf0.format(s.hours)} Betriebsstunden` : '', s.cycles != null ? `${nf0.format(s.cycles)} Starts` : '', s.wear != null ? `Abnutzung ${s.wear} %` : '', s.spare != null ? `Reserve ${s.spare} %` : '', s.written ? `${bytes(s.written, 1)} geschrieben` : '', s.reallocated != null ? `${s.reallocated} umgelagerte Sektoren` : '', s.pending ? `${s.pending} schwebende Sektoren` : '', s.mediaErrors ? `${s.mediaErrors} Medienfehler` : '', s.unsafeShutdowns != null ? `${nf0.format(s.unsafeShutdowns)} unsaubere Abschaltungen` : ''].filter(Boolean).join(' · ')} <span class="dim">(geprüft ${ago(s.checked)})</span></div>` : ''}
      </div>
      <div class="size">${x.temp != null ? deg(x.temp) : (s?.temp != null ? deg(s.temp) : '')}</div></div>`; }).join('')}</div></div>
  <div class="card"><h3>${icon('activity')} Lese-/Schreibaktivität <span class="right"><span class="legend"><span><i style="background:${C.green}"></i>Lesen</span><span><i style="background:${C.orange}"></i>Schreiben</span></span></span></h3><canvas class="chart" id="sIo"></canvas></div>`;
  requestAnimationFrame(() => $$('.dn', v).forEach(c => { c.style.strokeDashoffset = c.dataset.off; }));
  const io = new LineChart($('#sIo'), { series: [{ label: 'Lesen', color: C.green }, { label: 'Schreiben', color: C.orange }], unit: v => bytes(v, 0) + '/s', points: 180 });
  io.set([Live.series('diskR', 180), Live.series('diskW', 180)]);
  onLeave(Live.on(x => io.push([x.diskR, x.diskW])));
  $('#smartBtn').onclick = () => runJob('/api/smart', {}, { title: 'SMART-Gesundheit prüfen', onDone: () => { Modal.close(); go('storage'); refreshMini(); } });
};

/* =================================================================== Autostart & Dienste */
Pages.startup = async v => {
  v.innerHTML = `<div class="skeleton" style="height:160px"></div>`;
  const d = await api('/api/startup');
  const parseT = t => { let s = 0; (t.match(/[\d.]+(min|ms|s)/g) || []).forEach(p => { const n = parseFloat(p); s += p.endsWith('min') ? n * 60 : p.endsWith('ms') ? n / 1000 : n; }); return s; };
  const maxB = Math.max(...d.blame.map(b => parseT(b.time)), 1);
  v.innerHTML = `
  <div class="card glow" id="bootCard"><h3>${icon('rocket')} Start beschleunigen</h3><div class="skeleton"></div></div>
  <div class="grid g-12">
    <div class="card"><h3>${icon('clock')} Startzeit</h3>
      <p style="margin:0 0 16px;font-size:13px" class="muted">${esc(d.boot.replace('Startup finished in', 'Start dauerte').replace('reached after', 'erreicht nach'))}</p>
      <h3 style="font-size:13px;color:var(--muted)">Langsamste Dienste beim Start</h3>
      ${d.blame.map(b => `<div class="bar-row"><div class="top"><span class="mono">${esc(b.unit)}</span><span>${esc(b.time)}</span></div><div class="meter thin"><i data-w="${parseT(b.time) / maxB * 100}"></i></div></div>`).join('')}</div>
    <div class="card"><h3>${icon('power')} Autostart-Programme <span class="right">${d.autostart.filter(a => a.enabled).length} aktiv von ${d.autostart.length}</span></h3>
      <p class="sub">Programme, die beim Anmelden automatisch starten. Ausschalten beschleunigt den Start; es wird nichts gelöscht.</p>
      <div class="list">${d.autostart.map(a => `<div class="li"><div class="app-ic" style="background:${appColor(a.name)}">${esc(a.name[0] || '?')}</div>
        <div class="grow"><div class="ttl">${esc(a.name)} ${a.user ? '<span class="badge gray">eigener</span>' : '<span class="badge gray">System</span>'}</div><div class="desc ell" title="${esc(a.exec)}">${esc(a.comment || a.exec)}</div></div>
        <button class="toggle ${a.enabled ? 'on' : ''}" data-file="${esc(a.file)}" title="${a.enabled ? 'Ausschalten' : 'Einschalten'}"></button></div>`).join('')}</div></div>
  </div>
  <div class="card" id="failCard"><h3>${icon('alert')} Fehlgeschlagene Dienste</h3>
    ${d.failed.length || d.userFailed.length ? `<p class="sub">„Nicht mehr melden“ blendet einen Dienst aus: keine Benachrichtigung, kein Punktabzug. Rückgängig jederzeit über „Wieder melden“.</p><div class="list">${d.failed.map(s => { const ign = (d.ignored || []).includes(s.unit); return `<div class="li" style="${ign ? 'opacity:.6' : ''}"><span class="badge ${ign ? 'gray' : 'red'}">${ign ? 'ausgeblendet' : 'fehlgeschlagen'}</span><div class="grow"><div class="ttl mono">${esc(s.unit)}</div><div class="desc">${esc(s.desc)}</div></div><button class="btn sm" data-restart="${esc(s.unit)}">${icon('refresh')} Neu starten</button>
        <button class="btn sm" data-ignore="${esc(s.unit)}" data-on="${ign ? '0' : '1'}" title="${ign ? 'Diesen Dienst wieder melden und bewerten' : 'Keine Benachrichtigungen und keine Punktabzüge mehr für diesen Dienst'}">${icon(ign ? 'bell' : 'eye')} ${ign ? 'Wieder melden' : 'Nicht mehr melden'}</button></div>`; }).join('')}
      ${d.userFailed.map(u => { const ign = (d.ignored || []).includes(u); return `<div class="li" style="${ign ? 'opacity:.6' : ''}"><span class="badge ${ign ? 'gray' : 'amber'}">${ign ? 'ausgeblendet' : 'Benutzerdienst'}</span><div class="grow"><div class="ttl mono">${esc(u)}</div></div>
        <button class="btn sm" data-ignore="${esc(u)}" data-on="${ign ? '0' : '1'}">${icon(ign ? 'bell' : 'eye')} ${ign ? 'Wieder melden' : 'Nicht mehr melden'}</button></div>`; }).join('')}</div>`
    : `<div class="empty" style="padding:18px">${icon('check')}<div>Alle Dienste laufen fehlerfrei.</div></div>`}</div>
  <div class="card"><div class="row" style="margin-bottom:14px"><h3 style="margin:0">${icon('settings')} Alle Systemdienste</h3><span class="muted">${d.running} laufen</span><span class="spacer"></span><div class="search">${icon('search')}<input id="svq" placeholder="Dienst suchen …"></div></div>
    <div class="table-wrap" style="max-height:440px"><table><thead><tr><th>Dienst</th><th>Status</th><th>Beschreibung</th></tr></thead><tbody id="svBody"></tbody></table></div></div>`;
  animateMeters(v);
  api('/api/boot').then(b => {
    if (current !== 'startup') return;
    $('#bootCard').innerHTML = `<h3>${icon('rocket')} Start beschleunigen <span class="right">${b.possibleSaving ? `bis zu ${nf1.format(b.possibleSaving)} s schneller` : 'keine sicheren Einsparungen gefunden'}</span></h3>
      <p class="sub">Dienste, die beim Start Zeit kosten oder auf deinem PC nicht gebraucht werden. Cleana schaltet nur ab, was du bestätigst, und merkt sich alles zum Rückgängigmachen.</p>
      <div class="list">${b.items.map(i => `<div class="li"><div class="app-ic" style="background:${i.recommended ? 'linear-gradient(135deg,#7c3aed,#0891b2)' : 'rgba(167,139,250,.14)'};color:${i.recommended ? '#fff' : 'var(--violet)'}">${icon('rocket')}</div>
        <div class="grow"><div class="ttl"><span class="mono">${esc(i.unit)}</span> ${i.recommended ? '<span class="badge cyan">empfohlen</span>' : ''} ${i.state !== 'enabled' ? `<span class="badge gray">${i.byCleana ? 'von Cleana abgeschaltet' : esc(i.state)}</span>` : ''}</div>
          <div class="desc">${esc(i.desc)}${i.time ? ` · kostet beim Start ${nf1.format(i.time)} s` : ''}</div>
          <div class="desc">${i.reason ? `<span style="color:var(--cyan)">→ ${esc(i.reason)}</span> · ` : ''}Abschalten: ${esc(i.safety)}</div></div>
        ${i.state === 'enabled' ? `<button class="btn sm ${i.recommended ? 'primary' : ''}" data-boot="${esc(i.unit)}" data-en="0">Abschalten</button>`
          : (i.state === 'disabled' ? `<button class="btn sm" data-boot="${esc(i.unit)}" data-en="1">Wieder einschalten</button>` : '')}</div>`).join('') || '<div class="empty">Nichts gefunden.</div>'}</div>`;
    $('#bootCard').onclick = async e => {
      const bt = e.target.closest('[data-boot]'); if (!bt) return;
      const en = bt.dataset.en === '1';
      if (!en && !await confirmBox('Dienst abschalten?', `<p><b class="mono">${esc(bt.dataset.boot)}</b> wird beim Start nicht mehr geladen und sofort beendet. Rückgängig jederzeit über „Wieder einschalten“.</p>`, 'Abschalten')) return;
      await runJob('/api/boot/toggle', { unit: bt.dataset.boot, enable: en }, { title: `${bt.dataset.boot} ${en ? 'einschalten' : 'abschalten'}` });
      Modal.onClose = () => current === 'startup' && go('startup');
    };
  });
  $('#failCard').addEventListener('click', async e => {
    const b = e.target.closest('[data-ignore]'); if (!b) return;
    e.stopPropagation();
    const on = b.dataset.on === '1';
    await api('/api/services/ignore', { unit: b.dataset.ignore, ignore: on });
    toast(on ? `${esc(b.dataset.ignore)} wird nicht mehr gemeldet` : `${esc(b.dataset.ignore)} wird wieder gemeldet`, 'ok');
    setTimeout(() => { refreshMini(); go('startup'); }, 400);
  });
  const renderSv = q => {
    q = (q || '').toLowerCase();
    $('#svBody').innerHTML = d.services.filter(s => !q || s.unit.toLowerCase().includes(q) || s.desc.toLowerCase().includes(q)).map(s => `<tr><td class="mono">${esc(s.unit)}</td>
      <td><span class="badge ${s.active === 'active' ? 'green' : s.active === 'failed' ? 'red' : 'gray'}">${esc(s.sub)}</span></td><td class="muted">${esc(s.desc)}</td></tr>`).join('');
  };
  renderSv('');
  $('#svq').oninput = e => renderSv(e.target.value);
  v.onclick = async e => {
    const t = e.target.closest('.toggle[data-file]');
    if (t) {
      const en = !t.classList.contains('on');
      const r = await api('/api/autostart', { file: t.dataset.file, enabled: en });
      if (r.ok) { t.classList.toggle('on', en); toast(`${en ? 'Eingeschaltet' : 'Ausgeschaltet'} – gilt ab der nächsten Anmeldung`, 'ok'); } else toast(esc(r.msg), 'err');
    }
    const rs = e.target.closest('[data-restart]');
    if (rs) runJob('/api/service/restart', { unit: rs.dataset.restart }, { title: `${rs.dataset.restart} neu starten`, onDone: () => setTimeout(() => go('startup'), 800) });
  };
};

/* =================================================================== Protokolle */
Pages.logs = v => {
  v.innerHTML = `<div class="card"><div class="row" style="margin-bottom:14px">
    <div class="tabs" style="margin:0" id="lTabs"><button data-p="3" class="on">Fehler</button><button data-p="4">Warnungen</button><button data-p="2">Kritisch</button></div>
    <div class="search">${icon('search')}<input id="lq" placeholder="Filtern …"></div><span class="spacer"></span><span class="muted" id="lInfo"></span></div>
    <div id="lList"><div class="skeleton"></div><div class="skeleton"></div></div></div>`;
  let items = [];
  const render = () => {
    const q = $('#lq').value.toLowerCase();
    const rows = items.filter(i => !q || i.msg.toLowerCase().includes(q) || i.unit.toLowerCase().includes(q));
    $('#lList').innerHTML = rows.length ? `<div class="table-wrap" style="max-height:calc(100vh - 270px)"><table><thead><tr><th>Zeit</th><th>Quelle</th><th>Meldung</th></tr></thead><tbody>
      ${rows.map(i => `<tr><td class="num" style="white-space:nowrap">${dt(i.t)}</td><td><span class="badge ${i.prio <= 2 ? 'red' : i.prio === 3 ? 'amber' : 'gray'}">${esc(i.unit)}</span></td><td class="mono" style="white-space:pre-wrap">${esc(i.msg)}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="empty">${icon('check')}<div>Keine Einträge – sehr gut.</div></div>`;
  };
  const load = async p => {
    const d = await api(`/api/logs?prio=${p}&limit=400`);
    items = d.items;
    $('#lInfo').textContent = `${items.length} Einträge seit dem Start${d.journalSize ? ' · Journal belegt ' + d.journalSize : ''}`;
    render();
  };
  $('#lTabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; $$('#lTabs button').forEach(x => x.classList.toggle('on', x === b)); load(b.dataset.p); };
  $('#lq').oninput = render;
  load(3);
};

/* =================================================================== Tipps */
Pages.tips = async v => {
  v.innerHTML = `<div class="skeleton" style="height:200px"></div>`;
  const o = await api('/api/overview');
  const i = o.insights;
  const counts = { crit: 0, warn: 0, info: 0, good: 0 };
  o.tips.forEach(t => counts[t.level]++);
  v.innerHTML = `
  <div class="grid g4">
    <div class="card"><div class="stat"><span class="v" style="color:var(--red)">${counts.crit}</span><span class="l">Kritisch</span></div></div>
    <div class="card"><div class="stat"><span class="v" style="color:var(--amber)">${counts.warn}</span><span class="l">Warnungen</span></div></div>
    <div class="card"><div class="stat"><span class="v" style="color:var(--blue)">${counts.info}</span><span class="l">Hinweise</span></div></div>
    <div class="card"><div class="stat"><span class="v" style="color:var(--green)">${o.health.score}</span><span class="l">Gesundheitswert</span></div></div>
  </div>
  <div class="card"><h3>${icon('bulb')} Alle Tipps & Vorschläge <span class="right">Hintergrundprüfung ${ago(i.checked)} <button class="btn sm" id="tRe">${icon('refresh')} Neu prüfen</button></span></h3>
    <div class="tips">${o.tips.map(tipHTML).join('')}</div></div>
  <div class="card"><h3>${icon('eye')} Was Cleana regelmäßig prüft</h3><div class="stats">
    <div class="stat"><span class="v num">${i.updates ?? '–'}</span><span class="l">Updates offen</span></div>
    <div class="stat"><span class="v num">${(i.failed || []).length}</span><span class="l">Dienste fehlgeschlagen</span></div>
    <div class="stat"><span class="v num">${i.cacheSize != null ? bytes(i.cacheSize, 1) : '–'}</span><span class="l">Programm-Cache</span></div>
    <div class="stat"><span class="v num">${i.trashSize != null ? bytes(i.trashSize, 1) : '–'}</span><span class="l">Papierkorb</span></div>
    <div class="stat"><span class="v num">${i.journal != null ? bytes(i.journal, 1) : '–'}</span><span class="l">Systemprotokoll</span></div>
    <div class="stat"><span class="v num">${i.kernels ?? '–'}</span><span class="l">Kernel installiert</span></div>
    <div class="stat"><span class="v num">${i.autostart ?? '–'}</span><span class="l">Autostart aktiv</span></div>
    <div class="stat"><span class="v num">${i.errors ?? '–'}</span><span class="l">Fehler seit Start</span></div>
    <div class="stat"><span class="v num">${i.dnsMs != null ? nf0.format(i.dnsMs) + ' ms' : '–'}</span><span class="l">DNS-Antwortzeit</span></div>
    <div class="stat"><span class="v num">${i.swappiness ?? '–'}</span><span class="l">Swappiness</span></div>
  </div></div>`;
  $('#tRe').onclick = async () => { await api('/api/refresh', {}); toast('Prüfung läuft – Ergebnisse in wenigen Sekunden', 'ok'); setTimeout(() => current === 'tips' && go('tips'), 12000); };
};
