'use strict';

// Farbwelt und Helligkeit bleiben unabhängig. Nur bekannte Motive laden.
const Appearance = (() => {
  const worlds = new Map([
    ['polar', 'Polarlicht'], ['lagoon', 'Lagune'], ['forest', 'Bergwald'],
    ['sunset', 'Abendrot'], ['cosmos', 'Kosmos'], ['ice', 'Gletscher']
  ]);
  let choice = {theme: 'dark', world: 'polar'};
  let saved = choice, saving = false;

  function art(id = choice.world) {
    return id === 'polar' ? lightWaves() : `<img alt="" src="/assets/worlds/${id}.svg">`;
  }

  function controls() {
    return `<div class="setting">
      <span class="ttl">Modus</span>
      <div class="chips" id="themeChips" role="group" aria-label="Modus">
        <button class="chip" data-mode="dark">${icon('moon')} Dunkel</button>
        <button class="chip" data-mode="light">${icon('sun')} Hell</button>
      </div>
    </div>
    <div class="setting world-setting">
      <div class="ttl">Farbwelt</div>
      <div id="worldChoices" role="group" aria-label="Farbwelt">
        ${[...worlds].map(([id, name]) => `<button data-choice="${id}">
          <span class="world-preview" aria-hidden="true">${art(id)}</span>
          <span class="world-name">${name}${icon('check')}</span>
        </button>`).join('')}
      </div>
    </div>`;
  }

  function sync() {
    for (const button of $$('#themeChips button, #worldChoices button')) {
      const active = button.dataset.mode === choice.theme || button.dataset.choice === choice.world;
      button.setAttribute('aria-pressed', String(active));
      button.classList.toggle('on', active);
    }
  }

  function apply() {
    const root = document.documentElement;
    const changeArt = root.dataset.world !== choice.world;
    root.dataset.world = choice.world;
    root.dataset.theme = choice.theme;
    const light = choice.theme === 'light';
    const button = $('#themeBtn');
    button.innerHTML = icon(light ? 'moon' : 'sun');
    button.dataset.tip = light ? 'Dunkles Design einschalten' : 'Helles Design einschalten';
    if (changeArt && $('#worldArt')) $('#worldArt').innerHTML = art();
    sync();
    window.dispatchEvent(new Event('appearancechange'));
  }

  function init(settings) {
    choice = saved = {
      theme: settings.theme === 'light' ? 'light' : 'dark',
      world: worlds.has(settings.world) ? settings.world : 'polar'
    };
    apply();
  }

  // Schnelle Wechsel sofort zeigen, aber die Schreibvorgänge nacheinander abschließen.
  async function select(patch) {
    choice = {...choice, ...patch};
    apply();
    if (saving) return;
    saving = true;
    try {
      while (saved.theme !== choice.theme || saved.world !== choice.world) {
        const next = choice;
        await api('/api/settings', next);
        saved = next;
      }
    } catch {
      choice = saved;
      apply();
      toast('Darstellung konnte nicht gespeichert werden.', 'err');
    } finally { saving = false; }
  }

  return {init, apply, controls, sync, select, art};
})();

// Canvas benötigt die aufgelösten Hexwerte auch für die transparenten Verlaufsfarben.
function chartSeries(canvas, series) {
  const style = getComputedStyle(canvas);
  return series.map(item => {
    const variable = /^var\((--[\w-]+)\)$/.exec(item.color);
    const color = variable ? style.getPropertyValue(variable[1]).trim() : item.color;
    return {...item, color};
  });
}
