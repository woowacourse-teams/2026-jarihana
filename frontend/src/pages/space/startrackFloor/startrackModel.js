import * as THREE from "three";
import { startrackSeatingAdvance } from "./floorPlan";
import { finishStartrackModel } from "./startrackDetails";
import { addStartrackPantry, pantryCabinetWidth } from "./startrackPantry";
import { assetScale } from "../assetCustomization";
import { createClubhouseArchitecture } from "../clubhouseArchitecture";
import { createFurniture } from "../roomModels";
import stagePlan from "./stagePlan.json";

const seatingScale = 0.9 * 2 / 3;
const additionalRise = 0.60;

export function createStartrackModel(compactStage = false) {
  const { fixedItems, plank, planter } = stagePlan;
  const plankDefinition = { ...plank, curveRise: plank.curveRise + additionalRise, depth: plank.depth + additionalRise };
  const plankHeight = plank.walkableHeight;
  const [front, middle, back] = ["bench-front", "bench-middle", "bench-back"].map(id =>
    fixedItems.find(item => item.id === id).scaleY * plankHeight);
  const tierGap = back / 3;
  const stairRise = tierGap / 4;
  const stairPitch = fixedItems.find(item => item.id === "step-left-2").z
    - fixedItems.find(item => item.id === "step-left-1").z;
  const tierHeight = y => y <= middle
    ? tierGap + (y - front) * tierGap / (middle - front)
    : 2 * tierGap + (y - middle) * tierGap / (back - middle);
  const handrails = stagePlan.handrails.map(rail => {
    if (rail.id === "bleacher-back-rail") return {
      ...rail, points: rail.points.map(([x, y, z]) => [x, y, z + additionalRise * Math.max(0, 1 - (x / 9.6) ** 2)])
    };
    if (rail.id === "left-stair-rail" || rail.id === "right-stair-rail") {
      const [[x, , startZ], [, , secondZ], ...remaining] = rail.points;
      return { ...rail, points: [
        [x, stairRise, startZ - stairPitch],
        [x, 2 * stairRise, startZ],
        [x, 3 * stairRise, secondZ],
        [x, tierGap, secondZ + stairPitch],
        ...remaining.map(([px, y, z]) => [px, tierHeight(y), z])
      ] };
    }
    return rail;
  });
  const cabinetWidth = compactStage ? 9.438 : pantryCabinetWidth;
  const screenWidth = compactStage ? 9.75 : pantryCabinetWidth + 0.24;
  const facilityWalk = stagePlan.facilityWalk.map(area => area.id === "screen-plinth" ? {
    ...area,
    ...(compactStage ? {
      stageMounted: true,
      walkSurface: { ...area.walkSurface, halfWidth: 5.25, radiusZ: 1.19 }
    } : {}),
    obstacle: { ...area.obstacle, width: screenWidth }
  } : area);
  const geometry = { building: stagePlan.building, walls: [], handrails, facilityWalk };
  const shell = createClubhouseArchitecture(geometry, {
    template: "startrack", floorColor: "#d4d9da", wallColor: "#c9d0d5"
  });

  // Fit the original raised seating and the joined rail profiles to the photographed span.
  const model = new THREE.Group();
  model.name = "startrack-v18";
  const seating = new THREE.Group();
  seating.name = "startrack-seating";
  seating.scale.x = seatingScale;
  model.add(shell.getObjectByName("startrack-presentation"), seating);
  for (const rail of geometry.handrails) {
    seating.add(shell.getObjectByName(rail.id));
  }

  // Keep the full-sized control desk and cabinet beside the compressed right stair.
  const equipment = new THREE.Group();
  const stairEdge = geometry.handrails.find(rail => rail.id === "right-stair-rail").points[0][0];
  equipment.position.x = stairEdge;
  equipment.scale.x = 1 / seatingScale;
  seating.add(equipment);
  for (const name of ["startrack-monitor-station", "bleacher-av-rack"]) {
    const part = shell.getObjectByName(name);
    part.position.x -= stairEdge;
    equipment.add(part);
  }

  const seatingItems = new Set(fixedItems.map(item => item.id));
  // Keep four risers to the taller first tier without changing the upper stair landings.
  const stairStarts = fixedItems.filter(item => /^step-(left|right)-1$/.test(item.id));
  const firstSteps = stairStarts.map(item => ({ ...item, id: item.id.replace(/-1$/, "-0"), z: item.z - stairPitch }));
  for (const item of [...fixedItems, planter, ...firstSteps]) {
    const fixed = seatingItems.has(item.id);
    const step = item.id.startsWith("step-");
    if (!fixed && !step && item.id !== "planter-bench") continue;
    const scale = assetScale(item);
    if (step || item.kind === "startrackPlank") {
      const originalHeight = scale.y * plankHeight;
      const earlyStep = /^step-(?:left|right)-([012])$/.exec(item.id);
      const height = earlyStep ? (Number(earlyStep[1]) + 1) * stairRise : tierHeight(originalHeight);
      scale.y = height / plankHeight;
    }
    const piece = createFurniture(item.kind, {
      color: item.color, variant: item.variant, plankScaleY: scale.y,
      plankDefinition: item.kind === "startrackPlank" ? plankDefinition : undefined
    });
    piece.userData.itemId = item.id;
    piece.position.set(item.x, 0, item.z);
    // Increase the rise at the center while keeping the seat ends aligned with the stairs.
    if (item.kind === "startrackPlank") piece.position.z += additionalRise / 2;
    piece.scale.multiply(new THREE.Vector3(scale.x, scale.y, scale.z));
    piece.rotation.y = item.rotation * Math.PI / 2;
    if (fixed || step) {
      seating.add(piece);
    } else {
      piece.name = "startrack-ring-planter";
      model.add(piece);
    }
  }
  finishStartrackModel(model, geometry);
  // In the wing's local axes, negative Z moves the bench and its stairs toward the screen.
  seating.position.z -= startrackSeatingAdvance;
  equipment.position.z += startrackSeatingAdvance;
  seating.getObjectByName("bleacher-rear-bins").position.z += startrackSeatingAdvance;
  const stage = model.getObjectByName("startrack-presentation");
  if (!compactStage) {
    const frame = stage.getObjectByName("display-frame");
    const originalHeight = frame.geometry.parameters.height;
    const bottom = frame.position.y - originalHeight / 2;
    const height = 3.55 - bottom;
    // Keep the existing ceiling clearance and the screen's 16:9 proportions.
    const screenScale = height / originalHeight;
    frame.scale.set(screenScale, screenScale, 1);
    frame.position.y = bottom + height / 2;
    for (const foot of stage.getObjectsByProperty("name", "display-foot")) {
      foot.position.x = frame.position.x + (foot.position.x - frame.position.x) * screenScale;
    }
  }
  addStartrackPantry(stage, geometry.facilityWalk.find(facility => facility.id === "screen-plinth"), cabinetWidth);
  return model;
}
