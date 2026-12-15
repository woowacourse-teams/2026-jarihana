import { useEffect, useRef, useState } from "react";
import { Headphones, HeadphoneOff, Mic, MicOff, Settings, Video, VideoOff, X } from "lucide-react";
import { Button, Modal } from "../../shared/ui/index.js";

function LocalPreview({ video }) {
  const preview = useRef(null);
  useEffect(() => {
    preview.current.appendChild(video);
    return () => video.remove();
  }, [video]);
  return <div className="nearby-media__preview" ref={preview} role="img" aria-label="내 웹캠 미리보기" />;
}

function DeviceButton({ label, action, on, pending, disabled, onClick, children }) {
  const title = label + (pending ? " 요청 취소" : on ? " 끄기" : " 켜기");
  return <button type="button" className="space-studio__edge-button" disabled={disabled && !on && !pending}
    aria-pressed={on} title={title} aria-label={title} data-ph-capture-attribute-action={action} onClick={onClick}>
    {children}<span>{pending ? "취소" : label}</span>
  </button>;
}

export function NearbyMediaControls({ controller, media, firstPerson, disabled, settingsOpen, dialog, onDialogChange }) {
  const [informed, setInformed] = useState(false);
  const listenButton = useRef(null);
  const { camera, microphone, cameraPending, microphonePending, audioBlocked, audioMuted, error, localVideo } = media;
  const listening = !audioMuted && !audioBlocked;
  const listenTitle = listening ? "주변 소리 끄기" : "주변 소리 듣기";

  useEffect(() => {
    if (!audioBlocked || audioMuted) return;
    const retry = event => {
      if (event.repeat || event.composedPath().includes(listenButton.current)) return;
      controller.retryBlockedAudio();
    };
    window.addEventListener("click", retry, true);
    window.addEventListener("keydown", retry, true);
    return () => {
      window.removeEventListener("click", retry, true);
      window.removeEventListener("keydown", retry, true);
    };
  }, [audioBlocked, audioMuted, controller]);

  function toggle(name) {
    if (name === "camera") controller.toggleCamera();
    else controller.toggleMicrophone();
  }

  function request(name) {
    if (!informed && !media[name]) onDialogChange(name);
    else toggle(name);
  }

  return <div className={`nearby-media${settingsOpen ? " nearby-media--below-settings" : ""}`} role="group" aria-label="주변 사람과 대화">
    <div className="nearby-media__buttons">
      <DeviceButton label="웹캠" action="space_webcam_toggle" on={camera} pending={cameraPending}
        disabled={disabled || media.paused} onClick={() => request("camera")}>
        {camera ? <Video aria-hidden="true" /> : <VideoOff aria-hidden="true" />}
      </DeviceButton>
      <DeviceButton label="마이크" action="space_microphone_toggle" on={microphone} pending={microphonePending}
        disabled={disabled || media.paused} onClick={() => request("microphone")}>
        {microphone ? <Mic aria-hidden="true" /> : <MicOff aria-hidden="true" />}
      </DeviceButton>
      <button ref={listenButton} type="button" className="space-studio__edge-button" aria-pressed={listening} title={listenTitle}
        aria-label={listenTitle} data-ph-capture-attribute-action="space_nearby_audio_toggle" onClick={controller.toggleAudio}>
        {listening ? <Headphones aria-hidden="true" /> : <HeadphoneOff aria-hidden="true" />}
        <span>{audioBlocked ? "듣기" : "주변음"}</span>
      </button>
      <button type="button" className="space-studio__edge-button" aria-haspopup="dialog" disabled={disabled}
        aria-label="통화 설정" title="통화 설정" data-ph-capture-attribute-action="space_nearby_settings_open"
        onClick={() => onDialogChange("callSettings")}>
        <Settings aria-hidden="true" /><span>통화 설정</span>
      </button>
    </div>
    {firstPerson && localVideo && <LocalPreview video={localVideo} />}
    {media.paused && <span className="nearby-media__notice" role="status">주변 사람을 확인하는 동안 영상과 소리를 잠시 멈췄어요. 확인되면 자동으로 이어져요.</span>}
    {!media.paused && error && <div className="nearby-media__notice" role="alert">
      {error}
      <button type="button" aria-label="대화 오류 닫기" data-ph-capture-attribute-action="space_nearby_error_close"
        onClick={controller.clearError}><X size={16} aria-hidden="true" /></button>
    </div>}
    {audioBlocked && <span className="nearby-media__notice" role="status">‘듣기’를 눌러 주변 소리를 들어 보세요.</span>}
    {dialog === "callSettings" && <Modal open title="통화 설정" closeAction="space_nearby_settings_close"
      onClose={() => onDialogChange(null)} panelClassName="nearby-media-settings">
      <button type="button" className="nearby-media-settings__switch" role="switch" aria-label="에코 제거"
        aria-checked={media.echoCancellation} aria-busy={media.echoPending} aria-describedby="nearby-echo-help"
        disabled={microphonePending || media.echoPending || (microphone && media.paused)}
        data-ph-capture-attribute-action="space_nearby_echo_toggle" onClick={controller.toggleEchoCancellation}>
        <strong>에코 제거</strong>
        <span aria-hidden="true">{media.echoPending ? "적용 중" : media.echoCancellation ? "켜짐" : "꺼짐"}</span>
      </button>
      <p id="nearby-echo-help">내 말끝이 작게 들리면 꺼 보세요.<br />상대가 자기 목소리를 다시 듣는다면 켜세요.</p>
      {media.echoError && <p role="alert">{media.echoError}</p>}
    </Modal>}
    {(dialog === "camera" || dialog === "microphone") && <Modal open title="주변 사람과 대화" onClose={() => onDialogChange(null)}
      closeAction="space_nearby_notice_close" description="가까이 오는 게스트도 내 영상과 목소리를 보고 들을 수 있어요. 멀어지면 상대의 앱이 수신을 멈추지만, 같은 통화에 연결된 동안에는 수신 권한이 남아요. 공유를 끝내려면 웹캠과 마이크를 꺼 주세요.">
      <Button data-ph-capture-attribute-action="space_nearby_notice_confirm" onClick={() => {
        setInformed(true);
        onDialogChange(null);
        toggle(dialog);
      }}>{dialog === "camera" ? "웹캠 켜기" : "마이크 켜기"}</Button>
    </Modal>}
  </div>;
}
