import * as THREE from "three";

const WAYPOINTS = [
  { x: -31, z: 23, label: "바위 협곡", turn: .3 },
  { x: -37, z: 48, label: "통나무 쉼터", turn: .6 },
  { x: 38, z: 29, label: "얼음 연못", turn: -.6 },
  { x: 63, z: 12, label: "능선 전망대", turn: .1 }
];

export function createChristmasLandmarks({ pond, lake, trails = [], rocks = [], shelter, lookout }, groundAt) {
  const group = new THREE.Group();
  group.name = "christmas-landmarks";
  const wood = new THREE.MeshStandardMaterial({ color: "#6e4532", roughness: 1 });
  const bark = new THREE.MeshStandardMaterial({ color: "#4c332d", roughness: 1 });
  const snow = new THREE.MeshStandardMaterial({ color: "#e2f2fb", emissive: "#a7bfd5", emissiveIntensity: .34, roughness: .92 });
  const stone = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .95 });
  const amber = new THREE.MeshBasicMaterial({ color: "#ffdfa0" });
  const box = new THREE.BoxGeometry(1, 1, 1);

  function place(parent, geometry, material, x, y, z, width = 1, height = 1, depth = 1) {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    object.scale.set(width, height, depth);
    parent.add(object);
    return object;
  }

  for (const [index, rock] of rocks.entries()) {
    const geometry = new THREE.DodecahedronGeometry(1, 0);
    const vertices = geometry.getAttribute("position");
    const colors = [];
    for (let vertex = 0; vertex < vertices.count; vertex += 3) {
      const elevation = (vertices.getY(vertex) + vertices.getY(vertex + 1) + vertices.getY(vertex + 2)) / 3;
      const frosted = elevation > .21 + Math.sin(vertex * 5 + index) * .18;
      const tint = new THREE.Color(frosted ? "#bfd3df" : "#435b6b");
      tint.multiplyScalar(.82 + .17 * Math.abs(Math.sin(vertex * 13 + index)));
      for (let corner = 0; corner < 3; corner += 1) colors.push(tint.r, tint.g, tint.b);
    }
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    const y = groundAt(rock.x, rock.z);
    place(group, geometry, stone, rock.x, y + rock.height * .29, rock.z,
      rock.width * .50, rock.height * .70, rock.depth * .50).rotation.y = (index % 5 - 2) * .19;
  }

  const pathMaterial = new THREE.MeshStandardMaterial({ color: "#abbfc9", emissive: "#adc0c9", emissiveIntensity: .36,
    roughness: 1, side: THREE.DoubleSide });
  for (const points of trails) {
    const curve = new THREE.SplineCurve(points.map(([x, z]) => new THREE.Vector2(x, z)));
    const vertices = [], indices = [];
    const segments = Math.ceil(curve.getLength() * 2);
    for (let index = 0; index <= segments; index += 1) {
      const progress = index / segments;
      const center = curve.getPointAt(progress);
      const tangent = curve.getTangentAt(progress);
      const halfWidth = .66 + .12 * Math.sin(index * .48);
      for (const side of [-1, 1]) {
        const x = center.x - tangent.y * side * halfWidth, z = center.y + tangent.x * side * halfWidth;
        vertices.push(x, groundAt(x, z) + .013, z);
      }
      const right = index * 2 + 1;
      if (index) indices.push(right - 3, right - 1, right - 2, right - 2, right - 1, right);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    place(group, geometry, pathMaterial, 0, 0, 0);
  }

  const crack = new THREE.LineBasicMaterial({ color: "#c9e8f2", transparent: true, opacity: .7 });
  const cracks = [
    [[-7,-1],[-4.3,-.4],[-2.1,-1.25],[.2,.1],[3.7,.58],[7.3,-.5]],
    [[-4.3,-.4],[-4.9,1],[-6.1,2.3]], [[-2.1,-1.25],[-1.1,-3.2],[-2.1,-4.2]],
    [[.2,.1],[1.6,1.9],[1.1,4.5]], [[3.7,.58],[4.9,2.2],[6.2,2.5]], [[3.7,.58],[4.25,-2],[5.1,-3.2]]
  ];
  for (const line of cracks) {
    const points = line.map(([x, z]) => new THREE.Vector3(pond.x + x, -.013, pond.z + z));
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), crack));
  }

  function sign(parent, text, x, y, z) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 128;
    const context = canvas.getContext("2d");
    context.fillStyle = "#3b2e29";
    context.fillRect(0, 0, 512, 128);
    context.strokeStyle = "#cc9d61";
    context.lineWidth = 7;
    context.strokeRect(14, 13, 484, 102);
    context.fillStyle = "#fff0c8";
    context.font = "bold 62px sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, 256, 66, 450);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    place(parent, new THREE.PlaneGeometry(2.28, .57), new THREE.MeshBasicMaterial({ map }), x, y, z);
  }

  const waypoints = lake ? [...WAYPOINTS, { x: lake.x - lake.radiusX - 6, z: lake.z - 7, label: "얼음 호수", turn: -2.1 }] : WAYPOINTS;
  if (trails.length) for (const point of waypoints) {
    const marker = new THREE.Group();
    marker.position.set(point.x, groundAt(point.x, point.z), point.z);
    marker.rotation.y = point.turn;
    group.add(marker);
    place(marker, box, bark, 0, .83, 0, .14, 1.66, .14);
    place(marker, box, snow, 0, 1.68, 0, 2.28, .07, .16);
    sign(marker, point.label, 0, 1.38, .09);
  }

  if (shelter) {
    const hut = new THREE.Group();
    hut.name = "christmas-log-shelter";
    hut.position.set(shelter.x, groundAt(shelter.x, shelter.z), shelter.z);
    group.add(hut);
    const log = new THREE.CylinderGeometry(.18, .18, 1, 8);
    for (let row = 0; row < 7; row += 1) {
      const surface = row % 2 ? wood : bark;
      const height = .17 + row * .31;
      place(hut, log, surface, 0, height, 1.7, 1, 4.4, 1).rotation.z = Math.PI / 2;
      for (const x of [-2.1, 2.1]) {
        place(hut, log, surface, x, height, .6, 1, 2.3, 1).rotation.x = Math.PI / 2;
      }
    }
    for (const x of [-2.1, 2.1]) place(hut, box, bark, x, 1.16, -.65, .33, 2.32, .34);
    for (const side of [-1, 1]) {
      place(hut, box, wood, side * 1.18, 2.73, .43, 2.70, .19, 3.7).rotation.z = -side * .39;
      place(hut, box, snow, side * 1.18, 2.91, .43, 2.72, .22, 3.73).rotation.z = -side * .39;
    }
    place(hut, box, amber, 0, 1.98, -.8, .23, .28, .24);
    const front = new THREE.Group();
    front.rotation.y = Math.PI;
    hut.add(front);
    sign(front, "통나무 쉼터", 0, 2.44, 1.47);
  }

  if (lookout) {
    const summit = new THREE.Group();
    summit.name = "christmas-ridge-lookout";
    summit.position.set(lookout.x, groundAt(lookout.x, lookout.z), lookout.z);
    group.add(summit);
    for (const x of [-1.9, 1.9]) {
      for (const z of [-1.45, 1.45]) {
        place(summit, box, bark, x, .54, z, .19, 1.25, .19);
        place(summit, box, amber, x, 1.13, z, .22, .19, .22);
      }
      for (const y of [.48, .85]) place(summit, box, wood, x, y, 0, .14, .13, 2.9);
    }
    sign(summit, "능선 전망대", 0, 1.35, -1.5);
    place(summit, box, bark, 0, .62, -1.62, .2, 1.26, .17);
  }
  return group;
}
