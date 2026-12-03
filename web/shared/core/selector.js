// A selector: a button with a triangle that opens a small menu of options, in the way of the model selector (the menu opens under the
// button, from its left edge). The look is in theme.css (.selector, .menu).
//   const sel = createSelector(root, {options: [{value, label, short}], value, title, onChange});   parent.append(sel.button)
// `short` (optional) is what the button shows for that option, so the button keeps its width whichever is chosen.
//   sel.set(value)  sel.get()  sel.setOptions(options)
// `up: true` opens the menu above the button (for a selector at the bottom of a block).
// `root` is the block (a positioned element): the menu is added to it.
// Puts a menu directly under a button, from its left edge, with no gap; moved left when it would run past the right edge of `root`.
export function placeMenuUnder(menu, button, root, minWidth = button.offsetWidth) {
  const r = root.getBoundingClientRect(), b = button.getBoundingClientRect();
  menu.style.left = (b.left - r.left) + 'px'; menu.style.top = (b.bottom - r.top) + 'px';
  menu.style.minWidth = minWidth + 'px';
  const over = (b.left - r.left) + menu.offsetWidth - (root.clientWidth - 6);
  if (over > 0) menu.style.left = Math.max(0, b.left - r.left - over) + 'px';
}

export function createSelector(root, {options, value, title = '', onChange = () => {}, up = false}) {
  const button = document.createElement('button');
  button.className = 'selector'; button.title = title;
  const menu = document.createElement('div');
  menu.className = 'menu small'; menu.hidden = true;
  root.appendChild(menu);
  let current = value;

  function paint() {
    const o = options.find((x) => x.value === current) || options[0];
    button.textContent = (o ? o.label : '') + ' ▾';
    menu.innerHTML = '';
    for (const x of options) {
      const item = document.createElement('button');
      item.textContent = x.label; item.className = x.value === current ? 'current' : '';
      item.addEventListener('click', (e) => {
        e.stopPropagation(); menu.hidden = true;
        if (x.value !== current) { current = x.value; paint(); onChange(current); }
      });
      menu.appendChild(item);
    }
  }
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!menu.hidden) { menu.hidden = true; return; }
    document.dispatchEvent(new MouseEvent('click'));          // closes the other menus
    menu.hidden = false;
    placeMenuUnder(menu, button, root);
    if (up) {                                                 // `up`: a selector at the bottom opens its menu above the button
      const b = button.getBoundingClientRect(), r = root.getBoundingClientRect();
      menu.style.top = Math.max(0, b.top - r.top - menu.offsetHeight) + 'px';
    }
  });
  document.addEventListener('click', () => { menu.hidden = true; });
  paint();
  return {button, set(v) { current = v; paint(); }, get: () => current, setOptions(o) { options = o; paint(); }};
}
