// The structure playground (the disk): the error point, the part of the embedding that the clusters' means do not hold. Drag it, or switch Auto
// on and it moves by itself with the dynamics of the data, a new target every 1 / Hz seconds.
// Complexity (a toggle, left of Auto): the disk is coloured by the complexity of the sound, and the picture moves all the time. The server sends three numbers
// (a plane over the disk, 0 = the simplest sound of the dataset, 1 = the most complex) and only when the selection changes
// (studio/live/paint.py). The page draws it with a shader (web/live/blocks/paintgl.js): contour lines of a drifting noise, calm and smooth
// where the plane is low, turning into fine, turbulent detail where it is high.
import {S, bus, clampD, sleep, ref} from '../../shared/core/state.js';
import {createKnob} from '../../shared/core/knob.js';
import {linear} from '../../shared/core/maps.js';
import {header} from '../../shared/core/ui.js';
import {drawPointer} from '../../shared/core/pointer.js';
import {midi} from '../../shared/core/midi.js';
import {createPaint} from './paintgl.js';


export function mount(root, ctx) {
  const T = ctx.theme;
  const PX = ctx.size, HALF = PX / 2, R = HALF - 20;      // the canvas: its size is CANVAS in theme.js
  root.innerHTML = header('Structure playground') + `<canvas data-ref="canvas" width="${ctx.size}" height="${ctx.size}"></canvas>`;
  const tools = ref(root, 'tools');
  tools.innerHTML = `<button data-ref="paint" title="colour the disk by the complexity of the sound: calm and smooth where it is simple, fine and turbulent where it is complex">Complexity</button>
    <button data-ref="prior" title="the point moves by itself, following how the data changes">Auto</button>`;
  tools.append(createKnob({map: linear(0.5, 20), value: S.hz, def: S.hz, step: 0.5, size: 26, inline: true, label: 'Auto rate',
    format: (v) => v.toFixed(1) + ' Hz', onChange: (v) => { S.hz = v; if (S.prior) priorStart(); }}).el);
  const dc = ref(root, 'canvas'), priorBtn = ref(root, 'prior'), paintBtn = ref(root, 'paint');
  const diskRaw = (e) => { const r = dc.getBoundingClientRect(); return [(e.clientX - r.left - HALF) / R, (HALF - (e.clientY - r.top)) / R]; };

  // Paint: the picture is drawn by a shader on a canvas of its own, and copied under the axes of the disk
  const paintGl = createPaint(PX, HALF, R);
  // The scale is the dataset's, but the disk is stretched around its own centre so that it always shows some contrast: a disk that spans
  // 0.2 to 0.8 is shown as 0.1 to 0.9 (the span is brought up to SPAN, with at most MAX_GAIN times; a wider disk is left as it is).
  const SPAN = 0.8, MAX_GAIN = 2.5;
  function localPlane([a, bx, by]) {
    const span = 2 * Math.hypot(bx, by);                    // what the plane covers over the disk (from the edge to the edge)
    const gain = span > 1e-6 ? Math.min(MAX_GAIN, Math.max(1, SPAN / span)) : 1;
    return [a, bx * gain, by * gain];
  }
  function drawPaint(g) {
    if (S.paintOn && S.paintPlane && paintGl) paintGl.draw(g, localPlane(S.paintPlane), performance.now() / 1000);
  }

  function draw() {
    const g = dc.getContext('2d');
    g.fillStyle = T.bg; g.fillRect(0, 0, PX, PX);
    drawPaint(g);
    g.strokeStyle = T.panel;
    g.beginPath(); g.moveTo(HALF, 0); g.lineTo(HALF, PX); g.moveTo(0, HALF); g.lineTo(PX, HALF); g.stroke();
    g.strokeStyle = T.line;
    g.beginPath(); g.arc(HALF, HALF, R, 0, 2 * Math.PI); g.stroke();
    drawPointer(g, T, HALF + S.u[0] * R, HALF - S.u[1] * R);
  }

  // press and move sets the point (clamped to the circle); ignored while Auto is on
  let diskId = null;
  dc.addEventListener('pointerdown', (e) => { if (e.button !== 0 || S.prior) return; dc.setPointerCapture(e.pointerId); diskId = e.pointerId; });
  dc.addEventListener('pointermove', (e) => {
    if (diskId === null || e.pointerId !== diskId || S.prior) return;
    S.u = clampD(diskRaw(e)); draw(); ctx.live.request();
  });
  const end = (e) => { if (e.pointerId === diskId) diskId = null; };
  dc.addEventListener('pointerup', end); dc.addEventListener('pointercancel', end);

  // --- Auto (the prior of the atlas): one server sample per tick, then a straight move to it by the next tick ---
  let token = 0, hist = null, tickNo = 0;
  function priorStop() { token += 1; S.prior = false; priorBtn.classList.remove('on'); }
  function priorToggle() {
    if (S.prior) { priorStop(); return; }
    hist = Array(10).fill(0).map(() => S.u.slice());          // ten copies of the disk point, newest first
    S.prior = true; priorBtn.classList.add('on'); priorStart();
  }
  function priorStart() { token += 1; priorRun(token); }
  async function priorRun(tk) {
    let due = performance.now();
    while (tk === token) {
      if (due > performance.now()) await sleep(due - performance.now());
      if (tk !== token) return;
      const period = 1000 / S.hz, endAt = due + period;
      await priorTick(tk, endAt);
      due = endAt;
      if (performance.now() > due + period) due = performance.now();   // far behind: start now
    }
  }
  async function priorTick(tk, endAt) {
    const live = S.lastLive;
    if (!live || live.cluster === null || live.cluster === undefined) return;
    let r = null;
    try { r = await ctx.api.priorStep({hist, cluster: live.cluster, tick: tickNo++}); } catch (e) { return; }
    if (tk !== token || !r || !r.u) return;
    hist = [r.u, ...hist.slice(0, 9)];
    await moveDisk(tk, r.u, endAt);
  }
  // move the point in a straight line to target, arriving at endAt; false if the loop stopped
  function moveDisk(tk, target, endAt) {
    return new Promise((resolve) => {
      const from = S.u.slice(), t0 = performance.now(), dur = Math.max(0, endAt - t0);
      const step = () => {
        if (tk !== token) { resolve(false); return; }
        const f = dur <= 0 ? 1 : Math.min(1, (performance.now() - t0) / dur);
        S.u = f >= 1 ? target.slice() : [from[0] + f * (target[0] - from[0]), from[1] + f * (target[1] - from[1])];
        draw(); ctx.live.request();
        if (f < 1) requestAnimationFrame(step); else resolve(true);
      };
      requestAnimationFrame(step);
    });
  }
  priorBtn.addEventListener('click', priorToggle);
  // Paint: the toggle; while it is on the disk is redrawn every frame (the picture moves)
  let paintLoop = false;
  function paintFrame() {
    if (!S.paintOn) { paintLoop = false; return; }
    draw(); requestAnimationFrame(paintFrame);
  }
  paintBtn.addEventListener('click', () => {
    S.paintOn = !S.paintOn;
    paintBtn.classList.toggle('on', S.paintOn);
    draw(); if (S.paintOn) { ctx.live.request(); if (!paintLoop) { paintLoop = true; requestAnimationFrame(paintFrame); } }   // the plane of the current selection, if not held yet
  });
  // MIDI: the x and the y of the point (ignored while Auto moves it)
  const midiMove = (u) => { if (S.prior) return; S.u = clampD(u); draw(); ctx.live.request(); };
  midi.addXY(root, 'Structure playground', (t) => midiMove([2 * t - 1, S.u[1]]), (t) => midiMove([S.u[0], 2 * t - 1]));
  bus.on('live', draw); bus.on('dots', draw);
  bus.on('boot', () => {
    priorBtn.disabled = !S.hasPrior;
    if (!S.hasPrior) priorBtn.title = 'this atlas was saved without a prior';
    draw();
  });
  draw();
}
