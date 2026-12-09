/* ============================================================
   Scene3D — 末页雪山 / 冰晶球 / 镜面湖水 实时 3D 场景
   参考 founderssa.com 的真实材质：
   - 雪山：程序化起伏地形 + 顶点色雪白→冰蓝 + HDR 环境光
   - 球：复用首屏 material_3 冰晶透射/虹彩/绒面参数 + 法线贴图
   - 湖水：镜面平面 + 球的镜像倒影，随水面波动模糊
   API: const s = Scene3D.create(canvas); s.resize(w,h); s.render({rise,alpha,time,seed});
   ============================================================ */
import * as V3 from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

(function () {
  "use strict";

  function create(canvas, opts) {
    opts = opts || {};
    if (!V3) return null;
    let renderer;
    try {
      renderer = new V3.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch (e) { return null; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.toneMapping = V3.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = V3.SRGBColorSpace;

    const scene = new V3.Scene();
    scene.background = null; // 让 CSS 天空透出
    const camera = new V3.PerspectiveCamera(38, 1, 0.1, 500);

    // ---------- 灯光：左前上方强白 + 蓝色补光 + 半球环境 ----------
    const hemi = new V3.HemisphereLight(0xffffff, 0xbcd4ee, 2.0);
    scene.add(hemi);
    const key = new V3.DirectionalLight(0xffffff, 2.6);
    key.position.set(-8, 14, 10);
    scene.add(key);
    const blue = new V3.PointLight(0x3d9dff, 6, 60, 2);
    blue.position.set(6, -2, 8);
    scene.add(blue);

    // ---------- HDR 环境（若有）----------
    let envReady = false;
    function initEnv() {
      const url = opts.env || 'assets/3d/environment.hdr';
      try {
        new RGBELoader().load(url, function (t) {
          t.mapping = V3.EquirectangularReflectionMapping;
          try {
            const pmrem = new V3.PMREMGenerator(renderer);
            scene.environment = pmrem.fromEquirectangular(t).texture;
            scene.environmentIntensity = 1.4;
            envReady = true;
            if (ballMat) { ballMat.envMap = scene.environment; ballMat.needsUpdate = true; }
          } catch (e) {}
        });
      } catch (e) {}
    }

    // ---------- 程序化雪山地形 ----------
    function fract(x) { return x - Math.floor(x); }
    function hash(x, y) { return fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453); }
    function mix(a, b, t) { return a + (b - a) * t; }
    function noise(x, y) {
      const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      return mix(mix(hash(ix, iy), hash(ix + 1, iy), ux), mix(hash(ix, iy + 1), hash(ix + 1, iy + 1), ux), uy);
    }
    function fbm(x, y) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < 5; i++) { s += a * noise(x * f, y * f); f *= 2; a *= 0.5; } return s; }
    function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
    function smoothstep(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }

    function makeTerrain() {
      const PW = 90, PH = 50, segX = 200, segY = 120;
      const geo = new V3.PlaneGeometry(PW, PH, segX, segY);
      const pos = geo.attributes.position;
      const col = [];
      const cLow = new V3.Color('#93b8e2'), cMid = new V3.Color('#d6e7f8'), cHigh = new V3.Color('#ffffff');
      // 主峰分布（雪丘）
      const peaks = [
        [-34, 12, 7.0], [-22, 9, 5.0], [-8, 14, 6.2], [6, 11, 7.6],
        [20, 13, 5.4], [33, 10, 6.6], [44, 14, 5.0]
      ];
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i);
        let h = fbm(x * 0.10 + 3.1, y * 0.13 + 1.7);
        const ridge = smoothstep(-7, 13, y); // 远处(y>0)起山，近处压平
        h = h * ridge;
        let pk = 0;
        for (let k = 0; k < peaks.length; k++) {
          const p = peaks[k];
          const d = Math.hypot(x - p[0], y - p[1]) / p[2];
          pk += Math.exp(-d * d) * p[2] * 0.85;
        }
        h = h * 2.4 + pk * ridge;
        h *= smoothstep(-10, -5, y); // 水线以下归零
        // 山脊细纹
        h += (fbm(x * 0.5, y * 0.5) - 0.5) * 0.5 * ridge;
        pos.setZ(i, h);
        const t = clamp(h / 7, 0, 1);
        const c = cLow.clone().lerp(cMid, smoothstep(0, 0.42, t)).lerp(cHigh, smoothstep(0.42, 0.92, t));
        col.push(c.r, c.g, c.b);
      }
      geo.setAttribute('color', new V3.Float32BufferAttribute(col, 3));
      geo.computeVertexNormals();
      const mat = new V3.MeshStandardMaterial({ vertexColors: true, roughness: 0.74, metalness: 0, side: V3.DoubleSide });
      const mesh = new V3.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(0, 0, -8);
      return mesh;
    }
    const terrain = makeTerrain();
    scene.add(terrain);

    // ---------- 冰晶球（复用首屏 material_3 参数）----------
    const normalTex = new V3.TextureLoader().load('assets/3d/water-normal.jpg', function (t) {
      t.wrapS = t.wrapT = V3.MirroredRepeatWrapping;
      t.repeat.set(1.5, 1.5);
      t.colorSpace = V3.NoColorSpace;
      t.needsUpdate = true;
    });
    normalTex.wrapS = normalTex.wrapT = V3.MirroredRepeatWrapping;
    normalTex.repeat.set(1.5, 1.5);

    const ballMat = new V3.MeshPhysicalMaterial({
      color: new V3.Color('#eaf2ff'),
      metalness: 0.18,
      roughness: 0.28,
      ior: 1.5,
      reflectivity: 0.55,
      iridescence: 1.0,
      iridescenceIOR: 1.4,
      sheen: 1.0,
      sheenRoughness: 0.22,
      sheenColor: new V3.Color('#bcd8ff'),
      transmission: 0.42,
      thickness: 0.8,
      specularIntensity: 0.8,
      specularColor: new V3.Color('#ffffff'),
      clearcoat: 0.6,
      clearcoatRoughness: 0.12,
      normalMap: normalTex,
      normalScale: new V3.Vector2(1.6, 1.6),
      transparent: false,
      envMapIntensity: 1.8,
      emissive: new V3.Color('#5b8fd0'),
      emissiveIntensity: 0.12,
    });
    const ballGeo = new V3.SphereGeometry(2.35, 80, 56);
    const ball = new V3.Mesh(ballGeo, ballMat);
    // 内层蓝核（全透射时透出淡淡蓝心，避免球在浅背景消失）
    const coreMat = new V3.MeshStandardMaterial({ color: new V3.Color('#cfe0f5'), emissive: new V3.Color('#4a86c8'), emissiveIntensity: 0.22, roughness: 0.35, metalness: 0.25 });
    const core = new V3.Mesh(new V3.SphereGeometry(2.12, 48, 32), coreMat);
    ball.add(core);
    scene.add(ball);

    // ---------- 湖水：镜面平面（低粗糙 + 高金属模拟反射）----------
    const waterTex = new V3.TextureLoader().load('assets/3d/water-normal.jpg', function (t) {
      t.wrapS = t.wrapT = V3.RepeatWrapping;
      t.repeat.set(6, 3);
    });
    waterTex.wrapS = waterTex.wrapT = V3.RepeatWrapping;
    waterTex.repeat.set(6, 3);
    const waterMat = new V3.MeshPhysicalMaterial({
      color: new V3.Color('#d4e4f3'), roughness: 0.32, metalness: 0.05,
      transparent: true, opacity: 0.88, clearcoat: 0.5, clearcoatRoughness: 0.25,
      normalMap: waterTex, normalScale: new V3.Vector2(0.35, 0.35),
      envMapIntensity: 0.5, side: V3.DoubleSide,
    });
    const water = new V3.Mesh(new V3.PlaneGeometry(90, 46), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, -0.3, 4);
    scene.add(water);

    // 球的镜像倒影（出水后显现）
    const reflMat = ballMat.clone();
    reflMat.transmission = 0.5;
    reflMat.opacity = 0.5;
    reflMat.transparent = true;
    const reflection = new V3.Mesh(ballGeo, reflMat);
    reflection.scale.y = -1;
    reflection.position.set(0, 0, 2);
    const reflCore = new V3.Mesh(new V3.SphereGeometry(2.05, 48, 32), coreMat.clone());
    reflCore.material.opacity = 0.4; reflCore.material.transparent = true;
    reflection.add(reflCore);
    scene.add(reflection);

    initEnv();

    let W = 1, H = 1;
    function resize(w, h) {
      w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
      if (w === W && h === H) return;
      W = w; H = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }

    function render(o) {
      o = o || {};
      const rise = clamp(o.rise || 0, 0, 1);       // 0 水下 → 1 完全升起
      const alpha = clamp(o.alpha == null ? 1 : o.alpha, 0, 1);
      const time = o.time || 0;

      // 球从水面下升起：y 从 -2.6 升到 3.0，并自转
      const by = -2.6 + rise * 5.6 + (Math.sin(time * 1.4) * 0.08 * rise);
      ball.position.set(0, by, 7);
      ball.rotation.y = time * 0.12;
      ball.rotation.z = -0.05 + Math.sin(time * 0.5) * 0.02;
      ball.visible = alpha > 0.01;
      core.material.emissiveIntensity = 0.55 * alpha;

      // 倒影：镜像位置 + 随升起变淡
      const emerge = smoothstep(0.35, 0.75, rise);
      reflection.position.set(0, -by, 7);
      reflection.visible = alpha > 0.01 && emerge > 0.01;
      reflMat.opacity = (1 - emerge * 0.72) * alpha * 0.6;

      // 视角随滚动靠近球（球在画面中变大）：相机 z 从 26 → 17
      const camZ = 26 - rise * 9;
      camera.position.set(0, 3.2 + rise * 0.3, camZ);
      camera.lookAt(0, 1.2 + rise * 1.0, 0);

      // 水面法线轻微流动
      if (waterTex) waterTex.offset.y = time * 0.015;

      renderer.render(scene, camera);
    }

    function clear() { renderer.clear && renderer.clear(); }

    return { render: render, resize: resize, clear: clear, renderer: renderer, scene: scene, camera: camera, ball: ball };
  }

  window.Scene3D = { create: create };
})();
