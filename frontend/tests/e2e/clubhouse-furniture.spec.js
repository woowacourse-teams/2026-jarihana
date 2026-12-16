import { expect, test } from "playwright/test";
import seeds from "../fixtures/clubhouse-seeds.cjs";
import { group, installApiFixture } from "./api-fixture.js";
import { expectMobileClubhouseAction } from "./clubhouse-actions.js";

test.describe("모바일 꾸미기", () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 844, height: 390 } });

  test.beforeEach(async ({ page }) => {
    test.setTimeout(120_000);
    await installApiFixture(page);
    const lounge = seeds.blueprint("lounge");
    await page.route(`**/api/groups/${group.id}/space`, route => route.fulfill({
      json: { success: true, data: { ...lounge, room: lounge.defaultRoom, revision: 1, canEdit: true, updatedAt: null }, error: null }
    }));
    await page.addInitScript(() => sessionStorage.setItem("clubhouse-control-guide-seen", "true"));
    await page.goto(`/groups/${group.id}/space`);
    await page.getByRole("button", { name: "메뉴 펼치기" }).tap({ timeout: 90_000 });
    await page.getByRole("button", { name: "아지트 꾸미기", exact: true }).tap();
    await expect(page.locator(".space-studio__inventory summary")).toBeVisible();
  });

  test("벽과 바닥·날씨는 한 화면에 맞추고 긴 조명 설정의 닫기는 고정한다", async ({ page }) => {
    const tap = name => page.getByRole("button", { name, exact: true }).tap();
    const panel = page.locator(".space-studio__panel");
    const fits = async locator => {
      const overflow = await locator.evaluate(el => el.scrollHeight - el.clientHeight);
      expect(overflow).toBe(0);
    };
    for (const [width, height] of [[568, 320], [844, 390], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await tap("벽과 바닥");
      await fits(panel);
      await fits(page.locator(".space-studio__dock"));
      const floor = panel.getByLabel("바닥 재질");
      await expect(floor).toBeInViewport({ ratio: 1 });
      expect((await floor.boundingBox()).height).toBeGreaterThanOrEqual(44);
      await tap("색상");
      await fits(panel);
      await expect(panel.getByLabel("바닥 색상 코드")).toHaveCSS("font-size", "16px");
      await tap("벽과 바닥 설정 닫기");
      await tap("분위기");
      await tap("직접 꾸미기");
      await fits(panel);
      await tap("조명");
      const close = panel.getByRole("button", { name: "분위기 설정 닫기" });
      const before = await close.boundingBox();
      await panel.evaluate(el => { el.scrollTop = el.scrollHeight; });
      expect(await close.boundingBox()).toEqual(before);
      await close.tap();
    }
    await page.setViewportSize({ width: 568, height: 320 });
    await tap("더 보기");
    await tap("추억 소품");
    await tap("추억 액자 추가");
    const frame = page.getByRole("complementary", { name: "추억 액자 편집" });
    await expect(frame.getByRole("button", { name: "가구 삭제" })).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".space-studio__dock")).toBeHidden();
    await tap("추억 편집 닫기");
    await expect(page.getByRole("button", { name: "추억 액자 추가" })).toBeVisible();
  });

  test("상단 도구, 확대·축소와 가구 도구의 크기와 중심선을 맞춘다", async ({ page }) => {
    const inventory = page.locator(".space-studio__inventory summary");
    const panel = "rgb(16, 33, 37)";
    const hover = { a: "rgb(239, 244, 245)", b: "rgb(43, 54, 80)", c: "rgb(244, 234, 214)",
      d: "rgb(255, 226, 165)", e: "rgb(40, 75, 70)" };
    for (const [width, height] of [[844, 390], [568, 320], [390, 844], [320, 568]]) {
      await page.setViewportSize({ width, height });
      const box = selector => page.locator(selector).boundingBox();
      const menu = await box(".clubhouse-editor-name");
      const history = await box(".clubhouse-editor-history");
      const save = await box(".clubhouse-editor-save:not(.clubhouse-editor-history)");
      const dock = await box(".clubhouse-editor-dock");
      expect(menu.height).toBeGreaterThanOrEqual(44);
      expect(history.height).toBe(menu.height);
      expect(save.height).toBe(menu.height);
      expect(dock.height).toBe(menu.height);
      expect(dock.x).toBeGreaterThanOrEqual(menu.x);
      expect(dock.x + dock.width).toBeLessThanOrEqual(width - menu.x);
      await expect(page.locator(".clubhouse-editor-dock .ui-icon-button svg")).toBeVisible();
      expect(history.y).toBe(menu.y);
      expect(save.y).toBe(menu.y);
      expect(history.x).toBeGreaterThan(menu.x + menu.width);
      expect(save.x).toBeGreaterThan(history.x + history.width);
      if (width > height) expect(history.x + history.width / 2).toBeCloseTo(width / 2, 0);
      const icon = await box(".clubhouse-editor-name svg");
      expect(icon.y + icon.height / 2).toBeCloseTo(menu.y + menu.height / 2, 0);
      const zoom = await box(".clubhouse-editor-zoom");
      const placed = await inventory.boundingBox();
      expect(zoom.width).toBe(menu.height);
      expect(placed.height).toBe(dock.height);
      expect(placed.y).toBeGreaterThan(zoom.y + zoom.height);
      if (width > height) expect(placed.x).toBeGreaterThan(dock.x + dock.width);
      await inventory.tap({ trial: true });
      await page.getByRole("button", { name: "시점 도구 펼치기" }).tap();
      const view = page.getByRole("group", { name: "층과 카메라 설정" });
      const close = view.getByRole("button", { name: "보기 설정 닫기" });
      for (const section of ["구도", "조절", "표시"]) {
        const tab = view.getByRole("button", { name: section, exact: true });
        await tab.tap();
        await expect(tab).toHaveAttribute("aria-pressed", "true");
        await expect(view).toBeInViewport({ ratio: 1 });
        const frame = await view.boundingBox();
        expect(frame.width).toBeLessThanOrEqual(304);
        expect(frame.height).toBeLessThanOrEqual(width === 320 && section === "조절" ? 202 : 156);
        const body = view.locator(".clubhouse-editor-camera-body");
        expect(await body.evaluate(el => [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight])).toEqual([0, 0]);
        const targets = await view.locator("button, input").evaluateAll(els => els.map(el => {
          const rect = el.getBoundingClientRect();
          return Math.min(rect.width, rect.height);
        }));
        expect(Math.min(...targets)).toBeGreaterThanOrEqual(44);
        await close.tap({ trial: true });
      }
      await close.tap();
      await expect(view).toBeHidden();
      await page.getByRole("button", { name: "가구 추가", exact: true }).tap();
      const catalog = page.locator(".space-studio__dock");
      await expect(catalog).toHaveCSS("background-color", panel);
      const categories = catalog.getByRole("group", { name: "에셋 모음" });
      const widths = await categories.getByRole("button").evaluateAll(buttons => buttons.map(button => button.offsetWidth));
      expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
      const search = catalog.getByRole("textbox", { name: "가구와 시설 검색" });
      const line = catalog.locator(".space-studio__asset-search");
      await expect(line).toHaveCSS("border-style", "none none solid");
      await expect(line).toHaveCSS("border-radius", "0px");
      await expect(line).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      expect((await search.boundingBox()).height).toBeGreaterThanOrEqual(44);
      const resting = await line.evaluate(el => getComputedStyle(el).borderBottomColor);
      // iPhone Safari zooms smaller text fields on focus and can stay zoomed after dismissal.
      await expect(search).toHaveCSS("font-size", "16px");
      await search.tap();
      await expect(search).toBeFocused();
      await search.fill("소파");
      await expect(line).not.toHaveCSS("border-bottom-color", resting);
      await catalog.getByRole("button", { name: "검색 지우기" }).tap();
      await expect(search).toBeFocused();
      expect((await catalog.boundingBox()).height).toBeLessThan(height * .25);
      await page.getByRole("button", { name: "가구·조명" }).tap();
      await expect(page.getByRole("group", { name: "에셋 모음" })).toBeHidden();
      await expect(catalog.getByRole("button", { name: "꾸미기 항목 닫기" })).toBeInViewport({ ratio: 1 });
      expect((await catalog.boundingBox()).height).toBeLessThan(height * .35);
      const back = page.getByRole("button", { name: "카테고리로 돌아가기" });
      const inside = await back.boundingBox();
      const outside = await catalog.boundingBox();
      expect(inside.x - outside.x).toBeGreaterThanOrEqual(6);
      expect(inside.y - outside.y).toBeGreaterThanOrEqual(6);
      await back.tap();
      await expect(page.getByRole("button", { name: "가구·조명" })).toBeFocused();
      await page.getByRole("button", { name: "꾸미기 항목 닫기" }).tap();
    }
    await page.setViewportSize({ width: 568, height: 320 });
    // Check the final theme colors, not an intermediate frame of a short touch hover.
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const layout of ["a", "b", "c", "d", "e"]) {
      await page.getByRole("button", { name: "아지트 꾸미기 메뉴", exact: true }).tap();
      await page.getByRole("button", { name: "화면과 소리" }).tap();
      const settings = page.getByRole("dialog", { name: "화면과 소리" });
      await settings.getByRole("combobox", { name: "조작 화면 디자인" }).selectOption(layout);
      if (layout === "e") await expect(settings).toHaveCSS("background-color", panel);
      await settings.getByRole("button", { name: "닫기", exact: true }).tap();
      await expect(settings).toBeHidden();
      // Touch browsers can keep :hover after a tap even though (hover: hover) is false.
      const done = page.getByRole("button", { name: "완료", exact: true });
      await done.hover();
      await expect(done).toHaveCSS("background-color", hover[layout]);
      await expect(done).toHaveCSS("background-clip", "padding-box");
      await expect(done).toHaveCSS("transform", "none");
      await done.tap({ trial: true });
      // The transparent border extends the hit target past the colored face on all sides.
      for (const selector of [".clubhouse-editor-submit", ".clubhouse-editor-dock button:first-child"]) {
        const button = page.locator(selector);
        await expectMobileClubhouseAction(button);
        const metrics = await button.evaluate(el => {
          const frame = el.parentElement;
          const rect = frame.getBoundingClientRect();
          const hit = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          const edge = parseFloat(style.borderTopWidth);
          const radius = Math.min(parseFloat(getComputedStyle(frame).borderTopLeftRadius), rect.height / 2);
          const contents = document.createRange();
          contents.selectNodeContents(el);
          const end = Math.max(...Array.from(contents.getClientRects(), part => part.right));
          return { height: hit.height, left: hit.left - rect.left + edge, top: hit.top - rect.top + edge,
            start: el.querySelector("svg").getBoundingClientRect().left - hit.left - edge, end: hit.right - end - edge,
            difference: radius - (parseFloat(style.borderTopLeftRadius) - edge) };
        });
        expect(metrics.height).toBeGreaterThanOrEqual(44);
        expect(metrics.start).toBeGreaterThanOrEqual(9);
        expect(Math.abs(metrics.start - metrics.end)).toBeLessThanOrEqual(1);
        expect(metrics.left).toBeGreaterThanOrEqual(6);
        expect(metrics.top).toBeCloseTo(metrics.left);
        expect(metrics.difference).toBeCloseTo(metrics.left);
      }
      const menu = await page.locator(".clubhouse-editor-name").boundingBox();
      const zoom = await page.locator(".clubhouse-editor-zoom").boundingBox();
      expect(zoom.x + zoom.width).toBe(568 - menu.x);
      expect(zoom.width).toBe(menu.height);
      const tap = name => page.getByRole("button", { name, exact: true }).tap();
      await tap("시점 도구 펼치기");
      const view = page.locator(".space-studio__view-content");
      const active = view.locator('.clubhouse-editor-camera-body button[aria-pressed="true"]');
      const colors = await active.evaluateAll(buttons => buttons.map(el =>
        [getComputedStyle(el).backgroundColor, getComputedStyle(el).color]));
      for (const button of await active.all()) await expect(button).toHaveCSS("background-clip", "padding-box");
      await tap("시점 도구 접기");
      await tap("분위기");
      await tap("직접 꾸미기");
      const modes = page.locator(".space-studio__outdoor-modes");
      const selected = await modes.locator('button[aria-pressed="true"]').evaluate(el =>
        [getComputedStyle(el).backgroundColor, getComputedStyle(el).color]);
      expect(colors.length).toBeGreaterThan(0);
      for (const pair of colors) expect(pair).toEqual(selected);
      const inactive = modes.getByRole("button", { name: "실제 날씨" });
      const sample = page.getByLabel("배경 색상 코드");
      const background = await sample.evaluate(el => getComputedStyle(el).backgroundColor);
      await expect(inactive).toHaveCSS("background-color", background);
      await expect(inactive).toHaveCSS("color", await sample.evaluate(el => getComputedStyle(el).color));
      await tap("분위기 설정 닫기");
      await tap("더 보기");
      await tap("공통 기능");
      const title = page.locator(".space-studio__essential-title").first();
      await expect(title.locator("span")).toHaveCSS("color", await title.locator("h3").evaluate(el => getComputedStyle(el).color));
      await tap("공통 기능 닫기");
    }
  });
});

test("a saved v9 room keeps a retired sofa across an edit and reload", { tag: "@core" }, async ({ page }) => {
  test.setTimeout(150_000);
  const retired = { ...seeds.furnitureCatalog.find(item => item.kind === "sofa"), name: "보관 소파", placeable: false };
  const table = seeds.furnitureCatalog.find(item => item.kind === "table");
  await installApiFixture(page, { furnitureCatalog: [retired, table] });
  const items = [{ id: "original-sofa", kind: retired.kind, x: 2.25, z: -9, rotation: 3, level: 1,
    color: "#abc123", finish: "fabric", variant: 2, scaleX: 1.25, scaleY: 0.9, scaleZ: 1, elevation: 0.25,
    title: "첫 모임", note: "예전에 남긴 메모" }];
  let snapshot = {
    room: { ...seeds.blueprint("study").defaultRoom, name: "기존 방", version: 9, template: "study", items },
    revision: 4, updatedAt: "2026-08-21T19:00:00", canEdit: true,
    ...seeds.blueprint("study", 9)
  };
  let saved;
  await page.route(`**/api/groups/${group.id}/space`, async route => {
    if (route.request().method() === "PUT") {
      saved = route.request().postDataJSON();
      snapshot = { ...snapshot, room: saved.room, revision: snapshot.revision + 1 };
    }
    await route.fulfill({ json: { success: true, data: snapshot, error: null } });
  });

  async function openEditor() {
    await page.getByRole("button", { name: "메뉴 펼치기" }).click({ timeout: 90_000 });
    await page.getByRole("button", { name: "아지트 꾸미기", exact: true }).click();
    await page.locator('[data-ph-capture-attribute-action="space_inventory_toggle"]').click();
    await expect(page.getByRole("button", { name: "보관 소파 1" })).toBeVisible();
    await page.locator('[data-ph-capture-attribute-action="space_inventory_toggle"]').click();
  }

  await page.addInitScript(() => sessionStorage.setItem("clubhouse-control-guide-seen", "true"));
  await page.goto(`/groups/${group.id}/space`);
  await openEditor();
  const tools = page.getByRole("navigation", { name: "꾸미기 도구" });
  await tools.getByRole("button", { name: "가구 추가", exact: true }).click();
  await page.getByRole("button", { name: "전체", exact: true }).click();
  await expect(page.getByRole("button", { name: "보관 소파 추가" })).toHaveCount(0);
  const tableCard = page.getByRole("button", { name: `${table.name} 추가` });
  await expect(tableCard).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 568, height: 320 });
  const catalog = page.locator(".space-studio__dock");
  await expect(tableCard).toBeInViewport({ ratio: 1 });
  expect((await catalog.boundingBox()).width).toBeGreaterThan(500);
  await page.getByRole("button", { name: "꾸미기 항목 닫기" }).click();
  await page.locator('[data-ph-capture-attribute-action="space_inventory_toggle"]').click();
  await page.getByRole("button", { name: "보관 소파 1" }).click();
  await page.getByRole("button", { name: "가구 선택 해제" }).click({ timeout: 5_000 });
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.getByRole("button", { name: "아지트 꾸미기 메뉴" }).click();
  await page.getByRole("button", { name: "공간 이름 편집" }).click();
  await page.getByRole("textbox", { name: "공간 이름" }).fill("수정한 방");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect.poll(() => saved?.expectedRevision).toBe(4);
  expect(saved.room).toMatchObject({ name: "수정한 방", version: 9 });
  expect(saved.room.items).toEqual(items);
  expect(saved.blueprintRef).toEqual(snapshot.blueprintRef);
  await expect(page.getByRole("button", { name: "저장", exact: true })).not.toHaveAttribute("data-unsaved", "true");
  await page.reload();
  await openEditor();
  await page.getByRole("button", { name: "아지트 꾸미기 메뉴" }).click();
  await page.getByRole("button", { name: "공간 이름 편집" }).click();
  await expect(page.getByRole("textbox", { name: "공간 이름" })).toHaveValue("수정한 방");
});
