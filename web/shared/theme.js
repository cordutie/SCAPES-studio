// Colours that canvases need. Everything else about the look is in theme.css: the colours of the page are its
// variables, read here once, so a canvas and the page can never disagree.

// The side of the square canvases (semantic playground, structure playground, atlas), in px. The panels and the page follow it:
// 520 is the roomy size; 480 fits a 1080p screen without scrolling.
export const CANVAS = 480;

// The colours of the semantic sources and their dots (60), from the track and clip palette of Ableton Live (its two main rows),
// ordered so that neighbours differ; the last six of the first 32 are muted, and from the 33rd on they are paler copies of the first 28.
// To change the colours of everything that follows a cluster (blocks, dots, atlas points, regions), change this list.
const BASE = ["#FF3636", "#19E9FF", "#F7F47C", "#886CE4", "#3DC300", "#FFA529", "#5480E4", "#E553A0",
  "#BFFB00", "#00BFAF", "#CC9927", "#D86CE4", "#FF94A6", "#25FFA8", "#10A4EE", "#F66C03",
  "#92A7FF", "#87FF67", "#99724B", "#B677C6", "#FF39D4", "#8BC5FF", "#1AFF2F", "#5CFFE8",
  "#007DC0", "#FFF034", "#C75A6B", "#4FA86F", "#B59A3A", "#6B7FA8", "#9C6BA8", "#6B9C9C"];

// Atlases can have up to 60 clusters: the colours after the 32 are the same ones, paler (the text of a block is dark, so it stays readable).
const pale = (hex) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.5 + 127.5).toString(16).padStart(2, '0')).join('');
export const PALETTE = BASE.concat(BASE.slice(0, 28).map(pale));
const DEFAULT = PALETTE.slice();

// Clusters that come from the same audio file are named after it with a number ("granular_cello", "granular_cello_2"): they get one
// colour of the list above, in shades of it (lightness and a little hue), so a file reads as one family. The shared PALETTE array is
// rewritten in place, so every block, dot, atlas point and region follows. The families, in alphabetical order (the order of the sources
// panel), walk once around the colour wheel: the saturated colours of the list sorted by hue, spread evenly over the families, so the
// colour tells where a family is in the alphabet. A model with no such groups keeps the plain palette.
const family = (name) => name.replace(/[ _]\d+$/, '').toLowerCase();
function satOf(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  return mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * l - 1));
}
function hueOf(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  if (!d) return 0;
  const h = (mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
  return (h + 360) % 360;
}
function shade(hex, t) {                      // t in [-1, 1]: darker .. lighter, same hue
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  let h = 0, sat = 0;
  if (d) {
    sat = d / (1 - Math.abs(2 * l - 1));
    h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  const hh = (h + 360) % 360, ll = Math.min(0.85, Math.max(0.42, l + 0.16 * t));
  const c = (1 - Math.abs(2 * ll - 1)) * sat, x = c * (1 - Math.abs(((hh / 60) % 2) - 1)), m = ll - c / 2;
  const [r1, g1, b1] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(hh / 60) % 6];
  return '#' + [r1, g1, b1].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
}
export function setClusterColours(names) {
  const groups = new Map();
  names.forEach((n, i) => { const k = family(n); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i); });
  PALETTE.length = 0;
  if (![...groups.values()].some((m) => m.length > 1)) { PALETTE.push(...DEFAULT); return; }
  const colours = names.map(() => '');
  const keys = [...groups.keys()].sort((a, b) => a.localeCompare(b, undefined, {numeric: true}));
  const wheel = DEFAULT.slice(0, 26).filter((c) => satOf(c) >= 0.5).sort((a, b) => hueOf(a) - hueOf(b));      // no browns
  keys.forEach((k, g) => {
    const ids = groups.get(k);
    const base = keys.length <= wheel.length ? wheel[Math.round(keys.length > 1 ? g * (wheel.length - 1) / (keys.length - 1) : 0)] : DEFAULT[g % DEFAULT.length];
    ids.forEach((i, j) => { colours[i] = ids.length === 1 ? base : shade(base, (j / (ids.length - 1)) * 2 - 1); });
  });
  PALETTE.push(...colours);
}

// The variables of theme.css that canvases use, as {name: value}.
export function readTheme(root) {
  const style = getComputedStyle(root);
  const v = (name) => style.getPropertyValue(name).trim();
  return {bg: v('--bg'), panel: v('--panel'), zone: v('--zone'), text: v('--text'), line: v('--line'),
          accent: v('--accent'), accentSoft: v('--accent-soft'), accentFaint: v('--accent-faint'), font: v('--font')};
}

// Adds a stylesheet to the page once; resolves when it has loaded.
export function loadCss(href) {
  return new Promise((resolve) => {
    if (document.querySelector(`link[href^="${href}"]`)) { resolve(); return; }
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href + '?v=' + Date.now();
    link.onload = link.onerror = () => resolve();
    document.head.appendChild(link);
  });
}
