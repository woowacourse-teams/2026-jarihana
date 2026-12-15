import { fireEvent, render, screen, within } from "@testing-library/react";
import ClubhousePlayHud from "./ClubhousePlayHud.jsx";

function setup() {
  const controller = { toggleCamera: jest.fn(), toggleMicrophone: jest.fn(), toggleAudio: jest.fn(),
    retryBlockedAudio: jest.fn(), clearError: jest.fn(), toggleEchoCancellation: jest.fn() };
  const media = { enabled: true, camera: false, microphone: false, echoCancellation: true };
  const hud = (state, view = "firstPerson") => <ClubhousePlayHud view={view} nearby={{ controller, media: { ...media, ...state } }} />;
  const { rerender } = render(hud());
  return { controller, update: (state, view) => rerender(hud(state, view)) };
}

const button = name => screen.getByRole("button", { name });

test("call settings show the echo preference, pending and failure states without starting capture", () => {
  const { controller, update } = setup();
  const settings = button("통화 설정");
  expect(settings).toHaveAttribute("data-ph-capture-attribute-action", "space_nearby_settings_open");
  fireEvent.click(settings);
  const dialog = within(screen.getByRole("dialog", { name: "통화 설정" }));
  const echo = dialog.getByRole("switch", { name: "에코 제거", checked: true });
  expect(echo).toHaveAttribute("data-ph-capture-attribute-action", "space_nearby_echo_toggle");
  expect(dialog.getByRole("button", { name: "닫기" })).toHaveAttribute("data-ph-capture-attribute-action", "space_nearby_settings_close");
  fireEvent.click(echo);
  expect(controller.toggleEchoCancellation).toHaveBeenCalledTimes(1);
  expect(controller.toggleMicrophone).not.toHaveBeenCalled();
  update({ microphone: true, echoPending: true });
  expect(echo).toBeDisabled();
  update({ microphone: true, echoCancellation: false, echoError: "다시 시도해 주세요." });
  expect(echo).toHaveAttribute("aria-checked", "false");
  expect(dialog.getByRole("alert")).toHaveTextContent("다시 시도해 주세요.");
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("a location pause explains automatic recovery and still lets the user stop an active device", () => {
  const { update, controller } = setup();
  update({ paused: true, camera: true });
  expect(screen.getByText(/확인되면 자동으로 이어져요/)).toBeInTheDocument();
  expect(button("마이크 켜기")).toBeDisabled();
  fireEvent.click(button("웹캠 끄기"));
  expect(controller.toggleCamera).toHaveBeenCalledTimes(1);
  update({ paused: false });
  expect(button("마이크 켜기")).toBeEnabled();
  expect(screen.queryByText(/확인되면 자동으로 이어져요/)).toBeNull();
});

test("visitors see who can hear and see them before starting a device and can cancel without capture", () => {
  const { controller, update } = setup();
  const webcam = button("웹캠 켜기");
  expect(webcam).toHaveAttribute("data-ph-capture-attribute-action", "space_webcam_toggle");
  expect(button("마이크 켜기")).toHaveAttribute("data-ph-capture-attribute-action", "space_microphone_toggle");
  fireEvent.click(webcam);
  expect(screen.getByRole("dialog")).toHaveTextContent("가까이 오는 게스트");
  expect(screen.getByRole("dialog")).toHaveTextContent("수신 권한이 남아요");
  expect(controller.toggleCamera).not.toHaveBeenCalled();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(button("마이크 켜기"));
  const confirm = within(screen.getByRole("dialog")).getByRole("button", { name: "마이크 켜기" });
  expect(confirm).toHaveAttribute("data-ph-capture-attribute-action", "space_nearby_notice_confirm");
  fireEvent.click(confirm);
  expect(controller.toggleMicrophone).toHaveBeenCalledTimes(1);
  update({ microphonePending: true });
  fireEvent.click(button("마이크 요청 취소"));
  expect(controller.toggleMicrophone).toHaveBeenCalledTimes(2);
  fireEvent.click(button("웹캠 켜기"));
  expect(controller.toggleCamera).toHaveBeenCalledTimes(1);
  update({ enabled: false });
  expect(screen.queryByRole("group", { name: "주변 사람과 대화" })).toBeNull();
});

test("the same muted preview is reused in first person, and listening or dismissing errors leaves devices unchanged", () => {
  const { controller, update } = setup();
  const localVideo = document.createElement("video");
  localVideo.muted = true;
  const state = { camera: true, localVideo, audioBlocked: true, error: "장치를 확인하세요" };
  update(state);
  expect(screen.getByRole("img", { name: "내 웹캠 미리보기" })).toContainElement(localVideo);
  expect(button("웹캠 끄기")).toHaveAttribute("aria-pressed", "true");
  const listen = button("주변 소리 듣기");
  expect(listen).toHaveAttribute("data-ph-capture-attribute-action", "space_nearby_audio_toggle");
  fireEvent.click(listen);
  fireEvent.click(button("대화 오류 닫기"));
  expect(controller.toggleAudio).toHaveBeenCalledTimes(1);
  expect(controller.clearError).toHaveBeenCalledTimes(1);
  expect(controller.toggleCamera).not.toHaveBeenCalled();
  expect(controller.toggleMicrophone).not.toHaveBeenCalled();
  update(state, "thirdPerson");
  expect(localVideo).not.toBeInTheDocument();
  fireEvent.click(button("웹캠 끄기"));
  expect(controller.toggleCamera).toHaveBeenCalledTimes(1);
});

test("clicks and movement keys retry blocked audio without overriding the listening button or mute", () => {
  const { controller, update } = setup();
  update({ audioBlocked: true });
  fireEvent.keyDown(document.body, { key: "w" });
  fireEvent.click(document.body);
  fireEvent.keyDown(document.body, { key: "w", repeat: true });
  fireEvent.click(button("주변 소리 듣기"));
  expect(controller.retryBlockedAudio).toHaveBeenCalledTimes(2);
  expect(controller.toggleAudio).toHaveBeenCalledTimes(1);
  update({ audioBlocked: true, audioMuted: true });
  fireEvent.click(document.body);
  update({ audioBlocked: false });
  fireEvent.keyDown(document.body, { key: "w" });
  expect(controller.retryBlockedAudio).toHaveBeenCalledTimes(2);
});
