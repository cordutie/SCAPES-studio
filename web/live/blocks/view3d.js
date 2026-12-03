// The atlas panel of Live: the shared 3-D view (web/shared/core/globe.js) with the mean of the selection (a ring) and the embedding being
// made (orange) on top, and in Path mode the path of the semantic playground as a white line (S.pathTrace, from blocks/plane.js).
import {S, bus} from '../../shared/core/state.js';
import {mountGlobe} from '../../shared/core/globe.js';

export function mount(root, ctx) {
  const globe = mountGlobe(root, ctx, {
    title: 'Atlas', cloud: () => S.cloud, labels: () => S.labels,
    overlay(g, project, T) {
      const trace = S.pathTrace;
      if (trace && trace.points.length > 1) {                // the path: white, with a small ring at each of its points
        g.save(); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.globalAlpha = 0.9;
        g.setLineDash([4, 5]);                               // dotted, as in the semantic playground
        g.beginPath();
        trace.points.forEach((p, k) => { const q = project(p); if (k === 0) g.moveTo(q[0], q[1]); else g.lineTo(q[0], q[1]); });
        g.stroke();
        g.setLineDash([]);                                   // the rings of the points are solid
        trace.marks.forEach((k) => { const q = project(trace.points[k]); g.beginPath(); g.arc(q[0], q[1], 3.5, 0, 2 * Math.PI); g.stroke(); });
        g.restore();
      }
      const live = S.lastLive;
      if (!(live && live.dec3 && live.mean3)) return;
      const d = project(live.dec3), m = project(live.mean3);
      g.strokeStyle = T.line; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(m[0], m[1]); g.lineTo(d[0], d[1]); g.stroke(); g.lineWidth = 1;
      g.beginPath(); g.arc(m[0], m[1], 5, 0, 2 * Math.PI); g.stroke();
      g.save();                                             // the embedding being made glows, as the points of the playgrounds do
      g.shadowColor = T.accent; g.shadowBlur = 16;
      g.beginPath(); g.arc(d[0], d[1], 6, 0, 2 * Math.PI); g.fillStyle = T.accent; g.fill(); g.fill();
      g.restore();
    },
  });
  bus.on('live', globe.draw); bus.on('boot', globe.draw); bus.on('trace', globe.draw);
}
