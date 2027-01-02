// The 3D view for Bulkhead, drawn on the graphics card (WebGL 2).
// It only draws. Everything it shows comes from the game state, the light map and the
// pictures that the Blood code builds: where the walls and doors are, where you and the
// creatures stand, and how much light reaches each corner of the deck.
'use strict';

const BH_VIEW = (() => {
  const HEAD = 40, MAXW = 32, GRID = 1024, MONW = 12, VW = 33, TEX = 128, WALLS = 6, SPRITES = 15;
  const VFOV = 0.50; // half the view's height, as a tangent

  const WORLD_VS = `#version 300 es
  in vec3 aPos; in vec3 aUv; in vec3 aLight; in vec2 aKind;
  uniform mat4 uVP;
  out vec3 vPos; out vec3 vUv; out vec3 vLight; out vec2 vKind;
  void main() { vPos = aPos; vUv = aUv; vLight = aLight; vKind = aKind; gl_Position = uVP * vec4(aPos, 1.0); }`;

  // aKind.x: 0 wall, 1 floor, 2 ceiling, 3 lift pad, 4 pod pad. aKind.y: how squarely the face is lit.
  const WORLD_FS = `#version 300 es
  precision highp float; precision highp sampler2DArray;
  in vec3 vPos; in vec3 vUv; in vec3 vLight; in vec2 vKind;
  uniform sampler2DArray uTex; uniform sampler2DArray uMask;
  uniform vec3 uEye; uniform vec2 uRes; uniform float uBurst; uniform float uPulse;
  out vec4 o;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float groove(float x, float at, float w) { return clamp(1.0 - abs(x - at) / w, 0.0, 1.0); }
  void main() {
    vec4 t = texture(uTex, vUv);
    float glow = texture(uMask, vUv).r;
    vec3 c = t.rgb * t.rgb;
    float d = length(vPos - uEye);
    // Fine grain and scratches, so a surface stays crisp when you stand right against it.
    float near = clamp(1.6 - d * 0.55, 0.0, 1.0);
    vec2 q = vUv.xy * vec2(96.0, 96.0);
    float grain = noise(q) * 0.6 + noise(q * 3.1) * 0.4;
    float scratch = noise(vec2(vUv.x * 14.0 + vUv.y * 3.0, vUv.y * 260.0));
    c *= 1.0 + near * ((grain - 0.5) * 0.42 + (scratch - 0.5) * 0.22);
    vec2 sc = gl_FragCoord.xy / uRes * 2.0 - 1.0; sc.y *= uRes.y / uRes.x;
    float cone = max(0.12, 1.0 - 0.75 * dot(sc, sc));
    float lamp = (1.5 / (1.0 + 0.30 * d * d) + uBurst / (1.0 + 0.2 * d * d)) * cone;
    float fog = exp(-0.09 * d);
    vec3 amb = vec3(0.035, 0.035, 0.0455);
    vec3 warm = vec3(1.0, 0.95, 0.86);
    vec3 col;
    if (vKind.x < 0.5) {
      float e = 0.62 + 0.38 * sin(clamp(vUv.y, 0.0, 1.0) * 3.14159);
      col = c * ((vLight + amb) * vKind.y + lamp * vKind.y * warm) * e;
    } else {
      float graze = min(1.0, 0.75 / d + 0.2);
      float k = vKind.x > 1.5 && vKind.x < 2.5 ? 0.8 : 1.0;
      col = c * (vLight + amb + lamp * graze * k * warm);
      if (vKind.x > 2.5) {
        vec2 u = fract(vUv.xy) - 0.5;
        float rr = length(u);
        float ring = (groove(rr, 0.36, 0.05) + 0.25 * groove(rr, 0.0, 0.30)) * uPulse * 1.6;
        col += ring * (vKind.x < 3.5 ? vec3(0.2, 1.0, 0.45) : vec3(0.25, 0.8, 1.0));
      }
    }
    col = mix(col, c * 3.0, step(0.5, glow)) * fog;
    o = vec4(sqrt(1.0 - exp(-1.9 * col)), 1.0);
  }`;

  const SPR_VS = `#version 300 es
  in vec2 aCorner;
  uniform mat4 uVP; uniform vec3 uBase; uniform vec3 uRight; uniform vec4 uAnim; uniform float uLayer;
  out vec3 vUv; out vec3 vPos;
  void main() {
    // uAnim: sideways lean, squash, hop, size.
    float y = aCorner.y * uAnim.w * (1.0 + uAnim.y);
    float x = (aCorner.x * (1.0 - uAnim.y * 0.6) + uAnim.x * aCorner.y) * uAnim.w;
    vPos = uBase + uRight * x + vec3(0.0, y + uAnim.z, 0.0);
    vUv = vec3(aCorner.x + 0.5, 1.0 - aCorner.y, uLayer);
    gl_Position = uVP * vec4(vPos, 1.0);
  }`;

  const SPR_FS = `#version 300 es
  precision highp float; precision highp sampler2DArray;
  in vec3 vUv; in vec3 vPos;
  uniform sampler2DArray uTex; uniform sampler2DArray uMask;
  uniform vec3 uEye; uniform vec3 uLight; uniform float uBurst; uniform float uWhite;
  out vec4 o;
  void main() {
    vec4 t = texture(uTex, vUv);
    float a = smoothstep(0.35, 0.65, t.a);
    if (a < 0.01) discard;
    vec2 m = texture(uMask, vUv).rg / max(t.a, 0.001);
    vec3 raw = t.rgb / max(t.a, 0.001);
    vec3 c = raw * raw;
    float d = length(vPos - uEye);
    float fog = exp(-0.09 * d);
    float lamp = 1.5 / (1.0 + 0.30 * d * d) + uBurst / (1.0 + 0.2 * d * d);
    vec3 lit = (c * (uLight + lamp * vec3(1.0, 0.95, 0.86)) + uWhite) * fog;
    vec3 col = mix(lit, c * 2.6 * fog, step(0.5, m.r));
    float add = step(0.5, m.g);
    col = mix(col, c * fog, add);
    o = vec4(sqrt(1.0 - exp(-1.9 * col)) * a, a * (1.0 - add));
  }`;

  const GUN_VS = `#version 300 es
  in vec3 aPos; in vec3 aNormal; in vec4 aColor;
  uniform mat4 uProj; uniform mat4 uModel;
  out vec3 vN; out vec4 vColor; out vec3 vP;
  void main() {
    vec4 p = uModel * vec4(aPos, 1.0);
    vP = p.xyz; vN = mat3(uModel) * aNormal; vColor = aColor;
    gl_Position = uProj * p;
  }`;

  // aColor.a: 0 painted metal, 1 a glowing part, 2 a charge cell (lit while there is energy for it).
  const GUN_FS = `#version 300 es
  precision highp float;
  in vec3 vN; in vec4 vColor; in vec3 vP;
  uniform vec3 uRoom; uniform float uBurst; uniform float uCharge; uniform float uPulse;
  out vec4 o;
  void main() {
    vec3 n = normalize(vN);
    vec3 v = normalize(-vP);
    vec3 key = normalize(vec3(-0.45, 0.8, 0.4));
    float diff = max(dot(n, key), 0.0);
    float spec = pow(max(dot(n, normalize(key + v)), 0.0), 28.0);
    float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    vec3 room = uRoom;
    vec3 base = vColor.rgb;
    vec3 col = base * (room * (0.55 + 0.9 * diff)) + room * (spec * 0.9 + rim * 0.10);
    // The muzzle lights the front of the gun for a moment.
    col += base * vec3(1.0, 0.7, 0.35) * uBurst * 2.2 * clamp(-vP.z * 2.0 - 0.5, 0.0, 1.0);
    if (vColor.a > 1.5) {
      float lit = step(vColor.a - 2.0, uCharge - 0.001);
      col = mix(base * 0.04, base * (1.1 + 0.3 * uPulse), lit);
    } else if (vColor.a > 0.5) {
      col = base * (1.0 + 0.25 * uPulse + uBurst * 2.0);
    }
    o = vec4(sqrt(1.0 - exp(-1.9 * col)), 1.0);
  }`;

  const MON_VS = `#version 300 es
  in vec3 aPos; in vec3 aNormal; in vec4 aColor;
  uniform mat4 uVP; uniform mat4 uModel;
  out vec3 vN; out vec4 vColor; out vec3 vP;
  void main() {
    vec4 p = uModel * vec4(aPos, 1.0);
    vP = p.xyz; vN = mat3(uModel) * aNormal; vColor = aColor;
    gl_Position = uVP * p;
  }`;

  const MON_FS = `#version 300 es
  precision highp float;
  in vec3 vN; in vec4 vColor; in vec3 vP;
  uniform vec3 uEye; uniform vec3 uLight; uniform float uBurst; uniform float uWhite; uniform float uPulse; uniform float uDead;
  out vec4 o;
  void main() {
    vec3 n = normalize(vN);
    vec3 toEye = uEye - vP;
    float d = length(toEye);
    vec3 v = toEye / d;
    float facing = max(dot(n, v), 0.0);
    float lamp = (1.5 / (1.0 + 0.30 * d * d) + uBurst / (1.0 + 0.2 * d * d)) * (0.25 + 0.75 * facing);
    float sky = 0.65 + 0.35 * n.y;
    float spec = pow(facing, 24.0) * 0.25;
    vec3 base = vColor.rgb;
    // A little grain, and shade gathering near the floor, so the blocks do not look flat.
    vec3 g = floor(vP * 90.0);
    float grain = fract(sin(dot(g, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    base *= 0.5 * (0.86 + 0.28 * grain) * (0.70 + 0.30 * smoothstep(0.0, 0.25, vP.y));
    vec3 col = base * (uLight * sky + lamp * 0.62 * vec3(1.0, 0.95, 0.86)) + spec * (uLight + lamp) * 0.25 + uWhite;
    col *= 1.0 - 0.45 * uDead;
    if (vColor.a > 0.5) col = mix(vColor.rgb * (1.5 + 0.5 * uPulse), vColor.rgb * 0.02, uDead);
    col *= exp(-0.09 * d);
    o = vec4(sqrt(1.0 - exp(-1.9 * col)), 1.0);
  }`;

  const FLASH_FS = `#version 300 es
  precision highp float;
  in vec3 vN; in vec4 vColor; in vec3 vP;
  uniform float uSeed;
  out vec4 o;
  void main() {
    vec2 p = vColor.xy * 2.0 - 1.0;
    float r = length(p), ang = atan(p.y, p.x);
    float star = 0.55 + 0.45 * cos(ang * 5.0 + uSeed * 6.0);
    float k = clamp(1.0 - r / (0.35 + 0.65 * star), 0.0, 1.0);
    vec3 c = mix(vec3(1.0, 0.45, 0.1), vec3(1.0, 0.97, 0.85), k) * k * k * 2.2;
    o = vec4(c, 0.0);
  }`;

  function program(gl, vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  }

  // 4x4 matrices, column-major.
  const mul = (a, b) => {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
    return o;
  };
  const persp = (tanHalf, aspect, near, far) => new Float32Array([
    1 / (tanHalf * aspect), 0, 0, 0, 0, 1 / tanHalf, 0, 0,
    0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
  const scale = k => new Float32Array([k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1]);
  const translate = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
  const rotX = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };
  const rotY = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); };
  const rotZ = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); };
  const apply = (m, x, y, z, w) => [
    m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];

  // The sidearm, built from blocks. x is right, y up, z back toward you; the muzzle points at -z.
  const boxer = v => (cx, cy, cz, sx, sy, sz, col, kind = 0, m = null) => {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const faces = [
      [[1, 0, 0], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], [hx, -hy, hz]],
      [[-1, 0, 0], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz], [-hx, -hy, -hz]],
      [[0, 1, 0], [-hx, hy, -hz], [-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz]],
      [[0, -1, 0], [-hx, -hy, hz], [-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz]],
      [[0, 0, 1], [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]],
      [[0, 0, -1], [hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]],
    ];
    for (const [n, a, b, c, d] of faces) {
      const nn = m ? apply(m, n[0], n[1], n[2], 0) : n;
      for (const q of [a, b, c, a, c, d]) {
        const p = m ? apply(m, q[0], q[1], q[2], 1) : q;
        v.push(p[0] + cx, p[1] + cy, p[2] + cz, nn[0], nn[1], nn[2], col[0], col[1], col[2], kind);
      }
    }
  };

  // The creatures, built from blocks in parts that move. Each faces +z, stands on y = 0,
  // and is measured in deck squares (a wall is 1 high). A part turns about its pivot.
  function creatureModels() {
    const v = [], kinds = {};
    const box = boxer(v);
    let cur;
    const begin = k => { cur = kinds[k] = []; };
    const part = (key, pivot, fn) => { const start = v.length / 10; fn(); cur.push({ key, pivot, start, count: v.length / 10 - start }); };
    const steel = [0.11, 0.125, 0.15], dark = [0.03, 0.034, 0.042], black = [0.008, 0.009, 0.012];
    const red = [1.0, 0.12, 0.06], green = [0.15, 1.0, 0.35], blue = [0.15, 0.55, 1.0], amber = [1.0, 0.45, 0.05];
    const yellow = [0.42, 0.30, 0.03], white = [0.50, 0.52, 0.54];
    const tripod = (top, reach, thick) => {
      const drop = top, len = Math.hypot(reach, drop), tilt = Math.atan2(reach, drop);
      for (let i = 0; i < 3; i++) {
        const a = i * 2.094 + 0.5, ry = rotY(a), c = apply(ry, 0.05 + reach / 2, top / 2, 0, 1);
        part('tri' + i, apply(ry, 0.05, top, 0, 1), () => {
          box(c[0], c[1], c[2], thick, len, thick, steel, 0, mul(ry, rotZ(tilt)));
          const f = apply(ry, 0.05 + reach, 0.012, 0, 1);
          box(f[0], f[1], f[2], thick * 2.4, 0.024, thick * 2.4, dark);
        });
      }
    };

    // 1 scrap drone: a hovering shell with one red eye.
    begin(1);
    part('body', [0, 0.5, 0], () => {
      box(0, 0.50, 0, 0.34, 0.15, 0.34, steel); box(0, 0.585, 0, 0.24, 0.05, 0.24, steel); box(0, 0.415, 0, 0.24, 0.05, 0.24, dark);
      box(0, 0.50, 0.172, 0.13, 0.13, 0.03, black); box(0, 0.50, 0.19, 0.075, 0.075, 0.012, red, 1);
      box(0, 0.355, 0, 0.14, 0.07, 0.11, yellow);
      for (const sx of [-1, 1]) { box(sx * 0.24, 0.575, 0, 0.20, 0.022, 0.035, dark); box(sx * 0.34, 0.585, 0, 0.035, 0.03, 0.035, black); box(sx * 0.10, 0.285, 0, 0.02, 0.13, 0.02, dark, 0, rotZ(sx * 0.3)); }
    });
    for (const sx of [-1, 1]) part('rotor', [sx * 0.34, 0.605, 0], () => { box(sx * 0.34, 0.605, 0, 0.30, 0.008, 0.035, white); box(sx * 0.34, 0.605, 0, 0.035, 0.008, 0.30, white); });

    // 2 rad roach: low, glossy, with glowing spots.
    begin(2);
    const shell = [0.06, 0.045, 0.02];
    part('body', [0, 0.08, 0], () => {
      box(0, 0.095, -0.09, 0.21, 0.09, 0.22, shell); box(0, 0.10, 0.09, 0.17, 0.08, 0.16, shell); box(0, 0.085, 0.20, 0.11, 0.06, 0.08, dark);
      for (const [x, z] of [[-0.05, -0.13], [0.05, -0.05], [-0.04, 0.07], [0.045, 0.12]]) box(x, 0.143, z, 0.035, 0.008, 0.035, green, 1);
      for (const sx of [-1, 1]) { box(sx * 0.03, 0.085, 0.245, 0.02, 0.02, 0.012, green, 1); box(sx * 0.05, 0.13, 0.29, 0.008, 0.008, 0.12, black, 0, rotX(-0.5)); }
    });
    for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) part('leg' + (i * 2 + (sx > 0 ? 1 : 0)), [sx * 0.09, 0.07, -0.12 + i * 0.13], () => {
      box(sx * 0.17, 0.05, -0.12 + i * 0.13, 0.16, 0.016, 0.022, black, 0, rotZ(-sx * 0.45));
    });

    // 3 sentry turret: a gun on a tripod.
    begin(3);
    tripod(0.32, 0.24, 0.028);
    part('base', [0, 0.3, 0], () => { box(0, 0.33, 0, 0.09, 0.08, 0.09, dark); });
    part('head', [0, 0.42, 0], () => {
      box(0, 0.44, -0.02, 0.19, 0.13, 0.26, dark); box(0, 0.44, 0.22, 0.05, 0.05, 0.26, steel); box(0, 0.44, 0.34, 0.07, 0.07, 0.03, black);
      box(0.105, 0.42, -0.04, 0.03, 0.10, 0.14, yellow); box(-0.06, 0.515, 0.08, 0.035, 0.03, 0.012, red, 1); box(0, 0.515, -0.06, 0.10, 0.02, 0.10, steel);
    });

    // 4 cargo loader: a walking forklift.
    begin(4);
    for (const sx of [-1, 1]) part(sx < 0 ? 'legL' : 'legR', [sx * 0.17, 0.42, 0], () => {
      box(sx * 0.17, 0.22, 0, 0.12, 0.40, 0.16, dark); box(sx * 0.17, 0.035, 0.04, 0.17, 0.07, 0.28, steel);
    });
    part('body', [0, 0.42, 0], () => {
      box(0, 0.60, 0, 0.52, 0.34, 0.38, yellow); box(0, 0.44, 0, 0.54, 0.045, 0.40, black);
      box(0, 0.65, 0.192, 0.30, 0.14, 0.012, blue, 1); box(0, 0.80, -0.05, 0.07, 0.06, 0.07, amber, 1);
      box(0, 0.60, -0.21, 0.36, 0.24, 0.06, dark);
      for (let i = 0; i < 3; i++) box(-0.18 + i * 0.18, 0.50, 0.193, 0.08, 0.03, 0.01, black);
    });
    for (const sx of [-1, 1]) part(sx < 0 ? 'armL' : 'armR', [sx * 0.31, 0.6, 0.05], () => {
      box(sx * 0.31, 0.58, 0.20, 0.075, 0.075, 0.36, steel); box(sx * 0.31, 0.45, 0.39, 0.05, 0.30, 0.045, dark); box(sx * 0.31, 0.31, 0.50, 0.06, 0.03, 0.26, steel);
    });

    // 5 deck quokka: small and round.
    begin(5);
    const fur = [0.20, 0.12, 0.05], belly = [0.32, 0.24, 0.13];
    part('body', [0, 0.1, 0], () => {
      box(0, 0.135, -0.01, 0.17, 0.17, 0.23, fur); box(0, 0.11, 0.02, 0.13, 0.12, 0.21, belly);
      box(0, 0.08, -0.17, 0.045, 0.045, 0.14, fur, 0, rotX(0.4));
    });
    part('head', [0, 0.2, 0.1], () => {
      box(0, 0.235, 0.14, 0.13, 0.115, 0.12, fur); box(0, 0.215, 0.205, 0.07, 0.05, 0.03, belly); box(0, 0.228, 0.222, 0.025, 0.02, 0.01, black);
      for (const sx of [-1, 1]) { box(sx * 0.045, 0.305, 0.12, 0.035, 0.045, 0.02, fur); box(sx * 0.04, 0.255, 0.201, 0.018, 0.018, 0.006, black); }
    });
    for (const sx of [-1, 1]) part(sx < 0 ? 'legL' : 'legR', [sx * 0.065, 0.06, 0], () => { box(sx * 0.065, 0.03, 0.04, 0.05, 0.06, 0.12, fur); });

    // 6 hull walker: a tall three-legged machine that minds its own business.
    begin(6);
    tripod(0.76, 0.24, 0.03);
    part('body', [0, 0.8, 0], () => {
      box(0, 0.83, 0, 0.22, 0.14, 0.22, steel); box(0, 0.915, 0, 0.14, 0.03, 0.14, dark); box(0, 0.83, 0.115, 0.08, 0.055, 0.012, blue, 1);
      box(0, 0.745, 0, 0.12, 0.03, 0.12, dark); box(0.07, 0.95, -0.05, 0.008, 0.10, 0.008, black);
    });

    // 7 medic and 8 survivor.
    const person = (k, suit, trim, skin, mark, hat) => {
      begin(k);
      for (const sx of [-1, 1]) part(sx < 0 ? 'legL' : 'legR', [sx * 0.06, 0.35, 0], () => {
        box(sx * 0.06, 0.19, 0, 0.09, 0.32, 0.10, trim); box(sx * 0.06, 0.03, 0.02, 0.095, 0.06, 0.15, black);
      });
      part('body', [0, 0.35, 0], () => {
        box(0, 0.48, 0, 0.24, 0.27, 0.14, suit); box(0, 0.36, 0, 0.245, 0.035, 0.145, black);
        if (mark) { box(0, 0.51, 0.072, 0.09, 0.03, 0.006, mark, 1); box(0, 0.51, 0.072, 0.03, 0.09, 0.006, mark, 1); }
        else box(0.06, 0.54, 0.072, 0.06, 0.03, 0.006, trim);
        box(0, 0.50, -0.09, 0.16, 0.20, 0.05, trim);
      });
      for (const sx of [-1, 1]) part(sx < 0 ? 'armL' : 'armR', [sx * 0.155, 0.6, 0], () => {
        box(sx * 0.155, 0.47, 0, 0.07, 0.27, 0.08, suit); box(sx * 0.155, 0.32, 0, 0.06, 0.06, 0.07, skin);
      });
      part('head', [0, 0.62, 0], () => {
        box(0, 0.695, 0, 0.14, 0.15, 0.14, skin); box(0, 0.775, -0.01, 0.15, 0.04, 0.16, hat); box(0, 0.71, -0.065, 0.15, 0.12, 0.03, hat);
        if (mark) box(0, 0.705, 0.072, 0.12, 0.04, 0.008, blue, 1);
        else for (const sx of [-1, 1]) box(sx * 0.035, 0.705, 0.071, 0.02, 0.02, 0.006, black);
      });
    };
    person(7, white, [0.20, 0.22, 0.24], [0.30, 0.19, 0.12], green, white);
    person(8, [0.42, 0.16, 0.03], [0.10, 0.07, 0.04], [0.36, 0.22, 0.14], null, [0.04, 0.025, 0.015]);

    // Doors: a frame with a lamp over it (green opens, red is locked), and two panels that slide apart.
    // The way through runs along z; the panels slide along x.
    begin('door');
    part('frame', [0, 0, 0], () => {
      for (const sx of [-1, 1]) { box(sx * 0.44, 0.5, 0, 0.12, 1.0, 0.24, steel); box(sx * 0.385, 0.43, 0, 0.014, 0.86, 0.26, yellow); }
      box(0, 0.93, 0, 0.76, 0.14, 0.24, steel); box(0, 0.865, 0, 0.76, 0.014, 0.26, dark);
      box(0, 0.006, 0, 0.76, 0.012, 0.30, dark);
      for (const sz of [-1, 1]) box(0, 0.94, sz * 0.122, 0.36, 0.06, 0.006, black);
    });
    for (const [key, col] of [['lampG', green], ['lampR', red], ['lampB', [0.25, 0.4, 0.6]]]) part(key, [0, 0, 0], () => {
      for (const sz of [-1, 1]) box(0, 0.94, sz * 0.127, 0.30, 0.03, 0.006, col, 1);
    });
    for (const sx of [-1, 1]) part(sx < 0 ? 'panelL' : 'panelR', [0, 0, 0], () => {
      box(sx * 0.19, 0.43, 0, 0.38, 0.86, 0.07, dark);
      box(sx * 0.008, 0.43, 0, 0.016, 0.86, 0.085, steel);
      for (const sz of [-1, 1]) {
        box(sx * 0.20, 0.25, sz * 0.037, 0.36, 0.06, 0.006, yellow);
        box(sx * 0.20, 0.62, sz * 0.037, 0.20, 0.16, 0.006, black);
        box(sx * 0.20, 0.62, sz * 0.040, 0.16, 0.12, 0.004, [0.03, 0.07, 0.10]);
        for (let i = 0; i < 3; i++) box(sx * 0.20, 0.40 + i * 0.03, sz * 0.037, 0.24, 0.008, 0.006, steel);
      }
    });

    // Things to use. Each has an amber or green light while it still has something to give.
    const olive = [0.09, 0.10, 0.045], navy = [0.05, 0.075, 0.11];
    const crate = (k, open) => {
      begin(k);
      part('all', [0, 0, 0], () => {
        box(0, 0.19, 0, 0.52, 0.38, 0.52, olive);
        for (const sx of [-1, 1]) { box(sx * 0.20, 0.19, 0, 0.05, 0.39, 0.53, dark); box(0, 0.19, sx * 0.20, 0.53, 0.39, 0.05, dark); }
        if (open) { box(0, 0.385, 0, 0.44, 0.012, 0.44, black); box(0, 0.52, -0.27, 0.52, 0.30, 0.03, olive, 0, rotX(-0.25)); }
        else { box(0, 0.395, 0, 0.54, 0.03, 0.54, olive); box(0, 0.30, 0.262, 0.08, 0.05, 0.012, amber, 1); }
      });
    };
    crate('crate', false); crate('crateOpen', true);
    const locker = (k, open) => {
      begin(k);
      part('all', [0, 0, 0], () => {
        box(0, 0.43, -0.20, 0.50, 0.86, 0.30, navy); box(0, 0.875, -0.20, 0.52, 0.03, 0.32, dark);
        if (open) {
          box(0, 0.43, -0.052, 0.44, 0.78, 0.006, black);
          box(0.36, 0.43, 0.05, 0.03, 0.80, 0.24, navy, 0, rotY(0.5));
          for (let i = 0; i < 2; i++) box(0, 0.30 + i * 0.28, -0.08, 0.44, 0.012, 0.05, steel);
        } else {
          box(0, 0.43, -0.046, 0.46, 0.82, 0.012, steel);
          for (let i = 0; i < 4; i++) box(0, 0.70 + i * 0.022, -0.038, 0.26, 0.008, 0.006, black);
          box(0.17, 0.43, -0.036, 0.03, 0.09, 0.012, amber, 1);
        }
      });
    };
    locker('locker', false); locker('lockerOpen', true);
    const terminal = (k, live) => {
      begin(k);
      part('all', [0, 0, 0], () => {
        box(0, 0.24, -0.16, 0.30, 0.48, 0.24, dark); box(0, 0.50, -0.10, 0.50, 0.035, 0.30, steel);
        box(0, 0.70, -0.20, 0.50, 0.34, 0.05, dark, 0, rotX(-0.25));
        box(0, 0.70, -0.172, 0.44, 0.28, 0.008, live ? [0.1, 0.9, 0.4] : black, live ? 1 : 0, rotX(-0.25));
        for (let i = 0; i < 3; i++) box(-0.12 + i * 0.12, 0.522, -0.04, 0.09, 0.008, 0.10, black);
      });
    };
    terminal('terminal', true); terminal('dead', false);
    begin('med');
    part('all', [0, 0, 0], () => {
      box(0, 0.46, -0.24, 0.48, 0.74, 0.22, white); box(0, 0.06, -0.20, 0.52, 0.12, 0.30, steel);
      box(0, 0.58, -0.126, 0.16, 0.05, 0.008, green, 1); box(0, 0.58, -0.126, 0.05, 0.16, 0.008, green, 1);
      box(0, 0.30, -0.10, 0.36, 0.03, 0.14, steel); box(0.16, 0.36, -0.03, 0.03, 0.14, 0.03, dark); box(0, 0.845, -0.24, 0.50, 0.03, 0.24, dark);
    });

    // Furniture, one kind for each deck. No lights on these: they are only in the way.
    begin('scene0'); // an empty cryo pod
    part('all', [0, 0, 0], () => {
      box(0, 0.10, 0, 0.46, 0.20, 0.84, steel); box(0, 0.24, 0, 0.40, 0.10, 0.78, white);
      box(0, 0.34, 0.06, 0.34, 0.10, 0.58, [0.02, 0.05, 0.08]); box(0, 0.40, 0.06, 0.26, 0.03, 0.50, [0.04, 0.09, 0.13]);
      box(0, 0.30, -0.33, 0.40, 0.22, 0.12, dark); for (const sx of [-1, 1]) box(sx * 0.215, 0.26, 0, 0.02, 0.05, 0.70, dark);
    });
    begin('scene1'); // a grow bed
    part('all', [0, 0, 0], () => {
      box(0, 0.16, 0, 0.74, 0.32, 0.50, steel); box(0, 0.325, 0, 0.68, 0.02, 0.44, [0.03, 0.02, 0.012]);
      const leaf = [0.04, 0.22, 0.05], leaf2 = [0.08, 0.30, 0.06];
      for (let i = 0; i < 9; i++) {
        const x = -0.28 + (i % 5) * 0.14, z = (i % 2 ? 0.1 : -0.1) + ((i * 7) % 3 - 1) * 0.04, hgt = 0.10 + ((i * 13) % 5) * 0.045;
        box(x, 0.33 + hgt / 2, z, 0.035, hgt, 0.035, leaf); box(x, 0.33 + hgt, z, 0.11, 0.05, 0.11, i % 2 ? leaf : leaf2, 0, rotY(i));
      }
      for (const sx of [-1, 1]) box(sx * 0.33, 0.50, -0.22, 0.025, 0.68, 0.025, dark); box(0, 0.84, -0.22, 0.70, 0.03, 0.06, dark);
    });
    begin('scene2'); // a machine housing
    part('all', [0, 0, 0], () => {
      const copper = [0.30, 0.11, 0.03];
      box(0, 0.36, -0.04, 0.60, 0.72, 0.52, dark); box(0, 0.74, -0.04, 0.50, 0.05, 0.42, steel);
      box(0, 0.40, 0.225, 0.40, 0.34, 0.02, steel); for (let i = 0; i < 5; i++) box(0, 0.28 + i * 0.06, 0.238, 0.34, 0.016, 0.008, black);
      box(-0.33, 0.50, 0, 0.06, 0.06, 0.60, copper); box(0.33, 0.20, 0, 0.06, 0.06, 0.60, copper); box(0.33, 0.56, -0.20, 0.06, 0.70, 0.06, copper);
      box(0.18, 0.86, -0.10, 0.10, 0.20, 0.10, steel);
    });
    begin('scene3'); // stacked cargo
    part('all', [0, 0, 0], () => {
      const c1 = [0.05, 0.12, 0.22], c2 = [0.24, 0.06, 0.04];
      box(0, 0.22, 0, 0.78, 0.44, 0.56, c1); for (let i = 0; i < 6; i++) box(-0.325 + i * 0.13, 0.22, 0.283, 0.04, 0.38, 0.008, [0.035, 0.09, 0.17]);
      box(0.08, 0.60, -0.04, 0.50, 0.32, 0.44, c2, 0, rotY(0.25)); box(0, 0.445, 0, 0.80, 0.012, 0.58, dark);
    });
    begin('scene4'); // launch equipment
    part('all', [0, 0, 0], () => {
      box(0, 0.36, 0, 0.34, 0.72, 0.34, white); box(0, 0.36, 0, 0.42, 0.60, 0.24, white); box(0, 0.36, 0, 0.24, 0.60, 0.42, white);
      box(0, 0.75, 0, 0.20, 0.08, 0.20, steel); box(0, 0.82, 0, 0.08, 0.08, 0.08, dark);
      box(0, 0.50, 0, 0.44, 0.06, 0.44, [0.42, 0.30, 0.03]); box(0, 0.035, 0, 0.50, 0.07, 0.50, dark);
      box(0.24, 0.20, 0.20, 0.05, 0.40, 0.05, dark, 0, rotZ(0.3));
    });
    // How much floor each model covers, so furniture can be fitted to its square.
    const bounds = {};
    for (const name in kinds) {
      const bb = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
      for (const p of kinds[name]) for (let i = p.start; i < p.start + p.count; i++) {
        bb.x0 = Math.min(bb.x0, v[i * 10]); bb.x1 = Math.max(bb.x1, v[i * 10]); bb.z0 = Math.min(bb.z0, v[i * 10 + 2]); bb.z1 = Math.max(bb.z1, v[i * 10 + 2]);
      }
      bounds[name] = bb;
    }
    return { data: new Float32Array(v), kinds, bounds };
  }

  // How a part is held at this moment. t is seconds, w the stride, mv how hard it is moving (0 to 1).
  function pose(kind, key, t, w, mv, awake) {
    const sw = Math.sin(w) * mv;
    if (key === 'rotor') return rotY(t * 38);
    if (key === 'legL') return rotX(-sw * (kind === 5 ? 0.9 : 0.6));
    if (key === 'legR') return rotX(sw * (kind === 5 ? 0.9 : 0.6));
    if (key === 'armL') return kind === 4 ? rotX(-0.12 + 0.06 * Math.sin(t * 1.4)) : rotX(sw * 0.5);
    if (key === 'armR') return kind === 4 ? rotX(-0.12 + 0.06 * Math.sin(t * 1.4 + 1)) : rotX(-sw * 0.5);
    if (key.startsWith('leg')) { const i = Number(key.slice(3)); return rotY(Math.sin(w * 1.6 + i * 2.1) * 0.5 * mv); }
    if (key.startsWith('tri')) { const i = Number(key.slice(3)); return kind === 6 ? rotX(Math.sin(w + i * 2.094) * 0.16 * mv) : null; }
    if (key === 'head') {
      if (kind === 3) return awake ? rotX(-0.06) : rotY(Math.sin(t * 0.7) * 0.9);
      return mul(rotY(Math.sin(t * 0.45) * (awake ? 0.1 : 0.45)), rotX(Math.sin(t * 0.8) * 0.05));
    }
    if (key === 'body') {
      if (kind === 2) return rotZ(Math.sin(w * 1.6) * 0.05 * mv);
      if (kind === 4) return rotZ(Math.sin(w) * 0.05 * mv);
      if (kind === 6) return rotZ(Math.sin(w) * 0.04 * mv);
    }
    return null;
  }

  // How a part hangs once the creature is down.
  function limp(kind, key, down, i) {
    if (key === 'rotor') return rotY(i);
    if (key === 'armL') return mul(rotZ(-0.9 * down), rotX(-0.5 * down));
    if (key === 'armR') return mul(rotZ(0.9 * down), rotX(0.3 * down));
    if (key === 'legL') return rotX(0.35 * down);
    if (key === 'legR') return rotX(-0.2 * down);
    if (key === 'head') return kind === 3 ? rotX(0.7 * down) : mul(rotY(0.6 * down), rotX(-0.3 * down));
    if (key.startsWith('leg')) return rotZ((Number(key.slice(3)) % 2 ? 1 : -1) * 0.7 * down);
    if (key.startsWith('tri')) return rotX(0.25 * down * (Number(key.slice(3)) - 1));
    return null;
  }

  function gunMesh() {
    const v = [];
    const box = boxer(v);
    const steel = [0.105, 0.12, 0.145], dark = [0.030, 0.034, 0.042], black = [0.010, 0.011, 0.014];
    const cyan = [0.04, 0.55, 0.85], amber = [0.9, 0.30, 0.03], suit = [0.20, 0.10, 0.025], glove = [0.016, 0.018, 0.024];
    // Upper body, with a stepped nose.
    box(0, 0.030, -0.030, 0.046, 0.050, 0.250, dark);
    box(0, 0.030, -0.170, 0.038, 0.040, 0.040, steel);
    box(0, 0.030, -0.196, 0.050, 0.052, 0.014, dark);
    box(0, 0.030, -0.2035, 0.028, 0.028, 0.004, cyan, 1);
    // Top rail with ribs and sights.
    box(0, 0.059, -0.030, 0.022, 0.010, 0.230, black);
    for (let i = 0; i < 6; i++) box(0, 0.066, -0.115 + i * 0.030, 0.026, 0.005, 0.012, steel);
    box(-0.012, 0.074, 0.085, 0.006, 0.014, 0.010, black);
    box(0.012, 0.074, 0.085, 0.006, 0.014, 0.010, black);
    box(0, 0.073, -0.140, 0.005, 0.012, 0.008, black);
    box(0, 0.080, -0.140, 0.005, 0.003, 0.008, amber, 1);
    // Lower frame and the slanted brace under the barrel.
    box(0, -0.004, -0.060, 0.040, 0.022, 0.170, steel);
    box(0, -0.022, -0.105, 0.030, 0.018, 0.070, dark, 0, rotX(0.25));
    box(0, -0.008, -0.150, 0.014, 0.010, 0.050, amber, 1);
    // Charge cells along both sides: five, lit while there is energy.
    for (let i = 0; i < 5; i++) {
      for (const sx of [-1, 1]) {
        box(sx * 0.0238, 0.034, 0.055 - i * 0.034, 0.003, 0.014, 0.026, cyan, 2 + i / 5);
        box(sx * 0.0236, 0.034, 0.055 - i * 0.034, 0.002, 0.022, 0.030, black);
      }
    }
    // Vents near the back.
    for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) box(sx * 0.0236, 0.012, 0.070 - i * 0.012, 0.002, 0.012, 0.005, black);
    // Back cap, hammer block.
    box(0, 0.032, 0.099, 0.040, 0.042, 0.010, steel);
    box(0, 0.040, 0.106, 0.016, 0.016, 0.006, amber, 1);
    // Trigger guard and trigger.
    box(0, -0.038, 0.012, 0.010, 0.006, 0.070, dark);
    box(0, -0.026, -0.022, 0.010, 0.028, 0.006, dark);
    box(0, -0.024, 0.020, 0.006, 0.020, 0.006, steel, 0, rotX(-0.3));
    // Grip, leaning back.
    const lean = rotX(-0.30);
    box(0, -0.070, 0.072, 0.040, 0.120, 0.052, black, 0, lean);
    for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) box(sx * 0.0205, -0.045 - i * 0.020, 0.064 + i * 0.006, 0.003, 0.008, 0.040, dark, 0, lean);
    // Gloved hand around the grip, and the suit sleeve running off the screen.
    box(0.004, -0.078, 0.078, 0.062, 0.070, 0.070, glove, 0, lean);
    for (let i = 0; i < 4; i++) box(-0.030, -0.050 - i * 0.017, 0.062 + i * 0.005, 0.012, 0.014, 0.050, glove, 0, lean);
    box(0.030, -0.040, 0.050, 0.014, 0.020, 0.060, glove, 0, lean);
    box(0.034, -0.078, 0.082, 0.004, 0.030, 0.034, amber, 0, lean);
    const arm = mul(rotY(-0.32), rotX(-0.95));
    box(0.040, -0.190, 0.200, 0.085, 0.085, 0.300, suit, 0, arm);
    box(0.016, -0.118, 0.118, 0.094, 0.094, 0.030, glove, 0, arm);
    box(0.050, -0.215, 0.230, 0.090, 0.020, 0.060, steel, 0, arm);
    return new Float32Array(v);
  }

  function make(canvas, mem, texPtr) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) return null;
    const world = program(gl, WORLD_VS, WORLD_FS);
    const spr = program(gl, SPR_VS, SPR_FS);
    const gun = program(gl, GUN_VS, GUN_FS);
    const flash = program(gl, GUN_VS, FLASH_FS);
    const mon = program(gl, MON_VS, MON_FS);

    // The pictures Blood made. Its fourth number says how a dot is lit: 255 by the room,
    // 200 glowing by itself, 100 added on top as light, 0 not there.
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    function textures(first, count, wrap) {
      const src = new Uint8Array(mem().buffer, texPtr + first * TEX * TEX * 4, count * TEX * TEX * 4);
      const col = new Uint8Array(src.length), mask = new Uint8Array(src.length);
      for (let i = 0; i < src.length; i += 4) {
        const a = src[i + 3];
        if (a === 0) continue;
        col[i] = src[i]; col[i + 1] = src[i + 1]; col[i + 2] = src[i + 2]; col[i + 3] = 255;
        mask[i] = a === 200 ? 255 : 0; mask[i + 1] = a === 100 ? 255 : 0; mask[i + 3] = 255;
      }
      return [col, mask].map(data => {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
        gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, TEX, TEX, count, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
        gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
        gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, wrap);
        gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, wrap);
        if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
        return t;
      });
    }
    const wallTex = textures(0, WALLS, gl.REPEAT);
    const sprTex = textures(WALLS, SPRITES, gl.CLAMP_TO_EDGE);

    const buffer = (prog, layout, stride) => {
      const vao = gl.createVertexArray(), buf = gl.createBuffer();
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      let off = 0;
      for (const [name, size] of layout) {
        const loc = gl.getAttribLocation(prog.p, name);
        if (loc >= 0) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride * 4, off * 4); }
        off += size;
      }
      return { vao, buf, count: 0 };
    };
    const deck = buffer(world, [['aPos', 3], ['aUv', 3], ['aLight', 3], ['aKind', 2]], 11);
    const quad = buffer(spr, [['aCorner', 2]], 2);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, 0, 0.5, 0, 0.5, 1, -0.5, 0, 0.5, 1, -0.5, 1]), gl.STATIC_DRAW);
    const gunBuf = buffer(gun, [['aPos', 3], ['aNormal', 3], ['aColor', 4]], 10);
    const gunData = gunMesh();
    gl.bufferData(gl.ARRAY_BUFFER, gunData, gl.STATIC_DRAW); gunBuf.count = gunData.length / 10;
    const models = creatureModels();
    const monBuf = buffer(mon, [['aPos', 3], ['aNormal', 3], ['aColor', 4]], 10);
    gl.bufferData(gl.ARRAY_BUFFER, models.data, gl.STATIC_DRAW);
    const flashBuf = buffer(flash, [['aPos', 3], ['aNormal', 3], ['aColor', 4]], 10);
    const fq = [];
    for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) fq.push((x - 0.5) * 0.26, (y - 0.5) * 0.26 + 0.03, -0.215, 0, 0, 1, x, y, 0, 0);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(fq), gl.STATIC_DRAW); flashBuf.count = 6;

    let deckHash = null;
    const doors = [], props = [];
    const light = (lm, vx, vy) => {
      if (vx < 0 || vy < 0 || vx >= VW || vy >= VW) return [0, 0, 0];
      const o = 1 + (vy * VW + vx) * 3;
      return [lm[o] / 1024, lm[o + 1] / 1024, lm[o + 2] / 1024];
    };
    const lightAt = (lm, x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), tx = x - xi, ty = y - yi, out = [0, 0, 0];
      const a = light(lm, xi, yi), b = light(lm, xi + 1, yi), c = light(lm, xi, yi + 1), d = light(lm, xi + 1, yi + 1);
      for (let k = 0; k < 3; k++) out[k] = (a[k] * (1 - tx) + b[k] * tx) * (1 - ty) + (c[k] * (1 - tx) + d[k] * tx) * ty;
      return out;
    };

    // Turns the deck's squares into floor, ceiling, wall and door surfaces.
    function buildDeck(s, lm) {
      const v = [], w = s[19], h = s[20];
      const tile = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 1 : s[HEAD + y * MAXW + x] % 16;
      const open = t => t === 0 || t === 5 || t === 6 || t === 7 || t >= 9;
      const door = t => t === 2 || t === 3 || t === 4;
      doors.length = 0; props.length = 0;
      // World x and y lie on the floor; GL's y is up.
      const put = (x, y, z, u, vv, layer, l, kind, face) => v.push(x, z, y, u, vv, layer, l[0], l[1], l[2], kind, face);
      const quad4 = (p, layer, kind, face) => { for (const i of [0, 1, 2, 0, 2, 3]) put(p[i][0], p[i][1], p[i][2], p[i][3], p[i][4], layer, p[i][5], kind, face); };
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const t = tile(x, y);
        if (!open(t) && !door(t)) continue;
        const l00 = light(lm, x, y), l10 = light(lm, x + 1, y), l01 = light(lm, x, y + 1), l11 = light(lm, x + 1, y + 1);
        const pad = t === 5 ? 3 : t === 6 ? 4 : 1;
        quad4([[x, y, 0, x, y, l00], [x + 1, y, 0, x + 1, y, l10], [x + 1, y + 1, 0, x + 1, y + 1, l11], [x, y + 1, 0, x, y + 1, l01]], 4, pad, 1);
        quad4([[x, y, 1, x, y, l00], [x + 1, y, 1, x + 1, y, l10], [x + 1, y + 1, 1, x + 1, y + 1, l11], [x, y + 1, 1, x, y + 1, l01]], 5, 2, 1);
        // Walls around this square. Inside a door frame the side walls are in shadow.
        const jamb = door(t);
        const sides = [[x, y, x + 1, y, 0, -1, l00, l10, 0.86], [x, y + 1, x + 1, y + 1, 0, 1, l01, l11, 0.86], [x, y, x, y + 1, -1, 0, l00, l01, 1], [x + 1, y, x + 1, y + 1, 1, 0, l10, l11, 1]];
        for (const [ax, ay, bx, by, dx, dy, la, lb, f] of sides) {
          const n = tile(x + dx, y + dy);
          if (open(n) || door(n)) continue;
          const face = jamb ? 0.6 : f, layer = n === 8 ? 1 : 0;
          const ua = dx === 0 ? ax : ay, ub = dx === 0 ? bx : by;
          quad4([[ax, ay, 1, ua, 0, la], [bx, by, 1, ub, 0, lb], [bx, by, 0, ub, 1, lb], [ax, ay, 0, ua, 1, la]], layer, 0, face);
        }
        if (door(t)) {
          // The way through runs east-west when the squares to either side of it are open.
          const across = open(tile(x - 1, y)) || open(tile(x + 1, y)) || door(tile(x - 1, y)) || door(tile(x + 1, y));
          doors.push({ x, y, i: y * MAXW + x, m: mul(translate(x + 0.5, 0, y + 0.5), rotY(across ? Math.PI / 2 : 0)), l: lightAt(lm, x + 0.5, y + 0.5) });
        }
        if (t === 7 || t >= 9) {
          // Furniture stands with its back to a wall.
          // The rules push it back against the first wall found north, east, south, west; so do we.
          let dir = [0, 1], backed = false;
          for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { const n = tile(x + dx, y + dy); if (n === 1 || n === 8) { dir = [-dx, -dy]; backed = true; break; } }
          const name = t === 7 ? 'med' : t === 9 ? 'scene' + Math.min(4, s[0]) : ['crate', 'crateOpen', 'locker', 'lockerOpen', 'terminal', 'dead'][t - 10];
          // Sized to the part of the square it really blocks (0.625 of it), with its back on the wall.
          const bb = models.bounds[name], k = Math.min(0.88, 0.6 / (bb.x1 - bb.x0), 0.6 / (bb.z1 - bb.z0));
          const fit = mul(translate(-(bb.x0 + bb.x1) / 2 * k, 0, backed ? -0.495 - bb.z0 * k : -(bb.z0 + bb.z1) / 2 * k), scale(k));
          props.push({ name, m: mul(mul(translate(x + 0.5, 0, y + 0.5), rotY(Math.atan2(dir[0], dir[1]))), fit), l: lightAt(lm, x + 0.5, y + 0.5) });
        }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, deck.buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW);
      deck.count = v.length / 11;
    }

    const bindTex = (prog, pair) => {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, pair[0]); gl.uniform1i(prog.u.uTex, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, pair[1]); gl.uniform1i(prog.u.uMask, 1);
    };

    // Things that happen on a game tick are timed by the clock here, so a muzzle flash
    // or a hit still fades while the world waits for your next move.
    const seen = { shot: null, shotAt: -1e9, swing: null, swingAt: -1e9, hits: new Map(), deck: -1, mons: new Map(), doors: new Map(), last: 0 };

    function draw(s, lm, frac, now) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(2, Math.round(canvas.clientWidth * dpr)), ch = Math.max(2, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      gl.viewport(0, 0, cw, ch);
      if (deckHash !== lm[0]) { deckHash = lm[0]; buildDeck(s, lm); }
      if (seen.deck !== s[0] || s[13] === 0) { seen.deck = s[0]; seen.hits.clear(); seen.mons.clear(); seen.doors.clear(); }
      const dt = Math.min(0.1, Math.max(0, (now - seen.last) / 1000)); seen.last = now;
      if (seen.shot !== s[25]) { if (seen.shot !== null && s[25] > 0) seen.shotAt = now; seen.shot = s[25]; }
      if (seen.swing !== s[32]) { if (seen.swing !== null && s[32] > 0) seen.swingAt = now; seen.swing = s[32]; }
      const shotAge = (now - seen.shotAt) / 33.3, swingAge = (now - seen.swingAt) / 33.3;
      const burst = shotAge < 3 ? 1.6 * (1 - shotAge / 3) + 0.3 : 0;
      const pulse = 0.75 + 0.25 * Math.sin(now / 300);

      const ex = (s[4] + (s[1] - s[4]) * frac) / 256, ey = (s[5] + (s[2] - s[5]) * frac) / 256;
      const walked = s[33] / 256;
      const speed = Math.min(1, Math.hypot(s[36], s[37]) / 320);
      const ez = 0.5 + Math.sin(walked * 5.2) * 0.014;
      const a = s[3] / 4096 * Math.PI * 2, p = s[35] / 4096 * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a), cp = Math.cos(p), sp = Math.sin(p);
      // Camera axes in GL space (x, up, y).
      const f = [ca * cp, sp, sa * cp], r = [-sa, 0, ca], u = [-ca * sp, cp, -sa * sp];
      const eye = [ex, ez, ey];
      const dot3 = (m, n) => m[0] * n[0] + m[1] * n[1] + m[2] * n[2];
      const viewM = new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot3(r, eye), -dot3(u, eye), dot3(f, eye), 1]);
      const aspect = cw / ch;
      const vp = mul(persp(VFOV, aspect, 0.04, 60), viewM);

      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);

      gl.useProgram(world.p);
      gl.uniformMatrix4fv(world.u.uVP, false, vp);
      gl.uniform3fv(world.u.uEye, eye); gl.uniform2f(world.u.uRes, cw, ch);
      gl.uniform1f(world.u.uBurst, burst); gl.uniform1f(world.u.uPulse, pulse);
      bindTex(world, wallTex);
      gl.bindVertexArray(deck.vao);
      gl.drawArrays(gl.TRIANGLES, 0, deck.count);

      // Creatures, things on the floor and the way out, far ones first.
      // Creatures: block models that turn to face where they go, or you once they have noticed you.
      gl.useProgram(mon.p);
      gl.uniformMatrix4fv(mon.u.uVP, false, vp);
      gl.uniform3fv(mon.u.uEye, eye); gl.uniform1f(mon.u.uBurst, burst); gl.uniform1f(mon.u.uPulse, pulse);
      gl.bindVertexArray(monBuf.vao);
      for (let i = 0; i < s[21]; i++) {
        const b = HEAD + GRID + i * MONW;
        const kind = s[b], parts = models.kinds[kind];
        if (!parts) continue;
        const alive = s[b + 5] > 0;
        const x = (s[b + 3] + (s[b + 1] - s[b + 3]) * frac) / 256, y = (s[b + 4] + (s[b + 2] - s[b + 4]) * frac) / 256;
        let me = seen.mons.get(i);
        if (!me) { me = { x, y, heading: i * 2.4, stride: i, mv: 0, alive, deadAt: -1e9 }; seen.mons.set(i, me); }
        if (me.alive && !alive) { me.alive = false; me.deadAt = now; }
        // How far it has fallen: 0 standing, 1 lying still.
        const fall = alive ? 0 : Math.min(1, (now - me.deadAt) / 550), down = fall * fall * (3 - 2 * fall);
        const step = Math.hypot(x - me.x, y - me.y);
        const moving = alive && step > 0.0005;
        const awake = alive && s[b + 7] !== 0 && s[b + 6] === 0;
        let want = me.heading;
        if (!alive) want = me.heading;
        else if (awake || kind === 7 || kind === 8) want = Math.atan2(ex - x, ey - y);
        else if (moving) want = Math.atan2(x - me.x, y - me.y);
        let turn = ((want - me.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        me.heading += turn * Math.min(1, dt * 7);
        me.stride += Math.min(step, 0.3) * (kind === 2 || kind === 5 ? 34 : kind === 4 ? 13 : 20);
        me.mv += ((moving ? 1 : 0) - me.mv) * Math.min(1, dt * 8);
        me.x = x; me.y = y;
        if (seen.hits.get(i) !== s[b + 9]) { if (seen.hits.has(i)) seen.hits.set('t' + i, now); seen.hits.set(i, s[b + 9]); }
        const hitAge = (now - (seen.hits.get('t' + i) || -1e9)) / 33.3;
        const flinch = hitAge < 7 ? 1 - hitAge / 7 : 0;
        const t = now / 1000 + i * 1.7;
        let lift = 0, tilt = 0;
        if (kind === 1) { lift = 0.03 * Math.sin(t * 2.2); tilt = 0.18 * me.mv; }
        else if (kind === 5) lift = 0.07 * Math.abs(Math.sin(me.stride * 0.5)) * me.mv;
        else if (kind === 7 || kind === 8 || kind === 4) lift = 0.012 * Math.abs(Math.sin(me.stride)) * me.mv + 0.004 * Math.sin(t * 2);
        // Each kind goes down its own way: drones drop, roaches flip, machines topple, people fall back.
        let roll = 0;
        if (kind === 1) { lift = lift * (1 - down) - 0.33 * down; tilt = tilt * (1 - down) + 0.35 * down; roll = 0.5 * down; }
        else if (kind === 2) { roll = Math.PI * down; lift += 0.19 * down + 0.12 * Math.sin(fall * Math.PI); }
        else if (kind === 3 || kind === 6) { roll = 1.42 * down; lift += 0.05 * down; }
        else if (kind === 5) { roll = 1.5 * down; lift = lift * (1 - down) + 0.08 * down; }
        else { tilt -= 1.5 * down; lift += 0.075 * down; }
        let base = mul(translate(x, lift, y), rotY(me.heading));
        base = mul(base, mul(rotZ(roll), rotX(tilt - flinch * 0.35 * (1 - down))));
        gl.uniform1f(mon.u.uDead, down);
        const l = lightAt(lm, x, y);
        gl.uniform3f(mon.u.uLight, l[0] + 0.05, l[1] + 0.05, l[2] + 0.06);
        gl.uniform1f(mon.u.uWhite, hitAge < 4 ? 0.5 : 0);
        if (!alive && down >= 1) me.mv = 0;
        for (const p of parts) {
          let r = alive ? pose(kind, p.key, t, me.stride, me.mv, awake) : limp(kind, p.key, down, i);
          let m = base;
          if (r) m = mul(mul(mul(base, translate(p.pivot[0], p.pivot[1], p.pivot[2])), r), translate(-p.pivot[0], -p.pivot[1], -p.pivot[2]));
          gl.uniformMatrix4fv(mon.u.uModel, false, m);
          gl.drawArrays(gl.TRIANGLES, p.start, p.count);
        }
      }

      // Doors and furniture.
      gl.uniform1f(mon.u.uWhite, 0); gl.uniform1f(mon.u.uDead, 0);
      const drawPart = (p, m) => { gl.uniformMatrix4fv(mon.u.uModel, false, m); gl.drawArrays(gl.TRIANGLES, p.start, p.count); };
      for (const d of doors) {
        const t = s[HEAD + d.i] % 16, goal = t === 3 ? 1 : 0;
        let o = seen.doors.get(d.i);
        if (o === undefined) o = goal;
        o += Math.max(-dt * 2.6, Math.min(dt * 2.6, goal - o));
        seen.doors.set(d.i, o);
        const slide = o * o * (3 - 2 * o) * 0.37;
        gl.uniform3f(mon.u.uLight, d.l[0] + 0.06, d.l[1] + 0.06, d.l[2] + 0.07);
        for (const p of models.kinds.door) {
          if (p.key === 'lampG' && t !== 2) continue;
          if (p.key === 'lampR' && t !== 4) continue;
          if (p.key === 'lampB' && t !== 3) continue;
          drawPart(p, p.key === 'panelL' ? mul(d.m, translate(-slide, 0, 0)) : p.key === 'panelR' ? mul(d.m, translate(slide, 0, 0)) : d.m);
        }
      }
      for (const q of props) {
        gl.uniform3f(mon.u.uLight, q.l[0] + 0.06, q.l[1] + 0.06, q.l[2] + 0.07);
        for (const p of models.kinds[q.name]) drawPart(p, q.m);
      }

      // Things on the floor and the way out, far ones first.
      const list = [];
      for (let y = 0; y < s[20]; y++) for (let x = 0; x < s[19]; x++) {
        const c = s[HEAD + y * MAXW + x], it = (c >> 4) % 16, t = c % 16;
        if (it > 0) list.push({ x: x + 0.5, y: y + 0.5, layer: 7 + it, anim: [0, 0, 0.03 + 0.03 * Math.sin(now / 400 + x + y), 1], white: 0 });
        if (t === 5) list.push({ x: x + 0.5, y: y + 0.5, layer: 11, anim: [0, 0, 0, 1], white: 0 });
        if (t === 6) list.push({ x: x + 0.5, y: y + 0.5, layer: 12, anim: [0, 0, 0, 1], white: 0 });
      }
      for (const o of list) o.depth = (o.x - ex) * ca + (o.y - ey) * sa;
      list.sort((m, n) => n.depth - m.depth);
      gl.useProgram(spr.p);
      gl.uniformMatrix4fv(spr.u.uVP, false, vp);
      gl.uniform3fv(spr.u.uEye, eye); gl.uniform1f(spr.u.uBurst, burst);
      bindTex(spr, sprTex);
      gl.bindVertexArray(quad.vao);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      for (const o of list) {
        if (o.depth < -1 || o.depth > 26) continue;
        // Face the player, standing upright.
        const dx = o.x - ex, dy = o.y - ey, d = Math.hypot(dx, dy) || 1;
        gl.uniform3f(spr.u.uBase, o.x, 0, o.y);
        gl.uniform3f(spr.u.uRight, -dy / d, 0, dx / d);
        gl.uniform4fv(spr.u.uAnim, o.anim);
        gl.uniform1f(spr.u.uLayer, o.layer);
        gl.uniform1f(spr.u.uWhite, o.white);
        const l = lightAt(lm, o.x, o.y);
        gl.uniform3f(spr.u.uLight, l[0] + 0.035, l[1] + 0.035, l[2] + 0.035);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }

      // The sidearm, on top of everything.
      gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.BLEND);
      const kick = shotAge < 6 ? Math.pow(1 - shotAge / 6, 2) : 0;
      const jab = swingAge < 8 ? Math.sin(swingAge / 8 * Math.PI) : 0;
      const swayX = Math.cos(walked * 2.6) * 0.006 * (0.3 + speed), swayY = Math.sin(walked * 5.2) * 0.005 * (0.3 + speed);
      const breathe = Math.sin(now / 900) * 0.0015;
      // On a tall, narrow screen the gun sits closer to the middle so it stays in view.
      const side = Math.min(0.150, 0.095 * aspect);
      let m = translate(side + swayX - jab * 0.06, -0.125 + swayY + breathe - sp * 0.015 + jab * 0.02, -0.44 + kick * 0.05 - jab * 0.14);
      m = mul(m, rotY(0.16 + jab * 0.5));
      m = mul(m, rotX(0.05 + kick * 0.20 - jab * 0.25));
      m = mul(m, rotZ(-0.04 - jab * 0.5));
      const proj = persp(0.46, aspect, 0.02, 5);
      const room = lightAt(lm, ex, ey);
      gl.useProgram(gun.p);
      gl.uniformMatrix4fv(gun.u.uProj, false, proj); gl.uniformMatrix4fv(gun.u.uModel, false, m);
      gl.uniform3f(gun.u.uRoom, room[0] * 0.8 + 0.42, room[1] * 0.8 + 0.42, room[2] * 0.8 + 0.46);
      gl.uniform1f(gun.u.uBurst, burst / 1.9); gl.uniform1f(gun.u.uPulse, pulse);
      gl.uniform1f(gun.u.uCharge, s[10] > 0 ? s[9] / s[10] : 0);
      gl.bindVertexArray(gunBuf.vao);
      gl.drawArrays(gl.TRIANGLES, 0, gunBuf.count);
      if (shotAge < 2.2) {
        gl.useProgram(flash.p);
        gl.uniformMatrix4fv(flash.u.uProj, false, proj); gl.uniformMatrix4fv(flash.u.uModel, false, m);
        gl.uniform1f(flash.u.uSeed, seen.shotAt % 7);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.disable(gl.DEPTH_TEST);
        gl.bindVertexArray(flashBuf.vao);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
    }
    return { draw };
  }
  return { make };
})();
