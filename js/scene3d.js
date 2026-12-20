/* ============================================================
   Scene3D — 末页雪山 / 冰晶球 / 镜面湖水 实时 3D 场景
   按 founderssa.com 的真实场景状态重建：
   - 球体：waterworld.glb 四层嵌套球，使用参考站的 material_3 透射/虹彩/绒面参数
   - 雪山：terrain-3-v1.glb，参考站的位置、旋转与缩放
   - 湖水：Three.js Water，带真实镜像倒影与流动波纹
   API: const s = Scene3D.create(canvas); s.resize(w,h); s.render({rise,alpha,time});
   ============================================================ */
import * as V3 from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { Water } from 'three/addons/objects/Water.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

(function () {
  "use strict";

  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }

  function create(canvas, opts) {
    opts = opts || {};
    let renderer;
    try {
      renderer = new V3.WebGLRenderer({
        canvas: canvas,
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch (e) {
      return null;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.toneMapping = V3.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.outputColorSpace = V3.SRGBColorSpace;

    const scene = new V3.Scene();

    // 天空渐变纹理：主画面背景 + 水面镜像反射共用。
    // 若为 null，Water 反射到的是黑色，初始态会出现“黑水”。
    function makeSkyTexture() {
      const c = document.createElement("canvas");
      c.width = 256;
      c.height = 512;
      const ctx = c.getContext("2d");
      const g = ctx.createLinearGradient(0, 0, 0, 512);
      const stops = [
        [0.00, "#7fb4e0"],
        [0.26, "#a5cfee"],
        [0.48, "#c8e0f5"],
        [0.62, "#ddecfa"],
        [0.70, "#bcd9f2"],
        [1.00, "#96c2e6"],
      ];
      for (let i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 512);
      // 水平光感：左侧亮、右侧偏冷蓝（用蓝而非灰，避免天空发灰）
      const gh = ctx.createLinearGradient(0, 0, 256, 0);
      gh.addColorStop(0.00, "rgba(255,255,255,0.10)");
      gh.addColorStop(0.45, "rgba(255,255,255,0.03)");
      gh.addColorStop(1.00, "rgba(52,104,178,0.12)");
      ctx.fillStyle = gh;
      ctx.fillRect(0, 0, 256, 512);
      const tex = new V3.CanvasTexture(c);
      tex.colorSpace = V3.SRGBColorSpace;
      tex.mapping = V3.UVMapping;
      return tex;
    }
    scene.background = makeSkyTexture();

    // 参考站末页相机：fov 15，最终 z ≈ -99
    const camera = new V3.PerspectiveCamera(15, 1, 0.1, 500);
    camera.position.set(0.517, 0.158, -72);
    camera.rotation.set(0, 0, 0);

    // ---------- 辉光后处理：让冰晶球高光/颗粒晕开，接近首屏梦幻质感 ----------
    let composer = null;
    try {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      // 高阈值：只让球的高光/冰晶闪点发光，不碰明亮的天空与雪山背景
      const bloom = new UnrealBloomPass(new V3.Vector2(1, 1), 0.22, 0.5, 1.05);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
    } catch (e) {
      composer = null;
    }

    // ---------- 灯光：对照参考球 B 的「左上方偏正前方主光」 ----------
    // B 的打光特征：主光在 10~11 点钟方向、俯角约 30°、位于靠相机侧（顺光）；
    // 左侧与正面受光，右上到中右形成蓝紫暗部，下方由地面反射补光托亮。
    // 球在 z≈-134、相机在 z≈-79，所以「正前方」= 光源 z 比球更靠近相机侧。
    // 方向光默认 target 在原点会让光朝 +Z 射（从球背后射向相机）→ 逆光，因此全部显式指向球。
    const ORB_TARGET = new V3.Vector3(0.545, 0.22, -134);
    // 环境只做很淡的填充：强环境会把球均匀包住、只剩一圈白亮边（参考球 A 的毛病）
    scene.add(new V3.HemisphereLight(0xeaf4ff, 0xcddcf5, 0.5));
    // 主光：左上方偏前，强度最高，负责左上受光与右上暗部的对比
    const key = new V3.DirectionalLight(0xffffff, 3.2);
    key.position.set(-13, 9, -96);
    key.target.position.copy(ORB_TARGET);
    scene.add(key, key.target);
    // 左上前方冷白补光，负责球左缘与山体左侧的光感
    const coolFill = new V3.DirectionalLight(0xbcd8ff, 1.1);
    coolFill.position.set(-12, 5, -104);
    coolFill.target.position.copy(ORB_TARGET);
    scene.add(coolFill, coolFill.target);
    // 左下方偏前的蓝色点光：对应 B 球左中/中下的圆形柔光团与地面反射补光
    const blueFill = new V3.PointLight(0x3d9dff, 6.0, 90, 2);
    blueFill.position.set(-6, -3.47, -96);
    scene.add(blueFill);
    const cyanRim = new V3.DirectionalLight(0x9fd8ff, 0.8);
    cyanRim.position.set(-9, 4, -100);
    cyanRim.target.position.copy(ORB_TARGET);
    scene.add(cyanRim, cyanRim.target);
    // 右侧只留极弱补光，避免把右上暗部照亮、丢失方向性
    const pinkRim = new V3.DirectionalLight(0xffc4ec, 0.2);
    pinkRim.position.set(11, 2, -100);
    pinkRim.target.position.copy(ORB_TARGET);
    scene.add(pinkRim, pinkRim.target);
    // 聚光与主光同侧（左上偏前），在球面形成集中的亮区
    const topSpot = new V3.SpotLight(0xffffff, 8.0, 120, Math.PI / 5, 0.4, 1);
    topSpot.position.set(-7, 7, -96);
    topSpot.target.position.set(0.5, 0, -134);
    scene.add(topSpot, topSpot.target);

    // ---------- 摄影棚环境：与首屏球同源配方（参考球 B 的打光来源） ----------
    // 首屏 hero3d.js 的 makeStudioEnv()：1024×512 高分辨率 + 左侧大柔白光 + 右侧蓝紫粉彩斑。
    // 末页之前用 128×64 缩略 HDR，PMREM 只有 32×32，柔光箱被压成细碎闪点（参考球 A）。
    // 这里按首屏配方重建，并补几块柔光箱，让球面出现 B 图那种可辨认的反光斑。
    let pmrem = null;
    try {
      pmrem = new V3.PMREMGenerator(renderer);
      const fb = document.createElement("canvas");
      fb.width = 32; fb.height = 16;
      const fctx = fb.getContext("2d");
      fctx.fillStyle = "#eef3f8"; fctx.fillRect(0, 0, 32, 16);
      const fbTex = new V3.CanvasTexture(fb);
      fbTex.mapping = V3.EquirectangularReflectionMapping;
      fbTex.colorSpace = V3.SRGBColorSpace;
      scene.environment = pmrem.fromEquirectangular(fbTex).texture;
      fbTex.dispose();
    } catch (e) {}

    function makeOrbEnv() {
      const c = document.createElement("canvas");
      c.width = 1024; c.height = 512;
      const ctx = c.getContext("2d");
      // 参考图：整体白冰，但环境里必须有明确的蓝/青/紫光斑，虹彩才反射得出颜色
      const g = ctx.createLinearGradient(0, 0, 0, 512);
      g.addColorStop(0, "#eef4ff");
      g.addColorStop(0.5, "#dbe7fb");
      g.addColorStop(1, "#c3d5f5");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 1024, 512);
      const blob = function (x, y, r, col, a) {
        const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
        rg.addColorStop(0, col);
        rg.addColorStop(1, "rgba(255,255,255,0)");
        ctx.globalAlpha = a == null ? 1 : a;
        ctx.fillStyle = rg;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
        ctx.globalAlpha = 1;
      };
      // 左柔光（白）+ 右青/紫/下冷蓝，形成参考图里的白色高光点与青蓝炫彩
      blob(190, 140, 360, "#ffffff");
      blob(700, 190, 340, "#35d4ff");   // 右青蓝（大）
      blob(860, 330, 300, "#b98cff");   // 右紫
      blob(520, 430, 300, "#78e6ff");   // 下方青蓝
      blob(1010, 170, 180, "#ffffff");  // 右侧小白高光
      const tex = new V3.CanvasTexture(c);
      tex.mapping = V3.EquirectangularReflectionMapping;
      tex.colorSpace = V3.SRGBColorSpace;
      return tex;
    }
    // 只给球用：挂在 material.envMap 上，不设 scene.environment，雪山与水面的色调不受牵连
    let orbEnv = null;
    try {
      const envTex = makeOrbEnv();
      orbEnv = (pmrem || new V3.PMREMGenerator(renderer)).fromEquirectangular(envTex).texture;
      envTex.dispose();
    } catch (e) {}
    // 山体/水面继续用原站摄影棚 HDR 作为场景环境（不平移，保持之前调好的蓝色山脉）
    new RGBELoader().setDataType(V3.FloatType).load("assets/3d/studio.hdr", function (hdr) {
      try {
        hdr.mapping = V3.EquirectangularReflectionMapping;
        scene.environment = (pmrem || new V3.PMREMGenerator(renderer)).fromEquirectangular(hdr).texture;
        hdr.dispose();
      } catch (e) {}
    }, undefined, function () {});

    // ---------- 球体法线贴图：还原原站 7748-normal.jpg（本地 water-normal-ref.jpg）----------
    // repeat 决定颗粒尺度：值越小贴图在球面上铺得越少、颗粒越大。
    // 参考图的球是密集冰晶肌理，不是稀疏条纹；回到接近首屏的 1.35，但略低于 1.5 避免拉丝。
    const ORB_NORMAL_REPEAT = 1.7;
    const normalTex = new V3.TextureLoader().load("assets/3d/water-normal-ref.jpg", function (t) {
      t.wrapS = t.wrapT = V3.MirroredRepeatWrapping;
      t.repeat.set(ORB_NORMAL_REPEAT, ORB_NORMAL_REPEAT);
      t.needsUpdate = true;
    });
    normalTex.wrapS = normalTex.wrapT = V3.MirroredRepeatWrapping;
    normalTex.repeat.set(ORB_NORMAL_REPEAT, ORB_NORMAL_REPEAT);

    // ---------- 球：与首屏完全同款配方（GLB 原生四层 + material_3 透射冰晶） ----------
    const ball = new V3.Group();
    ball.position.set(0.545, -5.5, -134.005);
    ball.scale.setScalar(0.01);
    scene.add(ball);

    // 原站 material_3 真实参数（scene-desktop.json）：emissive 纯黑、无自发光、无左光注入
    // 在原配方上增强「炫彩反光」：薄膜干涉强度/厚度 + 彩色绒面边缘 + 略降粗糙度
    const ORB = {
      // 与首屏 ORIGINAL 完全同源——参考图 A 的球就是首屏那颗蓝紫冰晶球
      color: "#fdfdfd", metalness: 0.1341, roughness: 0.2561,
      ior: 1.5, reflectivity: 0.5424,       iridescence: 1.0, iridescenceIOR: 1.45,
      sheen: 0.9576, sheenRoughness: 0.2458, sheenColor: "#ffffff",
      transmission: 1.0, thickness: 0.3, specularIntensity: 0.52,
      clearcoat: 0, clearcoatRoughness: 0,
    };
    let orbMixer = null;
    // 末页球转速系数：球相关动画统一走缩放时间轴（再快一倍 0.4 → 0.8）
    const ORB_SPEED = 0.8;
    let lastOrbTime = null;

    new GLTFLoader().load("assets/3d/waterworld.glb", function (gltf) {
      // 保留 GLB 原生层级/姿态（与首屏一致），整体缩放后把球心归零
      const root = gltf.scene;
      root.scale.setScalar(1.75787);
      root.rotation.set(-0.13111, 0.01901, -0.66086);
      const box = new V3.Box3().setFromObject(root);
      const center = box.getCenter(new V3.Vector3());
      root.position.sub(center);

      root.traverse(function (child) {
        if (!child.isMesh) return;
        const m = child.material;
        if (!m) return;
        const nm = m.name || "";
        if (nm === "material_3") {
          // 透射冰晶主体：按首屏全量覆盖（GLB 自带近黑半透明，必须覆盖）
          m.color.set(ORB.color);
          m.opacity = 1.0;
          m.transparent = false;
          m.alphaTest = 0;
          m.side = V3.FrontSide;
          m.metalness = ORB.metalness;
          m.roughness = ORB.roughness;
          m.ior = ORB.ior;
          m.reflectivity = ORB.reflectivity;
          m.iridescence = ORB.iridescence;
          m.iridescenceIOR = ORB.iridescenceIOR;
          m.sheen = ORB.sheen;
          m.sheenRoughness = ORB.sheenRoughness;
          m.sheenColor.set(ORB.sheenColor);
          m.transmission = ORB.transmission;
          m.thickness = ORB.thickness;
          // 透射衰减染色：让穿过球体的明亮天空带上参考图那种淡青蓝，而不是纯白
          m.attenuationColor = new V3.Color("#3fbaff");
          m.attenuationDistance = 1.0;
          m.iridescenceThicknessRange = [180, 700];
          m.specularIntensity = ORB.specularIntensity;
          m.specularColor.set("#ffffff");
          m.clearcoat = ORB.clearcoat;
          m.clearcoatRoughness = ORB.clearcoatRoughness;
          // 原站 material_3：emissive 纯黑、不叠加任何自发光贴图。
          // 细腻冰晶纹全靠 normalMap（7748-normal.jpg）+ 全透射折射产生，不是靠发光颗粒。
          m.emissive.set("#000000");
          m.emissiveIntensity = 1;
          m.envMap = orbEnv;   // 球专用蓝紫摄影棚环境（与山/水的 scene.environment 隔离）
          m.envMapIntensity = parseFloat(new URLSearchParams(location.search).get("envI") || "3.2");
          m.normalMap = normalTex;
          m.normalScale = new V3.Vector2(
            parseFloat(new URLSearchParams(location.search).get("nScale") || "1.3"),
            parseFloat(new URLSearchParams(location.search).get("nScale") || "1.3")
          );
          // 左光注入：与首屏 hero3d.js 完全同源，强度 0.15（原 0.7 把球冲成惨白）。
          // 首屏就是这点微弱左光 + 蓝紫环境 → 参考图 A 的蓝紫冰晶质感。
          m.onBeforeCompile = function (sh) {
            sh.uniforms.uLeftLight = {
              value: parseFloat(new URLSearchParams(location.search).get("leftLight") || "0.06")
            };
            sh.vertexShader = sh.vertexShader
              .replace('#include <common>',
                '#include <common>\nvarying vec3 vLP;\nvarying vec3 vBN;\nvarying vec3 vBVP;')
              .replace('#include <worldpos_vertex>',
                '#include <worldpos_vertex>\n' +
                'vLP = (modelMatrix * vec4(transformed,1.0)).xyz;\n' +
                'vBN = normalize(normalMatrix * normal);\n' +
                'vBVP = -(modelViewMatrix * vec4(transformed,1.0)).xyz;');
            sh.fragmentShader = sh.fragmentShader
              .replace('#include <common>',
                '#include <common>\nvarying vec3 vLP;\nvarying vec3 vBN;\nvarying vec3 vBVP;\nuniform float uLeftLight;')
              .replace('#include <emissivemap_fragment>',
                '#include <emissivemap_fragment>\n' +
                'float lf = smoothstep(1.0, -0.6, (vLP.x - 0.545) / 2.6);\n' +
                'vec3 BN = normalize(vBN);\n' +
                'vec3 BV = normalize(vBVP);\n' +
                'float h1 = pow(max(dot(BN, normalize(vec3(-0.42,0.48,0.76))), 0.0), 110.0);\n' +
                'float h2 = pow(max(dot(BN, normalize(vec3(0.46,0.18,0.87))), 0.0), 180.0);\n' +
                'float h3 = pow(max(dot(BN, normalize(vec3(-0.05,0.70,0.71))), 0.0), 90.0);\n' +
                'totalEmissiveRadiance += vec3(0.95,0.97,1.0) * lf * uLeftLight;\n' +
                'totalEmissiveRadiance += vec3(1.0) * (h1 * 0.70 + h2 * 0.65 + h3 * 0.35);\n' +
                'float cyanPatch = smoothstep(0.15, 0.92, dot(BN, normalize(vec3(0.38,0.10,0.92))));\n' +
                'totalEmissiveRadiance += vec3(0.02,0.34,0.55) * cyanPatch * 0.60;\n' +
                'float frost = fract(sin(dot(floor(vLP.xyz * 32.0), vec3(12.9898,78.233,37.719))) * 43758.5453);\n' +
                'totalEmissiveRadiance += vec3(0.70,0.86,1.0) * smoothstep(0.80, 1.0, frost) * 0.45;');
          };
          m.needsUpdate = true;
        } else if (nm === "material" || nm === "material_1") {
          m.opacity = 0;
          m.transparent = true;
          m.color.set("#ffffff");
          m.envMapIntensity = 1.0;
          m.needsUpdate = true;
        } else if (nm === "material_2") {
          m.opacity = 1;
          m.transparent = false;
          m.color.set("#ffffff");
          // 内层蓝球：与首屏同源的深蓝自发光（透射外壳下的蓝紫来源）
          m.emissive.set("#006fd0");
          m.emissiveIntensity = 1.3;
          m.metalness = 0.3537;
          m.roughness = 0;
          m.envMapIntensity = 1.0;
          m.needsUpdate = true;
        }
      });
      ball.add(root);

      // 播放 GLB 内嵌流动动画（表面肌理的来源）
      if (gltf.animations && gltf.animations.length) {
        orbMixer = new V3.AnimationMixer(root);
        const action = orbMixer.clipAction(gltf.animations[0]);
        action.timeScale = 0.2;
        action.play();
      }
    }, undefined, function () {});

    // ---------- 雪山：terrain-3-v1.glb，按顶点高度做「低处冷蓝 / 高处雪白」渐变 ----------
    const terrainMat = new V3.MeshStandardMaterial({
      color: new V3.Color("#ffffff"),
      roughness: 0.42,
      metalness: 0,
      envMapIntensity: 0.5,
      // 镜像相机位于水面下方，会看到山体的背面；必须双面渲染，水里才有雪山倒影
      side: V3.DoubleSide,
    });
    terrainMat.onBeforeCompile = function (sh) {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>',
          '#include <common>\nvarying float vHeight;\nvarying vec3 vWNrm;\nvarying vec3 vWorldPos;')
        .replace('#include <begin_vertex>',
          '#include <begin_vertex>\n' +
          'vHeight = position.y;\n' +
          'vWNrm = normalize(mat3(modelMatrix) * normal);\n' +
          'vWorldPos = (modelMatrix * vec4(transformed,1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>',
          '#include <common>\nvarying float vHeight;\nvarying vec3 vWNrm;\nvarying vec3 vWorldPos;')
        .replace('#include <map_fragment>', `
          #include <map_fragment>
          float hN = clamp((vHeight + 1.0) * 0.5, 0.0, 1.0);
          // 几何面法线（世界空间）：让山脊/坡面出现清晰的受光分界
          vec3 faceNw = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
          vec3 Vw = normalize(cameraPosition - vWorldPos);
          if (dot(faceNw, Vw) < 0.0) faceNw = -faceNw;
          vec3 Nw = normalize(mix(vWNrm, faceNw, 0.42));
          // 主光从画面左上打来（世界 -X 上方、偏相机侧）→ 左侧受光、右侧背光
          vec3 Lw = normalize(vec3(-0.60, 0.70, 0.38));
          float lit = smoothstep(-0.05, 0.62, dot(Nw, Lw));
          // 低处冷蓝 / 高处雪白：雪白压在 1.0 以下，整体不发光
          vec3 snowLow = vec3(0.30, 0.50, 0.86);
          vec3 snowHigh = vec3(0.80, 0.87, 0.96);
          vec3 snowTint = mix(snowLow, snowHigh, smoothstep(0.10, 0.86, hN));
          // 受光面是自然雪白（≤1.0，不额外发光），背光面压成蓝色拉开明暗差
          snowTint *= mix(vec3(0.42, 0.60, 0.92), vec3(0.98, 0.98, 1.0), lit);
          diffuseColor.rgb *= snowTint;
        `)
        .replace('#include <emissivemap_fragment>', `
          #include <emissivemap_fragment>
          vec3 fN2 = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
          vec3 Vw2 = normalize(cameraPosition - vWorldPos);
          if (dot(fN2, Vw2) < 0.0) fN2 = -fN2;
          vec3 Nw2 = normalize(mix(vWNrm, fN2, 0.42));
          vec3 Lw2 = normalize(vec3(-0.60, 0.70, 0.38));
          vec3 Hw2 = normalize(Lw2 + Vw2);
          float lit2 = smoothstep(-0.05, 0.62, dot(Nw2, Lw2));
          float spec = pow(max(dot(Nw2, Hw2), 0.0), 34.0);
          float specTight = pow(max(dot(Nw2, Hw2), 0.0), 96.0);
          float hN2 = clamp((vHeight + 1.0) * 0.5, 0.0, 1.0);
          float snowMask = smoothstep(0.28, 0.80, hN2);
          // 高光只落在画面左侧（世界 x 更小的受光雪脊），不是整座山发光
          float leftOnly = smoothstep(6.0, -10.0, vWorldPos.x);
          totalEmissiveRadiance += vec3(1.0, 0.99, 0.96) * (spec * 0.16 + specTight * 0.12) * snowMask * lit2 * leftOnly;
        `);
    };
    const draco = new DRACOLoader();
    draco.setDecoderPath("js/vendor/addons/libs/draco/gltf/");
    draco.setDecoderConfig({ type: "js" });
    const terrainLoader = new GLTFLoader();
    terrainLoader.setDRACOLoader(draco);
    terrainLoader.load("assets/3d/terrain-3-v1.glb", function (gltf) {
      const terrain = gltf.scene;
      terrain.traverse(function (o) { if (o.isMesh) { o.material = terrainMat; o.castShadow = false; o.receiveShadow = true; } });
      terrain.position.set(-19.940582408253697, -4.04821015104709, -186.20466103987584);
      terrain.rotation.set(0, 0.437985847916053, 0);
      terrain.scale.set(0.1, 0.07, 0.1);
      scene.add(terrain);
    }, undefined, function (e) { console.warn('Terrain load failed', e); });

    // ---------- 水面：Three.js Water，真实镜像倒影 + 流动波纹 ----------
    const waterNormal = new V3.TextureLoader().load("assets/3d/water-normal.jpg", function (t) {
      t.wrapS = t.wrapT = V3.RepeatWrapping;
      t.needsUpdate = true;
    });
    waterNormal.wrapS = waterNormal.wrapT = V3.RepeatWrapping;

    const water = new Water(new V3.PlaneGeometry(400, 400), {
      textureWidth: 1024,
      textureHeight: 1024,
      waterNormals: waterNormal,
      sunDirection: new V3.Vector3(-0.3, 0.8, 0.2).normalize(),
      sunColor: 0xffffff,
      waterColor: 0xe8f1fb,
      distortionScale: 0.72,
      fog: false,
      alpha: 0.97,
      size: 0.18,
    });
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, -2.3660056654763038, -119.52038051104262);
    scene.add(water);
    // 水面法线平铺密度：值越大波纹越细密。固定 0.55 保持大尺度起伏、
    // 不出现参考图里没有的细碎波纹；起伏幅度由 distortionScale 与法线系数控制。
    water.material.uniforms.size.value = 0.18;

    // 倒影调色：Water 的 mirrorSampler 直接反射场景。
    // 之前降饱和到 0.35 + 整体冲白，把水变成了毫无色彩的雾灰；现在保留反光色彩、
    // 让水中的天空/山体偏蓝，并把暗部提亮成浅色倒影（球本身不受影响）。
    water.material.onBeforeCompile = function (sh) {
      // 透视波纹：getNoise 的 UV 按相机距离缩放。远处(靠球/山，dist 大)波纹细密碎小，
      // 近处(靠用户，dist 小)波纹放大、稀疏，直至近乎平静——符合参考图的透视规律。
      // 屏幕水面 dist 约 20(近) ~ 190(远)，用 smoothstep 做地图。
      sh.fragmentShader = sh.fragmentShader.replace(
        'vec4 noise = getNoise( worldPosition.xz * size );',
        'float camDist = distance(worldPosition.xyz, eye);\n' +
        '\t\t\t\tfloat persp = smoothstep( 22.0, 105.0, camDist );\n' +
        '\t\t\t\tfloat dynSize = size * mix( 0.32, 1.15, persp );\n' +
        '\t\t\t\tvec4 noise = getNoise( worldPosition.xz * dynSize );'
      );
      // 波幅也随距离衰减：近处波纹起伏幅度小(近乎平静)，远处保留细密起伏
      sh.fragmentShader = sh.fragmentShader.replace(
        'vec3 surfaceNormal = normalize( noise.xzy * vec3( 1.5, 1.0, 1.5 ) );',
        'vec3 surfaceNormal = normalize( noise.xzy * vec3( 0.45 + 0.60 * persp, 1.0, 0.45 + 0.60 * persp ) );'
      );
      sh.fragmentShader = sh.fragmentShader.replace(
        'vec3 reflectionSample = vec3( texture2D( mirrorSampler, mirrorCoord.xy / mirrorCoord.w + distortion ) );',
        'vec3 reflectionSample = vec3( texture2D( mirrorSampler, mirrorCoord.xy / mirrorCoord.w + distortion ) );\n' +
        '\t\t\t\tfloat refLum = dot( reflectionSample, vec3( 0.299, 0.587, 0.114 ) );\n' +
        '\t\t\t\treflectionSample = mix( vec3( refLum ), reflectionSample, 0.98 );\n' +
        '\t\t\t\t// 保留镜像原始明暗：山体蓝色沟壑的倒影靠自身色差显现，不做全局染色\n' +
        '\t\t\t\treflectionSample *= vec3( 1.0, 1.0, 1.03 );'
      );
      // 提高反射权重：参考图的水里能看清雪山的蓝白轮廓，之前 0.1 底 + 0.9 反射太弱
      sh.fragmentShader = sh.fragmentShader.replace(
        'vec3 albedo = mix( ( sunColor * diffuseLight * 0.3 + scatter ) * getShadowMask(), ( vec3( 0.1 ) + reflectionSample * 0.9 + reflectionSample * specularLight ), reflectance);',
        'vec3 albedo = mix( ( sunColor * diffuseLight * 0.20 + scatter * 0.55 ) * getShadowMask(), reflectionSample * 1.0, clamp( reflectance + 0.80, 0.0, 1.0 ) );'
      );
    };

    let W = 1, H = 1;
    function resize(w, h) {
      w = Math.max(1, Math.round(w));
      h = Math.max(1, Math.round(h));
      if (w === W && h === H) return;
      W = w;
      H = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (composer) composer.setSize(w, h);
    }

    function render(o) {
      o = o || {};
      const rise = clamp(o.rise || 0, 0, 1);
      const alpha = clamp(o.alpha == null ? 1 : o.alpha, 0, 1);
      const time = o.time || 0;

      // 球从水下升起：y -5.5 → 0.22。root 内部已缩放 1.75787，外层补回；球放大约 20% 以贴近参考图占比
      ball.position.y = -5.5 + rise * 5.72 + Math.sin(time * 1.1) * 0.06 * rise;
      const s = 0.01 + rise * (2.10 / 1.75787);
      ball.scale.setScalar(s);
      // 球的自转与内嵌流动动画共用 0.2 倍时间轴，转速精确降到原来的 0.2 倍
      const orbTime = time * ORB_SPEED;
      ball.rotation.y = orbTime * 0.06;
      ball.visible = alpha > 0.01 && s > 0.02;
      if (orbMixer) {
        // AnimationMixer 需要帧间隔（原来直接传累计时间会越跑越快），
        // 这里用缩放后时间轴的差值，保证动画也严格按 0.2 倍速推进
        const dt = lastOrbTime == null ? 0 : Math.max(0, orbTime - lastOrbTime);
        lastOrbTime = orbTime;
        orbMixer.update(dt);
      }

      // 相机推进到末页机位，让球体与山体的构图接近参考图
      camera.position.z = -50 - rise * 29;
      camera.rotation.x = 0;

      // 水面波纹持续流动：官方 Water 用倍率 1.0，这里 0.30 约三成速，
      // 有可见的水流荡漾但不喧宾夺主（0.10 时几乎静止）
      water.material.uniforms.time.value = time * 0.30;

      if (composer) composer.render();
      else renderer.render(scene, camera);
    }

    function clear() {
      if (renderer.clear) renderer.clear();
    }

    return { render: render, resize: resize, clear: clear, renderer: renderer, scene: scene, camera: camera, ball: ball };
  }

  window.Scene3D = { create: create };
})();
