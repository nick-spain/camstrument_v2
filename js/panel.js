// Builds the settings panel from SCHEMA and keeps it in sync with `settings`.

import { SCHEMA, settings, setSetting, onSettingsChange } from './settings.js';
import { BUILTIN, userPresets, applyPreset, saveCurrentAs, deleteUserPreset } from './presets.js';

function buildPresets(container) {
  const details = document.createElement('details');
  details.open = true;
  details.innerHTML = `
    <summary>Presets</summary>
    <label class="ctl ctl-select">
      <span class="ctl-name">Load a preset</span>
      <select id="preset-select"></select>
      <small class="ctl-help">Style presets change sound and visuals. Room presets only tune motion detection.</small>
    </label>
    <div class="preset-buttons">
      <button type="button" id="preset-save">Save current as…</button>
      <button type="button" id="preset-delete" disabled>Delete</button>
    </div>`;
  container.append(details);
  const select = details.querySelector('#preset-select');
  const del = details.querySelector('#preset-delete');

  function fill(selected = '') {
    const opt = (value, label) => `<option value="${value}">${label.replace(/[<&"]/g, '')}</option>`;
    const mine = userPresets();
    select.innerHTML =
      opt('', 'Choose…') +
      `<optgroup label="Styles">${BUILTIN.filter((p) => p.kind === 'style').map((p) => opt('b:' + p.id, p.name)).join('')}</optgroup>` +
      `<optgroup label="Room">${BUILTIN.filter((p) => p.kind === 'room').map((p) => opt('b:' + p.id, p.name)).join('')}</optgroup>` +
      (mine.length
        ? `<optgroup label="My presets">${mine.map((p, i) => opt('u:' + i, p.name)).join('')}</optgroup>`
        : '');
    select.value = selected;
    del.disabled = !select.value.startsWith('u:');
  }

  const find = (value) => {
    if (value.startsWith('b:')) return BUILTIN.find((p) => 'b:' + p.id === value);
    if (value.startsWith('u:')) return userPresets()[Number(value.slice(2))];
    return null;
  };

  select.addEventListener('change', () => {
    const p = find(select.value);
    if (p) applyPreset(p);
    del.disabled = !select.value.startsWith('u:');
  });
  details.querySelector('#preset-save').addEventListener('click', () => {
    const name = (window.prompt('Name for this preset:') || '').trim();
    if (!name) return;
    saveCurrentAs(name);
    const i = userPresets().findIndex((p) => p.name === name);
    fill('u:' + i);
  });
  del.addEventListener('click', () => {
    const p = find(select.value);
    if (p && window.confirm(`Delete the preset "${p.name}"?`)) {
      deleteUserPreset(p.name);
      fill();
    }
  });
  fill();
}

export function buildPanel(container) {
  const controls = new Map(); // key -> { item, row, input, output }
  buildPresets(container);

  for (const group of SCHEMA) {
    const details = document.createElement('details');
    details.open = true;
    const summary = document.createElement('summary');
    summary.textContent = group.group;
    details.append(summary);

    for (const item of group.items) {
      const row = document.createElement('label');
      row.className = `ctl ctl-${item.type}`;
      const name = document.createElement('span');
      name.className = 'ctl-name';
      name.textContent = item.label;
      if (item.help) row.title = item.help;
      row.append(name);

      let input;
      let output = null;
      if (item.type === 'range') {
        input = document.createElement('input');
        input.type = 'range';
        input.min = item.min;
        input.max = item.max;
        input.step = item.step;
        output = document.createElement('output');
        row.append(output, input);
        input.addEventListener('input', () => setSetting(item.key, parseFloat(input.value)));
      } else if (item.type === 'select') {
        input = document.createElement('select');
        row.append(input);
        input.addEventListener('change', () => {
          const v = typeof item.default === 'number' ? parseFloat(input.value) : input.value;
          setSetting(item.key, v);
        });
      } else if (item.type === 'toggle') {
        input = document.createElement('input');
        input.type = 'checkbox';
        row.prepend(input);
        input.addEventListener('change', () => setSetting(item.key, input.checked));
      } else if (item.type === 'color') {
        input = document.createElement('input');
        input.type = 'color';
        row.append(input);
        input.addEventListener('input', () => setSetting(item.key, input.value));
      }
      if (item.help) {
        const help = document.createElement('small');
        help.className = 'ctl-help';
        help.textContent = item.help;
        row.append(help);
      }
      details.append(row);
      const c = { item, row, input, output };
      controls.set(item.key, c);
      if (item.type === 'select') fillOptions(c, item.options);
      else sync(c);
    }
    container.append(details);
  }

  function fillOptions(c, options) {
    c.input.replaceChildren(
      ...options.map((o) => {
        const el = document.createElement('option');
        el.value = String(o.value);
        el.textContent = o.label;
        return el;
      }),
    );
    c.options = options;
    sync(c);
  }

  function sync(c) {
    const v = settings[c.item.key];
    if (c.item.type === 'toggle') c.input.checked = !!v;
    else if (c.item.type === 'select') {
      // A saved value may be gone (e.g. an unplugged camera): fall back to the first option.
      const has = c.options?.some((o) => String(o.value) === String(v));
      c.input.value = has ? String(v) : String(c.options?.[0]?.value ?? '');
    } else c.input.value = String(v);
    if (c.output) c.output.textContent = c.item.format ? c.item.format(v) : String(v);
  }

  function refreshVisibility() {
    for (const c of controls.values()) {
      c.row.hidden = c.item.showIf ? !c.item.showIf(settings) : false;
    }
  }

  onSettingsChange((key) => {
    const c = controls.get(key);
    if (c) sync(c);
    refreshVisibility();
  });
  refreshVisibility();

  return {
    /** Replace a select's options (used for the camera list). */
    setOptions(key, options) {
      const c = controls.get(key);
      if (c) fillOptions(c, options);
    },
  };
}
