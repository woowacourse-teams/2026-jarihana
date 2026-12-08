import { render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useNavigate } from "react-router";

import { AVATAR_PRESETS } from "../../../public/sparring-arena/src/avatar-appearance.js";
import { consumeReturnTarget, useAuth } from "../../../src/features/auth/index.js";
import { useSignupMember } from "../../../src/features/member/index.js";
import { OAuthCallbackPage, SignupPage } from "../../../src/pages/account/index.js";
import { signupReturnPath } from "../../../src/pages/account/SignupPage.jsx";
import {
  beginLoginAttempt,
  consumeLoginCompletion
} from "../../../src/shared/analytics/loginConversion.js";

jest.mock("react-router", () => ({
  MemoryRouter: ({ children }) => children,
  Link: ({ children, to, ...props }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
  useNavigate: jest.fn()
}));
jest.mock(
  "../../../src/features/auth/index.js",
  () => ({
    consumeReturnTarget: jest.fn(),
    useAuth: jest.fn()
  }),
  { virtual: true }
);
jest.mock("../../../src/features/member/index.js", () => ({
  ...jest.requireActual("../../../src/features/member/index.js"),
  useSignupMember: jest.fn()
}));

// jsdom has no WebGL context. Keep the real wardrobe and submit handler in the page tests.
jest.mock("../../../src/pages/account/signup/GameAvatarStage.jsx", () => ({
  GameAvatarStage: ({ children }) => children
}));

function renderRoute(initialEntry, element) {
  window.history.replaceState({}, "", initialEntry);
  return render(<MemoryRouter>{element}</MemoryRouter>);
}

beforeEach(() => {
  jest.clearAllMocks();
  sessionStorage.clear();
});

describe("OAuthCallbackPage", () => {
  it("Given StrictMode and a signup session, When verification completes, Then it enters signup after one reload", async () => {
    // Given
    let status = "loading";
    let resolveReload;
    const reload = jest.fn(
      () =>
        new Promise((resolve) => {
          resolveReload = resolve;
        })
    );
    const navigate = jest.fn();
    useNavigate.mockReturnValue(navigate);
    useAuth.mockImplementation(() => ({
      status,
      member: null,
      login: jest.fn(),
      logout: jest.fn(),
      reload
    }));

    // When
    renderRoute(
      "/oauth/callback?signupRequired=true",
      <StrictMode>
        <OAuthCallbackPage />
      </StrictMode>
    );
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    status = "signup-required";
    resolveReload();

    // Then
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/signup", { replace: true }));
  });

  it("Given a misleading signup query and an authenticated session, When the callback reloads auth, Then it enters My instead of trusting the query", async () => {
    // Given
    beginLoginAttempt();
    const reload = jest.fn().mockResolvedValue(undefined);
    const navigate = jest.fn();
    consumeReturnTarget.mockReturnValue("/groups/31");
    useNavigate.mockReturnValue(navigate);
    useAuth.mockReturnValue({
      status: "authenticated",
      member: {
        id: 11,
        crewName: "자리",
        generation: 3,
        course: "FRONTEND",
        avatarUrl: "https://avatars.githubusercontent.com/u/11"
      },
      login: jest.fn(),
      logout: jest.fn(),
      reload
    });

    // When
    renderRoute("/oauth/callback?signupRequired=true", <OAuthCallbackPage />);

    // Then
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/groups/31", { replace: true }));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(consumeReturnTarget).toHaveBeenCalledWith("/my");
    expect(consumeLoginCompletion(11)).toBe(true);
    expect(consumeLoginCompletion(11)).toBe(false);
  });

  it("Given the callback cannot verify a session, When recovery is shown, Then login is available", async () => {
    // Given
    const login = jest.fn();
    useNavigate.mockReturnValue(jest.fn());
    useAuth.mockReturnValue({
      status: "anonymous",
      member: null,
      login,
      logout: jest.fn(),
      reload: jest.fn().mockResolvedValue(undefined)
    });
    const user = userEvent.setup();
    useNavigate.mockReturnValue(jest.fn());

    // When
    renderRoute("/oauth/callback", <OAuthCallbackPage />);
    await user.click(await screen.findByRole("button", { name: "다시 로그인" }));

    // Then
    expect(login).toHaveBeenCalledTimes(1);
    expect(consumeReturnTarget).not.toHaveBeenCalled();
  });
});

describe("SignupPage", () => {
  beforeEach(() => {
    consumeReturnTarget.mockReturnValue("/my");
    useSignupMember.mockReturnValue({ mutateAsync: jest.fn(), isPending: false });
    useNavigate.mockReturnValue(jest.fn());
    useAuth.mockReturnValue({
      status: "signup-required",
      member: null,
      login: jest.fn(),
      logout: jest.fn(),
      reload: jest.fn().mockResolvedValue(undefined)
    });
  });

  function join(user) {
    return user.click(screen.getByRole("button", { name: "가입하고 입장하기" }));
  }

  it("shows the nickname rule and character wardrobe together", () => {
    renderRoute("/signup", <SignupPage />);

    const name = screen.getByRole("textbox", { name: "닉네임" });
    expect(name).toHaveAttribute("data-ph-capture-attribute-action", "signup_name_input");
    expect(name).toHaveAccessibleDescription(expect.stringMatching(/한글 2~4자/));
    expect(screen.getByRole("heading", { name: "캐릭터 옷장" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "곱슬머리와 민트" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("submits the selected appearance with the trimmed nickname and consumes the return target once", async () => {
    const mutateAsync = jest.fn().mockResolvedValue({ id: 12, crewName: "도담", memberType: "MEMBER" });
    useSignupMember.mockReturnValue({ mutateAsync, isPending: false });
    const user = userEvent.setup();
    renderRoute("/signup", <SignupPage />);

    const preset = AVATAR_PRESETS.find(({ id }) => id === "coral");
    await user.click(screen.getByRole("button", { name: preset.name }));
    await user.type(screen.getByRole("textbox", { name: "닉네임" }), " 도담 ");
    await join(user);

    expect(mutateAsync).toHaveBeenCalledTimes(1);
    expect(mutateAsync).toHaveBeenCalledWith({ crewName: "도담", appearance: preset.appearance });
    expect(consumeReturnTarget).toHaveBeenCalledTimes(1);
    expect(consumeReturnTarget).toHaveBeenCalledWith("/my");
  });

  it("focuses an invalid nickname and explains the rule before signup", async () => {
    const user = userEvent.setup();
    renderRoute("/signup", <SignupPage />);
    const name = screen.getByRole("textbox", { name: "닉네임" });
    await user.type(name, "a자");
    await join(user);

    expect(name).toHaveFocus();
    expect(name).toHaveAccessibleDescription(expect.stringMatching(/닉네임은 한글 2~4자로 입력해 주세요/));
    expect(useSignupMember().mutateAsync).not.toHaveBeenCalled();
  });

  it("keeps the draft after a failed signup so retry sends the same appearance and name", async () => {
    const mutateAsync = jest.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({});
    useSignupMember.mockReturnValue({ mutateAsync, isPending: false });
    const user = userEvent.setup();
    const preset = AVATAR_PRESETS.find(({ id }) => id === "navy");
    renderRoute("/signup", <SignupPage />);
    const name = screen.getByRole("textbox", { name: "닉네임" });
    const choice = screen.getByRole("button", { name: preset.name });
    await user.click(choice);
    await user.type(name, "도담");
    await join(user);

    expect(await screen.findByRole("alert")).toHaveTextContent("다시 시도");
    expect(consumeReturnTarget).not.toHaveBeenCalled();
    expect(choice).toHaveAttribute("aria-pressed", "true");
    expect(name).toHaveValue("도담");
    await join(user);

    const payload = { crewName: "도담", appearance: preset.appearance };
    expect(mutateAsync.mock.calls).toEqual([[payload], [payload]]);
    expect(consumeReturnTarget).toHaveBeenCalledTimes(1);
  });

  it("Given a duplicate nickname conflict, When signup fails, Then a safe recovery message is announced", async () => {
    // Given
    const mutateAsync = jest
      .fn()
      .mockRejectedValue({ status: 409, userMessage: "이미 사용 중인 크루명입니다." });
    useSignupMember.mockReturnValue({ mutateAsync, isPending: false });
    const user = userEvent.setup();
    renderRoute("/signup", <SignupPage />);

    // When
    await user.type(screen.getByRole("textbox", { name: "닉네임" }), "자리");
    await join(user);

    // Then
    expect(await screen.findByRole("alert")).toHaveTextContent("이미 사용 중인 크루명입니다.");
    expect(consumeReturnTarget).not.toHaveBeenCalled();
  });

  it("Given no signup session, When signup renders, Then it offers safe login recovery without posting member data", async () => {
    // Given
    const login = jest.fn();
    const mutateAsync = jest.fn();
    useAuth.mockReturnValue({
      status: "anonymous",
      member: null,
      login,
      logout: jest.fn(),
      reload: jest.fn()
    });
    useSignupMember.mockReturnValue({ mutateAsync, isPending: false });
    const user = userEvent.setup();

    // When
    renderRoute("/signup", <SignupPage />);
    await user.click(screen.getByRole("button", { name: /다시 로그인/ }));

    // Then
    expect(login).toHaveBeenCalledTimes(1);
    expect(mutateAsync).not.toHaveBeenCalled();
    expect(consumeReturnTarget).not.toHaveBeenCalled();
  });
});

describe("signupReturnPath", () => {
  it("Given an event page was stored before login, When signup completes, Then it returns to the same event", () => {
    // When & Then
    expect(signupReturnPath("/events/pepero-day")).toBe("/events/pepero-day");
  });

  it("Given invitation, notification, game room and sparring targets, When signup completes, Then it keeps returning to them", () => {
    // When & Then
    expect(signupReturnPath("/invitations/abc")).toBe("/invitations/abc");
    expect(signupReturnPath("/notifications/open/7")).toBe("/notifications/open/7");
    expect(signupReturnPath("/games/stick-halving")).toBe("/games/stick-halving");
    expect(signupReturnPath("/sparring/12")).toBe("/sparring/12");
  });

  it("Given any other target, When signup completes, Then it enters My", () => {
    // When & Then
    expect(signupReturnPath("/groups/31")).toBe("/my");
    expect(signupReturnPath("/my")).toBe("/my");
  });
});
