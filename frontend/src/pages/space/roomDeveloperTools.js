import { Matrix4, PerspectiveCamera, Ray, Raycaster, Vector2, Vector3 } from "three";
import "./room-developer-tools.css";

const LEVELS = ["1/4", "2/4", "3/4", "4/4"];
const FOREST_LEVELS = new Map([[0.5, 0], [0.55, 1], [0.6, 2], [0.7, 3]]);
const FACE_LEVELS = new Map([[2480, 0], [168, 1], [56, 2], [16, 3]]);
const emptyCounts = () => [0, 0, 0, 0];

function element(tag, parent, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  parent.append(node);
  return node;
}

function button(parent, label, action) {
  const node = element("button", parent, "", label);
  node.type = "button";
  node.dataset.phCaptureAttributeAction = action;
  return node;
}

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function createLens({ renderer, scene, container, isWalking, render }, overlay) {
  const camera = new PerspectiveCamera();
  const pointers = new Map();
  const events = new AbortController();
  const toolbar = element("div", overlay, "room-developer__scope clubhouse-surface");
  const toggle = button(toolbar, "망원경", "space_scope_open");
  toggle.setAttribute("aria-expanded", "false");
  const controls = element("div", toolbar, "room-developer__scope-controls");
  controls.hidden = true;
  const scale = element("input", controls);
  scale.type = "range";
  scale.min = "1";
  scale.max = "50";
  scale.step = "any";
  scale.setAttribute("aria-label", "망원경 확대 배율");
  scale.dataset.phCaptureAttributeAction = "space_scope_zoom";
  const caption = element("span", controls);
  const direct = button(controls, "3D 직접", "space_scope_direct");
  const cached = button(controls, "캐시 적용", "space_scope_cache");
  const close = button(controls, "닫기", "space_scope_close");
  let zoom = 1, useCache = false, base, pinch;
  let offsetX = 0, offsetY = 0;

  function setZoom(value) {
    zoom = Math.min(50, Math.max(1, value));
    if (zoom === 1) {
      useCache = false;
      offsetX = offsetY = 0;
    }
    controls.hidden = zoom === 1;
    direct.hidden = cached.hidden = !scene.userData.roomDetail;
    toggle.hidden = zoom > 1;
    toggle.setAttribute("aria-expanded", String(zoom > 1));
    if (zoom > 1) {
      scale.value = zoom;
      setText(caption, `${zoom.toFixed(1)}×`);
      direct.setAttribute("aria-pressed", String(!useCache));
      cached.setAttribute("aria-pressed", String(useCache));
    }
    render();
  }
  toggle.onclick = () => { setZoom(2); scale.focus({ preventScroll: true }); };
  scale.oninput = () => { offsetX = offsetY = 0; setZoom(Number(scale.value)); };
  direct.onclick = () => { useCache = false; setZoom(zoom); };
  cached.onclick = () => { useCache = true; setZoom(zoom); };
  close.onclick = () => { setZoom(1); toggle.focus({ preventScroll: true }); };

  function span() {
    const [a, b] = pointers.values();
    return Math.max(6, Math.hypot(a.x - b.x, a.y - b.y));
  }
  function stop(event) {
    if (event.cancelable) event.preventDefault();
    event.stopImmediatePropagation();
  }
  function midpoint() {
    const [a, b] = pointers.values();
    const rect = container.getBoundingClientRect();
    const x = ((a.x + b.x) / 2 - rect.left) / rect.width;
    const y = ((a.y + b.y) / 2 - rect.top) / rect.height;
    const rotated = container.closest(".group-clubhouse")?.dataset.clubhouseRotated === "true";
    return rotated ? [2 * y - 1, 2 * x - 1] : [2 * x - 1, 1 - 2 * y];
  }
  const on = (type, listener) => window.addEventListener(type, listener, {
    capture: true, passive: false, signal: events.signal,
  });
  on("pointerdown", event => {
    if (event.pointerType !== "touch" || !isWalking() || pointers.size >= 2) return;
    const pad = event.target.closest?.(".clubhouse-walk-joystick");
    const room = container.closest(".group-clubhouse") ?? container.closest(".space-studio");
    if (room?.querySelector('[role="dialog"]:not([hidden])')) return;
    if (event.target !== renderer.domElement && !(pad && room?.contains(pad))) return;
    const first = pointers.values().next().value;
    if (first?.dragged || (first && Math.hypot(first.x - event.clientX, first.y - event.clientY) >
      Math.max(container.clientWidth, container.clientHeight) * 0.48)) return;
    pointers.set(event.pointerId, { id: event.pointerId, x: event.clientX, y: event.clientY, target: event.target });
    if (pointers.size !== 2) return;
    const [x, y] = midpoint();
    pinch = { span: span(), zoom, x: (x + offsetX) / zoom, y: (y + offsetY) / zoom };
    // End the first look contact without generating a tap.
    first.target.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, pointerType: "touch", pointerId: first.id }));
    stop(event);
  });
  on("pointermove", event => {
    const contact = pointers.get(event.pointerId);
    if (!contact) return;
    if (!pinch) {
      contact.dragged ||= Math.hypot(contact.x - event.clientX, contact.y - event.clientY) > 6;
      return;
    }
    stop(event);
    contact.x = event.clientX;
    contact.y = event.clientY;
    if (pointers.size === 2) {
      const next = Math.min(50, pinch.zoom * span() / pinch.span);
      const [x, y] = midpoint();
      const limit = Math.max(0, next - 1);
      offsetX = Math.max(-limit, Math.min(limit, pinch.x * next - x));
      offsetY = Math.max(-limit, Math.min(limit, pinch.y * next - y));
      setZoom(next < 1.04 ? 1 : next);
    }
  });
  function end(event) {
    if (!event.isTrusted || !pointers.delete(event.pointerId)) return;
    if (!pinch) return;
    stop(event);
    if (!pointers.size) pinch = undefined;
  }
  on("pointerup", end);
  on("pointercancel", end);
  on("blur", event => {
    // The first finger may move focus from the slider to the canvas.
    if (event.target !== window) return;
    pointers.clear();
    pinch = undefined;
  });
  for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
    on(type, event => { if (pinch) event.preventDefault(); });
  }

  return {
    dispose: () => events.abort(),
    active: () => zoom > 1,
    directAvatars: () => zoom > 1 && !useCache,
    baseCamera: draw => draw === camera ? base : undefined,
    view(active, horizon) {
      if (zoom === 1) return undefined;
      base = active;
      active.updateMatrixWorld();
      camera.copy(active, false);
      camera.updateMatrixWorld();
      camera.zoom *= zoom;
      camera.updateProjectionMatrix();
      camera.projectionMatrix.elements[8] += offsetX;
      camera.projectionMatrix.elements[9] += offsetY;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      // Modify the current backdrop projection only. Its normal framing is rebuilt per draw.
      horizon.projectionMatrix.elements[0] *= zoom;
      horizon.projectionMatrix.elements[5] *= zoom;
      horizon.projectionMatrix.elements[8] += offsetX;
      horizon.projectionMatrix.elements[9] += offsetY;
      horizon.projectionMatrixInverse.copy(horizon.projectionMatrix).invert();
      return camera;
    },
  };
}

function createLodDisplay(overlay, expandedLod) {
  const panel = element("div", overlay, "room-developer__lod clubhouse-surface");
  element("strong", panel, "", "LOD 단계별 개수");
  const table = element("table", panel);
  const header = table.createTHead().insertRow();
  element("th", header, "", "단계").scope = "col";
  for (const [index, level] of LEVELS.entries()) element("th", header, "", expandedLod ? level : String(index + 1)).scope = "col";
  const body = table.createTBody();
  const labels = ["전시 얼굴 · 선택", "전시 얼굴 · 직접", "나무 · 그루"];
  if (expandedLod) labels.push("공통 에셋 · 메시");
  const rows = labels.map((label, index) => {
    const row = body.insertRow();
    element("th", row, "", label).scope = "row";
    const total = expandedLod ? 4 : index === 2 ? 2 : 1;
    return LEVELS.map((_, i) => {
      const cell = element("td", row, "", i < total ? "0" : "–");
      if (i < total) cell.title = `${i + 1}/${total}`;
      return cell;
    });
  });
  element("small", panel, "", expandedLod ? "1/4 원본 · 4/4 가장 단순 · 직접 그리기 집계는 캐시 제외"
    : "단계는 왼쪽부터 원본 → 단순 · 얼굴 1단계 · 나무 2단계");
  const marks = ["아바타", "나무"].map(() => {
    const mark = element("span", overlay, "room-developer__mark");
    mark.hidden = true;
    return mark;
  });
  return {
    counts(values) {
      rows.forEach((cells, row) => cells.forEach((cell, i) => { if (cell.title) setText(cell, String(values[row][i])); }));
    },
    targets(values) {
      marks.forEach((mark, i) => {
        const target = values[i];
        mark.hidden = !target;
        if (!target) return;
        const total = expandedLod ? 4 : i ? 2 : 1;
        setText(mark, `${i ? "나무" : "아바타"} ${target.tier + 1}/${total}`);
        mark.style.left = `${(target.x + 1) * 50}%`;
        mark.style.top = `${(1 - target.y) * 50}%`;
      });
    },
  };
}

function createLodSampler(parts, crewBenches) {
  const faceLevels = new Map();
  const commonParts = new Map();
  const instance = new Matrix4();
  const inverse = new Matrix4();
  const raycaster = new Raycaster();
  const ray = new Ray();
  const reticle = new Vector2();
  const center = new Vector3();
  const point = new Vector3();

  return (camera, scope) => {
    faceLevels.clear();
    commonParts.clear();
    const selected = emptyCounts(), faces = emptyCounts(), trees = emptyCounts(), assets = emptyCounts();
    const targets = [null, null];
    if (scope) raycaster.setFromCamera(reticle, camera);
    for (const part of parts) commonParts.set(part.mesh, part.level);
    for (const bench of crewBenches) bench.traverse(mesh => {
      if (!mesh.isInstancedMesh || mesh.userData.lodSourceMesh || mesh.userData.avatarMaterial !== "complexion") return;
      const tier = FACE_LEVELS.get(mesh.geometry.index?.count / 3);
      if (tier === undefined) return;
      selected[tier] += mesh.count;
      faceLevels.set(mesh, tier);
    });

    function aim(mesh, geometry, tier, type) {
      if (!scope) return;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const bounds = geometry.boundingBox;
      bounds.getCenter(center);
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, instance);
        instance.premultiply(mesh.matrixWorld);
        ray.copy(raycaster.ray).applyMatrix4(inverse.copy(instance).invert());
        const hit = ray.intersectBox(bounds, point);
        let score;
        if (hit) {
          point.applyMatrix4(instance);
          score = -1 / Math.max(0.01, point.distanceTo(raycaster.ray.origin));
        } else {
          point.copy(center).applyMatrix4(instance).project(camera);
          if (Math.abs(point.x) > 0.55 || Math.abs(point.y) > 0.65 || point.z < -1 || point.z > 1) continue;
          score = point.x ** 2 + point.y ** 2;
        }
        if (targets[type] && targets[type].score <= score) continue;
        point.set(center.x, bounds.max.y, center.z).applyMatrix4(instance).project(camera);
        targets[type] = { score, x: Math.max(-0.82, Math.min(0.82, point.x)),
          y: Math.max(-0.85, Math.min(0.86, point.y)), tier };
      }
    }

    return {
      values: [selected, faces, trees, assets],
      targets,
      draw(mesh, geometry) {
        const source = mesh.userData.lodSourceMesh ?? mesh;
        const count = mesh.isInstancedMesh ? mesh.count : 1;
        const face = faceLevels.get(source);
        if (face !== undefined) {
          faces[face] += count;
          aim(mesh, geometry, face, 0);
        }
        const tree = mesh.userData.treeLod === undefined ? undefined : FOREST_LEVELS.get(mesh.renderOrder) ?? mesh.userData.treeLod;
        if (tree !== undefined) {
          trees[tree] += count;
          aim(mesh, geometry, tree, 1);
        }
        const level = commonParts.get(source);
        if (level) {
          const tier = geometry === level.tiny?.reduced ? 3 : geometry === level.far?.reduced ? 2
            : geometry === level.detail?.reduced ? 1 : 0;
          assets[tier] += count;
        }
        for (const entry of mesh.userData.visitBatchEntries ?? []) {
          if (entry.shown && commonParts.has(entry.mesh)) assets[0] += entry.count;
        }
      },
    };
  };
}

export function createRoomDeveloperTools(context, options) {
  const { renderer, scene, container, crewBenches } = context;
  const parts = scene.userData.roomDetail?.parts;
  const expandedLod = Boolean(parts);
  const overlay = element("div", container, "room-developer");
  const lens = options.scope && createLens(context, overlay);
  const lod = options.lod && createLodDisplay(overlay, expandedLod);
  const sampleLod = lod && createLodSampler(parts ?? [], crewBenches);
  const perf = options.performance && element("div", overlay, "room-developer__perf clubhouse-surface", "FPS 측정 중");
  let start, frames = 0, total = 0, lastLod = -Infinity;
  let refreshFrame, refreshStart, refreshTicks = 0, browserHz;
  function sampleRefresh(time) {
    refreshFrame = requestAnimationFrame(sampleRefresh);
    if (refreshStart === undefined || time - refreshStart > 2500) {
      refreshStart = time;
      refreshTicks = 0;
      return;
    }
    refreshTicks++;
    if (time - refreshStart < 1000) return;
    browserHz = Math.round(refreshTicks * 1000 / (time - refreshStart));
    refreshStart = time;
    refreshTicks = 0;
  }
  if (perf) refreshFrame = requestAnimationFrame(sampleRefresh);
  return {
    baseCamera: draw => lens?.baseCamera?.(draw),
    view: (active, horizon) => lens?.view?.(active, horizon),
    directAvatars: () => lens?.directAvatars?.() ?? false,
    beginFrame(camera, time) {
      const scoped = lens?.active?.() ?? false;
      const interval = scoped ? 75 : 300;
      const sample = lod && time - lastLod >= interval ? sampleLod(camera, scoped) : null;
      if (!sample && !perf) return undefined;
      const seen = sample && new Set();
      const draw = renderer.renderBufferDirect;
      let triangles = 0;
      renderer.renderBufferDirect = function (drawCamera, drawScene, geometry, material, mesh, group) {
        const main = drawCamera === camera && drawScene === scene;
        const before = main && perf ? renderer.info.render.triangles : 0;
        draw.call(this, drawCamera, drawScene, geometry, material, mesh, group);
        if (!main) return;
        if (perf) triangles += renderer.info.render.triangles - before;
        if (sample && !seen.has(mesh)) {
          seen.add(mesh);
          sample.draw(mesh, geometry);
        }
      };
      return () => {
        renderer.renderBufferDirect = draw;
        if (sample) {
          lastLod = time;
          lod.counts(sample.values);
          lod.targets(sample.targets);
        }
        if (!perf) return;
        if (start === undefined || time - start > 2500) {
          start = time;
          frames = total = 0;
        }
        frames++;
        total += triangles;
        if (time - start >= 1000) {
          const fps = Math.round(frames * 1000 / (time - start));
          const browser = browserHz ? ` · 브라우저 ${browserHz}회/초` : "";
          setText(perf, `게임 ${fps} FPS${browser} · 삼각형 ${(total / frames / 10000).toFixed(1)}만`);
          start = time;
          frames = total = 0;
        }
      };
    },
    dispose() {
      if (refreshFrame !== undefined) cancelAnimationFrame(refreshFrame);
      lens?.dispose?.();
      overlay.remove();
    },
  };
}
