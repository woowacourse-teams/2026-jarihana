import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { models } from "./tree-assets.js";
import { makeSlots, createTreeDecorations } from "./tree-ornaments.js";

const TAU = Math.PI * 2;
const BANDS = { all: "전체", top: "상단", middle: "중단", bottom: "하단" };

function randomGenerator(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function glowMap() {
  const c = document.createElement("canvas");
  c.width = c.height = 96;
  const ctx = c.getContext("2d");
  const gradient = ctx.createRadialGradient(48, 48, 0, 48, 48, 47);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.1, "rgba(255,255,255,.8)");
  gradient.addColorStop(0.35, "rgba(255,255,255,.25)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 96, 96);
  return new THREE.CanvasTexture(c);
}

function coloredPoints(scene, positions, color, map, size, opacity, additive = false) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color,
    map,
    size,
    transparent: true,
    opacity,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthWrite: false
  });
  const pts = new THREE.Points(geo, mat);
  scene.add(pts);
  return pts;
}

function makeSky(scene, random, halo) {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(78, 40, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        zenith: { value: new THREE.Color("#0a1e36") },
        horizon: { value: new THREE.Color("#405a71") },
        glow: { value: new THREE.Color("#9c7c81") }
      },
      vertexShader:
        "varying vec3 dir; void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `varying vec3 dir; uniform vec3 zenith,horizon,glow;
      void main(){vec3 d=normalize(dir);float h=clamp(d.y,0.,1.);
        float west=pow(max(dot(d,normalize(vec3(-.7,.01,-.7))),0.),6.);
        vec3 sky=mix(horizon,zenith,smoothstep(-.02,.26,h));
        sky=mix(sky,glow,.26*west*(1.-smoothstep(.04,.29,h)));
        vec3 moon=normalize(vec3(.32,.145,-1.)); float dist=length(d-moon);
        sky+=vec3(.28,.25,.16)*exp(-28.*dist);
        sky=mix(sky,vec3(1.,.94,.76),1.-smoothstep(.0165,.0178,dist));
        gl_FragColor=vec4(sky,1.);
        #include <colorspace_fragment>
      }`
    })
  );
  sky.renderOrder = -20;
  scene.add(sky);
  const stars = [];
  for (let i = 0; i < 660; i++) {
    const a = random() * TAU,
      y = 0.09 + random() * 0.84,
      flat = Math.sqrt(1 - y * y);
    stars.push(65 * Math.sin(a) * flat, 65 * y, 65 * Math.cos(a) * flat);
  }
  const points = coloredPoints(scene, stars, 0xfff2d5, halo, 0.22, 0.9, true);
  points.material.fog = false;
}

function makeMountains(scene, random) {
  // Two complete rings keep the horizon intact when the player turns to the back.
  for (let layer = 0; layer < 2; layer++) {
    const count = 104,
      radius = layer ? 30 : 42,
      ledge = [],
      vertices = [],
      colors = [];
    const base = new THREE.Color(layer ? "#274451" : "#40566a");
    const snow = new THREE.Color(layer ? "#608396" : "#8094a2");
    const drawFace = (a, b, c, color) => {
      vertices.push(...a, ...b, ...c);
      const shade = color.clone().multiplyScalar(0.87 + random() * 0.19);
      for (let t = 0; t < 3; t++) colors.push(shade.r, shade.g, shade.b);
    };
    for (let i = 0; i < count; i++) {
      const a = (i * TAU) / count,
        r = radius + random() * 3.7;
      const y =
        (layer ? 1.8 : 3.4) +
        Math.pow(0.5 + 0.5 * Math.cos(a * (layer ? 9 : 12) + layer * 2), 1.5) *
          (layer ? 2.6 : 3.7) +
        random() * 1.15;
      ledge.push([
        [Math.sin(a) * r, y, Math.cos(a) * r],
        [Math.sin(a) * (r - 2.4), y * 0.5, Math.cos(a) * (r - 2.4)],
        [Math.sin(a) * (r - 5), -0.75, Math.cos(a) * (r - 5)]
      ]);
    }
    for (let i = 0; i < count; i++) {
      const a = ledge[i],
        b = ledge[(i + 1) % count];
      drawFace(a[0], a[1], b[1], snow);
      drawFace(a[0], b[1], b[0], snow);
      drawFace(a[1], a[2], b[2], base);
      drawFace(a[1], b[2], b[1], base);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    scene.add(
      new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
      )
    );
  }
}

function makeForest(scene, random) {
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(54, 96),
    new THREE.MeshStandardMaterial({ color: "#6691a5", roughness: 1 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.035;
  scene.add(ground);
  const count = 175,
    id = new THREE.Object3D();
  const vertices = [],
    colors = [],
    radial = 11;
  function tri(a, b, c, color) {
    vertices.push(...a, ...b, ...c);
    const shade = new THREE.Color(color).multiplyScalar(0.88 + random() * 0.22);
    for (let i = 0; i < 3; i++) colors.push(shade.r, shade.g, shade.b);
  }
  // Jagged branch fans and irregular snow patches read as pines at this distance.
  for (let k = 0; k < 5; k++) {
    const peak = 0.55 + k * 0.116,
      base = 0.12 + k * 0.157,
      w = 1 - k * 0.165;
    const top = [0.016 * k, peak, 0.02 * Math.sin(k)],
      shoulders = [],
      tips = [];
    for (let i = 0; i < radial; i++) {
      const a = ((i + 0.5 * (k % 2)) * TAU) / radial;
      const reach = w * (0.75 + random() * 0.27);
      tips.push([Math.sin(a) * reach, base + random() * 0.075, Math.cos(a) * reach]);
      shoulders.push([
        Math.sin(a) * reach * 0.6,
        base + (peak - base) * (0.32 + random() * 0.36),
        Math.cos(a) * reach * 0.6
      ]);
    }
    for (let i = 0; i < radial; i++) {
      const j = (i + 1) % radial;
      const snow = i % 4 === 1 || k === 4 ? "#94afb9" : (i + k) % 3 === 0 ? "#698d96" : "#416c73";
      tri(top, shoulders[i], shoulders[j], snow);
      tri(shoulders[i], tips[i], tips[j], (i + k) % 3 ? "#345858" : "#65818a");
      tri(shoulders[i], tips[j], shoulders[j], (i + 2 * k) % 5 ? "#486d71" : "#95b2bd");
    }
  }
  const crown = new THREE.BufferGeometry();
  crown.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  crown.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  const pine = new THREE.InstancedMesh(
    crown,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    count
  );
  for (let i = 0; i < count; i++) {
    const angle = i * 2.39996 + random() * 0.23,
      r = 11 + random() * 17;
    const h = 1.2 + random() * 3.35,
      w = h * (0.16 + random() * 0.08);
    id.position.set(r * Math.sin(angle), -0.06, r * Math.cos(angle));
    id.scale.set(w, h, w);
    id.rotation.set(0, random() * TAU, 0);
    id.updateMatrix();
    pine.setMatrixAt(i, id.matrix);
  }
  scene.add(pine);
  // Small wind-carved mounds break up the floor without competing with the tree.
  const drifts = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshStandardMaterial({ color: "#769eaf", flatShading: true, roughness: 1 }),
    42
  );
  for (let i = 0; i < 42; i++) {
    const a = random() * TAU,
      r = 4 + random() * 15;
    id.position.set(Math.sin(a) * r, -0.04, Math.cos(a) * r);
    id.scale.set(0.35 + random() * 0.85, 0.07 + random() * 0.14, 0.25 + random() * 0.7);
    id.rotation.set(0, a, 0);
    id.updateMatrix();
    drifts.setMatrixAt(i, id.matrix);
  }
  scene.add(drifts);
}

function bindGlows(root) {
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    const list = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of list) {
      if (!/glow/i.test(m.name)) continue;
      if (!m.emissiveMap) m.emissiveMap = m.map;
      if (m.emissive) m.emissive.set(0xffe7ba);
      m.emissiveIntensity = 2.35;
    }
  });
}

function shortestTurn(from, to) {
  return THREE.MathUtils.euclideanModulo(to - from + Math.PI, TAU) - Math.PI;
}

function disposeTrees(trees) {
  const resources = new Set();
  for (const tree of trees)
    tree.traverse((node) => {
      if (node.isInstancedMesh) resources.add(node);
      if (node.geometry) resources.add(node.geometry);
      if (!node.material) return;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        if (resources.has(material)) continue;
        resources.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
      }
    });
  for (const resource of resources) resource.dispose();
}

export async function createTreeScene(container, { onSlot, onRotate, signal } = {}) {
  signal?.throwIfAborted();
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: "high-performance"
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  const canvas = renderer.domElement;
  canvas.style.cssText =
    "position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:grab";
  canvas.dataset.phCaptureAttributeAction = "christmas_tree_rotate";
  canvas.setAttribute("aria-label", "좌우로 드래그하여 보는 크리스마스트리");
  if (getComputedStyle(container).position === "static") container.style.position = "relative";
  container.append(canvas);

  const scene = new THREE.Scene();
  const loadedModels = [];
  const lifecycle = new AbortController();
  const listeners = { signal: lifecycle.signal };
  let frameId = 0,
    observer,
    markerLayer,
    authorTooltip,
    decorations;
  function destroy() {
    if (lifecycle.signal.aborted) return;
    lifecycle.abort();
    signal?.removeEventListener("abort", destroy);
    cancelAnimationFrame(frameId);
    observer?.disconnect();
    markerLayer?.remove();
    authorTooltip?.remove();
    canvas.remove();
    decorations?.dispose();
    disposeTrees([scene, ...loadedModels]);
    renderer.dispose();
    renderer.forceContextLoss();
  }
  signal?.addEventListener("abort", destroy, { once: true });

  scene.background = new THREE.Color("#536879");
  scene.fog = new THREE.FogExp2(0x49657a, 0.024);
  const camera = new THREE.PerspectiveCamera(39, 1, 0.06, 165);
  const random = randomGenerator(91323),
    halo = glowMap();
  makeSky(scene, random, halo);
  makeMountains(scene, random);
  makeForest(scene, random);
  const light = new THREE.HemisphereLight(0xbdd9ee, 0x938d82, 0.92);
  scene.add(light);
  const key = new THREE.DirectionalLight(0xffe7ba, 1.58);
  key.position.set(-3, 7, 4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9cbce7, 1.35);
  rim.position.set(3, 5, -4);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xf5cfaa, 0.43);
  fill.position.set(1, 3, 2);
  scene.add(fill);

  const loader = new GLTFLoader();
  const loaded = await Promise.all(
    Object.entries(models).map(async ([type, url]) => {
      const gltf = await loader.loadAsync(url);
      if (lifecycle.signal.aborted) {
        disposeTrees([gltf.scene]);
        lifecycle.signal.throwIfAborted();
      }
      loadedModels.push(gltf.scene);
      if (type === "lantern") bindGlows(gltf.scene);
      return [type, gltf.scene];
    })
  ).catch((error) => {
    destroy();
    throw error;
  });
  lifecycle.signal.throwIfAborted();
  const library = Object.fromEntries(loaded);
  const tree = library.tree;
  scene.add(tree);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.75, 3.15),
    new THREE.MeshBasicMaterial({
      map: halo,
      color: "#334952",
      transparent: true,
      opacity: 0.82,
      depthWrite: false
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.018;
  scene.add(shadow);
  const slots = makeSlots(tree),
    byId = new Map(slots.map((s) => [s.id, s]));
  const treeMeshes = [];
  tree.traverse((node) => {
    if (node.isMesh) treeMeshes.push(node);
  });
  decorations = createTreeDecorations(tree, slots, library, { highlightLetters: true });
  const snowfall = [];
  for (let i = 0; i < 190; i++)
    snowfall.push((random() - 0.5) * 23, random() * 12, (random() - 0.5) * 23);
  const flakes = coloredPoints(scene, snowfall, 0xfff9ed, halo, 0.047, 0.72);
  const snowPositions = flakes.geometry.attributes.position;

  markerLayer = document.createElement("div");
  markerLayer.setAttribute("role", "group");
  markerLayer.setAttribute("aria-label", "장식을 걸 수 있는 가지");
  markerLayer.style.cssText =
    "position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:2;";
  const style = document.createElement("style");
  style.textContent = `
    .kaykit-branch{position:absolute;left:0;top:0;width:25px;height:25px;padding:0;border:0;background:transparent;border-radius:50%;cursor:pointer;pointer-events:auto;z-index:1;touch-action:none;}
    .kaykit-branch::after{content:"";position:absolute;left:50%;top:50%;width:7px;height:7px;transform:translate(-50%,-50%);border-radius:50%;border:1.3px solid rgba(255,245,210,.84);background:rgba(30,61,52,.65);box-shadow:0 1px 3px #15392e96;transition:background .15s,box-shadow .15s;}
    .kaykit-branch:hover::after,.kaykit-branch:focus-visible::after,.kaykit-branch[data-selected=true]::after{width:12px;height:12px;background:#ffe7a5;border:2px solid #fffaf0;box-shadow:0 0 0 4px #b98a5270,0 0 12px #ffe4a2;}
    .kaykit-branch[data-occupied=true]:not([data-selected=true])::after{background:#e6b85e;border-color:#fff1c1;}
    .kaykit-branch[data-letter=true]{z-index:2;}
    .kaykit-branch[data-letter=true]::after,.kaykit-branch[data-author]::after{display:none;}
    .kaykit-branch:focus-visible{outline:1px solid #fff5dc;outline-offset:2px}
    .kaykit-branch[hidden]{display:none!important;}
    @media(pointer:coarse){.kaykit-branch{width:32px;height:32px;}.kaykit-branch::after{width:8px;height:8px;}}
  `;
  authorTooltip = document.createElement("span");
  authorTooltip.className = "tree-letter-author";
  authorTooltip.setAttribute("aria-hidden", "true");
  authorTooltip.hidden = true;
  container.append(authorTooltip);
  markerLayer.append(style);
  container.append(markerLayer);
  for (const slot of slots) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "kaykit-branch";
    button.dataset.slotId = slot.id;
    button.dataset.band = slot.band;
    button.hidden = true;
    button.setAttribute(
      "aria-label",
      BANDS[slot.band] + " 가지 " + (slot.row + 1) + "-" + (slot.index + 1)
    );
    button.dataset.phCaptureAttributeAction = "christmas_tree_branch_select";
    slot.button = button;
    markerLayer.append(button);
    button.addEventListener(
      "focus",
      () => {
        if (occupied.has(slot.id)) setHoveredOrnament(slot.id, button.dataset.part);
      },
      listeners
    );
    button.addEventListener("blur", () => setHoveredOrnament(null), listeners);
    button.addEventListener(
      "click",
      () => {
        if (performance.now() > suppressClickUntil) onSlot?.(slot.id, button.dataset.part);
      },
      listeners
    );
  }

  let width = 0,
    height = 0,
    dimChanged = true,
    markDirty = true,
    editing = false,
    selected = null,
    ownSlot = null,
    ownCanRead = false,
    ownAuthor = "나";
  let occupied = new Map(),
    crewBySlot = new Map();
  let curAngle = 0,
    targetAngle = 0,
    curY = 2.06,
    targetY = 2.06;
  let curZoom = 1,
    targetZoom = 1,
    activeBand = "all";
  let pointer = null,
    suppressClickUntil = 0,
    hoveredSlot = null,
    hoveredPart = null;
  const project = new THREE.Vector3();
  const ornamentRay = new THREE.Raycaster(),
    cursor = new THREE.Vector2();
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function updateMarkers() {
    const rendered = [];
    for (const s of slots) {
      const ornament = occupied.get(s.id);
      const letterMarker = canReadLetter(s.id) && (crewBySlot.has(s.id) || ornament.model === ornament.letter);
      const part = letterMarker ? "letter" : ornament ? "ornament" : "branch";
      const center = part === "letter" ? ornament.center : ornament?.modelCenter ?? s.point;
      let show =
        (editing || Boolean(ornament) || s.id === selected) &&
        (activeBand === "all" || s.band === activeBand || s.id === selected);
      const angle = Math.atan2(center.x, center.z);
      const d = Math.cos(angle - curAngle);
      if (d < 0.28) show = false;
      if (show) {
        project.copy(center).project(camera);
        const x = (project.x * 0.5 + 0.5) * width,
          y = (-project.y * 0.5 + 0.5) * height;
        if (
          project.z > 1 ||
          project.z < -1 ||
          x < 14 ||
          x > width - 14 ||
          y < 28 ||
          y > height - 36
        )
          show = false;
        if (show)
          rendered.push({
            s,
            x,
            y,
            d,
            part,
            priority: s.id === selected ? 4 : ornament ? 3 : 0
          });
      }
    }
    rendered.sort((a, b) => b.priority - a.priority || b.d - a.d);
    const visible = new Set(),
      centers = [];
    const gap = Math.min(width, height) < 510 ? 24 : 27;
    for (const { s, x, y, part } of rendered) {
      if (centers.some((p) => (p.x - x) ** 2 + (p.y - y) ** 2 < gap * gap)) continue;
      centers.push({ x, y });
      visible.add(s.id);
      s.button.style.left = x.toFixed(1) + "px";
      s.button.style.top = y.toFixed(1) + "px";
      s.button.style.transform = "translate(-50%,-50%)";
      s.button.dataset.selected = String(s.id === selected);
      s.button.dataset.occupied = String(occupied.has(s.id));
      const author = crewBySlot.get(s.id);
      s.button.dataset.part = part;
      const readable = part === "letter";
      s.button.dataset.note = String(readable);
      if (readable) {
        s.button.setAttribute("aria-controls", "tree-editor-crew-note");
        s.button.setAttribute("aria-haspopup", "dialog");
      } else {
        s.button.removeAttribute("aria-controls");
        s.button.removeAttribute("aria-haspopup");
        s.button.removeAttribute("aria-expanded");
      }
      s.button.setAttribute(
        "aria-label",
        readable
          ? (author ? `${author} 님이 남긴 글 보기` : "내 편지 보기")
          : s.id === ownSlot
            ? "내 장식 선택"
            : author
              ? `${author} 님이 단 장식`
              : `${BANDS[s.band]} 가지 ${s.row + 1}-${s.index + 1}`
      );
    }
    for (const s of slots) s.button.hidden = !visible.has(s.id);
  }
  function resize() {
    const rect = container.getBoundingClientRect();
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    dimChanged = true;
    markDirty = true;
  }
  observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  function setBand(band) {
    if (!Object.hasOwn(BANDS, band)) return;
    setHoveredOrnament(null);
    activeBand = band;
    targetY = { all: 2.06, top: 3.0, middle: 1.88, bottom: 0.97 }[band];
    targetZoom = band === "all" ? 1 : 0.64;
    markDirty = true;
  }
  function focusSlot(id) {
    const s = byId.get(id);
    if (!s) return;
    setHoveredOrnament(null);
    activeBand = s.band;
    const ornament = occupied.get(id);
    const center = ornament?.hasLetter ? ornament.center : null;
    const middleAngle = center
      ? s.angle + shortestTurn(s.angle, Math.atan2(center.x, center.z)) * 0.5
      : s.angle;
    targetAngle = curAngle + shortestTurn(curAngle, middleAngle);
    targetY = center ? (s.point.y + center.y) / 2 : s.point.y;
    targetZoom = 0.61;
    markDirty = true;
  }
  function setDecorations(list = []) {
    setHoveredOrnament(null);
    occupied = decorations.setDecorations(list);
    crewBySlot = new Map(
      list
        .filter((item) => item.author && occupied.has(item.slot))
        .map((item) => [item.slot, item.author])
    );
    for (const slot of slots) {
      const author = crewBySlot.get(slot.id);
      slot.button.dataset.letter = String(occupied.get(slot.id)?.hasLetter ?? false);
      if (author) slot.button.dataset.author = author;
      else delete slot.button.dataset.author;
    }
    updateHighlights();
    markDirty = true;
  }
  function canReadLetter(id) {
    return Boolean(occupied.get(id)?.hasLetter) && (crewBySlot.has(id) || (id === ownSlot && ownCanRead));
  }
  function updateHighlights() {
    for (const [id, ornament] of occupied) {
      const hovered = id === hoveredSlot;
      decorations.setLetterRim(ornament, canReadLetter(id), hovered && hoveredPart === "letter");
      decorations.setOrnamentHighlight(ornament, (hovered && hoveredPart === "ornament") || (id === selected && id === ownSlot));
    }
  }
  function setHoveredOrnament(id, part = null) {
    if (id === hoveredSlot && part === hoveredPart) return;
    hoveredSlot = id;
    hoveredPart = part;
    markDirty = true;
    canvas.style.cursor = id ? "pointer" : "grab";
    updateHighlights();
    updateAuthorTooltip();
  }
  function updateAuthorTooltip() {
    const ornament = occupied.get(hoveredSlot);
    authorTooltip.hidden = !ornament;
    if (!ornament) return;
    project.copy(hoveredPart === "letter" ? ornament.center : ornament.modelCenter).project(camera);
    const x = (project.x * 0.5 + 0.5) * width;
    const y = (-project.y * 0.5 + 0.5) * height;
    const author = crewBySlot.get(hoveredSlot) || ownAuthor;
    authorTooltip.textContent = hoveredPart === "letter"
      ? author + "의 편지"
      : hoveredSlot === ownSlot ? "내 장식" : author + " 님이 단 장식";
    authorTooltip.style.left = Math.max(80, Math.min(width - 80, x)) + "px";
    authorTooltip.style.top = Math.max(42, y - 24) + "px";
  }
  function ornamentAt(x, y) {
    cursor.set((x / width) * 2 - 1, 1 - (y / height) * 2);
    ornamentRay.setFromCamera(cursor, camera);
    let nearest = null;
    for (const [id, ornament] of occupied) {
      const modelHit = ornamentRay.intersectObject(ornament.model, true)[0];
      const letterHit = canReadLetter(id) ? ornamentRay.intersectObject(ornament.letter, true)[0] : null;
      const part = letterHit && (!modelHit || letterHit.distance <= modelHit.distance) ? "letter" : "ornament";
      const hit = part === "letter" ? letterHit : modelHit;
      if (hit && (!nearest || hit.distance < nearest.distance)) {
        nearest = { id, part, distance: hit.distance };
      }
    }
    const treeHit = nearest && ornamentRay.intersectObjects(treeMeshes, false)[0];
    return treeHit && treeHit.distance < nearest.distance ? null : nearest;
  }
  function hoverAt(e) {
    const button = e.target.closest?.(".kaykit-branch");
    const rect = container.getBoundingClientRect();
    const hit = button ? null : ornamentAt(e.clientX - rect.left, e.clientY - rect.top);
    const id = hit?.id ?? button?.dataset.slotId;
    const part = hit?.part ?? button?.dataset.part;
    setHoveredOrnament(occupied.has(id) ? id : null, occupied.has(id) ? part : null);
  }
  function turn(degrees) {
    setHoveredOrnament(null);
    targetAngle += THREE.MathUtils.degToRad(degrees);
    markDirty = true;
  }
  function pointerDown(e) {
    if (!e.isPrimary || e.button !== 0) return;
    pointer = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      angle: curAngle,
      moved: false,
      hit: e.target.closest?.(".kaykit-branch")
    };
    if (!pointer.hit) container.setPointerCapture(e.pointerId);
  }
  function pointerMove(e) {
    if (!pointer) {
      if (e.pointerType !== "touch") hoverAt(e);
      return;
    }
    if (e.pointerId !== pointer.id) return;
    const dx = e.clientX - pointer.x,
      dy = e.clientY - pointer.y;
    if (Math.abs(dx) + Math.abs(dy) < 5 && !pointer.moved) return;
    setHoveredOrnament(null);
    pointer.moved = true;
    suppressClickUntil = performance.now() + 160;
    if (!container.hasPointerCapture(e.pointerId)) container.setPointerCapture(e.pointerId);
    curAngle = targetAngle = pointer.angle - (dx * TAU) / Math.max(285, width * 0.79);
    canvas.style.cursor = "grabbing";
    markDirty = true;
  }
  function pointerEnd(e) {
    if (!pointer || pointer.id !== e.pointerId) return;
    if (pointer.moved) suppressClickUntil = performance.now() + 160;
    if (e.type === "pointerup" && !pointer.moved && !pointer.hit) {
      const rect = container.getBoundingClientRect(),
        x = e.clientX - rect.left,
        y = e.clientY - rect.top;
      const hit = ornamentAt(x, y);
      if (hit) onSlot?.(hit.id, hit.part);
      else if (editing) {
        let nearest = null,
          ds = (window.matchMedia("(pointer:coarse)").matches ? 44 : 38) ** 2;
        for (const s of slots) {
          if (s.button.hidden || occupied.has(s.id)) continue;
          const d =
            (parseFloat(s.button.style.left) - x) ** 2 + (parseFloat(s.button.style.top) - y) ** 2;
          if (d < ds) {
            nearest = s;
            ds = d;
          }
        }
        if (nearest) onSlot?.(nearest.id);
      }
    }
    if (container.hasPointerCapture(e.pointerId)) container.releasePointerCapture(e.pointerId);
    pointer = null;
    setHoveredOrnament(null);
    canvas.style.cursor = "grab";
  }
  container.addEventListener("pointerleave", () => setHoveredOrnament(null), listeners);
  container.addEventListener("pointerdown", pointerDown, listeners);
  container.addEventListener("pointermove", pointerMove, listeners);
  container.addEventListener("pointerup", pointerEnd, listeners);
  container.addEventListener("pointercancel", pointerEnd, listeners);
  let previous = 0,
    lastReported = null;
  function tick(time) {
    if (lifecycle.signal.aborted) return;
    frameId = requestAnimationFrame(tick);
    if (document.hidden || time - previous < 30) return;
    const dt = Math.min((time - previous) / 1000, 0.1);
    previous = time;
    const fraction = reducedMotion ? 1 : 1 - Math.exp(-dt * 9);
    const moved =
      Math.abs(targetAngle - curAngle) + Math.abs(targetY - curY) + Math.abs(targetZoom - curZoom) >
      0.0001;
    if (moved) {
      curAngle += (targetAngle - curAngle) * fraction;
      curY += (targetY - curY) * fraction;
      curZoom += (targetZoom - curZoom) * fraction;
    }
    const changed = moved || dimChanged || markDirty || pointer;
    if (!changed && reducedMotion) return;
    if (changed) {
      const stageFit = Math.min(width, height) < 490 ? 7.85 : 6.68;
      const distance = Math.max(stageFit, 3.75 / camera.aspect) * curZoom;
      camera.position.set(
        Math.sin(curAngle) * distance,
        curY + distance * 0.095,
        Math.cos(curAngle) * distance
      );
      camera.lookAt(0, curY, 0);
      camera.updateMatrixWorld();
      updateMarkers();
      updateAuthorTooltip();
      const deg = Math.round(THREE.MathUtils.radToDeg(curAngle)) % 360;
      if (lastReported !== deg) {
        onRotate?.((deg + 360) % 360);
        lastReported = deg;
      }
      markDirty = false;
      dimChanged = false;
    }
    if (!reducedMotion) {
      decorations.animateLights(time * 0.001);
      for (let i = 0; i < snowPositions.count; i++) {
        let y = snowPositions.getY(i) - dt * (0.19 + (i % 7) * 0.043);
        if (y < 0) y += 12;
        const x = snowPositions.getX(i) + dt * 0.038;
        snowPositions.setXY(i, x > 11.5 ? -11.5 : x, y);
      }
      snowPositions.needsUpdate = true;
    }
    renderer.render(scene, camera);
  }
  frameId = requestAnimationFrame(tick);
  return {
    destroy,
    setBand,
    focusSlot,
    turn,
    setDecorations,
    getSlots: () => slots.map(({ id, band }) => ({ id, band })),
    setSelected(id) {
      selected = byId.has(id) ? id : null;
      updateHighlights();
      markDirty = true;
    },
    setOwnSlot(id, author = "나", canRead = false) {
      ownSlot = byId.has(id) ? id : null;
      ownAuthor = author;
      ownCanRead = canRead;
      updateHighlights();
      markDirty = true;
    },
    setEditing(value) {
      editing = Boolean(value);
      markDirty = true;
    }
  };
}
