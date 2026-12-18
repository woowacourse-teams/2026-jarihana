import { act, fireEvent, render, screen } from "@testing-library/react";
import { ChristmasActivities, useChristmasActivities } from "./ChristmasActivities.jsx";

function Hunt({ submit }) {
  const event = { state: { myGiftIds: [], ornaments: [] }, submit };
  const activities = useChristmasActivities(event, { active: true, confirmGift: true, giftCount: 3 });
  return <>
    <button onClick={() => activities.interact("gift", "gift-2")}>선물 찾기</button>
    <output>{activities.localDiscoveryId}</output>
    <ChristmasActivities event={event} activities={activities} configuration={{ gifts: [] }} />
  </>;
}

const click = name => fireEvent.click(screen.getByRole("button", { name }));

test("gift confirmation can be dismissed without submitting, then reflects only the resolved discovery", async () => {
  let finish;
  const submit = jest.fn(() => new Promise(resolve => { finish = resolve; }));
  render(<Hunt submit={submit} />);
  click("선물 찾기");
  expect(screen.getByRole("dialog", { name: "선물이 도착했어요" })).toBeVisible();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(submit).not.toHaveBeenCalled();
  click("선물 찾기");
  click("상자 열기");
  expect(submit).toHaveBeenCalledWith({ type: "FIND_GIFT", targetId: "gift-2" });
  expect(screen.getByRole("button", { name: /여는 중/ })).toBeDisabled();
  await act(async () => finish({ outcome: "GIFT_FOUND", state: { myGiftIds: ["gift-1", "gift-2"] } }));
  expect(screen.getByRole("dialog", { name: "선물을 열었어요" })).toHaveTextContent("2/3");
  expect(screen.getByText("gift-2")).toBeVisible();
  click("확인");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(submit).toHaveBeenCalledTimes(1);
});

test("gift errors allow retry and an already claimed box grants no local discovery", async () => {
  const submit = jest.fn().mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ outcome: "GIFT_ALREADY_FOUND" });
  render(<Hunt submit={submit} />);
  click("선물 찾기");
  click("상자 열기");
  expect(await screen.findByRole("alert")).toHaveTextContent("기록하지 못했어요");
  click("다시 시도");
  expect(await screen.findByText("이미 열린 선물 상자예요.")).toBeVisible();
  expect(screen.queryByText("gift-2")).toBeNull();
  expect(submit).toHaveBeenCalledTimes(2);
});
