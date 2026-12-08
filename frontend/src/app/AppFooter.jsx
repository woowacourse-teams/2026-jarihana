import faviconImage from "../shared/assets/brand/jarihana-favicon.png";
import { PwaInstallGuide } from "../features/push/PwaInstallGuide.jsx";

export function AppFooter({ pwaGuideReference }) {
  return (
    <footer className="app-footer">
      <div className="app-footer__copy">
        <a className="app-footer__brand" data-ph-capture-attribute-action="group_home" href="/home">
          <img alt="" className="app-footer__brand-mark" src={faviconImage} />
          자리하나?
        </a>
        <p className="app-footer__tagline">함께 꾸민 우리 아지트에 가볍게 들러 놀다 가요.</p>
      </div>
      <nav aria-label="외부 링크와 앱 설치 안내" className="app-footer__social-links">
        <a
          className="app-footer__social-link"
          data-ph-capture-attribute-action="repository_open"
          href="https://github.com/woowacourse-teams/2026-jarihana.git"
          rel="noreferrer"
          target="_blank"
        >
          GitHub 저장소
        </a>
        <PwaInstallGuide ref={pwaGuideReference} triggerClassName="app-footer__social-link" />
      </nav>
    </footer>
  );
}
