// The semantic sources panel. A selector at the top right: Sources or Presets. Sources: the cluster blocks, named after the sounds they
// hold; drag a block onto the semantic playground to place its dot, double-click a block to rename it (kept in the model's folder for
// the next sessions). Poly (a ctrl button, greyed out on Presets): a click on a block selects it; dragging one of the selected blocks drops all
// of them at once, as the corners of a regular polygon around the drop point.
// Presets: the playgrounds saved with Save (shown in the playground in edit mode), as a list; "add" empties the playground and
// puts that preset's sources where they were saved. The presets are kept by the server, per model.
import {S, bus, clampP, ref} from '../../shared/core/state.js';
import {header} from '../../shared/core/ui.js';
import {ctrlButton} from '../../shared/core/ctrlbutton.js';
import {createSelector} from '../../shared/core/selector.js';

export function mount(root, ctx) {
  root.innerHTML = header('Semantic sources') + `<div class="blocks" data-ref="blocks"></div><div class="presets" data-ref="presets" hidden></div>`;
  const box = ref(root, 'blocks'), plist = ref(root, 'presets');
  // at the top right: Poly (Sources only) and the selector of the two views
  const tools = ref(root, 'tools');
  tools.innerHTML = `<button data-ref="poly" title="select several sources, then drag them onto the playground together, as a regular polygon (hold Ctrl for the same, while held)">Poly</button>`;
  const polyBtn = ref(root, 'poly');
  let tab = 'sources', order = [];
  const sel = new Set();                                   // the blocks selected with Poly (cluster indices)
  const poly = ctrlButton(polyBtn, {enabled: () => tab === 'sources', onChange: (on) => { if (!on) sel.clear(); mark(); }});
  const views = createSelector(root, {options: [{value: 'sources', label: 'Sources'}, {value: 'presets', label: 'Presets', short: 'Presets'}], value: 'sources',
    title: 'sources of the model, or the presets (saved playgrounds)', onChange: (v) => showTab(v)});
  tools.append(views.button);
  function showTab(t) {
    tab = t; views.set(t);                                 // the selector too, when the tab is changed by code (Save)
    box.hidden = t !== 'sources'; plist.hidden = t !== 'presets';
    polyBtn.disabled = t !== 'sources';                    // greyed out on Presets
    sel.clear(); poly.sync(); mark();
    if (t === 'presets') renderPresets();
  }

  function mark() {
    box.querySelectorAll('button').forEach((b) => { b.classList.toggle('cur', +b.dataset.i === S.cur && !poly.on()); b.classList.toggle('sel', sel.has(+b.dataset.i)); });
  }

  function build() {
    box.innerHTML = '';
    // alphabetical in the panel; i stays the index of the cluster
    order = S.names.map((n, i) => i).sort((a, b) => S.names[a].localeCompare(S.names[b], undefined, {sensitivity: 'base', numeric: true}));
    order.forEach((i) => {
      const name = S.names[i];
      const b = document.createElement('button');
      b.dataset.i = i;
      b.textContent = name;
      b.title = 'drag onto the playground · double-click to rename';
      b.style.background = ctx.palette[i] || ctx.theme.line;
      b.addEventListener('click', () => { if (poly.on()) return; S.cur = i; mark(); });
      b.addEventListener('dblclick', () => rename(i, b));
      b.addEventListener('pointerdown', (e) => down(e, i, b));
      b.addEventListener('pointermove', move);
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', cancel);
      box.appendChild(b);
    });
    mark();
  }

  // the block becomes a text box; Enter keeps the new name (empty: the original one), Escape leaves it
  function rename(i, b) {
    cancel({pointerId: bg ? bg.id : -1});
    const input = document.createElement('input');
    input.className = 'rename'; input.value = S.names[i]; input.maxLength = 40;
    input.style.background = b.style.background;
    b.replaceWith(input); input.focus(); input.select();
    let done = false;
    const finish = async (keep) => {
      if (done) return; done = true;
      if (keep) {
        try { S.names[i] = (await ctx.api.rename({index: i, name: input.value})).name; } catch (e) { /* keeps the old name */ }
      }
      build(); bus.emit('dots');                         // the plane writes the names next to the dots
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
    input.addEventListener('blur', () => finish(true));
  }

  // the drag in progress: the block, the pointer and the ghost ring that follows it (null until it moves)
  let bg = null;
  function down(e, i, b) {
    if (e.button !== 0) return;
    if (!poly.on()) { S.cur = i; mark(); }
    b.setPointerCapture(e.pointerId);
    bg = {i, id: e.pointerId, ghost: null};
  }
  function move(e) {
    if (!bg || e.pointerId !== bg.id) return;
    if (!bg.ghost) {
      bg.ghost = document.createElement('div');
      bg.ghost.className = 'ghost';
      bg.ghost.style.borderColor = ctx.palette[bg.i] || ctx.theme.line;
      if (poly.on() && sel.has(bg.i) && sel.size > 1) { bg.ghost.classList.add('poly'); bg.ghost.textContent = sel.size; }   // all of them come along
      ctx.root.appendChild(bg.ghost);
    }
    const a = ctx.root.getBoundingClientRect();
    bg.ghost.style.left = (e.clientX - a.left) + 'px';
    bg.ghost.style.top = (e.clientY - a.top) + 'px';
  }
  function dropGhost() { if (bg && bg.ghost) bg.ghost.remove(); }
  // the blocks as the corners of a regular polygon around a point of the plane (the first at the top, clockwise; two: left and right)
  function placePolygon(ids, at) {
    const n = ids.length, r = n === 2 ? 0.45 : 0.6;
    const cx = Math.min(1 - r, Math.max(-1 + r, at[0])), cy = Math.min(1 - r, Math.max(-1 + r, at[1]));
    const a0 = n === 2 ? 0 : Math.PI / 2, da = n === 2 ? Math.PI : 2 * Math.PI / n;
    ids.forEach((k, j) => { S.dots[k] = [cx + r * Math.cos(a0 - j * da), cy + r * Math.sin(a0 - j * da)]; });
  }
  // released inside the plane: the block's dot goes there (with Poly, a click on a block selects it, and a selected one takes all the
  // selected blocks along). A drop never moves the control point.
  function up(e) {
    if (!bg || e.pointerId !== bg.id) return;
    const i = bg.i, moved = bg.ghost !== null;
    dropGhost(); bg = null;
    if (poly.on() && !moved) { if (sel.has(i)) sel.delete(i); else sel.add(i); mark(); return; }
    const r = ctx.plane.canvas.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
    const at = ctx.plane.planeRaw(e), together = poly.on() && sel.has(i) && sel.size > 1;
    if (together) { placePolygon(order.filter((k) => sel.has(k)), at); sel.clear(); mark(); }
    else S.dots[i] = clampP(at);
    bus.emit('dots'); ctx.live.request();
  }
  function cancel(e) { if (bg && e.pointerId === bg.id) { dropGhost(); bg = null; } }

  // --- the presets ---
  const stamp = (t) => (t || '').slice(0, 16);
  function renderPresets(renameId = null) {
    views.setOptions([{value: 'sources', label: 'Sources'}, {value: 'presets', label: S.presets.length ? `Presets (${S.presets.length})` : 'Presets', short: 'Presets'}]);
    plist.innerHTML = '';
    if (!S.presets.length) {
      plist.innerHTML = `<div class="empty">No presets yet. Place sources on the semantic playground, switch Edit on and press Save: the playground is kept here.</div>`;
      return;
    }
    for (const p of S.presets) {
      const row = document.createElement('div');
      row.className = 'preset'; row.dataset.id = p.id;
      const n = p.dots.filter((d) => d).length;
      row.innerHTML = `<span class="pname" title="double-click to rename"></span><span class="pmeta"></span>
        <button class="padd" title="empty the playground and put this preset's sources there">add</button><button class="pdel" title="remove this preset for good">\u2715</button>`;
      row.querySelector('.pname').textContent = p.name;
      row.querySelector('.pmeta').textContent = `${n} source${n === 1 ? '' : 's'} · ${stamp(p.created)}`;
      row.querySelector('.padd').addEventListener('click', () => load(p));
      row.querySelector('.pdel').addEventListener('click', async () => {
        try { S.presets = await ctx.api.deletePreset({id: p.id}); } catch (e) { return; }
        renderPresets();
      });
      row.querySelector('.pname').addEventListener('dblclick', () => rename(p, row));
      plist.appendChild(row);
      if (p.id === renameId) rename(p, row);
    }
  }
  // the name becomes a text box (Enter keeps it, Escape leaves it)
  function rename(p, row) {
    const span = row.querySelector('.pname');
    if (!span) return;
    const input = document.createElement('input');
    input.className = 'prename'; input.value = p.name; input.maxLength = 60;
    span.replaceWith(input); input.focus(); input.select();
    let done = false;
    const finish = async (keep) => {
      if (done) return; done = true;
      if (keep && input.value.trim() && input.value.trim() !== p.name) {
        try { S.presets = await ctx.api.renamePreset({id: p.id, name: input.value}); } catch (e) { /* keeps the old name */ }
      }
      renderPresets();
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
    input.addEventListener('blur', () => finish(true));
  }
  // empties the playground, then puts the sources of the preset where they were saved; the control point goes to the closest place of the zone
  function load(p) {
    if (p.dots.length !== S.K) return;                     // a preset of another atlas: not for this model
    ctx.plane.clear();
    S.dots = p.dots.map((d) => (d ? d.slice() : null));
    S.aim = S.ctrl.slice(); S.needLocate = true;
    bus.emit('dots'); ctx.live.request();
  }
  // keeps what is on the playground; the list opens with the new preset's name ready to be typed
  async function save() {
    if (!S.dots.some((d) => d !== null)) return;
    try { S.presets = await ctx.api.savePreset({dots: S.dots}); } catch (e) { return; }
    showTab('presets'); renderPresets(S.presets[0] && S.presets[0].id);
  }
  ctx.presets = {save, load};
  bus.on('boot', async () => { try { S.presets = await ctx.api.presets(); } catch (e) { S.presets = []; } renderPresets(); });

  bus.on('boot', build);
}
