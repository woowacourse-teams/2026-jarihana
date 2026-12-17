import { expect, test } from "playwright/test";
import { group, installApiFixture } from "./api-fixture.js";

for (const viewport of [{ width: 1280, height: 780 }, { width: 390, height: 844 }]) {
  test(`keeps the group song playing without a floating thumbnail at ${viewport.width}px`, async ({ page }) => {
    test.setTimeout(75_000);
    await page.setViewportSize(viewport);
    await page.addInitScript(() => {
      window.YT = { Player: function (target, { events }) {
        const frame = document.createElement("iframe");
        frame.title = "테스트 음악";
        target.replaceWith(frame);
        let position = 0;
        const player = {
          getPlaylist: () => [], getDuration: () => 120, getCurrentTime: () => position,
          getPlayerState: () => frame.dataset.playing === "true" ? 1 : 2,
          seekTo: (seconds) => { position = seconds; },
          setVolume: () => {}, mute: () => {}, unMute: () => {},
          playVideo: () => { frame.dataset.playing = "true"; },
          pauseVideo: () => { frame.dataset.playing = "false"; },
          destroy: () => frame.remove()
        };
        queueMicrotask(() => events.onReady({ target: player }));
        return player;
      } };
    });
    await installApiFixture(page);
    await page.route(`**/api/groups/${group.id}/music`, route => {
      const now = new Date().toISOString();
      return route.fulfill({ json: { success: true, error: null, data: {
        music: { enabled: true, autoplay: true, title: "스크롤 테스트", url: "https://youtu.be/abcdefghijk" },
        revision: 1, canEdit: true, canAdd: true, updatedAt: null, serverTime: now,
        playback: { state: "PLAYING", playlistIndex: 0, positionSeconds: 0, anchorTime: now, revision: 1 }
      } } });
    });
    await page.goto(`/groups/${group.id}`);
    const musicSlot = page.locator(".group-music__hero-slot");
    const tabList = page.getByRole("tablist", { name: "콘텐츠 보기" });
    const portal = page.locator(".group-music__header-slot[data-music-hero]");
    const frame = page.getByTitle("테스트 음악");
    const panel = portal.locator(".group-music");
    await expect(frame).toHaveAttribute("data-playing", "true");
    await expect(page.locator(".group-clubhouse__hero-actions > .group-music__hero-slot")).toBeVisible();
    await expect(page.locator(".group-detail-web .group-music__hero-slot")).toHaveCount(0);
    await frame.evaluate(node => { node.dataset.beforeScroll = "true"; });
    await tabList.getByRole("tab", { name: "활동 기록" }).click();
    await expect(musicSlot).toBeVisible();
    await expect(frame).toHaveAttribute("data-before-scroll", "true");
    await tabList.getByRole("tab", { name: "소개" }).click();
    await expect(frame).toHaveAttribute("data-playing", "true");
    await expect.poll(() => page.evaluate(() => {
      const image = document.querySelector(".group-music__hero-art")?.getBoundingClientRect();
      const video = document.querySelector(".group-music--compact iframe")?.getBoundingClientRect();
      return video && image ? [Math.round(video.x - image.x), Math.round(video.y - image.y)] : null;
    })).toEqual([0, 0]);
    await page.evaluate(() => {
      const spacer = document.createElement("div");
      spacer.style.height = "100vh";
      document.querySelector("main").appendChild(spacer);
      window.scrollTo({ top: 900, behavior: "instant" });
    });
    await expect(portal).toHaveAttribute("data-music-hero-offscreen", "");
    await expect(panel).toHaveCSS("clip-path", "inset(100%)");
    await expect(frame).not.toBeInViewport();
    await expect(frame).toHaveAttribute("data-playing", "true");
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await expect(frame).toBeInViewport();
    const open = musicSlot.getByRole("button", { name: /대기열 열기/ });
    await expect(musicSlot.locator(".group-music__mini--header")).toHaveCSS("background-color", "rgb(11, 13, 13)");
    await expect(musicSlot.locator(".group-music__mini--header")).toHaveCSS("border-top-width", "0px");
    await expect(open).toHaveCSS("color", "rgb(244, 247, 246)");
    await open.hover();
    await expect(open).toHaveCSS("background-color", "rgb(34, 42, 41)");
    await open.click();
    await expect(panel).toHaveClass(/group-music--expanded/);
    await expect(panel).toHaveCSS("background-color", "rgb(11, 13, 13)");
    await expect(panel).toHaveCSS("border-top-width", "0px");
    await panel.getByRole("button", { name: "곡 추가" }).click();
    await panel.getByRole("textbox", { name: "유튜브 링크" }).fill("https://youtu.be/lmnopqrstuv");
    await page.evaluate(() => window.scrollTo({ top: 900, behavior: "instant" }));
    await expect(portal).toHaveAttribute("data-music-hero-offscreen", "");
    await expect(panel).toHaveCSS("visibility", "hidden");
    await expect(panel).toHaveCSS("clip-path", "inset(100%)");
    await expect(frame).not.toBeVisible();
    await expect(frame).toHaveAttribute("data-playing", "true");
    await expect(frame).toHaveAttribute("data-before-scroll", "true");

    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await expect(portal).not.toHaveAttribute("data-music-hero-offscreen", "");
    await expect(panel.getByRole("textbox", { name: "유튜브 링크" })).toHaveValue("https://youtu.be/lmnopqrstuv");
    await panel.getByRole("button", { name: "음악 패널 접기" }).click();
    await expect(frame).toBeInViewport();
    await expect(frame).toHaveAttribute("data-before-scroll", "true");
    await expect(frame).toHaveAttribute("data-playing", "true");
  });
}

test("supported browsers keep the live thumbnail attached without scroll event callbacks", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => {
    window.addEventListener("scroll", event => event.stopImmediatePropagation(), true);
  });
  await installApiFixture(page);
  await page.route(`**/api/groups/${group.id}/music`, route => {
    const now = new Date().toISOString();
    return route.fulfill({ json: { success: true, error: null, data: {
      music: { enabled: true, autoplay: false, title: "스크롤 위치 테스트", url: "https://youtu.be/abcdefghijk" },
      revision: 1, canEdit: true, canAdd: true, updatedAt: null, serverTime: now,
      playback: { state: "PAUSED", playlistIndex: 0, positionSeconds: 0, anchorTime: now, revision: 1 }
    } } });
  });
  await page.route("https://www.youtube.com/**", route => route.abort());
  await page.goto(`/groups/${group.id}`);
  test.skip(!await page.evaluate(() => CSS.supports("top", "anchor(top)")), "native anchor positioning is unavailable");
  const artwork = page.locator(".group-music__hero-art");
  const frameBox = page.locator(".group-music--compact");
  await expect(page.locator('.group-clubhouse__scene [data-canvas-status="ready"]')).toHaveCount(1, { timeout: 20_000 });
  await expect(artwork).toBeVisible();
  await expect(frameBox).toBeVisible();
  const position = () => page.evaluate(() => {
    const bounds = document.querySelector(".group-music__hero-art").getBoundingClientRect();
    const player = document.querySelector(".group-music--compact").getBoundingClientRect();
    return [Math.round(player.x - bounds.x), Math.round(player.y - bounds.y)];
  });
  await expect.poll(position).toEqual([0, 0]);
  await page.evaluate(() => {
    const spacer = document.createElement("div");
    spacer.style.height = "100vh";
    document.querySelector("main").appendChild(spacer);
  });
  for (const top of [70, 130, 40, 0]) {
    await page.evaluate(y => {
      window.scrollTo({ top: y, behavior: "instant" });
      return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, top);
    await expect.poll(position, { timeout: 1000 }).toEqual([0, 0]);
  }
});
