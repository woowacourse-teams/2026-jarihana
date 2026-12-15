import { useEffect, useState } from "react";
import { useRouteError } from "react-router";

import { isChunkLoadError } from "../shared/lazy";
import { Button, ErrorState } from "../shared/ui";

function entryScript(page) {
  return page.querySelector('script[src^="/assets/main."]')?.getAttribute("src");
}

async function reloadIfUpdated(signal) {
  const current = entryScript(document);
  if (!current) return false;

  const response = await fetch("/index.html", { cache: "no-store", redirect: "error", signal });
  if (!response.ok) return false;
  const latest = entryScript(new DOMParser().parseFromString(await response.text(), "text/html"));
  if (signal.aborted || !latest || latest === current) return false;

  // 새로고침 뒤에도 이전 HTML을 받으면 같은 방문 기록에서 자동 새로고침을 반복하지 않는다.
  window.history.replaceState({ ...window.history.state, chunkReloaded: true }, "");
  window.location.reload();
  return true;
}

export function RouteErrorPage() {
  const error = useRouteError();
  const chunkFailed = isChunkLoadError(error);
  const [checking, setChecking] = useState(
    () => chunkFailed && navigator.onLine && !window.history.state?.chunkReloaded
  );

  useEffect(() => {
    if (!checking) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      controller.abort();
      setChecking(false);
    }, 3000);

    reloadIfUpdated(controller.signal)
      .catch(() => false)
      .then((reloading) => {
        if (!reloading && !controller.signal.aborted) setChecking(false);
      });
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [checking]);

  return (
    <main className="route-error">
      {checking ? (
        <p role="status">새 버전을 확인하고 있어요.</p>
      ) : (
        <div role="alert">
          <h1 className="ui-sr-only">자리하나</h1>
          <ErrorState
            title="페이지를 열지 못했어요"
            description={chunkFailed ? "인터넷 연결을 확인하고 다시 시도해 주세요." : "잠시 후 다시 시도해 주세요."}
            action={
              <div className="route-error__actions">
                <Button data-ph-capture-attribute-action="route_reload" onClick={() => window.location.reload()}>
                  다시 불러오기
                </Button>
                <a
                  className="ui-button ui-button--secondary ui-button--md"
                  data-ph-capture-attribute-action="group_home"
                  href="/home"
                >
                  홈으로
                </a>
              </div>
            }
          />
        </div>
      )}
    </main>
  );
}
