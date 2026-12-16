import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RoomChat } from "./RoomChat.jsx";

function ChatVisit({ messages = [], sendChat }) {
  const [open, setOpen] = useState(false);
  return <div className="space-studio">
    <div tabIndex={-1} className="room-canvas" data-testid="room" />
    <RoomChat messages={messages} sendChat={sendChat} connected open={open}
      onOpen={() => setOpen(true)} onClose={() => setOpen(false)} />
  </div>;
}

test("조합을 마친 한글만 전송하고 거절된 메시지는 다시 입력할 수 있다", async () => {
  const user = userEvent.setup();
  const send = jest.fn().mockRejectedValueOnce(new Error("잠시 뒤 다시 보내 주세요.")).mockResolvedValueOnce({});
  render(<ChatVisit sendChat={send} />);
  const room = screen.getByTestId("room");
  room.focus();
  await user.keyboard("{Enter}");
  const input = screen.getByRole("textbox", { name: "아지트 대화 입력" });
  fireEvent.compositionStart(input);
  fireEvent.change(input, { target: { value: "안녕" } });
  await user.keyboard("{Enter}");
  expect(send).not.toHaveBeenCalled();
  fireEvent.compositionEnd(input);
  await user.keyboard("{Enter}");
  expect(await screen.findByRole("alert")).toHaveTextContent("잠시 뒤 다시 보내 주세요.");
  expect(input).toHaveValue("안녕");
  await user.keyboard("{Enter}");
  expect(send).toHaveBeenCalledTimes(2);
  expect(send).toHaveBeenLastCalledWith("안녕");
  expect(input).toHaveFocus();
  expect(input).toHaveValue("");
  await user.keyboard("{Enter}");
  expect(room).toHaveFocus();
  expect(send).toHaveBeenCalledTimes(2);
});

test("전송 버튼과 Enter로 연속 전송한 뒤 빈 입력에서 Enter로 이동에 복귀한다", async () => {
  const user = userEvent.setup();
  const send = jest.fn().mockResolvedValue({});
  render(<ChatVisit sendChat={send} />);
  await user.keyboard("{Enter}");
  const input = screen.getByRole("textbox");
  await user.type(input, "하나");
  await user.click(screen.getByRole("button", { name: "보내기" }));
  expect(input).toHaveFocus();
  await user.keyboard("둘{Enter}");
  expect(input).toHaveValue("");
  expect(input).toHaveFocus();
  fireEvent.keyDown(input, { key: "Enter", repeat: true });
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  expect(input).toHaveFocus();
  await user.keyboard("  {Enter}");
  expect(screen.getByTestId("room")).toHaveFocus();
  expect(send.mock.calls).toEqual([["하나"], ["둘"]]);
});

test("평소에는 최근 세 건을 보여주고 입력란을 열면 이번 입장의 모든 대화를 보여준다", async () => {
  const user = userEvent.setup();
  const messages = [1, 2, 3, 4].map((id) => ({ messageId: String(id), displayName: "하나", text: `메시지 ${id}` }));
  render(<ChatVisit messages={messages} sendChat={jest.fn()} />);
  const log = screen.getByRole("log");
  expect(log).not.toHaveTextContent("메시지 1");
  await user.click(screen.getByRole("button", { name: /아지트 대화/ }));
  for (const message of messages) expect(log).toHaveTextContent(message.text);
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(log).toHaveTextContent("메시지 4");
});
