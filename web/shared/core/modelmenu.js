// The model menu of Live and Score, in two levels: the datasets the models were trained on, then (after a click) the models of that
// dataset, each as codec, conditioning rate and memory. `list` is what the server sends (name, dataset, codec, rate, memory_ms, size).
// pick(m) is called with the chosen model; tag marks the model that is loaded or shown now.
const alpha = new Intl.Collator(undefined, {sensitivity: 'base', numeric: true});
const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'}[c]));
const hz = (r) => +Number(r).toFixed(1);

export function fillModelMenu(menu, list, current, pick, tag) {
  const groups = new Map();
  for (const m of list) { const d = m.dataset || m.name; if (!groups.has(d)) groups.set(d, []); groups.get(d).push(m); }
  const button = (html, cls, onClick) => {
    const b = document.createElement('button');
    b.className = cls; b.innerHTML = html;
    b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
    menu.appendChild(b);
  };
  const datasets = () => {
    menu.innerHTML = '';
    for (const d of [...groups.keys()].sort(alpha.compare)) {
      const items = groups.get(d), here = items.some((m) => m.name === current);
      button(`${esc(d)}<small>${items.length} model${items.length > 1 ? 's' : ''}${here ? ' · ' + tag : ''}</small>`, here ? 'current' : '', () => models(d));
    }
  };
  const models = (d) => {
    menu.innerHTML = '';
    button('\u2190 datasets', 'back', datasets);
    const head = document.createElement('div');
    head.className = 'menu-head'; head.textContent = d;
    menu.appendChild(head);
    const items = groups.get(d).slice().sort((a, b) => alpha.compare(a.codec, b.codec) || a.rate - b.rate || alpha.compare(a.size, b.size));
    for (const m of items) {
      const here = m.name === current;
      button(`${esc(m.codec)} \u00b7 ${hz(m.rate)} Hz<small>${m.memory_ms} ms memory${m.size ? ' \u00b7 ' + esc(m.size) : ''}${here ? ' \u00b7 ' + tag : ''}</small>`, here ? 'current' : '', () => pick(m));
    }
  };
  datasets();
}
