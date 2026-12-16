// ============================================================================
// 建筑级浮空微缩群岛 Three.js 场景引擎
// 低饱和哑光建筑沙盘质感 · 昼夜平滑过渡 · 阻尼推镜 · WebGL 挂起省显存机制
// ============================================================================

(function () {
const THREE = window.THREE;
const OrbitControls = THREE.OrbitControls;
const EffectComposer = THREE.EffectComposer;
const RenderPass = THREE.RenderPass;
const UnrealBloomPass = THREE.UnrealBloomPass;
const OutputPass = THREE.OutputPass;

// 统一哑光粘土/石膏与精细金属材质工厂（Tactile Matte Diorama 质感规范）
function createMatteMaterial(color, extra = {}) {
  return new THREE.MeshStandardMaterial(
    Object.assign(
      {
        color,
        roughness: 0.87,
        metalness: 0.04
      },
      extra
    )
  );
}

function createMetalMaterial(color, extra = {}) {
  return new THREE.MeshStandardMaterial(
    Object.assign(
      {
        color,
        roughness: 0.32,
        metalness: 0.85
      },
      extra
    )
  );
}

// 确定性伪随机生成器（Mulberry32），确保每座浮岛岩石切面自然独特且每次刷新固定不变
function createSeededRandom(seed = 1) {
  let a = seed >>> 0;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const OVERVIEW_POS = new THREE.Vector3(5.6, 22.8, 35.6);
const OVERVIEW_TARGET = new THREE.Vector3(0.1, -0.35, 0.6);

class ArchipelagoWorld {
  constructor({ container, islands, onSelectIsland, onMarkersUpdate }) {
    this.container = container;
    this.islandsData = islands;
    this.onSelectIsland = onSelectIsland;
    this.onMarkersUpdate = onMarkersUpdate;

    this.isMobile = window.matchMedia("(max-width: 860px)").matches;
    this.userPaused = false;
    this.docHidden = typeof document !== "undefined" ? document.hidden : false;
    this.paused = this.userPaused || this.docHidden;
    this.rafId = null;
    this.clock = new THREE.Clock();
    this.elapsed = 0;
    this._frameCount = 0;
    this._lastFrameMs = 0;
    this._activeUntil = performance.now() + 3000;
    this._pointerDirty = false;
    this._tmpVecA = new THREE.Vector3();
    this._tmpVecB = new THREE.Vector3();
    this._tmpVecC = new THREE.Vector3();
    this._tmpNightRouteCol = new THREE.Color(0xfff2d6);

    // 昼夜插值：0 = 白昼, 1 = 星夜
    this.themeTarget = 0;
    this.themeMix = 0;

    this.islandEntries = new Map();
    this.islandRoutes = new Map();
    this.pickables = [];
    this.nightLights = [];
    this.nightEmissives = [];
    this.hoveredId = null;
    this.activeIslandId = null;

    // 相机飞行动画状态
    this.flight = null;

    this._initScene();
    this._initLights();
    this._initEnvironment();
    this._buildAllIslands();
    this._bindEvents();
    this.start();
  }

  _initScene() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;

    this.scene = new THREE.Scene();
    this.scene.background = null; // 严禁纯色覆盖渐变 SkyDome
    this.fog = new THREE.FogExp2(0xf4e3cf, 0.0034); // 极低密度空气雾，仅作用于极远处，绝不洗灰前景岛屿
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(37, w / h, 0.5, 260);
    if (this.isMobile) {
      this.camera.position.set(4.2, 26.5, 42.5);
    } else {
      this.camera.position.copy(OVERVIEW_POS);
    }

    const dpr = Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.25 : 1.5);
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
      alpha: false
    });
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.container.appendChild(this.renderer.domElement);

    // 星夜模式按需启用自发光泛光后处理（白昼直接走原生 MSAA 渲染，省去 13 轮全屏离屏 FBO 开销）
    const composerDpr = Math.min(dpr, 1.15);
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(composerDpr);
    this.composer.setSize(w, h);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.round(w * 0.75)), Math.max(1, Math.round(h * 0.75))),
      0.0,
      0.5,
      1.08
    );
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(OVERVIEW_TARGET);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.rotateSpeed = 0.65;
    this.controls.panSpeed = 0.65;
    this.controls.zoomSpeed = 0.8;
    this.controls.minDistance = 6.5;
    this.controls.maxDistance = 54;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minPolarAngle = Math.PI * 0.12;

    // 用户手动拖拽或滚轮时立即接管相机，中断自动推镜不抢控制权
    this.controls.addEventListener("start", () => {
      this.flight = null;
      this._markActive(2600);
    });
    this.controls.addEventListener("change", () => {
      this._markActive(1800);
    });
  }

  _initLights() {
    // 零 AmbientLight，仅保留适度冷暖对比的 HemisphereLight，杜绝背光面被洗白发平
    this.hemiLight = new THREE.HemisphereLight(0xcbe3ff, 0xc2a384, 0.56);
    this.scene.add(this.hemiLight);

    // 强暖金阳光主平行光（#FFE8C2, intensity 2.85）+ 紧致阴影相机包围盒，投出清晰柔和暖光斜影
    this.dirLight = new THREE.DirectionalLight(0xffe8c2, 2.85);
    this.dirLight.position.set(21, 23, 16);
    this.dirLight.castShadow = true;
    const mapSize = 1024;
    this.dirLight.shadow.mapSize.set(mapSize, mapSize);
    this.dirLight.shadow.camera.near = 6;
    this.dirLight.shadow.camera.far = 66;
    this.dirLight.shadow.camera.left = -21;
    this.dirLight.shadow.camera.right = 21;
    this.dirLight.shadow.camera.top = 19;
    this.dirLight.shadow.camera.bottom = -19;
    this.dirLight.shadow.bias = -0.00025;
    this.dirLight.shadow.normalBias = 0.016;
    this.scene.add(this.dirLight);

    // 斜后方弱冷色轮廓光（#B8D8FF）勾勒建筑与岩石剪影
    this.rimLight = new THREE.DirectionalLight(0xb8d8ff, 0.42);
    this.rimLight.position.set(-19, 12, -18);
    this.scene.add(this.rimLight);
  }

  _initEnvironment() {
    // 1. 无雾遮挡晨光渐变天穹（顶部清透浅天蓝 #BFD9F2 -> 中部奶油白 #F5ECDF -> 地平线蜜桃杏 #F3DEC9）
    const skyGeo = new THREE.SphereGeometry(155, 36, 28);
    this.skyColors = {
      dayTop: new THREE.Color(0xbfd9f2),
      dayHorizon: new THREE.Color(0xf5ecdf),
      dayBottom: new THREE.Color(0xf3dec9),
      nightTop: new THREE.Color(0x0b1324),
      nightHorizon: new THREE.Color(0x1b2b4a),
      nightBottom: new THREE.Color(0x131c33),
      dayFog: new THREE.Color(0xf3e2ce),
      nightFog: new THREE.Color(0x15223a),
      daySun: new THREE.Color(0xffe8c2),
      nightMoon: new THREE.Color(0x89b0ff),
      dayHemiSky: new THREE.Color(0xcbe3ff),
      dayHemiGnd: new THREE.Color(0xc2a384),
      nightHemiSky: new THREE.Color(0x273e6b),
      nightHemiGnd: new THREE.Color(0x101522)
    };
    this.skyUniforms = {
      uTopColor: { value: this.skyColors.dayTop.clone() },
      uHorizonColor: { value: this.skyColors.dayHorizon.clone() },
      uBottomColor: { value: this.skyColors.dayBottom.clone() }
    };
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec4 vClipPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vClipPos = projectionMatrix * viewMatrix * wp;
          gl_Position = vClipPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uBottomColor;
        varying vec4 vClipPos;
        void main() {
          // 在片元着色器中做透视除法（0 = 屏幕底边, 0.5 = 屏幕中心, 1 = 屏幕顶边），杜绝顶点 w<=0 插值畸变
          float sy = clamp((vClipPos.y / vClipPos.w) * 0.5 + 0.5, 0.0, 1.0);
          vec3 col = mix(uBottomColor, uHorizonColor, smoothstep(0.05, 0.54, sy));
          col = mix(col, uTopColor, smoothstep(0.50, 0.98, sy));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    });
    this.scene.add(new THREE.Mesh(skyGeo, skyMat));

    // 2. 清晰克制的暖白发光虚线椭圆轨道环
    this.orbitRings = new THREE.Group();
    this.orbitColorDay = new THREE.Color(0xd9b98e);
    this.orbitColorNight = new THREE.Color(0x9ec4ff);
    this.baseOrbitMat = new THREE.LineDashedMaterial({
      color: 0xfff9ee,
      dashSize: 0.65,
      gapSize: 0.42,
      transparent: true,
      opacity: 0.68
    });
    for (const [rx, rz] of [
      [8.2, 6.8],
      [14.2, 12.4],
      [19.6, 17.0]
    ]) {
      const pts = [];
      const segs = 140;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * rx, 0, Math.sin(a) * rz));
      }
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const dashedLoop = new THREE.Line(lineGeo, this.baseOrbitMat);
      dashedLoop.computeLineDistances();
      this.orbitRings.add(dashedLoop);
    }
    this.orbitRings.position.y = -0.35;
    this.scene.add(this.orbitRings);

    // 3. 空中生命力元素：3 只色彩柔和的低模热气球 + 1 艘沿外圈巡航的迷你低模小飞艇
    this._initAerialLife();

    // 4. 双层云系统（彻底杜绝半透明球体叠加灰圈伪影）
    this.sculptClouds = [];
    this.featherMists = [];
    const randCloud = createSeededRandom(919);

    // 4A. 中前景立体不透明低模雕塑云（10 朵：transparent: false, flatShading: true, #FFFBF4）
    this.sculptCloudMat = new THREE.MeshStandardMaterial({
      color: 0xfaf5ec,
      emissive: new THREE.Color(0x000000),
      roughness: 0.93,
      metalness: 0.0,
      flatShading: true,
      transparent: false
    });
    this.sculptCloudDayCol = new THREE.Color(0xfaf5ec);
    this.sculptCloudNightCol = new THREE.Color(0x364d78);
    this.sculptCloudNightEm = new THREE.Color(0x182744);

    const buildOpaqueSculptCloud = (scale) => {
      const cg = new THREE.Group();
      const lobes = [
        [0, 0.08, 0, 1.15, 0.72, 0.88],
        [-0.86, -0.06, 0.1, 0.82, 0.58, 0.74],
        [0.88, -0.05, -0.06, 0.85, 0.6, 0.76],
        [0.32, 0.28, 0.14, 0.72, 0.62, 0.68],
        [-0.36, 0.22, -0.12, 0.68, 0.56, 0.64]
      ];
      lobes.forEach(([lx, ly, lz, sx, sy, sz]) => {
        const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(scale, 1), this.sculptCloudMat);
        puff.position.set(lx * scale, ly * scale, lz * scale);
        puff.scale.set(sx, sy, sz);
        puff.receiveShadow = false; // 避免上方浮岛把云朵投成灰黑块，保持云顶暖白、云底浅天蓝的纯净折纸感
        puff.castShadow = false;
        cg.add(puff);
      });
      return cg;
    };

    const sculptCoords = [
      [-21.5, 1.8, -11.5, 1.12],
      [21.8, 2.4, -10.8, 1.18],
      [-20.5, -1.6, 12.2, 1.05],
      [20.2, -1.2, 12.8, 1.1],
      [-1.5, 2.9, -19.8, 1.26],
      [11.5, -3.8, -17.5, 0.96],
      [-12.8, -4.2, -16.2, 0.98],
      [17.5, -3.6, 2.5, 0.92],
      [-18.2, -3.5, 1.8, 0.94],
      [5.5, -4.5, 17.2, 1.02]
    ];
    sculptCoords.forEach(([cx, cy, cz, cs], idx) => {
      const mesh = buildOpaqueSculptCloud(cs);
      mesh.position.set(cx, cy, cz);
      mesh.rotation.y = (randCloud() - 0.5) * 0.6;
      this.scene.add(mesh);
      this.sculptClouds.push({
        mesh,
        baseX: cx,
        baseY: cy,
        baseScale: 1.0,
        speed: 0.22 + (idx % 4) * 0.06,
        span: 32,
        phase: idx * 1.1
      });
    });

    // 4B. 远景底层超大羽化薄云海（纯白高斯径向渐变 CanvasTexture 平面，极低透明度 0.22，零硬边）
    const mistCanvas = document.createElement("canvas");
    mistCanvas.width = 256;
    mistCanvas.height = 256;
    const mctx = mistCanvas.getContext("2d");
    const mg = mctx.createRadialGradient(128, 128, 4, 128, 128, 124);
    mg.addColorStop(0.0, "rgba(255, 253, 248, 1.0)");
    mg.addColorStop(0.38, "rgba(255, 251, 244, 0.52)");
    mg.addColorStop(0.72, "rgba(255, 248, 238, 0.14)");
    mg.addColorStop(1.0, "rgba(255, 248, 238, 0.0)");
    mctx.fillStyle = mg;
    mctx.fillRect(0, 0, 256, 256);
    const mistTex = new THREE.CanvasTexture(mistCanvas);
    mistTex.colorSpace = THREE.SRGBColorSpace;

    for (let i = 0; i < 8; i++) {
      const mMat = new THREE.MeshBasicMaterial({
        map: mistTex,
        color: 0xe8dfd3, // 亮度严格控制在 Bloom 阈值 0.82 以下，杜绝云雾层误触发全屏泛光洗白岛屿！
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        fog: false
      });
      const w = 22 + randCloud() * 10;
      const d = 14 + randCloud() * 8;
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mMat);
      plane.rotation.x = -Math.PI / 2;
      const mx = -32 + (i / 8) * 64;
      const my = -13.5 - randCloud() * 4.5;
      const mz = -22 + randCloud() * 40;
      plane.position.set(mx, my, mz);
      this.scene.add(plane);
      this.featherMists.push({
        mesh: plane,
        mat: mMat,
        baseOpacity: 0.12 + randCloud() * 0.07,
        speed: 0.28 + randCloud() * 0.16,
        span: 38
      });
    }

    // 5. 群岛空间漂浮微粒（180 颗）
    this._initAmbientMotes();

    // 6. 星夜高空微星粒子
    const starCount = 260;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.16 + Math.random() * 0.84);
      const r = 95 + Math.random() * 25;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    this.starMat = new THREE.PointsMaterial({
      color: 0xe8eefc,
      size: 0.42,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    this.scene.add(new THREE.Points(starGeo, this.starMat));
  }

  // 程序化径向柔光粒子贴图
  _getSoftDotTexture() {
    if (this._dotTex) return this._dotTex;
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, "rgba(255, 255, 255, 1.0)");
    g.addColorStop(0.38, "rgba(255, 248, 225, 0.65)");
    g.addColorStop(1, "rgba(255, 245, 215, 0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    this._dotTex = new THREE.CanvasTexture(c);
    this._dotTex.colorSpace = THREE.SRGBColorSpace;
    return this._dotTex;
  }

  // 3 只色彩柔和的低模热气球 + 1 艘沿外圈极慢速巡航的迷你低模小飞艇
  _initAerialLife() {
    this.balloons = [];
    const creamCloth = createMatteMaterial(0xfff9f0, { roughness: 0.88, flatShading: true });
    const basketMat = createMatteMaterial(0x8c5e3c, { roughness: 0.9, flatShading: true });
    const burnerGlow = new THREE.MeshStandardMaterial({
      color: 0xffe4a0,
      emissive: new THREE.Color(0xff9e3d),
      emissiveIntensity: 1.5,
      roughness: 0.3
    });
    this._registerNightGlow(burnerGlow, 1.1, 2.4);

    const balloonConfigs = [
      { pos: [-16.8, 5.8, -11.2], scale: 0.72, color: 0xf28b73, phase: 0.2 },
      { pos: [17.4, 6.4, -10.4], scale: 0.64, color: 0x7ec8b8, phase: 2.1 },
      { pos: [15.8, 4.5, 2.2], scale: 0.56, color: 0xf0be63, phase: 4.0 }
    ];

    balloonConfigs.forEach((cfg) => {
      const bg = new THREE.Group();
      const accentMat = createMatteMaterial(cfg.color, { roughness: 0.86, flatShading: true });

      // 双色切面气囊主体 + 腰带环
      const envMain = new THREE.Mesh(new THREE.IcosahedronGeometry(0.68, 1), accentMat);
      envMain.scale.set(0.95, 1.18, 0.95);
      envMain.position.y = 0.82;
      envMain.castShadow = true;

      const envBand = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.58, 0.28, 10), creamCloth);
      envBand.position.y = 0.78;

      const throat = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.16, 0.22, 8), creamCloth);
      throat.position.y = 0.14;

      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), burnerGlow);
      flame.position.y = 0.02;

      const basket = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.22), basketMat);
      basket.position.y = -0.22;

      bg.add(envMain, envBand, throat, flame, basket);
      bg.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
      bg.scale.setScalar(cfg.scale);
      this.scene.add(bg);
      this.balloons.push({ mesh: bg, baseY: cfg.pos[1], baseX: cfg.pos[0], phase: cfg.phase });
    });

    // 1 艘沿外圈椭圆航线极慢速巡航的迷你低模小飞艇（带暖光吊舱与微淡尾迹）
    const blimp = new THREE.Group();
    const hullMat = createMatteMaterial(0xfffaf0, { roughness: 0.84, flatShading: true });
    const finMat = createMatteMaterial(0xdf5a46, { roughness: 0.82, flatShading: true });
    const cabinGlow = new THREE.MeshStandardMaterial({
      color: 0xfff0c8,
      emissive: new THREE.Color(0xffb85c),
      emissiveIntensity: 1.45,
      roughness: 0.25
    });
    this._registerNightGlow(cabinGlow, 1.15, 2.3);

    const hull = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), hullMat);
    hull.scale.set(0.76, 0.76, 1.85);
    hull.castShadow = true;

    const bellyBand = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 10), finMat);
    bellyBand.rotation.x = Math.PI / 2;

    const gondola = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.44), cabinGlow);
    gondola.position.set(0, -0.34, 0.04);

    // 十字尾翼
    const finV = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.44, 0.34), finMat);
    finV.position.set(0, 0.05, -0.62);
    const finH = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.32), finMat);
    finH.position.set(0, 0.02, -0.62);

    blimp.add(hull, bellyBand, gondola, finV, finH);
    blimp.scale.setScalar(0.88);
    this.scene.add(blimp);

    const airshipCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0, 3.8, -15.8),
        new THREE.Vector3(15.6, 3.2, -9.2),
        new THREE.Vector3(17.2, 2.1, 4.6),
        new THREE.Vector3(7.4, 1.7, 13.8),
        new THREE.Vector3(-10.2, 1.9, 13.2),
        new THREE.Vector3(-17.4, 2.6, 2.4),
        new THREE.Vector3(-14.6, 3.5, -10.5)
      ],
      true
    );

    const trailSteps = 28;
    const trailPos = new Float32Array(trailSteps * 3);
    const trailCol = new Float32Array(trailSteps * 3);
    for (let i = 0; i < trailSteps; i++) {
      const fade = Math.pow(1 - i / (trailSteps - 1), 1.5);
      trailCol[i * 3] = 1.0 * fade;
      trailCol[i * 3 + 1] = 0.95 * fade;
      trailCol[i * 3 + 2] = 0.85 * fade;
    }
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPos, 3));
    trailGeo.setAttribute("color", new THREE.BufferAttribute(trailCol, 3));
    const trailMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.48,
      depthWrite: false
    });
    const trailLine = new THREE.Line(trailGeo, trailMat);
    trailLine.frustumCulled = false;
    this.scene.add(trailLine);

    this.airship = { mesh: blimp, curve: airshipCurve, speed: 0.013, trailGeo, trailMat, trailSteps };
  }

  // 200 颗空间空气浮尘 / 夜晚萤火粒子
  _initAmbientMotes() {
    const count = 200;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    this.moteSeeds = [];
    const rand = createSeededRandom(2027);

    for (let i = 0; i < count; i++) {
      const x = (rand() - 0.5) * 44;
      const y = -2.2 + rand() * 9.2;
      const z = (rand() - 0.5) * 38;
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;

      const isWarm = rand() > 0.32;
      this.moteSeeds.push({
        baseX: x,
        baseY: y,
        baseZ: z,
        phase: rand() * Math.PI * 2,
        speed: 0.35 + rand() * 0.45,
        isWarm
      });

      col[i * 3] = 1.0;
      col[i * 3 + 1] = isWarm ? 0.9 : 0.94;
      col[i * 3 + 2] = isWarm ? 0.68 : 1.0;
    }

    this.moteGeo = new THREE.BufferGeometry();
    this.moteGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.moteGeo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.moteMat = new THREE.PointsMaterial({
      map: this._getSoftDotTexture(),
      size: 0.24,
      vertexColors: true,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.scene.add(new THREE.Points(this.moteGeo, this.moteMat));
  }

  // 注册夜晚发光材质与点光源
  _registerNightGlow(material, dayIntensity, nightIntensity) {
    material.emissiveIntensity = dayIntensity;
    this.nightEmissives.push({ material, dayIntensity, nightIntensity });
  }

  _addNightLight(parent, color, maxIntensity, distance, pos, dayIntensity = 0) {
    const light = new THREE.PointLight(color, 0, distance, 1.7);
    light.visible = false;
    light.position.set(pos[0], pos[1], pos[2]);
    parent.add(light);
    this.nightLights.push({ light, dayIntensity, maxIntensity });
    return light;
  }

  // 程序化径向接触阴影（AO 圆片），彻底消除建筑与道具漂浮在台面上的塑料感
  _getContactShadowTexture() {
    if (this._aoTex) return this._aoTex;
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    g.addColorStop(0, "rgba(28, 22, 18, 0.44)");
    g.addColorStop(0.55, "rgba(28, 22, 18, 0.18)");
    g.addColorStop(1, "rgba(28, 22, 18, 0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    this._aoTex = new THREE.CanvasTexture(c);
    this._aoTex.colorSpace = THREE.SRGBColorSpace;
    return this._aoTex;
  }

  _addContactShadow(parent, x, y, z, rx = 1.2, rz = 1.2, opacity = 0.55) {
    const mat = new THREE.MeshBasicMaterial({
      map: this._getContactShadowTexture(),
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(rx * 2, rz * 2), mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(x, y + 0.008, z);
    parent.add(plane);
    return plane;
  }

  // 去圆锥化敦实多岩块底座（1 块宽厚扁平主切面岩 + 4 块偏心侧边附属切面岩块 + 微外扩厚草皮/暖石缘）
  createArchipelagoIslandBase(options = {}) {
    const {
      radius = 2.75,
      depthScale = 1.0,
      seed = 101,
      palette = { deck: 0xf4efe6, trim: 0xd6cab8, soil: 0xb29277, rock: 0x8d7d70 }
    } = options;

    const rand = createSeededRandom(seed);
    const group = new THREE.Group();
    const radialSegs = 12 + Math.floor(rand() * 3);

    const matDeck = createMatteMaterial(palette.deck, { roughness: 0.86, flatShading: true });
    const matTrim = createMatteMaterial(palette.trim, { roughness: 0.84, flatShading: true });
    const matSoil = createMatteMaterial(palette.soil, { roughness: 0.9, flatShading: true });
    const matRock = createMatteMaterial(palette.rock, { roughness: 0.92, flatShading: true });
    const matRockDark = createMatteMaterial(
      new THREE.Color(palette.rock).multiplyScalar(0.86),
      { roughness: 0.94, flatShading: true }
    );

    const ringProfile = [];
    for (let i = 0; i < radialSegs; i++) {
      ringProfile.push(0.94 + rand() * 0.13);
    }

    const perturbRing = (geo, topLock = false, jitter = 0.08) => {
      const pos = geo.attributes.position;
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const r = Math.hypot(v.x, v.z);
        if (r > 0.04) {
          const ang = Math.atan2(v.z, v.x);
          const idx = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * radialSegs) % radialSegs;
          const j = topLock && v.y > 0 ? 1.0 : 1.0 + (rand() - 0.5) * jitter;
          v.x *= ringProfile[idx] * j;
          v.z *= ringProfile[idx] * j;
        }
        pos.setXYZ(i, v.x, v.y, v.z);
      }
      geo.computeVertexNormals();
      return geo;
    };

    // 1. 微微外扩的有厚度草皮 / 暖石边缘层 + 顶层地表
    const lipGeo = perturbRing(
      new THREE.CylinderGeometry(radius * 1.045, radius * 1.015, 0.2, radialSegs, 1),
      true,
      0.04
    );
    const lipMesh = new THREE.Mesh(lipGeo, matTrim);
    lipMesh.position.y = -0.1;
    lipMesh.castShadow = true;
    lipMesh.receiveShadow = true;

    const deckGeo = perturbRing(
      new THREE.CylinderGeometry(radius * 1.02, radius * 1.03, 0.1, radialSegs, 1),
      true,
      0.03
    );
    const deckMesh = new THREE.Mesh(deckGeo, matDeck);
    deckMesh.position.y = -0.04;
    deckMesh.receiveShadow = true;
    deckMesh.castShadow = true;

    // 2. 暖陶土/岩层中层剖面
    const soilGeo = perturbRing(
      new THREE.CylinderGeometry(radius * 0.99, radius * 0.92, 0.24, radialSegs, 1),
      true,
      0.07
    );
    const soilMesh = new THREE.Mesh(soilGeo, matSoil);
    soilMesh.position.y = -0.28;
    soilMesh.castShadow = true;
    soilMesh.receiveShadow = true;

    // 3. 宽厚敦实的扁平切面主岩（彻底告别尖长甜筒：高度压缩至 0.52*radius，底面宽钝）
    const mainH = radius * 0.54 * depthScale;
    const mainRockGeo = new THREE.CylinderGeometry(radius * 0.9, radius * 0.36, mainH, radialSegs, 3);
    const rPos = mainRockGeo.attributes.position;
    const rv = new THREE.Vector3();
    const skewX = (rand() - 0.5) * radius * 0.22;
    const skewZ = (rand() - 0.5) * radius * 0.22;
    for (let i = 0; i < rPos.count; i++) {
      rv.fromBufferAttribute(rPos, i);
      const t = THREE.MathUtils.clamp((mainH * 0.5 - rv.y) / mainH, 0, 1);
      const rad = Math.hypot(rv.x, rv.z);
      if (rad > 0.02) {
        const ang = Math.atan2(rv.z, rv.x);
        const idx = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * radialSegs) % radialSegs;
        const n = t < 0.1 ? 1.0 : 0.88 + rand() * 0.28;
        const belly = 1.0 + Math.sin(t * Math.PI) * 0.16;
        rv.x = rv.x * ringProfile[idx] * n * belly + skewX * t;
        rv.z = rv.z * ringProfile[idx] * n * belly + skewZ * t;
        if (t > 0.15) rv.y += (rand() - 0.5) * 0.14 * mainH;
      } else {
        rv.y += (rand() - 0.5) * 0.12;
      }
      rPos.setXYZ(i, rv.x, rv.y, rv.z);
    }
    mainRockGeo.computeVertexNormals();
    const mainRock = new THREE.Mesh(mainRockGeo, matRock);
    mainRock.position.y = -0.38 - mainH * 0.5;
    mainRock.castShadow = true;
    mainRock.receiveShadow = true;

    group.add(lipMesh, deckMesh, soilMesh, mainRock);

    // 4. 4 块大小不一、位置偏心的侧边附属切面岩块（严格收于土层 y=-0.34 下方，绝不向上穿出地表！）
    const subCount = 4;
    for (let k = 0; k < subCount; k++) {
      const a = (k / subCount) * Math.PI * 2 + rand() * 0.85;
      const dist = radius * (0.46 + rand() * 0.22);
      const subR = radius * (0.34 + rand() * 0.16);
      const scaleY = 0.56 + rand() * 0.24;
      const subGeo = new THREE.DodecahedronGeometry(subR, 0);
      const subMesh = new THREE.Mesh(subGeo, k % 2 === 0 ? matRock : matRockDark);
      subMesh.scale.set(1.18 + rand() * 0.25, scaleY, 0.96 + rand() * 0.22);
      const safeY = -0.34 - subR * scaleY * 0.92 - rand() * (mainH * 0.22);
      subMesh.position.set(Math.cos(a) * dist, safeY, Math.sin(a) * dist);
      subMesh.rotation.set((rand() - 0.5) * 0.28, a + rand(), (rand() - 0.5) * 0.28);
      subMesh.castShadow = true;
      subMesh.receiveShadow = true;
      group.add(subMesh);
    }

    // 5. 2~3 块外围漂浮微缩伴生碎石
    const pebbleCount = 2 + Math.floor(rand() * 2);
    for (let p = 0; p < pebbleCount; p++) {
      const pAngle = rand() * Math.PI * 2;
      const pDist = radius * (1.02 + rand() * 0.28);
      const pSize = 0.12 + rand() * 0.13;
      const pebble = new THREE.Mesh(
        new THREE.DodecahedronGeometry(pSize, 0),
        p % 2 === 0 ? matRock : matSoil
      );
      pebble.scale.set(1.15, 0.68, 0.9);
      const basePy = -0.55 - rand() * (mainH * 0.55);
      pebble.position.set(Math.cos(pAngle) * pDist, basePy, Math.sin(pAngle) * pDist);
      pebble.castShadow = true;
      group.add(pebble);

      const phase = rand() * Math.PI * 2;
      const speed = 0.85 + rand() * 0.5;
      this.animators.push((t) => {
        pebble.position.y = basePy + Math.sin(t * speed + phase) * 0.09;
      });
    }

    return group;
  }

  _buildAllIslands() {
    this.animators = [];

    this.islandsData.forEach((isl, idx) => {
      const root = new THREE.Group();
      root.position.set(isl.pos[0], isl.pos[1], isl.pos[2]);

      const baseScale = isl.baseScale || (isl.id === "origin" ? 1.28 : isl.kind === "satellite" ? 0.84 : 1.0);
      const radius = 2.75 * baseScale;
      const plinth = this.createArchipelagoIslandBase({
        radius,
        depthScale: isl.rockDepth || 1.0,
        seed: isl.seed || (idx + 1) * 137,
        palette: isl.palette || { deck: 0xf4efe6, trim: 0xd6cab8, soil: 0xb29277, rock: 0x8d7d70 }
      });
      root.add(plinth);

      // 顶面全局柔和接触阴影（AO 基底）
      this._addContactShadow(root, 0, 0.01, 0, radius * 0.72, radius * 0.72, 0.42);

      // 根据岛屿 ID 构建对应的建筑级微缩模型
      const diorama = new THREE.Group();
      switch (isl.id) {
        case "origin":
          this._buildOriginPavilion(diorama);
          break;
        case "sakura":
          this._buildSakuraIsle(diorama);
          break;
        case "glass":
          this._buildGlassTerrarium(diorama);
          break;
        case "konbini":
          this._buildKonbiniCorner(diorama);
          break;
        case "linxun":
          this._buildLinxunSandbox(diorama);
          break;
        case "workshop":
          this._buildWorkshopAtelier(diorama);
          break;
        case "cinema":
          this._buildOpenAirCinema(diorama);
          break;
        case "lighthouse":
          this._buildLighthouseBeacon(diorama);
          break;
        default:
          this._buildSatellitePedestal(diorama, isl);
          break;
      }
      root.add(diorama);

      // 悬停/选中时的底座柔和聚焦双光环（Focus Halo Ring）
      const haloColor = new THREE.Color(isl.accent || "#e2b86b");
      const haloMat = new THREE.MeshBasicMaterial({
        color: haloColor,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const haloGroup = new THREE.Group();
      const haloOuter = new THREE.Mesh(new THREE.RingGeometry(radius * 1.06, radius * 1.15, 48), haloMat);
      haloOuter.rotation.x = -Math.PI / 2;
      const haloInner = new THREE.Mesh(new THREE.RingGeometry(radius * 0.94, radius * 0.97, 48), haloMat);
      haloInner.rotation.x = -Math.PI / 2;
      haloGroup.add(haloOuter, haloInner);
      haloGroup.position.y = -0.18;
      root.add(haloGroup);

      // 从中心主岛通往各外围岛屿的清晰克制暖白发光虚线 + 沿线微光航标节点
      let routeMat = null;
      if (isl.id !== "origin") {
        const originData = this.islandsData.find((x) => x.id === "origin") || { pos: [0, 1.35, -0.2] };
        const pStart = new THREE.Vector3(originData.pos[0], originData.pos[1] - 0.35, originData.pos[2]);
        const pEnd = new THREE.Vector3(isl.pos[0], isl.pos[1] - 0.35, isl.pos[2]);
        const pMid = pStart.clone().lerp(pEnd, 0.5);
        pMid.y -= 0.95;
        const curve = new THREE.QuadraticBezierCurve3(pStart, pMid, pEnd);
        const arcPts = curve.getPoints(40);
        const routeGeo = new THREE.BufferGeometry().setFromPoints(arcPts);
        routeMat = new THREE.LineDashedMaterial({
          color: 0xd9b584,
          dashSize: 0.48,
          gapSize: 0.3,
          transparent: true,
          opacity: 0.65
        });
        const routeLine = new THREE.Line(routeGeo, routeMat);
        routeLine.computeLineDistances();
        this.scene.add(routeLine);
        this.islandRoutes.set(isl.id, routeMat);

        // 航线上的 3 颗暖白发光微航标珠（白昼/夜晚均清晰可见且带轻微 Bloom）
        if (!this._routeNodeMat) {
          this._routeNodeMat = new THREE.MeshStandardMaterial({
            color: 0xfffaf0,
            emissive: new THREE.Color(0xffdfa0),
            emissiveIntensity: 1.35,
            roughness: 0.3
          });
          this._registerNightGlow(this._routeNodeMat, 1.25, 2.0);
        }
        for (const u of [0.28, 0.52, 0.76]) {
          const np = curve.getPoint(u);
          const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), this._routeNodeMat);
          pearl.position.copy(np);
          this.scene.add(pearl);
        }
      }

      // 隐形拾取包围球，保证点击手感精准顺畅
      const hitMesh = new THREE.Mesh(
        new THREE.SphereGeometry(radius * 1.08, 16, 12),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.position.y = 0.85;
      hitMesh.userData.islandId = isl.id;
      root.add(hitMesh);
      this.pickables.push(hitMesh);

      this.scene.add(root);
      this.islandEntries.set(isl.id, {
        data: isl,
        root,
        haloGroup,
        haloMat,
        routeMat,
        hoverMix: 0,
        baseY: isl.pos[1],
        phase: idx * 0.85,
        labelHeight: isl.id === "lighthouse" ? 4.4 : isl.id === "origin" ? 3.8 : 3.2
      });
    });
  }

  // 生成纵向柔化渐隐光束贴图（用于影院放映光束与灯塔双向体积探照灯束）
  _getBeamFadeTexture() {
    if (this._beamTex) return this._beamTex;
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 256;
    const ctx = c.getContext("2d");
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, "rgba(255, 236, 185, 0.0)");
    g.addColorStop(0.08, "rgba(255, 232, 170, 0.72)");
    g.addColorStop(0.55, "rgba(255, 220, 145, 0.28)");
    g.addColorStop(1, "rgba(255, 210, 130, 0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 256);
    this._beamTex = new THREE.CanvasTexture(c);
    this._beamTex.colorSpace = THREE.SRGBColorSpace;
    return this._beamTex;
  }

  // 01 云端序厅（1.42x 视觉中枢）：对称石柱廊 + 绿篱庭院 + 泛光碧蓝镜池 + 加粗暖香槟金星环 + 发光水晶与暖色小地灯
  _buildOriginPavilion(g) {
    const marbleMat = createMatteMaterial(0xfbf6ed, { roughness: 0.8 });
    const warmStoneMat = createMatteMaterial(0xeae0cf, { roughness: 0.85 });
    const hedgeMat = createMatteMaterial(0x7ab874, { roughness: 0.88, flatShading: true });
    const goldMat = createMetalMaterial(0xe5b968, { roughness: 0.26, metalness: 0.88 });

    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x6fd4ee,
      emissive: new THREE.Color(0x3eb6db),
      emissiveIntensity: 0.55,
      roughness: 0.16,
      metalness: 0.08
    });
    this._registerNightGlow(waterMat, 0.55, 1.35);

    const grandPlinth = new THREE.Mesh(new THREE.CylinderGeometry(3.38, 3.58, 0.16, 36), warmStoneMat);
    grandPlinth.position.y = 0.08;
    grandPlinth.receiveShadow = true;
    grandPlinth.castShadow = true;
    g.add(grandPlinth);

    for (let d = 0; d < 4; d++) {
      const a = (d / 4) * Math.PI * 2;
      const stairGrp = new THREE.Group();
      for (let s = 0; s < 3; s++) {
        const st = new THREE.Mesh(new THREE.BoxGeometry(1.05 - s * 0.1, 0.08, 0.3), marbleMat);
        st.position.set(0, 0.05 + s * 0.06, 3.45 - s * 0.2);
        st.castShadow = true;
        st.receiveShadow = true;
        stairGrp.add(st);
      }
      stairGrp.rotation.y = a;
      g.add(stairGrp);

      const ha = a + Math.PI / 4;
      for (const off of [-0.2, 0.2]) {
        const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 0), hedgeMat);
        bush.scale.set(1.3, 0.72, 1.0);
        bush.position.set(Math.cos(ha + off) * 3.12, 0.24, Math.sin(ha + off) * 3.12);
        bush.castShadow = true;
        g.add(bush);
      }
    }

    const poolRim = new THREE.Mesh(new THREE.TorusGeometry(2.56, 0.15, 12, 48), marbleMat);
    poolRim.rotation.x = Math.PI / 2;
    poolRim.position.y = 0.21;
    poolRim.castShadow = true;
    poolRim.receiveShadow = true;

    const pool = new THREE.Mesh(new THREE.CylinderGeometry(2.52, 2.52, 0.1, 40), waterMat);
    pool.position.y = 0.18;

    const centerAltar = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.42, 0.3, 32), marbleMat);
    centerAltar.position.y = 0.25;
    centerAltar.castShadow = true;
    centerAltar.receiveShadow = true;
    this._addContactShadow(g, 0, 0.22, 0, 1.6, 1.6, 0.42);
    g.add(poolRim, pool, centerAltar);

    const warmLampMat = new THREE.MeshStandardMaterial({
      color: 0xfff6dc,
      emissive: new THREE.Color(0xffbe5c),
      emissiveIntensity: 1.45,
      roughness: 0.2
    });
    this._registerNightGlow(warmLampMat, 1.35, 2.35);

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const cx = Math.cos(a) * 2.78;
      const cz = Math.sin(a) * 2.78;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.115, 1.28, 12), marbleMat);
      col.position.set(cx, 0.8, cz);
      col.castShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.28), warmStoneMat);
      cap.position.set(cx, 1.46, cz);
      cap.castShadow = true;

      const lx = Math.cos(a) * 2.18;
      const lz = Math.sin(a) * 2.18;
      const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.12, 8), goldMat);
      lampBase.position.set(lx, 0.24, lz);
      const lampOrb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 12), warmLampMat);
      lampOrb.position.set(lx, 0.34, lz);
      g.add(col, cap, lampBase, lampOrb);
    }

    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0xf0fcff,
      emissive: new THREE.Color(0x7be0ff),
      emissiveIntensity: 1.48,
      roughness: 0.15,
      metalness: 0.1,
      flatShading: true
    });
    this._registerNightGlow(crystalMat, 1.42, 2.35);

    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.72, 0), crystalMat);
    crystal.scale.set(0.78, 1.52, 0.78);
    crystal.position.y = 1.72;
    crystal.castShadow = true;

    const ringA = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.048, 14, 56), goldMat);
    ringA.position.y = 1.72;
    ringA.castShadow = true;
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(1.44, 0.036, 14, 56), goldMat);
    ringB.position.y = 1.72;
    ringB.castShadow = true;

    for (let k = 0; k < 4; k++) {
      const na = (k / 4) * Math.PI * 2;
      const nd = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 10), warmLampMat);
      nd.position.set(Math.cos(na) * 1.44, Math.sin(na) * 1.44, 0);
      ringB.add(nd);
    }

    g.add(crystal, ringA, ringB);
    this._addNightLight(g, 0x8ae4ff, 3.2, 12, [0, 1.8, 0], 0.85);

    this.animators.push((t) => {
      crystal.rotation.y = t * 0.42;
      crystal.position.y = 1.72 + Math.sin(t * 1.35) * 0.09;
      ringA.rotation.x = t * 0.34 + 0.52;
      ringA.rotation.y = t * 0.24;
      ringB.rotation.y = -t * 0.3;
      ringB.rotation.z = t * 0.22 + 0.78;
    });
  }

  // 02 樱花树下：饱满春草坡 + 木栅栏 + 曲折踏步石径 + 野餐垫木长椅 + 暖光石灯笼 + 11 簇丰满樱冠与落樱
  _buildSakuraIsle(g) {
    const grassHillMat = createMatteMaterial(0x84c77e, { roughness: 0.88, flatShading: true });
    const grassTuftMat = createMatteMaterial(0x69b065, { roughness: 0.88, flatShading: true });
    const stoneStepMat = createMatteMaterial(0xf0e7d8, { roughness: 0.84, flatShading: true });
    const barkMat = createMatteMaterial(0x5e3f30, { roughness: 0.9, flatShading: true });
    const fenceWoodMat = createMatteMaterial(0x9c6e49, { roughness: 0.84 });
    const matClothRed = createMatteMaterial(0xe57a7a, { roughness: 0.88 });
    const matClothCream = createMatteMaterial(0xfaf3e6, { roughness: 0.88 });

    const hill = new THREE.Mesh(new THREE.CylinderGeometry(2.45, 2.82, 0.28, 16), grassHillMat);
    hill.position.set(0, 0.13, 0);
    hill.receiveShadow = true;
    hill.castShadow = true;
    const knoll = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.95, 0.22, 14), grassHillMat);
    knoll.position.set(-0.35, 0.28, -0.25);
    knoll.receiveShadow = true;
    knoll.castShadow = true;
    g.add(hill, knoll);

    const buildFenceArc = (startAng, count, rad) => {
      const fg = new THREE.Group();
      for (let i = 0; i < count; i++) {
        const a = startAng + i * 0.22;
        const px = Math.cos(a) * rad;
        const pz = Math.sin(a) * rad;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.42, 0.07), fenceWoodMat);
        post.position.set(px, 0.44, pz);
        post.rotation.y = -a;
        post.castShadow = true;
        fg.add(post);
        if (i < count - 1) {
          const na = startAng + (i + 1) * 0.22;
          const mx = (px + Math.cos(na) * rad) * 0.5;
          const mz = (pz + Math.sin(na) * rad) * 0.5;
          for (const ry of [0.38, 0.54]) {
            const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.055, rad * 0.23), fenceWoodMat);
            rail.position.set(mx, ry, mz);
            rail.rotation.y = -(a + 0.11);
            rail.castShadow = true;
            fg.add(rail);
          }
        }
      }
      return fg;
    };
    g.add(buildFenceArc(2.35, 6, 2.32));
    g.add(buildFenceArc(-0.65, 5, 2.32));

    [
      [1.88, 1.45, 0.28],
      [1.52, 1.18, 0.25],
      [1.18, 0.92, 0.26],
      [0.85, 0.68, 0.24],
      [0.52, 0.48, 0.25],
      [0.18, 0.34, 0.23],
      [-0.14, 0.26, 0.24]
    ].forEach(([px, pz, r], idx) => {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.08, 0.06, 7), stoneStepMat);
      st.position.set(px, 0.28 + (idx > 4 ? 0.08 : 0), pz);
      st.rotation.y = idx * 0.6;
      st.receiveShadow = true;
      st.castShadow = true;
      g.add(st);
    });

    const picnicGrp = new THREE.Group();
    for (let ix = 0; ix < 2; ix++) {
      for (let iz = 0; iz < 2; iz++) {
        const tile = new THREE.Mesh(
          new THREE.BoxGeometry(0.34, 0.025, 0.34),
          (ix + iz) % 2 === 0 ? matClothRed : matClothCream
        );
        tile.position.set((ix - 0.5) * 0.34, 0.28, (iz - 0.5) * 0.34);
        tile.receiveShadow = true;
        picnicGrp.add(tile);
      }
    }
    picnicGrp.position.set(-1.18, 0.01, 1.05);
    picnicGrp.rotation.y = 0.35;
    g.add(picnicGrp);

    [
      [-1.75, 0.45],
      [1.65, -0.95],
      [-0.95, -1.68],
      [0.55, 1.82],
      [1.82, 0.35],
      [-1.55, -0.85]
    ].forEach(([tx, tz]) => {
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.18, 0), grassTuftMat);
      bush.scale.set(1.2, 0.75, 1.1);
      bush.position.set(tx, 0.34, tz);
      bush.castShadow = true;
      g.add(bush);
    });

    this._addContactShadow(g, -0.32, 0.39, -0.22, 1.55, 1.55, 0.52);
    const trunkBase = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 1.05, 8), barkMat);
    trunkBase.position.set(-0.32, 0.84, -0.22);
    trunkBase.rotation.z = -0.1;
    trunkBase.castShadow = true;

    const branchL = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 0.98, 6), barkMat);
    branchL.position.set(-0.65, 1.48, 0.05);
    branchL.rotation.set(0.22, 0, 0.5);
    branchL.castShadow = true;

    const branchR = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.22, 1.05, 6), barkMat);
    branchR.position.set(0.12, 1.54, -0.28);
    branchR.rotation.set(-0.18, 0, -0.46);
    branchR.castShadow = true;
    g.add(trunkBase, branchL, branchR);

    const pMat1 = createMatteMaterial(0xffb7c7, {
      roughness: 0.82,
      flatShading: true,
      emissive: new THREE.Color(0x5e2232),
      emissiveIntensity: 0.08
    });
    const pMat2 = createMatteMaterial(0xffdae3, {
      roughness: 0.8,
      flatShading: true,
      emissive: new THREE.Color(0x6b2a3b),
      emissiveIntensity: 0.08
    });
    const pMat3 = createMatteMaterial(0xf48fb1, {
      roughness: 0.84,
      flatShading: true,
      emissive: new THREE.Color(0x521c2b),
      emissiveIntensity: 0.08
    });
    this._registerNightGlow(pMat1, 0.06, 0.48);
    this._registerNightGlow(pMat2, 0.06, 0.52);
    this._registerNightGlow(pMat3, 0.06, 0.44);
    const pMats = [pMat1, pMat2, pMat3];

    const crown = new THREE.Group();
    const puffs = [
      [-0.25, 2.22, -0.15, 0.94],
      [-1.08, 1.86, 0.22, 0.74],
      [0.65, 1.92, -0.3, 0.78],
      [0.32, 1.78, 0.62, 0.65],
      [-0.64, 1.9, -0.78, 0.68],
      [0.05, 2.6, 0.02, 0.64],
      [-1.26, 1.64, -0.38, 0.54],
      [0.98, 1.7, 0.28, 0.56],
      [-0.3, 1.72, 0.86, 0.55],
      [0.42, 2.15, -0.82, 0.52],
      [-0.85, 2.18, 0.58, 0.52]
    ];
    puffs.forEach(([x, y, z, r], i) => {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), pMats[i % 3]);
      m.scale.set(1.18, 0.78, 1.14);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      crown.add(m);
    });
    g.add(crown);

    const benchGroup = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.07, 0.34), fenceWoodMat);
    seat.position.y = 0.18;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.22, 0.06), fenceWoodMat);
    back.position.set(0, 0.32, -0.14);
    back.rotation.x = -0.12;
    const leg1 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.18, 0.28), barkMat);
    leg1.position.set(-0.35, 0.09, 0);
    const leg2 = leg1.clone();
    leg2.position.x = 0.35;
    benchGroup.add(seat, back, leg1, leg2);
    benchGroup.position.set(0.66, 0.27, 0.58);
    benchGroup.rotation.y = -0.52;
    benchGroup.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    g.add(benchGroup);

    const lanternStone = createMatteMaterial(0xd8d0c2, { roughness: 0.86, flatShading: true });
    const lanternGlow = new THREE.MeshStandardMaterial({
      color: 0xfff4d4,
      emissive: new THREE.Color(0xffb347),
      emissiveIntensity: 1.5,
      roughness: 0.22
    });
    this._registerNightGlow(lanternGlow, 1.4, 2.4);

    [
      [-1.22, 0.42, 1.08],
      [1.34, -0.22, 0.92]
    ].forEach(([lx, lz, sc]) => {
      const lg = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.09, 6), lanternStone);
      base.position.y = 0.045;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.4, 6), lanternStone);
      pole.position.y = 0.27;
      const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.06, 6), lanternStone);
      tray.position.y = 0.49;
      const core = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 0.18), lanternGlow);
      core.position.y = 0.61;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.18, 6), lanternStone);
      roof.position.y = 0.79;
      lg.add(base, pole, tray, core, roof);
      lg.position.set(lx, 0.28, lz);
      lg.scale.setScalar(sc);
      lg.traverse((o) => {
        if (o.isMesh) o.castShadow = true;
      });
      g.add(lg);
    });

    const petalCount = 34;
    const petalGeo = new THREE.PlaneGeometry(0.09, 0.068);
    const petalInstMat = new THREE.MeshStandardMaterial({
      color: 0xffbfd0,
      emissive: new THREE.Color(0xff94b2),
      emissiveIntensity: 0.45,
      side: THREE.DoubleSide,
      roughness: 0.55
    });
    this._registerNightGlow(petalInstMat, 0.4, 1.15);
    const petalInst = new THREE.InstancedMesh(petalGeo, petalInstMat, petalCount);
    const petalSeeds = [];
    const rand = createSeededRandom(2026);
    for (let i = 0; i < petalCount; i++) {
      petalSeeds.push({
        angle: rand() * Math.PI * 2,
        radius: 0.25 + rand() * 1.85,
        yOffset: rand(),
        speed: 0.13 + rand() * 0.11,
        sway: 0.6 + rand() * 1.1,
        phase: rand() * Math.PI * 2
      });
    }
    g.add(petalInst);

    const dummy = new THREE.Object3D();
    this._addNightLight(g, 0xffb266, 2.8, 9.5, [-0.25, 1.15, 0.35], 0.5);

    this.animators.push((t) => {
      crown.rotation.z = Math.sin(t * 0.85) * 0.016;
      for (let i = 0; i < petalCount; i++) {
        const ps = petalSeeds[i];
        const cycle = (ps.yOffset + t * ps.speed) % 1;
        const py = 2.15 - cycle * 1.8;
        const px = Math.cos(ps.angle + t * 0.24) * ps.radius + Math.sin(t * ps.sway + ps.phase) * 0.2;
        const pz = Math.sin(ps.angle + t * 0.24) * ps.radius + Math.cos(t * ps.sway + ps.phase) * 0.2;
        dummy.position.set(px, py, pz);
        dummy.rotation.set(t * 1.6 + ps.phase, t * 1.1 + ps.phase, cycle * 3.1);
        dummy.updateMatrix();
        petalInst.setMatrixAt(i, dummy.matrix);
      }
      petalInst.instanceMatrix.needsUpdate = true;
    });
  }

  // 03 玻璃微景观：放大生态方盒 + 胡桃木铜边底座 + 盒外苔石庭院 + 三层雪峰冰川湖与 5 棵松树
  _buildGlassTerrarium(g) {
    const walnutPlinthMat = createMatteMaterial(0x6e4e3a, { roughness: 0.82 });
    const baseRockMat = createMatteMaterial(0x5c6878, { roughness: 0.88, flatShading: true });
    const midRidgeMat = createMatteMaterial(0x8299b0, { roughness: 0.84, flatShading: true });
    const snowCapMat = createMatteMaterial(0xfafdff, { roughness: 0.66, flatShading: true });
    const pineMat = createMatteMaterial(0x3f785e, { roughness: 0.86, flatShading: true });
    const trunkMat = createMatteMaterial(0x594236, { roughness: 0.9 });
    const frameMetalMat = createMetalMaterial(0x4a5568, { roughness: 0.3, metalness: 0.84 });

    const lakeMat = new THREE.MeshStandardMaterial({
      color: 0x5ed0ec,
      emissive: new THREE.Color(0x2d9dc2),
      emissiveIntensity: 0.75,
      roughness: 0.14
    });
    this._registerNightGlow(lakeMat, 0.7, 1.55);

    this._addContactShadow(g, 0, 0.01, 0, 2.05, 2.05, 0.52);

    const woodStage = new THREE.Mesh(new THREE.BoxGeometry(3.05, 0.16, 3.05), walnutPlinthMat);
    woodStage.position.y = 0.08;
    woodStage.castShadow = true;
    woodStage.receiveShadow = true;
    g.add(woodStage);

    [
      [-1.85, 1.35],
      [1.82, -1.32],
      [1.75, 1.42],
      [-1.78, -1.38]
    ].forEach(([rx, rz]) => {
      const mossRock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), midRidgeMat);
      mossRock.scale.set(1.25, 0.68, 1.0);
      mossRock.position.set(rx, 0.14, rz);
      mossRock.castShadow = true;
      g.add(mossRock);
    });

    const tray = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.22, 2.68), baseRockMat);
    tray.position.y = 0.25;
    tray.castShadow = true;
    tray.receiveShadow = true;

    const lake = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.25, 1.32), lakeMat);
    lake.position.set(0.52, 0.26, 0.52);
    g.add(tray, lake);

    [
      [-0.48, 1.78, -0.44, 0.96],
      [0.42, 1.38, -0.56, 0.74],
      [-0.68, 1.22, 0.44, 0.64]
    ].forEach(([mx, mh, mz, mr]) => {
      const foot = new THREE.Mesh(new THREE.ConeGeometry(mr, mh, 5), baseRockMat);
      foot.position.set(mx, 0.35 + mh * 0.5, mz);
      foot.castShadow = true;
      foot.receiveShadow = true;

      const midH = mh * 0.68;
      const mid = new THREE.Mesh(new THREE.ConeGeometry(mr * 0.7, midH, 5), midRidgeMat);
      mid.position.set(mx, 0.35 + mh - midH * 0.5 + 0.006, mz);
      mid.castShadow = true;

      const capH = mh * 0.4;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(mr * 0.42, capH, 5), snowCapMat);
      cap.position.set(mx, 0.35 + mh - capH * 0.5 + 0.014, mz);
      cap.castShadow = true;
      g.add(foot, mid, cap);
    });

    const waterfall = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.06, 0.07), lakeMat);
    waterfall.position.set(0.06, 0.86, 0.04);
    waterfall.rotation.x = 0.2;
    g.add(waterfall);

    [
      [1.02, -0.22, 1.05],
      [-0.14, 1.02, 0.95],
      [-0.98, 1.04, 0.85],
      [0.98, -0.88, 0.82],
      [-1.06, -0.15, 0.78]
    ].forEach(([tx, tz, sc]) => {
      const tree = new THREE.Group();
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.16, 5), trunkMat);
      st.position.y = 0.08;
      const c1 = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.3, 6), pineMat);
      c1.position.y = 0.25;
      const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.25, 6), pineMat);
      c2.position.y = 0.41;
      tree.add(st, c1, c2);
      tree.position.set(tx, 0.36, tz);
      tree.scale.setScalar(sc);
      tree.traverse((o) => {
        if (o.isMesh) o.castShadow = true;
      });
      g.add(tree);
    });

    const innerCloudMat = createMatteMaterial(0xfffcf5, { roughness: 0.9, flatShading: true });
    const innerCloud = new THREE.Group();
    const ic1 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.26, 1), innerCloudMat);
    ic1.scale.set(1.4, 0.6, 0.9);
    const ic2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.18, 1), innerCloudMat);
    ic2.scale.set(1.2, 0.56, 0.85);
    ic2.position.set(0.24, -0.02, 0.06);
    innerCloud.add(ic1, ic2);
    innerCloud.position.set(0.35, 1.88, 0.32);
    g.add(innerCloud);

    const bw = 2.86;
    const bh = 2.38;
    const bd = 2.86;
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xeaf6ff,
      roughness: 0.06,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      reflectivity: 0.9,
      transparent: true,
      opacity: 0.24,
      depthWrite: false
    });
    const glassBox = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), glassMat);
    glassBox.position.y = 0.16 + bh * 0.5;
    g.add(glassBox);

    const barT = 0.044;
    const hw = bw * 0.5;
    const hd = bd * 0.5;
    const yBot = 0.16;
    const yTop = 0.16 + bh;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(barT, bh + barT, barT), frameMetalMat);
        post.position.set(sx * hw, yBot + bh * 0.5, sz * hd);
        g.add(post);
      }
    }
    for (const py of [yBot, yTop]) {
      for (const sz of [-1, 1]) {
        const beamX = new THREE.Mesh(new THREE.BoxGeometry(bw + barT, barT, barT), frameMetalMat);
        beamX.position.set(0, py, sz * hd);
        g.add(beamX);
      }
      for (const sx of [-1, 1]) {
        const beamZ = new THREE.Mesh(new THREE.BoxGeometry(barT, barT, bd + barT), frameMetalMat);
        beamZ.position.set(sx * hw, py, 0);
        g.add(beamZ);
      }
    }

    this._addNightLight(g, 0x7fd4ff, 2.5, 9.0, [0.1, 1.35, 0.1], 0.45);
    this.animators.push((t) => {
      innerCloud.position.x = 0.28 + Math.sin(t * 0.7) * 0.24;
      innerCloud.position.y = 1.88 + Math.cos(t * 0.9) * 0.05;
    });
  }

  // 04 雨夜便利店：放大建筑占比 + 湿润深灰街角斑马线 + 强发光橘黄橱窗与门口照地 PointLight + 24H 发光大招牌 + 迷你电线杆与暖黄路灯
  _buildKonbiniCorner(g) {
    const wetSlateMat = new THREE.MeshStandardMaterial({
      color: 0x374150,
      roughness: 0.36,
      metalness: 0.14
    });
    const sidewalkMat = createMatteMaterial(0x8892a0, { roughness: 0.72 });
    const wallMat = createMatteMaterial(0xf0e9dc, { roughness: 0.84 });
    const roofMat = createMatteMaterial(0x282d36, { roughness: 0.78 });
    const shelfMat = createMatteMaterial(0x402c1d, { roughness: 0.9 });
    const woodPoleMat = createMatteMaterial(0x5c4636, { roughness: 0.88 });
    const metalPipeMat = createMetalMaterial(0x8e98a4, { roughness: 0.36, metalness: 0.8 });

    const road = new THREE.Mesh(new THREE.CylinderGeometry(2.86, 2.92, 0.14, 16), wetSlateMat);
    road.position.y = 0.07;
    road.receiveShadow = true;
    road.castShadow = true;

    const curb = new THREE.Mesh(new THREE.BoxGeometry(3.12, 0.09, 2.46), sidewalkMat);
    curb.position.set(0.18, 0.16, -0.22);
    curb.receiveShadow = true;
    curb.castShadow = true;
    g.add(road, curb);

    const stripeMat = createMatteMaterial(0xf2efe8, { roughness: 0.78 });
    for (let i = 0; i < 5; i++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.022, 0.15), stripeMat);
      s.position.set(-1.18, 0.145, 0.78 + i * 0.26);
      s.receiveShadow = true;
      g.add(s);
    }
    for (let i = 0; i < 4; i++) {
      const s2 = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.022, 0.62), stripeMat);
      s2.position.set(0.05 + i * 0.28, 0.145, 1.56);
      s2.receiveShadow = true;
      g.add(s2);
    }

    this._addContactShadow(g, 0.24, 0.21, -0.28, 1.65, 1.28, 0.56);
    const bldg1 = new THREE.Mesh(new THREE.BoxGeometry(2.58, 1.15, 1.92), wallMat);
    bldg1.position.set(0.24, 0.78, -0.28);
    bldg1.castShadow = true;
    bldg1.receiveShadow = true;

    const bldg2 = new THREE.Mesh(new THREE.BoxGeometry(2.62, 0.86, 1.96), wallMat);
    bldg2.position.set(0.24, 1.8, -0.28);
    bldg2.castShadow = true;
    bldg2.receiveShadow = true;

    const roofParapet = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.13, 2.06), roofMat);
    roofParapet.position.set(0.24, 2.28, -0.28);
    roofParapet.castShadow = true;
    g.add(bldg1, bldg2, roofParapet);

    const acBox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.32, 0.26), createMatteMaterial(0xd8d5ce));
    acBox.position.set(-0.55, 2.5, -0.65);
    acBox.castShadow = true;
    const ventPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.65, 10), metalPipeMat);
    ventPipe.position.set(0.88, 2.55, -0.75);
    g.add(acBox, ventPipe);

    const warmWindowMat = new THREE.MeshStandardMaterial({
      color: 0xffe6ad,
      emissive: new THREE.Color(0xff9e2c),
      emissiveIntensity: 1.85,
      roughness: 0.16
    });
    this._registerNightGlow(warmWindowMat, 1.85, 2.75);

    const frontWin = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.78, 0.06), warmWindowMat);
    frontWin.position.set(0.38, 0.64, 0.66);
    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.78, 1.18), warmWindowMat);
    sideWin.position.set(-1.03, 0.64, -0.06);
    g.add(frontWin, sideWin);

    for (const sx of [-0.18, 0.4, 0.96]) {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.8, 0.08), roofMat);
      mullion.position.set(sx, 0.64, 0.665);
      g.add(mullion);
    }
    for (const sy of [0.44, 0.64]) {
      const shelfBar = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.055, 0.072), shelfMat);
      shelfBar.position.set(0.38, sy, 0.662);
      g.add(shelfBar);
    }

    const upperDarkMat = createMatteMaterial(0x3a4556, { roughness: 0.4 });
    const uw1 = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.4, 0.06), upperDarkMat);
    uw1.position.set(-0.36, 1.82, 0.68);
    const uw2 = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.4, 0.06), warmWindowMat);
    uw2.position.set(0.82, 1.82, 0.68);
    g.add(uw1, uw2);

    const awnCanvas = document.createElement("canvas");
    awnCanvas.width = 256;
    awnCanvas.height = 64;
    const actx = awnCanvas.getContext("2d");
    const stripeColors = ["#2b7bc0", "#fffdf8", "#38a37f", "#fffdf8"];
    for (let i = 0; i < 16; i++) {
      actx.fillStyle = stripeColors[i % 4];
      actx.fillRect(i * 16, 0, 16, 64);
    }
    const awnTex = new THREE.CanvasTexture(awnCanvas);
    awnTex.colorSpace = THREE.SRGBColorSpace;
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(2.08, 0.07, 0.46),
      createMatteMaterial(0xffffff, { map: awnTex, roughness: 0.72 })
    );
    awning.position.set(0.36, 1.12, 0.86);
    awning.rotation.x = 0.24;
    awning.castShadow = true;
    g.add(awning);

    const signCanvas = document.createElement("canvas");
    signCanvas.width = 256;
    signCanvas.height = 72;
    const sctx = signCanvas.getContext("2d");
    sctx.fillStyle = "#fff8eb";
    sctx.fillRect(0, 0, 256, 72);
    sctx.fillStyle = "#2b7bc0";
    sctx.fillRect(0, 0, 256, 13);
    sctx.fillStyle = "#e85338";
    sctx.fillRect(0, 59, 256, 13);
    sctx.fillStyle = "#e85338";
    sctx.font = "900 32px sans-serif";
    sctx.fillText("24H", 24, 48);
    sctx.fillStyle = "#1a2433";
    sctx.font = "bold 25px sans-serif";
    sctx.fillText("KONBINI", 102, 46);
    const signTex = new THREE.CanvasTexture(signCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissiveMap: signTex,
      emissive: new THREE.Color(0xffe8c2),
      emissiveIntensity: 1.55,
      roughness: 0.25
    });
    this._registerNightGlow(signMat, 1.45, 2.35);
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(2.66, 0.28, 0.1), signMat);
    signBoard.position.set(0.24, 1.35, 0.69);
    g.add(signBoard);

    const vendBody = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.68, 0.28), createMatteMaterial(0xd94e41));
    vendBody.position.set(-0.78, 0.54, 0.78);
    vendBody.castShadow = true;
    const vendScreenMat = new THREE.MeshStandardMaterial({
      color: 0xe6f8ff,
      emissive: new THREE.Color(0x6ad4ff),
      emissiveIntensity: 1.6
    });
    this._registerNightGlow(vendScreenMat, 1.4, 2.4);
    const vendScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.4), vendScreenMat);
    vendScreen.position.set(-0.78, 0.58, 0.925);
    g.add(vendBody, vendScreen);

    const utilPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.075, 2.65, 8), woodPoleMat);
    utilPole.position.set(-1.58, 1.42, 0.88);
    utilPole.castShadow = true;
    const crossArm1 = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.05, 0.05), woodPoleMat);
    crossArm1.position.set(-1.58, 2.48, 0.88);
    const crossArm2 = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.045, 0.045), woodPoleMat);
    crossArm2.position.set(-1.58, 2.26, 0.88);
    const streetArm = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.035, 0.035), metalPipeMat);
    streetArm.position.set(-1.38, 1.88, 0.88);
    streetArm.rotation.z = 0.2;
    const streetBulb = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 12), warmWindowMat);
    streetBulb.position.set(-1.18, 1.92, 0.88);
    g.add(utilPole, crossArm1, crossArm2, streetArm, streetBulb);

    const wireCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-1.32, 2.48, 0.88),
      new THREE.Vector3(-1.15, 2.22, 0.25),
      new THREE.Vector3(-1.02, 2.25, -0.35)
    );
    const wireGeo = new THREE.BufferGeometry().setFromPoints(wireCurve.getPoints(16));
    g.add(new THREE.Line(wireGeo, new THREE.LineBasicMaterial({ color: 0x2c323d })));

    this._addNightLight(g, 0xffa033, 4.2, 10.5, [0.25, 0.85, 1.25], 1.65);

    const rainCount = 34;
    const rainPositions = new Float32Array(rainCount * 6);
    const rainSeeds = [];
    const rand = createSeededRandom(404);
    for (let i = 0; i < rainCount; i++) {
      rainSeeds.push({
        x: (rand() - 0.5) * 3.1,
        z: (rand() - 0.5) * 2.9,
        yOff: rand(),
        speed: 1.35 + rand() * 0.65
      });
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({ color: 0xd6e8ff, transparent: true, opacity: 0.28 });
    g.add(new THREE.LineSegments(rainGeo, rainMat));

    this.animators.push((t) => {
      rainMat.opacity = THREE.MathUtils.lerp(0.18, 0.45, this.themeMix);
      const arr = rainGeo.attributes.position.array;
      for (let i = 0; i < rainCount; i++) {
        const rs = rainSeeds[i];
        const cyc = (rs.yOff + t * rs.speed) % 1;
        const yTop = 2.95 - cyc * 2.7;
        const idx = i * 6;
        arr[idx] = rs.x;
        arr[idx + 1] = yTop;
        arr[idx + 2] = rs.z;
        arr[idx + 3] = rs.x - 0.04;
        arr[idx + 4] = yTop - 0.22;
        arr[idx + 5] = rs.z;
      }
      rainGeo.attributes.position.needsUpdate = true;
    });
  }

  // 05 临汛沙盘：占满整岛的赤陶/砂岩层叠大峡谷悬崖 + 倾泻出浮岛边缘的青蓝瀑布与水雾 + 崖边木亭、拱桥与绿树
  _buildLinxunSandbox(g) {
    const cliffColors = [0xb87352, 0xcf8963, 0xe0a67b, 0xedd1ad];
    const cliffMats = cliffColors.map((hex) => createMatteMaterial(hex, { roughness: 0.87, flatShading: true }));
    const damMat = createMatteMaterial(0xfaf5ec, { roughness: 0.68 });
    const treeMat = createMatteMaterial(0x5fa663, { roughness: 0.86, flatShading: true });
    const pavWoodMat = createMatteMaterial(0xa84332, { roughness: 0.78 });
    const bridgeWoodMat = createMatteMaterial(0x8c5b3c, { roughness: 0.84 });

    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x4fc8e8,
      emissive: new THREE.Color(0x2899bf),
      emissiveIntensity: 0.72,
      roughness: 0.14
    });
    this._registerNightGlow(waterMat, 0.68, 1.48);

    // 占满全岛（86% 填充率）的左右赤陶砂岩层叠峡谷岩体
    for (const side of [-1, 1]) {
      for (let lvl = 0; lvl < 4; lvl++) {
        const w = 1.62 - lvl * 0.24;
        const d = 4.45 - lvl * 0.42;
        const h = 0.34;
        const cliffGeo = new THREE.CylinderGeometry(w * 0.85, w * 0.96, h, 8);
        cliffGeo.scale(1.0, 1.0, d / (w * 1.7));
        const cliff = new THREE.Mesh(cliffGeo, cliffMats[lvl]);
        cliff.position.set(side * (1.42 + lvl * 0.14), 0.16 + lvl * 0.31, -0.12 * lvl);
        cliff.rotation.y = side * 0.15 + lvl * 0.08;
        cliff.castShadow = true;
        cliff.receiveShadow = true;
        g.add(cliff);
      }
    }

    // 中央峡谷青蓝河道 + 上游高库区 + 白色重力拱坝
    const upperLake = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.56, 1.95), waterMat);
    upperLake.position.set(0, 0.38, -1.05);
    const dam = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.96, 0.28), damMat);
    dam.position.set(0, 0.58, -0.12);
    dam.castShadow = true;
    dam.receiveShadow = true;

    const gorgeRiver = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.24, 2.85), waterMat);
    gorgeRiver.position.set(0, 0.16, 1.32);

    const damSpill = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.52, 0.1), waterMat);
    damSpill.position.set(0, 0.46, 0.02);
    damSpill.rotation.x = -0.18;
    g.add(upperLake, dam, gorgeRiver, damSpill);

    // 一直流淌并倾泻出浮岛前缘的立体青蓝悬崖大瀑布 + 瀑布底翻腾白色水雾粒子
    const overFallMain = new THREE.Mesh(new THREE.BoxGeometry(1.08, 2.15, 0.18), waterMat);
    overFallMain.position.set(0, -0.82, 2.74);
    overFallMain.rotation.x = 0.08;

    const foamStreakMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xcff6ff),
      emissiveIntensity: 1.25,
      roughness: 0.3
    });
    this._registerNightGlow(foamStreakMat, 1.15, 1.95);
    for (const fx of [-0.32, 0.0, 0.32]) {
      const streak = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.05, 0.21), foamStreakMat);
      streak.position.set(fx, -0.82, 2.75);
      streak.rotation.x = 0.08;
      g.add(streak);
    }
    g.add(overFallMain);

    const mistCount = 18;
    const mistInst = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.14, 0), foamStreakMat, mistCount);
    g.add(mistInst);

    // 横跨峡谷河道的微缩木拱桥
    const bridgeGrp = new THREE.Group();
    const archDeck = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.07, 0.38), bridgeWoodMat);
    archDeck.position.y = 0.46;
    archDeck.castShadow = true;
    for (const bz of [-0.16, 0.16]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.14, 0.04), bridgeWoodMat);
      rail.position.set(0, 0.56, bz);
      rail.castShadow = true;
      bridgeGrp.add(rail);
    }
    bridgeGrp.add(archDeck);
    bridgeGrp.position.set(0, 0, 1.12);
    g.add(bridgeGrp);

    // 右侧高崖顶部的微型传统红柱翘顶木亭
    const pavilion = new THREE.Group();
    const pavFloor = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 0.08, 6), bridgeWoodMat);
    pavFloor.position.y = 0.04;
    pavilion.add(pavFloor);
    for (let c = 0; c < 4; c++) {
      const ca = (c / 4) * Math.PI * 2 + Math.PI / 4;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 6), pavWoodMat);
      col.position.set(Math.cos(ca) * 0.26, 0.26, Math.sin(ca) * 0.26);
      col.castShadow = true;
      pavilion.add(col);
    }
    const pavRoof = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.28, 6), pavWoodMat);
    pavRoof.position.y = 0.58;
    pavRoof.castShadow = true;
    pavilion.add(pavRoof);
    pavilion.position.set(1.68, 1.24, -0.35);
    g.add(pavilion);

    // 峡谷两岸 6 棵低模绿树
    [
      [-1.55, 1.24, -0.55, 1.0],
      [-1.78, 0.94, 0.45, 0.88],
      [1.52, 0.94, 0.72, 0.92],
      [-1.35, 0.62, 1.48, 0.85],
      [1.38, 0.62, 1.55, 0.8],
      [1.72, 1.24, -1.05, 0.9]
    ].forEach(([tx, ty, tz, sc]) => {
      const tg = new THREE.Group();
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.2, 5), bridgeWoodMat);
      tr.position.y = 0.1;
      const cr = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), treeMat);
      cr.position.y = 0.32;
      cr.castShadow = true;
      tg.add(tr, cr);
      tg.position.set(tx, ty, tz);
      tg.scale.setScalar(sc);
      g.add(tg);
    });

    const dummy = new THREE.Object3D();
    this._addNightLight(g, 0x5bd4f5, 2.5, 9.5, [0, 0.9, 1.4], 0.55);
    this.animators.push((t) => {
      for (let i = 0; i < mistCount; i++) {
        const isTop = i < 7;
        const u = isTop ? i / 7 - 0.5 : (i - 7) / 11 - 0.5;
        const pulse = Math.abs(Math.sin(t * 2.8 + i * 0.75));
        const my = isTop ? 0.18 + pulse * 0.16 : -1.78 + pulse * 0.34;
        const mz = isTop ? 2.66 + (i % 2) * 0.1 : 2.82 + Math.sin(t * 2 + i) * 0.18;
        dummy.position.set(u * 1.15, my, mz);
        dummy.scale.setScalar((isTop ? 0.7 : 1.15) + pulse * 0.55);
        dummy.updateMatrix();
        mistInst.setMatrixAt(i, dummy.matrix);
      }
      mistInst.instanceMatrix.needsUpdate = true;
    });
  }

  // 06 小智工坊：放大奶油白+活力橙穹顶 + 太阳能阵列板 + 铜齿轮组 + 旋转雷达 + 明亮发光窗
  _buildWorkshopAtelier(g) {
    const creamMat = createMatteMaterial(0xf6f0e4, { roughness: 0.78 });
    const orangeMat = createMatteMaterial(0xf07840, { roughness: 0.68 });
    const copperMat = createMetalMaterial(0xc88a55, { roughness: 0.32, metalness: 0.85 });
    const darkSteelMat = createMetalMaterial(0x3a4250, { roughness: 0.4, metalness: 0.78 });
    const solarPanelMat = new THREE.MeshStandardMaterial({
      color: 0x28588c,
      emissive: new THREE.Color(0x193c66),
      emissiveIntensity: 0.35,
      roughness: 0.22,
      metalness: 0.55
    });

    const windowGlowMat = new THREE.MeshStandardMaterial({
      color: 0xe6faff,
      emissive: new THREE.Color(0x4cd4ff),
      emissiveIntensity: 1.62,
      roughness: 0.18
    });
    this._registerNightGlow(windowGlowMat, 1.55, 2.45);

    const amberGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfff0cc,
      emissive: new THREE.Color(0xff9f38),
      emissiveIntensity: 1.65,
      roughness: 0.2
    });
    this._registerNightGlow(amberGlowMat, 1.55, 2.4);

    this._addContactShadow(g, 0, 0.01, 0, 2.15, 1.95, 0.52);

    const platform = new THREE.Mesh(new THREE.CylinderGeometry(2.38, 2.52, 0.14, 16), createMatteMaterial(0xe5ddd0));
    platform.position.y = 0.07;
    platform.receiveShadow = true;
    platform.castShadow = true;
    g.add(platform);

    const baseCyl = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.3, 0.78, 24), creamMat);
    baseCyl.position.set(-0.22, 0.48, -0.18);
    baseCyl.castShadow = true;
    baseCyl.receiveShadow = true;

    const copperBelt = new THREE.Mesh(new THREE.TorusGeometry(1.24, 0.06, 10, 36), copperMat);
    copperBelt.rotation.x = Math.PI / 2;
    copperBelt.position.set(-0.22, 0.87, -0.18);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(1.2, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5),
      creamMat
    );
    dome.position.set(-0.22, 0.87, -0.18);
    dome.castShadow = true;
    g.add(baseCyl, copperBelt, dome);

    for (const rotY of [0.25, Math.PI * 0.5 + 0.25]) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.058, 10, 32, Math.PI), orangeMat);
      rib.position.set(-0.22, 0.87, -0.18);
      rib.rotation.y = rotY;
      rib.castShadow = true;
      g.add(rib);
    }

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.32, 0.16), windowGlowMat);
    visor.position.set(-0.22, 0.58, 1.04);
    const visorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.4, 0.12), copperMat);
    visorFrame.position.set(-0.22, 0.58, 1.01);
    const sidePort = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 16), amberGlowMat);
    sidePort.rotation.z = Math.PI / 2;
    sidePort.position.set(-1.44, 0.58, -0.18);
    g.add(visorFrame, visor, sidePort);

    const wingA = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.68, 1.02), creamMat);
    wingA.position.set(1.18, 0.46, 0.28);
    wingA.castShadow = true;
    const wingStripe = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, 1.06), orangeMat);
    wingStripe.position.set(1.18, 0.7, 0.28);
    const wingWin = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.26), amberGlowMat);
    wingWin.position.set(1.18, 0.46, 0.8);
    g.add(wingA, wingStripe, wingWin);

    for (const sz of [-1.25, -0.55]) {
      const solarGrp = new THREE.Group();
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.44, 8), darkSteelMat);
      post.position.y = 0.22;
      const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.04, 0.56), copperMat);
      boardFrame.position.y = 0.46;
      boardFrame.rotation.x = 0.42;
      boardFrame.castShadow = true;
      const cells = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.048, 0.48), solarPanelMat);
      cells.position.y = 0.465;
      cells.rotation.x = 0.42;
      solarGrp.add(post, boardFrame, cells);
      solarGrp.position.set(1.25, 0.14, sz);
      solarGrp.rotation.y = -0.25;
      g.add(solarGrp);
    }

    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 1.18, 10), creamMat);
    tower.position.set(-1.42, 0.72, 0.68);
    tower.castShadow = true;
    const radarPivot = new THREE.Group();
    radarPivot.position.set(-1.42, 1.38, 0.68);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.26, 8), darkSteelMat);
    const dish = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 14, 10, 0, Math.PI * 2, 0, 1.08),
      orangeMat
    );
    dish.rotation.x = -Math.PI * 0.68;
    dish.position.set(0, 0.2, 0.06);
    const feed = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), amberGlowMat);
    feed.position.set(0, 0.32, 0.2);
    radarPivot.add(mast, dish, feed);
    g.add(tower, radarPivot);

    const makeGear = (r, teeth) => {
      const grp = new THREE.Group();
      grp.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.09, 14), copperMat));
      for (let i = 0; i < teeth; i++) {
        const a = (i / teeth) * Math.PI * 2;
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.11), copperMat);
        tooth.position.set(Math.cos(a) * (r + 0.04), 0, Math.sin(a) * (r + 0.04));
        tooth.rotation.y = -a;
        grp.add(tooth);
      }
      grp.rotation.x = Math.PI / 2;
      return grp;
    };
    const gearA = makeGear(0.28, 8);
    gearA.position.set(0.95, 0.48, 0.84);
    const gearB = makeGear(0.19, 6);
    gearB.position.set(1.42, 0.36, 0.84);
    g.add(gearA, gearB);

    const holoGroup = new THREE.Group();
    holoGroup.position.set(-0.22, 2.34, -0.18);
    const holoRing = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.025, 8, 40), windowGlowMat);
    holoRing.rotation.x = Math.PI / 2;
    holoGroup.add(holoRing);
    g.add(holoGroup);

    this._addNightLight(g, 0x6fd8ff, 2.8, 9.5, [-0.15, 1.65, 0.5], 0.55);
    this.animators.push((t) => {
      radarPivot.rotation.y = t * 0.75;
      gearA.rotation.z = t * 0.9;
      gearB.rotation.z = -t * 1.35 + 0.3;
      holoGroup.rotation.y = t * 0.45;
      holoGroup.position.y = 2.34 + Math.sin(t * 1.6) * 0.06;
    });
  }

  // 07 星光影院：弧形阶梯木地板 + 3 排微缩观众长椅 + 背部桁架大银幕 + 两侧立杆悬挂发光暖黄小灯串 + 放映机光锥
  _buildOpenAirCinema(g) {
    const deckWoodMat = createMatteMaterial(0x9e6b47, { roughness: 0.84 });
    const stageStepMat = createMatteMaterial(0xb58059, { roughness: 0.82 });
    const benchWoodMat = createMatteMaterial(0x75492e, { roughness: 0.86 });
    const cushionMat = createMatteMaterial(0xd15b47, { roughness: 0.8 });
    const trussMat = createMetalMaterial(0x2c333f, { roughness: 0.36, metalness: 0.82 });
    const poleWoodMat = createMatteMaterial(0x5c3c28, { roughness: 0.88 });

    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 144;
    const ctx = canvas.getContext("2d");
    const drawCinemaFrame = (phase = 0) => {
      const grad = ctx.createLinearGradient(0, 0, 256, 144);
      const shift = Math.sin(phase) * 16;
      grad.addColorStop(0, `hsl(${215 + shift}, 58%, 42%)`);
      grad.addColorStop(0.52, `hsl(${28 + shift * 0.5}, 82%, 66%)`);
      grad.addColorStop(1, "#ffe6b3");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 144);
      ctx.fillStyle = "rgba(255, 252, 238, 0.72)";
      ctx.beginPath();
      ctx.arc(148 + Math.cos(phase * 0.7) * 20, 62, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(32, 38, 62, 0.55)";
      ctx.beginPath();
      ctx.moveTo(0, 144);
      ctx.lineTo(0, 108);
      ctx.lineTo(78, 86);
      ctx.lineTo(155, 112);
      ctx.lineTo(256, 82);
      ctx.lineTo(256, 144);
      ctx.closePath();
      ctx.fill();
    };
    drawCinemaFrame(0);
    const screenTex = new THREE.CanvasTexture(canvas);
    screenTex.colorSpace = THREE.SRGBColorSpace;

    const screenMat = new THREE.MeshStandardMaterial({
      map: screenTex,
      emissiveMap: screenTex,
      emissive: new THREE.Color(0xfff4dc),
      emissiveIntensity: 1.35,
      roughness: 0.2
    });
    this._registerNightGlow(screenMat, 1.32, 1.95);

    this._addContactShadow(g, 0, 0.01, 0, 2.25, 2.1, 0.48);

    const mainWoodDeck = new THREE.Mesh(new THREE.CylinderGeometry(2.58, 2.72, 0.14, 20), deckWoodMat);
    mainWoodDeck.position.y = 0.07;
    mainWoodDeck.receiveShadow = true;
    mainWoodDeck.castShadow = true;
    g.add(mainWoodDeck);

    const screenFrame = new THREE.Mesh(new THREE.BoxGeometry(3.16, 1.76, 0.12), trussMat);
    screenFrame.position.set(0, 1.38, -1.12);
    screenFrame.castShadow = true;
    const screenFace = new THREE.Mesh(new THREE.PlaneGeometry(2.96, 1.56), screenMat);
    screenFace.position.set(0, 1.38, -1.052);
    g.add(screenFrame, screenFace);

    for (const sx of [-1.38, 0, 1.38]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 2.15, 8), trussMat);
      leg.position.set(sx, 1.08, -1.18);
      leg.castShadow = true;
      const rearBrace = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.68, 6), trussMat);
      rearBrace.position.set(sx, 0.78, -1.58);
      rearBrace.rotation.x = 0.46;
      rearBrace.castShadow = true;
      g.add(leg, rearBrace);
    }

    for (let r = 0; r < 3; r++) {
      const tierW = 2.85 - r * 0.22;
      const tierH = 0.12 + r * 0.13;
      const tierZ = 0.08 + r * 0.62;
      const stepDeck = new THREE.Mesh(new THREE.BoxGeometry(tierW, tierH, 0.56), stageStepMat);
      stepDeck.position.set(0, 0.14 + tierH * 0.5, tierZ);
      stepDeck.receiveShadow = true;
      stepDeck.castShadow = true;
      g.add(stepDeck);

      for (const side of [-1, 1]) {
        const bw = tierW * 0.4;
        const bench = new THREE.Group();
        const seat = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.07, 0.24), benchWoodMat);
        seat.position.y = 0.11;
        const pad = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.92, 0.035, 0.19), cushionMat);
        pad.position.y = 0.16;
        const back = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.18, 0.055), benchWoodMat);
        back.position.set(0, 0.22, 0.1);
        back.rotation.x = 0.1;
        bench.add(seat, pad, back);
        bench.position.set(side * (tierW * 0.25), 0.14 + tierH, tierZ);
        bench.rotation.y = -side * 0.12;
        bench.traverse((o) => {
          if (o.isMesh) o.castShadow = true;
        });
        g.add(bench);
      }
    }

    // 两侧立杆挂一串发光的暖黄小灯串
    const bulbGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfff5cc,
      emissive: new THREE.Color(0xffbe42),
      emissiveIntensity: 1.95,
      roughness: 0.18
    });
    this._registerNightGlow(bulbGlowMat, 1.9, 2.85);
    const cordMat = new THREE.LineBasicMaterial({ color: 0x3b2c22 });

    for (const side of [-1, 1]) {
      const pFront = new THREE.Vector3(side * 1.92, 1.92, -0.82);
      const pBack = new THREE.Vector3(side * 1.72, 1.78, 1.62);

      for (const pt of [pFront, pBack]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.052, pt.y, 8), poleWoodMat);
        pole.position.set(pt.x, pt.y * 0.5 + 0.08, pt.z);
        pole.castShadow = true;
        g.add(pole);
      }

      const pMid = pFront.clone().lerp(pBack, 0.5);
      pMid.y -= 0.36;
      const festoonCurve = new THREE.QuadraticBezierCurve3(
        pFront.clone().add(new THREE.Vector3(0, 0.05, 0)),
        pMid,
        pBack.clone().add(new THREE.Vector3(0, 0.05, 0))
      );
      const cordGeo = new THREE.BufferGeometry().setFromPoints(festoonCurve.getPoints(20));
      g.add(new THREE.Line(cordGeo, cordMat));

      for (let b = 1; b <= 7; b++) {
        const bp = festoonCurve.getPoint(b / 8);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 10), bulbGlowMat);
        bulb.position.set(bp.x, bp.y - 0.04, bp.z);
        g.add(bulb);
      }
    }

    const booth = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.62, 0.44), poleWoodMat);
    booth.position.set(0, 0.72, 1.96);
    booth.castShadow = true;
    const projBody = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.32), trussMat);
    projBody.position.set(0, 1.12, 1.92);
    const reel1 = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.035, 12), stageStepMat);
    reel1.rotation.z = Math.PI / 2;
    reel1.position.set(0, 1.28, 1.85);
    const reel2 = reel1.clone();
    reel2.position.z = 2.0;
    g.add(booth, projBody, reel1, reel2);

    const beamLen = 2.82;
    const projConeGeo = new THREE.ConeGeometry(0.88, beamLen, 20, 1, true);
    projConeGeo.translate(0, -beamLen * 0.5, 0);
    projConeGeo.rotateX(Math.PI / 2);
    const projBeamMat = new THREE.MeshBasicMaterial({
      map: this._getBeamFadeTexture(),
      color: 0xffe6b3,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const projBeam = new THREE.Mesh(projConeGeo, projBeamMat);
    projBeam.position.set(0, 1.14, 1.75);
    projBeam.lookAt(0, 1.38, -1.05);
    g.add(projBeam);

    this._addNightLight(g, 0xffc470, 3.0, 10.5, [0, 1.5, 0.25], 0.9);

    let lastDraw = 0;
    this.animators.push((t) => {
      reel1.rotation.x = t * 1.8;
      reel2.rotation.x = t * 1.8;
      projBeamMat.opacity = THREE.MathUtils.lerp(0.14, 0.34, this.themeMix);
      if (t - lastDraw > 0.08) {
        lastDraw = t;
        drawCinemaFrame(t * 0.7);
        screenTex.needsUpdate = true;
      }
    });
  }

  // 08 开源灯塔：环绕透亮青蓝海面(带白色浪花边) + 高低浅礁石与翠绿海岬草坡 + 木阶梯栈桥围栏 + 红白灯塔与清晰温暖旋转体积光束
  _buildLighthouseBeacon(g) {
    const seaWaterMat = new THREE.MeshStandardMaterial({
      color: 0x4bc5dc,
      emissive: new THREE.Color(0x258da6),
      emissiveIntensity: 0.45,
      roughness: 0.16,
      metalness: 0.06
    });
    this._registerNightGlow(seaWaterMat, 0.42, 1.15);

    const foamMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xdcf8ff),
      emissiveIntensity: 0.85,
      roughness: 0.4
    });
    this._registerNightGlow(foamMat, 0.75, 1.45);

    const bluffGrassMat = createMatteMaterial(0x7ec479, { roughness: 0.88, flatShading: true });
    const sandReefMat = createMatteMaterial(0xd8cbb4, { roughness: 0.88, flatShading: true });
    const darkReefMat = createMatteMaterial(0x7c756d, { roughness: 0.92, flatShading: true });
    const redStripeMat = createMatteMaterial(0xd94e41, { roughness: 0.76, flatShading: true });
    const whiteStripeMat = createMatteMaterial(0xf9f5ed, { roughness: 0.74, flatShading: true });
    const blackRailMat = createMetalMaterial(0x22262e, { roughness: 0.34, metalness: 0.82 });
    const pierWoodMat = createMatteMaterial(0x966846, { roughness: 0.85 });

    const lanternCoreMat = new THREE.MeshStandardMaterial({
      color: 0xfff9e6,
      emissive: new THREE.Color(0xffc85c),
      emissiveIntensity: 2.25,
      roughness: 0.12
    });
    this._registerNightGlow(lanternCoreMat, 2.15, 3.25);

    const seaSheet = new THREE.Mesh(new THREE.CylinderGeometry(2.86, 2.92, 0.12, 24), seaWaterMat);
    seaSheet.position.y = 0.06;
    seaSheet.receiveShadow = true;
    g.add(seaSheet);

    const foamRing = new THREE.Mesh(new THREE.TorusGeometry(2.06, 0.085, 8, 28), foamMat);
    foamRing.rotation.x = Math.PI / 2;
    foamRing.position.set(-0.18, 0.12, -0.15);
    foamRing.scale.set(1.06, 0.96, 0.5);

    const sandShoal = new THREE.Mesh(new THREE.CylinderGeometry(1.92, 2.1, 0.16, 14), sandReefMat);
    sandShoal.position.set(-0.18, 0.16, -0.15);
    sandShoal.receiveShadow = true;
    sandShoal.castShadow = true;

    const grassBluff = new THREE.Mesh(new THREE.CylinderGeometry(1.48, 1.72, 0.26, 13), bluffGrassMat);
    grassBluff.position.set(-0.22, 0.34, -0.2);
    grassBluff.receiveShadow = true;
    grassBluff.castShadow = true;
    g.add(foamRing, sandShoal, grassBluff);

    this._addContactShadow(g, -0.22, 0.48, -0.2, 1.15, 1.15, 0.5);

    [
      [-1.85, 0.18, 0.85, 0.42, true],
      [-1.48, 0.14, 1.38, 0.28, false],
      [1.58, 0.2, -1.12, 0.44, false],
      [1.86, 0.14, -0.62, 0.3, true],
      [-1.12, 0.18, -1.68, 0.36, false],
      [1.52, 0.15, 0.75, 0.28, true],
      [-2.05, 0.13, -0.35, 0.32, false]
    ].forEach(([rx, ry, rz, rs, isLight]) => {
      const reef = new THREE.Mesh(
        new THREE.DodecahedronGeometry(rs, 0),
        isLight ? sandReefMat : darkReefMat
      );
      reef.position.set(rx, ry, rz);
      reef.scale.set(1.28, 0.76, 0.98);
      reef.castShadow = true;
      reef.receiveShadow = true;
      g.add(reef);
    });

    const pierGroup = new THREE.Group();
    for (let s = 0; s < 3; s++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.06, 0.2), pierWoodMat);
      step.position.set(0, 0.36 - s * 0.06, -0.22 + s * 0.18);
      step.castShadow = true;
      pierGroup.add(step);
    }
    for (let p = 0; p < 7; p++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.055, 0.2), pierWoodMat);
      plank.position.set(0, 0.22, 0.32 + p * 0.23);
      plank.castShadow = true;
      pierGroup.add(plank);
    }
    for (const bx of [-0.33, 0.33]) {
      for (let postIdx = 0; postIdx < 4; postIdx++) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.38, 0.055), pierWoodMat);
        post.position.set(bx, 0.32, 0.38 + postIdx * 0.44);
        post.castShadow = true;
        pierGroup.add(post);
      }
      const handrail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 1.38), pierWoodMat);
      handrail.position.set(bx, 0.48, 1.04);
      handrail.castShadow = true;
      const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.28, 8), darkReefMat);
      bollard.position.set(bx, 0.3, 1.82);
      pierGroup.add(handrail, bollard);
    }
    pierGroup.position.set(0.62, 0.04, 0.72);
    pierGroup.rotation.y = 0.48;
    g.add(pierGroup);

    const podium = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 1.16, 0.24, 12), whiteStripeMat);
    podium.position.set(-0.22, 0.58, -0.2);
    podium.castShadow = true;
    podium.receiveShadow = true;
    g.add(podium);

    const segCount = 5;
    const totalH = 2.45;
    const segH = totalH / segCount;
    for (let i = 0; i < segCount; i++) {
      const rBot = THREE.MathUtils.lerp(0.72, 0.42, i / segCount);
      const rTop = THREE.MathUtils.lerp(0.72, 0.42, (i + 1) / segCount);
      const seg = new THREE.Mesh(
        new THREE.CylinderGeometry(rTop, rBot, segH + 0.012, 14),
        i % 2 === 0 ? whiteStripeMat : redStripeMat
      );
      seg.position.set(-0.22, 0.7 + segH * (i + 0.5), -0.2);
      seg.castShadow = true;
      seg.receiveShadow = true;
      g.add(seg);
    }

    const balcony = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.46, 0.12, 16), blackRailMat);
    balcony.position.set(-0.22, 3.2, -0.2);
    const railRing = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.025, 8, 28), blackRailMat);
    railRing.rotation.x = Math.PI / 2;
    railRing.position.set(-0.22, 3.36, -0.2);

    const lanternCore = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.46, 16), lanternCoreMat);
    lanternCore.position.set(-0.22, 3.48, -0.2);

    const redCap = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.46, 16), redStripeMat);
    redCap.position.set(-0.22, 3.92, -0.2);
    redCap.castShadow = true;
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), blackRailMat);
    finial.position.set(-0.22, 4.18, -0.2);

    g.add(balcony, railRing, lanternCore, redCap, finial);

    const beamLen = 3.85;
    const makeLightCone = (dirSign) => {
      const cGeo = new THREE.ConeGeometry(0.86, beamLen, 24, 1, true);
      cGeo.translate(0, -beamLen * 0.5, 0);
      cGeo.rotateX(dirSign * (Math.PI / 2));
      return cGeo;
    };
    this.beamMat = new THREE.MeshBasicMaterial({
      map: this._getBeamFadeTexture(),
      color: 0xffcf6e,
      transparent: true,
      opacity: 0.22,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: false
    });
    const beamPivot = new THREE.Group();
    beamPivot.position.set(-0.22, 3.48, -0.2);
    beamPivot.add(new THREE.Mesh(makeLightCone(1), this.beamMat));
    beamPivot.add(new THREE.Mesh(makeLightCone(-1), this.beamMat));
    g.add(beamPivot);

    this._addNightLight(g, 0xffca6b, 3.4, 12.0, [-0.22, 3.55, -0.2], 0.95);
    this.animators.push((t) => {
      beamPivot.rotation.y = t * 0.55;
      const wantAdditive = this.themeMix > 0.35;
      const nextBlend = wantAdditive ? THREE.AdditiveBlending : THREE.NormalBlending;
      if (this.beamMat.blending !== nextBlend) {
        this.beamMat.blending = nextBlend;
        this.beamMat.needsUpdate = true;
      }
      this.beamMat.opacity = THREE.MathUtils.lerp(0.24, 0.48, this.themeMix);
      const waveScale = 1.0 + Math.sin(t * 1.8) * 0.025;
      foamRing.scale.set(1.06 * waveScale, 0.96 * waveScale, 0.5);
    });
  }

  // 动态卫星展岛（供未来新增 3D 作品零建模自动生成悬浮画廊框，兼容 file:// 本地直开）
  _buildSatellitePedestal(g, isl) {
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.65 });
    let tex;
    if (window.location.protocol === "file:") {
      const c = document.createElement("canvas");
      c.width = 256;
      c.height = 160;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#1d2636";
      ctx.fillRect(0, 0, 256, 160);
      ctx.strokeStyle = "rgba(255,255,255,0.4)";
      ctx.strokeRect(14, 14, 228, 132);
      tex = new THREE.CanvasTexture(c);
    } else {
      tex = new THREE.TextureLoader().load(`posters/${isl.workSlug}-shot.jpg`);
    }
    tex.colorSpace = THREE.SRGBColorSpace;
    const artMat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.18,
      roughness: 0.35
    });
    this._registerNightGlow(artMat, 0.15, 0.85);

    const monolith = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.35, 0.14), frameMat);
    monolith.position.y = 0.92;
    monolith.castShadow = true;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(1.92, 1.18), artMat);
    plane.position.set(0, 0.92, 0.08);
    g.add(monolith, plane);
  }

  // 切换白昼 / 星夜目标状态
  setTheme(mode) {
    this.themeTarget = mode === "night" ? 1 : 0;
    this._markActive(2400);
  }

  _markActive(durationMs = 2000) {
    const until = performance.now() + durationMs;
    if (until > this._activeUntil) this._activeUntil = until;
  }

  // 飞往指定岛屿特写机位（桌面端自动微偏构图，为右侧展签面板留出黄金呼吸感）
  flyToIsland(islandId) {
    const entry = this.islandEntries.get(islandId);
    if (!entry) return;
    this.activeIslandId = islandId;
    const { data, root } = entry;
    const base = root.position;
    const scale = this.isMobile ? 1.28 : 1.14;

    const toPos = new THREE.Vector3(
      base.x + data.camOffset[0] * scale,
      base.y + data.camOffset[1] * scale,
      base.z + data.camOffset[2] * scale
    );
    const toTarget = new THREE.Vector3(
      base.x + data.lookOffset[0],
      base.y + data.lookOffset[1] - 0.32,
      base.z + data.lookOffset[2]
    );

    if (!this.isMobile) {
      const viewDir = new THREE.Vector3().subVectors(toTarget, toPos).normalize();
      const rightVec = new THREE.Vector3().crossVectors(viewDir, new THREE.Vector3(0, 1, 0)).normalize();
      toTarget.addScaledVector(rightVec, 1.55);
      toPos.addScaledVector(rightVec, 1.15);
    }

    this._startFlight(toPos, toTarget, 1.18);
  }

  // 退回全景俯瞰视角
  flyToOverview() {
    this.activeIslandId = null;
    const toPos = this.isMobile ? new THREE.Vector3(4.2, 26.5, 42.5) : OVERVIEW_POS.clone();
    this._startFlight(toPos, OVERVIEW_TARGET.clone(), 1.15);
  }

  _startFlight(toPos, toTarget, duration = 1.15) {
    this._markActive(duration * 1000 + 1200);
    this.flight = {
      fromPos: this.camera.position.clone(),
      toPos,
      fromTarget: this.controls.target.clone(),
      toTarget,
      elapsed: 0,
      duration
    };
  }

  // 打开站内沉浸试玩窗或切换后台标签页时挂起群岛 WebGL 渲染，彻底释放显卡
  setPaused(paused) {
    this.userPaused = Boolean(paused);
    this._syncRunState();
  }

  _syncRunState() {
    const shouldPause = this.userPaused || this.docHidden;
    if (this.paused === shouldPause) return;
    this.paused = shouldPause;
    if (shouldPause) {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    } else {
      this.clock.getDelta();
      this._lastFrameMs = 0;
      this._markActive(2200);
      this.start();
    }
  }

  _bindEvents() {
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const dom = this.renderer.domElement;
    dom.addEventListener("pointerdown", (e) => {
      downX = e.clientX;
      downY = e.clientY;
      this._markActive(2500);
    });

    dom.addEventListener("pointermove", (e) => {
      this._markActive(1500);
      if (e.buttons !== 0) return;
      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this._pointerDirty = true;
    });

    dom.addEventListener(
      "wheel",
      () => {
        this._markActive(2000);
      },
      { passive: true }
    );

    dom.addEventListener("pointerup", (e) => {
      this._markActive(2000);
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 6) return; // 区分拖拽环视与点击登岛
      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.pickables, false);
      if (hits.length) {
        const id = hits[0].object.userData.islandId;
        if (this.onSelectIsland) this.onSelectIsland(id);
      }
    });

    this._onVisibilityChange = () => {
      this.docHidden = document.hidden;
      this._syncRunState();
    };
    document.addEventListener("visibilitychange", this._onVisibilityChange);

    this._onResize = () => {
      this._markActive(2000);
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.25 : 1.5);
      const composerDpr = Math.min(dpr, 1.15);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h);
      if (this.composer) {
        this.composer.setPixelRatio(composerDpr);
        this.composer.setSize(w, h);
      }
      if (this.bloomPass) {
        this.bloomPass.resolution.set(Math.max(1, Math.round(w * 0.75)), Math.max(1, Math.round(h * 0.75)));
      }
      this.renderer.shadowMap.needsUpdate = true;
    };
    window.addEventListener("resize", this._onResize);
  }

  _updateThemeLighting(dt) {
    if (Math.abs(this.themeTarget - this.themeMix) < 0.001) {
      this.themeMix = this.themeTarget;
    } else {
      this.themeMix += (this.themeTarget - this.themeMix) * Math.min(1, dt * 3.4);
    }
    const m = this.themeMix;

    // 天穹三段渐变与空间空气雾平滑插值
    const sc = this.skyColors;
    this.skyUniforms.uTopColor.value.copy(sc.dayTop).lerp(sc.nightTop, m);
    this.skyUniforms.uHorizonColor.value.copy(sc.dayHorizon).lerp(sc.nightHorizon, m);
    this.skyUniforms.uBottomColor.value.copy(sc.dayBottom).lerp(sc.nightBottom, m);
    this.fog.color.copy(sc.dayFog).lerp(sc.nightFog, m);

    // 色调映射曝光与星夜按需 Soft Bloom 泛光平滑插值（白昼 m=0 直接跳过 Composer 走原生 MSAA）
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(1.04, 1.0, m);
    if (this.bloomPass) {
      this.bloomPass.threshold = THREE.MathUtils.lerp(1.08, 0.82, m);
      this.bloomPass.strength = THREE.MathUtils.lerp(0.0, 0.58, m);
    }

    // 高对比三点光照插值（白昼强暖阳 + 克制半球光，拉出清晰立体阴影）
    this.dirLight.intensity = THREE.MathUtils.lerp(2.85, 0.82, m);
    this.dirLight.color.copy(sc.daySun).lerp(sc.nightMoon, m);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.56, 0.36, m);
    this.hemiLight.color.copy(sc.dayHemiSky).lerp(sc.nightHemiSky, m);
    this.hemiLight.groundColor.copy(sc.dayHemiGnd).lerp(sc.nightHemiGnd, m);
    this.rimLight.intensity = THREE.MathUtils.lerp(0.42, 0.34, m);

    // 不透明立体雕塑云与底层远景薄云海昼夜过渡
    if (this.sculptCloudMat) {
      this.sculptCloudMat.color.copy(this.sculptCloudDayCol).lerp(this.sculptCloudNightCol, m);
      this.sculptCloudMat.emissive.setRGB(0, 0, 0).lerp(this.sculptCloudNightEm, m);
    }
    for (const fm of this.featherMists) {
      fm.mat.opacity = fm.baseOpacity * THREE.MathUtils.lerp(1.0, 0.35, m);
    }
    this.baseOrbitMat.color.copy(this.orbitColorDay).lerp(this.orbitColorNight, m);
    this.baseOrbitMat.opacity = THREE.MathUtils.lerp(0.65, 0.38, m);
    this.moteMat.opacity = THREE.MathUtils.lerp(0.38, 0.74, m);
    this.moteMat.size = THREE.MathUtils.lerp(0.22, 0.3, m);
    this.starMat.opacity = m * 0.85;

    // 建筑夜景光源按需激活（白昼关闭 PointLight，消除全场景逐像素 8 盏 PBR 点光源循环开销）
    const showNightLights = m > 0.01;
    for (const nl of this.nightLights) {
      nl.light.visible = showNightLights;
      if (showNightLights) {
        nl.light.intensity = nl.maxIntensity * m;
      }
    }
    for (const ne of this.nightEmissives) {
      ne.material.emissiveIntensity = THREE.MathUtils.lerp(ne.dayIntensity, ne.nightIntensity, m);
    }
  }

  _projectMarkers() {
    if (!this.onMarkersUpdate) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const proj = this._tmpVecA;
    if (!this._projectedList) this._projectedList = [];
    const list = this._projectedList;
    let idx = 0;

    this.islandEntries.forEach((entry, id) => {
      proj.copy(entry.root.position);
      proj.y += entry.labelHeight;
      proj.project(this.camera);
      const visible = proj.z < 1 && proj.x > -1.08 && proj.x < 1.08 && proj.y > -1.08 && proj.y < 1.08;
      let slot = list[idx];
      if (!slot) {
        slot = { id, x: 0, y: 0, visible: false };
        list[idx] = slot;
      }
      slot.id = id;
      slot.x = (proj.x * 0.5 + 0.5) * w;
      slot.y = (-proj.y * 0.5 + 0.5) * h;
      slot.visible = visible;
      idx++;
    });
    list.length = idx;

    this.onMarkersUpdate(list);
  }

  start() {
    if (this.rafId || this.paused) return;
    const tick = (now) => {
      if (this.paused) return;
      this.rafId = requestAnimationFrame(tick);

      // 智能帧率限制：交互/推镜/昼夜过渡期上限 60fps（拒绝 144Hz/240Hz 空跑满载），静置呼吸期自动降至 30fps
      const isBusy =
        now < this._activeUntil ||
        this.flight !== null ||
        Math.abs(this.themeTarget - this.themeMix) > 0.002;
      const minInterval = isBusy ? 13.5 : 32.0;
      if (this._lastFrameMs && now - this._lastFrameMs < minInterval) {
        return;
      }
      this._lastFrameMs = now;
      this._frameCount++;

      const dt = Math.min(this.clock.getDelta(), 0.06);
      this.elapsed += dt;
      const t = this.elapsed;

      // 鼠标拾取降频至每渲染帧最多 1 次，避免高回报率鼠标每毫秒同步射线检测
      if (this._pointerDirty) {
        this._pointerDirty = false;
        this.raycaster.setFromCamera(this.pointer, this.camera);
        const hits = this.raycaster.intersectObjects(this.pickables, false);
        const hitId = hits.length ? hits[0].object.userData.islandId : null;
        if (hitId !== this.hoveredId) {
          this.hoveredId = hitId;
          this.renderer.domElement.style.cursor = hitId ? "pointer" : "grab";
        }
      }

      // 岛屿静谧呼吸悬浮 + Hover/选中平滑上浮、聚焦光环与连接航线提亮反馈
      let hoverAnimating = false;
      this.islandEntries.forEach((entry, id) => {
        const isFocus = id === this.hoveredId || id === this.activeIslandId;
        const targetHover = isFocus ? 1 : 0;
        if (Math.abs(targetHover - entry.hoverMix) > 0.004) hoverAnimating = true;
        entry.hoverMix += (targetHover - entry.hoverMix) * Math.min(1, dt * 7.5);

        const breath = Math.sin(t * 0.68 + entry.phase) * 0.1;
        entry.root.position.y = entry.baseY + breath + entry.hoverMix * 0.25;

        if (entry.haloMat) {
          const pulse = 0.85 + Math.sin(t * 2.6 + entry.phase) * 0.15;
          entry.haloMat.opacity = entry.hoverMix * THREE.MathUtils.lerp(0.45, 0.72, this.themeMix) * pulse;
          const hs = 0.96 + entry.hoverMix * 0.06;
          entry.haloGroup.scale.set(hs, 1, hs);
        }
        if (entry.routeMat) {
          entry.routeMat.color.setHex(0xd6b07c).lerp(this._tmpNightRouteCol, this.themeMix);
          const baseOp = THREE.MathUtils.lerp(0.62, 0.52, this.themeMix);
          const hiOp = 0.98;
          entry.routeMat.opacity = THREE.MathUtils.lerp(baseOp, hiOp, entry.hoverMix);
        }
      });

      // 中前景不透明立体低模雕塑云平滑漂移（远端边界平滑缩放，零透明叠圈伪影）
      for (const sc of this.sculptClouds) {
        sc.mesh.position.x += sc.speed * dt;
        if (sc.mesh.position.x > sc.span) sc.mesh.position.x = -sc.span;
        sc.mesh.position.y = sc.baseY + Math.sin(t * 0.42 + sc.phase) * 0.14;
        const edgeScale = THREE.MathUtils.clamp((sc.span - Math.abs(sc.mesh.position.x)) / 4.5, 0.001, 1);
        sc.mesh.scale.setScalar(edgeScale);
      }

      // 远景底层羽化薄云海缓慢飘移
      for (const fm of this.featherMists) {
        fm.mesh.position.x += fm.speed * dt;
        if (fm.mesh.position.x > fm.span) fm.mesh.position.x = -fm.span;
      }

      // 低模热气球柔和上下呼吸浮动 + 迷你小飞艇外圈巡航
      if (this.balloons) {
        for (const b of this.balloons) {
          b.mesh.position.y = b.baseY + Math.sin(t * 0.65 + b.phase) * 0.28;
          b.mesh.position.x = b.baseX + Math.cos(t * 0.3 + b.phase) * 0.35;
          b.mesh.rotation.y = Math.sin(t * 0.25 + b.phase) * 0.2;
        }
      }
      if (this.airship) {
        const as = this.airship;
        const u = (t * as.speed) % 1;
        const pNow = this._tmpVecA;
        const pLook = this._tmpVecB;
        const pHist = this._tmpVecC;
        as.curve.getPointAt(u, pNow);
        as.curve.getPointAt((u + 0.008) % 1, pLook);
        as.mesh.position.copy(pNow);
        as.mesh.lookAt(pLook);
        const arr = as.trailGeo.attributes.position.array;
        for (let s = 0; s < as.trailSteps; s++) {
          const hu = (u - s * 0.0045 + 1) % 1;
          as.curve.getPointAt(hu, pHist);
          arr[s * 3] = pHist.x;
          arr[s * 3 + 1] = pHist.y - 0.1;
          arr[s * 3 + 2] = pHist.z;
        }
        as.trailGeo.attributes.position.needsUpdate = true;
      }

      // 空气浮尘 / 夜晚萤火粒子缓慢漂浮
      if (this.moteGeo) {
        const mArr = this.moteGeo.attributes.position.array;
        for (let i = 0; i < this.moteSeeds.length; i++) {
          const ms = this.moteSeeds[i];
          mArr[i * 3] = ms.baseX + Math.sin(t * ms.speed + ms.phase) * 0.45;
          mArr[i * 3 + 1] = ms.baseY + Math.cos(t * ms.speed * 0.8 + ms.phase) * 0.35;
        }
        this.moteGeo.attributes.position.needsUpdate = true;
      }

      for (const fn of this.animators) fn(t);

      // 丝滑三次缓动推镜
      if (this.flight) {
        this.flight.elapsed += dt;
        const u = Math.min(1, this.flight.elapsed / this.flight.duration);
        const ease = 1 - Math.pow(1 - u, 3.2);
        this.camera.position.lerpVectors(this.flight.fromPos, this.flight.toPos, ease);
        this.controls.target.lerpVectors(this.flight.fromTarget, this.flight.toTarget, ease);
        if (u >= 1) this.flight = null;
      }

      this._updateThemeLighting(dt);
      this.controls.update();

      // 主太阳方位固定，岛屿阴影仅做微幅呼吸，降频刷新阴影贴图省去 85%+ 阴影几何绘制
      const shadowStep = hoverAnimating ? 3 : 8;
      if (this._frameCount % shadowStep === 0) {
        this.renderer.shadowMap.needsUpdate = true;
      }

      if (this.composer && this.themeMix > 0.005) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
      this._projectMarkers();
    };
    this.rafId = requestAnimationFrame(tick);
  }

  // 完整释放 GPU 几何体、材质、纹理与后处理缓冲
  dispose() {
    this.setPaused(true);
    if (this._onResize) window.removeEventListener("resize", this._onResize);
    if (this._onVisibilityChange) document.removeEventListener("visibilitychange", this._onVisibilityChange);
    if (this.controls) this.controls.dispose();
    this.scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m.map) m.map.dispose();
          if (m.emissiveMap && m.emissiveMap !== m.map) m.emissiveMap.dispose();
          m.dispose();
        }
      }
    });
    if (this.bloomPass && this.bloomPass.dispose) this.bloomPass.dispose();
    if (this.composer && this.composer.dispose) this.composer.dispose();
    this.renderer.dispose();
  }
}

window.ArchipelagoWorld = ArchipelagoWorld;
})();
