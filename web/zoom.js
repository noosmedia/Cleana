'use strict';

// 100 % bezieht sich auf Cleanas bisherige Fenstergröße.
const Zoom = (() => {
  const steps = [70, 80, 85, 90, 95, 100, 105, 110, 120, 130, 150];
  const presets = [80, 90, 100, 110, 120];
  let percent = 100;
  let saving = false, saved = 100;

  function render() {
    $('#zoomValue').textContent = percent + ' %';
    $('[data-zoom="minus"]').disabled = percent <= steps[0];
    $('[data-zoom="plus"]').disabled = percent >= steps[steps.length - 1];
    $$('#zoomPresets button').forEach(button => {
      const active = Number(button.dataset.zoom) === percent;
      button.classList.toggle('on', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  function apply(value) {
    Tip.hide();
    Controls.close();
    CtxMenu.close();
    percent = value;
    const native = window.webkit?.messageHandlers?.cleanaZoom;
    if (native) native.postMessage(value);
    else document.documentElement.style.zoom = String(value / 100);
    render();
  }

  // Bei gedrückter Taste nur den letzten noch offenen Wert nachsenden.
  async function save() {
    if (saving) return;
    saving = true;
    try {
      while (saved !== percent) {
        const value = percent;
        await api('/api/settings', {zoomPercent: value});
        saved = value;
      }
    } catch (error) {
      toast('Ansichtsgröße konnte nicht gespeichert werden.', 'err');
    } finally { saving = false; }
  }

  function change(action) {
    const next = action === 'plus' ? steps.find(n => n > percent)
      : action === 'minus' ? steps.findLast(n => n < percent) : Number(action);
    if (!steps.includes(next)) return;
    if (next !== percent) apply(next);
    save();
  }

  function init(value) {
    saved = Number.isInteger(value) && value >= 70 && value <= 150 ? value : 100;
    apply(saved);
    $('[data-zoom="minus"]').innerHTML = icon('minus');
    $('[data-zoom="plus"]').innerHTML = icon('plus');
    document.addEventListener('click', event => {
      const button = event.target.closest('button[data-zoom]');
      if (button) change(button.dataset.zoom);
    });
    document.addEventListener('keydown', event => {
      if (!event.ctrlKey || event.altKey || event.metaKey) return;
      const action = ({'+': 'plus', '=': 'plus', '-': 'minus', '0': '100'})[event.key];
      if (!action) return;
      event.preventDefault();
      change(action);
    });
  }

  function controls() {
    return `<div class="chips" id="zoomPresets" role="group" aria-label="Ansichtsgröße">
      ${presets.map(n => `<button class="chip" data-zoom="${n}">${n} %</button>`).join('')}
    </div>`;
  }
  // Im Browser liefert getBoundingClientRect bereits skalierte Koordinaten.
  function scale() { return Number(document.documentElement.style.zoom) || 1; }
  function rect(el) {
    const {left, top, width, height} = el.getBoundingClientRect();
    const z = scale();
    return new DOMRect(left / z, top / z, width / z, height / z);
  }
  return {init, controls, render, rect, scale};
})();
