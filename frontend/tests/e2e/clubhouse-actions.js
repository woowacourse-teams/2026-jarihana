import { expect } from "playwright/test";

export async function expectMobileClubhouseAction(button) {
  // Measure the button before the portrait view rotates its coordinate system.
  const size = await button.evaluate(element => {
    const style = getComputedStyle(element);
    return {
      width: element.offsetWidth,
      height: element.offsetHeight,
      face: element.offsetHeight - parseFloat(style.borderTopWidth) - parseFloat(style.borderBottomWidth),
      clip: style.backgroundClip,
      font: style.fontSize,
      padding: [style.paddingLeft, style.paddingRight]
    };
  });
  expect(size.width).toBeGreaterThanOrEqual(44);
  expect(size).toMatchObject({
    height: 44, face: 34, clip: "padding-box", font: "12px", padding: ["10px", "10px"]
  });
}
