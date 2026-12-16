import { useId, useState } from "react";
import { ClubhouseNotice } from "../ClubhouseNotice.jsx";
import { Check, Minus, Users } from "lucide-react";
import { Button, Modal, Tabs } from "../../../shared/ui/index.js";
import { findSnowmanWinner } from "../../../features/group-space/christmasPlacement.js";
import { thumbs } from "./tree/tree-assets.js";
import "./christmas-status-board.css";

const giftDiscovery = {
  mine: { label: "내가 찾음", Icon: Check },
  crew: { label: "다른 크루가 찾음", Icon: Users },
  unseen: { label: "아직 미발견", Icon: Minus }
};

function GiftProgress({ gifts, state, memberId }) {
  const [showHint, setShowHint] = useState(false);
  const hintId = useId();
  const mine = new Set(state.myGiftIds);
  const findersByGift = new Map();
  let myNickname = "나";
  for (const finder of state.giftRanking) {
    if (String(finder.memberId) === String(memberId)) {
      myNickname = finder.nickname;
      continue;
    }
    for (const id of finder.giftIds ?? []) {
      const finders = findersByGift.get(id) ?? [];
      finders.push(finder);
      findersByGift.set(id, finders);
    }
  }
  const giftHint = gifts.find(({ id, hint }) => hint && !mine.has(id))?.hint;

  return <section className="christmas-status-gifts" aria-labelledby="christmas-board-gifts">
    <header className="christmas-status-card__header">
      <h3 id="christmas-board-gifts">선물 상자 발견 현황</h3>
      <strong className="christmas-status-gift-count" aria-label={`내가 찾은 선물 ${mine.size}개 / ${gifts.length}개`}>
        내 기록 {mine.size} / {gifts.length}
      </strong>
    </header>
    <ul className="christmas-status-gift-legend" aria-label="발견 표시 범례">
      {Object.entries(giftDiscovery).map(([discovery, { label, Icon }]) => <li key={discovery} data-discovery={discovery}>
        <Icon size={14} aria-hidden="true" />{label}
      </li>)}
    </ul>
    <ol className="christmas-status-gift-slots" aria-label="선물 상자별 발견 현황">
      {Array.from({ length: gifts.length }, (_, index) => {
        const number = index + 1;
        const id = `gift-${number}`;
        const foundByMe = mine.has(id);
        const finders = findersByGift.get(id) ?? [];
        const discovery = foundByMe ? "mine" : finders.length ? "crew" : "unseen";
        const { label } = giftDiscovery[discovery];
        const boxNumber = <span className="christmas-status-gift-number">
          {number}<span className="ui-sr-only">번 {label}</span>
        </span>;
        return <li key={id} data-discovery={discovery} title={`${number}번 · ${label}`}>
          <div className="christmas-status-gift-art">
            <img src={thumbs.gift} alt="" width="48" height="48" />
            {discovery !== "unseen" && <div className="christmas-status-gift-found">
              {boxNumber}
              <span aria-hidden="true">발견!</span>
              <span className="christmas-status-gift-finders">
                <span className="ui-sr-only">발견한 크루 닉네임</span>
                {foundByMe && <span>{myNickname}{myNickname !== "나" && " (나)"}</span>}
                {finders.map((finder) => <span key={finder.memberId}>{finder.nickname}</span>)}
              </span>
            </div>}
          </div>
          {discovery === "unseen" && boxNumber}
        </li>;
      })}
    </ol>
    <div className="christmas-status-reward">
      <p><strong>가장 많이 찾은 크루에게 상품을 드려요.</strong></p>
      <p className="christmas-status-note">이벤트 종료 시 크루 집계로 순위를 확인해요. 같은 개수라면 그 개수에 먼저 도달한 크루가 앞서요.</p>
    </div>
    <button className="christmas-status-clue-button" type="button" aria-expanded={showHint}
      aria-controls={hintId} data-ph-capture-attribute-action="christmas_status_gift_hint_toggle"
      onClick={() => setShowHint(!showHint)}>선물 힌트 {showHint ? "닫기" : "보기"}</button>
    <p className="christmas-status-hint" id={hintId} hidden={!showHint}>
      {mine.size === gifts.length ? "숨겨진 선물 상자를 모두 찾았어요." : giftHint ?? "남은 선물 상자에는 공개된 힌트가 없어요."}
    </p>
  </section>;
}

function WantedPoster({ poster, winner }) {
  const [showSighting, setShowSighting] = useState(false);
  const titleId = useId();
  const sightingId = useId();
  return <article className="christmas-status-poster" aria-labelledby={titleId}>
    <header className="christmas-status-card__header">
      <div><p className="christmas-status-eyebrow">현상수배</p><h3 id={titleId}>{poster.title}</h3></div>
      <span className="christmas-status-wanted-state" data-found={Boolean(winner)} aria-live="polite">
        {winner ? "발견!" : "수배 중"}
      </span>
    </header>
    <div className="christmas-status-wanted-details">
      <img className="christmas-status-wanted-portrait" data-found={Boolean(winner)} width="320" height="320"
        src={`/game-assets/christmas/${poster.portrait}`}
        alt={winner ? "정답 눈사람 사진" : "수배 눈사람 실루엣"} />
      <ul className="christmas-status-clues" aria-label="수배 눈사람 특징">
        {poster.clues.map((clue, index) => <li key={index}>{clue}</li>)}
      </ul>
    </div>
    <p className="christmas-status-winner"><span>최초 발견</span><strong>{winner?.nickname ?? "아직 없어요"}</strong></p>
    <button className="christmas-status-clue-button" type="button" aria-expanded={showSighting}
      aria-controls={sightingId} data-ph-capture-attribute-action="christmas_status_sighting_toggle"
      onClick={() => setShowSighting(!showSighting)}>목격담 {showSighting ? "닫기" : "보기"}</button>
    <p className="christmas-status-hint" id={sightingId} hidden={!showSighting}>
      {poster.sighting ?? "아직 등록된 목격담이 없어요."}
    </p>
  </article>;
}

function CrewRecords({ state, targets }) {
  return <div className="christmas-status-records">
    <h3>선물 찾기 순위</h3>
    {state.giftRanking.length ? <ol className="christmas-event-ranking">
      {state.giftRanking.map(({ memberId, rank, nickname, count, giftIds }) => <li key={memberId}>
        <span className="christmas-event-ranking__rank">{rank}위</span>
        <strong>{nickname}</strong>
        <span className="christmas-event-ranking__count">{count}개</span>
        {giftIds?.length > 0 && <span className="christmas-event-ranking__boxes">
          발견한 상자 · {giftIds.map((id) => `${id.slice("gift-".length)}번`).join(", ")}
        </span>}
      </li>)}
    </ol> : <p className="christmas-status-note">아직 선물을 찾은 크루가 없어요.</p>}
    <h3>수배 눈사람 최초 발견</h3>
    <dl className="christmas-status-finders">
      {targets.map(({ id, wantedPoster }) => <div key={id}>
        <dt>{wantedPoster.title}</dt><dd>{findSnowmanWinner(state, id)?.nickname ?? "수배 중"}</dd>
      </div>)}
    </dl>
  </div>;
}

export function ChristmasStatusBoard({ configuration, event, initialTab, memberId, onClose }) {
  const { state, queryFailed, reload } = event;
  const targets = configuration.wantedSnowmen;
  const posters = [...targets].sort((a, b) => Number(Boolean(findSnowmanWinner(state, a.id))) -
    Number(Boolean(findSnowmanWinner(state, b.id))));
  return <Modal open title={<>
    <img className="christmas-status-garland" src="/game-assets/christmas/board-garland.webp" alt="" />
    <img className="christmas-status-wreath" src={thumbs.wreath} alt="" width="44" height="44" />크리스마스 현황판
  </>} panelClassName="christmas-status-dialog clubhouse-dialog" onClose={onClose} closeAction="christmas_status_close">
    <div className="christmas-status-board" data-ph-private>
      {queryFailed && <div className="christmas-status-error">
        <ClubhouseNotice as="p" tone="error">이벤트 기록을 새로 불러오지 못했어요.</ClubhouseNotice>
        <Button variant="secondary" data-ph-capture-attribute-action="christmas_status_retry"
          onClick={() => void reload()}>다시 불러오기</Button>
      </div>}
      {!state && !queryFailed && <ClubhouseNotice as="p" tone="loading">기록을 불러오는 중이에요.</ClubhouseNotice>}
      {state && <Tabs defaultValue={initialTab} items={[
        { value: "gifts", label: "선물 상자", dataAction: "christmas_status_gifts_tab",
          content: <GiftProgress gifts={configuration.gifts} state={state} memberId={memberId} /> },
        { value: "wanted", label: "눈사람 수배", dataAction: "christmas_status_wanted_tab",
          content: <div className="christmas-status-posters">
            {posters.map(({ id, wantedPoster }) =>
              <WantedPoster key={id} poster={wantedPoster} winner={findSnowmanWinner(state, id)} />)}
          </div> },
        { value: "records", label: "크루 집계", dataAction: "christmas_status_records_tab",
          content: <CrewRecords state={state} targets={targets} /> }
      ]} />}
    </div>
  </Modal>;
}
