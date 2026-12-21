import { useState } from "react";
import { ArrowRight, Check, Volume2 } from "lucide-react";
import { Button, Modal } from "../../shared/ui/index.js";
import "./screen-share-settings.css";

function SettingChoices({ label, name, values, unit, value, onChange, action }) {
  return (
    <fieldset className="screen-share-settings__choices">
      <legend>{label}</legend>
      <div className="screen-share-settings__options">
        {values.map(option => (
          <label key={option} className="screen-share-settings__option">
            <input type="radio" name={name} value={option} checked={value === option}
              data-ph-capture-attribute-action={action} onChange={() => onChange(option)} />
            <span className="screen-share-settings__option-label">
              {option}{unit}<Check size={14} aria-hidden="true" />
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function ScreenShareSettingsDialog({ onClose, onShare }) {
  const [height, setHeight] = useState(720);
  const [frameRate, setFrameRate] = useState(30);
  const [audio, setAudio] = useState(true);

  return (
    <Modal open title="화면 공유 설정" panelClassName="screen-share-settings clubhouse-dialog" closeAction="space_screen_share_settings_close" onClose={onClose}>
      <form className="screen-share-settings__form" data-ph-capture-attribute-action="space_screen_share_settings_submit"
        onSubmit={(event) => { event.preventDefault(); onShare({ height, frameRate, audio }); }}>
        <SettingChoices label="화질" name="resolution" values={[720, 1080]} unit="p" value={height} onChange={setHeight}
          action="space_screen_share_resolution_change" />
        <SettingChoices label="프레임" name="frameRate" values={[15, 30, 60]} unit=" fps" value={frameRate} onChange={setFrameRate}
          action="space_screen_share_frame_rate_change" />
        <p className="screen-share-settings__hint">실제 화질과 프레임은 공유 대상과 네트워크 상태에 따라 낮아질 수 있어요.</p>
        <label className="screen-share-settings__audio">
          <span className="screen-share-settings__audio-icon"><Volume2 size={19} aria-hidden="true" /></span>
          <span className="screen-share-settings__audio-copy">
            <strong id="screen-share-audio-label">화면 소리 공유</strong>
            <small id="screen-share-audio-help">브라우저 선택 창에서도 소리 공유를 켜 주세요.</small>
          </span>
          <span className="screen-share-settings__switch">
            <input type="checkbox" checked={audio} onChange={(event) => setAudio(event.target.checked)}
              aria-labelledby="screen-share-audio-label" aria-describedby="screen-share-audio-help"
              data-ph-capture-attribute-action="space_screen_share_audio_toggle" />
            <span aria-hidden="true" />
          </span>
        </label>
        <Button className="screen-share-settings__submit" type="submit" data-ph-capture-attribute-action="space_screen_share_capture">
          공유할 화면 선택 <ArrowRight size={17} aria-hidden="true" />
        </Button>
      </form>
    </Modal>
  );
}
