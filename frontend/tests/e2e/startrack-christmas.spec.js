import { expect, test } from "playwright/test";
import { group, installApiFixture, leader } from "./api-fixture.js";
import seeds from "../fixtures/clubhouse-seeds.cjs";

test.use({ reducedMotion: "reduce", video: "off" });

async function installChristmasSpace(page, overrides = {}, { auth, isMember = true, organizer = false, geometry = {}, spawn } = {}) {
  await page.addInitScript(() => sessionStorage.setItem("clubhouse-control-guide-seen", "true"));
  const api = await installApiFixture(page, { auth });
  if (organizer) api.activeMember = { ...leader, avatarUrl: "https://avatars.githubusercontent.com/u/33351653" };
  const startrack = seeds.blueprint("startrack");
  const templateKey = "startrack-christmas";
  const snapshot = {
    ...startrack,
    spawn: spawn ?? startrack.spawn,
    blueprintRef: { ...startrack.blueprintRef, templateKey },
    geometry: {
      ...startrack.geometry,
      architectureStyle: "startrack",
      ...geometry,
      christmasEvent: {
        tree: { x: startrack.spawn.x, z: startrack.geometry.building.maxZ + 9 },
        gifts: Array.from({ length: 20 }, (_, index) => ({ id: `gift-${index + 1}`, x: index, z: 21 })),
        snowmen: [{ id: "snowman-wanted", x: 12, z: 23 }, { id: "snowman-1", x: 13, z: 23 }],
        ...overrides
      }
    },
    defaultRoom: { ...startrack.defaultRoom, template: templateKey },
    room: { ...startrack.defaultRoom, template: templateKey },
    revision: 1, canEdit: isMember, updatedAt: null
  };
  const endpoint = `**/api/groups/${group.id}`;
  const fulfill = (route, data) => route.fulfill({ json: { success: true, data, error: null } });
  if (!isMember) {
    await page.route(endpoint, (route) => fulfill(route, { ...group, currentMemberRole: null, leader: { ...group.leader, memberId: 99 } }));
  }
  let saved;
  await page.route(`${endpoint}/space`, (route) => {
    if (route.request().method() === "PUT") {
      saved = route.request().postDataJSON();
      snapshot.room = saved.room;
      snapshot.revision += 1;
    }
    return fulfill(route, snapshot);
  });
  await page.route(`${endpoint}/space/join-token`, (route) => route.fulfill({
    status: 503, json: { success: false, data: null, error: { code: "REALTIME_DISABLED", message: "로컬 테스트" } }
  }));
  return { endpoint, fulfill, savedRoom: () => saved?.room };
}

test("footsteps play on snow and stay silent inside the building", async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 900, height: 560 });
  const { building, walls } = seeds.blueprint("startrack").geometry;
  await page.addInitScript(() => {
    window.footstepDurations = [];
    window.footstepAudioReady = false;
    const prototype = HTMLMediaElement.prototype;
    const isFootstep = (source) => source.endsWith("/omgaudio-footstep-snow.wav");
    const source = Object.getOwnPropertyDescriptor(prototype, "src");
    Object.defineProperty(prototype, "src", {
      ...source,
      set(value) {
        if (isFootstep(value)) {
          this.addEventListener("loadeddata", () => { window.footstepAudioReady = true; }, { once: true });
        }
        source.set.call(this, value);
      }
    });
    const play = prototype.play;
    prototype.play = function () {
      if (isFootstep(this.src)) window.footstepDurations.push(this.duration);
      return play.call(this);
    };
  });
  const { endpoint, fulfill } = await installChristmasSpace(page, {}, {
    spawn: { x: 3.9, y: 0, z: building.maxZ + 2.2 },
    geometry: {
      walls: walls.filter(wall => wall.z !== building.maxZ),
      facilityWalk: [],
      christmasScenery: {
        pond: { x: 48, z: 36, radiusX: 8.5, radiusZ: 5.5 },
        lake: { x: 120, z: 46, radiusX: 41, radiusZ: 28 },
        pines: [], lanterns: []
      }
    }
  });
  await page.route(`${endpoint}/christmas-event`, (route) => fulfill(route, {
    myGiftIds: [], giftRanking: [], snowmanWinner: null, ornaments: []
  }));
  await page.goto(`/groups/${group.id}/space`);
  const guide = page.getByRole("dialog", { name: "스타트랙 크리스마스" });
  await expect(guide).toBeVisible({ timeout: 75_000 });
  await page.keyboard.press("Escape");
  await expect(guide).toBeHidden();
  await page.getByRole("dialog", { name: "크리스마스 현황판" }).getByRole("button", { name: "닫기", exact: true }).click();
  const canvas = page.locator(".room-canvas[tabindex]");
  await canvas.focus();
  await canvas.press("Shift");
  await expect.poll(() => page.evaluate(() => window.footstepAudioReady)).toBe(true);
  const durations = () => page.evaluate(() => window.footstepDurations);
  async function walkFor(key, milliseconds) {
    await page.keyboard.down(key);
    try {
      await page.evaluate((target) => new Promise(resolve => {
        let elapsed = 0;
        let previous = performance.now();
        function advance(now) {
          // The movement loop caps its elapsed time on slow frames.
          elapsed += Math.max(0, Math.min(now - previous, 50));
          previous = now;
          if (elapsed >= target) resolve();
          else requestAnimationFrame(advance);
        }
        requestAnimationFrame(advance);
      }), milliseconds);
    } finally {
      await page.keyboard.up(key);
    }
  }
  expect(await durations()).toEqual([]);
  await walkFor("w", 1050);
  expect(await durations()).toEqual([0.65]);
  await page.keyboard.down("s");
  try {
    await expect.poll(async () => (await durations()).length, { timeout: 35_000 }).toBeGreaterThan(1);
  } finally {
    await page.keyboard.up("s");
  }
  await page.getByRole("button", { name: "메뉴 펼치기" }).click();
  await page.getByRole("button", { name: "화면과 소리" }).click();
  const settings = page.getByRole("dialog", { name: "화면과 소리" });
  await settings.getByRole("button", { name: "소리와 통화" }).click();
  const effects = settings.getByRole("switch", { name: "효과음" });
  await effects.click();
  await expect(effects).not.toBeChecked();
  await settings.getByRole("button", { name: "닫기" }).click();
  await canvas.focus();
  const before = await durations();
  await walkFor("s", 650);
  expect(await durations()).toEqual(before);
});

test.describe("mobile Christmas visit", () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 844, height: 390 } });

  test("hides the header on entry and handles the joystick and camera together", async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => {
      Object.defineProperty(screen.orientation, "lock", { value: undefined });
    });
    const { endpoint, fulfill } = await installChristmasSpace(page);
    await page.route(`${endpoint}/christmas-event`, (route) => fulfill(route, {
      myGiftIds: [], giftRanking: [], snowmanWinner: null, ornaments: []
    }));
    await page.goto(`/groups/${group.id}`);
    const header = page.locator(".app-header");
    await expect(header).toBeVisible();
    await page.getByRole("button", { name: "놀러가기" }).tap({ timeout: 50_000 });
    const guide = page.getByRole("dialog", { name: "스타트랙 크리스마스" });
    await expect(guide.getByText("왼쪽 조이스틱으로")).toBeInViewport({ timeout: 55_000 });
    await guide.getByRole("button", { name: "현황판 보기" }).tap();
    const board = page.getByRole("dialog", { name: "크리스마스 현황판" });
    await board.getByRole("button", { name: "닫기", exact: true }).tap();
    const menu = page.getByRole("button", { name: "메뉴 펼치기" });
    const stick = page.getByRole("button", { name: "이동 조이스틱" });
    await expect(stick).toBeVisible({ timeout: 50_000 });
    await expect(header).toBeHidden();
    const progress = page.getByRole("group", { name: "크리스마스 이벤트 현황" });
    const tree = page.getByRole("button", { name: /트리 꾸미기/ });
    await expect(tree).toBeVisible();
    for (const viewport of [{ width: 568, height: 320 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(viewport);
      const strip = await progress.boundingBox();
      expect((await tree.boundingBox()).y).toBeGreaterThan(strip.y + strip.height);
      await tree.tap({ trial: true });
    }
    const menuBounds = await menu.boundingBox();
    expect(menuBounds.width).toBeGreaterThanOrEqual(44);
    expect(menuBounds.height).toBeGreaterThanOrEqual(44);
    await expect(page.getByRole("button", { name: "점프", exact: true })).toBeVisible();
    const { x, y, width, height } = await stick.boundingBox();
    const client = await page.context().newCDPSession(page);
    const thumb = stick.locator(".clubhouse-walk-joystick__thumb");
    const center = { x: x + width / 2, y: y + height / 2, id: 1 };
    const ahead = { ...center, y: center.y - 32 };
    const look = { x: x + width * 0.8, y: center.y, id: 2 };
    const touch = (type, touchPoints) => client.send("Input.dispatchTouchEvent", { type, touchPoints });
    const canvas = page.locator(".room-canvas canvas").first();
    await expect.poll(() => canvas.evaluate(element => {
      const bounds = element.getBoundingClientRect();
      return document.elementFromPoint(bounds.left + bounds.width * 0.7, bounds.top + bounds.height * 0.4) === element;
    })).toBe(true);
    await canvas.evaluate((element) => {
      let captures = 0;
      element.addEventListener("gotpointercapture", () => { element.dataset.testLookCaptures = String(++captures); });
    });
    await touch("touchStart", [center]);
    await touch("touchMove", [ahead]);
    await expect(thumb).not.toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, 0)");
    await touch("touchStart", [ahead, look]);
    await touch("touchMove", [ahead, { ...look, x: look.x + 45 }]);
    await expect(canvas).toHaveAttribute("data-test-look-captures", "1");
    await expect(stick).toHaveAttribute("data-active", "");
    await expect(stick).toHaveAttribute("data-running", "");
    await touch("touchEnd", [look]);

    const snow = page.getByRole("button", { name: "눈덩이", exact: true });
    await expect(snow).toBeVisible();
    const box = await snow.boundingBox();
    const jump = await page.getByRole("button", { name: "점프", exact: true }).boundingBox();
    expect(box.x).toBeGreaterThan(width * 0.7);
    expect(box.x + box.width).toBeLessThan(jump.x);
    expect(box.width).toBeGreaterThanOrEqual(44);
    const finger = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 3 };
    await touch("touchStart", [ahead, finger]);
    await touch("touchMove", [ahead, { ...finger, x: finger.x - 12 }]);
    await touch("touchMove", [ahead, { ...finger, x: finger.x - 100 }]);
    await expect(canvas).toHaveAttribute("data-test-look-captures", "2");
    await touch("touchEnd", [finger]);
    await expect(snow).toHaveAttribute("aria-pressed", "false");
    await expect(stick).toHaveAttribute("data-active", "");
    await touch("touchStart", [ahead, finger]);
    await touch("touchEnd", [finger]);
    const throwing = page.getByRole("button", { name: "눈 던지기", exact: true });
    await expect(throwing).toBeVisible();
    expect(await throwing.boundingBox()).toEqual(box);
    await expect(page.getByRole("button", { name: "맨손으로 돌아가기" })).toBeVisible();
    await touch("touchEnd", []);
    await expect(thumb).toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, 0)");
    await menu.tap();
    await page.getByRole("button", { name: "아지트 나가기" }).tap();
    await page.getByRole("button", { name: "나가기", exact: true }).click();
    await expect(header).toBeVisible();
  });
});

async function enterChristmasSpace(page) {
  await page.getByRole("button", { name: "놀러가기" }).click({ timeout: 50_000 });
  await page.getByRole("button", { name: "현황판 보기", exact: true }).click({ timeout: 55_000 });
  const board = page.getByRole("dialog", { name: "크리스마스 현황판" });
  await board.getByRole("button", { name: "닫기", exact: true }).click();
}

for (const auth of ["anonymous", "authenticated"]) {
  test(`a guest with ${auth} access can visit but cannot interact with the event`, async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 820 });
    const { endpoint } = await installChristmasSpace(page, {}, { auth, isMember: false });
    const eventRequests = [];
    await page.route(`${endpoint}/christmas-event**`, (route) => {
      eventRequests.push(route.request().method());
      return route.fulfill({ status: 403, json: { success: false } });
    });
    const notice = page.getByText("크리스마스 이벤트는 모임원만 참여할 수 있어요.");
    await page.goto(`/groups/${group.id}`);
    await expect(notice).toBeHidden();
    await page.getByRole("button", { name: "놀러가기" }).click({ timeout: 50_000 });
    const progress = page.getByRole("group", { name: "크리스마스 이벤트 현황" });
    await expect(progress).toBeVisible({ timeout: 55_000 });
    await expect(notice).toBeHidden();
    await expect(progress.getByRole("button", { name: "이벤트 가이드" })).toBeVisible();
    await page.keyboard.press("q");
    await progress.getByRole("button", { name: /선물 상자 현황/ }).click();
    await expect(notice).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "닫기", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(eventRequests).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath("christmas-guest.png") });
  });
}

test("opens the board after the welcome guide and lets crew use the progress buttons", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 820 });
  const { endpoint, fulfill } = await installChristmasSpace(page);
  await page.addInitScript((memberId) => {
    localStorage.setItem(`jarihana:startrack-christmas:guide:${memberId}`, "seen");
  }, leader.id);
  await page.route(`${endpoint}/christmas-event`, (route) => fulfill(route, {
    myGiftIds: [], giftRanking: [], snowmanWinner: null, ornaments: []
  }));
  const guide = page.getByRole("dialog", { name: "스타트랙 크리스마스" });
  const board = page.getByRole("dialog", { name: "크리스마스 현황판" });
  const progress = page.getByRole("group", { name: "크리스마스 이벤트 현황" });
  const enter = page.getByRole("button", { name: "놀러가기" });
  const chapters = [
    ["선물 상자 찾기", "gifts"],
    ["눈사람 현상수배", "wanted"],
    ["크리스마스 트리 꾸미기", "tree"],
    ["눈덩이 던지기", "snowball"]
  ];

  await page.goto(`/groups/${group.id}`);
  await expect(guide).toBeHidden();
  await enter.click({ timeout: 50_000 });
  await expect(guide).toBeVisible({ timeout: 55_000 });
  for (const [title, images] of chapters) {
    await expect(guide.getByRole("heading", { name: title })).toBeVisible();
    const scenes = guide.getByRole("list").locator("img");
    await expect(scenes).toHaveCount(3);
    for (let index = 0; index < 3; index += 1) {
      await expect(scenes.nth(index)).toHaveAttribute("src", `/game-assets/christmas/guide-${images}-${index + 1}.webp`);
      await expect(scenes.nth(index)).toHaveJSProperty("naturalWidth", 448);
    }
    await guide.screenshot({ path: testInfo.outputPath(`christmas-guide-${images}.png`) });
    if (images !== "snowball") await guide.getByRole("button", { name: "다음" }).click();
  }
  await expect(guide.getByRole("heading", { name: "맞으면 입구로 돌아가요" })).toBeVisible();
  await guide.getByRole("button", { name: "현황판 보기" }).click();
  await expect(guide).toBeHidden();
  await expect(board.getByRole("tab", { name: "선물 상자", selected: true })).toBeVisible();
  await expect(board.getByRole("button", { name: "닫기", exact: true })).toBeFocused();
  await board.getByRole("button", { name: "닫기", exact: true }).click();
  await page.keyboard.press("q");
  const clubhouse = page.locator(".group-clubhouse--expanded");
  await expect(clubhouse).toHaveAttribute("data-hud-layout", "e");
  const header = clubhouse.getByRole("button", { name: "메뉴 펼치기" });
  const back = await header.boundingBox();
  const strip = await progress.boundingBox();
  expect(Math.abs(strip.y + strip.height / 2 - back.y - back.height / 2)).toBeLessThan(2);
  await page.screenshot({ path: testInfo.outputPath("christmas-default.png") });
  await page.setViewportSize({ width: 768, height: 820 });
  const narrowBack = await header.boundingBox();
  expect((await progress.boundingBox()).y).toBeGreaterThan(narrowBack.y + narrowBack.height);
  await page.setViewportSize({ width: 1280, height: 820 });
  await progress.screenshot({ path: testInfo.outputPath("christmas-quick-actions.png") });
  await progress.getByRole("button", { name: /선물 상자 현황/ }).click();
  await expect(board.getByRole("tab", { name: "선물 상자", selected: true })).toBeVisible();
  await board.getByRole("button", { name: "닫기", exact: true }).click();
  await progress.getByRole("button", { name: /눈사람 수배 현황/ }).click();
  await expect(board.getByRole("tab", { name: "눈사람 수배", selected: true })).toBeVisible();
  await board.getByRole("button", { name: "닫기", exact: true }).click();
  await header.click();
  await page.getByRole("button", { name: "아지트 나가기" }).click();
  await page.getByRole("button", { name: "나가기", exact: true }).click();
  await expect(enter).toBeVisible();
  await expect(guide).toBeHidden();

  await enter.click({ timeout: 50_000 });
  await expect(guide.getByRole("heading", { name: "선물 상자 찾기" })).toBeVisible({ timeout: 55_000 });
  await page.keyboard.press("Escape");
  await expect(guide).toBeHidden();
  await expect(board).toBeVisible();
  await board.getByRole("button", { name: "닫기", exact: true }).click();

  await page.keyboard.press("q");
  await page.getByRole("button", { name: "이벤트 가이드", exact: true }).click();
  await expect(guide).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(guide.getByRole("button", { name: "탐험 시작" })).toBeInViewport();
  await guide.screenshot({ path: testInfo.outputPath("christmas-guide-narrow.png") });
  await page.keyboard.press("Escape");
  await expect(guide).toBeHidden();
  await expect(board).toBeHidden();
});

test("the notice board shows personal progress and each crew member's discoveries", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 820 });
  const startrack = seeds.blueprint("startrack");
  const { endpoint, fulfill } = await installChristmasSpace(page, {
    noticeBoard: { x: startrack.spawn.x, z: startrack.geometry.building.maxZ + 10.5 },
    tree: { x: startrack.spawn.x + 10, z: startrack.geometry.building.maxZ + 9 },
    gifts: Array.from({ length: 20 }, (_, index) => ({
      id: `gift-${index + 1}`, x: index, z: 21, ...(index === 4 ? { hint: "장작 옆을 살펴보세요." } : {})
    })),
    snowmen: [
      { id: "snowman-wanted", x: 12, z: 23 },
      { id: "snowman-wanted-silk-hat", x: 13, z: 23, body: "round", hat: "top", hatColor: "#365347",
        scarf: "#377f5a", prop: "cane", wantedPoster: {
          title: "실크햇 눈사람", clues: ["짙은 초록 실크햇", "초록 목도리", "손에 든 지팡이 사탕"],
          portrait: "wanted-snowman-silk-hat.png"
        } }
    ],
    wantedSighting: "연못 건너 숲에서 봤대요."
  });
  const state = {
    myGiftIds: ["gift-1", "gift-3"],
    giftRanking: [
      { memberId: 2, nickname: "하나", count: 4, rank: 1, giftIds: ["gift-1", "gift-2", "gift-5", "gift-8"] },
      { memberId: leader.id, nickname: leader.crewName, count: 2, rank: 2, giftIds: ["gift-1", "gift-3"] }
    ],
    snowmanWinner: null,
    snowmanWinners: { "snowman-wanted-silk-hat": { memberId: 4, nickname: "미르" } },
    ornaments: []
  };
  await page.route(`${endpoint}/christmas-event`, (route) => fulfill(route, state));
  await page.goto(`/groups/${group.id}`);
  await enterChristmasSpace(page);
  const prompt = page.getByRole("button", { name: "크리스마스 현황판 보기" });
  await expect(prompt).toBeVisible({ timeout: 45_000 });
  await page.keyboard.press("e");
  const board = page.getByRole("dialog", { name: "크리스마스 현황판" });
  const gifts = board.getByRole("tabpanel", { name: "선물 상자" });
  await expect(gifts.getByText("내 기록 2 / 20")).toBeVisible();
  const slots = gifts.getByRole("list", { name: "선물 상자별 발견 현황" });
  await expect(slots.locator('[data-discovery="mine"]')).toHaveCount(2);
  await expect(slots.locator('[data-discovery="crew"]')).toHaveCount(3);
  await expect(slots.locator('[data-discovery="unseen"]')).toHaveCount(15);
  await expect(slots.getByRole("listitem").first().getByText(`${leader.crewName} (나)`)).toBeVisible();
  await expect(slots.getByRole("listitem").first().getByText("하나")).toBeVisible();
  await expect(slots.getByRole("listitem").nth(1).getByText("하나")).toBeVisible();
  await expect(gifts.locator("img").first()).toHaveJSProperty("complete", true);
  await expect(gifts.getByText("가장 많이 찾은 크루에게 상품을 드려요.")).toBeVisible();
  await board.screenshot({ path: testInfo.outputPath("notice-board-gifts.png") });
  await gifts.getByRole("button", { name: "선물 힌트 보기" }).click();
  await expect(gifts.getByText("장작 옆을 살펴보세요.")).toBeVisible();

  await board.getByRole("tab", { name: "선물 상자" }).focus();
  await page.keyboard.press("ArrowRight");
  const wanted = board.getByRole("tabpanel", { name: "눈사람 수배" });
  const gold = wanted.getByRole("article", { name: "금빛 별 눈사람" });
  const silk = wanted.getByRole("article", { name: "실크햇 눈사람" });
  await expect(gold.getByText("수배 중", { exact: true })).toBeVisible();
  const silhouette = gold.getByRole("img", { name: "수배 눈사람 실루엣" });
  await expect(silhouette).toHaveCSS("filter", "brightness(0) opacity(0.84)");
  await expect(silhouette).toHaveJSProperty("naturalWidth", 320);
  await expect(silk.getByRole("img", { name: "정답 눈사람 사진" })).toHaveJSProperty("naturalWidth", 320);
  await expect(silk.getByText("발견!", { exact: true })).toBeVisible();
  await expect(silk.getByText("미르", { exact: true })).toBeVisible();
  expect((await gold.boundingBox()).height).toBeCloseTo((await silk.boundingBox()).height);
  await board.screenshot({ path: testInfo.outputPath("notice-board-wanted.png") });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(gold).toBeVisible();
  expect((await gold.boundingBox()).height).toBeCloseTo((await silk.boundingBox()).height);
  expect((await silk.boundingBox()).y).toBeGreaterThan((await gold.boundingBox()).y);
  await board.screenshot({ path: testInfo.outputPath("notice-board-mobile.png") });
  await gold.getByRole("button", { name: "목격담 보기" }).click();
  await expect(gold.getByText("연못 건너 숲에서 봤대요.")).toBeVisible();

  state.snowmanWinners["snowman-wanted"] = { memberId: 3, nickname: "모카" };
  await expect(gold.getByText("발견!", { exact: true })).toBeVisible({ timeout: 40_000 });
  await expect(gold.getByRole("img", { name: "정답 눈사람 사진" })).toHaveCSS("filter", "none");
  await expect(gold.getByText("모카", { exact: true })).toBeVisible();
  await expect(silk.getByText("미르", { exact: true })).toBeVisible();
  await board.getByRole("tab", { name: "크루 집계" }).click();
  const records = board.getByRole("tabpanel", { name: "크루 집계" });
  await expect(records.getByText("발견한 상자 · 1번, 2번, 5번, 8번")).toBeVisible();
  await expect(records.getByText("모카", { exact: true })).toBeVisible();
  await expect(records.getByText("미르", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(board).toBeHidden();
});

test("a crew member picks a branch before an ornament and can read the tree's letters", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 820 });
  const { endpoint, fulfill } = await installChristmasSpace(page);
  const state = {
    myGiftIds: [], giftRanking: [], snowmanWinner: null,
    ornaments: [
      { memberId: 2, author: "하나", slot: "r4-01", type: "bell", message: "올해 함께해 줘서 고마워요." },
      { memberId: 3, author: "나무", slot: "r3-02", type: "gift" }
    ]
  };
  const actions = [];
  await page.route(`${endpoint}/christmas-event`, (route) => fulfill(route, state));
  await page.route(`${endpoint}/christmas-event/actions`, (route) => {
    const action = route.request().postDataJSON();
    actions.push(action);
    state.ornaments = state.ornaments.filter(({ memberId }) => memberId !== leader.id);
    if (action.ornament) state.ornaments.push({ memberId: leader.id, author: leader.crewName, ...action.ornament });
    return fulfill(route, { state, outcome: action.ornament ? "ORNAMENT_SAVED" : "ORNAMENT_REMOVED" });
  });

  await page.goto(`/groups/${group.id}`);
  await enterChristmasSpace(page);
  const treePrompt = page.getByRole("button", { name: /트리 꾸미기/ });
  await expect(treePrompt).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("e");
  const editor = page.getByRole("dialog", { name: "우리 크리스마스 트리" });
  const ornamentTab = editor.getByRole("tab", { name: "장식함" });
  const letterTab = editor.getByRole("tab", { name: "편지" });
  const bell = editor.locator(".tree-swatch[data-type=bell]");
  const freeBranches = editor.locator(".kaykit-branch[data-occupied=false]:visible");
  await expect(freeBranches.first()).toBeVisible({ timeout: 55_000 });
  await expect(bell).toBeDisabled();
  await expect(ornamentTab).toHaveAttribute("aria-selected", "true");
  await expect(editor.locator(".tree-swatch[aria-pressed=true]")).toHaveCount(0);

  await editor.getByRole("button", { name: "나무 님이 단 장식" }).hover();
  await expect(editor.getByText("나무 님이 단 장식", { exact: true })).toBeVisible();
  const otherLetter = editor.locator(".kaykit-branch[data-letter=true][data-author='하나']");
  await otherLetter.hover();
  await expect(editor.getByText("하나의 편지", { exact: true })).toBeVisible();
  await otherLetter.click();
  const paper = page.locator("#tree-editor-crew-note");
  await expect(paper.getByText("올해 함께해 줘서 고마워요.")).toBeVisible();
  await paper.getByRole("button", { name: "편지 닫기" }).click();

  await letterTab.click();
  const letters = editor.getByRole("tabpanel", { name: "편지" });
  await letters.getByRole("button", { name: /하나/ }).click();
  await expect(paper.getByText("올해 함께해 줘서 고마워요.")).toBeVisible();
  await paper.getByRole("button", { name: "편지 닫기" }).click();
  await ornamentTab.click();
  await editor.getByRole("button", { name: "꼭대기", exact: true }).click();
  await editor.getByRole("button", { name: "오른쪽으로 회전" }).click();
  await editor.locator(".kaykit-branch[data-band=top][data-occupied=false]:visible").first().click();
  await expect(bell).toBeEnabled();
  await bell.click();
  await expect(bell).toHaveAttribute("aria-pressed", "true");
  await editor.getByRole("button", { name: "편지 쓰기" }).click();
  await paper.getByRole("textbox").fill("메리 크리스마스!");
  await paper.getByRole("button", { name: "편지 저장" }).click();
  await expect(editor.getByText("트리에 장식과 글을 등록했어요.")).toBeVisible();
  expect(actions[0]).toMatchObject({ type: "SAVE_ORNAMENT", ornament: { type: "bell", message: "메리 크리스마스!" } });

  await freeBranches.first().click();
  const move = page.getByRole("alertdialog", { name: "장식을 다른 가지로 옮길까요?" });
  await expect(move).toBeVisible();
  await move.getByRole("button", { name: "취소" }).click();
  await expect(move).toBeHidden();
  expect(actions).toHaveLength(1);

  await letterTab.click();
  await expect(letters.getByRole("button", { name: /하나/ })).toBeVisible();
  await expect(letters.getByRole("button", { name: /메리 크리스마스/ })).toBeVisible();
  await editor.getByRole("button", { name: "내 장식 선택" }).click();
  await expect(ornamentTab).toHaveAttribute("aria-selected", "true");
  await expect(editor.getByRole("button", { name: "장식 바꾸기" })).toBeVisible();
  const remove = editor.getByRole("button", { name: "장식 떼기", exact: true });
  await expect(remove).toHaveClass(/tree-danger/);
  await remove.click();
  const removal = page.getByRole("alertdialog", { name: "장식과 편지를 뗄까요?" });
  await removal.getByRole("button", { name: "편지와 함께 떼기" }).click();
  await expect(editor.getByText("내 장식과 글을 지웠어요.")).toBeVisible();
  const apply = editor.getByRole("button", { name: "여기에 달기" });
  await expect(apply).toBeDisabled();
  await editor.getByRole("button", { name: "편지", exact: true }).click();
  await apply.click();
  await expect(paper.getByRole("button", { name: "편지 달기" })).toBeDisabled();
  await paper.getByRole("textbox").fill("새 편지예요.");
  await paper.getByRole("button", { name: "편지 달기" }).click();
  await expect(remove).toBeVisible();
  expect(actions.at(-1)).toMatchObject({
    type: "SAVE_ORNAMENT",
    ornament: { slot: actions[0].ornament.slot, type: "letter", message: "새 편지예요." }
  });
  await editor.getByRole("button", { name: "탐험으로 돌아가기" }).click();
  await expect(editor).toBeHidden();
  await expect(treePrompt).toBeVisible();
});

test("reads and edits a letter directly from the tree", async ({ page }) => {
  test.setTimeout(140_000);
  await page.setViewportSize({ width: 1280, height: 820 });
  const { endpoint, fulfill } = await installChristmasSpace(page);
  const own = { memberId: leader.id, author: leader.crewName, slot: "r3-01", type: "letter", message: "새 편지예요." };
  const state = { myGiftIds: [], giftRanking: [], snowmanWinner: null, ornaments: [own] };
  const actions = [];
  await page.route(`${endpoint}/christmas-event`, (route) => fulfill(route, state));
  await page.route(`${endpoint}/christmas-event/actions`, (route) => {
    const action = route.request().postDataJSON();
    actions.push(action);
    state.ornaments = [{ ...own, ...action.ornament }];
    return fulfill(route, { state, outcome: "ORNAMENT_SAVED" });
  });

  await page.goto(`/groups/${group.id}`);
  await enterChristmasSpace(page);
  await expect(page.getByRole("button", { name: /트리 꾸미기/ })).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("e");
  const editor = page.getByRole("dialog", { name: "우리 크리스마스 트리" });
  const paper = page.locator("#tree-editor-crew-note");
  await expect(editor.getByRole("button", { name: "내 편지 보기" })).toBeVisible({ timeout: 55_000 });
  await editor.getByRole("button", { name: "내 편지 보기" }).click();
  await expect(paper.getByText("새 편지예요.", { exact: true })).toBeVisible();
  await paper.getByRole("button", { name: "편지 수정" }).click();
  await paper.getByRole("textbox").fill("트리에서 편지를 수정했어요.");
  await paper.getByRole("button", { name: "편지 저장" }).click();
  await expect(paper).toBeHidden();
  expect(actions.at(-1)).toMatchObject({
    type: "SAVE_ORNAMENT",
    ornament: { slot: own.slot, type: "letter", message: "트리에서 편지를 수정했어요." }
  });
  await editor.getByRole("button", { name: "내 편지 보기" }).click();
  await expect(paper.getByText("트리에서 편지를 수정했어요.", { exact: true })).toBeVisible();
});

test("opens yard letters directly and through the crosshair", async ({ page }, testInfo) => {
  await page.addInitScript(() => localStorage.setItem("clubhouse-hud-layout", "d"));
  test.setTimeout(140_000);
  await page.setViewportSize({ width: 1280, height: 820 });
  const startrack = seeds.blueprint("startrack");
  const { endpoint, fulfill } = await installChristmasSpace(page, {
    tree: { x: startrack.spawn.x, z: startrack.geometry.building.maxZ + 3 }
  });
  const own = { memberId: leader.id, author: leader.crewName, slot: "r2-01", type: "letter", message: "마당에 먼저 남긴 편지예요." };
  const other = { memberId: 2, author: "하나", slot: "r3-01", type: "letter", message: "크루들이 따뜻한 겨울을 보내길!" };
  const state = { myGiftIds: [], giftRanking: [], snowmanWinner: null, ornaments: [own, other] };
  const actions = [];
  await page.route(`${endpoint}/christmas-event`, (route) => fulfill(route, state));
  await page.route(`${endpoint}/christmas-event/actions`, (route) => {
    const action = route.request().postDataJSON();
    actions.push(action);
    state.ornaments = [{ ...own, ...action.ornament }, other];
    return fulfill(route, { state, outcome: "ORNAMENT_SAVED" });
  });
  await page.goto(`/groups/${group.id}`);
  await enterChristmasSpace(page);
  const room = page.locator(".room-canvas");
  const canvas = room.locator("canvas").first();
  await expect(canvas).toBeVisible({ timeout: 55_000 });
  await expect(room).not.toHaveAttribute("data-mouse-look", "active");
  const paper = page.locator("#tree-editor-crew-note");
  // The two letters are on the front of the tree, nine meters from the visit spawn in this fixture.
  await expect(async () => {
    await page.mouse.click(720, 429);
    await expect(paper.getByText(own.message, { exact: true })).toBeVisible({ timeout: 1200 });
  }).toPass({ timeout: 25_000 });
  await expect(page.getByRole("dialog", { name: "우리 크리스마스 트리" })).toHaveCount(0);
  await paper.getByRole("button", { name: "편지 수정" }).click();
  const input = paper.getByRole("textbox");
  await expect(input).toHaveValue(own.message);
  const updated = "마당에서도 편지를 수정했어요.";
  await input.fill(updated);
  await paper.screenshot({ path: testInfo.outputPath("yard-letter-edit.png") });
  await paper.getByRole("button", { name: "편지 저장" }).click();
  await expect(paper.getByText(updated, { exact: true })).toBeVisible();
  expect(actions).toEqual([{ type: "SAVE_ORNAMENT", ornament: { slot: own.slot, type: own.type, message: updated } }]);
  await page.keyboard.press("Escape");
  await expect(paper).toBeHidden();

  await page.mouse.move(640, 410);
  await page.mouse.down();
  await page.mouse.move(651, 387);
  await page.mouse.up();
  await expect(room).not.toHaveAttribute("data-mouse-look", "active");
  await expect(page.locator(".room-canvas__reticle")).toHaveAttribute("data-aimed", "true");
  await expect(page.getByRole("button", { name: "하나 님의 편지 읽기" })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("yard-letter-crosshair.png") });
  await page.keyboard.press("e");
  await expect(paper.getByText(other.message, { exact: true })).toBeVisible();
  await expect(paper.getByRole("button", { name: "편지 수정" })).toBeHidden();
  await expect(paper.getByRole("heading", { name: other.author })).toBeFocused();
});

for (const blocked of [false, true]) {
  test(`the organizer sees ${blocked ? "a blocked bench preview" : "the placed bench"} in the Christmas front yard`, async ({ page }, testInfo) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 1280, height: 820 });
    const startrack = seeds.blueprint("startrack").geometry;
    const yard = { minX: -190, maxX: 190, minZ: -150, maxZ: 160 };
    const { endpoint, fulfill, savedRoom } = await installChristmasSpace(page, {}, {
      organizer: true,
      geometry: {
        yard,
        mezzanine: { ...startrack.mezzanine, ...yard },
        facilityPlacement: blocked ? [...startrack.facilityPlacement, {
          minX: startrack.building.minX, maxX: startrack.building.maxX, minZ: startrack.building.maxZ,
          maxZ: startrack.building.maxZ + 16, level: 1
        }] : startrack.facilityPlacement,
        christmasScenery: {
          pond: { x: 48, z: 36, radiusX: 8.5, radiusZ: 5.5 },
          lake: { x: 120, z: 46, radiusX: 41, radiusZ: 28 },
          pines: [{ x: 28, z: 48, height: 8 }, { x: -48, z: 30, height: 10 }], lanterns: []
        }
      }
    });
    await page.route(`${endpoint}/christmas-event`, (route) => fulfill(route, {
      myGiftIds: [], giftRanking: [], snowmanWinner: null, ornaments: []
    }));
    await page.goto(`/groups/${group.id}/space`);
    const guide = page.getByRole("dialog", { name: "스타트랙 크리스마스" });
    await expect(guide).toBeVisible({ timeout: 90_000 });
    await guide.getByRole("button", { name: "현황판 보기" }).click();
    const board = page.getByRole("dialog", { name: "크리스마스 현황판" });
    await board.getByRole("button", { name: "닫기", exact: true }).click();
    await expect(board).toBeHidden();
    await page.getByRole("button", { name: "메뉴 펼치기" }).click();
    await page.getByRole("button", { name: "아지트 꾸미기", exact: true }).click();
    if (!blocked) {
      await page.getByRole("button", { name: "시점 도구 펼치기" }).click();
      const topView = page.getByRole("button", { name: "위에서 보기", exact: true });
      await topView.click();
      await expect(topView).toHaveAttribute("aria-pressed", "true");
      await page.screenshot({ path: testInfo.outputPath("christmas-editor-top.png") });
      await page.getByRole("button", { name: "확대", exact: true }).click();
      await expect(topView).toHaveAttribute("aria-pressed", "true");
    }

    await page.getByRole("navigation", { name: "꾸미기 도구" }).getByRole("button", { name: "가구 추가", exact: true }).click();
    await page.getByRole("textbox", { name: "가구와 시설 검색" }).fill("스타트렉 크루 벤치");
    await page.getByRole("button", { name: "마당에 놓기" }).click();
    await page.getByRole("button", { name: "스타트렉 크루 벤치 추가" }).click();
    await expect(page.getByRole("textbox", { name: "가구와 시설 검색" })).toBeHidden();
    if (blocked) {
      const cancel = page.getByRole("button", { name: "벤치 배치 취소" });
      await expect(cancel).toBeVisible();
      const save = page.getByRole("button", { name: "저장", exact: true });
      await expect(save).not.toHaveAttribute("data-unsaved", "true");
      await page.screenshot({ path: testInfo.outputPath("christmas-bench-preview.png") });
      await cancel.click();
      await expect(cancel).toBeHidden();
      expect(savedRoom()).toBeUndefined();

      await page.getByRole("navigation", { name: "꾸미기 도구" }).getByRole("button", { name: "가구 추가", exact: true }).click();
      await page.getByRole("textbox", { name: "가구와 시설 검색" }).fill("스타트렉 크루 벤치");
      await page.getByRole("button", { name: "스타트렉 크루 벤치 추가" }).click();
      await expect(cancel).toBeVisible();
      // The fitted 1280×820 yard view puts the preview in the center below the facade.
      await page.mouse.move(590, 547);
      await page.mouse.down();
      await page.mouse.move(600, 675, { steps: 8 });
      await page.mouse.up();
      await expect(save).toHaveAttribute("data-unsaved", "true");
      await expect(cancel).toBeHidden();
      await save.click();
      await expect.poll(() => savedRoom()?.items.find(item => item.kind === "startrackCrewBench")?.z)
        .toBeGreaterThan(startrack.building.maxZ + 16);
      expect(savedRoom().items.some(item => item.placementPreview)).toBe(false);
      return;
    }
    await page.screenshot({ path: testInfo.outputPath("christmas-front-yard-bench.png") });
    await page.getByRole("button", { name: "저장", exact: true }).click();
    await expect.poll(() => savedRoom()?.items.find(item => item.kind === "startrackCrewBench")?.z)
      .toBeGreaterThan(startrack.building.maxZ);
    const bench = savedRoom().items.find(item => item.kind === "startrackCrewBench");
    expect(bench.z).toBeLessThan(startrack.building.maxZ + 16);
    expect(Math.abs(bench.x - (startrack.building.minX + startrack.building.maxX) / 2)).toBeLessThan(10);
  });
}
