// The semantic playground: drop cluster dots on it, move the control point, and the embedding is the mean of the clusters around it.
// Two modes of the dots. Control (the default): the dots stand still (drawn filled); a press and move sets the point, and a click acts
// by the selector next to Edit. Edit (the button, or hold Ctrl): the dots are drawn as open rings and can be dragged; the press does not
// control the sound, and Clear and Save appear at the bottom left (Clear empties the playground; Save keeps it as a preset, see
// blocks/clusters.js). Double-click a dot (either mode) removes it, and the control point goes to the nearest place of what is left.
// The selector: Glide (a click starts a straight glide to it, in the time of the knob) or Path (the clicks add the numbered points of a
// path, joined by dotted lines that carry their time; Play moves the control point along them; click a time to type another).
// In Path mode the path is also drawn in the atlas (a white line; the server samples it, see tracePath).
// A click on point 1 closes the path (the last point is the first one too): Play then loops until Stop. Another click on 1 opens it again.
import {S, bus, clampP, dist, ref} from '../../shared/core/state.js';
import {createKnob} from '../../shared/core/knob.js';
import {linear} from '../../shared/core/maps.js';
import {header} from '../../shared/core/ui.js';
import {drawPointer} from '../../shared/core/pointer.js';
import {midi} from '../../shared/core/midi.js';
import {ctrlButton} from '../../shared/core/ctrlbutton.js';
import {createSelector} from '../../shared/core/selector.js';

const DOT_R = 8;                  // px: the dots
const GRAB_PX = 12, MOVE_TOL = 5;     // px: distance that grabs a dot; press-and-move threshold
const MARK_R = 10, MARK_HIT = 12;     // px: the numbered points of a path, and the distance that grabs one
const ZONE_TOL = 6;                   // px: how far from the gray zone a path point may be placed
const LABEL_H = 18;                   // px: the time on a line of the path
const T_MAX = 600;                    // s: the longest time of a segment

const fmtT = (t) => (Number.isInteger(t) ? String(t) : t.toFixed(1)) + 's';

export function mount(root, ctx) {
  const T = ctx.theme;
  const PX = ctx.size, HALF = PX / 2;      // the canvas: its size is CANVAS in theme.js
  root.innerHTML = header('Semantic playground') + `<canvas data-ref="canvas" width="${ctx.size}" height="${ctx.size}"></canvas>
    <div class="plane-actions left" data-ref="editActions" hidden>
      <button data-ref="clearAll" title="remove every source from the playground">Clear</button>
      <button data-ref="save" title="keep the sources of the playground and their places as a preset">Save</button>
    </div>
    <div class="plane-actions right" data-ref="pathActions" hidden>
      <button data-ref="pathPlay" title="move the point along the path, from 1">&#9654; Play</button>
      <button data-ref="pathClear" title="remove the points of the path">Clear path</button>
    </div>`;
  const tools = ref(root, 'tools');
  tools.innerHTML = `<button data-ref="edit" title="move the dots instead of controlling the sound (hold Ctrl for the same, while held)">Edit</button>
    `;
  const timeKnob = createKnob({map: linear(0, 60), value: S.glideT, def: S.glideT, step: 0.5, size: 26, inline: true, label: 'Glide time',
    format: (v) => v.toFixed(1) + ' s', onChange: (v) => { S.glideT = v; }});
  const modeSel = createSelector(root, {options: [{value: 'glide', label: 'Glide'}, {value: 'path', label: 'Path'}], value: S.mode,
    title: 'what a click does: glide to the point, or add a point to a path',
    onChange: (v) => { S.mode = v; stopMotion(); syncMode(); }});
  tools.append(modeSel.button, timeKnob.el);
  const pc = ref(root, 'canvas');
  // edit mode, a ctrl button: the button latches it, Ctrl turns it on while held; never in Path mode (there the dots stand still)
  const editBtn = ref(root, 'edit');
  const edit = ctrlButton(editBtn, {enabled: () => !inPath(), onChange: (on) => {
    S.editDots = on; ref(root, 'editActions').hidden = !on; draw();
  }});

  const planeRaw = (e) => { const r = pc.getBoundingClientRect(); return [(e.clientX - r.left) / PX * 2 - 1, 1 - (e.clientY - r.top) / PX * 2]; };
  const toPx = (p) => [(p[0] + 1) * HALF, (1 - p[1]) * HALF];
  // the index of the dot nearest to a plane point, if within GRAB_PX px; otherwise -1
  function dotNear(p) {
    let best = -1, bd = GRAB_PX;
    const a = toPx(p);
    S.dots.forEach((d, i) => { if (!d) return; const dd = dist(a, toPx(d)); if (dd < bd) { bd = dd; best = i; } });
    return best;
  }
  const inPath = () => S.mode === 'path';
  // the index of the path point under a plane point (within MARK_HIT px), or -1
  function markNear(p) {
    const a = toPx(p);
    let best = -1, bd = MARK_HIT;
    S.path.forEach((w, k) => { const dd = dist(a, toPx(w.p)); if (dd < bd) { bd = dd; best = k; } });
    return best;
  }
  // the rectangles of the times on the lines, in px, from the last draw: [{k, x, y, w, h}]
  let labelBoxes = [];
  const labelAt = (e) => {
    const r = pc.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    return labelBoxes.find((b) => Math.abs(x - b.x) <= b.w / 2 && Math.abs(y - b.y) <= b.h / 2) || null;
  };

  // ask for a point: the next live call projects it on the zone of the dots. False with no dots
  function moveCtrl(p) {
    if (!S.dots.some((x) => x !== null)) return false;
    S.aim = p.slice(); S.needLocate = true; return true;
  }

  function draw() {
    const g = pc.getContext('2d');
    g.fillStyle = T.bg; g.fillRect(0, 0, PX, PX);
    g.strokeStyle = T.panel;
    g.beginPath(); g.moveTo(HALF, 0); g.lineTo(HALF, PX); g.moveTo(0, HALF); g.lineTo(PX, HALF); g.stroke();
    // the zone of the dots: a gray polygon (3+), a segment (2), a ring (1)
    const ids = S.lastLive && S.lastLive.outline ? S.lastLive.outline : [];
    const corners = ids.filter((i) => S.dots[i]).map((i) => toPx(S.dots[i]));
    if (corners.length >= 3) {
      g.beginPath();
      corners.forEach((q, k) => { if (k === 0) g.moveTo(q[0], q[1]); else g.lineTo(q[0], q[1]); });
      g.closePath();
      g.fillStyle = T.zone; g.fill();
    } else if (corners.length === 2) {
      g.beginPath(); g.moveTo(corners[0][0], corners[0][1]); g.lineTo(corners[1][0], corners[1][1]);
      g.strokeStyle = T.accentFaint; g.lineWidth = 3; g.stroke(); g.lineWidth = 1;
    } else if (corners.length === 1) {
      g.beginPath(); g.arc(corners[0][0], corners[0][1], 10, 0, 2 * Math.PI);
      g.strokeStyle = T.accentFaint; g.lineWidth = 2; g.stroke(); g.lineWidth = 1;
    }
    // the lines of the path (under the dots)
    const wp = inPath() ? S.path.map((w) => toPx(w.p)) : [];
    const line = S.loop && wp.length > 1 ? [...wp, wp[0]] : wp;            // a closed path goes back to point 1
    if (line.length > 1) {
      g.save(); g.setLineDash([4, 5]); g.strokeStyle = T.accentSoft; g.lineWidth = 1.5;
      g.beginPath(); line.forEach((q, k) => { if (k === 0) g.moveTo(q[0], q[1]); else g.lineTo(q[0], q[1]); }); g.stroke();
      g.restore();
    }
    // the dots, in the colour of their block: filled and still in control mode, open rings (to grab) in edit mode
    S.dots.forEach((d, i) => {
      if (!d) return;
      const q = toPx(d), col = ctx.palette[i] || T.line;
      g.beginPath(); g.arc(q[0], q[1], DOT_R, 0, 2 * Math.PI);
      if (S.editDots) { g.fillStyle = T.bg; g.fill(); g.strokeStyle = col; g.lineWidth = 3; g.stroke(); g.lineWidth = 1; }
      else { g.fillStyle = col; g.fill(); g.strokeStyle = T.bg; g.lineWidth = 1.5; g.stroke(); g.lineWidth = 1; }
    });
    // the names, right of and below the dot (left of it when they would run past the edge)
    g.font = `600 13px ${T.font}`; g.fillStyle = T.text;
    S.dots.forEach((d, i) => {
      if (!d) return;
      const q = toPx(d), text = S.names[i] || '', w = g.measureText(text).width;
      g.fillText(text, q[0] + 10 + w > PX ? q[0] - 10 - w : q[0] + 10, q[1] + 4);
    });
    // the path: the time in the middle of each line, and the numbered points
    labelBoxes = [];
    if (line.length > 1) {
      g.font = `600 12px ${T.font}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let k = 0; k < line.length - 1; k++) {
        const text = fmtT(S.path[k].t), x = (line[k][0] + line[k + 1][0]) / 2, y = (line[k][1] + line[k + 1][1]) / 2, w = g.measureText(text).width + 12;
        g.fillStyle = T.panel; g.fillRect(x - w / 2, y - LABEL_H / 2, w, LABEL_H);
        g.strokeStyle = T.line; g.strokeRect(x - w / 2 + 0.5, y - LABEL_H / 2 + 0.5, w - 1, LABEL_H - 1);
        g.fillStyle = T.text; g.fillText(text, x, y + 0.5);
        labelBoxes.push({k, x, y, w, h: LABEL_H});
      }
      g.textAlign = 'start'; g.textBaseline = 'alphabetic';
    }
    if (wp.length) {                                       // a ring at each point and its number beside it (the control point may sit on the ring)
      g.font = `700 13px ${T.font}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      wp.forEach((q, k) => {
        g.beginPath(); g.arc(q[0], q[1], MARK_R - 2, 0, 2 * Math.PI);
        g.strokeStyle = T.accent; g.lineWidth = 2; g.stroke(); g.lineWidth = 1;
        const tx = q[0] + MARK_R + 4, ty = q[1] - MARK_R - 1, text = k === 0 && S.loop ? `1\u00b7${wp.length + 1}` : String(k + 1);   // a closed path: point 1 is also the last
        g.lineWidth = 4; g.strokeStyle = T.bg; g.strokeText(text, tx, ty); g.lineWidth = 1;
        g.fillStyle = T.accent; g.fillText(text, tx, ty);
      });
      g.textAlign = 'start'; g.textBaseline = 'alphabetic';
    }
    const c = toPx(S.ctrl);                                // the control point (core/pointer.js)
    drawPointer(g, T, c[0], c[1]);
  }

  // --- the movements of the control point: a glide (to a clicked point) or the playing of the path; one at a time ---
  let glideTok = null, pathTok = null;
  const playBtn = ref(root, 'pathPlay');
  function syncPlay() {
    const on = pathTok !== null;
    playBtn.innerHTML = on ? '&#9632; Stop' : '&#9654; Play';
    playBtn.classList.toggle('on', on);
    playBtn.disabled = !on && S.path.length < 2;
  }
  // the path as a line in the atlas: asked from the server (10 points along each line) when the path or the sources change
  let traceTok = 0;
  async function refreshTrace() {
    const tok = ++traceTok;
    if (!inPath() || S.path.length < 2 || !S.dots.some((x) => x !== null)) {
      if (S.pathTrace) { S.pathTrace = null; bus.emit('trace'); }
      return;
    }
    let r = null;
    try { r = await ctx.api.tracePath({dots: S.dots, path: S.path.map((w) => w.p), loop: S.loop, per: 10}); } catch (e) { r = null; }
    if (tok !== traceTok) return;                          // a newer one was asked meanwhile
    S.pathTrace = r && r.points.length > 1 ? r : null;
    bus.emit('trace');
  }
  function stopMotion() { glideTok = null; if (pathTok) { pathTok = null; syncPlay(); } }

  // glide: a straight line to the clicked point, in S.glideT seconds (0 jumps)
  async function startGlide(target) {
    if (!S.dots.some((x) => x !== null)) return;
    stopMotion();
    const l0 = S.ctrl.slice(), Tg = S.glideT, t0 = performance.now(), tok = {};
    glideTok = tok;
    let proj = null;
    try { proj = (await ctx.api.project({dots: S.dots, p: target})).c; } catch (e) { proj = null; }
    if (glideTok !== tok) return;                          // a press and move, or a new click, took over
    if (!proj) { glideTok = null; return; }
    const end = proj.slice();
    const step = () => {
      if (glideTok !== tok) return;
      const f = Tg <= 0 ? 1 : Math.min(1, (performance.now() - t0) / 1000 / Tg);
      if (!moveCtrl(f >= 1 ? end.slice() : [l0[0] + f * (end[0] - l0[0]), l0[1] + f * (end[1] - l0[1])])) { glideTok = null; return; }
      draw(); ctx.live.request();
      if (f < 1) requestAnimationFrame(step); else glideTok = null;
    };
    if (Tg <= 0) step(); else requestAnimationFrame(step);
  }

  // the path: from point 1, along each line in its time (a copy of the path as it is when Play is pressed). A closed path goes back to
  // point 1 and round again until Stop (unless all its times are 0: that would never end, so it plays once).
  function playPath() {
    if (S.path.length < 2 || !S.dots.some((x) => x !== null)) return;
    stopMotion();
    const pts = S.path.map((w) => ({p: w.p.slice(), t: w.t}));
    const loop = S.loop && pts.reduce((a, w) => a + w.t, 0) > 0;
    if (loop) pts.push({p: pts[0].p.slice(), t: 0});       // the way back to 1
    const tok = {};
    pathTok = tok; syncPlay();
    let seg = 0, segStart = performance.now();
    moveCtrl(pts[0].p); draw(); ctx.live.request();
    const step = () => {
      if (pathTok !== tok) return;
      const now = performance.now();
      let f = 1;
      while (seg < pts.length - 1) {                       // a segment of 0 s is a jump: the loop goes on to the next
        const Ts = pts[seg].t;
        f = Ts <= 0 ? 1 : Math.min(1, (now - segStart) / 1000 / Ts);
        if (f < 1) break;
        seg += 1; segStart = Ts <= 0 ? now : segStart + Ts * 1000;
        if (loop && seg >= pts.length - 1) seg = 0;        // round again, without a gap
      }
      const at = seg >= pts.length - 1 ? pts[pts.length - 1].p
        : [pts[seg].p[0] + f * (pts[seg + 1].p[0] - pts[seg].p[0]), pts[seg].p[1] + f * (pts[seg + 1].p[1] - pts[seg].p[1])];
      if (!moveCtrl(at)) { pathTok = null; syncPlay(); return; }
      draw(); ctx.live.request();
      if (!loop && seg >= pts.length - 1) { pathTok = null; syncPlay(); return; }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // a click in Path mode: a new point, if it is on the gray zone (the server answers with the closest point of the zone)
  async function addPoint(p) {
    if (!S.dots.some((x) => x !== null)) return;
    let proj = null;
    try { proj = (await ctx.api.project({dots: S.dots, p})).c; } catch (e) { proj = null; }
    if (!proj || dist(toPx(p), toPx(proj)) > ZONE_TOL) return;       // outside the zone: nothing
    S.loop = false;                                                 // a point added after the loop was closed opens the path again
    if (S.path.length) S.path[S.path.length - 1].t = S.glideT;      // the line that now leads to the new point
    S.path.push({p: proj, t: S.glideT});
    if (S.path.length === 1) { stopMotion(); moveCtrl(proj); ctx.live.request(); }   // the point goes to 1 and stays while more are added
    syncPlay(); draw(); refreshTrace();
  }
  // closes the path on point 1 (Play then goes round until Stop), or opens it again; the line back to 1 has the time of the last point
  function toggleLoop() {
    S.loop = !S.loop;
    if (S.loop) S.path[S.path.length - 1].t = S.glideT;
    syncPlay(); draw(); refreshTrace();
  }
  function removePoint(k) {
    stopMotion();
    S.path.splice(k, 1);
    if (S.path.length < 2) S.loop = false;
    syncPlay(); draw(); refreshTrace();
  }

  // the time of a line: click it to type another (Enter keeps it, Escape or a click away leaves it)
  function editTime(box) {
    const w = S.path[box.k];
    if (!w) return;
    const input = document.createElement('input');
    input.className = 'num-edit path-time'; input.value = fmtT(w.t);
    input.style.left = (pc.offsetLeft + box.x - 31) + 'px'; input.style.top = (pc.offsetTop + box.y - 10) + 'px';
    root.appendChild(input); input.focus(); input.select();
    let done = false;
    const finish = (keep) => {
      if (done) return; done = true;
      const v = parseFloat(input.value.replace(/s\s*$/i, ''));
      if (keep && Number.isFinite(v) && S.path[box.k] === w) w.t = Math.min(T_MAX, Math.max(0, Math.round(v * 10) / 10));
      input.remove(); draw();
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
    input.addEventListener('blur', () => finish(true));
  }

  // --- the gesture in progress: where it was pressed, the dot it grabbed (or -1), and its state ---
  let pg = null;
  pc.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (e.target !== pc) return;
    pc.setPointerCapture(e.pointerId);
    const raw = planeRaw(e), i = dotNear(clampP(raw)), grab = S.editDots && i >= 0;
    pg = {id: e.pointerId, x: e.clientX, y: e.clientY, hit: grab ? i : -1, edit: S.editDots, dragging: false, moving: false, off: null};
    if (grab) pg.off = [S.dots[i][0] - raw[0], S.dots[i][1] - raw[1]];     // the dot does not jump
  });
  // the control point at the weighted position of the selection
  function selCtrl() {
    let x = 0, y = 0;
    S.sel.idx.forEach((i, k) => { x += S.sel.lam[k] * S.dots[i][0]; y += S.sel.lam[k] * S.dots[i][1]; });
    return [x, y];
  }
  function gestureMove(g, e) {
    const far = dist([e.clientX, e.clientY], [g.x, g.y]) >= MOVE_TOL, raw = planeRaw(e);
    if (g.hit >= 0) {                                      // a grabbed dot follows the pointer
      if (!far && !g.dragging) return;
      g.dragging = true; S.draggingDot = true;
      S.dots[g.hit] = clampP([raw[0] + g.off[0], raw[1] + g.off[1]]);
      if (S.sel && S.sel.idx.includes(g.hit)) S.ctrl = selCtrl();
    } else if (g.edit) {                                   // edit mode: a press away from a dot does nothing
      return;
    } else {                                               // else the control point follows (a glide or the path is cancelled)
      if (far && !g.moving) { g.moving = true; stopMotion(); }
      if (!g.moving || !moveCtrl(clampP(raw))) return;
    }
    draw(); ctx.live.request();
  }
  pc.addEventListener('pointermove', (e) => { if (pg && e.pointerId === pg.id) gestureMove(pg, e); });
  // release: a click (under 5 px) acts by the selector (Glide: a glide to it; Path: a new point, or the time of a line when it is on one)
  function endPlane(e) {
    if (!pg || e.pointerId !== pg.id) return;
    const g = pg; pg = null;
    gestureMove(g, e);
    S.draggingDot = false;
    if (g.dragging || g.moving || dist([e.clientX, e.clientY], [g.x, g.y]) >= MOVE_TOL) return;
    const p = clampP(planeRaw(e));
    if (g.edit) return;                                    // edit mode never controls the sound
    if (inPath()) {
      const mk = markNear(p);                              // a point wins over a time that lies under it
      if (mk === 0 && S.path.length >= 2) { toggleLoop(); return; }       // the last point is the first one too (or no longer)
      if (mk >= 0) return;                                 // on a point already (a double-click removes it)
      const box = labelAt(e);
      if (box) { editTime(box); return; }
      addPoint(p); return;
    }
    startGlide(p);
  }
  pc.addEventListener('pointerup', endPlane);
  pc.addEventListener('pointercancel', endPlane);
  pc.addEventListener('dblclick', (e) => {
    const p = clampP(planeRaw(e));
    if (inPath() && !S.editDots) { const k = markNear(p); if (k >= 0) { removePoint(k); return; } }   // a point of the path
    const i = dotNear(p);                                  // else a dot: removed; the next live call brings the control point back into the zone
    if (i < 0) return;
    stopMotion();
    S.dots[i] = null;
    if (!S.dots.some((x) => x !== null)) { S.sel = null; S.lastLive = null; }
    draw(); bus.emit('dots'); ctx.live.request();
  });

  // --- the tools: Edit, the selector, the time; Clear and Save (edit mode); Play and Clear path (Path) ---
  function syncMode() {
    modeSel.set(S.mode);
    if (inPath()) edit.off();                              // Edit is off in Path mode, and cannot be switched on
    editBtn.disabled = inPath();
    editBtn.title = inPath() ? 'not available in Path mode' : 'move the dots instead of controlling the sound (hold Ctrl for the same, while held)';
    edit.sync();
    ref(root, 'pathActions').hidden = !inPath();
    timeKnob.el.title = (inPath() ? 'Time of each new line of the path' : 'Glide time') + ' (double-click: reset)';
    syncPlay(); draw(); refreshTrace();
  }
  playBtn.addEventListener('click', () => { if (pathTok) { stopMotion(); } else playPath(); });
  ref(root, 'pathClear').addEventListener('click', () => { stopMotion(); S.path = []; S.loop = false; syncPlay(); draw(); refreshTrace(); });
  // empties the playground: no dots, no path (also what a preset does before it puts its dots)
  function clearAll() {
    stopMotion();
    S.dots = Array(S.K).fill(null); S.path = []; S.loop = false;
    S.sel = null; S.lastLive = null;
    syncPlay(); draw(); bus.emit('dots'); ctx.live.request();
  }
  ref(root, 'clearAll').addEventListener('click', clearAll);
  ref(root, 'save').addEventListener('click', () => ctx.presets && ctx.presets.save());

  // MIDI: the x and the y of the point asked for (the other one stays where it is)
  const midiMove = (p) => { stopMotion(); if (moveCtrl(p)) { draw(); ctx.live.request(); } };
  midi.addXY(root, 'Semantic playground', (t) => midiMove([2 * t - 1, S.aim[1]]), (t) => midiMove([S.aim[0], 2 * t - 1]));

  bus.on('live', draw); bus.on('dots', () => { draw(); refreshTrace(); }); bus.on('boot', () => { syncMode(); });
  ctx.plane = {canvas: pc, planeRaw, draw, clear: clearAll, stop: stopMotion};
  syncMode();
}
