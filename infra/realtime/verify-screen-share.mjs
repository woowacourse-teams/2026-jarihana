import { createRequire } from "node:module";

const group = new URL(process.env.SCREEN_SHARE_GROUP_URL ?? "about:blank");
const states = [process.env.SCREEN_SHARE_STATE_A, process.env.SCREEN_SHARE_STATE_B];
const settingsEnabled = process.env.SCREEN_SHARE_TEST_SETTINGS === "true";
if (!["http:", "https:"].includes(group.protocol) || !["localhost", "127.0.0.1", "[::1]"].includes(group.hostname)
    || !/^\/groups\/[1-9]\d*\/?$/.test(group.pathname) || group.username || group.password || group.search || group.hash) {
  throw new Error("SCREEN_SHARE_GROUP_URL에 로컬 그룹 주소를 지정하세요. 예: http://localhost:5173/groups/10");
}
if (!states.every(Boolean)) throw new Error("두 계정의 SCREEN_SHARE_STATE_A, SCREEN_SHARE_STATE_B 경로가 필요합니다.");
const require = createRequire(new URL("../../frontend/package.json", import.meta.url));
const { chromium } = require("playwright");
const button = (parent, name) => parent.getByRole("button", { name, exact: true });
const projectorAction = (page, action) => page.locator(`button[aria-keyshortcuts="E"][data-ph-capture-attribute-action="${action}"]`);
const mouseLook = page => page.locator('.room-canvas[data-mouse-look="active"]');

async function releaseMouseLook(page) {
  await page.keyboard.press("Escape");
  await mouseLook(page).waitFor({ state: "hidden" });
}

function observeVideos() {
  // The projection's video element feeds a Three.js texture and stays outside the DOM.
  const create = document.createElement.bind(document);
  window.screenShareVideos = [];
  document.createElement = (tag, ...options) => {
    const element = create(tag, ...options);
    if (element instanceof HTMLVideoElement) window.screenShareVideos.push(element);
    return element;
  };
}

const sourceTitle = "Jarihana local media fixture";
async function openSourceTab(speaker, sender) {
  const source = await speaker.context().newPage();
  const url = new URL("/__local-screen-source", group).href;
  const color = sender === "A" ? "#d93a55" : "#3399cf";
  await source.route(url, route => route.fulfill({ contentType: "text/html", body: `
    <title>${sourceTitle}</title>
    <style>body { background: ${color}; color: white; font: 36px sans-serif }
    i { display: block; width: 12px; height: 12px; background: white; animation: move 1s linear infinite }
    @keyframes move { to { transform: translateX(200px) } }</style>
    <i></i>Jarihana screen ${sender}` }));
  await source.goto(url);
  return source;
}

function receivedFrame(sender) {
  const video = window.screenShareVideos.findLast(v => v.srcObject?.active && v.readyState >= 2 && v.videoWidth > 0);
  if (!video) return false;
  const frames = video.getVideoPlaybackQuality().totalVideoFrames;
  if (frames < 3) return false;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(video, 0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  if (sender === "A" ? r < g + 70 || r < b + 70 : b < r + 70 || g < r + 40) return false;
  return { frames, rgb: [r, g, b], width: video.videoWidth, height: video.videoHeight };
}

async function enterRoom(page) {
  await page.goto(group.href, { waitUntil: "domcontentloaded" });
  const [socket] = await Promise.all([
    page.waitForEvent("websocket", ws => new URL(ws.url()).pathname === "/ws/realtime"),
    button(page, "놀러가기").press("Enter"),
  ]);
  await page.getByText("함께 있는 아지트", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  return socket;
}

async function startShare(page, byKeyboard) {
  const start = projectorAction(page, "space_projector_open");
  const startDefaultShare = () =>
    button(page.getByRole("dialog", { name: "발표 스크린", exact: true }), "화면 공유 시작").click();
  if (!settingsEnabled) {
    if (byKeyboard) await start.press("KeyE");
    else await start.click();
    await startDefaultShare();
    return;
  }
  const settings = page.getByRole("dialog", { name: "화면 공유 설정", exact: true });
  if (!byKeyboard) {
    await button(page, "시점 설정").click();
    const viewSettings = page.getByRole("group", { name: "시점 설정", exact: true });
    await viewSettings.waitFor();
    await page.keyboard.press("Escape");
    await viewSettings.waitFor({ state: "hidden" });
    await mouseLook(page).waitFor();
    await releaseMouseLook(page);
    await button(page, "메뉴 펼치기").click();
    await button(page, "공지사항").click();
    const announcements = page.getByRole("dialog", { name: "모임 소식·추억", exact: true });
    await announcements.waitFor();
    await mouseLook(page).waitFor({ state: "hidden" });
    await button(announcements, "모임 소식·추억 닫기").click();
    await mouseLook(page).waitFor();
    await releaseMouseLook(page);
    const settingsTrigger = page.locator('button[aria-keyshortcuts="F"][data-ph-capture-attribute-action="space_screen_share_settings_open"]');
    await settingsTrigger.click();
    await settings.waitFor();
    await page.keyboard.press("Escape");
    await settings.waitFor({ state: "hidden" });
    await mouseLook(page).waitFor();
    await releaseMouseLook(page);
    await settingsTrigger.click();
    await settings.waitFor();
    await page.locator(".ui-overlay").filter({ has: settings }).click({ position: { x: 8, y: 8 } });
    await settings.waitFor({ state: "hidden", timeout: 10_000 });
    await mouseLook(page).waitFor({ timeout: 10_000 });
    await releaseMouseLook(page);
    console.log("시점 설정, 모임 소식, 화면 공유 설정을 닫은 뒤 시점 조작 확인");
    await start.click();
    await startDefaultShare();
    return;
  }
  await start.press("KeyF");
  await settings.getByRole("radio", { name: "1080p", exact: true }).check();
  await settings.getByRole("radio", { name: "60 fps", exact: true }).check();
  await button(settings, "공유할 화면 선택").click();
}

const browser = await chromium.launch({ channel: "chromium", args: [
  "--enable-unsafe-swiftshader", "--enable-usermedia-screen-capturing", `--auto-select-tab-capture-source-by-title=${sourceTitle}`,
  "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
] });
try {
  const pages = [];
  for (const storageState of states) {
    const context = await browser.newContext({ storageState, locale: "ko-KR", viewport: { width: 960, height: 680 }, reducedMotion: "reduce" });
    context.setDefaultTimeout(90_000);
    await context.addInitScript(observeVideos);
    pages.push(await context.newPage());
  }
  const firstSocket = await enterRoom(pages[0]);
  for (const [speaker, viewer, sender] of [[pages[0], pages[1], "A"], [pages[1], pages[0], "B"]]) {
    const source = await openSourceTab(speaker, sender);
    await speaker.bringToFront();
    const start = projectorAction(speaker, "space_projector_open");
    if (sender === "A") {
      // Wait for the signed publish webhook to make the share LIVE before B joins.
      await Promise.all([
        firstSocket.waitForEvent("framereceived", ({ payload }) => {
          const message = JSON.parse(payload.toString());
          return message.type === "ROOM_STATE" && message.screenShare?.status === "LIVE";
        }),
        startShare(speaker, false),
      ]);
      await enterRoom(viewer);
    } else {
      await startShare(speaker, true);
    }
    await viewer.bringToFront();
    const frame = await viewer.waitForFunction(receivedFrame, sender, { polling: 250, timeout: 90_000 });
    console.log(`${sender} 발표 영상 수신`, await frame.jsonValue());
    await speaker.bringToFront();
    await mouseLook(speaker).waitFor();
    await releaseMouseLook(speaker);
    await projectorAction(speaker, "space_screen_share_stop").waitFor();
    await speaker.keyboard.press("KeyE");
    await start.waitFor();
    await mouseLook(speaker).waitFor();
    console.log(`${sender} 공유 시작·종료 후 시점 조작 확인`);
    await source.close();
    await viewer.waitForFunction(() => window.screenShareVideos.every(video => !video.srcObject?.active),
      undefined, { polling: 250, timeout: 90_000 });
  }
} finally {
  await browser.close();
}
