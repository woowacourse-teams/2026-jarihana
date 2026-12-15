import { act, render, screen, waitFor, within } from "@testing-library/react";
import { StrictMode } from "react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useNavigate } from "react-router";

import { AVATAR_PRESETS } from "../../../public/sparring-arena/src/avatar-appearance.js";
import { consumeReturnTarget, useAuth } from "../../../src/features/auth/index.js";
import { getSignupAvatar } from "../../../src/features/avatar/api.js";
import { useSignupMember } from "../../../src/features/member/index.js";
import { OAuthCallbackPage, SignupPage } from "../../../src/pages/account/index.js";
import { signupReturnPath } from "../../../src/pages/account/SignupPage.jsx";
import crewAvatars from "../../../src/pages/account/crew-avatar-appearances.json";
import { GameAvatarStage, loadAvatarPreview } from "../../../src/pages/account/signup/GameAvatarStage.jsx";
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
jest.mock("../../../src/features/avatar/api.js", () => ({
  ...jest.requireActual("../../../src/features/avatar/api.js"),
  getSignupAvatar: jest.fn()
}));

// jsdom has no WebGL context. Keep the real wardrobe and submit handler in the page tests.
jest.mock("../../../src/pages/account/signup/GameAvatarStage.jsx", () => ({
  GameAvatarStage: jest.fn(({ children }) => children),
  loadAvatarPreview: jest.fn().mockResolvedValue(undefined)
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
  const { name: crewName, appearance: crewAppearance } = crewAvatars[0];

  beforeEach(() => {
    consumeReturnTarget.mockReturnValue("/my");
    getSignupAvatar.mockReset().mockResolvedValue({ appearance: null });
    useSignupMember.mockReturnValue({ mutateAsync: jest.fn(), isPending: false });
    useNavigate.mockReturnValue(jest.fn());
    useAuth.mockReturnValue({
      status: "signup-required",
      sessionVersion: 1,
      member: null,
      login: jest.fn(),
      logout: jest.fn(),
      reload: jest.fn().mockResolvedValue(undefined)
    });
  });

  function join(user) {
    return user.click(screen.getByRole("button", { name: "가입완료" }));
  }

  it("shows the nickname rule and default wardrobe when there is no personal recommendation", async () => {
    renderRoute("/signup", <SignupPage />);

    const name = await screen.findByRole("textbox", { name: "닉네임" });
    expect(name).toHaveAttribute("data-ph-capture-attribute-action", "signup_name_input");
    expect(name).toHaveAccessibleDescription(expect.stringMatching(/한글 2~4자/));
    expect(screen.getByRole("heading", { name: "캐릭터 옷장" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "곱슬머리와 민트" })).toHaveAttribute("aria-pressed", "true");
    const crewCards = screen.getAllByRole("button", { name: /^(크루|코치) / });
    expect(crewCards.map(card => card.getAttribute("aria-label"))).toEqual(crewAvatars.map(({ name }) => name));
    expect(screen.queryByText("나를 위해 만든 캐릭터")).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("filters recommendation names locally and restores the list when cleared", async () => {
    const user = userEvent.setup();
    renderRoute("/signup", <SignupPage />);
    const search = await screen.findByRole("searchbox", { name: "추천 아바타 이름 검색" });
    const region = within(screen.getByRole("region", { name: "추천 조합" }));

    await user.type(search, "코치 네오");
    expect(region.getAllByRole("button")).toHaveLength(2);
    expect(region.getByRole("button", { name: "코치 네오 · 민머리" })).toBeInTheDocument();
    await user.clear(search);
    await user.type(search, "모카");
    expect(region.getAllByRole("button")).toHaveLength(2);
    expect(region.getByRole("button", { name: "크루 모카 · 민머리" })).toBeInTheDocument();
    await user.clear(search);
    await user.type(search, "zzzzzz");
    expect(region.getByRole("status")).toHaveTextContent("검색 결과가 없어요.");
    await user.clear(search);
    expect(region.getAllByRole("button")).toHaveLength(84);
    expect(getSignupAvatar).toHaveBeenCalledTimes(1);
  });

  it("shows the selected crew card first, keeps the order of the other cards, and submits the recommendation", async () => {
    let resolveAvatar;
    getSignupAvatar.mockReturnValue(new Promise((resolve) => { resolveAvatar = resolve; }));
    const mutateAsync = jest.fn().mockResolvedValue({});
    useSignupMember.mockReturnValue({ mutateAsync, isPending: false });
    const user = userEvent.setup();
    renderRoute("/signup", <SignupPage />);

    expect(loadAvatarPreview).toHaveBeenCalledTimes(1);
    expect(GameAvatarStage).not.toHaveBeenCalled();
    resolveAvatar({ appearance: crewAppearance });

    const card = await screen.findByRole("button", { name: crewName, exact: true });
    expect(card).toHaveAttribute("aria-pressed", "true");
    expect(card).toHaveAccessibleDescription("나를 위해 만든 캐릭터");
    const recommendations = screen.getByRole("region", { name: "추천 조합" });
    const cards = within(recommendations).getAllByRole("button");
    expect(cards.map(button => button.getAttribute("aria-label"))).toEqual([
      crewName,
      ...AVATAR_PRESETS.map(({ name }) => name),
      ...crewAvatars.filter(({ name }) => name !== crewName).map(({ name }) => name)
    ]);
    expect(cards[0].querySelector("img")).toHaveAttribute("fetchpriority", "high");
    expect(cards.at(-1).querySelector("img")).toHaveAttribute("loading", "lazy");
    expect(cards.every(button => button.querySelector("img")?.src.endsWith(".webp"))).toBe(true);
    expect(screen.queryByRole("button", { name: "나를 위해 만든 캐릭터", exact: true })).not.toBeInTheDocument();
    expect(GameAvatarStage.mock.calls[0][0].appearance).toEqual(crewAppearance);
    await user.type(screen.getByRole("textbox", { name: "닉네임" }), "도담");
    await join(user);

    expect(mutateAsync).toHaveBeenCalledWith({ crewName: "도담", appearance: crewAppearance });
  });

  it.each([
    ["91529675", "네오", "코치 네오 · 둥근 5:5 가르마"],
    ["46308949", "브라운", "코치 브라운"]
  ])("selects and submits the coach preset for GitHub ID %s", async (githubId, nickname, presetName) => {
    const avatarUrl = `https://avatars.githubusercontent.com/u/${githubId}`;
    useAuth.mockReturnValue({ ...useAuth(), avatarUrl });
    const mutateAsync = jest.fn().mockResolvedValue({});
    useSignupMember.mockReturnValue({ mutateAsync, isPending: false });
    const user = userEvent.setup();
    renderRoute("/signup", <SignupPage />);

    const card = await screen.findByRole("button", { name: presetName, exact: true });
    expect(card).toHaveAttribute("aria-pressed", "true");
    expect(card).toHaveAccessibleDescription("나를 위해 만든 캐릭터");
    await user.type(screen.getByRole("textbox", { name: "닉네임" }), nickname);
    await join(user);

    const { appearance } = crewAvatars.find(({ name }) => name === presetName);
    expect(mutateAsync).toHaveBeenCalledWith({ crewName: nickname, appearance });
  });

  it("selects the current named crew preset for the older version of its shirt text", async () => {
    const { name, appearance } = crewAvatars.find(preset => preset.name === "크루 비비빙");
    getSignupAvatar.mockResolvedValueOnce({ appearance: {
      ...appearance,
      details: { ...appearance.details, outfit: { ...appearance.details.outfit, shirtText: "Lee" } }
    } });
    renderRoute("/signup", <SignupPage />);

    const card = await screen.findByRole("button", { name, exact: true });
    expect(card).toHaveAttribute("aria-pressed", "true");
    expect(card).toHaveAccessibleDescription("나를 위해 만든 캐릭터");
    expect(GameAvatarStage.mock.calls[0][0].appearance).toEqual(appearance);
  });

  it("keeps the personal appearance selectable if it has no named card in the catalog", async () => {
    const appearance = { ...crewAppearance, hair: "deepSweepPart" };
    getSignupAvatar.mockResolvedValueOnce({ appearance });
    renderRoute("/signup", <SignupPage />);

    const card = await screen.findByRole("button", { name: "나를 위해 만든 캐릭터", exact: true });
    expect(card).toHaveAttribute("aria-pressed", "true");
    const recommendations = screen.getByRole("region", { name: "추천 조합" });
    expect(within(recommendations).getAllByRole("button")[0]).toBe(card);
    expect(GameAvatarStage.mock.calls[0][0].appearance).toEqual(appearance);
  });

  it("opens the basic wardrobe when the recommendation lookup fails", async () => {
    getSignupAvatar.mockRejectedValueOnce(new Error("offline"));
    renderRoute("/signup", <SignupPage />);

    expect(await screen.findByRole("button", { name: "곱슬머리와 민트" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("나를 위해 만든 캐릭터")).not.toBeInTheDocument();
  });

  it("ignores a late recommendation from a previous signup session", async () => {
    let resolvePrevious;
    getSignupAvatar.mockReturnValueOnce(new Promise((resolve) => { resolvePrevious = resolve; }));
    const page = renderRoute("/signup", <SignupPage />);

    useAuth.mockReturnValue({ ...useAuth(), sessionVersion: 2 });
    page.rerender(<MemoryRouter><SignupPage /></MemoryRouter>);
    const starter = await screen.findByRole("button", { name: "곱슬머리와 민트" });
    await act(async () => { resolvePrevious({ appearance: crewAppearance }); });

    expect(starter).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("나를 위해 만든 캐릭터")).not.toBeInTheDocument();
  });

  it("submits the selected appearance with the trimmed nickname and consumes the return target once", async () => {
    getSignupAvatar.mockResolvedValue({ appearance: crewAppearance });
    const mutateAsync = jest.fn().mockResolvedValue({ id: 12, crewName: "도담", memberType: "MEMBER" });
    useSignupMember.mockReturnValue({ mutateAsync, isPending: false });
    const user = userEvent.setup();
    renderRoute("/signup", <SignupPage />);

    const preset = AVATAR_PRESETS.find(({ id }) => id === "coral");
    await user.click(await screen.findByRole("button", { name: preset.name }));
    const personalCard = screen.getByRole("button", { name: crewName, exact: true });
    expect(personalCard).toHaveAttribute("aria-pressed", "false");
    expect(personalCard).toHaveAccessibleDescription("나를 위해 만든 캐릭터");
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
    const name = await screen.findByRole("textbox", { name: "닉네임" });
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
    const name = await screen.findByRole("textbox", { name: "닉네임" });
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
    await user.type(await screen.findByRole("textbox", { name: "닉네임" }), "자리");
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
