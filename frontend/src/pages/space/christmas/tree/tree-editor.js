import { createTreeScene } from "./tree-scene.js";
import { letterDialogMarkup, noteLimit, setLetterMode } from "./tree-letter-dialog.js";
import { thumbs } from "./tree-assets.js";
import { christmasOrnaments as ornaments } from "../../../../features/group-space/christmasOrnaments.js";

const bandNames = { all: "전체", top: "꼭대기", middle: "가운데", bottom: "아래" };

const editorMarkup = `
<svg class="tree-symbols" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs>
<symbol id="tree-editor-i-pin" viewBox="0 0 24 24"><path d="M19 10c0 4.6-7 11-7 11S5 14.6 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.2"/></symbol>
<symbol id="tree-editor-i-star" viewBox="0 0 24 24"><path d="m12 2 2.3 6.8 7.1 1-5.6 4.4 1.4 7-5.2-3.8-5.2 3.8 1.4-7-5.6-4.4 7.1-1z"/></symbol>
<symbol id="tree-editor-i-bauble" viewBox="0 0 24 24"><circle cx="12" cy="14" r="7"/><path d="M9 7V5h6v2m-3-2c-3-3 2-5 2-2.5M7.5 13c.3-1.4 1-2.3 2.2-2.9"/></symbol>
<symbol id="tree-editor-i-turn-left" viewBox="0 0 24 24"><path d="m7 6-4 4 4 4M3 10h10a6 6 0 0 1 6 6v2"/></symbol>
<symbol id="tree-editor-i-turn-right" viewBox="0 0 24 24"><path d="m17 6 4 4-4 4m4-4H11a6 6 0 0 0-6 6v2"/></symbol>
<symbol id="tree-editor-i-drag" viewBox="0 0 24 24"><path d="m5 8-3 3 3 3m14-6 3 3-3 3M3 11h18"/><path d="M9 16c2 2 4 2 6 0"/></symbol>
</defs></svg>
<div class="tree-studio">
<section class="tree-stage" aria-label="회전 가능한 크리스마스트리">
<div id="tree-editor-tree-canvas" aria-label="트리와 장식 자리"></div>
<div class="tree-stage-top"><div class="tree-height-switch" role="group" aria-label="트리 높이"><button type="button" data-band="all" aria-pressed="true">전체</button><button type="button" data-band="top" aria-pressed="false">꼭대기</button><button type="button" data-band="middle" aria-pressed="false">가운데</button><button type="button" data-band="bottom" aria-pressed="false">아래</button></div><button type="button" class="tree-find" id="find-saved" hidden><svg class="tree-icon"><use href="#tree-editor-i-pin"/></svg>내 장식 보기</button></div>
<div class="tree-stage-bottom"><div class="tree-gesture"><svg class="tree-icon"><use href="#tree-editor-i-drag"/></svg>드래그로 회전</div><div class="tree-rotation" role="group" aria-label="트리 회전"><button type="button" data-turn="-30" title="왼쪽으로 회전" aria-label="왼쪽으로 회전"><svg class="tree-icon"><use href="#tree-editor-i-turn-left"/></svg></button><button type="button" data-turn="30" title="오른쪽으로 회전" aria-label="오른쪽으로 회전"><svg class="tree-icon"><use href="#tree-editor-i-turn-right"/></svg></button></div></div>
<div id="tree-editor-loading" class="tree-load-state" role="status"><svg class="tree-icon"><use href="#tree-editor-i-star"/></svg><span>트리와 장식을 불러오는 중…</span></div>
</section>
<aside class="tree-panel" aria-label="트리 장식과 편지">
<div class="tree-panel-tabs" role="tablist" aria-label="트리 메뉴">
<button id="tree-editor-ornaments-tab" type="button" role="tab" aria-controls="tree-editor-ornaments-panel" aria-selected="true" data-tab="ornaments">장식함</button>
<button id="tree-editor-letters-tab" type="button" role="tab" aria-controls="tree-editor-letters-panel" aria-selected="false" tabindex="-1" data-tab="letters">편지</button>
</div>
<section id="tree-editor-ornaments-panel" role="tabpanel" aria-labelledby="tree-editor-ornaments-tab">
<div class="tree-panel-heading"><div class="tree-heading-symbol"><svg class="tree-icon"><use href="#tree-editor-i-bauble"/></svg></div><h2 id="tree-editor-panel-title">장식함</h2></div>
<p id="tree-editor-panel-hint">트리를 돌려 장식을 걸 가지를 골라 주세요.</p><hr>
<div class="tree-palette-title" id="tree-editor-palette-title">장식 고르기</div>
<div class="tree-palette" id="tree-editor-palette" role="group" aria-labelledby="tree-editor-palette-title"></div>
<section class="tree-note tree-note-preview" id="tree-editor-note-preview" aria-labelledby="tree-editor-note-title" hidden>
  <div class="tree-note-heading"><h3 id="tree-editor-note-title">트리에 남길 편지</h3><button type="button" id="edit-note" aria-haspopup="dialog" aria-controls="tree-editor-crew-note" aria-expanded="false">편지 쓰기</button></div>
</section>
<div class="tree-action-area"><p id="tree-editor-message" class="tree-message" role="status" aria-live="polite"></p><div id="tree-editor-actions" class="tree-buttons"></div></div>
</section>
<section id="tree-editor-letters-panel" role="tabpanel" aria-labelledby="tree-editor-letters-tab" hidden>
<h2 class="tree-letters-heading">트리에 도착한 편지</h2>
<p id="tree-editor-letters-empty">아직 도착한 편지가 없어요.</p>
<ul id="tree-editor-letters-list" class="tree-letters-list"></ul>
</section>
</aside></div>
${letterDialogMarkup}
<dialog class="tree-decoration-confirm" id="tree-editor-decoration-confirm" role="alertdialog"
  aria-labelledby="tree-editor-confirm-title" aria-describedby="tree-editor-confirm-copy">
  <h3 id="tree-editor-confirm-title"></h3>
  <p id="tree-editor-confirm-copy"></p>
  <div class="tree-buttons">
    <button type="button" id="cancel-decoration-action" class="tree-action" autofocus>취소</button>
    <button type="button" id="confirm-decoration-action" class="tree-save"></button>
  </div>
</dialog>
`;

export function createTreeEditor(
  root,
  { initial = null, ornaments: sharedOrnaments = [], currentMemberId, onSave, onBusyChange } = {}
) {
  root.classList.add("tree-editor");
  root.innerHTML = editorMarkup;
  const actionById = {
    "find-saved": "christmas_tree_find_own",
    "edit-note": "christmas_letter_write",
    "cancel-decoration-action": "christmas_tree_decoration_confirm_cancel",
    "tree-editor-ornaments-tab": "christmas_tree_ornaments_tab",
    "tree-editor-letters-tab": "christmas_tree_letters_tab"
  };
  for (const [id, action] of Object.entries(actionById)) {
    root.querySelector("#" + id).dataset.phCaptureAttributeAction = action;
  }
  for (const button of root.querySelectorAll("[data-band]"))
    button.dataset.phCaptureAttributeAction = "christmas_tree_height_select";
  for (const button of root.querySelectorAll("[data-turn]"))
    button.dataset.phCaptureAttributeAction = "christmas_tree_turn";
  const ui = Object.fromEntries(
    [
      "tree-canvas",
      "panel-title",
      "panel-hint",
      "palette-title",
      "palette",
      "actions",
      "message",
      "loading",
      "note-input",
      "note-count",
      "note-preview",
      "crew-note",
      "crew-author",
      "crew-text",
      "letter-form",
      "letter-label",
      "letter-seal",
      "letter-actions",
      "letter-error",
      "ornaments-panel",
      "letters-panel",
      "letters-list",
      "letters-empty",
      "decoration-confirm",
      "confirm-title",
      "confirm-copy"
    ].map((id) => [id, root.querySelector("#tree-editor-" + id)])
  );
  ui["find-saved"] = root.querySelector("#find-saved");
  ui["edit-note"] = root.querySelector("#edit-note");
  ui["edit-open-letter"] = root.querySelector("#edit-open-letter");
  ui["save-letter"] = root.querySelector("#save-letter");
  const tabButtons = [...root.querySelectorAll("[data-tab]")];
  const bandButtons = [...root.querySelectorAll("[data-band]")];
  const turnButtons = [...root.querySelectorAll("[data-turn]")];
  const letterDialog = ui["crew-note"];
  const decorationDialog = ui["decoration-confirm"];
  const confirmButton = root.querySelector("#confirm-decoration-action");
  const abort = new AbortController();

  let scene;
  let initialized = false;
  let readingMemberId = null;
  let slots;
  let saved = null;
  let crew = [];
  let letterTrigger = null;
  let writingSavedLetter = false;
  let pressedBackdrop = false;
  let draft = {};
  let editing = true;
  let confirmation = null;
  let activeBand = "all";
  let activeTab = "ornaments";
  let lettersSignature = "";
  let saving = false;
  let statusText = "";
  let statusTone = "";

  function isOwn(record) {
    return currentMemberId != null && String(record.memberId) === String(currentMemberId);
  }
  function decorationOf(record) {
    const slot = slots?.get(String(record?.slot));
    if (!slot || !Object.hasOwn(ornaments, record?.type)) return null;
    const message =
      typeof record.message === "string" ? record.message.slice(0, noteLimit).trim() : "";
    return { slot: slot.id, type: record.type, ...(message ? { message } : {}) };
  }
  function updateOrnaments(records) {
    sharedOrnaments = records;
    crew = records.filter((record) => !isOwn(record) && (!slots || slots.has(record.slot)));
    if (scene) {
      if (initialized && !saving) {
        saved = decorationOf(records.find(isOwn));
        if (!editing || draft.slot == null) {
          editing = !saved;
          draft = {};
        }
      }
      if (letterDialog.open && ui["note-input"].hidden && readingMemberId != null) {
        const record = records.find(
          (record) => String(record.memberId) === String(readingMemberId)
        );
        if (record?.message) {
          ui["crew-author"].textContent = record.author || "나";
          ui["crew-text"].textContent = record.message;
        } else closeLetter(true);
      }
      syncScene();
      paint();
    }
  }
  async function persist(record) {
    saving = true;
    onBusyChange?.(true);
    status("저장하고 있어요.");
    ui["letter-error"].hidden = true;
    paint();
    try {
      await onSave(record);
      return !abort.signal.aborted;
    } catch (error) {
      if (abort.signal.aborted) return false;
      const message = error?.message || "저장하지 못했어요. 잠시 후 다시 시도해 주세요.";
      status(message, "warn");
      ui["letter-error"].textContent = message;
      ui["letter-error"].hidden = false;
      return false;
    } finally {
      saving = false;
      onBusyChange?.(false);
      if (!abort.signal.aborted) {
        for (const control of root.querySelectorAll("button,textarea")) control.disabled = false;
        paint();
        updateLetterInput();
      }
    }
  }
  function status(text = "", tone = "") {
    statusText = text;
    statusTone = tone;
  }
  function selectBand(band) {
    activeBand = band;
    bandButtons.forEach((button) =>
      button.setAttribute("aria-pressed", String(button.dataset.band === band))
    );
  }
  function changed(next = draft) {
    return (
      (next.slot ?? null) !== (saved?.slot ?? null) ||
      (next.type ?? null) !== (saved?.type ?? null) ||
      (next.message?.trim() ?? "") !== (saved?.message ?? "")
    );
  }
  function slotName(id) {
    const slot = slots?.get(String(id));
    return slot ? (bandNames[slot.band] || "선택한 가지") + " 가지" : "가지 선택 전";
  }
  function focusSlot(id) {
    const slot = slots.get(String(id));
    if (!slot) return;
    selectBand(slot.band);
    scene.setBand(slot.band);
    scene.focusSlot(slot.id);
  }
  function syncScene() {
    if (!scene) return;
    const showingOrnaments = activeTab === "ornaments";
    const selection = showingOrnaments && editing && draft.type ? draft : saved;
    const canReadOwn = !showingOrnaments ||
      (saved?.type === "letter" && selection?.type === "letter" && selection.slot === saved.slot);
    const own = selection && !canReadOwn ? { slot: selection.slot, type: selection.type } : selection;
    scene.setEditing(showingOrnaments);
    scene.setDecorations(own ? [...crew, own] : crew);
    scene.setSelected(showingOrnaments ? ((editing ? draft.slot : saved?.slot) ?? null) : null);
    scene.setOwnSlot(own?.slot ?? null, ownAuthor(), canReadOwn);
  }
  function button(id, label, main = false, disabled = false, danger = false) {
    const actions = {
      "cancel-edit": "christmas_tree_edit_cancel",
      "apply-ornament": "christmas_tree_save",
      "remove-saved": "christmas_tree_remove",
      "edit-saved": "christmas_tree_edit_ornament"
    };
    return (
      '<button data-ph-capture-attribute-action="' +
      actions[id] +
      '" id="' +
      id +
      '" type="button" class="' +
      (main ? "tree-save" : "tree-action") +
      (danger ? " tree-danger" : "") +
      '"' +
      (disabled ? " disabled" : "") +
      ">" +
      label +
      "</button>"
    );
  }

  function paint() {
    const ready = Boolean(scene);
    const selected = editing ? draft : saved;
    for (const tab of tabButtons) {
      const selected = tab.dataset.tab === activeTab;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
    }
    ui["ornaments-panel"].hidden = activeTab !== "ornaments";
    ui["letters-panel"].hidden = activeTab !== "letters";
    paintLetters();
    root.dataset.mode = editing ? "edit" : "view";
    root.dataset.savedSlot = saved ? String(saved.slot) : "";
    ui["panel-title"].textContent = editing ? "장식함" : "내 장식";
    if (!editing) ui["panel-hint"].textContent = "다른 가지를 누르면 내 장식을 옮길 수 있어요.";
    else if (draft.slot == null)
      ui["panel-hint"].textContent = "트리를 돌려 장식을 걸 빈 가지를 먼저 골라 주세요.";
    else ui["panel-hint"].textContent = "선택한 가지에 달 장식을 골라 주세요.";
    ui["palette-title"].textContent = !editing && saved ? "내 장식 바꾸기" : "장식 고르기";
    for (const tile of ui.palette.children) {
      tile.disabled = !ready || !editing || draft.slot == null;
      tile.setAttribute("aria-pressed", String(editing && draft.type === tile.dataset.type));
    }
    ui["find-saved"].hidden = !saved || (editing && draft.slot != null && changed());
    ui["note-preview"].hidden = !ready || !selected?.type || selected.type === "letter" || Boolean(saved?.message);
    ui["edit-note"].disabled = selected?.slot == null || !selected?.type;
    const actions = editing
      ? button("cancel-edit", "취소", false, !ready) +
        button("apply-ornament", saved && draft.slot === saved.slot ? "변경 저장" : "여기에 달기",
          true, !ready || draft.slot == null || !draft.type || !changed())
      : button("edit-saved", "장식 바꾸기") + button("remove-saved", "장식 떼기", true, false, true);
    if (ui.actions.innerHTML !== actions) {
      const active = root.ownerDocument.activeElement;
      const restoreFocus = ui.actions.contains(active);
      ui.actions.innerHTML = actions;
      if (restoreFocus) {
        const next =
          [...ui.actions.children].find((button) => button.id === active.id && !button.disabled) ??
          ui.actions.querySelector(".tree-save:not(:disabled)") ??
          ui.actions.querySelector("button:not(:disabled)");
        next?.focus({ preventScroll: true });
      }
    }
    ui.message.className = "tree-message" + (statusTone ? " tree-" + statusTone : "");
    ui.message.textContent = statusText;
    root.dataset.ready = String(ready);
    ui.loading.hidden = ready;
    for (const control of [...bandButtons, ...turnButtons]) control.disabled = !ready;
    if (saving)
      for (const control of root.querySelectorAll("button,textarea")) control.disabled = true;
  }
  function closeLetter(restoreFocus = false) {
    if (!letterDialog.open) return;
    letterDialog.close();
    ui["letter-error"].hidden = true;
    pressedBackdrop = false;
    letterTrigger?.setAttribute("aria-expanded", "false");
    if (restoreFocus) {
      const fallback = activeTab === "letters" ? tabButtons[1] : turnButtons[0];
      const target = letterTrigger?.isConnected && !letterTrigger.hidden ? letterTrigger : fallback;
      target.focus({ preventScroll: true });
    }
    letterTrigger = null;
  }
  function openLetter(trigger) {
    if (letterDialog.open) return;
    letterTrigger = trigger;
    letterTrigger?.setAttribute("aria-expanded", "true");
    letterDialog.showModal();
  }
  function readLetter(record, canEdit = false, trigger) {
    if (letterDialog.open) return;
    readingMemberId = record.memberId;
    setLetterMode(letterDialog, ui, false, canEdit);
    ui["crew-author"].textContent = record.author;
    ui["crew-text"].textContent = record.message || "이 장식에는 편지가 없어요.";
    openLetter(trigger ?? ui["tree-canvas"].querySelector(`[data-slot-id="${record.slot}"]`));
    letterDialog.scrollTop = 0;
    ui["crew-author"].focus({ preventScroll: true });
  }
  function letterDecoration() {
    return editing && !writingSavedLetter ? draft : saved;
  }
  function updateLetterInput() {
    const selection = letterDecoration();
    const input = ui["note-input"].value;
    const message = input.trim();
    const standalone = selection?.type === "letter";
    const placingLetter = standalone && (saved?.type !== "letter" || saved.slot !== selection.slot);
    ui["note-count"].textContent = `${input.length} / ${noteLimit}`;
    ui["save-letter"].disabled =
      saving || selection?.slot == null || (!message && (standalone || !selection.message)) ||
      !changed({ ...selection, message });
    ui["save-letter"].textContent = placingLetter ? "편지 달기"
      : standalone || message || !selection?.message ? "편지 저장" : "편지 지우기";
  }
  function writeLetter(trigger, savedLetter = false) {
    const selection = editing && !savedLetter ? draft : saved;
    if (selection?.slot == null || !selection?.type || saving) return;
    writingSavedLetter = savedLetter;
    ui["letter-label"].textContent = selection.message ? "편지 수정" : "편지 쓰기";
    ui["crew-author"].textContent = ownAuthor();
    ui["note-input"].value = selection.message ?? "";
    setLetterMode(letterDialog, ui, true);
    updateLetterInput();
    openLetter(trigger);
    letterDialog.scrollTop = 0;
    ui["note-input"].focus({ preventScroll: true });
  }
  function isBackdrop(event) {
    if (event.target !== letterDialog) return false;
    const bounds = letterDialog.getBoundingClientRect();
    return (
      event.clientX < bounds.left ||
      event.clientX >= bounds.right ||
      event.clientY < bounds.top ||
      event.clientY >= bounds.bottom
    );
  }
  function beginEdit() {
    closeLetter();
    editing = true;
    activeTab = "ornaments";
    draft = saved ? { ...saved } : {};
    status(saved ? "옮길 가지를 누르거나 장식을 바꿔 보세요." : "");
    if (saved) focusSlot(saved.slot);
    syncScene();
    paint();
  }
  function confirmDecoration(type, slot) {
    const moving = type === "move";
    confirmation = { type, slot };
    ui["confirm-title"].textContent = moving ? "장식을 다른 가지로 옮길까요?" : "장식과 편지를 뗄까요?";
    ui["confirm-copy"].textContent = moving
      ? "장식은 한 개만 달 수 있어요. 새 가지에 달면 기존 자리의 장식이 빠져요." +
        (saved?.message ? " 편지는 새 장식과 함께 옮겨져요." : "")
      : "장식을 떼면 함께 남긴 편지도 지워져요.";
    confirmButton.textContent = moving ? "계속 꾸미기" : "편지와 함께 떼기";
    confirmButton.classList.toggle("tree-danger", !moving);
    confirmButton.dataset.phCaptureAttributeAction = moving
      ? "christmas_tree_move_confirm" : "christmas_tree_remove_confirm";
    decorationDialog.showModal();
  }
  function closeDecorationConfirmation() {
    if (!confirmation) return;
    confirmation = null;
    decorationDialog.close();
  }
  function selectDraftSlot(slot) {
    draft = { ...(editing ? draft : saved), slot, message: saved?.message };
    editing = true;
    status();
    syncScene();
    paint();
  }
  function chooseSlot(id, part) {
    if (!scene || confirmation || saving) return;
    const crewOrnament = crew.find((record) => record.slot === id);
    if (crewOrnament) {
      if (part === "letter" && crewOrnament.message) readLetter(crewOrnament);
      else {
        activeTab = "ornaments";
        status(crewOrnament.author + " 님이 단 장식이에요.");
        syncScene();
        paint();
      }
      return;
    }
    closeLetter();
    if (saved && id === saved.slot && (part === "letter" || part === "ornament" && (!editing || !draft.type))) {
      if (part === "letter" && saved.message) {
        readLetter({ ...saved, memberId: currentMemberId, author: ownAuthor() }, true);
        return;
      }
      editing = false;
      draft = {};
      selectTab("ornaments");
      ui.actions.querySelector("#edit-saved")?.focus({ preventScroll: true });
      return;
    }
    if (activeTab !== "ornaments") return;
    const slot = slots.get(String(id));
    if (!slot) return;
    if (saved && slot.id !== saved.slot && (!editing || draft.slot === saved.slot)) {
      confirmDecoration("move", slot.id);
      return;
    }
    selectDraftSlot(slot.id);
  }
  function chooseType(type) {
    if (!Object.hasOwn(ornaments, type) || confirmation || saving || !editing || draft.slot == null) return;
    closeLetter();
    draft = { ...draft, type };
    status(ornaments[type].label + " 미리보기");
    syncScene();
    paint();
  }
  async function finishEdit(next = draft, savedLetter = false) {
    if (saving || next.slot == null || !next.type || !changed(next)) return;
    const message = next.message?.trim();
    const record = { slot: next.slot, type: next.type, ...(message ? { message } : {}) };
    if (!(await persist(record))) return;
    const wasSaved = Boolean(saved);
    saved = record;
    if (savedLetter && editing) {
      draft = { ...draft, message: record.message };
    } else {
      draft = { ...saved };
      editing = false;
    }
    const confirmation = wasSaved
      ? "변경을 저장했어요."
      : message
        ? "트리에 장식과 글을 등록했어요."
        : "트리에 내 장식을 걸었어요.";
    status(confirmation, "positive");
    syncScene();
    paint();
    closeLetter(true);
  }
  function cancelEdit() {
    closeLetter();
    editing = !saved;
    draft = saved ? { ...saved } : {};
    status("변경을 취소했어요.");
    syncScene();
    paint();
  }
  function findSaved() {
    if (!saved || !scene || confirmation || (editing && changed())) return;
    closeLetter();
    focusSlot(saved.slot);
    status(slotName(saved.slot) + "에서 내 장식을 찾았어요.", "positive");
    syncScene();
    paint();
  }
  async function removeSaved() {
    if (!saved || saving) return;
    const { slot, message } = saved;
    if (!(await persist(null))) return;
    closeLetter();
    saved = null;
    draft = crew.some((record) => record.slot === slot) ? {} : { slot };
    editing = true;
    status(message ? "내 장식과 글을 지웠어요." : "내 장식을 뗐어요.", "positive");
    syncScene();
    if (draft.slot) focusSlot(draft.slot);
    paint();
  }
  function ownAuthor() {
    return sharedOrnaments.find(isOwn)?.author || "나";
  }
  function paintLetters() {
    const records = saved?.message
      ? [{ ...saved, memberId: currentMemberId, author: ownAuthor() }, ...crew]
      : crew;
    const letters = records.filter((record) => record.message?.trim());
    const signature = JSON.stringify(letters);
    if (signature === lettersSignature) return;
    lettersSignature = signature;
    ui["letters-empty"].hidden = letters.length > 0;
    ui["letters-list"].replaceChildren();
    for (const record of letters) {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.phCaptureAttributeAction = "christmas_letter_list_open";
      button.setAttribute("aria-haspopup", "dialog");
      button.setAttribute("aria-controls", "tree-editor-crew-note");
      const own = isOwn(record);
      const author = document.createElement("strong");
      author.textContent = own && record.author !== "나" ? record.author + " · 나" : record.author;
      const preview = document.createElement("span");
      preview.textContent = record.message;
      button.append(author, preview);
      button.addEventListener("click", () => {
        if (!scene || saving) return;
        focusSlot(record.slot);
        readLetter(record, own, button);
      });
      item.append(button);
      if (own) {
        const edit = document.createElement("button");
        edit.type = "button";
        edit.className = "tree-letter-list-edit";
        edit.textContent = "수정";
        edit.dataset.phCaptureAttributeAction = "christmas_letter_edit";
        edit.setAttribute("aria-label", "내 편지 수정");
        edit.setAttribute("aria-haspopup", "dialog");
        edit.setAttribute("aria-controls", "tree-editor-crew-note");
        edit.addEventListener("click", () => writeLetter(edit, true));
        item.append(edit);
      }
      ui["letters-list"].append(item);
    }
  }
  function selectTab(tab) {
    if (saving) return;
    activeTab = tab;
    syncScene();
    paint();
  }
  tabButtons.forEach((button, index) => {
    button.addEventListener("click", () => selectTab(button.dataset.tab));
    button.addEventListener("keydown", (event) => {
      const directions = {
        ArrowLeft: -1,
        ArrowRight: 1,
        Home: -index,
        End: tabButtons.length - 1 - index
      };
      if (!Object.hasOwn(directions, event.key)) return;
      event.preventDefault();
      const target =
        tabButtons[(index + directions[event.key] + tabButtons.length) % tabButtons.length];
      selectTab(target.dataset.tab);
      target.focus();
    });
  });
  for (const [type, { label }] of Object.entries(ornaments)) {
    const tile = root.ownerDocument.createElement("button");
    tile.type = "button";
    tile.className = "tree-swatch";
    tile.dataset.type = type;
    tile.dataset.phCaptureAttributeAction = "christmas_tree_ornament_select";
    tile.setAttribute("aria-pressed", "false");
    tile.disabled = true;
    const thumbnail = root.ownerDocument.createElement("img");
    thumbnail.src = thumbs[type];
    thumbnail.alt = "";
    const title = root.ownerDocument.createElement("span");
    title.textContent = label;
    tile.append(thumbnail, title);
    tile.addEventListener("click", () => chooseType(type));
    ui.palette.append(tile);
  }
  ui.actions.addEventListener("click", (event) => {
    if (!scene || saving) return;
    switch (event.target.closest("button")?.id) {
      case "edit-saved":
        beginEdit();
        break;
      case "cancel-edit":
        cancelEdit();
        break;
      case "apply-ornament":
        if (draft.type === "letter") writeLetter(event.target.closest("button"));
        else void finishEdit();
        break;
      case "remove-saved":
        if (saved?.message) confirmDecoration("remove");
        else void removeSaved();
        break;
    }
  });
  root.querySelector("#cancel-decoration-action").addEventListener("click", closeDecorationConfirmation);
  decorationDialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeDecorationConfirmation();
  });
  decorationDialog.addEventListener("keydown", (event) => event.stopPropagation());
  confirmButton.addEventListener("click", () => {
    if (!confirmation) return;
    const { type, slot } = confirmation;
    closeDecorationConfirmation();
    if (type === "remove") void removeSaved();
    else if (crew.some((record) => record.slot === slot)) {
      status("다른 크루가 먼저 장식을 달았어요. 다른 가지를 골라 주세요.", "warn");
      paint();
    } else selectDraftSlot(slot);
  });
  root.querySelector("#close-crew-note").addEventListener("click", () => closeLetter(true));
  letterDialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    if (!saving) closeLetter(true);
  });
  letterDialog.addEventListener("keydown", (event) => event.stopPropagation());
  letterDialog.addEventListener("pointerdown", (event) => {
    pressedBackdrop = isBackdrop(event);
  });
  letterDialog.addEventListener("click", (event) => {
    if (!saving && pressedBackdrop && isBackdrop(event)) closeLetter(true);
    pressedBackdrop = false;
  });
  ui["note-input"].addEventListener("input", updateLetterInput);
  ui["edit-note"].addEventListener("click", () => writeLetter(ui["edit-note"]));
  ui["edit-open-letter"].addEventListener("click", () => writeLetter(ui["edit-open-letter"], true));
  ui["letter-form"].addEventListener("submit", (event) => {
    event.preventDefault();
    if (ui["note-input"].hidden || ui["save-letter"].disabled) return;
    finishEdit({ ...letterDecoration(), message: ui["note-input"].value }, writingSavedLetter);
  });
  ui["find-saved"].addEventListener("click", findSaved);
  bandButtons.forEach((button) =>
    button.addEventListener("click", () => {
      if (!scene) return;
      selectBand(button.dataset.band);
      scene.setBand(activeBand);
    })
  );
  turnButtons.forEach((button) =>
    button.addEventListener("click", () => scene?.turn(Number(button.dataset.turn)))
  );
  paint();
  createTreeScene(ui["tree-canvas"], { onSlot: chooseSlot, signal: abort.signal })
    .then((loaded) => {
      if (abort.signal.aborted) {
        loaded.destroy();
        return;
      }
      scene = loaded;
      slots = new Map(scene.getSlots().map((slot) => [String(slot.id), slot]));
      saved = decorationOf(initial);
      editing = !saved;
      updateOrnaments(sharedOrnaments);
      initialized = true;
      syncScene();
      paint();
    })
    .catch((error) => {
      if (abort.signal.aborted) return;
      console.error("트리 화면 초기화 오류", error);
      ui.loading.querySelector("span").textContent =
        "3D 화면을 열 수 없어요. 하드웨어 가속을 지원하는 브라우저로 열어 주세요.";
    });

  return {
    updateOrnaments,
    destroy() {
      if (abort.signal.aborted) return;
      closeLetter();
      closeDecorationConfirmation();
      abort.abort();
      scene?.destroy();
      root.replaceChildren();
      delete root.dataset.ready;
      delete root.dataset.mode;
      delete root.dataset.savedSlot;
    }
  };
}
