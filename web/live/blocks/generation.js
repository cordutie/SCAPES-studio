// The Model panel. Top: the model menu and HQ / GPU (left; dev mode adds the solver and step menus under them) and the log (right, a black box). Then a row with the Steps and Semantic attention knobs (dev mode adds Past attention). Bottom half: the
// level meter with the volume knob, and ▶ ■ ● (play, stop, record). The light at the top right is green when the generation is
// faster than real time, orange near the limit, red when the sound ran dry. Stop ends the sound with the fade-out of the last unit.
// The model menu lists the folders of models/ and switches the model on the server; the page then reloads.
import {S, ref} from '../../shared/core/state.js';
import {createKnob} from '../../shared/core/knob.js';
import {midi} from '../../shared/core/midi.js';
import {linear, log, fader, fmtDb, parseDb} from '../../shared/core/maps.js';
import {header} from '../../shared/core/ui.js';
import {fillModelMenu} from '../../shared/core/modelmenu.js';
import {placeMenuUnder} from '../../shared/core/selector.js';

const FLOOR_DB = -60;                                // the bottom of the meter
const TICKS = [-60, -48, -36, -24, -12, -6, 0];
const MAX_LOG_LINES = 200;

export function mount(root, ctx) {
  const T = ctx.theme, info = S.info;
  root.innerHTML = header('Model') + `
    <div class="m-top">
      <div class="m-left"><button class="model-btn" data-ref="modelbtn" title="choose another model"></button>
        <div class="switches"><button data-ref="hq">HQ</button><button data-ref="gpu">GPU</button></div>
        </div>
      <div class="m-log"><div class="live" data-ref="live"></div><div class="lines" data-ref="lines"></div></div>
    </div>
    <div class="m-knobs" data-ref="knobs"></div>
    <div class="m-bottom">
      <div class="m-meter"><canvas class="meter" data-ref="meter" width="360" height="130"></canvas>
        <div class="transport"><button data-ref="play" title="play">▶</button><button data-ref="stop" title="stop">■</button><button data-ref="rec" title="record what you hear to a WAV file">●</button><button data-ref="midi" title="MIDI learn: move a controller, then press a knob or fader to bind it (with no controller moved, the press deletes its map)">⏣</button></div></div>
      <div class="m-volume" data-ref="volume"></div>
    </div>
    <div class="menu" data-ref="menu" hidden></div>`;
  const tools = ref(root, 'tools');
  tools.innerHTML = `<span class="light" data-ref="light" data-state="off" title="green: faster than real time. orange: close to the limit. red: the sound ran dry, a frame was late. "></span>`;
  const modelBtn = ref(root, 'modelbtn'), menu = ref(root, 'menu'), liveEl = ref(root, 'live'), lines = ref(root, 'lines');
  const playBtn = ref(root, 'play'), stopBtn = ref(root, 'stop'), recBtn = ref(root, 'rec');
  modelBtn.textContent = info.dataset + ' ▾';                // the dataset; the codec and rate are in the menu and in the log
  modelBtn.title = `${info.dataset} · ${info.codec} · ${info.rate_label} (${info.model})`;
  // the switches, lit when on. HQ: the codec's own decoder; off: the model's fast decoder (decoder.pt). GPU: run on the
  // GPU; off: on the CPU. A switch that cannot move says why in the log.
  const hqBtn = ref(root, 'hq'), gpuBtn = ref(root, 'gpu');
  hqBtn.classList.toggle('on', !info.surrogate);
  gpuBtn.classList.toggle('on', !!info.gpu);
  hqBtn.title = 'HQ on: the original decoder. Off: the fast decoder (lighter, slightly lower quality)';
  gpuBtn.title = 'GPU on: run on the GPU. Off: on the CPU';
  async function flip(switches, what) {
    player.stop();
    hqBtn.disabled = gpuBtn.disabled = modelBtn.disabled = true;
    logLine(what + ' …');
    let r = null;
    try { r = await ctx.api.loadModel(info.model, switches); } catch (e) { r = {ok: false, error: String(e)}; }
    if (r.ok) { location.reload(); return; }
    logLine(r.error, true); hqBtn.disabled = gpuBtn.disabled = modelBtn.disabled = false;
  }
  hqBtn.addEventListener('click', (e) => { e.stopPropagation(); flip({surrogate: !info.surrogate}, info.surrogate ? 'HQ on' : 'HQ off'); });
  gpuBtn.addEventListener('click', (e) => { e.stopPropagation(); flip({device: info.gpu ? 'cpu' : 'cuda'}, info.gpu ? 'GPU off' : 'GPU on'); });
  const player = ctx.player;

  // --- the log ---
  const stamp = () => new Date().toTimeString().slice(0, 8);
  function logLine(text, warn) {
    const row = document.createElement('div');
    if (warn) row.className = 'warn';
    row.textContent = stamp() + '  ' + text;
    lines.appendChild(row);
    while (lines.children.length > MAX_LOG_LINES) lines.firstChild.remove();
    lines.scrollTop = lines.scrollHeight;
  }
  logLine(`model ${info.dataset} · ${info.codec} · ${info.rate_label}`);
  logLine(info.model);
  logLine(`decoder: ${info.surrogate ? 'fast (HQ off)' : 'original (HQ on)'} · ${info.gpu ? 'GPU' : 'CPU'}`);
  if (info.decoder_note) logLine(info.decoder_note, true);
  logLine(`${info.codec_mode === 'atoms' ? 'atoms' : 'blocks'}: ${info.rate_hz.toFixed(2)} Hz conditioning · memory ${info.memory_s.toFixed(2)} s · ${info.sample_rate} Hz audio`);
  if (!player) { logLine('audio is not available in this browser', true); playBtn.disabled = stopBtn.disabled = recBtn.disabled = true; return; }

  // --- the knobs (applied when the knob is released). Steps: the steps of the flow (NFE). Semantic attention: how strongly the sound
  // follows the dots you placed (CFG). Dev mode (python app.py --dev-mode)
  // adds the solver and step-schedule menus and the Past attention knob (seconds of its own past the model listens to) ---
  const knobs = ref(root, 'knobs');
  knobs.append(
    createKnob({label: 'Steps', map: log(info.nfe_range[0], info.nfe_range[1]), value: info.nfe, def: info.nfe, step: 1, size: 48,
                format: (v) => String(Math.round(v)), onCommit: (v) => { player.setParams({nfe: Math.round(v)}); logLine('steps (NFE) ' + Math.round(v)); }}).el,
    createKnob({label: 'Semantic attention', map: linear(info.cfg_range[0], info.cfg_range[1]), value: info.cfg, def: info.cfg, step: info.cfg_step, size: 48,
                format: (v) => v.toFixed(1), onCommit: (v) => { player.setParams({cfg: v}); logLine('semantic attention (CFG) ' + v.toFixed(1)); }}).el);
  if (info.dev_mode) {
    const dev = document.createElement('div');
    dev.className = 'm-temp';
    dev.title = 'developer options';
    const pick = (label, values, key, current) => {
      const sel = document.createElement('select');
      sel.title = label;
      values.forEach((v) => { const o = document.createElement('option'); o.value = v; o.textContent = label + ' ' + v; sel.appendChild(o); });
      sel.value = current;
      sel.addEventListener('change', () => { player.setParams({[key]: sel.value}); logLine(label + ' ' + sel.value); });
      return sel;
    };
    dev.append(pick('solver', info.options.solver, 'solver', info.solver), pick('schedule', info.options.schedule, 'schedule', info.schedule));
    knobs.append(
      createKnob({label: 'Past attention', map: linear(0, info.past_max_s), value: info.past_max_s, def: info.past_max_s, step: 0.05, size: 48,
                format: (v) => v.toFixed(2) + ' s', onCommit: (v) => { player.setParams({past_s: v >= info.past_max_s - 1e-6 ? -1 : v}); logLine('past attention ' + v.toFixed(2) + ' s'); }}).el);
    ref(root, 'modelbtn').parentElement.append(dev);          // under HQ / GPU, in the left column
    logLine('dev mode: solver and schedule can be changed; the log shows where the time of a step goes');
  }
  ref(root, 'volume').append(
    createKnob({label: 'Volume', map: fader(6), value: 0, def: 0, size: 64, format: fmtDb, parse: parseDb,
                onChange: (v) => player.setVolume(Math.pow(10, v / 20))}).el);

  // --- the model menu ---
  async function openMenu() {
    let list = [];
    try { list = await ctx.api.models(); } catch (e) { list = []; }
    fillModelMenu(menu, list, (list.find((m) => m.current) || {}).name, (m) => { menu.hidden = true; if (!m.current) switchTo(m.name); }, 'loaded');
    menu.hidden = false;
    placeMenuUnder(menu, modelBtn, root, 320);                    // right under the button, no gap
  }
  modelBtn.addEventListener('click', (e) => { e.stopPropagation(); if (menu.hidden) openMenu(); else menu.hidden = true; });
  document.addEventListener('click', () => { menu.hidden = true; });
  async function switchTo(name) {
    player.stop();
    playBtn.disabled = stopBtn.disabled = modelBtn.disabled = true;
    logLine(`loading ${name} …`);
    let r = null;
    try { r = await ctx.api.loadModel(name); } catch (e) { r = {ok: false, error: String(e)}; }
    if (r.ok) { location.reload(); return; }
    logLine(r.error, true); modelBtn.disabled = false; buttons();
  }

  // --- play, stop, record ---
  let server = {state: 'idle'}, starting = false, lastError = '', lastUnder = 0, nearLimit = false;
  const WARN_EVERY_MS = 5000;                           // the same warning is written at most this often
  const lastWarn = {};
  const warnOnce = (kind, text) => { const now = performance.now(); if (now - (lastWarn[kind] ?? -1e9) >= WARN_EVERY_MS) { lastWarn[kind] = now; logLine(text, true); } };
  function buttons() {
    playBtn.disabled = !(player.connected() && server.state === 'idle' && player.isDrained()) || starting;
    stopBtn.disabled = server.state !== 'running';
    playBtn.classList.toggle('on', server.state === 'running');
  }
  playBtn.addEventListener('click', async () => {
    if (!S.dots.some((d) => d !== null)) { logLine('place a dot on the semantic playground first', true); return; }
    starting = true; buttons();
    await player.play();
  });
  stopBtn.addEventListener('click', () => player.stop());
  recBtn.addEventListener('click', () => {
    const rec = player.recorder;
    if (!rec) return;
    if (!rec.recording()) { rec.start(); recBtn.classList.add('rec'); logLine('recording …'); return; }
    const name = `scapes_${info.model}_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}`;
    const secs = rec.stop(name);
    recBtn.classList.remove('rec');
    logLine(secs ? `saved ${name}.wav (${secs.toFixed(1)} s)` : 'nothing was recorded', !secs);
  });
  // MIDI learn (shared/core/midi.js): the button is orange while it listens
  const midiBtn = ref(root, 'midi');
  if (!midi.supported) { midiBtn.disabled = true; midiBtn.title = 'MIDI is not available in this browser (use Chrome, Edge or Opera)'; }
  midiBtn.addEventListener('click', () => midi.toggleLearn());
  midi.on((e) => {
    if (e.type === 'learn') midiBtn.classList.toggle('on', e.on);
    else logLine(e.text, e.warn);
  });
  player.on('run', () => { starting = false; buttons(); });
  player.on('error', (m) => { starting = false; logLine(m.message, true); buttons(); });
  player.on('status', (m) => {
    if (m.state !== server.state) logLine({idle: 'stopped', running: 'running', stopping: 'stopping'}[m.state] || m.state);
    server = m; if (m.state !== 'idle') starting = false;
    if (m.error && m.error !== lastError) logLine(m.error, true);
    lastError = m.error || '';
    if ((m.underruns || 0) > lastUnder) warnOnce('under', `underruns: ${m.underruns} so far (the sound ran dry)`);
    lastUnder = m.underruns || 0;
    const near = m.state === 'running' && m.load > info.load_warn;
    if (near && !nearLimit) warnOnce('near', `load ${Math.round(100 * m.load)} %: near the limit, lower Steps`);
    nearLimit = near;
    buttons(); text(); updateLight(m);
  });
  player.on('drained', buttons);
  player.on('open', () => { logLine('connected'); buttons(); });
  player.on('close', () => { logLine('the connection to the server was lost', true); buttons(); });

  // the light: red when the sound ran dry (a frame was not there in time), orange when a step took more than load_warn of its hop
  // (close to the limit, or over it but absorbed by the buffer), else green; stopped: off. A colour that has been seen stays
  // for a moment, so that a short event can be seen.
  const light = ref(root, 'light'), seen = {warn: -1e9, late: -1e9};
  const mark = (kind) => { seen[kind] = performance.now(); };
  player.on('underrun', () => mark('late'));
  function updateLight(s) {
    const now = performance.now();
    if (s && s.state === 'running' && s.worst >= info.load_warn) mark('warn');
    const running = server.state === 'running';
    light.dataset.state = !running ? 'off' : now - seen.late < info.late_hold_s * 1000 ? 'late' : now - seen.warn < 500 ? 'warn' : 'ok';
  }
  setInterval(() => updateLight(null), 100);

  function text() {
    const s = server, load = Math.round(100 * (s.load || 0));
    const state = {idle: 'Stopped', running: 'Running', stopping: 'Stopping'}[s.state] || s.state;
    liveEl.textContent = `${state}  ·  load ${load} %  ·  ahead ${(s.lead || 0).toFixed(2)} s (target ${(s.target || 0).toFixed(2)})  ·  underruns ${s.underruns || 0}`
      + phases(s);
  }

  // dev mode: the share of the time of a step that each phase takes (past: encoding the past; memory: its keys and values; ode: the
  // integration; decode: the codec; other: the rest), and the total in ms
  function phases(s) {
    const p = s.phase_ms || {}, total = Object.values(p).reduce((a, b) => a + b, 0);
    if (!info.dev_mode || !total) return '';
    const order = ['past', 'memory', 'ode', 'decode', 'other'];
    return '  ·  ' + order.filter((k) => k in p).map((k) => `${k} ${Math.round(100 * p[k] / total)}%`).join(' ') + ` (${Math.round(total)} ms)`;
  }

  // --- the meter: peak of each channel after the effects, with a peak hold ---
  const mc = ref(root, 'meter'), W = 360, H = 130, left = 22, right = 6;
  const bar = {l: FLOOR_DB, r: FLOOR_DB}, hold = {l: FLOOR_DB, r: FLOOR_DB, tl: 0, tr: 0};
  const x = (db) => left + (W - left - right) * (Math.max(FLOOR_DB, Math.min(0, db)) - FLOOR_DB) / -FLOOR_DB;
  let last = performance.now();
  function meter(now) {
    const dt = (now - last) / 1000; last = now;
    const lv = player.levels(), g = mc.getContext('2d');
    g.fillStyle = T.bg; g.fillRect(0, 0, W, H);
    [['l', 8], ['r', 50]].forEach(([k, y]) => {
      bar[k] = Math.max(lv[k], bar[k] - 40 * dt);                           // falls 40 dB per second
      if (bar[k] >= hold[k]) { hold[k] = bar[k]; hold['t' + k] = now; } else if (now - hold['t' + k] > 1000) hold[k] -= 30 * dt;
      g.fillStyle = T.panel; g.fillRect(left, y, W - left - right, 34);
      g.fillStyle = T.accent; g.fillRect(left, y, x(bar[k]) - left, 34);
      g.fillStyle = T.text; g.fillRect(x(hold[k]) - 1, y, 2, 34);
      g.font = `600 13px ${T.font}`; g.fillText(k.toUpperCase(), 5, y + 22);
    });
    g.strokeStyle = T.line; g.fillStyle = T.text; g.textAlign = 'center'; g.font = `11px ${T.font}`;
    TICKS.forEach((db) => { g.beginPath(); g.moveTo(x(db), 92); g.lineTo(x(db), 98); g.stroke(); g.fillText(String(db), x(db), 114); });
    g.textAlign = 'left';
    requestAnimationFrame(meter);
  }
  requestAnimationFrame(meter);
  buttons(); text();
}
