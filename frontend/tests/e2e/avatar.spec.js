import { existsSync } from "node:fs";
import { AVATAR_BASIC_APPEARANCE } from "../../public/sparring-arena/src/avatar-appearance.js";
import crewAvatars from "../../src/pages/account/crew-avatar-appearances.json" with { type: "json" };
import { expect as baseExpect, test } from "playwright/test";
import { installApiFixture, assertSurface } from "./api-fixture.js";

const editor = page => page.getByRole("region", { name: "아바타 파츠 편집기" });
const openParts = page => editor(page).getByRole("button", { name: "직접 꾸미기" }).click();
const openStyle = page => page.getByRole("button", { name: "의상·소품", exact: true }).click();
const openPartSettings = page => page.getByRole("button", { name: "상세 설정", exact: true }).click();
const status = page => page.locator('.avatar-workspace-bar [role="status"]');
// Software WebGL initializes every part template and portrait on each fresh frame.
const expect = baseExpect.configure({ timeout: 20000 });
test.setTimeout(90000);

test("편집 중 로그인 계정이 바뀌면 이전 초안을 저장하지 않고 새 계정의 외형을 불러온다", async ({ page }) => {
  const state = await installApiFixture(page);
  await page.goto("/my/avatar");
  await openParts(page);
  await editor(page).getByRole("button", { name: "머리 모양: 긴 웨이브", exact: true }).click();
  await expect(status(page)).toContainText("아직 저장하지 않은");
  const originalMemberId = state.activeMember.id;
  // The fixture now responds as a different authenticated member, like a cookie change in another tab.
  state.activeMember = { ...state.activeMember, id: 2, crewName: "하나" };
  const newAccountAvatar = { customized: true, appearance: { ...AVATAR_BASIC_APPEARANCE, hair: "bob" } };
  state.avatar = newAccountAvatar;

  await page.getByRole("button", { name: "저장하기", exact: true }).click();

  await expect(page.getByRole("alert")).toContainText("로그인 계정이 바뀌었어요");
  await openParts(page);
  await expect(editor(page).getByRole("button", { name: "머리 모양: 단발머리", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(status(page)).toHaveText("저장된 아바타");
  const saves = state.requests.filter(({ method, path }) => method === "PUT" && path === "/members/me/avatar");
  expect(saves).toHaveLength(1);
  expect(saves[0].postData.expectedMemberId).toBe(originalMemberId);
  expect(state.avatar).toEqual(newAccountAvatar);
  expect(state.unexpectedResponses).toEqual(["409 /api/members/me/avatar"]);
});

test("뒤로가기 캐시 보관·복원 이벤트 뒤에도 입체 미리보기와 파츠 편집을 유지한다", async ({ page }) => {
  const state = await installApiFixture(page);
  await page.goto("/my/avatar");
  await openParts(page);
  await expect(editor(page).getByRole("button", { name: "머리 모양: 민머리", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  });
  await expect(editor(page).locator(".game-avatar-stage__model canvas")).toHaveCount(1);
  await editor(page).getByRole("button", { name: "얼굴 확대", exact: true }).click();
  await expect(editor(page).getByRole("button", { name: "얼굴 확대", exact: true })).toHaveAttribute("aria-pressed", "true");
  await editor(page).getByRole("button", { name: "전체 보기", exact: true }).click();
  await expect(editor(page).getByRole("button", { name: "전체 보기", exact: true })).toHaveAttribute("aria-pressed", "true");
  await editor(page).getByRole("button", { name: "머리 모양: 단발머리", exact: true }).click();
  await expect(status(page)).toContainText("아직 저장하지 않은");
  expect(state.unexpectedResponses).toEqual([]);
});

test("내 아바타를 생성·저장·재편집하고 삭제하면 기본형으로 돌아간다", async ({ page }) => {
  const state = await installApiFixture(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/my");
  await page.getByRole("link", { name: "아바타 만들기" }).click();
  await expect(editor(page).getByRole("button", { name: "곱슬머리와 민트", exact: true })).toBeVisible();
  await openParts(page);
  await editor(page).getByRole("button", { name: "머리 모양: 긴 웨이브", exact: true }).click();
  await openStyle(page);
  await editor(page).getByRole("tab", { name: "신발", exact: true }).click();
  await editor(page).getByRole("button", { name: "신발 모양: 하이탑", exact: true }).click();
  await editor(page).getByRole("button", { name: "신발 색: 검정", exact: true }).click();
  await editor(page).getByRole("tab", { name: "모자", exact: true }).click();
  await editor(page).getByRole("button", { name: "모자 모양: 캡", exact: true }).click();
  await editor(page).getByRole("button", { name: "모자 색: 민트", exact: true }).click();
  await editor(page).getByRole("tab", { name: "안경", exact: true }).click();
  await editor(page).getByRole("button", { name: "안경: 선글라스", exact: true }).click();
  await expect(status(page)).toContainText("아직 저장하지 않은");
  await page.getByRole("button", { name: "저장하기", exact: true }).click();
  await expect(page).toHaveURL(/\/my$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(state.avatar.appearance.hair).toBe("flowing");
  expect(state.avatar.appearance.shoes).toBe("highTop");
  expect(state.avatar.appearance.shoeColor).toBe("ink");
  expect(state.avatar.appearance.hat).toBe("cap");
  expect(state.avatar.appearance.hatColor).toBe("mint");
  expect(state.avatar.appearance.glasses).toBe("sunglasses");
  await page.reload();
  await page.getByRole("link", { name: "아바타 수정하기", exact: true }).click();
  await openParts(page);
  await expect(editor(page).getByRole("button", { name: "머리 모양: 긴 웨이브", exact: true })).toHaveAttribute("aria-pressed", "true", { timeout: 20000 });
  await openStyle(page);
  await editor(page).getByRole("tab", { name: "신발", exact: true }).click();
  await expect(editor(page).getByRole("button", { name: "신발 모양: 하이탑", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(editor(page).getByRole("button", { name: "신발 색: 검정", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: "test-results/avatar-shoes-desktop.png", fullPage: true });
  await editor(page).getByRole("tab", { name: "안경", exact: true }).click();
  await expect(editor(page).getByRole("button", { name: "안경: 선글라스", exact: true })).toHaveAttribute("aria-pressed", "true");
  await editor(page).getByRole("tab", { name: "모자", exact: true }).click();
  await expect(editor(page).getByRole("button", { name: "모자 모양: 캡", exact: true })).toHaveAttribute("aria-pressed", "true");
  const hatPreviews = [];
  for (const [name, key] of [['캡', 'cap'], ['버킷햇', 'bucket'], ['비니', 'beanie'], ['베레모', 'beret']]) {
    await editor(page).getByRole("button", { name: `모자 모양: ${name}`, exact: true }).click();
    // A preview above the scrolled selection panel resumes rendering when visible.
    await editor(page).locator('.game-avatar-stage__model').scrollIntoViewIfNeeded();
    await editor(page).locator('.game-avatar-stage__model').evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    hatPreviews.push((await editor(page).locator('.game-avatar-stage__model').screenshot()).toString('base64'));
    await editor(page).screenshot({ path: `test-results/avatar-hat-${key}.png` });
  }
  expect(new Set(hatPreviews).size).toBe(4);
  await editor(page).getByRole("button", { name: "모자 모양: 캡", exact: true }).click();
  await page.getByRole("button", { name: "얼굴·헤어", exact: true }).click();
  await editor(page).getByRole("tab", { name: "머리", exact: true }).click();
  await editor(page).getByRole("button", { name: "머리 모양: 단발머리", exact: true }).click();
  await page.getByRole("link", { name: "← 마이페이지" }).click();
  await expect(page.getByRole("dialog", { name: "편집을 마치고 나갈까요?" })).toBeVisible();
  await page.getByRole("button", { name: "계속 머무르기" }).click();
  expect(state.avatar.appearance.hair).toBe("flowing");
  await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
  await page.screenshot({ path: "test-results/avatar-editor-desktop.png", fullPage: true });
  await page.getByRole("button", { name: "아바타 삭제", exact: true }).click();
  await page.getByRole("button", { name: "삭제하고 기본형으로" }).click();
  await expect(status(page)).toContainText("기본 모습으로 돌아왔어요");
  await openParts(page);
  await expect(editor(page).getByRole("button", { name: "머리 모양: 민머리", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(state.avatar.customized).toBe(false);
  expect(state.avatar.appearance.shoes).toBe("sneakers");
  expect(state.avatar.appearance.shoeColor).toBe("white");
  expect(state.avatar.appearance.hat).toBe("none");
  expect(state.avatar.appearance.glasses).toBe("none");
  await page.reload();
  await openParts(page);
  await expect(page.getByRole("heading", { name: "내 아바타", exact: true })).toBeVisible({ timeout: 20000 });
  await expect(editor(page).getByRole("button", { name: "머리 모양: 민머리", exact: true })).toHaveAttribute("aria-pressed", "true", { timeout: 20000 });
  await page.getByRole("link", { name: "← 마이페이지" }).click();
  await expect(page.getByRole("link", { name: "아바타 만들기" })).toBeVisible();
  await page.screenshot({ path: "test-results/avatar-mypage-desktop.png", fullPage: true });
  await assertSurface(page, state, { axe: true });
});

test("모바일에서 파츠를 고르고 저장 실패 후 재시도하며 취소 시 저장된 모습을 유지한다", async ({ page }) => {
  const state = await installApiFixture(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/my/avatar");
  await editor(page).getByRole("button", { name: "가르마와 네이비", exact: true }).click();
  await openParts(page);
  await expect(editor(page).getByRole("button", { name: "머리 모양: 가르마", exact: true })).toHaveAttribute("aria-pressed", "true");
  await editor(page).getByRole("button", { name: "되돌리기", exact: true }).click();
  await editor(page).getByRole("button", { name: "머리 모양: 단발머리", exact: true }).click();
  await openStyle(page);
  await editor(page).getByRole("tab", { name: "신발", exact: true }).click();
  await editor(page).getByRole("button", { name: "신발 모양: 슬립온", exact: true }).click();
  await openPartSettings(page);
  await editor(page).getByRole("button", { name: "신발 색: 코랄", exact: true }).click();
  await editor(page).getByRole("tab", { name: "모자", exact: true }).click();
  await editor(page).getByRole("button", { name: "모자 모양: 비니", exact: true }).click();
  await openPartSettings(page);
  await editor(page).getByRole("button", { name: "모자 색: 코랄", exact: true }).click();
  await page.route("**/api/members/me/avatar", route => route.request().method() === "PUT"
    ? route.abort("connectionfailed") : route.fallback());
  await page.getByRole("button", { name: "저장하기", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("선택한 모습은 그대로예요");
  await expect(editor(page).getByRole("button", { name: "모자 색: 코랄", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("tabpanel").getByRole("button", { name: "파츠 선택", exact: true }).click();
  await expect(editor(page).getByRole("button", { name: "모자 모양: 비니", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(state.avatar.customized).toBe(false);
  await page.unroute("**/api/members/me/avatar");
  await page.getByRole("button", { name: "저장하기", exact: true }).click();
  await expect(page).toHaveURL(/\/my$/);
  await page.getByRole("link", { name: "아바타 수정하기", exact: true }).click();
  await openParts(page);
  await openStyle(page);
  await editor(page).getByRole("tab", { name: "모자", exact: true }).click();
  await expect(editor(page).getByRole("button", { name: "모자 모양: 비니", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.locator('.avatar-editor-page').screenshot({ path: "test-results/avatar-hat-mobile.png" });
  await editor(page).getByRole("tab", { name: "신발", exact: true }).click();
  await expect(editor(page).getByRole("button", { name: "신발 모양: 슬립온", exact: true })).toHaveAttribute("aria-pressed", "true");
  await openPartSettings(page);
  await expect(editor(page).getByRole("button", { name: "신발 색: 코랄", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: "test-results/avatar-shoes-mobile.png", fullPage: true });
  await editor(page).getByRole("tab", { name: "옷", exact: true }).click();
  await openPartSettings(page);
  await editor(page).getByRole("button", { name: "상의 색: 라일락", exact: true }).click();
  await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
  await page.screenshot({ path: "test-results/avatar-editor-mobile.png", fullPage: true });
  await page.getByRole("link", { name: "← 마이페이지" }).click();
  await page.getByRole("button", { name: "저장하지 않고 나가기" }).click();
  await page.getByRole("link", { name: "아바타 수정하기" }).click();
  await openParts(page);
  await openStyle(page);
  await editor(page).getByRole("tab", { name: "옷", exact: true }).click();
  await openPartSettings(page);
  await expect(editor(page).getByRole("button", { name: "상의 색: 크림", exact: true })).toHaveAttribute("aria-pressed", "true");
  await assertSurface(page, state, { axe: true });
});

test("옷의 세 탭에서 고른 상의와 하의, 허리띠를 저장하고 다시 확인한다", async ({ page }) => {
  const state = await installApiFixture(page);
  await page.setViewportSize({ width: 1280, height: 768 });
  const workspace = editor(page);
  const tab = name => workspace.getByRole("tab", { name, exact: true });
  const card = name => workspace.getByRole("button", { name, exact: true });
  await page.goto("/my/avatar");
  await openParts(page);
  await openStyle(page);
  await expect(tab("옷")).toHaveAttribute("aria-selected", "true");
  await expect(tab("상의")).toHaveAttribute("aria-selected", "true");
  const [sections, categories, garments] = await Promise.all([
    workspace.getByRole("group", { name: "꾸미기 분류" }),
    workspace.getByRole("tablist", { name: "꾸밀 부분" }),
    workspace.getByRole("tablist", { name: "옷 종류" }),
  ].map(row => row.boundingBox()));
  expect(categories.y).toBeGreaterThanOrEqual(sections.y + sections.height);
  expect(garments.y).toBeGreaterThanOrEqual(categories.y + categories.height);
  await expect(workspace.locator("select")).toHaveCount(0);
  const top = workspace.getByRole("tabpanel", { name: "상의" });
  const picker = top.getByRole("group", { name: "파츠 카드" });
  const settings = top.getByRole("group", { name: "상세 설정" });
  const [panelBox, pickerBox, settingsBox] = await Promise.all([top, picker, settings].map(node => node.boundingBox()));
  expect(Math.min(pickerBox.height, settingsBox.height)).toBeGreaterThan(panelBox.height - 20);
  await card("상의 모양: 반팔").click();
  const plaid = picker.getByRole("radio", { name: "두 색 체크" });
  await plaid.check();
  await expect(plaid).toHaveAttribute("data-ph-capture-attribute-action", "avatar_detail_option_change");
  await tab("하의").click();
  await card("하의 모양: 반바지").click();
  await workspace.getByRole("radio", { name: "무릎까지" }).check();
  await tab("상의").click();
  await expect(settings.getByRole("radio", { name: "반팔", exact: true })).toBeChecked();
  await assertSurface(page, state, { axe: true });
  await tab("허리띠").click();
  await card("허리띠 형태: 천 매듭").click();
  await card("저장하기").click();
  await expect(page).toHaveURL(/\/my$/);
  expect(state.avatar.appearance.details.outfit).toMatchObject({
    shape: "shorts", sleeveLength: "short", shortsLength: "knee", beltStyle: "sash", pattern: "plaid"
  });
  await page.goto("/my/avatar");
  await openParts(page);
  await openStyle(page);
  await expect(card("상의 모양: 반팔")).toHaveAttribute("aria-pressed", "true");
  await expect(plaid).toBeChecked();
  await tab("하의").click();
  await expect(workspace.getByRole("radio", { name: "무릎까지" })).toBeChecked();
  await tab("허리띠").click();
  await expect(card("허리띠 형태: 천 매듭")).toHaveAttribute("aria-pressed", "true");
  expect(state.unexpectedResponses).toEqual([]);
});

test("가방과 소지품을 회전해 살펴보고 저장·재편집하며 삭제하면 빈손으로 돌아간다", async ({ page }) => {
  test.setTimeout(120000);
  const state = await installApiFixture(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/my/avatar');
  await openParts(page);
  await editor(page).getByRole('button', { name: '머리 모양: 긴 웨이브', exact: true }).click();
  await openStyle(page);
  await editor(page).getByRole('tab', { name: '모자', exact: true }).click();
  await editor(page).getByRole('button', { name: '모자 모양: 버킷햇', exact: true }).click();
  await editor(page).getByRole('button', { name: '모자 색: 크림', exact: true }).click();
  const rotation = editor(page).locator('#rotation');
  const front = async () => {
    const box = await rotation.boundingBox();
    await rotation.click({ position: { x: box.width / 2, y: box.height / 2 } });
  };
  await editor(page).getByRole('tab', { name: '가방', exact: true }).click();
  for (const [name, key] of [['백팩', 'backpack'], ['크로스백', 'crossbody'], ['숄더백', 'shoulder']]) {
    await editor(page).getByRole('button', { name: `가방 모양: ${name}`, exact: true }).click();
    if (key === 'backpack') {
      await editor(page).getByRole('button', { name: '가방 색: 코랄', exact: true }).click();
      await rotation.press('End');
    } else await front();
    await editor(page).screenshot({ path: `test-results/avatar-bag-${key}.png` });
  }
  await front();
  await editor(page).getByRole('button', { name: '가방 모양: 크로스백', exact: true }).click();
  await editor(page).getByRole('tab', { name: '소지품', exact: true }).click();
  const objects = [];
  for (const [name, key] of [['따뜻한 커피', 'hotCoffee'], ['차가운 커피', 'icedCoffee'], ['책', 'book'], ['노트북', 'laptop'], ['휴대폰', 'phone']]) {
    await editor(page).getByRole('button', { name: `손에 드는 물건: ${name}`, exact: true }).click();
    objects.push((await editor(page).locator('.game-avatar-stage__model').screenshot()).toString('base64'));
    await editor(page).screenshot({ path: `test-results/avatar-item-${key}.png` });
  }
  expect(new Set(objects).size).toBe(5);
  await editor(page).getByRole('button', { name: '손에 드는 물건: 차가운 커피', exact: true }).click();
  await page.getByRole('button', { name: '저장하기', exact: true }).click();
  await expect(page).toHaveURL(/\/my$/);
  expect(state.avatar.appearance).toMatchObject({ hat: 'bucket', bag: 'crossbody', bagColor: 'coral', handheld: 'icedCoffee' });
  await page.getByRole('link', { name: '아바타 수정하기', exact: true }).click();
  await openParts(page);
  await openStyle(page);
  await editor(page).getByRole('tab', { name: '소지품', exact: true }).click();
  await expect(editor(page).getByRole('button', { name: '손에 드는 물건: 차가운 커피', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '아바타 삭제', exact: true }).click();
  await page.getByRole('button', { name: '삭제하고 기본형으로', exact: true }).click();
  await expect(status(page)).toContainText('기본 모습으로 돌아왔어요');
  expect(state.avatar.appearance).toMatchObject({ hat: 'none', bag: 'none', handheld: 'none' });
  await assertSurface(page, state, { axe: true });
});


test("미래 파츠가 섞여도 카드와 편집기를 표시하고 운영 빌드에서 체험판을 제외한다", async ({ page }) => {
  const state = await installApiFixture(page);
  state.avatar = { customized: true, appearance: { ...AVATAR_BASIC_APPEARANCE, hair: "flowing", hat: "futureHat", handheld: "futureItem", newPart: "new" } };
  expect(existsSync("dist/sparring-arena/avatar-lab/index.html")).toBe(false);
  expect(existsSync("dist/sparring-arena/avatar-studio/avatar-editor.js")).toBe(true);
  await page.goto("/my");
  await page.locator(".my-avatar-card").scrollIntoViewIfNeeded();
  await expect(page.frameLocator('iframe[title="저장된 내 아바타"]').locator("#preview canvas")).toBeVisible();
  await page.getByRole("link", { name: "아바타 수정하기", exact: true }).click();
  await openParts(page);
  await expect(editor(page).getByRole("button", { name: "머리 모양: 긴 웨이브", exact: true })).toHaveAttribute("aria-pressed", "true");
  await openStyle(page);
  await editor(page).getByRole("tab", { name: "모자", exact: true }).click();
  await expect(editor(page).getByRole("button", { name: "모자 모양: 없음", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(state.avatar.appearance.hat).toBe("futureHat");
  await editor(page).getByRole("tab", { name: "소지품", exact: true }).click();
  const emptyHand = editor(page).getByRole("button", { name: "손에 드는 물건: 없음", exact: true });
  await expect(emptyHand).toHaveAttribute("aria-pressed", "true");
  await expect(emptyHand.locator("svg")).toBeVisible();
  await expect(emptyHand).toHaveText("없음");
  await editor(page).getByRole("button", { name: "손에 드는 물건: 휴대폰", exact: true }).click();
  await page.getByRole("button", { name: "저장하기", exact: true }).click();
  await expect(page).toHaveURL(/\/my$/);
  expect(state.avatar.appearance).toEqual({ ...AVATAR_BASIC_APPEARANCE, hair: "flowing", handheld: "phone" });
  await assertSurface(page, state, { axe: true });
});

test("회원가입 첫 화면에서 스크롤 없이 첫 번째 크루 본인 추천으로 가입한다", async ({ page }) => {
  const { name, appearance } = crewAvatars.find(preset => preset.name === "크루 파라디");
  const state = await installApiFixture(page, { auth: "signup-required", signupAvatar: appearance });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/signup");
  const recommendations = page.getByRole("region", { name: "추천 조합" });
  const cards = recommendations.getByRole("button");
  const recommended = recommendations.getByRole("button", { name, exact: true });
  await expect(cards.first()).toHaveAccessibleName(name);
  await expect(cards.nth(1)).toHaveAccessibleName("곱슬머리와 민트");
  await expect(recommendations.getByRole("button", { name: /^(크루|코치) / })).toHaveCount(78);
  await expect(recommended).toHaveAccessibleDescription("나를 위해 만든 캐릭터");
  await expect(recommended).toHaveAttribute("aria-pressed", "true");
  await expect(recommended.locator("img")).toBeVisible({ timeout: 30000 });
  const position = await page.evaluate(() => {
    const list = document.getElementById("gw-presets");
    const region = list.getBoundingClientRect();
    const card = list.querySelector('button[aria-pressed="true"]').getBoundingClientRect();
    return { listScroll: list.scrollTop, pageScroll: window.scrollY, top: card.top - region.top, bottom: region.bottom - card.bottom };
  });
  expect(position.listScroll).toBe(0);
  expect(position.pageScroll).toBe(0);
  expect(position.top).toBeGreaterThanOrEqual(-1);
  expect(position.bottom).toBeGreaterThanOrEqual(-1);
  await expect(page.getByRole("button", { name: "전체 보기", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("textbox", { name: "닉네임" }).fill("자리");
  await page.getByRole("button", { name: "가입완료" }).click();
  await expect(page).toHaveURL(/\/my$/);
  const signup = state.requests.find(({ method, path }) => method === "POST" && path === "/members");
  expect(signup.postData.appearance).toEqual(appearance);
  expect(state.unexpectedResponses).toEqual([]);
});

test("회원가입에서 각 탭의 2D 표정·흉터·망토·머리핀을 가입 요청에 담는다", async ({ page }) => {
  const state = await installApiFixture(page, { auth: "signup-required" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/signup");
  await expect(page.getByText("나를 위해 만든 캐릭터", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "직접 꾸미기" }).click();
  await expect(page.getByRole("tab", { name: "세부 설정" })).toHaveCount(0);
  await page.getByRole("tab", { name: "얼굴", exact: true }).click();
  await openPartSettings(page);
  await page.getByRole("radio", { name: "점눈과 미소" }).check();
  await page.getByRole("tabpanel").getByRole("button", { name: "파츠 선택", exact: true }).click();
  await page.getByRole("button", { name: "흉터 모양: 봉합 자국", exact: true }).click();
  await page.getByRole("tab", { name: "눈썹", exact: true }).click();
  await page.getByRole("button", { name: "눈썹 모양: 굵은 일자 눈썹", exact: true }).click();
  await page.getByRole("tab", { name: "눈", exact: true }).click();
  await page.getByRole("button", { name: "눈 모양: 원형 점눈", exact: true }).click();
  await page.getByRole("tab", { name: "코", exact: true }).click();
  await page.getByRole("button", { name: "코 모양: 굽은 코선", exact: true }).click();
  await page.getByRole("tab", { name: "입", exact: true }).click();
  await page.getByRole("button", { name: "입 모양: V자 미소", exact: true }).click();
  await openStyle(page);
  await page.getByRole("tab", { name: "망토·날개", exact: true }).click();
  await expect(page.getByRole("button", { name: "없음", exact: true }).locator("svg")).toBeVisible();
  const cape = page.getByRole("tabpanel").getByRole("button", { name: "망토", exact: true });
  await expect(cape.locator("img")).toBeVisible({ timeout: 30000 });
  await cape.click();
  await expect(cape).toHaveAttribute("aria-pressed", "true");
  await openPartSettings(page);
  await page.getByRole("radio", { name: "길게 흐르는 뒷자락" }).check();
  await page.getByRole("tab", { name: "모자", exact: true }).click();
  const hatPanel = page.getByRole("tabpanel");
  const pin = hatPanel.getByRole("button", { name: "모자 모양: 번개 머리핀", exact: true });
  await pin.click();
  await expect(pin).toHaveAttribute("aria-pressed", "true");
  await openPartSettings(page);
  const pinSettings = hatPanel.getByRole("group", { name: "상세 설정" });
  await expect(pinSettings.getByLabel("번개 색")).toBeVisible();
  await expect(pinSettings.getByLabel("테두리 색")).toBeVisible();
  await expect(pinSettings.getByRole("group", { name: "모자 색", exact: true })).toHaveCount(0);
  await expect(hatPanel.getByLabel("위치", { exact: true })).toHaveCount(0);
  await expect(hatPanel.getByRole("slider")).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "test-results/avatar-details-signup-mobile.png", fullPage: true });
  await page.getByRole("textbox", { name: "닉네임" }).fill("자리");
  await page.getByRole("button", { name: "가입완료" }).click();
  await expect(page).toHaveURL(/\/my$/);
  const signup = state.requests.find(({ method, path }) => method === "POST" && path === "/members");
  expect(signup.postData.appearance.details).toMatchObject({
    face: { preset: "simple", browShape: "block-brows", eyeShape: "round-dots", noseShape: "curve", mouthShape: "v" },
    scar: { style: "stitched" },
    items: [{ kind: "cape", cut: "train", anchor: "back" }, { kind: "lightning-pin", anchor: "hairRight", size: .97, length: 1 }]
  });

  expect(state.unexpectedResponses).toEqual([]);
});

test("내 아바타의 얼굴과 입 탭에서 저장된 2D 표정·흉터를 다시 편집한다", async ({ page }) => {
  test.setTimeout(120000);
  const state = await installApiFixture(page);
  state.avatar = {
    customized: true,
    appearance: {
      ...AVATAR_BASIC_APPEARANCE,
      details: { face: { preset: "simple", mouthShape: "v" }, scar: { style: "stitched" } }
    }
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/my/avatar");
  await openParts(page);
  await expect(editor(page).getByRole("tab", { name: "얼굴", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(editor(page).getByRole("button", { name: "흉터 모양: 봉합 자국", exact: true })).toHaveAttribute("aria-pressed", "true");
  await editor(page).getByRole("tab", { name: "눈썹", exact: true }).click();
  await editor(page).getByRole("button", { name: "눈썹 모양: 둥근 활눈썹", exact: true }).click();
  await editor(page).getByRole("tab", { name: "입", exact: true }).click();
  const mouth = editor(page).getByRole("button", { name: "입 모양: 곡선 미소", exact: true });
  await expect(editor(page).getByRole("button", { name: "입 모양: V자 미소", exact: true })).toHaveAttribute("aria-pressed", "true");
  await mouth.click();
  await page.screenshot({ path: "test-results/avatar-details-member-desktop.png", fullPage: true });
  await page.getByRole("button", { name: "저장하기", exact: true }).click();
  await expect(page).toHaveURL(/\/my$/);
  expect(state.avatar.appearance.details.face.mouthShape).toBe("smile");
  expect(state.avatar.appearance.details.face.browShape).toBe("arched-brows");
  await page.goto("/my/avatar");
  await openParts(page);
  await editor(page).getByRole("tab", { name: "눈썹", exact: true }).click();
  await expect(editor(page).getByRole("button", { name: "눈썹 모양: 둥근 활눈썹", exact: true })).toHaveAttribute("aria-pressed", "true");
  await editor(page).getByRole("tab", { name: "입", exact: true }).click();
  await expect(mouth).toHaveAttribute("aria-pressed", "true");
  expect(state.unexpectedResponses).toEqual([]);
});


for (const width of [390, 1280]) {
  test(`크루 추천과 파츠 목록은 ${width}px에서 내부 스크롤을 사용하고 추천도 되돌릴 수 있다`, async ({ page }) => {
    test.setTimeout(150000);
    const state = await installApiFixture(page);
    const height = width > 820 ? 768 : 900;
    await page.setViewportSize({ width, height });
    await page.goto("/my/avatar");
    const workspace = editor(page);
    const world = workspace.locator(".sg-world");
    const studio = workspace.locator(".sg-studio");
    await expect(world.getByRole("heading", { name: "내 아바타" })).toBeVisible();
    await expect(studio.getByRole("button", { name: "저장하기" })).toBeVisible();
    const [left, right] = await Promise.all([world.boundingBox(), studio.boundingBox()]);
    const saveButton = studio.getByRole("button", { name: "저장하기" });
    expect(left.x).toBe(0);
    if (width > 820) {
      expect(left.width / width).toBeCloseTo(0.36, 2);
      expect(left.x + left.width).toBeCloseTo(right.x);
      expect(left.y).toBeCloseTo(right.y);
    } else {
      expect(left.width).toBe(width);
      expect(right.y).toBeCloseTo(left.y + left.height);
      const save = await saveButton.boundingBox();
      const feedback = await page.locator(".app-feedback-button").boundingBox();
      expect(save.x + save.width).toBeLessThan(feedback.x);
    }
    await expect(world.locator(".game-avatar-stage")).toHaveAttribute("data-state", "ready");
    await page.screenshot({ path: `test-results/avatar-wardrobe-${width}.png` });
    await openParts(page);
    await expect(workspace.getByRole("tab", { name: "머리", exact: true })).toHaveAttribute("aria-selected", "true");
    for (const name of ["추천 조합", "직접 꾸미기", "얼굴·헤어", "의상·소품"]) {
      await expect(workspace.getByRole("button", { name, exact: true }).locator("svg")).toBeVisible();
    }
    const tabRows = await workspace.getByRole("tab").evaluateAll(tabs =>
      new Set(tabs.map(tab => Math.round(tab.getBoundingClientRect().top))).size);
    expect(tabRows).toBe(1);
    if (width > 820) {
      const save = await saveButton.boundingBox();
      const remove = await studio.getByRole("button", { name: "아바타 삭제" }).boundingBox();
      const feedback = await page.locator(".app-feedback-button").boundingBox();
      expect(save.y + save.height).toBeLessThanOrEqual(height);
      expect(Math.max(save.x + save.width, remove.x + remove.width)).toBeLessThan(feedback.x);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    }
    await page.screenshot({ path: `test-results/avatar-parts-${width}.png` });
    const panel = workspace.getByRole("tabpanel");
    const picker = panel.getByRole("group", { name: "파츠 카드" });
    const settings = panel.getByRole("group", { name: "상세 설정" });
    if (width > 820) {
      const [cards, sidebar] = await Promise.all([picker.boundingBox(), settings.boundingBox()]);
      expect(cards.x + cards.width).toBeLessThan(sidebar.x);
    } else {
      await expect(settings).toBeHidden();
    }
    await picker.hover();
    const before = await workspace.getByRole("tablist").boundingBox();
    const documentY = await page.evaluate(() => window.scrollY);
    await page.mouse.wheel(0, 220);
    await expect.poll(() => picker.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
    if (width > 820) expect(await settings.evaluate(node => node.scrollTop)).toBe(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(documentY);
    expect(await workspace.getByRole("tablist").boundingBox()).toEqual(before);
    await assertSurface(page, state, { axe: true });

    await workspace.getByRole("button", { name: "추천 조합" }).click();
    const recommendations = workspace.getByRole("region", { name: "추천 조합" });
    const crewCards = recommendations.getByRole("button", { name: /^(크루|코치) / });
    const last = recommendations.getByRole("button", { name: "코치 브라운", exact: true });
    await expect(crewCards).toHaveCount(78);
    await expect(crewCards.nth(3)).toHaveAccessibleName("크루 모카");
    await recommendations.evaluate(node => { node.scrollTop = node.scrollHeight; });
    await last.scrollIntoViewIfNeeded();
    const portrait = last.locator("img");
    await expect(portrait).toHaveAttribute("src", /\/avatar-preset-portraits\/.+\.webp$/);
    await expect.poll(() => portrait.evaluate(image => image.naturalWidth)).toBe(256);
    await last.click();
    await expect(last).toHaveAttribute("aria-pressed", "true");
    await expect(status(page)).toContainText("아직 저장하지 않은");
    await workspace.getByRole("button", { name: "되돌리기" }).click();
    await expect(last).toHaveAttribute("aria-pressed", "false");
    await workspace.getByRole("button", { name: "다시 하기" }).click();
    await expect(last).toHaveAttribute("aria-pressed", "true");

    await page.getByRole("button", { name: "저장하기" }).click();
    await expect(page).toHaveURL(/\/my$/);
    expect(state.avatar.appearance.details).toBeDefined();
  });
}
