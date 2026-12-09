import { fireEvent, render, screen } from "@testing-library/react";
import { ChristmasStatusBoard } from "./ChristmasStatusBoard.jsx";

test("shows only hints for undiscovered gifts and explains when none are left", () => {
  const configuration = {
    gifts: Array.from({ length: 20 }, (_, index) => ({ id: `gift-${index + 1}` })),
    wantedSnowmen: []
  };
  configuration.gifts[0].hint = "첫 갈림길";
  configuration.gifts[2].hint = "능선 옆";
  const props = { configuration, initialTab: "gifts", memberId: 1, onClose: jest.fn() };
  const event = (myGiftIds) => ({ state: { myGiftIds, giftRanking: [] } });
  const { rerender } = render(<ChristmasStatusBoard {...props} event={event(["gift-1"])} />);

  fireEvent.click(screen.getByRole("button", { name: "선물 힌트 보기" }));
  expect(screen.getByText("능선 옆")).toBeVisible();
  rerender(<ChristmasStatusBoard {...props} event={event(["gift-1", "gift-3"])} />);
  expect(screen.getByText("남은 선물 상자에는 공개된 힌트가 없어요.")).toBeVisible();
  expect(screen.getByText("내 기록 2 / 20")).toBeVisible();
});
