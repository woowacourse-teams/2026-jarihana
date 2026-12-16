import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, CircleAlert, CircleCheck, Headphones, HeadphoneOff, LoaderCircle, MessageCircleMore, Mic, MicOff, Video, VideoOff, X } from "lucide-react";
import { createPortal } from "react-dom";
import { Modal } from "../../shared/ui/index.js";
import { ClubhouseConfirm, MenuSwitch } from "./ClubhouseMenu.jsx";
import { ClubhouseNotice } from "./ClubhouseNotice.jsx";

const devices = [
  { id: "microphone", label: "마이크", action: "space_microphone_toggle", onIcon: Mic, offIcon: MicOff },
  { id: "camera", label: "웹캠", action: "space_webcam_toggle", onIcon: Video, offIcon: VideoOff }
];

export function ChatToolsToggle({ open, hasChat, media, onClick }) {
  const indicators = !open && media ? devices : [];
  const action = open ? "아지트 대화 도구 접기" : "아지트 대화 도구 펼치기";
  const status = indicators.map(({ id, label }) => `${label} ${deviceStatus(media, id)}`);
  const title = [action, ...status].join(" · ");
  return <button type="button" className="clubhouse-chat-toggle" aria-expanded={open}
    aria-label={title} title={title} data-ph-capture-attribute-action="space_chat_tools_toggle" onClick={onClick}>
    {open ? <ChevronDown aria-hidden="true" /> : <>
      {hasChat && <MessageCircleMore aria-hidden="true" />}
      {indicators.map(({ id, onIcon: On, offIcon: Off }) => media[id] || media[id + "Pending"]
        ? <span key={id} aria-hidden="true"><On />{deviceStatus(media, id)}</span>
        : <Off key={id} className="clubhouse-device-off" aria-hidden="true" />)}
      <ChevronUp aria-hidden="true" />
    </>}
  </button>;
}

function deviceStatus(media, id) {
  if (media[id + "Pending"]) return "연결 중";
  if (!media[id]) return "꺼짐";
  return media.paused ? "일시 중지" : "켜짐";
}

function LocalPreview({ video }) {
  const preview = useRef(null);
  useEffect(() => {
    preview.current.appendChild(video);
    return () => video.remove();
  }, [video]);
  return <div className="nearby-media__preview" ref={preview} role="img" aria-label="내 웹캠 미리보기" />;
}

function DeviceButton({ device, docked, media, disabled, onClick }) {
  const on = media[device.id];
  const pending = media[device.id + "Pending"];
  const { label, action, onIcon, offIcon } = device;
  const Icon = pending ? LoaderCircle : on ? onIcon : offIcon;
  const title = label + (pending ? " 요청 취소" : on ? " 끄기" : " 켜기");
  const status = pending && !docked ? "연결 중 · 취소" : deviceStatus(media, device.id);
  return <button type="button" className={`${docked ? "clubhouse-tool" : "space-studio__edge-button"} nearby-media__device`}
    disabled={disabled && !on && !pending} aria-pressed={Boolean(on)} aria-busy={pending || undefined}
    title={title} aria-label={title} data-ph-capture-attribute-action={action} onClick={onClick}>
    <Icon aria-hidden="true" />
    <span className="nearby-media__device-label">
      {label}<small className="nearby-media__device-state" aria-live="polite">{status}</small>
    </span>
    {docked && pending && <X aria-hidden="true" />}
  </button>;
}

export function NearbyCallSettings({ controller, media, inline = false }) {
  const listening = !media.audioMuted && !media.audioBlocked;
  return <>
    <MenuSwitch className="nearby-media-settings__switch" data-nearby-listen icon={listening ? Headphones : HeadphoneOff}
      label={inline ? "주변 소리 듣기" : "주변 소리"} value={listening} action="space_nearby_audio_toggle" onClick={controller.toggleAudio} />
    <MenuSwitch className="nearby-media-settings__switch" icon={Mic} label="에코 제거" value={media.echoCancellation}
      pending={media.echoPending} aria-describedby="nearby-echo-help"
      disabled={media.microphonePending || media.echoPending || (media.microphone && media.paused)}
      action="space_nearby_echo_toggle" onClick={controller.toggleEchoCancellation} />
    <p id="nearby-echo-help">내 말끝이 작게 들리면 꺼 보세요.<br />상대가 자기 목소리를 다시 듣는다면 켜세요.</p>
    {media.echoError && <ClubhouseNotice tone="error">{media.echoError}</ClubhouseNotice>}
  </>;
}

export function NearbyMediaControls({ controller, media, firstPerson, docked, collapsed, disabled, dialog, onDialogChange, noticeTarget }) {
  const [informed, setInformed] = useState(false);
  const { audioBlocked, audioMuted, error, errorDevice, localVideo, paused } = media;
  const [feedback, setFeedback] = useState(null);
  const [previous, setPrevious] = useState(media);
  if (previous.camera !== media.camera || previous.microphone !== media.microphone) {
    setPrevious(media);
    const active = devices.find(({ id }) => media[id] && !previous[id]);
    if (active) setFeedback({ device: active.id, message: active.label + " 켜짐" });
    else if (feedback?.device && !media[feedback.device]) setFeedback(null);
  }
  if (feedback && (error || paused)) setFeedback(null);
  useEffect(() => {
    if (!feedback) return undefined;
    const timer = setTimeout(() => setFeedback(null), 3500);
    return () => clearTimeout(timer);
  }, [feedback]);

  const callSettingsOpen = dialog === "callSettings";
  const deviceDialog = devices.find(({ id }) => dialog === id);
  const failedDevice = devices.find(({ id }) => errorDevice === id);
  const canRetry = failedDevice && !disabled && !paused && !media[errorDevice] && !media[errorDevice + "Pending"];

  useEffect(() => {
    if (!audioBlocked || audioMuted) return;
    const retry = event => {
      if (event.repeat || event.target.closest?.("[data-nearby-listen]")) return;
      controller.retryBlockedAudio();
    };
    window.addEventListener("click", retry, true);
    window.addEventListener("keydown", retry, true);
    return () => {
      window.removeEventListener("click", retry, true);
      window.removeEventListener("keydown", retry, true);
    };
  }, [audioBlocked, audioMuted, controller]);

  function errorTitle() {
    if (!failedDevice) return "통화 연결을 확인해 주세요";
    if (media.errorPermissionDenied) return failedDevice.label + " 권한이 차단됐어요";
    return errorDevice === "camera" ? "웹캠을 켜지 못했어요" : "마이크를 켜지 못했어요";
  }

  function toggle({ id: name, label }) {
    if (media[name + "Pending"]) setFeedback({ message: label + " 연결을 취소했어요" });
    else setFeedback(media[name] ? { message: label + " 꺼짐" } : null);
    if (name === "camera") controller.toggleCamera();
    else controller.toggleMicrophone();
  }

  function request(device) {
    const name = device.id;
    if (!informed && !media[name] && !media[name + "Pending"]) onDialogChange(name);
    else toggle(device);
  }

  function closeDialog() {
    onDialogChange(null);
  }

  const notices = <>
    {audioBlocked && !audioMuted && !callSettingsOpen && <button data-nearby-listen type="button"
      className="space-studio__edge-button nearby-media__listen" data-ph-capture-attribute-action="space_nearby_audio_toggle"
      onClick={controller.toggleAudio}>
      <HeadphoneOff aria-hidden="true" /><span>주변 소리 듣기</span>
    </button>}
    {paused && <ClubhouseNotice className="nearby-media__notice" tone="loading">
      주변 사람을 확인하는 동안 영상과 소리를 잠시 멈췄어요. 확인되면 자동으로 이어져요.
    </ClubhouseNotice>}
    {docked && feedback && <ClubhouseNotice className="nearby-media__notice" tone="success" icon={CircleCheck} message={feedback.message} />}
    {!paused && error && <ClubhouseNotice className="nearby-media__notice" tone="error"
      icon={docked ? CircleAlert : null} message={docked ? errorTitle() : error} detail={docked ? error : null}>
      {canRetry && <button type="button" className="nearby-media__error-retry"
        data-ph-capture-attribute-action="space_nearby_device_retry" onClick={() => request(failedDevice)}>다시 시도</button>}
      <button type="button" aria-label="대화 오류 닫기" data-ph-capture-attribute-action="space_nearby_error_close"
        onClick={controller.clearError}><X size={16} aria-hidden="true" /></button>
    </ClubhouseNotice>}
  </>;

  return <div className="nearby-media" role="group" aria-label="주변 사람과 대화">
    <div className="nearby-media__buttons" hidden={collapsed}>
      {devices.map(device => <DeviceButton key={device.id} docked={docked} device={device} media={media}
        disabled={disabled || paused} onClick={() => request(device)} />)}
    </div>
    {firstPerson && localVideo && <LocalPreview video={localVideo} />}
    {noticeTarget ? createPortal(notices, noticeTarget) : notices}
    <Modal open={callSettingsOpen} title="통화 설정" closeAction="space_nearby_settings_close"
      onClose={closeDialog} panelClassName="clubhouse-dialog nearby-media-settings">
      <NearbyCallSettings controller={controller} media={media} />
    </Modal>
    <ClubhouseConfirm open={Boolean(deviceDialog)} icon={deviceDialog?.onIcon}
      title={dialog === "camera" ? "웹캠을 켤까요?" : "마이크를 켤까요?"}
      description="가까이 오는 게스트에게도 내 영상이나 목소리가 전달돼요. 멀어져도 같은 통화에 연결된 동안에는 수신 권한이 남아요."
      note="공유를 끝내려면 웹캠과 마이크를 꺼 주세요."
      onClose={closeDialog} closeAction="space_nearby_notice_close" cancelAction="space_nearby_notice_cancel"
      confirmAction="space_nearby_notice_confirm" confirmLabel={deviceDialog?.label + " 켜기"} disabled={disabled || paused}
      onConfirm={() => { setInformed(true); closeDialog(); toggle(deviceDialog); }} />
  </div>;
}
