import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Pencil } from "lucide-react";
import { AVATAR_PRESETS } from "../../../public/sparring-arena/src/avatar-appearance.js";
import { consumeReturnTarget, useAuth } from "../../features/auth/index.js";
import { getSignupAvatar } from "../../features/avatar/api.js";
import { memberSignupFormSchema, useSignupMember } from "../../features/member/index.js";
import { Button, ErrorState, Skeleton } from "../../shared/ui/index.js";
import { AccountLayout } from "./AccountLayout.jsx";
import { AvatarWorkbenchPreview } from "./AvatarWorkbenchPreview.jsx";
import { resolveSignupAvatarPreset } from "./crewAvatarPresets.js";
import { loadAvatarPreview } from "./signup/GameAvatarStage.jsx";
import { GameWardrobe } from "./signup/GameWardrobe.jsx";
import "./signup/game-signup.css";
import "./avatar.css";

const RETURN_PREFIXES = ["/invitations/", "/notifications/open/", "/games/", "/sparring/", "/events/"];
const starter = AVATAR_PRESETS.find((preset) => preset.id === "mint").appearance;
export function signupReturnPath(target) {
  return RETURN_PREFIXES.some((prefix) => target.startsWith(prefix)) ? target : "/my";
}

function GameDialogue({ line, ready }) {
  const [reducedMotion] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [visible, setVisible] = useState("");
  useEffect(() => {
    if (reducedMotion) return;
    const letters = Array.from(line);
    let cursor = 0;
    let timer;
    function write() {
      cursor += 1;
      setVisible(letters.slice(0, cursor).join(""));
      if (cursor < letters.length) timer = window.setTimeout(write, 24);
    }
    timer = window.setTimeout(write, ready ? 95 : 650);
    return () => window.clearTimeout(timer);
  }, [line, ready, reducedMotion]);

  return (
    <p className="sg-line" data-ph-private>
      <span className="sg-line-size" aria-hidden="true">
        {line}
      </span>
      <span className="sg-line-typed" aria-hidden="true">
        {reducedMotion ? line : visible}
      </span>
      <span className="ui-sr-only" role="status">
        {line}
      </span>
    </p>
  );
}

export function SignupPage() {
  const { avatarUrl, login, status, sessionVersion } = useAuth();
  const signup = useSignupMember();
  const [name, setName] = useState("");
  const [composing, setComposing] = useState(false);
  const [greetingName, setGreetingName] = useState("");
  const [avatarDraft, setAvatarDraft] = useState(null);
  const [renderer, setRenderer] = useState(null);
  const [ready, setReady] = useState(false);
  const [entering, setEntering] = useState(null);
  const [nameError, setNameError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const input = useRef(null);
  const submitting = useRef(false);
  const notifyReady = useCallback(() => setReady(true), []);
  const busy = signup.isPending || Boolean(entering);
  const currentAvatar = avatarDraft?.sessionVersion === sessionVersion ? avatarDraft : null;
  const appearance = currentAvatar?.appearance ?? starter;
  const personalPreset = currentAvatar?.personalPreset ?? null;

  const updateAppearance = useCallback((look) => {
    setAvatarDraft((current) => {
      if (!current || current.sessionVersion !== sessionVersion) return current;
      return { ...current, appearance: look };
    });
  }, [sessionVersion]);

  const parsedName = memberSignupFormSchema.safeParse({ crewName: name });
  const validName = parsedName.success && !composing ? parsedName.data.crewName : "";
  // 완성된 한글 음절마다 받침 없는 글자가 먼저 오고 받침 27종이 뒤따른다.
  const ending = validName
    ? (validName.charCodeAt(validName.length - 1) - 0xac00) % 28
      ? "이야!"
      : "야!"
    : "";

  useEffect(() => {
    const timer = window.setTimeout(() => setGreetingName(validName), 320);
    return () => clearTimeout(timer);
  }, [validName]);

  useEffect(() => {
    if (status !== "signup-required") return;
    const request = new AbortController();
    void getSignupAvatar({ signal: request.signal })
      .catch(() => ({ appearance: null }))
      .then(({ appearance: look }) => {
        if (request.signal.aborted) return;
        const preset = resolveSignupAvatarPreset(look, avatarUrl);
        setAvatarDraft({ appearance: preset?.appearance ?? starter, personalPreset: preset, sessionVersion });
      });
    // Start the download during the lookup. The stage handles load failures and retry.
    void loadAvatarPreview().catch(() => {});
    return () => request.abort();
  }, [status, sessionVersion, avatarUrl]);

  useEffect(() => {
    if (!entering) return;
    const delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1100;
    const timer = window.setTimeout(() => window.location.replace(entering.to), delay);
    return () => clearTimeout(timer);
  }, [entering]);

  async function join(event) {
    event.preventDefault();
    if (submitting.current || composing) return;
    if (!parsedName.success) {
      setNameError(parsedName.error.issues[0].message);
      input.current?.focus();
      return;
    }
    submitting.current = true;
    setSubmitError("");
    try {
      await signup.mutateAsync({ crewName: parsedName.data.crewName, appearance });
      setEntering({ name: parsedName.data.crewName, to: signupReturnPath(consumeReturnTarget("/my")) });
    } catch (error) {
      submitting.current = false;
      if (error?.status === 409) {
        setNameError(error.userMessage || "이미 사용 중인 닉네임이에요. 다른 이름을 골라 주세요.");
        input.current?.focus();
      } else {
        setSubmitError("가입을 마치지 못했어요. 지금 모습으로 다시 시도해 주세요.");
      }
    }
  }

  if (status === "anonymous") {
    return (
      <AccountLayout compact title="로그인이 다시 필요해요">
        <ErrorState
          title="가입 정보를 확인할 수 없어요"
          description="GitHub로 로그인한 뒤 가입을 이어가 주세요."
          action={
            <Button onClick={login} data-ph-capture-attribute-action="login">
              다시 로그인
            </Button>
          }
        />
      </AccountLayout>
    );
  }
  if (status === "loading" || (status === "signup-required" && !currentAvatar)) {
    return (
      <div className="signup-game-loading">
        <Skeleton aria-label="가입 정보 확인 중" />
      </div>
    );
  }

  const line = entering
    ? `어서 와, ${entering.name}! 같이 가자.`
    : greetingName && greetingName === validName
      ? `반가워, ${greetingName}! 첫 모험을 떠나볼까?`
      : "";

  return (
    <article className="game-avatar-workspace signup-game" data-ready={ready} data-entering={Boolean(entering)}>
      <form className="sg-shell avatar-workbench" data-ph-capture-attribute-action="signup_submit" onSubmit={join} noValidate>
        <div className="sg-world">
          <header className="sg-world-head">
            <a className="sg-exit" href="/groups" data-ph-capture-attribute-action="signup_exit">
              <ArrowLeft size={15} aria-hidden="true" />
              나가기
            </a>
            <div className="sg-intro">
              <h1
                data-ph-private
                className="sg-greeting"
                aria-label={validName ? `안녕! 나는 ${validName}${ending}` : "안녕! 나는…"}
              >
                <span className="sg-hello">안녕! 나는</span>{" "}
                <span className="sg-identity">
                  <label className="sg-name-field" style={{ "--sg-name-length": Math.min(name.length, 4) }}>
                    <input
                      id="game-character-name"
                      ref={input}
                      aria-label="닉네임"
                      aria-invalid={Boolean(nameError)}
                      aria-describedby={nameError ? "sg-name-error sg-name-hint" : "sg-name-hint"}
                      autoComplete="nickname"
                      required
                      placeholder="닉네임 입력"
                      value={name}
                      readOnly={busy}
                      data-ph-capture-attribute-action="signup_name_input"
                      onCompositionStart={() => setComposing(true)}
                      onCompositionEnd={() => setComposing(false)}
                      onKeyDown={(event) => {
                        if (
                          event.key === "Enter" &&
                          (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229)
                        )
                          event.preventDefault();
                      }}
                      onChange={(event) => {
                        setName(event.target.value);
                        setNameError("");
                      }}
                    />
                    <Pencil className="sg-name-pencil" size={17} aria-hidden="true" />
                  </label>
                  <span className="sg-ending" aria-hidden="true">
                    {ending}
                  </span>
                </span>
              </h1>
              <p className="sg-hint" id="sg-name-hint">
                한글 2~4자 · 가입 후에는 이름을 바꿀 수 없어요.
              </p>
              {nameError && (
                <p id="sg-name-error" role="alert" className="sg-error">
                  {nameError}
                </p>
              )}
            </div>
          </header>
          <AvatarWorkbenchPreview
            appearance={appearance}
            entering={Boolean(entering)}
            onReady={notifyReady}
            onRenderer={setRenderer}
          >
            {line && (
              <div className="sg-dialog">
                <GameDialogue key={line} line={line} ready={ready} />
              </div>
            )}
          </AvatarWorkbenchPreview>
        </div>
        <div className="sg-studio">
          <div className="sg-wardrobe">
            <GameWardrobe
              appearance={appearance}
              personalPreset={personalPreset}
              renderer={renderer}
              disabled={busy}
              onChange={updateAppearance}
              keepHistoryVisible
            />
          </div>
          <div className="sg-command">
            <p className="sg-save-note">
              {submitError ? (
                <span role="alert">{submitError}</span>
              ) : (
                "아바타는 마이페이지에서 다시 꾸밀 수 있어요."
              )}
            </p>
            <button
              className="sg-enter"
              type="submit"
              disabled={busy}
              data-ph-capture-attribute-action="signup_confirm"
            >
              <span>{entering ? "입장 중" : signup.isPending ? "저장 중" : "가입완료"}</span>
              {entering ? (
                <Check size={19} aria-hidden="true" />
              ) : (
                <ArrowRight size={19} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </form>
    </article>
  );
}
