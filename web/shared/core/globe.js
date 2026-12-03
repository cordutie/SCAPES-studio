// The 3-D atlas view, shared by Live and Score: the real embeddings (a thin sample, saved with the atlas) in the colour of their cluster,
// on a sphere you drag to rotate (or switch Rotate on: it turns slowly about three axes at once, at rates that never line up, so the view
// never repeats). The wheel zooms (about the pointer); Move (a ctrl button: hold Ctrl for the same) makes a drag move the view sideways and up
// or down instead of turning it, and shows Reset (bottom left), which brings the default view back.
// What each page adds on top is its `overlay(g, project, T)`: project(p) -> [x, y, depth] of a 3-D point.
import {ref} from './state.js';
import {header} from './ui.js';
import {ctrlButton} from './ctrlbutton.js';

// mountGlobe(root, ctx, {title, key, cloud: () => [[x, y, z]], labels: () => [cluster], overlay}) -> {draw}
export function mountGlobe(root, ctx, {title = 'Atlas', key = title, cloud, labels, overlay}) {
  const T = ctx.theme;
  const PX = ctx.size, HALF = PX / 2, R = HALF - 20;      // the canvas: its size is CANVAS in theme.js
  root.innerHTML = header(title, key) + `<canvas data-ref="canvas" width="${PX}" height="${PX}"></canvas>`;
  ref(root, 'tools').innerHTML = `<button data-ref="move" title="a press moves the view instead of turning it (hold Ctrl for the same, while held)">Move</button>
    <button data-ref="rotate" title="rotate slowly by itself">Rotate</button>`;
  // Reset appears at the bottom left while Move is on
  const actions = document.createElement('div');
  actions.className = 'plane-actions left'; actions.hidden = true;
  actions.innerHTML = `<button data-ref="reset" title="back to the default view (turn, zoom and position)">Reset</button>`;
  root.appendChild(actions);
  const vc = ref(root, 'canvas');
  const DEFAULT = {yaw: 0.6, pitch: -0.35, roll: 0};
  const ZOOM = {min: 0.5, max: 20, perPx: 0.0015};         // the wheel: zoom = zoom * exp(-deltaY * perPx)
  // zoom: scale of the sphere; px, py: how far the view was moved on the canvas (px); drag: the gesture in progress, {x, y, pan}
  const view = {...DEFAULT, zoom: 1, px: 0, py: 0, drag: null, auto: false};
  const RATES = {yaw: 0.31, pitch: 0.113, roll: 0.071};     // rad/s of the automatic rotation: unrelated, so it never repeats

  // orthographic projection with depth kept for the drawing order
  function project(p) {
    const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    const x1 = p[0] * cy + p[2] * sy, z1 = -p[0] * sy + p[2] * cy;
    const y2 = p[1] * cp - z1 * sp, z2 = p[1] * sp + z1 * cp;
    const cr = Math.cos(view.roll), sr = Math.sin(view.roll);                 // roll: turn about the line of sight
    const Rz = R * view.zoom;
    return [HALF + view.px + (x1 * cr - y2 * sr) * Rz, HALF + view.py - (x1 * sr + y2 * cr) * Rz, z2];
  }

  // the sphere and the thousands of points only change when the view turns or the cloud changes, so they are drawn once into a layer
  // and copied; a live update (many per second while the control point moves) draws just the overlay on top
  const layer = document.createElement('canvas');
  layer.width = layer.height = PX;
  const dots = document.createElement('canvas');
  dots.width = dots.height = PX;
  let layerKey = null;
  function drawLayer() {
    const g = layer.getContext('2d');
    g.fillStyle = T.bg; g.fillRect(0, 0, PX, PX);
    g.strokeStyle = T.panel;
    const rings = [(t) => [Math.cos(t), Math.sin(t), 0], (t) => [Math.cos(t), 0, Math.sin(t)], (t) => [0, Math.cos(t), Math.sin(t)]];
    rings.forEach((f) => {
      g.beginPath();
      for (let k = 0; k <= 96; k++) {
        const q = project(f(2 * Math.PI * k / 96));
        if (k === 0) g.moveTo(q[0], q[1]); else g.lineTo(q[0], q[1]);
      }
      g.stroke();
    });
    g.strokeStyle = T.line; g.beginPath(); g.arc(HALF + view.px, HALF + view.py, R * view.zoom, 0, 2 * Math.PI); g.stroke();
    const size = 2.4 * Math.min(3, Math.max(1, Math.sqrt(view.zoom)));          // the points grow a little with the zoom
    const points = cloud() || [], labs = labels() || [];
    const order = points.map((p, i) => { const q = project(p); return [q[0], q[1], q[2], i]; });
    order.sort((a, b) => a[2] - b[2]);
    // the points go onto a canvas of their own; a blurred copy under the sharp one is the glow, in each point's colour. One blur per
    // redraw of the layer (a turn, a zoom, a new cloud), nothing per live frame.
    const pg = dots.getContext('2d');
    pg.clearRect(0, 0, PX, PX);
    order.forEach((q) => { pg.fillStyle = ctx.palette[labs[q[3]]] || T.line; pg.fillRect(q[0] - size / 2, q[1] - size / 2, size, size); });
    g.save(); g.filter = 'blur(3px)'; g.globalAlpha = 0.7; g.drawImage(dots, 0, 0); g.restore();
    g.drawImage(dots, 0, 0);
  }

  function draw() {
    const pts = cloud(), labs = labels();
    const key = [view.yaw, view.pitch, view.roll, view.zoom, view.px, view.py].join(',');
    if (layerKey === null || layerKey.key !== key || layerKey.pts !== pts || layerKey.labs !== labs) {
      drawLayer(); layerKey = {key, pts, labs};
    }
    const g = vc.getContext('2d');
    g.drawImage(layer, 0, 0);
    if (overlay) overlay(g, project, T);
  }

  // a press turns the view; with Move on (or Ctrl held) it moves the view instead
  const move = ctrlButton(ref(root, 'move'), {onChange: (on) => { actions.hidden = !on; }});
  vc.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    vc.setPointerCapture(e.pointerId);
    view.drag = {x: e.clientX, y: e.clientY, pan: move.on() || e.ctrlKey};
  });
  vc.addEventListener('pointermove', (e) => {
    const d = view.drag;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (d.pan) { const k = PX / vc.getBoundingClientRect().width; view.px += dx * k; view.py += dy * k; }
    else { view.yaw += dx * 0.01; view.pitch += dy * 0.01; }
    d.x = e.clientX; d.y = e.clientY;
    draw();
  });
  const end = () => { view.drag = null; };
  vc.addEventListener('pointerup', end); vc.addEventListener('pointercancel', end);
  // the wheel zooms about the pointer: the point of the sphere under it stays under it
  vc.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = vc.getBoundingClientRect(), k = PX / r.width;
    const ox = (e.clientX - r.left) * k - HALF, oy = (e.clientY - r.top) * k - HALF;
    const z = Math.min(ZOOM.max, Math.max(ZOOM.min, view.zoom * Math.exp(-e.deltaY * ZOOM.perPx))), f = z / view.zoom;
    view.px = ox - (ox - view.px) * f; view.py = oy - (oy - view.py) * f; view.zoom = z;
    draw();
  }, {passive: false});
  ref(root, 'reset').addEventListener('click', () => { Object.assign(view, DEFAULT, {zoom: 1, px: 0, py: 0}); draw(); });

  // the automatic rotation: yaw, pitch and roll advance at their own rates
  let lastT = 0;
  function spin(now) {
    if (!view.auto) return;
    const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    view.yaw += RATES.yaw * dt; view.pitch += RATES.pitch * dt; view.roll += RATES.roll * dt;
    draw(); requestAnimationFrame(spin);
  }
  const rotateBtn = ref(root, 'rotate');
  rotateBtn.addEventListener('click', () => {
    view.auto = !view.auto; rotateBtn.classList.toggle('on', view.auto);
    if (view.auto) { lastT = performance.now(); requestAnimationFrame(spin); }
  });
  return {draw, canvas: vc};
}
