/* ============================================================
   Sphere — tiny dependency-free WebGL pearl renderer.
   Usage:  const s = Sphere.create(canvas);  s.draw({...})
   ============================================================ */
(function () {
  "use strict";

  var VERT = [
    "attribute vec2 aPos;",
    "void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }",
  ].join("\n");

  var FRAG = [
    "precision highp float;",
    "uniform vec2 uRes;",
    "uniform vec2 uCenter;",
    "uniform float uRadius;",
    "uniform float uScale;",
    "uniform float uTime;",
    "uniform float uAlpha;",
    "uniform float uSeed;",
    "",
    "float hash(vec3 p){",
    "  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));",
    "  p *= 17.0;",
    "  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));",
    "}",
    "",
    "float noise(vec3 x){",
    "  vec3 i = floor(x);",
    "  vec3 f = fract(x);",
    "  f = f * f * (3.0 - 2.0 * f);",
    "  return mix(",
    "    mix(mix(hash(i + vec3(0.0,0.0,0.0)), hash(i + vec3(1.0,0.0,0.0)), f.x),",
    "        mix(hash(i + vec3(0.0,1.0,0.0)), hash(i + vec3(1.0,1.0,0.0)), f.x), f.y),",
    "    mix(mix(hash(i + vec3(0.0,0.0,1.0)), hash(i + vec3(1.0,0.0,1.0)), f.x),",
    "        mix(hash(i + vec3(0.0,1.0,1.0)), hash(i + vec3(1.0,1.0,1.0)), f.x), f.y), f.z);",
    "}",
    "",
    "float fbm(vec3 p){",
    "  float s = 0.0;",
    "  float a = 0.5;",
    "  for (int i = 0; i < 4; i++) {",
    "    s += a * noise(p);",
    "    p = p * 2.04 + 1.37;",
    "    a *= 0.5;",
    "  }",
    "  return s;",
    "}",
    "",
    "// 绕 Y 轴旋转球面坐标：花纹随球体自转，而不是在屏幕上漂移",
    "vec3 rotateY(vec3 p, float a){",
    "  float c = cos(a);",
    "  float s = sin(a);",
    "  return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);",
    "}",
    "",
    "void main(){",
    "  vec2 frag = gl_FragCoord.xy / uScale;",
    "  vec2 c = vec2(uCenter.x, uRes.y - uCenter.y);",
    "  vec2 uv = (frag - c) / uRadius;",
    "  float d = length(uv);",
    "",
    "  vec3 col = vec3(0.0);",
    "  float alpha = 0.0;",
    "",
    "  if (d < 1.0) {",
    "    float aa = 1.0 - smoothstep(1.0 - 2.2 / uRadius, 1.0, d);",
    "    float z = sqrt(max(0.0, 1.0 - d * d));",
    "    vec3 n = normalize(vec3(uv, z));",
    "",
    "    vec3 seed = vec3(uSeed * 11.3, uSeed * 5.7, uSeed * 8.9);",
    "",
    "    // 自转：绕 Y 轴持续推进，约 36 秒一圈",
    "    vec3 body = rotateY(n, uTime * 0.175);",
    "",
    "    // 只取球面外侧的噪声，避免出现屏幕空间的“贴片”纹理",
    "    float f1 = fbm(body * 1.55 + seed);",
    "    float f2 = fbm(body * 3.20 + seed * 1.6 + f1 * 1.05);",
    "    float f3 = fbm(body * 8.40 + seed * 2.2 + f2 * 0.85);",
    "",
    "    // 雪面丝纹：沿球面拉伸的细密纤维，是雪/云质感的来源",
    "    vec3 sq = body * vec3(15.0, 30.0, 15.0) + f2 * 1.5 + seed;",
    "    float h1 = fbm(sq);",
    "",
    "    vec3 L = normalize(vec3(-0.44, 0.64, 0.68));",
    "    float wrap = clamp(dot(n, L) * 0.5 + 0.5, 0.0, 1.0);",
    "",
    "    vec3 deep = vec3(0.600, 0.710, 0.868);",
    "    vec3 mid = vec3(0.862, 0.917, 0.976);",
    "    vec3 pearl = vec3(0.992, 0.996, 1.0);",
    "",
    "    // 云团分布（实测中位 0.47 / p75 0.54 / p90 0.60）",
    "    float mass = smoothstep(0.36, 0.56, f1 * 0.62 + f2 * 0.38);",
    "    vec3 base = mix(mid, pearl, mass);",
    "",
    "    float cloud = smoothstep(0.44, 0.62, f2);",
    "    base = mix(base, deep, cloud * 0.55);",
    "",
    "    // 丝纹提亮：与云团交错，形成雪面明暗",
    "    float hair = smoothstep(0.48, 0.62, h1);",
    "    base = mix(base, vec3(1.0), hair * 0.24);",
    "",
    "    // 雪面细粒",
    "    base += (f3 - 0.47) * 0.035;",
    "",
    "    // 受光与背光的方向性明暗",
    "    base *= mix(0.800, 1.100, wrap);",
    "",
    "    // 左侧主光斑 + 右上环境高光",
    "    vec3 R = reflect(-L, n);",
    "    float spec = pow(max(dot(R, vec3(0.0, 0.0, 1.0)), 0.0), 48.0);",
    "    base += spec * 0.46;",
    "    float rimLight = pow(max(dot(n, normalize(vec3(-0.72, 0.46, 0.42))), 0.0), 6.0);",
    "    base += rimLight * 0.055;",
    "",
    "    // 大气边缘：外侧淡蓝，顶部偏白",
    "    float fres = pow(1.0 - z, 3.1);",
    "    base = mix(base, vec3(0.722, 0.839, 0.957), fres * 0.52);",
    "    base = mix(base, vec3(1.0), fres * 0.22 * clamp(n.y * 0.5 + 0.55, 0.0, 1.0));",
    "",
    "    base = clamp(base, 0.0, 1.0);",
    "",
    "    col = base;",
    "    alpha = aa;",
    "  } else {",
    "    col = vec3(0.965, 0.980, 1.0);",
    "    alpha = 0.0;",
    "  }",
    "",
    "  alpha = clamp(alpha, 0.0, 1.0) * uAlpha;",
    "  if (alpha <= 0.002) discard;",
    "  gl_FragColor = vec4(col * alpha, alpha);",
    "}",
  ].join("\n");

  function compile(gl, type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.warn(gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function create(canvas, opts) {
    opts = opts || {};
    var gl =
      canvas.getContext("webgl", {
        alpha: true,
        antialias: true,
        premultipliedAlpha: true,
        powerPreference: "high-performance",
      }) ||
      canvas.getContext("experimental-webgl", {
        alpha: true,
        antialias: true,
        premultipliedAlpha: true,
      });

    if (!gl) return null;

    var vs = compile(gl, gl.VERTEX_SHADER, VERT);
    var fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return null;

    var prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn(gl.getProgramInfoLog(prog));
      return null;
    }
    gl.useProgram(prog);

    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );
    var loc = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    var u = {
      res: gl.getUniformLocation(prog, "uRes"),
      center: gl.getUniformLocation(prog, "uCenter"),
      radius: gl.getUniformLocation(prog, "uRadius"),
      scale: gl.getUniformLocation(prog, "uScale"),
      time: gl.getUniformLocation(prog, "uTime"),
      alpha: gl.getUniformLocation(prog, "uAlpha"),
      seed: gl.getUniformLocation(prog, "uSeed"),
    };

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    var maxDpr = opts.maxDpr == null ? 1.6 : opts.maxDpr;
    var size = { w: 1, h: 1, dpr: 1 };

    function resize() {
      var rect = canvas.getBoundingClientRect();
      var w = Math.max(1, Math.round(rect.width));
      var h = Math.max(1, Math.round(rect.height));
      var dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      if (size.w === w && size.h === h && size.dpr === dpr) return;
      size = { w: w, h: h, dpr: dpr };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
    }

    function draw(o) {
      resize();
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (!o || o.alpha <= 0.001) return;
      gl.uniform2f(u.res, size.w, size.h);
      gl.uniform2f(u.center, o.cx, o.cy);
      gl.uniform1f(u.radius, Math.max(2, o.r));
      gl.uniform1f(u.scale, size.dpr);
      gl.uniform1f(u.time, o.time || 0);
      gl.uniform1f(u.alpha, o.alpha > 1 ? 1 : o.alpha);
      gl.uniform1f(u.seed, o.seed == null ? 1 : o.seed);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    function clear() {
      resize();
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    return { draw: draw, clear: clear, resize: resize, gl: gl };
  }

  window.Sphere = { create: create };
})();
