// Run with node frontend/scripts/startrack-floor/publish-blueprint.cjs [--check].
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const webpack = require("webpack");
const { furnitureCatalog } = require("../../tests/fixtures/clubhouse-seeds.cjs");

const migrationPath = path.resolve(__dirname,
  "../../../backend/src/main/resources/db/migration/V69__replace_startrack_with_thirteenth_floor.sql");

async function compileScene(outputPath) {
  const scene = path.resolve(__dirname, "../../src/pages/space/startrackFloor/scene.js");
  const catalog = path.resolve(__dirname, "../../src/features/group-space/furnitureCatalog.js");
  const entry = path.join(outputPath, "entry.cjs");
  await fs.writeFile(entry, `const { installFurnitureCatalog } = require(${JSON.stringify(catalog)});
const { createStartrackFloor } = require(${JSON.stringify(scene)});
module.exports = catalog => {
  installFurnitureCatalog(catalog);
  return createStartrackFloor(true);
};
`);
  const compiler = webpack({
    mode: "none",
    target: "node",
    context: __dirname,
    entry,
    output: { path: outputPath, filename: "scene.cjs", library: { type: "commonjs2" } },
    module: { rules: [{ test: /\.(webp|png|jpe?g)$/i, type: "asset/inline" }] }
  });
  return new Promise((resolve, reject) => compiler.run((error, stats) => {
    compiler.close(closeError => {
      if (error || closeError) reject(error || closeError);
      else if (stats.hasErrors()) reject(new Error(stats.toString({ all: false, errors: true })));
      else resolve();
    });
  }));
}

function loadBlueprint(bundle) {
  const noDrawing = () => {};
  // The scene builds decorative textures on canvas. The export only reads spatial data.
  globalThis.document = {
    createElement(tag) {
      if (tag !== "canvas") throw new Error("Unexpected scene element: " + tag);
      return {
        getContext: () => ({
          beginPath: noDrawing, closePath: noDrawing, moveTo: noDrawing, lineTo: noDrawing,
          ellipse: noDrawing, stroke: noDrawing, fillRect: noDrawing, clearRect: noDrawing, fillText: noDrawing,
          createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
          putImageData: noDrawing,
          measureText: () => ({ width: 0 }),
          createLinearGradient: () => ({ addColorStop: noDrawing })
        })
      };
    }
  };
  try {
    return require(bundle)(furnitureCatalog);
  } finally {
    delete globalThis.document;
  }
}

function formatJson(object) {
  const fields = Object.entries(object).map(([key, value]) => {
    const field = `  ${JSON.stringify(key)}: `;
    return Array.isArray(value) && value.length
      ? `${field}[\n    ${value.map(entry => JSON.stringify(entry)).join(",\n    ")}\n  ]`
      : field + JSON.stringify(value);
  });
  return `{\n${fields.join(",\n")}\n}`;
}

function replacePayload(sql, tag, value) {
  const marker = "$" + tag + "$";
  const parts = sql.split(marker);
  if (parts.length !== 3) throw new Error("Expected exactly one SQL payload for " + tag);
  parts[1] = "\n" + formatJson(value) + "\n    ";
  return parts.join(marker);
}

async function publish(check) {
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), "startrack-blueprint-"));
  try {
    await compileScene(scratch);
    const { geometry, spawn, defaultRoom } = loadBlueprint(path.join(scratch, "scene.cjs"));
    if (defaultRoom.items.some(item => item.id.startsWith("startrack-legacy-memory-"))) {
      throw new Error("The default room reserves the legacy memory ID prefix.");
    }
    const original = await fs.readFile(migrationPath, "utf8");
    const generated = Object.entries({ floor_geometry: geometry, floor_spawn: spawn, floor_room: defaultRoom })
      .reduce((sql, [tag, value]) => replacePayload(sql, tag, value), original);
    if (check) {
      if (generated !== original) throw new Error("The Startrack blueprint payload differs from the scene.");
    } else if (generated !== original) await fs.writeFile(migrationPath, generated);
  } finally {
    await fs.rm(scratch, { recursive: true, force: true });
  }
}

publish(process.argv.includes("--check")).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
