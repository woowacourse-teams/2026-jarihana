import { useRef, useState } from "react";
import { Button, Modal } from "../../../shared/ui/index.js";
import "./christmas-guide.css";

function InteractionKey() {
  return <>
    <span className="christmas-guide__keyboard"><kbd>E</kbd>를</span>
    <span className="christmas-guide__touch">행동 버튼을</span>
  </>;
}

function guideActivities(giftCount, wantedCount) {
  return [
    {
      id: "gifts", label: "선물 찾기", title: "선물 상자 찾기",
      action: "christmas_guide_gifts",
      steps: [
        ["눈밭으로 탐험을 떠나요", <><span className="christmas-guide__keyboard"><kbd>WASD</kbd>로</span>
          <span className="christmas-guide__touch">왼쪽 조이스틱으로</span> 아지트 밖을 돌아다니며 숨겨진 선물 상자 {giftCount}개를 찾아요.</>],
        ["찾은 상자를 열어요", <>가까이에서 상자를 바라보고 <InteractionKey /> 눌러 발견을 기록해요.</>],
        ["많이 찾아 상품에 도전해요", "이벤트가 끝나면 선물을 가장 많이 찾은 크루가 상품을 받아요."]
      ]
    },
    {
      id: "wanted", label: "눈사람 수배", title: "눈사람 현상수배",
      action: "christmas_guide_wanted",
      steps: [
        ["수배서에서 단서를 봐요", <>현황판에서 수배 눈사람 {wantedCount}마리의 생김새와 목격담을 확인해요.</>],
        ["닮은 눈사람을 지목해요", <>가까이에서 <InteractionKey /> 누르고 ‘지목하기’를 선택해요.</>],
        ["최초 발견에 도전해요", "수배서마다 진짜 수배 눈사람을 가장 먼저 찾은 크루의 이름이 남아요."]
      ]
    },
    {
      id: "tree", label: "트리 꾸미기", title: "크리스마스 트리 꾸미기",
      action: "christmas_guide_tree",
      steps: [
        ["마당의 트리로 가요", <>트리 가까이에서 트리를 바라보고 <InteractionKey /> 눌러요.</>],
        ["비어 있는 가지를 골라요", "트리에서 장식을 달고 싶은 가지를 선택해요."],
        ["장식이나 편지를 걸어요", "크루마다 하나씩 달 수 있어요. 다른 크루가 남긴 편지도 읽을 수 있어요."]
      ]
    },
    {
      id: "snowball", label: "눈덩이 놀이", title: "눈덩이 던지기",
      action: "christmas_guide_snowball",
      steps: [
        ["눈덩이를 골라요", <>
          빈손으로 서서 <span className="christmas-guide__keyboard"><kbd>2</kbd>를 눌러 눈덩이를 꺼내요.</span>
          <span className="christmas-guide__touch">놀이 도구에서 눈덩이를 골라요.</span>
        </>],
        ["크루를 향해 던져요", <>
          크루를 조준해 <span className="christmas-guide__keyboard">좌클릭해요.</span>
          <span className="christmas-guide__touch">‘눈 던지기’를 눌러요.</span> 시선을 살짝 올리면 더 멀리 날아가요.
        </>],
        ["맞으면 입구로 돌아가요", "눈덩이에 맞은 크루는 아지트 입구에서 다시 탐험을 시작해요."]
      ]
    }
  ];
}

export function ChristmasGuide({ giftCount, wantedCount, closeButtonText, onClose }) {
  const [page, setPage] = useState(0);
  const article = useRef(null);
  const activities = guideActivities(giftCount, wantedCount);
  const activity = activities[page];

  function showPage(index) {
    article.current.scrollTop = 0;
    setPage(index);
  }

  return <Modal open title="스타트랙 크리스마스" closeLabel="이벤트 가이드 닫기"
    closeAction="christmas_guide_close" panelClassName="christmas-guide clubhouse-dialog" onClose={onClose}>
    <nav className="christmas-guide__chapters" aria-label="이벤트 활동">
      {activities.map(({ id, label, action }, index) => (
        <button key={id} type="button" aria-pressed={index === page} data-ph-capture-attribute-action={action}
          onClick={() => showPage(index)}>{label}</button>
      ))}
    </nav>
    <div className="christmas-guide__article" ref={article}>
      <h3 className="christmas-guide__chapter-title" aria-live="polite">{activity.title}</h3>
      <ol className="christmas-guide__steps" key={activity.id}>
        {activity.steps.map(([heading, copy], index) => (
          <li key={heading}>
            <div className="christmas-guide__scene">
              <img src={`/game-assets/christmas/guide-${activity.id}-${index + 1}.webp`} alt="" width="448" height="448" />
              <span aria-hidden="true">{index + 1}</span>
            </div>
            <div className="christmas-guide__caption">
              <h4>{heading}</h4>
              <p>{copy}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
    <footer className="christmas-guide__footer">
      <div className="christmas-guide__navigation">
        {page > 0 && <Button variant="secondary" onClick={() => showPage(page - 1)}
          data-ph-capture-attribute-action="christmas_guide_previous">이전</Button>}
        {page < activities.length - 1 && <Button variant="secondary" onClick={() => showPage(page + 1)}
          data-ph-capture-attribute-action="christmas_guide_next">다음</Button>}
      </div>
      <Button onClick={onClose} data-ph-capture-attribute-action="christmas_guide_start">{closeButtonText}</Button>
    </footer>
  </Modal>;
}
