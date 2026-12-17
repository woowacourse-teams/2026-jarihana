import { expect, test } from "playwright/test";

import { AVATAR_PRESETS } from "../../public/sparring-arena/src/avatar-appearance.js";
import { installApiFixture } from "./api-fixture.js";

const returnTargetStorageKey = "jarihana:auth:return-target";

function watchBrowserFailures(page, expectedFetchFailures = []) {
  const failures = [];
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const locationUrl = message.location().url;
    const expectedFailure = expectedFetchFailures.some(({ path, status }) => {
      const responsePattern = new RegExp(`Failed to load resource.*status.*${status}`, "i");
      return (
        locationUrl &&
        new URL(locationUrl).pathname === path &&
        responsePattern.test(message.text())
      );
    });
    if (!expectedFailure) failures.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => failures.push(`pageerror: ${error.message}`));
  return failures;
}

test("opens recruitment history from the recruitment management tab", async ({ page }) => {
  await page.setViewportSize({ height: 831, width: 1280 });
  const state = await installApiFixture(page);

  await page.goto("/groups/10/manage/recruitments");
  await expect(page.getByRole("heading", { name: "모집 관리", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "모집 이력" }).click();

  await expect(page).toHaveURL(/\/groups\/10\/manage\/recruitments\/history$/);
  await expect(page.getByRole("heading", { name: "모집 이력", exact: true })).toBeVisible();
  await expect(page.getByRole("table", { name: "모집 이력" })).toBeVisible();
  await expect(page.getByRole("group", { name: "참여 방식 필터" })).toHaveCount(0);
  expect(await page.getByRole("columnheader").allTextContents()).toEqual([
    "등록일",
    "모집 기간",
    "모집 정원",
    "승인 인원",
    "참여 방식",
    "상태"
  ]);
  const ascendingSortButton = page.getByRole("button", { name: "등록일 오름차순 정렬" });
  const descendingSortButton = page.getByRole("button", { name: "등록일 내림차순 정렬" });
  await expect(descendingSortButton).toHaveAttribute("aria-pressed", "true");
  await ascendingSortButton.click();
  await expect(page.locator("tbody tr").first().locator("td").first()).toHaveText("등록일:2026. 7. 1.");
  await expect(ascendingSortButton).toHaveAttribute("aria-pressed", "true");
  await descendingSortButton.click();
  await expect(page.locator("tbody tr").first().locator("td").first()).toHaveText("등록일:2026. 8. 12.");
  expect(await page.getByRole("row").count()).toBe(4);
  await expect(page.getByRole("cell", { name: "모집 중", exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "모집 예정", exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "마감", exact: true })).toBeVisible();
  expect(
    state.requests.some(
      ({ method, path }) => method === "GET" && path === "/groups/10/recruitments"
    )
  ).toBe(true);
  expect(state.unexpectedResponses).toEqual([]);
});

test("keeps the group type badge and music accessible across detail page viewports", async ({ page }) => {
  test.slow();
  const browserFailures = watchBrowserFailures(page);
  const state = await installApiFixture(page);

  for (const viewport of [
    { height: 831, label: "desktop", width: 1280 },
    { height: 900, label: "mobile", width: 375 }
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/groups/10");

    const badge = page.locator(".group-clubhouse__badges .ui-badge");
    await expect(badge).toHaveText("스터디");
    await expect(badge).toHaveClass(/ui-badge--group-type-study/);

    const geometry = await page.locator(".group-clubhouse__frontage").evaluate((profile) => {
      const badgeElement = profile.querySelector(".group-clubhouse__badges .ui-badge");
      const profileBounds = profile.getBoundingClientRect();
      const badgeBounds = badgeElement.getBoundingClientRect();

      return {
        badgeInsideProfile: badgeBounds.right <= profileBounds.right + 1,
        pageHasHorizontalOverflow: document.documentElement.scrollWidth > window.innerWidth
      };
    });

    expect(geometry, `${viewport.label} detail geometry`).toEqual({
      badgeInsideProfile: true,
      pageHasHorizontalOverflow: false
    });
    const header = page.getByRole("banner");
    const musicToggle = page.getByRole("region", { name: "모임 아지트 미리보기" }).getByRole("button", { name: "모임 음악", exact: true });
    await expect(header.getByRole("button", { name: "모임 음악", exact: true })).toHaveCount(0);
    await musicToggle.click();
    const music = header.getByRole("complementary", { name: "우리 모임 음악" });
    await expect(music).toBeVisible();
    const bounds = await music.boundingBox();
    const headerBounds = await header.boundingBox();
    expect(bounds.y).toBeGreaterThanOrEqual(headerBounds.y + headerBounds.height - 1);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height);
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
    await music.getByRole("button", { name: "음악 패널 접기" }).click();
    await expect(music).toBeHidden();
    await expect(musicToggle).toBeFocused();
  }

  expect(browserFailures).toEqual([]);
  expect(state.unexpectedResponses).toEqual([]);
});

test("keeps group detail scrollable while the real 3D preview loads", async ({ page }, testInfo) => {
  test.slow();
  const state = await installApiFixture(page);
  let finishLoading;
  let roomRequests = 0;
  const pending = new Promise((resolve) => { finishLoading = resolve; });
  await page.route("**/api/groups/10/space", async (route) => {
    roomRequests++;
    await pending;
    await route.fallback();
  });

  await page.setViewportSize({ width: 1280, height: 831 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/groups/10", { waitUntil: "domcontentloaded" });
  const visit = page.getByRole("button", { name: "놀러가기", exact: true });
  const loader = page.locator(".clubhouse-loading");
  const hammer = loader.locator(".clubhouse-loading__hammer");
  try {
    await expect(visit).toBeEnabled();
    await expect(loader).toBeVisible();
    await expect(page.locator(".group-clubhouse__poster")).toHaveCount(0);
    await expect(page.locator(".room-canvas[data-canvas-status=ready]")).toHaveCount(0);
    await page.mouse.move(350, 300);
    await page.mouse.wheel(0, 160);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
    await expect(page.getByRole("tab", { name: "공지사항" })).toBeEnabled();
    await page.getByRole("tab", { name: "공지사항" }).click();
    await expect(page.getByRole("tab", { name: "공지사항" })).toHaveAttribute("aria-selected", "true");
    expect(roomRequests).toBeGreaterThan(0);
    await expect(loader).toBeVisible();
    await expect(loader).toHaveAttribute("role", "status");
    await expect(hammer).toHaveCSS("animation-name", "none");
    await page.screenshot({ path: testInfo.outputPath("clubhouse-loading-desktop.png") });
  } finally {
    finishLoading();
  }

  await expect(page.locator("[data-canvas-status]")).toHaveAttribute("data-canvas-status", "ready", { timeout: 45_000 });
  await expect(loader).toBeHidden();
  await expect(page.locator(".group-clubhouse--web .room-canvas canvas")).toBeAttached();
  expect(roomRequests).toBeGreaterThan(0);
  expect(state.unexpectedResponses).toEqual([]);
});

test(
  "anonymous deep link preserves continuation and stubs GitHub OAuth",
  { tag: "@core" },
  async ({ page }) => {
    const browserFailures = watchBrowserFailures(page, [
      { path: "/api/members/me", status: 401 },
      { path: "/api/auth/refresh", status: 401 }
    ]);
    const state = await installApiFixture(page, { auth: "anonymous" });

    await page.goto("/my/registrations?status=PENDING");
    await expect(page).toHaveURL(/\/groups$/);
    await expect(page.getByRole("heading", { name: "자리 둘러보기", exact: true })).toBeVisible();
    expect(await page.evaluate((key) => sessionStorage.getItem(key), returnTargetStorageKey)).toBe(
      "/my/registrations?status=PENDING"
    );

    await page.getByRole("button", { name: "GitHub로 로그인" }).click();
    await expect(page).toHaveURL(/github\.com\/login\/oauth\/authorize/);
    await expect(page.getByRole("heading", { name: "Stub GitHub OAuth" })).toBeVisible();
    expect(browserFailures).toEqual([]);
    expect(state.unexpectedResponses).toEqual([]);
  }
);

test(
  "signup saves the chosen character with the nickname and continues to My",
  { tag: "@core" },
  async ({ page }) => {
    const browserFailures = watchBrowserFailures(page);
    const state = await installApiFixture(page, { auth: "signup-required" });
    await page.addInitScript(
      ([key, value]) => {
        sessionStorage.setItem(key, value);
      },
      [returnTargetStorageKey, "/my/registrations"]
    );

    await page.goto("/signup");
    await expect(page.getByRole("heading", { name: "캐릭터 옷장" })).toBeVisible();
    const preset = AVATAR_PRESETS.find(({ id }) => id === "coral");
    await page.getByRole("button", { name: preset.name }).click();
    await page.getByRole("textbox", { name: "닉네임" }).fill("자리");
    await page.getByRole("button", { name: "가입완료" }).click();

    await expect(page).toHaveURL(/\/my$/);
    const signupRequests = state.requests.filter(
      (request) => request.method === "POST" && request.path === "/members"
    );
    expect(signupRequests.map((request) => request.postData)).toEqual([
      { crewName: "자리", appearance: preset.appearance }
    ]);
    expect(state.avatar).toEqual({ customized: true, appearance: preset.appearance });
    expect(browserFailures).toEqual([]);
    expect(state.unexpectedResponses).toEqual([]);
  }
);

test(
  "anonymous group creation navigation starts GitHub login",
  { tag: "@core" },
  async ({ page }) => {
    const state = await installApiFixture(page, { auth: "anonymous" });
    await page.goto("/groups");

    await page.getByRole("button", { name: "자리 만들기", exact: true }).click();

    await expect(page).toHaveURL(/github\.com\/login\/oauth\/authorize/);
    await expect(page.getByRole("heading", { name: "Stub GitHub OAuth" })).toBeVisible();
    expect(state.unexpectedResponses).toEqual([]);
  }
);

test(
  "registration can be created and withdrawn through confirmation dialogs",
  { tag: "@core" },
  async ({ page }) => {
    const state = await installApiFixture(page);
    await page.goto("/groups/10/recruitments/20");
    await page.getByLabel("가입 신청 메시지").fill("함께 공부하고 싶어요.");
    await page.getByRole("button", { name: "가입 신청하기" }).click();
    await expect(page.getByRole("dialog", { name: "가입 신청을 보낼까요?" })).toBeVisible();
    await page.getByRole("button", { name: "신청 확정" }).click();
    await expect(page.getByText("신청을 보냈어요.")).toBeVisible();

    await page.goto("/my/registrations");
    const trigger = page.getByRole("button", { name: "신청 철회" });
    await trigger.focus();
    await trigger.click();
    await expect(page.getByRole("dialog", { name: "신청을 철회할까요?" })).toBeVisible();
    await page.getByRole("button", { name: "철회하기" }).click();
    await expect(page.getByRole("heading", { name: "신청 목록" })).toBeFocused();
    await expect(page.getByText("신청을 철회했어요")).toBeVisible();
    expect(state.unexpectedResponses).toEqual([]);
  }
);

test(
  "group creation and edit lifecycle mutations use server contracts",
  { tag: "@core" },
  async ({ page }) => {
    const state = await installApiFixture(page);
    await page.goto("/groups/new");
    await page.getByLabel("모임 이름").fill("새 모임");
    await page.getByLabel("한 줄 소개").fill("새로운 배움의 자리");
    await page.getByLabel("모임 소개").fill("함께 오래 공부합니다.");
    await page.getByRole("button", { name: "모임 만들기" }).click();
    await expect(page).toHaveURL(/\/groups\/10$/);

    await page.goto("/groups/10/manage");
    await page.getByLabel("한 줄 소개").fill("수정한 소개입니다.");
    await page.getByRole("button", { name: "모임 수정하기" }).click();
    await expect
      .poll(
        () =>
          state.requests.filter(
            (request) => request.method === "PUT" && request.path === "/groups/10"
          ).length
      )
      .toBe(1);
    expect(state.unexpectedResponses).toEqual([]);
  }
);

test(
  "leader transfers leadership, closes recruitment, and decides registration",
  { tag: "@core" },
  async ({ page }) => {
    const state = await installApiFixture(page);

    await page.goto("/groups/10/manage/members");
    await page.getByRole("button", { name: "하나 관리 메뉴" }).click();
    await page.getByRole("menuitem", { name: "모임장 넘기기" }).click();
    await page.getByRole("button", { name: "모임장 넘기기", exact: true }).click();
    await expect
      .poll(() =>
        state.requests.some(
          (request) => request.method === "PUT" && request.path === "/groups/10/leader"
        )
      )
      .toBe(true);

    await page.goto("/groups/10/manage/recruitments");
    await page.getByRole("button", { name: "모집 마감하기", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "예", exact: true }).click();
    await expect
      .poll(() =>
        state.requests.some(
          (request) => request.method === "PATCH" && request.path === "/groups/10/recruitments/20"
        )
      )
      .toBe(true);

    await page.goto("/groups/10/manage/recruitments/20/registrations");
    await page.getByRole("button", { name: "승인", exact: true }).first().click();
    await page.getByRole("button", { name: "신청 승인하기" }).click();
    const decision = state.requests.find(
      (request) =>
        request.method === "PATCH" && request.path === "/recruitments/20/registrations/40"
    );
    expect(decision?.postData).toEqual({ status: "APPROVED" });
    expect(state.unexpectedResponses).toEqual([]);
  }
);

for (const failure of [
  { expected: "권한", name: "403", status: 403 },
  { expected: "찾을 수 없어요", name: "404", status: 404 },
  { expected: "불러오지 못했어요", name: "network", status: 0 }
]) {
  test(
    `${failure.name} group failure exposes a recoverable state`,
    { tag: "@core" },
    async ({ page }) => {
      const browserFailures = watchBrowserFailures(
        page,
        [403, 404].includes(failure.status)
          ? [{ path: "/api/groups/10", status: failure.status }]
          : []
      );
      const state = await installApiFixture(page, {
        errorPath: "/api/groups/10",
        errorStatus: failure.status
      });
      await page.goto("/groups/10/manage");
      await expect(page.getByText(failure.expected, { exact: false }).first()).toBeVisible();
      const retry = page.getByRole("button", { name: "다시 시도" });
      if (await retry.count()) await expect(retry).toBeEnabled();
      await expect(page.locator("main")).toHaveCount(1);
      if (failure.status !== 0) expect(browserFailures).toEqual([]);
      expect(state.unexpectedResponses).toEqual([]);
    }
  );
}
