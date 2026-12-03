// The picture of Paint: contour lines of a drifting noise field, drawn by a fragment shader on a canvas of its own (WebGL2) and copied
// onto the disk. The plane [a, bx, by] gives the complexity t = a + bx x + by y at each point of the disk (0 simplest, 1 most complex).
// Complexity is the number of octaves of the noise: at t near 0 there is one smooth, wide ring pattern; as t grows, finer octaves fade in,
// the contour lines get denser and thinner, and a warp of the field makes them turbulent. The time only moves the noise (higher octaves
// faster), so the picture is alive and its complexity stays where the plane puts it.
const INK = [1.0, 0.70, 0.28];          // the full colour (orange)

const VERT = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec3 uPlane; uniform float uTime, uR; uniform vec2 uRes; uniform vec3 uInk;
out vec4 o;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
// fbm with a fractional number of octaves: the last one fades in, so detail appears gradually. Higher octaves drift faster.
float fbm(vec2 p, float oct, float t, float seed) {
  float v = 0.0, amp = 0.5, f = 1.0, tot = 0.0;
  for (int k = 0; k < 7; k++) {
    float w = clamp(oct - float(k), 0.0, 1.0);
    if (w <= 0.0) break;
    float a = 1.7 * float(k) + seed;
    vec2 drift = vec2(cos(a), sin(a * 1.3)) * t * (0.045 + 0.06 * float(k));
    v += amp * w * vnoise(p * f + drift + seed * 7.3 + float(k) * 11.7);
    tot += amp * w; amp *= 0.5; f *= 2.07;
  }
  return v / max(tot, 1e-4);
}
void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uR;               // the disk, y up
  float r = length(p);
  if (r > 1.0) { o = vec4(0.0); return; }
  float t = clamp(uPlane.x + uPlane.y * p.x + uPlane.z * p.y, 0.0, 1.0);
  float oct = 0.3 + t * 6.4;                                   // up to 6.7 octaves
  vec2 q = p * 1.7 + vec2(3.1, 1.7);
  float tt = uTime;
  vec2 warp = vec2(fbm(q * 1.2 + 5.0, min(oct, 3.5), tt * 0.8, 1.0), fbm(q * 1.2 + 11.0, min(oct, 3.5), tt * 0.8, 2.0)) - 0.5;
  float v = fbm(q + warp * (t * t * 2.2), oct, tt, 0.0);
  float bands = 3.0 + t * 17.0;                                // more contour lines where it is complex
  float b = v * bands - tt * (0.05 + 0.25 * t);                // the lines slowly flow across the field
  float d = abs(fract(b + 0.5) - 0.5);
  float aa = max(fwidth(b), 1e-3);
  float wd = mix(0.17, 0.06, t);                               // thinner lines where it is complex
  float line = 1.0 - smoothstep(wd - aa, wd + aa, d);
  line = mix(line, 2.0 * wd, smoothstep(0.25, 0.7, aa));      // finer than a pixel: the mean, so it does not shimmer
  float I = (0.06 + 0.94 * t) * (line * 0.95 + 0.10 * t);
  I *= 1.0 - smoothstep(1.0 - 2.0 / uR, 1.0, r);
  o = vec4(uInk * I, I);                                       // premultiplied
}`;

// A painter for a disk of radius R px at the centre (HALF, HALF) of a canvas of PX px, or null when WebGL2 is not there.
export function createPaint(PX, HALF, R) {
  const canvas = document.createElement('canvas');
  canvas.width = PX; canvas.height = PX;
  const gl = canvas.getContext('webgl2', {premultipliedAlpha: true, alpha: true, preserveDrawingBuffer: true});
  if (!gl) return null;
  const shader = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  let prog;
  try {
    prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (e) { console.error('paint shader', e); return null; }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u = (n) => gl.getUniformLocation(prog, n);
  gl.viewport(0, 0, PX, PX);
  gl.uniform1f(u('uR'), R); gl.uniform2f(u('uRes'), PX, PX); gl.uniform3f(u('uInk'), INK[0], INK[1], INK[2]);
  return {
    // draws the picture for the plane at time `time` (s) onto the 2-D context g, over the disk
    draw(g, plane, time) {
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform3f(u('uPlane'), plane[0], plane[1], plane[2]); gl.uniform1f(u('uTime'), time);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      g.drawImage(canvas, 0, 0);
    },
  };
}
