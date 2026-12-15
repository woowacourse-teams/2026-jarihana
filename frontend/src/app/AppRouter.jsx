import { useQueryClient } from "@tanstack/react-query";
import { Suspense } from "react";
import {
  createBrowserRouter,
  createRoutesFromElements,
  Navigate,
  Route,
  Routes,
  ScrollRestoration,
  useLocation
} from "react-router";
import { RouterProvider } from "react-router/dom";

import { GroupMusicProvider } from "../features/group-music/index.js";
import { GroupTransitionProvider } from "../pages/groups/GroupTransition.jsx";
import { lazyNamed, loadWithChunkRetry } from "../shared/lazy";
import { Skeleton } from "../shared/ui";
import { AnalyticsBridge } from "./AnalyticsBridge";
import { AppShell } from "./AppShell";
import { AuthGuard } from "./AuthGuard";
import { LeaderGuard } from "./LeaderGuard";
import { RouteErrorPage } from "./RouteErrorPage";
import { createGroupBrowseLoader, createGroupDetailLoader, shouldRevalidateGroupBrowse } from "./routeLoaders";
import { routeRegistry } from "./routes";
import { SignupGuard } from "./SignupGuard";

const loadAccountPages = () => import("../pages/account/index.js");
const loadActivityPostPages = () => import("../pages/activity-posts/index.js");
const loadGroupEditorPages = () => import("../pages/group-editor/index.jsx");
const loadGroupPages = () => import("../pages/groups/index.js");
const loadLandingFeaturePages = () => import("../pages/landing/LandingFeaturePages.jsx");
const loadManagePages = () => import("../pages/manage/index.js");
const loadProposalPages = () => import("../pages/proposals/index.js");

const loadNotificationPages = () => import("../pages/notifications/index.jsx");
export const lazyPageRegistry = Object.freeze({
  ShopPage: lazyNamed(() => import("../pages/shop/ShopPage.jsx"), "ShopPage"),
  GamesPage: lazyNamed(() => import("../pages/games/index.jsx"), "GamesPage"),
  ChairStackPage: lazyNamed(() => import("../pages/games/ChairStackPage.jsx"), "ChairStackPage"),
  GomokuLobbyPage: lazyNamed(() => import("../pages/games/index.jsx"), "GomokuLobbyPage"),
  GomokuRoomPage: lazyNamed(() => import("../pages/games/index.jsx"), "GomokuRoomPage"),
  GomokuObservationPage: lazyNamed(() => import("../pages/games/index.jsx"), "GomokuObservationPage"),
  GomokuInvitationPage: lazyNamed(() => import("../pages/games/index.jsx"), "GomokuInvitationPage"),

  AvatarPage: lazyNamed(loadAccountPages, "AvatarPage"),
  StickHalvingRoomPage: lazyNamed(() => import("../pages/games/StickHalvingRoomPage.jsx"), "StickHalvingRoomPage"),
  RhythmHarpoonEntryPage: lazyNamed(
    () => import("../pages/games/RhythmHarpoonEntryPage.jsx"),
    "RhythmHarpoonEntryPage"
  ),
  RhythmHarpoonSinglePage: lazyNamed(
    () => import("../pages/games/RhythmHarpoonSinglePage.jsx"),
    "RhythmHarpoonSinglePage"
  ),
  RhythmHarpoonLessonPage: lazyNamed(
    () => import("../pages/games/RhythmHarpoonLessonPage.jsx"),
    "RhythmHarpoonLessonPage"
  ),
  RhythmHarpoonPage: lazyNamed(() => import("../pages/games/RhythmHarpoonPage.jsx"), "RhythmHarpoonPage"),
  RhythmHarpoonChallengePage: lazyNamed(
    () => import("../pages/games/RhythmHarpoonChallengePage.jsx"),
    "RhythmHarpoonChallengePage"
  ),
  RhythmBattleLobbyPage: lazyNamed(() => import("../pages/games/RhythmBattlePages.jsx"), "RhythmBattleLobbyPage"),
  RhythmBattleRoomPage: lazyNamed(() => import("../pages/games/RhythmBattlePages.jsx"), "RhythmBattleRoomPage"),
  RhythmBattleInvitationPage: lazyNamed(
    () => import("../pages/games/RhythmBattlePages.jsx"),
    "RhythmBattleInvitationPage"
  ),
  ChatPage: lazyNamed(() => import("../pages/chat/ChatPage.jsx"), "ChatPage"),
  InvitationPage: lazyNamed(() => import("../pages/invitations/index.jsx"), "InvitationPage"),
  NotificationOpenPage: lazyNamed(loadNotificationPages, "NotificationOpenPage"),
  ActivityPostsPage: lazyNamed(loadActivityPostPages, "ActivityPostsPage"),
  AnnouncementDetailPage: lazyNamed(loadGroupPages, "AnnouncementDetailPage"),
  GroupBrowsePage: lazyNamed(loadGroupPages, "GroupBrowsePage"),
  GroupCreatePage: lazyNamed(loadGroupEditorPages, "NewGroupPage"),
  GroupDetailPage: lazyNamed(loadGroupPages, "GroupDetailPage"),
  GroupManagePage: lazyNamed(loadGroupEditorPages, "GroupManagePage"),
  GroupMembersManagePage: lazyNamed(loadManagePages, "ManageMembersPage"),
  GroupRecruitmentHistoryManagePage: lazyNamed(
    loadManagePages,
    "ManageRecruitmentHistoryPage"
  ),
  GroupRecruitmentsManagePage: lazyNamed(loadManagePages, "ManageRecruitmentsPage"),
  GroupsPage: lazyNamed(loadGroupPages, "GroupsPage"),
  HomePage: lazyNamed(() => import("../pages/HomePage.jsx"), "HomePage"),
  LandingPage: lazyNamed(() => import("../pages/landing/LandingPage.jsx"), "LandingPage"),
  DemodayLandingPage: lazyNamed(() => import("../pages/landing/DemodayLandingPage.jsx"), "DemodayLandingPage"),
  LandingJoinPage: lazyNamed(loadLandingFeaturePages, "LandingJoinPage"),
  LandingCreatePage: lazyNamed(loadLandingFeaturePages, "LandingCreatePage"),
  LandingSparringPage: lazyNamed(loadLandingFeaturePages, "LandingSparringPage"),
  LandingGamesPage: lazyNamed(loadLandingFeaturePages, "LandingGamesPage"),
  MyGroupsPage: lazyNamed(loadAccountPages, "MyGroupsPage"),
  MyPage: lazyNamed(loadAccountPages, "MyPage"),
  MyPointsPage: lazyNamed(loadAccountPages, "MyPointsPage"),
  MyRegistrationsPage: lazyNamed(loadAccountPages, "MyRegistrationsPage"),
  NotFoundPage: lazyNamed(() => import("../pages/index.js"), "NotFoundPage"),
  OAuthCallbackPage: lazyNamed(loadAccountPages, "OAuthCallbackPage"),
  PeperoDayEventPage: lazyNamed(() => import("../pages/events/PeperoDayEventPage.jsx"), "PeperoDayEventPage"),
  ProposalBoardPage: lazyNamed(loadProposalPages, "ProposalBoardPage"),
  ProposalCreatePage: lazyNamed(loadProposalPages, "ProposalCreatePage"),
  ProposalDetailPage: lazyNamed(loadProposalPages, "ProposalDetailPage"),
  RecruitmentDetailPage: lazyNamed(loadGroupPages, "RecruitmentDetailPage"),
  RegistrationManagePage: lazyNamed(loadManagePages, "ManageRegistrationsPage"),
  ShowcasePage: lazyNamed(() => import("../pages/ShowcasePage.jsx"), "ShowcasePage"),
  SparringDetailPage: lazyNamed(() => import("../pages/sparring/SparringDetailPage.jsx"), "SparringDetailPage"),
  SparringPage: lazyNamed(() => import("../pages/sparring/SparringPage.jsx")),
  SignupPage: lazyNamed(loadAccountPages, "SignupPage"),
  SpaceStudioPage: lazyNamed(() => import("../pages/space/SpaceStudioPage.jsx"), "StandaloneSpaceStudioPage")
});

function PageLoading() {
  return (
    <div className="route-loading">
      <Skeleton aria-label="페이지 불러오는 중" />
    </div>
  );
}

function guardedPage(access, Page) {
  const page = (
    <Suspense fallback={<PageLoading />}>
      <Page />
    </Suspense>
  );

  if (access === "member") {
    return <AuthGuard>{page}</AuthGuard>;
  }

  if (access === "leader") {
    return <LeaderGuard>{page}</LeaderGuard>;
  }

  if (access === "signup") {
    return <SignupGuard>{page}</SignupGuard>;
  }

  return page;
}

function RouteRedirect({ to }) {
  const { hash, search } = useLocation();
  return <Navigate replace to={{ pathname: to, search, hash }} />;
}

export function createAppRouteElements(pageRegistry, loaders = {}) {
  return routeRegistry.map((route) => {
    if (route.redirectTo) {
      return <Route element={<RouteRedirect to={route.redirectTo} />} key={route.path} path={route.path} />;
    }

    const Page = pageRegistry[route.page];
    if (!Page) {
      throw new Error(`등록되지 않은 페이지 export: ${route.page}`);
    }

    if (["GroupBrowsePage", "GroupDetailPage"].includes(route.page) && loaders[route.page]) {
      return (
        <Route
          key={route.path}
          lazy={async () => {
            const module = await loadWithChunkRetry(loadGroupPages);
            return { element: guardedPage(route.access, module[route.page]) };
          }}
          loader={loaders[route.page]}
          shouldRevalidate={route.page === "GroupBrowsePage" ? shouldRevalidateGroupBrowse : undefined}
          path={route.path}
        />
      );
    }

    return <Route element={guardedPage(route.access, Page)} key={route.path} path={route.path} />;
  });
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<GroupMusicProvider><AppShell /></GroupMusicProvider>}>{createAppRouteElements(lazyPageRegistry)}</Route>
    </Routes>
  );
}

function RouterLayout() {
  return (
    <>
      <AnalyticsBridge />
      <GroupTransitionProvider>
        <GroupMusicProvider><AppShell /></GroupMusicProvider>
      </GroupTransitionProvider>
      <ScrollRestoration />
    </>
  );
}

const browserRouters = new WeakMap();

export function AppRouter() {
  const queryClient = useQueryClient();
  let router = browserRouters.get(queryClient);

  if (!router) {
    router = createBrowserRouter(
      createRoutesFromElements(
        <Route
          element={<RouterLayout />}
          errorElement={<RouteErrorPage />}
          hydrateFallbackElement={
            <AppShell>
              <PageLoading />
            </AppShell>
          }
        >
          {createAppRouteElements(lazyPageRegistry, {
            GroupBrowsePage: createGroupBrowseLoader(queryClient),
            GroupDetailPage: createGroupDetailLoader(queryClient)
          })}
        </Route>
      )
    );
    browserRouters.set(queryClient, router);
  }

  return <RouterProvider router={router} />;
}
