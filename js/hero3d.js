import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ============ 复刻自 founderssa.com 场景参数 ============
const ORIGINAL = {
  // material_3 —— 球体主体（透射冰晶）
  color: '#fdfdfd',
  metalness: 0.1341,
  roughness: 0.2561,
  ior: 1.5,
  reflectivity: 0.5424,
  iridescence: 0.85,   // 原站 0.6017；略增强让右侧炫彩更明显
  iridescenceIOR: 1.36,
  sheen: 0.9576,
  sheenRoughness: 0.2458,
  sheenColor: '#ffffff',
  transmission: 1.0,   // 原站 scene=1.0：全透射才能透出内层蓝球 + 虹彩炫光；环境已换彩色光斑，不会再偏灰白
  thickness: 0.3,
  specularIntensity: 0.4237,
  clearcoat: 0,
  envIntensity: 5.0,   // 原站 environment.intensity=5 —— 球整体明亮的关键
  normalRepeat: 1.5,
  // 动画：GLB 内嵌 clip 时长 10.42s，原站 speed=0.2
  animSpeed: 0.2,
  // 相机 TILT：maxRotation 0.5° = 0.0087266 rad, easing 0.6s
  tiltMax: 0.5,      // 度
  tiltEase: 0.6,     // 秒
  bloom: 0.12,
  exposure: 1.05,
  wireframe: false,
  leftLight: 0.15   // 左侧强光强度（模拟原站 Spotlight Final 打在球左前上方）；降低避免整球泛白冲掉炫彩
};
// 共享 uniform，让 GUI 能实时改左侧光强
const leftLightUniform = { value: ORIGINAL.leftLight };

// ---------- 渲染器 ----------
const originalCanvas = document.getElementById('atmosphere');
const canvas = originalCanvas.cloneNode();
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const api = { ok: false, error: null, render: renderPose };
window.Hero3D = api;

try {
  setupScene();
} catch (error) {
  api.error = error;
}

function renderPose(pose) {
  scenePose = pose;
}

let scenePose;

function setupScene() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias:true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = ORIGINAL.exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;


  const scene = new THREE.Scene();
  // 原站场景 background = #a6c9ff（淡蓝）
  scene.background = new THREE.Color('#a6c9ff');
  // 原站 environment.intensity = 5（全局环境强度，会叠加到所有材质上）
  scene.environmentIntensity = 5.0;
  // 长焦压缩视角（原站 fov 15），加载模型后自动对准球心与大小
  const camera = new THREE.PerspectiveCamera(15, innerWidth/innerHeight, 0.1, 1000);
  camera.position.set(0, 0, 20);
  camera.lookAt(0, 0, 0);
  const cameraBaseRot = { x:camera.rotation.x, y:camera.rotation.y };

  // ---------- 程序化浅色环境（保底，确保透射/虹彩始终有光可反射） ----------
  function makeStudioEnv() {
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 512;
    const ctx = c.getContext('2d');
    // 明亮底：白 → 浅蓝。关键是环境里要有彩色光斑 —— 虹彩/炫彩靠反射环境里的彩色才显现
    const g = ctx.createLinearGradient(0,0,0,512);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, '#eef3ff'); g.addColorStop(1, '#d6e2f7');
    ctx.fillStyle = g; ctx.fillRect(0,0,1024,512);
    const blob=(x,y,r,col)=>{const rg=ctx.createRadialGradient(x,y,0,x,y,r);rg.addColorStop(0,col);rg.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=rg;ctx.fillRect(x-r,y-r,r*2,r*2);};
    // 左侧大柔白光（原站 Spotlight Final 打光）+ 右侧蓝紫粉彩色光斑 → 球体右侧的炫彩来源
    blob(190,150,460,'#ffffff');
    blob(720,240,300,'#bcd4ff');   // 右蓝
    blob(850,380,240,'#d8c6ff');   // 右紫粉
    blob(640,440,220,'#c9e6ff');   // 下方冷蓝
    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(makeStudioEnv()).texture;
  // ---------- 背景：原站实测 #dde5f0 浅蓝 + 会不断变形的虚化白带 ----------
  // 关键：OutputPass 会对整个画面做 ACES 色调映射，直接写 #dde5f0 会被压成中性灰。
  // 这里做 ACES 数值反解，把目标色号转成「经过 ACES + sRGB 编码后正好等于目标色」的线性输入。
  const ACES_IN  = [0.59719,0.07600,0.02840, 0.35458,0.90834,0.13383, 0.04823,0.01566,0.83777];
  const ACES_OUT = [1.60475,-0.10208,-0.00327, -0.53108,1.10813,-0.07276, -0.07367,-0.00605,1.07602];
  function acesMul(v, m){
    return [ m[0]*v[0]+m[3]*v[1]+m[6]*v[2],
             m[1]*v[0]+m[4]*v[1]+m[7]*v[2],
             m[2]*v[0]+m[5]*v[1]+m[8]*v[2] ];
  }
  function acesForward(c, exposure){
    let v = c.map(x => x * exposure / 0.6);
    v = acesMul(v, ACES_IN);
    v = v.map(x => (x*(x+0.0245786)-0.000090537) / (x*(0.983729*x+0.4329510)+0.238081));
    return acesMul(v, ACES_OUT).map(x => Math.min(1, Math.max(0, x)));
  }
  function hexToLinear(hex){
    const n = parseInt(hex.slice(1), 16);
    const f = v => { v/=255; return v<=0.04045 ? v/12.92 : Math.pow((v+0.055)/1.055, 2.4); };
    return [ f((n>>16)&255), f((n>>8)&255), f(n&255) ];
  }
  function acesInverse(hex, exposure){
    const target = hexToLinear(hex);
    const g = target.slice();
    for (let i=0; i<140; i++){
      const f = acesForward(g, exposure);
      for (let j=0; j<3; j++) g[j] = Math.max(0, g[j] + (target[j]-f[j]) * 0.55);
    }
    return new THREE.Vector3(g[0], g[1], g[2]);
  }
  const bgUniforms = {
    uTime: { value: 0 },
    uBgLo: { value: acesInverse('#d9e2ef', ORIGINAL.exposure) },
    uBgHi: { value: acesInverse('#dde5f0', ORIGINAL.exposure) },
    uBand: { value: acesInverse('#eef4fc', ORIGINAL.exposure) }
  };
  const bgMat = new THREE.ShaderMaterial({
    uniforms: bgUniforms,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    vertexShader: `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform vec3 uBgLo;
      uniform vec3 uBgHi;
      uniform vec3 uBand;
      // 弯曲的虚化光带：中心线随高度非线性弯曲，弯曲量自身随时间起伏 → 形状持续变化
      float band(vec2 uv, float base, float width, float speed, float phase){
        float t = uTime * speed + phase;
        // 斜向光带：坐标混入 y，形成从右上到左下的弧线
        float coord = uv.x + 0.30 * uv.y;
        float bend = (0.075 + 0.055 * sin(t * 0.63)) * sin(uv.y * 2.4 + t * 0.41);
        float center = base + bend + 0.035 * sin(t * 1.13 + phase);
        float w = width * (0.72 + 0.52 * sin(uv.y * 1.9 + t * 0.52)) * (1.0 + 0.24 * sin(t * 0.87));
        float d = coord - center;
        return exp(-(d * d) / (w * w) * 1.7);
      }
      void main(){
        vec2 uv = vUv;
        vec3 col = mix(uBgLo, uBgHi, smoothstep(0.0, 1.0, uv.y));
        float b1 = band(uv, 0.40, 0.115, 0.26, 0.0);
        float b2 = band(uv, 0.76, 0.075, 0.19, 2.3);
        float b = clamp(b1 + b2 * 0.55, 0.0, 1.0);
        col = mix(col, uBand, b * 0.72);
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  const BG_DIST = 2;
  const bgPlane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bgMat);
  bgPlane.position.set(0, 0, -BG_DIST);
  bgPlane.renderOrder = -1000;
  bgPlane.frustumCulled = false;
  function fitBgPlane() {
    const h = 2 * BG_DIST * Math.tan(camera.fov * Math.PI / 360);
    const w = h * camera.aspect;
    bgPlane.scale.set(w / 2, h / 2, 1);   // PlaneGeometry(2,2) 半尺寸为1
  }
  fitBgPlane();
  camera.add(bgPlane);
  scene.add(camera);
  // 主场景 background 兜底（实测原站色号）
  scene.background = new THREE.Color('#dde5f0');

  // ---------- 原站灯光：左上方强白聚光 + 蓝色补光 + 白色主光 ----------
  // scene-state: Spotlight Final intensity=17.77 从球的左前上方打光 → 球左侧那片强白光
  const keySpot = new THREE.SpotLight(0xffffff, 17.77, 0, 0.61, 0.31, 0.44);
  scene.add(keySpot);
  scene.add(keySpot.target);   // target 指向球心(原点)
  // 原站 Point Light #3d9dff 在球右下方 → 右侧冷蓝炫彩反光；适度恢复（原站 11.67）照亮右侧虹彩
  const bluePoint = new THREE.PointLight(0x3d9dff, 3.0, 27, 1.66);
  scene.add(bluePoint);
  // 原站 Light 白色 intensity=2.2
  const whiteLight = new THREE.DirectionalLight(0xffffff, 2.2);
  whiteLight.position.set(13, 2.5, -10);
  scene.add(whiteLight);
  scene.add(new THREE.AmbientLight(0xffffff, 0.5));

  // ---------- 法线贴图（原站 7748-normal.jpg, MirroredRepeat, repeat 1.5） ----------
  const normalTex = new THREE.TextureLoader().load(new URL('../assets/3d/water-normal.jpg', import.meta.url).href, t => {
    t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
    t.repeat.set(ORIGINAL.normalRepeat, ORIGINAL.normalRepeat);
    t.colorSpace = THREE.NoColorSpace;
    t.needsUpdate = true;
  });
  normalTex.wrapS = normalTex.wrapT = THREE.MirroredRepeatWrapping;
  normalTex.repeat.set(ORIGINAL.normalRepeat, ORIGINAL.normalRepeat);
  normalTex.colorSpace = THREE.NoColorSpace;

  // ---------- 加载原始水球 GLB ----------
  let mixer = null;
  let orbRoot = null;
  let defaultDistance = camera.position.z;
  let orbRadius = 1.0;   // 加载后填入，用于光标置于球之前 & 接触检测

  const loader = new GLTFLoader();
  loader.load(new URL('../assets/3d/waterworld.glb', import.meta.url).href, (gltf) => {
    orbRoot = gltf.scene;
    // 保留原站模型的相对缩放与姿态，但对球心重新居中，保证可见
    orbRoot.scale.setScalar(1.75787);
    orbRoot.rotation.set(-0.13111, 0.01901, -0.66086);
    scene.add(orbRoot);
    const box = new THREE.Box3().setFromObject(orbRoot);
    const center = box.getCenter(new THREE.Vector3());
    orbRoot.position.sub(center);   // 球心移到原点
    // 自动计算相机距离，让球占据画面约 82%
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z) / 2;
    orbRadius = radius;
    ballSphere.radius = radius;
    // 原站 Spotlight Final 相对球心的偏移约 (-3.13, 3.21, +2.74)，按比例放到球左前上方
    keySpot.position.set(-radius * 1.55, radius * 1.6, radius * 1.4);
    keySpot.target.position.set(0, 0, 0);
    // 原站蓝色点光在球右下方
    bluePoint.position.set(radius * 0.25, -radius * 1.7, radius * 1.2);
    const fovR = camera.fov * Math.PI / 180;
    const dist = radius / Math.tan(fovR / 2) / 0.82;
    defaultDistance = dist;
    camera.position.set(0, 0, dist);
    camera.lookAt(0, 0, 0);
    cameraBaseRot.x = camera.rotation.x;
    cameraBaseRot.y = camera.rotation.y;

    // 把球体主体换成原站 material_3 的那套透射冰晶参数
    gltf.scene.traverse((child) => {
      if (!child.isMesh) return;
      const m = child.material;
      if (!m) return;
      const nm = m.name || '';
      // material_3 是主体透射层；其余层保持原站设定（透明遮罩等）
      if (nm === 'material_3') {
        // 关键：GLB 自带 baseColorFactor=[0,0,0,0.25]（近黑半透明），会压暗球。
        // 必须按原站 scene-state 的 material_3 全量覆盖，尤其 opacity/transparent/color。
        m.color.set(ORIGINAL.color);
        m.opacity = 1.0;              // 原站 opacity:1
        m.transparent = false;        // 原站 transparent:false
        m.alphaTest = 0;
        m.side = THREE.FrontSide;     // 原站 side:FRONT
        m.metalness = ORIGINAL.metalness;
        m.roughness = ORIGINAL.roughness;
        m.ior = ORIGINAL.ior;
        m.reflectivity = ORIGINAL.reflectivity;
        m.iridescence = ORIGINAL.iridescence;
        m.iridescenceIOR = ORIGINAL.iridescenceIOR;
        m.sheen = ORIGINAL.sheen;
        m.sheenRoughness = ORIGINAL.sheenRoughness;
        m.sheenColor.set(ORIGINAL.sheenColor);
        m.transmission = ORIGINAL.transmission;
        m.thickness = ORIGINAL.thickness;
        m.specularIntensity = ORIGINAL.specularIntensity;
        m.specularColor.set('#ffffff');
        m.clearcoat = ORIGINAL.clearcoat;
        m.emissive.set('#000000');
        m.envMapIntensity = 1.0;   // 原站材质无此字段(默认1)；亮度由 scene.environmentIntensity=5 全局提供
        m.normalMap = normalTex;
        m.normalScale = new THREE.Vector2(1.5, 1.5);
        // 左侧强光：在最终出射光上叠一个「左亮右暗」渐变，模拟原站左前上方的强白光。
        // 用加法加到 emissive，强度受 ORIGINAL.leftLight 控制，可在面板实时调。
        m.onBeforeCompile = (sh) => {
          sh.uniforms.uLeftLight = leftLightUniform;
          sh.vertexShader = sh.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vLP;')
            .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvLP = (modelMatrix * vec4(transformed,1.0)).xyz;');
          sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vLP;\nuniform float uLeftLight;')
            .replace('#include <emissivemap_fragment>',
              '#include <emissivemap_fragment>\nfloat lf = smoothstep(1.0, -0.6, vLP.x / 2.6);\ntotalEmissiveRadiance += vec3(0.95,0.97,1.0) * lf * uLeftLight;');
        };
        m.needsUpdate = true;
      } else if (nm === 'material' || nm === 'material_1') {
        // 原站这两层 opacity:0 / transparent:true —— 完全透明，只留微弱高光
        m.opacity = 0;
        m.transparent = true;
        m.color.set('#ffffff');
        m.envMapIntensity = 1.0;   // 原站材质无此字段(默认1)；亮度由 scene.environmentIntensity=5 全局提供
        m.needsUpdate = true;
      } else if (nm === 'material_2') {
        // 原站 material_2：白色 + 蓝色自发光，opacity:1，是不透明内层
        m.opacity = 1;
        m.transparent = false;
        m.color.set('#ffffff');
        m.emissive.set('#005597');
        m.emissiveIntensity = 1.0;
        m.metalness = 0.3537;
        m.roughness = 0;
        m.envMapIntensity = 1.0;   // 原站材质无此字段(默认1)；亮度由 scene.environmentIntensity=5 全局提供
        m.needsUpdate = true;
      }
    });

    // 播放 GLB 内嵌动画（这就是原站表面流动的规律）
    if (gltf.animations && gltf.animations.length) {
      mixer = new THREE.AnimationMixer(orbRoot);
      const action = mixer.clipAction(gltf.animations[0]);
      action.timeScale = ORIGINAL.animSpeed;
      action.play();
    }

    if (window.__heroTaken) {
      renderer.dispose();
      return;
    }
    window.__heroTaken = true;
    originalCanvas.replaceWith(canvas);
    document.body.classList.add('has-orb-scene');
    api.ok = true;
    animate();
  }, undefined, (error) => {
    api.error = error;
    renderer.dispose();
  });

  // ---------- 后期 ----------
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  // 阈值抬高：背景线性亮度约 1.0，避免整片背景被泛光洗白；白带和球的高光仍会发光
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth,innerHeight), ORIGINAL.bloom, 0.45, 1.3);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  // ---------- 原站自定义光标：深蓝透射玻璃小球 ----------
  // 光标专用环境：深灰底 + 两处白色亮斑 → 金属球上形成清晰白色高光点
  function makeCursorEnv() {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 256;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0,0,0,256);
    g.addColorStop(0, '#93a4c4'); g.addColorStop(0.5, '#4a5872'); g.addColorStop(1, '#1e2740');
    ctx.fillStyle = g; ctx.fillRect(0,0,512,256);
    const blob=(x,y,r,a)=>{const rg=ctx.createRadialGradient(x,y,0,x,y,r);rg.addColorStop(0,'rgba(255,255,255,'+a+')');rg.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=rg;ctx.fillRect(x-r,y-r,r*2,r*2);};
    blob(150,72,100,1.0);   // 主高光（放大，原站光标是一颗大白色高光点）
    blob(150,72,52,0.9);    // 主高光核心，叠出更亮的白斑
    blob(360,95,38,0.9);    // 次高光
    blob(260,200,50,0.5);   // 底部反光
    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  const cursorEnv = pmrem.fromEquirectangular(makeCursorEnv()).texture;
  // scene-state: Cursor = SPHERE(radius 1, scale 0.1), 截图是高反光金属蓝球
  const cursorMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#0b4fa8'),   // 截图中是偏亮的饱和蓝
    metalness: 0.85,                     // 金属光泽（截图是高反光金属球，不是透射玻璃）
    roughness: 0.015,
    ior: 1.5,
    clearcoat: 1.0,
    clearcoatRoughness: 0.0,
    envMap: cursorEnv,
    envMapIntensity: 2.0,                // 环境反射 → 白色高光斑
    transparent: false
  });
  const cursorBall = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), cursorMat);
  cursorBall.scale.setScalar(0.1);
  cursorBall.renderOrder = 999;
  cursorBall.frustumCulled = false;
  cursorBall.visible = false;
  scene.add(cursorBall);

  // ---------- 光标接触大球时的反光：点光源 + 接触点亮斑 ----------
  // 放在球前方、跟随鼠标；射线命中球体时点亮，让球面在接触处产生对应高光
  const contactLight = new THREE.PointLight(0xbfe9ff, 0, 8, 2);
  scene.add(contactLight);
  function makeContactGlow(){
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64,64,0,64,64,64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.16, 'rgba(205,240,255,0.85)');
    g.addColorStop(0.45, 'rgba(120,200,255,0.22)');
    g.addColorStop(1, 'rgba(120,200,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0,0,128,128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  const contactGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeContactGlow(), transparent:true, blending:THREE.AdditiveBlending,
    depthTest:false, depthWrite:false, toneMapped:false
  }));
  contactGlow.scale.setScalar(0.32);
  contactGlow.renderOrder = 998;
  contactGlow.visible = false;
  scene.add(contactGlow);
  const ballSphere = new THREE.Sphere(new THREE.Vector3(0,0,0), orbRadius);
  const contactPoint = new THREE.Vector3();
  const contactNormal = new THREE.Vector3();
  let cursorVisible = true; // 光标球常驻，不依赖鼠标是否移动过
  // 初始位置放在左上，未移动鼠标时也能看到
  const pointer = { x: -0.62, y: 0.58 };
  const tilt = { x: 0, y: 0 };
  const ndc = new THREE.Vector2(pointer.x, pointer.y);
  const raycaster = new THREE.Raycaster();
  // 光标所在平面：朝向相机、位于球前方一点
  const cursorPlane = new THREE.Plane();
  const cursorHit = new THREE.Vector3();

  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    pointer.x = (e.clientX / innerWidth) * 2 - 1;
    pointer.y = -(e.clientY / innerHeight) * 2 + 1;
    ndc.set(pointer.x, pointer.y);
    cursorVisible = true;
  });
  function hideCursor() {
    cursorVisible = false;
    cursorBall.visible = false;
    document.body.classList.remove('has-orb-cursor');
  }

  document.documentElement.addEventListener('pointerleave', hideCursor);
  addEventListener('blur', hideCursor);

  // ---------- 循环 ----------
  const clock = new THREE.Clock();
  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.1);
    const pose = scenePose;
    cursorBall.visible = false; // 光标改用固定尺寸的 DOM 球，由 main.js 控制

    // 无论是否滚出首屏，都持续渲染：背景飘带流动 + 光标球常驻
    // 大球透明度由 pose.alpha 控制，滚出首屏后隐藏
    if (orbRoot) orbRoot.visible = !!(pose && pose.alpha > 0.01);
    if (contactLight) contactLight.intensity = 0;
    if (contactGlow) contactGlow.visible = false;

    const motionDt = reduceMotion.matches ? 0 : dt;
    if (mixer && orbRoot && orbRoot.visible) mixer.update(motionDt);

    if (pose && pose.alpha > 0.01) {
      const halfFov = Math.tan(camera.fov * Math.PI / 360);
      const distance = THREE.MathUtils.lerp(defaultDistance, orbRadius * innerHeight / (2 * Math.max(pose.r, 2) * halfFov), pose.scrollBlend);
      const worldPerPixel = 2 * distance * halfFov / innerHeight;
      camera.position.set(
        (innerWidth / 2 - pose.cx) * worldPerPixel * pose.scrollBlend,
        (pose.cy - innerHeight / 2) * worldPerPixel * pose.scrollBlend,
        distance
      );
    }
    // 背景白色光带随时间持续变形/移动
    bgUniforms.uTime.value += motionDt;

    // TILT：指数缓动逼近目标，maxRotation 换算为弧度
    const maxR = reduceMotion.matches ? 0 : ORIGINAL.tiltMax * Math.PI / 180;
    const targetX = cameraBaseRot.x - pointer.y * maxR;
    const targetY = cameraBaseRot.y - pointer.x * maxR;
    const k = 1 - Math.exp(-dt / Math.max(0.001, ORIGINAL.tiltEase / 3));
    tilt.x += (targetX - tilt.x) * k;
    tilt.y += (targetY - tilt.y) * k;
    camera.rotation.x = tilt.x;
    camera.rotation.y = tilt.y;

    composer.render();
  }

  addEventListener('resize', () => {
    if (api.error) return;
    camera.aspect = innerWidth/innerHeight;
    camera.updateProjectionMatrix();
    fitBgPlane();
    renderer.setSize(innerWidth,innerHeight);
    composer.setSize(innerWidth,innerHeight);
  });
}
