import { expect, test } from "playwright/test";
import seeds from "../fixtures/clubhouse-seeds.cjs";
import { group, installApiFixture, leader } from "./api-fixture.js";
import { expectMobileClubhouseAction } from "./clubhouse-actions.js";

const chatRoom = {
  groupId: String(group.id),
  name: group.name,
  type: group.type,
  description: group.description,
  memberCount: group.memberCount,
  status: "ACTIVE",
  latestSequence: "1",
  lastReadSequence: "0",
  unreadCount: 1,
  lastMessage: null,
  updatedAt: "2026-08-21T19:00:00"
};

async function expectMobilePanelActions(panel) {
  // The dialog close icon is a literal ×, so look for letters or numbers.
  const actions = panel.getByRole("button").filter({ hasText: /[\p{L}\p{N}]/u });
  await expect(actions.first()).toBeVisible();
  for (const button of await actions.all()) await expectMobileClubhouseAction(button);
}

async function openPlaySettings(page) {
  await page.getByRole("button", { name: "메뉴 펼치기" }).click();
  await page.getByRole("button", { name: "화면과 소리" }).click();
  return page.getByRole("dialog", { name: "화면과 소리" });
}

test("the actual clubhouse shares five layouts and preserves settings, drafts and save recovery", async ({ page }, testInfo) => {
  test.setTimeout(210_000);
  await installApiFixture(page);
  const lounge = seeds.blueprint("lounge");
  let snapshot = { ...lounge, room: lounge.defaultRoom, revision: 1, canEdit: true, updatedAt: chatRoom.updatedAt };
  let saveAttempts = 0;
  await page.route(`**/api/groups/${group.id}/space`, (route) => {
    if (route.request().method() === "PUT") {
      saveAttempts += 1;
      if (saveAttempts === 1) return route.fulfill({ status: 500,
        json: { success: false, data: null, error: { message: "배치를 저장하지 못했어요." } }
      });
      snapshot = { ...snapshot, room: route.request().postDataJSON().room, revision: snapshot.revision + 1 };
    }
    return route.fulfill({ json: { success: true, data: snapshot, error: null } });
  });
  await page.route("**/api/chats?*", (route) => route.fulfill({
    json: { success: true, data: { items: [chatRoom], nextCursor: null, hasNext: false }, error: null }
  }));
  await page.route(`**/api/groups/${group.id}/chat/**`, (route) => {
    const data = route.request().method() === "PUT"
      ? { groupId: chatRoom.groupId, lastReadSequence: "1", latestSequence: "1", unreadCount: 0 }
      : { items: [], hasNext: false, nextCursor: null, latestSequence: "1", lastReadSequence: "0", status: "ACTIVE" };
    return route.fulfill({ json: { success: true, data, error: null } });
  });

  await page.route("**/space/join-token", (route) => route.fulfill({
    json: { success: true, error: null, data: { token: "room-ticket",
      websocketUrl: "ws://127.0.0.1:4174/ws/realtime", expiresAt: Date.now() + 60000 } }
  }));
  let lastWalkPosition;
  let walkedDistance = 0;
  await page.routeWebSocket("**/ws/realtime", (socket) => {
    const selfId = String(leader.id);
    const participant = { memberId: selfId, displayName: leader.crewName, avatarColor: "#445566",
      position: { x: -2, y: 0, z: 6.8 }, yaw: 0, locomotion: "idle", seat: null, heldItemId: null, pose: "standing", emote: null };
    const send = (message) => socket.send(JSON.stringify({
      protocolVersion: 1, roomId: String(group.id), roomEpoch: "hud", connectionGeneration: String(snapshot.revision),
      layoutRevision: snapshot.revision, controlSeq: 1, frameSeq: 0, serverTime: Date.now(), ...message
    }));
    socket.onMessage((wire) => {
      const message = JSON.parse(wire);
      if (message.type === "AUTH_JOIN") send({
        type: "ROOM_SNAPSHOT", selfId, nearbyMedia: true, roomChat: true, roomPlay: true, speedOnlyMovement: true,
        participants: [participant], items: [], assets: {}
      });
      if (message.type === "MOVE") {
        const next = message.payload;
        if (lastWalkPosition) walkedDistance += Math.hypot(next.x - lastWalkPosition.x, next.z - lastWalkPosition.z);
        lastWalkPosition = next;
      }
      if (message.type === "PING") send({ type: "PONG" });
    });
  });
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => new Promise((_, reject) => {
      window.denyClubhouseMedia = () => reject(new DOMException("Device denied", "NotAllowedError"));
    });
  });
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto(`/groups/${group.id}`);
  const clubhouse = page.locator(".group-clubhouse");
  const canvas = clubhouse.locator(".room-canvas");
  const visit = page.getByRole("button", { name: "놀러가기" });
  const menu = page.getByRole("button", { name: "메뉴 펼치기" });
  await expect(visit).toBeVisible({ timeout: 90_000 });
  await visit.click();
  const movementGuide = page.getByRole("dialog", { name: "키보드로 이동" });
  const next = name => page.getByRole("dialog", { name }).getByRole("button", { name: "다음" });
  await expect(movementGuide).toBeVisible({ timeout: 60_000 });
  await expect(movementGuide.getByRole("button", { name: "다음" })).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath("visit-tutorial-keyboard.png") });
  await next("키보드로 이동").click();
  const lookGuide = page.getByRole("dialog", { name: "마우스로 둘러보고 행동하기" });
  await expect(lookGuide).toContainText("빈 화면을 한 번 클릭");
  await lookGuide.getByRole("button", { name: "이전" }).click();
  await next("키보드로 이동").click();
  await lookGuide.getByRole("button", { name: "시작" }).click();
  await expect(menu).toBeFocused();
  await expect(clubhouse).toHaveAttribute("data-hud-layout", "e");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const quality = await openPlaySettings(page);
  const postProcessing = quality.getByRole("switch", { name: "화면 후처리" });
  await expect(postProcessing).toBeChecked();
  await postProcessing.click();
  await expect(postProcessing).not.toBeChecked();
  await quality.getByRole("button", { name: "닫기" }).click();
  const resumeLook = page.getByRole("button", { name: "클릭해서 둘러보기" });
  await expect(resumeLook).toBeVisible();
  const topRow = await menu.boundingBox();
  expect((await resumeLook.boundingBox()).y).toBeCloseTo(topRow.y, 0);
  await expect(page.locator(".room-canvas__reticle")).toBeHidden();
  await resumeLook.click();
  await expect(canvas).toHaveAttribute("data-mouse-look", "active");
  const qHint = page.getByText("를 누르면 커서가 나타나요");
  await expect(qHint).toBeVisible();
  expect((await qHint.locator("..").boundingBox()).y).toBeCloseTo(topRow.y, 0);
  await page.keyboard.press("q");
  await expect(resumeLook).toBeVisible();
  await resumeLook.click();
  await expect(canvas).toHaveAttribute("data-mouse-look", "active");
  await page.keyboard.press("q");
  await expect(resumeLook).toBeVisible();
  const mediaHint = page.getByRole("button", { name: "통화·웹캠 안내" });
  const skip = page.getByRole("button", { name: "안내 건너뛰기" });
  await expect(skip).toBeVisible();
  await expect(mediaHint).toBeHidden();
  await canvas.focus();
  for (const key of ["w", "a", "d", "s"]) {
    await page.keyboard.down(key);
    try {
      await mediaHint.waitFor({ state: "visible", timeout: 5000 });
      break;
    } catch (error) {
      if (error.name !== "TimeoutError") throw error;
    } finally {
      await page.keyboard.up(key);
    }
  }
  await expect.poll(() => walkedDistance).toBeGreaterThanOrEqual(2.9);
  await expect(mediaHint).toBeVisible();
  expect(await mediaHint.locator("..").evaluate(anchor => getComputedStyle(anchor, "::before").content)).toBe("none");
  const toolsToggle = page.getByRole("button", { name: /대화 도구 펼치기/ });
  await expect(mediaHint.locator("..").getByRole("button", { name: /대화 도구 펼치기/ })).toBeVisible();
  const hintBox = await mediaHint.boundingBox();
  const toggleBox = await toolsToggle.boundingBox();
  const invisibleTrim = await toolsToggle.evaluate((element) => parseFloat(getComputedStyle(element).borderTopWidth));
  expect(toggleBox.y + invisibleTrim - (hintBox.y + hintBox.height)).toBeCloseTo(8, 0);
  await page.screenshot({ path: testInfo.outputPath("visit-tutorial-media-hint.png") });
  await toolsToggle.click();
  const mediaLesson = page.getByRole("dialog", { name: "가까운 사람과 통화하기" });
  await expect(mediaLesson).toBeVisible();
  await expect(mediaLesson.getByRole("button", { name: "안내 건너뛰기" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => typeof window.denyClubhouseMedia)).toBe("undefined");
  await page.screenshot({ animations: "disabled", path: testInfo.outputPath("visit-tutorial-media-dialog.png") });
  await mediaLesson.getByRole("button", { name: "대화 도구 열기" }).click();
  const openedTools = page.getByRole("button", { name: /대화 도구 접기/ });
  await expect(openedTools).toBeVisible();
  await openedTools.click();
  await skip.click();
  await expect(skip).toBeHidden();
  const initialSettings = await openPlaySettings(page);
  await expect(initialSettings.getByRole("switch", { name: "화면 후처리" })).not.toBeChecked();
  await expect(initialSettings.getByRole("combobox", { name: "조작 화면 디자인" })).toHaveValue("e");
  await expect(initialSettings.getByRole("button", { name: "3인칭" })).toHaveAttribute("aria-pressed", "true");
  await initialSettings.getByRole("button", { name: "1인칭" }).click();
  await initialSettings.getByRole("button", { name: "닫기" }).click();
  await expect(page.locator(".room-canvas__reticle")).toBeVisible();

  const bounds = await canvas.boundingBox();
  await resumeLook.click();
  await expect(canvas).toHaveAttribute("data-mouse-look", "active");
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.move(bounds.x + bounds.width / 2 + 80, bounds.y + bounds.height / 2 + 40, { steps: 4 });
  await expect(canvas).toHaveAttribute("data-mouse-look", "active");
  await page.keyboard.press("q");
  await expect(resumeLook).toBeVisible();

  const devices = page.getByRole("group", { name: "주변 사람과 대화" });
  const notices = clubhouse.locator(".clubhouse-media-notices");
  const toggle = page.getByRole("button", { name: /대화 도구 (펼치기|접기)/ });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toHaveAttribute("data-ph-capture-attribute-action", "space_chat_tools_toggle");
  await expect(page.getByRole("button", { name: "웹캠 켜기" })).toBeHidden();
  const play = page.getByRole("group", { name: "놀이 도구", exact: true });
  await expect(play).toBeVisible();
  const dockTools = page.getByRole("group", { name: "아지트 도구" });
  const folded = await dockTools.boundingBox();
  expect(folded.height).toBeGreaterThan(44);
  await expect(toggle).toHaveCSS("height", "44px");
  expect(folded.y + folded.height).toBeCloseTo(820 - 28);
  expect(folded.width).toBeLessThanOrEqual(112);
  const foldedPlay = await play.boundingBox();
  const foldedGap = folded.y - (foldedPlay.y + foldedPlay.height);
  expect(foldedGap).toBeGreaterThan(0);
  expect(foldedGap).toBeLessThanOrEqual(24);
  const pillStyle = () => toggle.evaluate(el => {
    const style = getComputedStyle(el, "::before");
    return [style.height, style.borderRadius, style.opacity, style.backgroundColor];
  });
  const [paintedHeight, radius, opacity, baseColor] = await pillStyle();
  expect([paintedHeight, radius, opacity]).toEqual(["30px", "999px", "1"]);
  await toggle.hover();
  await expect.poll(async () => (await pillStyle())[3]).not.toBe(baseColor);
  await expect(dockTools).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(dockTools.getByRole("button", { name: "아지트 대화 열기" })).toHaveCount(0);
  await expect(dockTools.getByRole("group", { name: "놀이 도구" })).toHaveCount(0);
  await expect(toggle).toHaveAccessibleName(/마이크 꺼짐 · 웹캠 꺼짐/);
  await expect(toggle.locator(".lucide-mic-off")).toBeVisible();
  await expect(toggle.locator(".lucide-video-off")).toBeVisible();
  await toggle.click();
  await expect(play).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(devices).toBeVisible();
  for (const name of ["웹캠 켜기", "마이크 켜기"]) {
    const button = devices.getByRole("button", { name });
    expect(await button.evaluate((element) => {
      const buttonBounds = element.getBoundingClientRect();
      const labelBounds = element.querySelector(".nearby-media__device-label").getBoundingClientRect();
      return buttonBounds.height >= 44 && labelBounds.left >= buttonBounds.left && labelBounds.right <= buttonBounds.right;
    })).toBe(true);
  }
  const pressed = { a: "rgb(177, 247, 223)", b: "rgb(69, 85, 112)", c: "rgb(248, 214, 156)",
    d: "rgb(255, 202, 106)", e: "rgb(62, 101, 89)" };
  for (const layout of ["a", "b", "c", "d", "e"]) {
    const settings = await openPlaySettings(page);
    await settings.getByRole("combobox", { name: "조작 화면 디자인" }).selectOption(layout);
    await expect(clubhouse).toHaveAttribute("data-hud-layout", layout);
    await settings.getByRole("button", { name: "닫기" }).click();
    await expect(menu).toBeFocused();
    await expect(canvas).toHaveAttribute("data-canvas-status", "ready");
    const dock = await page.getByRole("group", { name: "아지트 도구" }).boundingBox();
    const micButton = devices.getByRole("button", { name: "마이크 켜기" });
    await micButton.hover();
    await page.mouse.down();
    try {
      await expect(micButton).toHaveCSS("background-color", pressed[layout]);
    } finally {
      await page.mouse.move(640, 410);
      await page.mouse.up();
    }
    const microphone = await micButton.boundingBox();
    expect(microphone.height).toBe(44);
    expect(dock.y + dock.height).toBe(820 - 28);
    expect(dock.x + dock.width / 2).toBeCloseTo(640, 0);
    const playBox = await play.boundingBox();
    expect(playBox.x + playBox.width / 2).toBeCloseTo(640, 0);
    expect(dock.y - (playBox.y + playBox.height)).toBeGreaterThan(0);
    const chat = page.getByRole("button", { name: "아지트 대화 열기", exact: true });
    const chatBox = await chat.boundingBox();
    expect(chatBox.x).toBeCloseTo(24, 0);
    expect(chatBox.y + chatBox.height).toBeCloseTo(820 - 28, 0);
    if (layout === "e") {
      const hand = play.getByRole("button", { name: "주먹", exact: true });
      const snowball = play.getByRole("button", { name: "눈덩이", exact: true });
      const greet = play.getByRole("button", { name: "인사", exact: true });
      const [greetBox, handBox, snowballBox] = await Promise.all([greet.boundingBox(), hand.boundingBox(), snowball.boundingBox()]);
      for (const box of [greetBox, handBox, snowballBox]) {
        expect(box.height).toBe(44);
        expect(box.width).toBe(54);
      }
      expect(greetBox.y).toBeCloseTo(handBox.y, 0);
      expect(handBox.y).toBeCloseTo(snowballBox.y, 0);
      expect(greetBox.x + greetBox.width).toBeLessThan(handBox.x);
      expect(handBox.x + handBox.width).toBeLessThan(snowballBox.x);
      await expect(play.getByRole("button", { name: "때리기", exact: true })).toHaveCount(0);
      for (const slot of [greet, hand, snowball]) {
        const key = slot.locator("kbd");
        await expect(key).toHaveCSS("border-bottom-width", "0px");
        await expect(key).toHaveCSS("background-image", "none");
        await expect(key).toHaveCSS("box-shadow", "none");
        const icon = await slot.locator("svg").boundingBox();
        const label = await slot.locator("span").boundingBox();
        expect(icon.width).toBe(21);
        const keyBox = await key.boundingBox();
        expect(keyBox.x + keyBox.width).toBeLessThanOrEqual(icon.x);
        expect(icon.y + icon.height).toBeLessThan(label.y);
      }
      await expect(hand).toHaveAttribute("aria-keyshortcuts", "1");
      await expect(snowball).toHaveAttribute("aria-keyshortcuts", "2");
      await expect(hand).toHaveAttribute("aria-pressed", "true");
      await snowball.click();
      await expect(snowball).toHaveAttribute("aria-pressed", "true");
      await hand.click();
      await expect(hand).toHaveAttribute("aria-pressed", "true");
      await page.keyboard.press("2");
      await expect(snowball).toHaveAttribute("aria-pressed", "true");
      await page.keyboard.press("1");
      await expect(hand).toHaveAttribute("aria-pressed", "true");
      await chat.click();
      const compose = page.getByRole("textbox", { name: "아지트 대화 입력" });
      await expect(compose).toBeFocused();
      await expect(compose).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(compose).toHaveCSS("border-radius", "0px");
      await expect(compose).toHaveCSS("border-top-width", "0px");
      await expect(compose).toHaveCSS("border-bottom-style", "solid");
      await expect(compose).toHaveCSS("height", "44px");
      await expect(compose).toHaveCSS("margin-inline-start", "6px");
      await expect(compose).toHaveCSS("margin-inline-end", "6px");
      const composerInset = await compose.evaluate(el => {
        const form = el.form.getBoundingClientRect();
        const panel = el.closest(".room-chat").getBoundingClientRect();
        return [form.left - panel.left, panel.right - form.right];
      });
      expect(composerInset[0]).toBeCloseTo(composerInset[1]);
      await compose.press("Escape");
    }
    await page.screenshot({ animations: "disabled", path: testInfo.outputPath(`visit-${layout}.png`) });
  }

  await expect(play.getByRole("button", { name: "인사", exact: true })).toHaveAttribute("aria-keyshortcuts", "H");
  await expect(dockTools.getByRole("button", { name: /인사/ })).toHaveCount(0);

  await devices.getByRole("button", { name: "웹캠 켜기" }).click();
  const consent = page.getByRole("dialog", { name: "웹캠을 켤까요?" });
  await expect(consent).toHaveCSS("opacity", "1");
  await page.screenshot({ animations: "disabled", path: testInfo.outputPath("visit-device-consent.png") });
  await consent.getByRole("button", { name: "웹캠 켜기" }).click();
  await expect(devices.getByRole("button", { name: "웹캠 요청 취소" })).toHaveAttribute("aria-busy", "true");
  await toggle.click();
  await expect(toggle).toHaveAccessibleName(/마이크 꺼짐 · 웹캠 연결 중/);
  await expect(toggle.locator(".lucide-mic-off")).toBeVisible();
  await expect(toggle).toHaveText("연결 중");
  await expect(devices.getByRole("button", { name: "웹캠 요청 취소" })).toBeHidden();
  await page.evaluate(() => window.denyClubhouseMedia());
  await expect(notices.getByRole("alert")).toContainText("웹캠 사용 권한");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  const noticeBox = await notices.boundingBox();
  const menuBox = await menu.boundingBox();
  expect(noticeBox.y).toBeGreaterThan(menuBox.y + menuBox.height);
  await page.screenshot({ animations: "disabled", path: testInfo.outputPath("visit-camera-error.png") });
  await notices.getByRole("button", { name: "다시 시도" }).click();
  await expect(devices.getByRole("button", { name: "웹캠 요청 취소" })).toBeVisible();
  await devices.getByRole("button", { name: "웹캠 요청 취소" }).click();
  await expect(notices.getByRole("status")).toHaveText("웹캠 연결을 취소했어요");
  await page.evaluate(() => window.denyClubhouseMedia());
  await expect(devices.getByRole("button", { name: "웹캠 켜기" })).toBeVisible();
  await devices.getByRole("button", { name: "마이크 켜기" }).click();
  await expect(devices.getByRole("button", { name: "마이크 요청 취소" })).toHaveAttribute("aria-busy", "true");
  await page.evaluate(() => window.denyClubhouseMedia());
  await expect(notices.getByRole("alert")).toContainText("마이크 사용 권한");
  await notices.getByRole("button", { name: "대화 오류 닫기" }).click();

  const settings = await openPlaySettings(page);
  await settings.getByRole("combobox", { name: "조작 화면 디자인" }).selectOption("d");
  const firstPerson = settings.getByRole("button", { name: "1인칭", exact: true });
  const thirdPerson = settings.getByRole("button", { name: "3인칭", exact: true });
  await expect(firstPerson).toHaveAttribute("aria-pressed", "true");
  await thirdPerson.click();
  await expect(thirdPerson).toHaveAttribute("aria-pressed", "true");
  await settings.getByRole("button", { name: "소리와 통화" }).click();
  const music = settings.getByRole("switch", { name: "음악" });
  const effects = settings.getByRole("switch", { name: "효과음" });
  await music.click();
  await expect(music).not.toBeChecked();
  await expect(effects).toBeChecked();
  await effects.click();
  await expect(effects).not.toBeChecked();
  await music.click();
  await expect(music).toBeChecked();
  await expect(effects).not.toBeChecked();
  await settings.getByRole("button", { name: "메뉴로 돌아가기" }).click();
  await page.getByRole("button", { name: "모임 채팅, 읽지 않은 메시지 1개" }).click();
  const chat = page.getByRole("dialog", { name: "모임 채팅" });
  const composer = chat.getByRole("textbox", { name: "메시지" });
  await composer.pressSequentially("wasd123er ");
  await expect(composer).toHaveValue("wasd123er ");
  await chat.getByRole("button", { name: "채팅 닫기" }).click();

  for (const label of ["공지사항", "활동 기록"]) {
    await menu.click();
    await page.getByRole("button", { name: "모임 소식" }).click();
    const news = page.getByRole("dialog", { name: "모임 소식·추억" });
    await expect(news).toBeVisible();
    await news.getByRole("button", { name: label, exact: true }).click();
    await news.getByRole("button", { name: "모임 소식·추억 닫기" }).click();
    await expect(news).toHaveCount(0);
  }
  await menu.click();
  await page.getByRole("button", { name: "재생목록", exact: true }).click();
  await expect(page.getByRole("region", { name: "다음 곡" })).toBeVisible();
  await expect(page.locator(".group-music--expanded")).toHaveCSS("background-color", "rgb(255, 249, 235)");
  await page.getByRole("button", { name: "음악 패널 접기" }).click();
  await expect(page.getByRole("region", { name: "다음 곡" })).toHaveCount(0);
  await menu.click();
  await page.getByRole("button", { name: "조작 도움말" }).click();
  const help = page.getByRole("dialog", { name: "조작 도움말" });
  await expect(help).toHaveCSS("opacity", "1");
  await page.screenshot({ animations: "disabled", path: testInfo.outputPath("visit-help.png") });
  await help.getByRole("button", { name: "튜토리얼 다시 보기" }).click();
  await expect(movementGuide).toBeVisible();
  await movementGuide.getByRole("button", { name: "다음" }).press("Escape");
  await expect(menu).toBeFocused();

  await expect(page.getByRole("button", { name: "아지트 꾸미기", exact: true })).toHaveCount(0);
  await menu.click();
  await page.getByRole("button", { name: "아지트 꾸미기", exact: true }).click();
  await expect(menu).toHaveCount(0);
  const editorMenu = page.getByRole("button", { name: "아지트 꾸미기 메뉴", exact: true });
  const tools = page.getByRole("navigation", { name: "꾸미기 도구" });
  await expect(tools.getByRole("button", { name: "가구 추가" })).toBeVisible();
  const dock = await tools.boundingBox();
  const saveBar = page.locator(".clubhouse-editor-save:not(.clubhouse-editor-history)");
  expect(dock.height).toBe((await saveBar.boundingBox()).height);
  const [saveWidth, doneWidth] = await saveBar.getByRole("button").evaluateAll(buttons => buttons.map(button => button.offsetWidth));
  expect(saveWidth).toBe(doneWidth);
  const widths = await tools.getByRole("button").evaluateAll(buttons => buttons.slice(0, 3).map(button => button.offsetWidth));
  expect(new Set(widths).size).toBe(1);
  expect(dock.y + dock.height).toBe(820 - 28);
  expect(dock.x + dock.width / 2).toBeCloseTo(640, 0);
  await expect(tools.getByRole("button", { name: "가구 추가" })).toHaveCSS("font-weight", "800");
  await page.screenshot({ animations: "disabled", path: testInfo.outputPath("edit-d.png") });
  await tools.getByRole("button", { name: "가구 추가" }).click();
  await expect(page.getByRole("textbox", { name: "가구와 시설 검색" })).toBeVisible();
  await editorMenu.click();
  await page.getByRole("button", { name: "공간 이름 편집" }).click();
  const name = page.getByRole("textbox", { name: "공간 이름" });
  const save = page.getByRole("button", { name: "저장", exact: true });
  await name.fill("");
  await save.click();
  const warning = clubhouse.getByRole("alert").filter({ hasText: "공간 이름을 입력해 주세요." });
  await expect(warning).toBeVisible();
  await expect(warning.locator(":scope > svg")).toHaveCount(0);
  await expect(warning).toHaveCSS("box-shadow", "rgba(65, 42, 34, 0.15) 0px 4px 12px 0px");
  await expect(warning).toHaveCSS("gap", "8px");
  await expect(warning).toHaveCSS("border-radius", "22px");
  await expect(warning).toHaveCSS("padding", "10px 16px");
  await warning.getByRole("button", { name: "알림 닫기" }).click();
  await expect(warning).toBeHidden();
  await name.fill("꾸미기 테스트 공간");
  await expect(save).toHaveAttribute("data-unsaved", "true");
  await editorMenu.click();
  await page.getByRole("button", { name: "화면과 소리" }).click();
  const editSettings = page.getByRole("dialog", { name: "화면과 소리" });
  await editSettings.getByRole("combobox", { name: "조작 화면 디자인" }).selectOption("b");
  await expect(clubhouse).toHaveAttribute("data-hud-layout", "b");
  await editSettings.getByRole("button", { name: "닫기" }).click();
  await expect(name).toHaveValue("꾸미기 테스트 공간");
  await expect(save).toHaveAttribute("data-unsaved", "true");

  const exit = page.getByRole("button", { name: "완료", exact: true });
  await exit.click();
  const confirm = page.getByRole("dialog", { name: "변경한 배치를 저장할까요?" });
  await expect(confirm).toHaveCSS("opacity", "1");
  await page.screenshot({ animations: "disabled", path: testInfo.outputPath("edit-save-confirmation.png") });
  await confirm.getByRole("button", { name: "계속 꾸미기" }).click();
  await save.click();
  await expect(clubhouse.getByRole("alert").filter({ hasText: /다시 시도/ })).toBeVisible();
  await expect(save).toHaveAttribute("data-unsaved", "true");
  await page.screenshot({ animations: "disabled", path: testInfo.outputPath("edit-save-error.png") });
  await exit.click();
  await confirm.getByRole("button", { name: "저장 후 나가기" }).click();
  await expect(menu).toBeVisible();
  expect(saveAttempts).toBe(2);
  expect(snapshot.room.name).toBe("꾸미기 테스트 공간");
  const restoredSettings = await openPlaySettings(page);
  await expect(restoredSettings.getByRole("button", { name: "3인칭" })).toHaveAttribute("aria-pressed", "true");
  await expect(restoredSettings.getByRole("combobox")).toHaveValue("b");
  await restoredSettings.getByRole("button", { name: "닫기" }).click();
  await menu.click();
  await page.getByRole("button", { name: "아지트 나가기" }).click();
  await page.getByRole("button", { name: "나가기", exact: true }).click();
  await expect(visit).toBeVisible();
  await page.reload();
  await visit.click({ timeout: 45_000 });
  await expect(clubhouse).toHaveAttribute("data-hud-layout", "b");
});

test.describe("touch devices", () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });

  test("keeps the music retry action compact when loading fails", async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem("clubhouse-control-guide-seen", "true"));
    await installApiFixture(page);
    await page.route(`**/api/groups/${group.id}/music`, route => route.fulfill({ status: 503, json: { success: false } }));
    await page.goto(`/groups/${group.id}/space`);
    await page.getByRole("button", { name: "메뉴 펼치기" }).tap();
    await page.getByRole("button", { name: "재생목록", exact: true }).tap();
    const panel = page.locator(".group-music--expanded");
    const retry = panel.getByRole("button", { name: "다시 시도" });
    await expect(retry).toBeInViewport({ ratio: 1 });
    await expectMobilePanelActions(panel);
    expect(await retry.evaluate(button => button.offsetWidth < button.parentElement.clientWidth / 2)).toBe(true);
  });

  test("keeps the mobile music thumbnail noninteractive and playing through rotation", async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 (iPhone) Version/26.5 Mobile/15E148 Safari/604.1" });
      Object.defineProperty(document, "fullscreenEnabled", { value: false });
      sessionStorage.setItem("clubhouse-control-guide-seen", "true");

      window.YT = {
        Player: function (target, { events }) {
          const frame = document.createElement("iframe");
          frame.title = "유튜브 테스트 영상";
          target.replaceWith(frame);
          let elapsed = 0;
          const player = {
            getPlaylist: () => [],
            getDuration: () => 0,
            getCurrentTime: () => elapsed,
            getPlayerState: () => frame.dataset.playing === "true" ? 1 : 2,
            seekTo: (seconds) => { elapsed = seconds; },
            setVolume: () => {},
            playVideo: () => { frame.dataset.playing = "true"; },
            pauseVideo: () => { frame.dataset.playing = "false"; },
            destroy: () => frame.remove()
          };
          queueMicrotask(() => events.onReady({ target: player }));
          return player;
        }
      };
    });
    await installApiFixture(page);
    await page.route(`**/api/groups/${group.id}/music`, (route) => {
      const now = new Date().toISOString();
      return route.fulfill({ json: { success: true, error: null, data: {
        music: { enabled: true, autoplay: true, title: "모임 음악", url: "https://youtu.be/abcdefghijk" },
        revision: 1,
        canEdit: false,
        canAdd: true,
        updatedAt: null,
        serverTime: now,
        playback: { state: "PLAYING", playlistIndex: 0, positionSeconds: 0, anchorTime: now, revision: 1 }
      } } });
    });

    await page.setViewportSize({ width: 568, height: 320 });
    await page.goto(`/groups/${group.id}/space`);
    const clubhouse = page.locator(".group-clubhouse--expanded");
    const frame = page.locator(".group-music--compact iframe");
    const jump = page.getByRole("button", { name: "점프", exact: true });
    await expect(frame).toHaveAttribute("data-playing", "true");
    await frame.evaluate((element) => { element.dataset.beforeRotation = "true"; });

    for (const viewport of [{ width: 568, height: 320 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      const portrait = viewport.width < viewport.height;
      if (portrait) await expect(clubhouse).toHaveAttribute("data-clubhouse-rotated", "true");
      await expect(frame).toBeInViewport({ ratio: 1 });
      await expect(frame).toHaveAttribute("data-before-rotation", "true");
      await expect(frame).toHaveAttribute("data-playing", "true");
      const expand = page.getByRole("button", { name: "음악 위젯 펼치기", exact: true });
      await expect(expand).toHaveText("");
      const menu = page.getByRole("button", { name: "메뉴 펼치기" });
      const menuBox = await menu.boundingBox();
      const musicBox = await expand.boundingBox();
      if (portrait) {
        expect(musicBox.y).toBeGreaterThan(menuBox.y + menuBox.height);
        expect(musicBox.x + musicBox.width / 2).toBeCloseTo(menuBox.x + menuBox.width / 2);
      } else {
        expect(musicBox.x).toBeGreaterThan(menuBox.x + menuBox.width);
        expect(musicBox.y + musicBox.height / 2).toBeCloseTo(menuBox.y + menuBox.height / 2);
      }
      await expect.poll(async () => {
        const video = await frame.boundingBox();
        const button = await expand.boundingBox();
        return [video.width, video.height, video.x - button.x, video.y - button.y].map(Math.round);
      }).toEqual([32, 32, 6, 6]);
      expect(await frame.evaluate((element) => [element.offsetWidth, element.offsetHeight])).toEqual([200, 200]);
      await expect(page.locator(".group-music--compact .group-music-player__video")).toHaveJSProperty("inert", true);
      const receivesInput = await frame.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        element.focus();
        return document.activeElement === element ||
          document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === element;
      });
      expect(receivesInput).toBe(false);

      await expand.tap();
      const pause = page.getByRole("button", { name: "나만 잠시 멈춤", exact: true });
      // The thumbnail moves to the start of the bar and must leave the collapse icon visible.
      await expect.poll(async () => {
        const video = await frame.boundingBox();
        const bar = await page.locator(".clubhouse-music__bar").boundingBox();
        return Math.round(portrait ? video.y - bar.y : video.x - bar.x);
      }).toBe(6);
      const pauseBox = await pause.boundingBox();
      const jumpBox = await jump.boundingBox();
      expect(pauseBox.width).toBeCloseTo(44);
      expect(pauseBox.height).toBeCloseTo(44);
      if (portrait) expect(pauseBox.x).toBeGreaterThan(jumpBox.x + jumpBox.width);
      else expect(pauseBox.y + pauseBox.height).toBeLessThan(jumpBox.y);
      await jump.tap({ trial: true });
      await menu.tap({ trial: true });
      await pause.tap();
      await expect(frame).toHaveAttribute("data-playing", "false");
      await page.getByRole("button", { name: "함께 듣기", exact: true }).tap();
      await expect(frame).toHaveAttribute("data-playing", "true");
      await page.getByRole("button", { name: "음악 위젯 접기" }).tap();
      await expect(expand).toBeVisible();

      await page.getByRole("button", { name: "메뉴 펼치기" }).tap();
      await page.getByRole("button", { name: "재생목록", exact: true }).tap();
      const expandedVideo = page.locator(".group-music--expanded iframe");
      await expect(expandedVideo).toHaveAttribute("data-before-rotation", "true");
      await expect(expandedVideo).toHaveAttribute("data-playing", "true");
      await expect(page.locator(".group-music--expanded .group-music-player__video")).toHaveJSProperty("inert", false);
      const expandedVideoBox = await expandedVideo.boundingBox();
      expect(expandedVideoBox.width).toBeCloseTo(200);
      expect(expandedVideoBox.height).toBeCloseTo(200);
      const panel = page.locator(".group-music--expanded");
      const add = panel.getByRole("button", { name: "곡 추가", exact: true });
      await expect(add).toBeInViewport({ ratio: 1 });
      await expectMobilePanelActions(panel);
      await add.tap();
      const link = panel.getByLabel("유튜브 링크");
      await expect(link).toBeFocused();
      await expect(link).toHaveCSS("font-size", "16px");
      await expect(link).toBeInViewport({ ratio: 1 });
      await expect(panel.getByRole("textbox")).toHaveCount(1);
      await expect(add).toHaveCount(1);
      await expect(add).toHaveAttribute("type", "submit");
      await expect(add).toBeInViewport({ ratio: 1 });
      const cancel = panel.getByRole("button", { name: "취소", exact: true });
      await expectMobilePanelActions(panel);
      await expect(cancel).toHaveJSProperty("offsetWidth", await add.evaluate(button => button.offsetWidth));
      await cancel.tap();
      await expect(add).toBeFocused();
      await page.getByRole("button", { name: "음악 패널 접기" }).tap();
      await expect(frame).toHaveAttribute("data-playing", "true");
    }
  });

  test("iPhone Safari enters immediately in portrait, stays fixed and follows rotation", async ({ page }, testInfo) => {
    test.setTimeout(150_000);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 (iPhone) Version/26.5 Mobile/15E148 Safari/604.1" });
      Object.defineProperty(document, "fullscreenEnabled", { value: false });
      Object.defineProperty(screen.orientation, "lock", { value: undefined });
    });
    await installApiFixture(page);
    await page.goto(`/groups/${group.id}`);
    const visit = page.getByRole("button", { name: "놀러가기" });
    const rotationHint = page.getByText("회전 잠금을 풀고 휴대폰을 가로로 돌려 보세요");
    const clubhouse = page.locator(".group-clubhouse");
    const menu = page.getByRole("button", { name: "메뉴 펼치기" });
    const firstPerson = page.getByRole("button", { name: "1인칭", exact: true });
    const thirdPerson = page.getByRole("button", { name: "3인칭", exact: true });
    await expect(visit).toBeVisible({ timeout: 90_000 });
    await expect(visit).toHaveAccessibleDescription("");
    await expect(rotationHint).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 68));
    const scrollBeforeRotation = await page.evaluate(() => window.scrollY);
    await Promise.all([
      expect(rotationHint).toHaveCSS("pointer-events", "none", { timeout: 60_000 }),
      visit.tap()
    ]);
    await expect(clubhouse).toHaveAttribute("data-clubhouse-rotated", "true");
    const tutorial = page.getByRole("dialog", { name: "왼쪽을 눌러 이동" });
    await expect(tutorial).toBeVisible({ timeout: 60_000 });
    const nextStep = tutorial.getByRole("button", { name: "다음" });
    await expect(nextStep).toBeInViewport({ ratio: 1 });
    await expectMobileClubhouseAction(nextStep);
    await page.screenshot({ path: testInfo.outputPath("visit-tutorial-portrait.png") });
    await nextStep.tap();
    const look = page.getByRole("dialog", { name: "오른쪽을 밀어 둘러보기" });
    await expect(look).toBeVisible();

    await page.setViewportSize({ width: 844, height: 390 });
    await expect(rotationHint).toHaveCount(0);
    await expect(look.getByRole("button", { name: "시작" })).toBeInViewport({ ratio: 1 });
    const hand = look.locator(".clubhouse-guide-demo__hand");
    await expect(hand).toBeVisible();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(hand).toHaveCSS("animation-name", "none");
    await page.screenshot({ path: testInfo.outputPath("visit-tutorial-landscape.png") });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(hand).toHaveCSS("animation-name", "clubhouse-demo-drag");
    await look.getByRole("button", { name: "시작" }).tap();
    const skipGuide = page.getByRole("button", { name: "안내 건너뛰기" });
    await expect(skipGuide).toBeInViewport({ ratio: 1 });
    await expectMobileClubhouseAction(skipGuide);
    await skipGuide.tap();
    await expect(menu).toBeVisible();
    await expect(visit).toBeHidden();
    await expect(clubhouse).not.toHaveAttribute("data-clubhouse-rotated", "true");
    await menu.tap();
    await page.getByRole("button", { name: "화면과 소리" }).tap();
    await expect(thirdPerson).toHaveAttribute("aria-pressed", "true", { timeout: 90_000 });
    const design = page.getByRole("combobox", { name: "조작 화면 디자인" });
    await expect(design).toBeInViewport({ ratio: 1 });
    await design.selectOption("a");
    await expect(clubhouse).toHaveAttribute("data-hud-layout", "a");
    await design.selectOption("e");
    await expect(clubhouse).toHaveAttribute("data-hud-layout", "e");
    await firstPerson.tap();
    await expect(firstPerson).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("dialog", { name: "화면과 소리" }).getByRole("button", { name: "닫기" }).tap();

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(clubhouse).toHaveAttribute("data-clubhouse-rotated", "true");
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(clubhouse).not.toHaveAttribute("data-clubhouse-rotated", "true");
    const canvas = clubhouse.locator(".room-canvas canvas");
    await expect.poll(() => canvas.evaluate(element => element.width / element.height)).toBeCloseTo(844 / 390, 2);
    await menu.tap();
    await page.getByRole("button", { name: "화면과 소리" }).tap();
    await expect(firstPerson).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("dialog", { name: "화면과 소리" }).getByRole("button", { name: "닫기" }).tap();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(clubhouse).toHaveAttribute("data-clubhouse-rotated", "true");
    await menu.tap();
    await page.getByRole("button", { name: "아지트 나가기" }).tap();
    await expectMobilePanelActions(page.getByRole("dialog", { name: "아지트에서 나갈까요?" }));
    await page.getByRole("button", { name: "나가기", exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrollBeforeRotation);
    await visit.tap();
    await expect(menu).toBeVisible();
    await expect(rotationHint).toBeVisible();
    await expect(rotationHint).toHaveCount(0);
    await menu.tap();
    await page.getByRole("button", { name: "아지트 나가기" }).tap();
    await page.getByRole("button", { name: "나가기", exact: true }).click();
    await page.setViewportSize({ width: 750, height: 292 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(visit).toBeInViewport({ ratio: 1 });
    await expect(menu).toBeHidden();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 72));
    const detailScroll = await page.evaluate(() => window.scrollY);
    await visit.tap();
    await expect(clubhouse).toHaveAttribute("data-clubhouse-rotated", "true");
    await expect(menu).toBeVisible();
    await expect(clubhouse).toHaveCSS("touch-action", "none");
    await page.setViewportSize({ width: 844, height: 280 });
    await expect(clubhouse).not.toHaveAttribute("data-clubhouse-rotated", "true");
    await expect(page.getByText(/위로 쓸어/)).toHaveCount(0);
    for (const root of ["html", "body"]) {
      await expect(page.locator(root)).toHaveCSS("overflow-y", "hidden");
      await expect(page.locator(root)).toHaveCSS("overscroll-behavior-y", "none");
    }
    await expect(clubhouse).toHaveCSS("height", "280px");

    // Landscape Safari reserves both sides, but the camera only covers the middle of one.
    const phone = await page.context().newCDPSession(page);
    await phone.send("Emulation.setSafeAreaInsetsOverride", { insets: { left: 61, right: 61, bottom: 21 } });
    await expect(clubhouse).toHaveAttribute("data-iphone-top", "left");
    expect((await menu.boundingBox()).x).toBeGreaterThanOrEqual(61);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(clubhouse).toHaveCSS("height", "390px");
    expect((await menu.boundingBox()).x).toBeLessThanOrEqual(14);
    const jump = await page.getByRole("button", { name: "점프", exact: true }).boundingBox();
    expect(844 - jump.x - jump.width).toBeLessThanOrEqual(20);
    await phone.send("Emulation.setSafeAreaInsetsOverride", { insets: {} });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(clubhouse).toHaveAttribute("data-clubhouse-rotated", "true");
    await menu.tap();
    await page.getByRole("button", { name: "아지트 나가기" }).tap();
    await page.getByRole("button", { name: "나가기", exact: true }).click();
    await expect(page.locator("html")).not.toHaveCSS("overflow-y", "hidden");
    await expect(page.locator("body")).not.toHaveCSS("overflow-y", "hidden");
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(detailScroll);

    await page.goto(`/groups/${group.id}/space`);
    await expect(clubhouse).toHaveAttribute("data-clubhouse-rotated", "true");
    await expect(menu).toBeVisible({ timeout: 90_000 });
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});
