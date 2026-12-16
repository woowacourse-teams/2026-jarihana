import { expect, test } from "playwright/test";
import { group, installApiFixture, leader } from "./api-fixture.js";

test("아지트 대화를 Enter로 주고받고 새로고침한 참가자만 빈 내역으로 돌아온다", async ({ browser, page }) => {
  test.setTimeout(150_000);
  const guest = await browser.newPage({ baseURL: test.info().project.use.baseURL,
    isMobile: true, hasTouch: true, viewport: { width: 844, height: 390 } });
  const peers = new Map();
  let waitForAck;
  let generation = 0;
  let sequence = 0;
  async function enter(tab, member) {
    const fixture = await installApiFixture(tab);
    fixture.activeMember = member;
    // WebGL uses a canvas texture for speech. Observe its text separately from the DOM chat log.
    await tab.addInitScript(() => {
      sessionStorage.setItem("clubhouse-control-guide-seen", "true");
      window.drawnRoomSpeech = [];
      const draw = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
        if (text === "안녕하세요") window.drawnRoomSpeech.push(text);
        return draw.call(this, text, ...args);
      };
    });
    await tab.route("**/space/join-token", (route) => route.fulfill({ json: { success: true, error: null,
      data: { token: "room-ticket", websocketUrl: "ws://127.0.0.1:4174/ws/realtime", expiresAt: Date.now() + 60000 } } }));
    await tab.routeWebSocket("**/ws/realtime", (socket) => {
      const selfId = String(member.id);
      const context = { protocolVersion: 1, roomId: String(group.id), roomEpoch: "visit", connectionGeneration: String(++generation),
        layoutRevision: 0, controlSeq: 1, frameSeq: 0 };
      function send(message) { socket.send(JSON.stringify({ ...context, serverTime: Date.now(), ...message })); }
      socket.onClose(() => { if (peers.get(selfId) === send) peers.delete(selfId); });
      socket.onMessage(async (wire) => {
        const message = JSON.parse(wire);
        if (message.type === "AUTH_JOIN") {
          expect(message.roomChat).toBe(true);
          peers.set(selfId, send);
          const participants = [leader, { id: 2, crewName: "하나" }].map((actor) => ({
            memberId: String(actor.id), displayName: actor.crewName, avatarColor: "#445566",
            position: { x: actor.id, y: 0, z: 0 }, yaw: 0, locomotion: "idle",
            seat: null, heldItemId: null, pose: "standing", emote: null
          }));
          send({ type: "ROOM_SNAPSHOT", selfId, roomChat: true, participants, items: [], assets: {} });
        } else if (message.type === "CHAT_SEND") {
          const chat = { type: "ROOM_CHAT", senderId: selfId, displayName: member.crewName,
            text: message.payload.text, messageId: String(++sequence) };
          if (waitForAck) await waitForAck.promise;
          for (const [id, receive] of peers) receive(id === selfId ? { ...chat, commandId: message.commandId } : chat);
        } else if (message.type === "PING") send({ type: "PONG" });
      });
    });
    await tab.goto(`/groups/${group.id}/space`);
    await expect(tab.getByRole("button", { name: /아지트 대화/ })).toBeVisible({ timeout: 60000 });
    await expect(tab.locator(".group-clubhouse .room-canvas")).toHaveAttribute("data-canvas-status", "ready", { timeout: 60000 });
  }
  const chatLog = (tab) => tab.getByRole("log", { name: "아지트 대화 내역" });
  async function say(tab, text) {
    const canvas = tab.locator(".group-clubhouse .room-canvas");
    await canvas.focus();
    await tab.keyboard.press("Enter");
    const input = tab.getByRole("textbox", { name: "아지트 대화 입력" });
    await expect(input).toBeFocused();
    await input.fill(text);
    await input.press("Enter");
    await expect(input).toHaveValue("");
    await expect(input).toBeFocused();
    await input.press("Enter");
    await expect(input).toBeHidden();
    await expect(canvas).toBeFocused();
    await expect(chatLog(tab)).toContainText(text);
    const recent = chatLog(tab).locator("p").last();
    await expect(recent).toBeInViewport({ ratio: 1 });
    const bounds = await recent.boundingBox();
    expect(bounds.x + bounds.width).toBeLessThan(tab.viewportSize().width / 2);
  }
  try {
    await enter(page, leader);
    await say(page, "먼저 도착했어요");
    await enter(guest, { ...leader, id: 2, crewName: "하나" });
    await expect(chatLog(guest)).toBeEmpty();
    await say(guest, "안녕하세요");
    await expect(chatLog(page)).toContainText("하나 안녕하세요");
    const toolsGroup = guest.getByRole("group", { name: "아지트 도구" });
    const dock = await toolsGroup.boundingBox();
    expect(dock.x + dock.width / 2).toBeCloseTo(guest.viewportSize().width / 2, 0);
    expect(dock.y + dock.height).toBeCloseTo(guest.viewportSize().height, 0);
    expect(dock.height).toBeLessThanOrEqual(32);
    expect(dock.width).toBeLessThanOrEqual(72);
    const line = await chatLog(guest).locator("p").last().boundingBox();
    const point = { x: line.x + line.width / 2, y: line.y + line.height / 2, id: 1 };
    const touch = await guest.context().newCDPSession(guest);
    const stick = guest.getByRole("button", { name: "이동 조이스틱" });
    const base = stick.locator(".clubhouse-walk-joystick__base");
    await expect(base).toHaveCSS("opacity", "0");
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...point, y: point.y - 35 }] });
    await expect(stick).toHaveAttribute("data-active", "");
    await expect(base).toHaveCSS("opacity", "1");
    await expect(stick).toHaveAttribute("data-running", "");
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(base).toHaveCSS("opacity", "0");
    await expect(guest.getByRole("textbox", { name: "아지트 대화 입력" })).toBeHidden();
    await expect.poll(() => page.evaluate(() => window.drawnRoomSpeech)).toContain("안녕하세요");
    const lastMessage = chatLog(page).locator("p").last();
    const hint = page.getByRole("button", { name: "아지트 대화 열기" });
    await expect(hint).toBeHidden();
    await page.getByRole("button", { name: /대화 도구 펼치기/ }).click();
    await expect(hint).toHaveAttribute("aria-keyshortcuts", "Enter");
    await hint.click();
    const input = page.getByRole("textbox", { name: "아지트 대화 입력" });
    await expect(input).toBeFocused();
    await expect(input).toHaveCSS("background-color", "rgb(40, 75, 70)");
    await expect(input).toHaveCSS("color", "rgb(253, 242, 214)");
    await expect(lastMessage).toBeInViewport();
    await input.press("Escape");
    await expect(chatLog(page)).toContainText("먼저 도착했어요");
    await page.reload();
    await expect(page.getByRole("button", { name: /아지트 대화/ })).toBeVisible({ timeout: 60000 });
    await expect(chatLog(page)).toBeEmpty();
    await expect(chatLog(guest)).toContainText("안녕하세요");
    await say(page, "다시 왔어요");
    await expect(chatLog(guest)).toContainText("자리 다시 왔어요");

    const tools = guest.getByRole("button", { name: /대화 도구 (펼치기|접기)/ });
    await expect(tools).toHaveAttribute("aria-expanded", "false");
    // The home indicator adds space below the folded handle, never inside it.
    await touch.send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom: 21 } });
    const aboveHome = await toolsGroup.boundingBox();
    expect(aboveHome.height).toBeLessThanOrEqual(32);
    expect(aboveHome.y + aboveHome.height).toBeCloseTo(guest.viewportSize().height - 21);
    const hit = await tools.boundingBox();
    expect(hit.height).toBeGreaterThanOrEqual(44);
    // The tap target extends above the visible handle.
    await tools.tap({ position: { x: hit.width / 2, y: 4 } });
    await expect(tools).toHaveAttribute("aria-expanded", "true");
    await touch.send("Emulation.setSafeAreaInsetsOverride", { insets: {} });
    await expect(guest.getByRole("button", { name: "인사", exact: true })).toBeVisible();
    const composer = guest.getByRole("textbox", { name: "아지트 대화 입력" });
    for (const [width, height, available] of [[844, 390, 152], [390, 844, 398]]) {
      await guest.setViewportSize({ width, height });
      await guest.getByRole("button", { name: "아지트 대화 열기" }).tap();
      await expect(composer).toBeFocused();
      // Emulate the visual viewport shrinking and panning above a software keyboard.
      await guest.evaluate((height) => {
        Object.defineProperties(window.visualViewport, {
          height: { configurable: true, value: height },
          offsetTop: { configurable: true, value: 18 }
        });
        window.visualViewport.dispatchEvent(new Event("resize"));
      }, available);
      const bounds = await composer.boundingBox();
      expect(bounds.width).toBeGreaterThan(200);
      expect(bounds.height).toBeGreaterThanOrEqual(44);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(available + 18);
      expect(bounds.y + bounds.height).toBeGreaterThan(available - 10);
      await expect(chatLog(guest).locator("p").last()).toBeInViewport();
      waitForAck = Promise.withResolvers();
      await composer.fill("모바일에서 보내기");
      await guest.getByRole("button", { name: "보내기", exact: true }).tap();
      await expect(composer).toHaveValue("");
      await expect(composer).toBeFocused();
      await composer.fill("다음 문장");
      waitForAck.resolve();
      await expect(chatLog(guest).locator("p").last()).toContainText("모바일에서 보내기");
      await expect(composer).toHaveValue("다음 문장");
      await composer.clear();
      await guest.getByRole("button", { name: "아지트 대화 접기" }).tap();
      await expect(stick).toBeVisible();
      await guest.evaluate(() => {
        delete window.visualViewport.height;
        delete window.visualViewport.offsetTop;
      });
    }
    await tools.tap();
    await expect(guest.getByRole("button", { name: "아지트 대화 열기" })).toBeHidden();
    await expect(chatLog(guest)).toContainText("모바일에서 보내기");
  } finally {
    await guest.close();
  }
});
