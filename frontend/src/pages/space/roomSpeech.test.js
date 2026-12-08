import { speechSprite } from "./roomSpeech.js";

test("short speech fits its text and long Korean messages wrap without losing content", () => {
  const context = { measureText: (text) => ({ width: [...text].length * 30 }), roundRect() {},
    beginPath() {}, fill() {}, moveTo() {}, lineTo() {}, fillText: jest.fn() };
  const getContext = jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context);
  try {
    const short = speechSprite({ content: "안녕", memberName: "다람쥐" });
    expect(context.fillText.mock.calls.map(([text]) => text)).toEqual(["안녕"]);
    expect(short.scale.x).toBeCloseTo(88 / 260);
    expect(short.scale.y).toBeCloseTo(59 / 260);
    expect(short.center.y).toBe(0);
    context.fillText.mockClear();
    const text = "아지트에서".repeat(12);
    const long = speechSprite({ content: text });
    const lines = context.fillText.mock.calls.map(([line]) => line);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join("")).toBe(text);
    expect(long.scale.x).toBeLessThan(1.65);
    expect(long.scale.y).toBeGreaterThan(short.scale.y);
    for (const sprite of [short, long]) {
      sprite.material.map.dispose();
      sprite.material.dispose();
    }
  } finally {
    getContext.mockRestore();
  }
});
