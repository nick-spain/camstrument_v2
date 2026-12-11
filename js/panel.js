// Builds the settings panel from SCHEMA and keeps it in sync with `settings`.

import { SCHEMA, settings, setSetting, onSettingsChange } from './settings.js';

export function buildPanel(container) {
  const controls = new Map(); // key -> { item, row, input, output }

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
