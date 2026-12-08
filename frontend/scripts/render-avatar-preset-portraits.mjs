import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { chromium } from "playwright";
import { AVATAR_PRESETS } from "../public/sparring-arena/src/avatar-appearance.js";
import crewAvatars from "../src/pages/account/crew-avatar-appearances.json" with { type: "json" };

const arena = path.resolve(import.meta.dirname, "../public/sparring-arena");
const output = path.join(arena, "assets/avatar-preset-portraits");
const manifest = new URL("../src/pages/account/avatar-preset-portraits.json", import.meta.url);
const presets = [...AVATAR_PRESETS, ...crewAvatars];

const server = createServer(async (request, response) => {
  if (request.url === "/") {
    response.writeHead(200, { "Content-Type": "text/html" }).end(`<!doctype html>
      <script type="importmap">{"imports":{"three":"/vendor/three.module.js"}}</script>
      <div id="preview" style="width:32px;height:32px"></div>`);
    return;
  }
  const pathname = new URL(request.url, "http://127.0.0.1").pathname;
  const file = path.resolve(arena, `.${pathname}`);
  if (!file.startsWith(`${arena}${path.sep}`) || path.extname(file) !== ".js") {
    response.writeHead(404).end();
    return;
  }
  try {
    const source = await readFile(file);
    response.writeHead(200, { "Content-Type": "text/javascript" }).end(source);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", resolve);
});

let browser;
try {
  browser = await chromium.launch({ channel: "chromium" });
  const page = await browser.newPage({ reducedMotion: "reduce" });
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  const portraits = await page.evaluate(async (appearances) => {
    const { createAvatarPreview } = await import("/src/avatar-preview.js");
    const preview = createAvatarPreview(document.getElementById("preview"));
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const context = canvas.getContext("2d");
    try {
      const images = [];
      for (const appearance of appearances) {
        const image = new Image();
        image.src = preview.portrait(appearance, 256, "face");
        await image.decode();
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0);
        const webp = canvas.toDataURL("image/webp", 0.9);
        if (!webp.startsWith("data:image/webp;base64,")) throw new Error("WebP encoding failed");
        images.push(webp.split(",")[1]);
      }
      return images;
    } finally {
      preview.dispose();
    }
  }, presets.map(({ appearance }) => appearance));

  await mkdir(output, { recursive: true });
  const filenames = {};
  let totalBytes = 0;
  for (const [index, { name }] of presets.entries()) {
    const image = Buffer.from(portraits[index], "base64");
    const hash = createHash("sha256").update(image).digest("hex").slice(0, 10);
    const filename = `preset-${index + 1}.${hash}.webp`;
    filenames[name] = filename;
    totalBytes += image.length;
    await writeFile(path.join(output, filename), image);
  }
  await writeFile(manifest, `${JSON.stringify(filenames, null, 2)}\n`);
  const currentFiles = new Set(Object.values(filenames));
  for (const filename of await readdir(output)) {
    if (/^preset-\d+\.[a-f0-9]{10}\.webp$/.test(filename) && !currentFiles.has(filename)) {
      await unlink(path.join(output, filename));
    }
  }
  process.stdout.write(`Rendered ${portraits.length} portraits (${Math.round(totalBytes / 1024)} KiB)\n`);
} finally {
  await browser?.close();
  server.close();
}
