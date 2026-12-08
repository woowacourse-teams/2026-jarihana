import * as THREE from "three";
import { createTreeDecorations } from "./tree-ornaments.js";

test("keeps decorations small as the yard tree and its slot positions grow", () => {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshStandardMaterial();
  const star = new THREE.Mesh(geometry, material);
  const point = new THREE.Vector3(0, 1, 0);
  const slot = { id: "r1-01", point, angle: 0, lean: 0, getLetterMount: () => ({ point, angle: 0, lean: 0, clearance: 0.025 }) };

  function measure(treeScale) {
    const tree = new THREE.Group();
    tree.scale.setScalar(treeScale);
    const decorations = createTreeDecorations(tree, [slot], { star });
    const { model, letter } = decorations.setDecorations([{ type: "star", slot: slot.id, message: "메리 크리스마스" }]).get(slot.id);
    const heightOf = (object) => new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3()).y;
    const dimensions = { ornament: heightOf(model), letter: heightOf(letter), slot: tree.localToWorld(point.clone()).y };
    decorations.dispose();
    return dimensions;
  }

  const editor = measure(1);
  const yard = measure(2.7);
  const largerYard = measure(4);
  expect(editor.ornament).toBeCloseTo(0.25);
  expect(yard.ornament).toBeCloseTo(largerYard.ornament);
  expect(yard.letter).toBeCloseTo(largerYard.letter);
  expect(largerYard.slot).toBeGreaterThan(yard.slot);
  geometry.dispose();
  material.dispose();
});

test("default bulbs fade gently without animating the topper or occupying slots", () => {
  const tree = new THREE.Group();
  const geometry = new THREE.BoxGeometry();
  const bulbs = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ emissiveIntensity: 4 }));
  const topper = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ emissiveIntensity: 4 }));
  bulbs.name = "tree-string-lights";
  tree.add(bulbs, topper);

  const decorations = createTreeDecorations(tree, [], {});
  expect(decorations.setDecorations([]).size).toBe(0);
  decorations.animateLights(Math.PI / (2 * 1.55));
  expect(bulbs.material.emissiveIntensity).toBeCloseTo(3.92);
  decorations.animateLights(3 * Math.PI / (2 * 1.55));
  expect(bulbs.material.emissiveIntensity).toBeCloseTo(2.32);
  expect(topper.material.emissiveIntensity).toBe(4);
  expect(bulbs.parent).toBe(tree);

  decorations.dispose();
  geometry.dispose();
  bulbs.material.dispose();
  topper.material.dispose();
});
