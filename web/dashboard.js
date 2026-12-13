'use strict';

const metrics = [
  { key: 'cpu', label: 'Prozessor', symbol: 'cpu', focus: 'cCpu',
    detail: d => [d.freq && nf1.format(d.freq / 1000) + ' GHz', d.cores?.length && d.cores.length + ' Threads'].filter(Boolean).join(' · '),
    extra: d => 'Last (1 / 5 / 15 Min.)  ' + d.load.map(n => nf1.format(n)).join(' · ') },
  { key: 'mem', label: 'Arbeitsspeicher', symbol: 'ram', focus: 'cMem',
    detail: d => bytes(d.memUsed) + ' von ' + bytes(d.memTotal),
    extra: d => d.swapTotal ? 'Swap ' + pct(d.swap) : 'Kein Swap' },
  { key: 'gpuUtil', label: 'Grafikkarte', symbol: 'gpu', focus: 'cGpu',
    detail: d => d.gpu?.name?.replace(/^NVIDIA GeForce /, '') || 'Keine Grafikdaten',
    extra: d => d.gpu?.memTotal ? 'VRAM ' + bytes(d.gpu.memUsed * 1048576) + ' von ' + bytes(d.gpu.memTotal * 1048576) : '' },
  { key: 'cpuTemp', label: 'Temperatur', symbol: 'thermo', focus: 'cCpu',
    detail: d => d.gpu?.temp != null ? 'CPU · GPU ' + deg(d.gpu.temp) : 'CPU-Temperatur' }
];
const shortcuts = [
  ['clean', 'sparkles', 'Bereinigen'], ['speed', 'gauge', 'Speedtest'], ['repair', 'wrench', 'Reparatur'],
  ['programs', 'package', 'Programme'], ['security', 'shield', 'Sicherheit'], ['report', 'pdf', 'Bericht (PDF)']
];

// Zwei Bündel aus Bézierkurven. Nur die fertigen Ebenen bewegen sich.
function lightWaves() {
  const bundle = (count, path) => Array.from({length: count}, (_, i) =>
    `<path d="${path(i / (count - 1))}"/>`).join('');
  return `<svg class="waves" viewBox="0 0 720 240" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="tide"><stop stop-color="#8574ff" stop-opacity="0"/><stop offset=".27" stop-color="#907aff"/>
        <stop offset=".54" stop-color="#52aeff"/><stop offset=".78" stop-color="#49ffdf"/><stop offset="1" stop-color="#5abaff"/></linearGradient>
      <linearGradient id="swell"><stop stop-color="#4fa4ff" stop-opacity="0"/><stop offset=".42" stop-color="#497aff"/>
        <stop offset=".72" stop-color="#9b7aff"/><stop offset="1" stop-color="#8fceff"/></linearGradient>
    </defs>
    <g class="back-wave" fill="none" stroke="url(#swell)" stroke-width=".85">
      ${bundle(42, t => `M0 ${140+t*95} C180 ${130-180*t} 276 ${50+180*t} 425 ${112+54*t} S650 ${-85+250*t} 780 ${26+160*t}`)}
    </g>
    <g class="front-wave" fill="none" stroke="url(#tide)" stroke-width=".95">
      ${bundle(52, t => `M0 ${174+79*t} C140 ${75+10*t} 253 ${300-202*t} 435 ${125+30*t} S620 ${20+174*t} 780 ${64-46*t}`)}
    </g>
    <g fill="#b9eaff">${Array.from({length: 90}, (_, i) =>
      `<circle cx="${130+(i*137)%600}" cy="${(i*i*31+73*i)%239}" r="${i%7?0.85:1.55}" opacity="${.15+(i%6)/10}"/>`).join('')}</g>
  </svg>`;
}

function scoreDial() {
  return `<div class="dial">
    <svg viewBox="0 0 200 200" aria-hidden="true">
      <defs><linearGradient id="scoreColor" x1="0" y1="0" x2=".95" y2=".6">
        <stop stop-color="#9872ff"/><stop offset=".5" stop-color="#4eacff"/><stop offset="1" stop-color="#35e7bf"/>
      </linearGradient></defs>
      <circle cx="100" cy="100" r="95" pathLength="100" class="notches"/>
      <circle cx="100" cy="100" r="81" class="dial-track"/>
      <circle cx="100" cy="100" r="81" pathLength="100" id="scoreArc" transform="rotate(-90 100 100)"/>
    </svg>
    <strong class="num" id="scoreNumber">–</strong><span>von 100</span>
  </div>`;
}

function metricCard({key, label, symbol}) {
  return `<button class="card metric ${key}" data-metric="${key}">
    <span class="metric-heading"><i>${icon(symbol)}</i>${label}${icon('diagonal', 'open-detail')}</span>
    <span class="metric-value num"><b>–</b><small></small></span>
    <span class="metric-detail"></span><canvas aria-hidden="true"></canvas>
  </button>`;
}

function setupGraphs() {
  const series = [
    {key: 'rx', label: 'Download', color: 'var(--download)'}, {key: 'tx', label: 'Upload', color: 'var(--upload)'}
  ];
  const net = new LineChart($('#netChart'), {series, unit: v => bytes(v, 0) + '/s', grid: 3});
  function setRange(minutes) {
    net.setLiveWindow(minutes * 60);
    $$('#netRange button').forEach(button => button.setAttribute('aria-pressed', Number(button.dataset.minutes) === minutes));
    $('#netTicks').innerHTML = [4, 3, 2, 1, 0].map(i => `<span>${i ? '−' + i * minutes * 15 + ' s' : 'Jetzt'}</span>`).join('');
  }
  setRange(1);
  $('#netRange').onclick = event => {
    const button = event.target.closest('button');
    if (button) setRange(Number(button.dataset.minutes));
  };
  const cards = metrics.map(metric => {
    const card = $('[data-metric="' + metric.key + '"]');
    const chart = miniChart($('canvas', card), 'var(--accent)');
    chart.set([Live.series(metric.key, 60)]);
    card.onclick = () => go('performance', metric.focus);
    return {metric, chart, card, value: $('b', card), unit: $('small', card), note: $('.metric-detail', card)};
  });

  function update(d, append = true) {
    for (const {metric, chart, card, value, unit, note} of cards) {
      const reading = metric.key === 'gpuUtil' ? d.gpu?.util : d[metric.key];
      if (append) chart.push([reading]);
      tweenNum(value, reading, v => v == null ? '–' : nf0.format(v));
      unit.textContent = reading == null ? '' : metric.key === 'cpuTemp' ? '°C' : '%';
      note.textContent = metric.detail(d);
      card.dataset.tip = [note.textContent, metric.extra?.(d), 'Leistung anzeigen'].filter(Boolean).join(' · ');
    }
    if (append) net.pushLive(d);
    tweenNum($('#dDown'), d.rx, rateF);
    tweenNum($('#dUp'), d.tx, rateF);
    $('#dUptime').textContent = dur(d.uptime);
    $('#dProcs').textContent = nf0.format(d.procs);
  }
  if (Live.last) update(Live.last, false);
  onLeave(Live.on(update));
}

Pages.dashboard = view => {
  view.innerHTML = `
    <section class="card health-banner">
      <div id="worldArt" aria-hidden="true">${Appearance.art()}</div>${scoreDial()}
      <div class="health-copy">
        <div class="eyebrow">${icon('activity')} Systemgesundheit</div>
        <h2 id="hLabel">Wird geprüft …</h2>
        <p id="hSummary">Cleana liest die Systemwerte ein.</p>
        <button id="scoreDetails" disabled>Details ansehen ${icon('arrow')}</button>
      </div>
    </section>
    <section class="grid metrics" aria-label="Live-Messwerte">${metrics.map(metricCard).join('')}</section>
    <div class="grid dash-split">
      <section class="card traffic-card">
        <h3><button class="network-link" onclick="go('network')">${icon('wifi')} Netzwerk ${icon('diagonal', 'open-detail')}</button>
          <span class="right" id="netRange" role="group" aria-label="Zeitraum">${[1,2,5].map(n => `<button data-minutes="${n}">${n} Min.</button>`).join('')}</span>
        </h3>
        <div class="rates">
          <div>${icon('down')}<span>Download</span><b id="dDown">–</b></div>
          <div>${icon('up')}<span>Upload</span><b id="dUp">–</b></div>
        </div>
        <canvas id="netChart" class="chart" aria-label="Verlauf von Download und Upload"></canvas>
        <div id="netTicks" aria-hidden="true"></div>
      </section>
      <section class="card quick-card"><h3>${icon('zap')} Schnellaktionen</h3>
        <div class="shortcuts">${shortcuts.map(([key, symbol, label]) => `<button data-shortcut="${key}">${icon(symbol)}${label}</button>`).join('')}</div>
      </section>
    </div>
    <div class="grid dash-stats">
      ${[['clock','Laufzeit','dUptime'],['layers','Prozesse','dProcs'],['activity','Datenverkehr heute','dToday'],['gauge','Letzter Speedtest','dSpeed']]
        .map(([symbol,label,id]) => `<div class="stat">${icon(symbol)}<span class="l">${label}</span><b id="${id}" class="num">–</b></div>`).join('')}
    </div>
    <div class="grid dash-split">
      <section class="card"><h3>${icon('bulb')} Tipps & Vorschläge <span class="right"><button class="btn sm" onclick="go('tips')">Alle ansehen</button></span></h3>
        <div class="tips" id="dTips"><div class="skeleton"></div></div></section>
      <section class="card"><h3>${icon('disk')} Laufwerke <span class="right"><button class="btn sm" onclick="go('storage')">Details</button></span></h3>
        <div id="dParts"><div class="skeleton"></div></div></section>
    </div>
    <section class="card"><h3>${icon('monitor')} Dein System <span class="right"><button class="btn sm" onclick="go('health')">Alle Details</button></span></h3>
      <div class="stats system-facts" id="dSys"><div class="skeleton"></div></div></section>`;
  $('.shortcuts').onclick = event => {
    const key = event.target.closest('button')?.dataset.shortcut;
    if (key === 'report') runJob('/api/report', {}, {title: 'Gesundheitsbericht erstellen'});
    else if (key) go(key);
  };
  setupGraphs();
  refreshMini();
};

function scoreDetails(health) {
  const list = health.reasons.map(r => `<li><b>−${r.points}</b>${esc(r.why)}</li>`).join('');
  Modal.open('Systemgesundheit', `
    <h3>${health.score} von 100 Punkten · ${esc(health.label)}</h3>
    <p class="muted">Cleana startet mit 100 Punkten und zieht für aktuelle Auffälligkeiten Punkte ab.</p>
    ${list ? `<ul class="reasons">${list}</ul>` : '<p>Bei der letzten Prüfung gab es keine Abzüge.</p>'}`,
    '<button class="btn primary" onclick="Modal.close(); go(\'tips\')">Tipps ansehen</button>');
}

function overviewUnavailable() {
  const number = $('#scoreNumber');
  cancelAnimationFrame(number._raf);
  number._v = number._cur = null;
  number.textContent = '–';
  $('#scoreArc').style.strokeDashoffset = 100;
  $('#hLabel').textContent = 'Daten fehlen';
  $('#hSummary').textContent = 'Cleana versucht es in fünf Sekunden erneut.';
  $('#scoreDetails').disabled = true;
  $('#pageSub').textContent = 'Systemdaten zurzeit nicht verfügbar';
}

function renderOverview(o) {
  const {health, static: s, pending} = o;
  $('#pageSub').textContent = [s.hostname, s.os].filter(Boolean).join('  ·  ');
  const number = $('#scoreNumber');
  if (!pending && number._v !== health.score) {
    if (number._v == null) number._v = 0;
    tweenNum(number, health.score, n => nf0.format(n), 1100);
    $('#scoreArc').style.strokeDashoffset = 100 - health.score;
  }
  $('#scoreArc').style.stroke = health.score < 55 ? 'var(--red)' : health.score < 75 ? 'var(--amber)' : '';
  $('#hLabel').textContent = pending ? 'Wird geprüft …' : health.label;
  const count = health.reasons.length;
  $('#hSummary').textContent = pending ? 'Die Systemprüfung läuft im Hintergrund.'
    : !count ? 'Keine Auffälligkeiten bei der letzten Prüfung.'
    : count === 1 ? health.reasons[0].why
    : `${count} Hinweise beeinflussen deinen Wert.`;
  $('#scoreDetails').disabled = pending;
  $('#scoreDetails').onclick = () => scoreDetails(health);

  const now = new Date();
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  const traffic = o.traffic[day];
  $('#dToday').textContent = traffic ? bytes(traffic[0] + traffic[1]) : '–';
  $('#dSpeed').textContent = o.speed ? nf0.format(o.speed.download) + ' Mbit/s' : '–';
  const facts = [
    ['Betriebssystem', s.os], ['Kernel', s.kernel], ['Prozessor', s.cpu], ['Arbeitsspeicher', bytes(s.memTotal, 0)],
    ['Grafik', s.gpus[0]?.replace(/[\[\]]/g, '')], ['Mainboard', s.board], ['Rechnername', s.hostname],
    ['Oberfläche', `${s.desktop} (${s.session})`]
  ];
  // Fokus und Scrollposition in unveränderten Listen erhalten.
  function replace(id, html) {
    const el = $(id);
    if (el._html === html) return;
    el._html = html;
    el.innerHTML = html;
    animateMeters(el);
  }
  replace('#dSys', facts.map(([key, value]) => `<div class="stat"><span class="l">${key}</span><b>${esc(value || '–')}</b></div>`).join(''));
  replace('#dParts', partBars(o.disks.partitions.slice(0, 6)) || 'Keine Laufwerksdaten verfügbar.');
  replace('#dTips', o.tips.slice(0, 4).map(tipHTML).join('') || (pending ? 'Prüfung läuft …' : 'Aktuell keine Empfehlungen.'));
}
