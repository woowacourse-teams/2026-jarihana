import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { BookOpen, Check, ChevronRight } from "lucide-react";
import { Button, Modal } from "../../../shared/ui/index.js";
import { findSnowmanWinner } from "../../../features/group-space/christmasPlacement.js";
import { ChristmasStatusBoard } from "./ChristmasStatusBoard.jsx";
import { ChristmasGuide } from "./ChristmasGuide.jsx";
import { thumbs } from "./tree/tree-assets.js";
import { createYardLetterDialog } from "./tree/tree-letter-dialog.js";
import "./christmas-activities.css";
import "./tree/tree-editor.css";

const TreeEditor = lazy(() => import("./ChristmasTreeEditor.jsx").then(({ ChristmasTreeEditor }) => ({ default: ChristmasTreeEditor })));

const completionContent = {
  gifts: {
    title: "선물 찾기 완료!",
    description: "우리 모임이 숨겨진 선물 상자를 모두 찾았어요.",
    image: "guide-gifts-3.webp",
    boardAction: "christmas_completion_gifts_open_board"
  },
  wanted: {
    title: "눈사람 수배 완료!",
    description: "모든 수배 눈사람의 최초 발견자가 기록됐어요.",
    image: "guide-wanted-3.webp",
    boardAction: "christmas_completion_wanted_open_board"
  }
};

function discoveredGiftIds(state) {
  const discovered = new Set(state?.myGiftIds);
  for (const { giftIds } of state?.giftRanking ?? []) {
    for (const id of giftIds ?? []) discovered.add(id);
  }
  return discovered;
}

export function useChristmasActivities(event, { active, configuration, guideReady }) {
  const [selection, setSelection] = useState(null);
  const [feedback, setFeedback] = useState("");
  const [openedGiftId, setOpenedGiftId] = useState(null);
  const inFlight = useRef(false);
  const guideShown = useRef(false);
  const previousProgress = useRef(null);
  const pendingCompletions = useRef([]);
  const state = event?.state;
  const giftCount = configuration?.gifts.length;
  const dialog = active ? selection : null;

  if (!active && selection) setSelection(null);

  useEffect(() => {
    if (!active) {
      guideShown.current = false;
      return;
    }
    if (!guideReady || selection || guideShown.current) return;
    const frame = requestAnimationFrame(() => {
      guideShown.current = true;
      setSelection((current) => current ?? { kind: "guide", openStatusOnClose: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [active, guideReady, selection]);

  useEffect(() => {
    if (!active) {
      previousProgress.current = null;
      pendingCompletions.current = [];
      return;
    }
    if (!state || !configuration) return;

    const giftIds = discoveredGiftIds(state);
    const targets = configuration.wantedSnowmen;
    const progress = {
      gifts: giftCount > 0 && configuration.gifts.every(({ id }) => giftIds.has(id)),
      personal: giftCount > 0 && state.myGiftIds.length === giftCount,
      wanted: targets.length > 0 && targets.every(({ id }) => findSnowmanWinner(state, id))
    };
    const previous = previousProgress.current;
    previousProgress.current = progress;
    const pending = pendingCompletions.current;
    if (previous && ((!previous.gifts && progress.gifts) || (!previous.personal && progress.personal))) {
      pending.push({ kind: "completion", topic: "gifts", count: giftCount, personal: progress.personal });
    }
    if (previous && !previous.wanted && progress.wanted) {
      pending.push({ kind: "completion", topic: "wanted", count: targets.length });
    }

    if (selection || !guideReady || !guideShown.current || !pending.length) return;
    const frame = requestAnimationFrame(() => {
      const next = pending.shift();
      setSelection(next);
      setFeedback("");
    });
    return () => cancelAnimationFrame(frame);
  }, [active, configuration, giftCount, guideReady, selection, state]);

  function dismiss() {
    setSelection((current) => current?.openStatusOnClose ? { kind: "screen", initialTab: "gifts" } : null);
  }

  function openCompletionBoard() {
    if (dialog?.kind === "completion") setSelection({ kind: "screen", initialTab: dialog.topic });
  }

  async function findGift(id) {
    if (inFlight.current || state.myGiftIds.includes(id)) return;
    inFlight.current = true;
    try {
      const result = await event.submit({ type: "FIND_GIFT", targetId: id });
      if (result.outcome === "GIFT_FOUND") setOpenedGiftId(id);
      setFeedback(result.outcome === "GIFT_ALREADY_FOUND"
        ? "이미 찾은 선물이에요."
        : `선물을 찾았어요! ${result.state.myGiftIds.length}/${giftCount}`);
    } catch {
      setFeedback("선물을 기록하지 못했어요. 다시 상호작용해 주세요.");
    } finally {
      inFlight.current = false;
    }
  }

  function interact(kind, id) {
    if (!active || dialog) return;
    if (kind === "guide") {
      guideShown.current = true;
      setSelection({ kind });
      return;
    }
    if (inFlight.current || event.saving) return;
    setFeedback("");
    if (kind === "tree") setSelection({ kind });
    else if (kind === "screen") setSelection({ kind, initialTab: id === "wanted" ? "wanted" : "gifts" });
    else if (!state) setSelection({ kind: "screen" });
    else if (kind === "gift") void findGift(id);
    else if (kind === "snowman") setSelection({ kind, id });
    else if (kind === "letter") {
      const record = state.ornaments.find((entry) => entry.slot === id && entry.message?.trim());
      if (record) setSelection({ kind, record });
    }
  }

  async function confirmSnowman() {
    if (dialog?.kind !== "snowman" || inFlight.current) return;
    inFlight.current = true;
    try {
      const { outcome, state: updated } = await event.submit({ type: "CHECK_SNOWMAN", targetId: dialog.id });
      if (outcome === "SNOWMAN_WON") setFeedback("수배 눈사람을 가장 먼저 찾았어요!");
      else if (outcome === "SNOWMAN_ALREADY_FOUND") setFeedback(`${findSnowmanWinner(updated, dialog.id)?.nickname ?? "다른 크루"} 님이 이미 이 눈사람을 찾았어요.`);
      else setFeedback("수배서 속 눈사람이 아니에요. 단서를 다시 확인해 보세요.");
      dismiss();
    } catch {
      setFeedback("지목을 기록하지 못했어요. 다시 시도해 주세요.");
    } finally {
      inFlight.current = false;
    }
  }

  async function saveOrnament(ornament) {
    const action = ornament ? {
      type: "SAVE_ORNAMENT", ornament: { slot: ornament.slot, type: ornament.type, message: ornament.message }
    } : { type: "REMOVE_ORNAMENT" };
    try {
      await event.submit(action);
    } catch (error) {
      if (error.status === 409) throw new Error("다른 사람이 이 가지에 먼저 장식을 달았어요. 다른 가지를 골라 주세요.");
      throw new Error("장식을 저장하지 못했어요. 다시 시도해 주세요.");
    }
  }

  return { dialog, feedback, openedGiftId, interact, dismiss, openCompletionBoard, confirmSnowman, saveOrnament };
}

function YardLetter({ record, canEdit, onSave, onClose }) {
  const host = useRef(null);
  const save = useRef(onSave);
  const close = useRef(onClose);
  useLayoutEffect(() => {
    save.current = onSave;
    close.current = onClose;
  }, [onSave, onClose]);
  useLayoutEffect(() => {
    const letter = createYardLetterDialog(host.current, {
      record, canEdit, onSave: (updated) => save.current(updated), onClose: () => close.current()
    });
    return () => letter.destroy();
  }, [record, canEdit]);
  return <div ref={host} data-ph-private />;
}

function ChristmasProgress({ state, gifts, targets, onOpen }) {
  const discoveredIds = discoveredGiftIds(state);
  const giftCount = gifts.length;
  const discoveredCount = gifts.filter(({ id }) => discoveredIds.has(id)).length;
  const wanted = targets.map(({ id, wantedPoster }) => ({
    poster: wantedPoster, found: Boolean(findSnowmanWinner(state, id))
  }));
  const next = wanted.find(({ found }) => !found) ?? wanted[0];
  const found = state ? wanted.filter((entry) => entry.found).length : undefined;
  const giftTotal = state ? discoveredCount : "–";
  const wantedTotal = found ?? "–";
  const giftsComplete = giftCount > 0 && discoveredCount === giftCount;
  const wantedComplete = wanted.length > 0 && found === wanted.length;

  return <div className="christmas-progress" role="group" aria-label="크리스마스 이벤트 현황">
    <button className="christmas-progress__tile christmas-progress__tile--gifts" type="button" aria-haspopup="dialog"
      aria-label={`선물 상자 현황 · 모임 전체 ${giftTotal}/${giftCount} 발견${giftsComplete ? " · 선물 찾기 완료" : ""}`}
      data-complete={giftsComplete} data-ph-capture-attribute-action="christmas_status_open"
      onClick={() => onOpen("screen", "gifts")}>
      <img src={thumbs.gift} alt="" width="30" height="30" />
      <span className="christmas-progress__detail">
        <span className="christmas-progress__label">선물 현황</span>
        {giftsComplete ? <span className="christmas-progress__complete">
          <Check size={12} aria-hidden="true" />완료! <small>{giftTotal}/{giftCount}</small>
        </span> : <strong className="christmas-progress__count">{giftTotal}<small>/{giftCount} 총 발견</small></strong>}
        <span className="christmas-progress__meter" aria-hidden="true">
          {Array.from({ length: giftCount }, (_, index) => <span key={index} data-found={index < discoveredCount} />)}
        </span>
      </span>
      <ChevronRight className="christmas-progress__arrow" aria-hidden="true" />
    </button>
    {next && <button className="christmas-progress__tile christmas-progress__tile--wanted" type="button" aria-haspopup="dialog"
      aria-label={`눈사람 수배 현황 · ${wantedTotal}/${wanted.length} 발견${wantedComplete ? " · 수배 완료" : ""}`}
      data-complete={wantedComplete}
      data-ph-capture-attribute-action="christmas_status_wanted_open" onClick={() => onOpen("screen", "wanted")}>
      <span className="christmas-progress__poster" data-found={next.found} aria-hidden="true">
        <img src={`/game-assets/christmas/${next.poster.portrait}`} alt="" width="26" height="26" />
      </span>
      <span className="christmas-progress__detail">
        <span className="christmas-progress__label">눈사람 수배</span>
        {wantedComplete ? <span className="christmas-progress__complete">
          <Check size={12} aria-hidden="true" />완료! <small>{wantedTotal}/{wanted.length}</small>
        </span> : <strong className="christmas-progress__count">{wantedTotal}<small>/{wanted.length} 발견</small></strong>}
      </span>
      <ChevronRight className="christmas-progress__arrow" aria-hidden="true" />
    </button>}
    <button className="christmas-progress__tile christmas-progress__tile--guide" type="button" aria-haspopup="dialog"
      aria-label="이벤트 가이드" data-ph-capture-attribute-action="christmas_guide_open"
      onClick={() => onOpen("guide")}>
      <BookOpen size={19} aria-hidden="true" />
      <span>가이드</span>
      <ChevronRight className="christmas-progress__arrow" aria-hidden="true" />
    </button>
  </div>;
}

function ChristmasCompletion({ topic, count, personal, onClose, onOpenBoard }) {
  const { title, description, image, boardAction } = completionContent[topic];
  return <Modal open title={title} description={personal ? "숨겨진 선물 상자를 모두 찾았어요." : description}
    panelClassName="christmas-completion"
    closeAction="christmas_completion_close" onClose={onClose}>
    <img className="christmas-completion__art" src={`/game-assets/christmas/${image}`} alt="" width="448" height="448" />
    <span className="christmas-completion__count"><Check size={18} aria-hidden="true" />{count} / {count} 발견</span>
    <div className="christmas-completion__actions">
      <Button variant="secondary" data-ph-capture-attribute-action={boardAction} onClick={onOpenBoard}>현황판 보기</Button>
      <Button data-ph-capture-attribute-action="christmas_completion_continue" onClick={onClose}>계속 탐험</Button>
    </div>
  </Modal>;
}

export function ChristmasActivities({ event, activities, configuration, memberId, showProgress }) {
  const { dialog, feedback, interact, dismiss, openCompletionBoard, confirmSnowman, saveOrnament } = activities;
  const { state, saving, queryFailed, reload } = event;
  const snowmanWinner = dialog?.kind === "snowman" ? findSnowmanWinner(state, dialog.id) : undefined;
  return <>
    {(showProgress || dialog?.kind === "guide" || dialog?.kind === "completion") && <ChristmasProgress state={state} gifts={configuration.gifts} targets={configuration.wantedSnowmen}
      onOpen={interact} />}
    {dialog?.kind === "guide" && <ChristmasGuide giftCount={configuration.gifts.length} wantedCount={configuration.wantedSnowmen.length}
      closeButtonText={dialog.openStatusOnClose ? "현황판 보기" : "탐험 시작"} onClose={dismiss} />}
    {dialog?.kind === "completion" && <ChristmasCompletion topic={dialog.topic} count={dialog.count} personal={dialog.personal}
      onClose={dismiss} onOpenBoard={openCompletionBoard} />}
    {feedback && dialog?.kind !== "snowman" && dialog?.kind !== "completion" && <p className="christmas-event-notice" role="status" data-ph-private>{feedback}</p>}
    {dialog?.kind === "tree" && !state && <Modal open title="트리 꾸미기" onClose={dismiss} closeAction="christmas_tree_close">
      {queryFailed ? <>
        <p role="alert">트리의 장식과 편지를 불러오지 못했어요.</p>
        <Button variant="secondary" data-ph-capture-attribute-action="christmas_tree_retry"
          onClick={() => void reload()}>다시 불러오기</Button>
      </> : <p role="status">트리의 장식과 편지를 불러오는 중이에요.</p>}
    </Modal>}
    {dialog?.kind === "tree" && state && <Suspense fallback={<Modal open title="트리 꾸미기" onClose={dismiss}
      closeAction="christmas_tree_close"><p role="status">트리를 불러오는 중이에요.</p></Modal>}>
      <TreeEditor initial={state.ornaments.find((entry) => String(entry.memberId) === String(memberId))}
        ornaments={state.ornaments} currentMemberId={memberId} onSave={saveOrnament} onClose={dismiss} />
    </Suspense>}
    {dialog?.kind === "letter" && <YardLetter record={dialog.record}
      canEdit={String(dialog.record.memberId) === String(memberId)} onClose={dismiss}
      onSave={(record) => {
        const current = state?.ornaments.find((entry) => entry.memberId === record.memberId);
        if (current?.slot !== record.slot || current.type !== record.type) {
          throw new Error("트리에서 편지 위치가 바뀌었어요. 편지를 다시 열어 주세요.");
        }
        return saveOrnament(record);
      }} />}
    {dialog?.kind === "snowman" && <Modal open title="이 눈사람을 지목할까요?"
      description="현황판의 수배서와 생김새를 비교해 보세요."
      closeAction="christmas_snowman_cancel" onClose={dismiss} dismissible={!saving}>
      {feedback && <p role="alert">{feedback}</p>}
      {snowmanWinner ? <p data-ph-private>{snowmanWinner.nickname} 님이 이 눈사람을 먼저 찾았어요.</p> :
        <div className="ui-dialog__actions">
          <Button data-ph-capture-attribute-action="christmas_snowman_submit" pending={saving} onClick={confirmSnowman}>지목하기</Button>
        </div>}
    </Modal>}
    {dialog?.kind === "screen" && <ChristmasStatusBoard configuration={configuration} event={event}
      initialTab={dialog.initialTab} memberId={memberId} onClose={dismiss} />}
  </>;
}
