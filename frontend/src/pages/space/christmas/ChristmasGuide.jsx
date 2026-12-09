import { Button, Modal } from "../../../shared/ui/index.js";
import { thumbs } from "./tree/tree-assets.js";
import "./christmas-guide.css";

export function ChristmasGuide({ giftCount, wantedCount, onClose }) {
  return <Modal open title="스타트랙 크리스마스" closeLabel="이벤트 가이드 닫기"
    closeAction="christmas_guide_close" panelClassName="christmas-guide" onClose={onClose}>
    <div className="christmas-guide__cover">
      <img src="/game-assets/christmas/event-guide.webp" alt="" width="1280" height="853" />
      <p>눈 덮인 아지트에서 혼자서도 즐기는 세 가지 놀이</p>
    </div>
    <div className="christmas-guide__body">
      <ul className="christmas-guide__activities">
        <li>
          <img src={thumbs.gift} alt="" width="54" height="54" />
          <h3>선물 상자 찾기</h3>
          <p>숨겨진 상자 {giftCount}개를 찾아요. 찾은 상자는 열린 채로 남아요. 가장 많이 찾은 크루에게 상품을 드려요.</p>
        </li>
        <li>
          <img className="christmas-guide__silhouette" src="/game-assets/christmas/wanted-snowman-round.png" alt="" width="54" height="54" />
          <h3>수배 눈사람 찾기</h3>
          <p>현황판의 수배서로 눈사람 {wantedCount}마리의 단서를 확인하고 지목해요. 수배서마다 최초 발견자가 기록돼요.</p>
        </li>
        <li>
          <img src={thumbs.bauble} alt="" width="54" height="54" />
          <h3>트리 꾸미기</h3>
          <p>트리 가까이에서 가지를 골라 장식이나 편지를 하나 걸어요. 다른 크루가 남긴 편지도 읽을 수 있어요.</p>
        </li>
      </ul>
      <footer className="christmas-guide__footer">
        <div>
          <p className="christmas-guide__keyboard"><kbd>WASD</kbd> 이동 <span>·</span> 가까이에서 바라보고 <kbd>E</kbd> 상호작용</p>
          <p className="christmas-guide__touch">왼쪽 조이스틱을 밀어서 이동하고, 가까이에서 행동 버튼을 눌러요.</p>
          <p>상단 현황과 마당 안내판에서 힌트와 크루 집계를 볼 수 있어요.</p>
        </div>
        <Button onClick={onClose} data-ph-capture-attribute-action="christmas_guide_start">탐험 시작</Button>
      </footer>
    </div>
  </Modal>;
}
