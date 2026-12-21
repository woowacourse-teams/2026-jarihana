import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { ChatToolsToggle, NearbyMediaControls } from "./NearbyMediaControls.jsx";

function setup(docked = false) {
  const controller = { toggleCamera: jest.fn(), toggleMicrophone: jest.fn(), toggleAudio: jest.fn(),
    retryBlockedAudio: jest.fn(), clearError: jest.fn(), toggleEchoCancellation: jest.fn(), setMicrophoneVolume: jest.fn(), setConversationVolume: jest.fn() };
  const media = { enabled: true, camera: false, microphone: false, echoCancellation: true, microphoneGainAvailable: true };
  function Harness({ state, view, disabled }) {
    const [dialog, setDialog] = useState(null);
    const currentMedia = { ...media, ...state };
    return currentMedia.enabled && <>
      <button type="button" data-ph-capture-attribute-action="space_nearby_settings_open"
        onClick={() => setDialog("callSettings")}>통화 설정</button>
      <NearbyMediaControls docked={docked} controller={controller} media={currentMedia} dialog={dialog}
        firstPerson={view === "firstPerson"} onDialogChange={setDialog} disabled={disabled} />
    </>;
  }
  const hud = (state, view = "firstPerson", disabled = false) => <Harness state={state} view={view} disabled={disabled} />;
  const { rerender } = render(hud());
  return { controller, update: (state, view, disabled) => rerender(hud(state, view, disabled)) };
}

const button = name => screen.getByRole("button", { name });

test("the folded handle shows available tools without starting either device", () => {
  const onClick = jest.fn();
  const { rerender } = render(<ChatToolsToggle open={false} hasChat media={{}} onClick={onClick} />);
  const handle = button("아지트 대화 도구 펼치기 · 마이크 꺼짐 · 웹캠 꺼짐");
  expect(handle).toHaveTextContent("");
  fireEvent.click(handle);
  expect(onClick).toHaveBeenCalledTimes(1);

  rerender(<ChatToolsToggle open={false} hasChat />);
  expect(handle).toHaveAccessibleName("아지트 대화 도구 펼치기");
  rerender(<ChatToolsToggle open={false} media={{ microphone: true, paused: true }} />);
  expect(handle).toHaveAccessibleName("아지트 대화 도구 펼치기 · 마이크 일시 중지 · 웹캠 꺼짐");
  expect(handle).toHaveTextContent("일시 중지");
});

test("collapsed tools identify live devices without stopping the preview or capture", () => {
  const localVideo = document.createElement("video");
  const media = { camera: true, localVideo, microphonePending: true };
  const controller = { toggleMicrophone: jest.fn(), toggleCamera: jest.fn() };
  const controls = open => <>
    <ChatToolsToggle media={media} open={open} />
    <NearbyMediaControls media={media} controller={controller} firstPerson docked collapsed={!open} />
  </>;
  const { rerender } = render(controls(true));
  expect(button("웹캠 끄기")).toBeVisible();
  rerender(controls(false));
  expect(button(/대화 도구 펼치기 · 마이크 연결 중 · 웹캠 켜짐/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "웹캠 끄기" })).toBeNull();
  expect(screen.getByRole("img", { name: "내 웹캠 미리보기" })).toContainElement(localVideo);
  rerender(controls(true));
  expect(button("마이크 요청 취소")).toBeVisible();
  expect(controller.toggleCamera).not.toHaveBeenCalled();
  expect(controller.toggleMicrophone).not.toHaveBeenCalled();
});

test("call settings show the echo preference, pending and failure states without starting capture", () => {
  const { controller, update } = setup();
  const settings = button("통화 설정");
  expect(screen.queryByRole("switch", { name: "주변 소리" })).toBeNull();
  fireEvent.click(settings);
  const dialog = within(screen.getByRole("dialog", { name: "통화 설정" }));
  const listen = dialog.getByRole("switch", { name: "주변 소리", checked: true });
  expect(listen).toHaveAttribute("data-ph-capture-attribute-action", "space_nearby_audio_toggle");
  fireEvent.click(listen);
  expect(controller.toggleAudio).toHaveBeenCalledTimes(1);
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
  expect(button("웹캠 끄기")).toHaveTextContent("일시 중지");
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
  webcam.focus();
  fireEvent.click(webcam);
  expect(screen.getByRole("dialog")).toHaveTextContent("가까이 오는 게스트");
  expect(screen.getByRole("dialog")).toHaveTextContent("수신 권한이 남아요");
  expect(controller.toggleCamera).not.toHaveBeenCalled();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(webcam).toHaveFocus();
  fireEvent.click(button("마이크 켜기"));
  const confirm = within(screen.getByRole("dialog")).getByRole("button", { name: "마이크 켜기" });
  expect(confirm).toHaveAttribute("data-ph-capture-attribute-action", "space_nearby_notice_confirm");
  fireEvent.click(confirm);
  expect(controller.toggleMicrophone).toHaveBeenCalledTimes(1);
  update({ microphonePending: true });
  const cancel = button("마이크 요청 취소");
  expect(cancel).toHaveAttribute("aria-busy", "true");
  expect(cancel).toHaveTextContent("마이크연결 중 · 취소");
  expect(cancel).toBeEnabled();
  fireEvent.click(cancel);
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

test("a retry calls only the unsuccessful device and never starts capture while the room is blocked", () => {
  const { controller, update } = setup();
  fireEvent.click(button("웹캠 켜기"));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "웹캠 켜기" }));
  const state = { error: "웹캠 권한을 허용해 주세요.", errorDevice: "camera", microphone: true };
  update(state);
  const notice = within(screen.getByRole("alert"));
  fireEvent.click(notice.getByRole("button", { name: "다시 시도" }));
  expect(controller.toggleCamera).toHaveBeenCalledTimes(2);
  expect(controller.toggleMicrophone).not.toHaveBeenCalled();
  update(state, "firstPerson", true);
  expect(screen.queryByRole("button", { name: "다시 시도" })).toBeNull();
});

test("a blocked webcam has a permission-specific heading and preserves the device error detail", () => {
  const controller = { clearError: jest.fn() };
  const media = { enabled: true, errorDevice: "camera", errorPermissionDenied: true, error: "사이트 설정에서 허용해 주세요." };
  const { rerender } = render(<NearbyMediaControls docked controller={controller} media={media} />);
  expect(screen.getByRole("alert")).toHaveTextContent("웹캠 권한이 차단됐어요");
  expect(screen.getByRole("alert")).toHaveTextContent(media.error);
  rerender(<NearbyMediaControls docked controller={controller} media={{ ...media, errorPermissionDenied: false }} />);
  expect(screen.getByRole("alert")).toHaveTextContent("웹캠을 켜지 못했어요");
  fireEvent.click(button("대화 오류 닫기"));
  expect(controller.clearError).toHaveBeenCalledTimes(1);
});

test("the dock reports actual device activation, cancellation and stopping without stale success on failure", () => {
  const { update } = setup(true);
  fireEvent.click(button("웹캠 켜기"));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "웹캠 켜기" }));
  update({ cameraPending: true });
  expect(screen.queryByText("웹캠 켜짐")).toBeNull();
  fireEvent.click(button("웹캠 요청 취소"));
  update({});
  expect(screen.getByRole("status")).toHaveTextContent("웹캠 연결을 취소했어요");
  fireEvent.click(button("마이크 켜기"));
  update({ microphonePending: true });
  expect(screen.queryByRole("status")).toBeNull();
  update({ microphone: true });
  expect(screen.getByRole("status")).toHaveTextContent("마이크 켜짐");
  fireEvent.click(button("마이크 끄기"));
  update({});
  expect(screen.getByRole("status")).toHaveTextContent("마이크 꺼짐");
  fireEvent.click(button("마이크 켜기"));
  update({ errorDevice: "microphone", error: "장치 설정을 확인하세요" });
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.getByRole("alert")).toHaveTextContent("장치 설정을 확인하세요");
  update({});
  expect(screen.queryByRole("status")).toBeNull();
});


test("the dock settings adjust separate input and listening levels without starting a device", () => {
  const { controller } = setup(true);
  fireEvent.click(screen.getByRole("button", { name: "대화 음량 설정" }));
  const dialog = within(screen.getByRole("dialog", { name: "통화 설정" }));
  fireEvent.change(dialog.getByRole("slider", { name: "마이크 음량" }), { target: { value: "35" } });
  fireEvent.change(dialog.getByRole("slider", { name: "대화 음량" }), { target: { value: "60" } });
  expect(controller.setMicrophoneVolume).toHaveBeenCalledWith(35);
  expect(controller.setConversationVolume).toHaveBeenCalledWith(60);
  expect(controller.toggleMicrophone).not.toHaveBeenCalled();
});
