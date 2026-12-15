import { expect, test } from "playwright/test";

import { assertSurface, installApiFixture } from "./api-fixture.js";

async function failOneChunk(page, failures) {
  let chunk;
  let attempts = 0;
  await page.route(/\/assets\/\d+\.[a-f0-9]+\.js$/, (route) => {
    chunk ??= route.request().url();
    if (route.request().url() !== chunk) return route.continue();
    attempts++;
    if (attempts <= failures) return route.abort("connectionreset");
    return route.continue();
  });
  return () => attempts;
}

function countDocuments(page) {
  let count = 0;
  page.on("request", (request) => {
    if (request.resourceType() === "document") count++;
  });
  return () => count;
}

test("@core 모임 목록에 직접 접속할 때 끊긴 파일만 다시 받는다", async ({ page }) => {
  await installApiFixture(page, { auth: "anonymous" });
  const documents = countDocuments(page);
  const attempts = await failOneChunk(page, 1);
  await page.goto("/groups?type=CLUB#results");
  await expect(page.getByRole("heading", { name: "자리 둘러보기" })).toBeVisible();
  expect(attempts()).toBe(2);
  expect(documents()).toBe(1);
  await expect(page).toHaveURL(/\/groups\?type=CLUB#results$/);
});

test("화면을 이동하다 파일 요청이 끊겨도 페이지 전체를 다시 열지 않는다", async ({ page }) => {
  await installApiFixture(page, { auth: "anonymous" });
  const documents = countDocuments(page);
  await page.goto("/groups");
  await expect(page.getByRole("heading", { name: "자리 둘러보기" })).toBeVisible();
  const attempts = await failOneChunk(page, 1);
  await page.getByRole("link", { name: "게임하나?" }).click();
  await expect(page.getByRole("heading", { name: "게임방" })).toBeVisible();
  expect(attempts()).toBe(2);
  expect(documents()).toBe(1);
});

test("@core 최신 버전에서도 실패하면 오류 내역을 노출하지 않고 수동 복구를 제공한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await installApiFixture(page, { auth: "anonymous" });
  const documents = countDocuments(page);
  const attempts = await failOneChunk(page, 2);
  await page.goto("/groups");
  const retry = page.getByRole("button", { name: "다시 불러오기" });
  await expect(retry).toHaveAttribute("data-ph-capture-attribute-action", "route_reload");
  await expect(page.getByRole("link", { name: "홈으로" })).toHaveAttribute("href", "/home");
  await expect(page.locator("body")).not.toContainText(/Unexpected Application Error|Loading chunk|\/assets\//);
  expect(attempts()).toBe(2);
  expect(documents()).toBe(1);
  await assertSurface(page, state, { axe: true });
  await retry.click();
  await expect(page.getByRole("heading", { name: "자리 둘러보기" })).toBeVisible();
  expect(documents()).toBe(2);
});

test("버전 확인 요청도 실패하면 현재 화면에서 직접 다시 시도할 수 있다", async ({ page }) => {
  await installApiFixture(page, { auth: "anonymous" });
  const documents = countDocuments(page);
  await failOneChunk(page, Infinity);
  await page.route("**/index.html", (route) => route.abort("connectionfailed"));
  await page.goto("/groups");
  await expect(page.getByRole("button", { name: "다시 불러오기" })).toBeVisible();
  expect(documents()).toBe(1);
});

for (const scenario of [
  { title: "새 배포를 발견하면 원래 주소를 복구한다", failures: 2, heading: "자리 둘러보기", requests: 3 },
  { title: "계속 이전 HTML을 받아도 새로고침을 반복하지 않는다", failures: Infinity, heading: "페이지를 열지 못했어요", requests: 4 }
]) {
  test(`@core ${scenario.title}`, async ({ page }) => {
    await installApiFixture(page, { auth: "anonymous" });
    const documents = countDocuments(page);
    const attempts = await failOneChunk(page, scenario.failures);
    await page.route("**/index.html", (route) => route.fulfill({
      contentType: "text/html",
      body: '<script src="/assets/main.aaaaaaaa.js"></script>'
    }));
    await page.goto("/groups?type=CLUB#results");
    await expect(page.getByRole("heading", { name: scenario.heading })).toBeVisible();
    await expect(page).toHaveURL(/\/groups\?type=CLUB#results$/);
    expect(documents()).toBe(2);
    expect(attempts()).toBe(scenario.requests);
  });
}
