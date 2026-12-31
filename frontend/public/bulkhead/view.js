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
  const translate = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
  const rotX = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };
  const rotY = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); };
  const rotZ = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); };
  const apply = (m, x, y, z, w) => [
    m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];

  // The sidearm, built from blocks. x is right, y up, z back toward you; the muzzle points at -z.
  function gunMesh() {
    const v = [];
    const box = (cx, cy, cz, sx, sy, sz, col, kind = 0, m = null) => {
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
    const flashBuf = buffer(flash, [['aPos', 3], ['aNormal', 3], ['aColor', 4]], 10);
    const fq = [];
    for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) fq.push((x - 0.5) * 0.26, (y - 0.5) * 0.26 + 0.03, -0.215, 0, 0, 1, x, y, 0, 0);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(fq), gl.STATIC_DRAW); flashBuf.count = 6;

    let deckHash = null;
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
      const open = t => t === 0 || t === 3 || t === 5 || t === 6;
      const door = t => t === 2 || t === 4;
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
          // The door itself sits half a square back, across the way through.
          const across = open(tile(x - 1, y)) || open(tile(x + 1, y)) || door(tile(x - 1, y)) || door(tile(x + 1, y));
          const layer = t === 4 ? 3 : 2;
          const la = lightAt(lm, x + 0.5, y + 0.5);
          if (across) quad4([[x + 0.5, y, 1, 0, 0, la], [x + 0.5, y + 1, 1, 1, 0, la], [x + 0.5, y + 1, 0, 1, 1, la], [x + 0.5, y, 0, 0, 1, la]], layer, 0, 1);
          else quad4([[x, y + 0.5, 1, 0, 0, la], [x + 1, y + 0.5, 1, 1, 0, la], [x + 1, y + 0.5, 0, 1, 1, la], [x, y + 0.5, 0, 0, 1, la]], layer, 0, 0.86);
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
    const seen = { shot: null, shotAt: -1e9, swing: null, swingAt: -1e9, hits: new Map(), deck: -1 };

    function draw(s, lm, frac, now) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(2, Math.round(canvas.clientWidth * dpr)), ch = Math.max(2, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      gl.viewport(0, 0, cw, ch);
      if (deckHash !== lm[0]) { deckHash = lm[0]; buildDeck(s, lm); }
      if (seen.deck !== s[0] || s[13] === 0) { seen.deck = s[0]; seen.hits.clear(); }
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
      const list = [];
      for (let i = 0; i < s[21]; i++) {
        const b = HEAD + GRID + i * MONW;
        if (s[b + 5] <= 0) continue;
        const x = (s[b + 3] + (s[b + 1] - s[b + 3]) * frac) / 256, y = (s[b + 4] + (s[b + 2] - s[b + 4]) * frac) / 256;
        const moving = s[b + 1] !== s[b + 3] || s[b + 2] !== s[b + 4];
        if (seen.hits.get(i) !== s[b + 9]) { if (seen.hits.has(i)) seen.hits.set('t' + i, now); seen.hits.set(i, s[b + 9]); }
        const hitAge = (now - (seen.hits.get('t' + i) || -1e9)) / 33.3;
        const kind = s[b], t = now / 1000 + i * 1.7;
        // Each kind carries itself differently: drones hover, roaches scuttle, turrets hold still.
        let lean = 0, squash = 0.018 * Math.sin(t * 2.4), hop = 0;
        if (kind === 1) { hop = 0.10 + 0.05 * Math.sin(t * 2.2); lean = 0.03 * Math.sin(t * 1.3); squash = 0; }
        else if (kind === 3) { squash = 0; }
        else if (moving) {
          const quick = kind === 2 || kind === 5 ? 15 : 9;
          lean = 0.07 * Math.sin(t * quick); hop = 0.035 * Math.abs(Math.sin(t * quick));
        }
        if (hitAge < 6) { squash -= 0.10 * (1 - hitAge / 6); lean += 0.10 * Math.sin(hitAge * 2.2) * (1 - hitAge / 6); }
        list.push({ x, y, layer: kind - 1, anim: [lean, squash, hop, 1], white: hitAge < 4 ? 0.5 : 0 });
      }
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
