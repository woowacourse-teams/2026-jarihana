export const noteLimit = 120;

export const letterDialogMarkup = `<dialog class="tree-crew-note" id="tree-editor-crew-note" aria-labelledby="tree-editor-crew-author" aria-describedby="tree-editor-crew-text">
  <form class="tree-letter-paper" id="tree-editor-letter-form" data-ph-capture-attribute-action="christmas_letter_submit">
    <button type="button" id="close-crew-note" data-ph-capture-attribute-action="christmas_letter_close" aria-label="편지 닫기"><span aria-hidden="true">×</span></button>
    <header class="tree-letter-heading">
      <span>보낸 사람</span>
      <h3 id="tree-editor-crew-author" tabindex="-1" dir="auto"></h3>
    </header>
    <p id="tree-editor-crew-text" dir="auto"></p>
    <label class="sr-only" id="tree-editor-letter-label" for="tree-editor-note-input" hidden>편지 쓰기</label>
    <textarea id="tree-editor-note-input" data-ph-capture-attribute-action="christmas_letter_input" rows="5" maxlength="${noteLimit}" dir="auto" aria-describedby="tree-editor-note-count" placeholder="크루에게 남길 인사를 적어 보세요." hidden></textarea>
    <p class="tree-letter-error" id="tree-editor-letter-error" role="alert" hidden></p>
    <div class="tree-letter-footer">
      <button class="tree-letter-edit" type="button" id="edit-open-letter" data-ph-capture-attribute-action="christmas_letter_edit" hidden>편지 수정</button>
      <span class="tree-letter-seal" id="tree-editor-letter-seal" aria-hidden="true">✦</span>
      <div class="tree-letter-write-actions" id="tree-editor-letter-actions" hidden>
        <span id="tree-editor-note-count">0 / ${noteLimit}</span>
        <button type="submit" id="save-letter" data-ph-capture-attribute-action="christmas_letter_save">편지 저장</button>
      </div>
    </div>
  </form>
</dialog>`;

export function setLetterMode(letterDialog, ui, writing, canEdit = false) {
  letterDialog.setAttribute(
    "aria-labelledby",
    writing ? ui["letter-label"].id : ui["crew-author"].id
  );
  if (writing) letterDialog.removeAttribute("aria-describedby");
  else letterDialog.setAttribute("aria-describedby", ui["crew-text"].id);
  ui["crew-text"].hidden = writing;
  ui["letter-label"].hidden = !writing;
  ui["note-input"].hidden = !writing;
  ui["letter-actions"].hidden = !writing;
  ui["letter-seal"].hidden = writing;
  ui["edit-open-letter"].hidden = !canEdit;
}

export function createYardLetterDialog(host, { record, canEdit, onSave, onClose }) {
  host.classList.add("tree-editor");
  host.innerHTML = letterDialogMarkup;
  const dialog = host.querySelector("dialog");
  const ui = Object.fromEntries(["crew-author", "crew-text", "letter-label", "note-input",
    "letter-actions", "letter-seal", "letter-error", "note-count", "letter-form"].map(
    (id) => [id, dialog.querySelector(`#tree-editor-${id}`)]
  ));
  const edit = ui["edit-open-letter"] = dialog.querySelector("#edit-open-letter");
  const save = dialog.querySelector("#save-letter");
  const close = dialog.querySelector("#close-crew-note");
  const input = ui["note-input"];
  const previousFocus = document.activeElement;
  let saving = false, destroyed = false, pressedBackdrop = false;

  function read() {
    setLetterMode(dialog, ui, false, canEdit);
    ui["crew-author"].textContent = record.author;
    ui["crew-text"].textContent = record.message;
    ui["letter-error"].hidden = true;
    dialog.scrollTop = 0;
    if (dialog.open) ui["crew-author"].focus({ preventScroll: true });
  }
  function updateInput() {
    ui["note-count"].textContent = `${input.value.length} / ${noteLimit}`;
    save.disabled = saving || !input.value.trim() || input.value.trim() === record.message;
  }
  function dismiss() {
    if (!saving) onClose();
  }

  close.addEventListener("click", dismiss);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    dismiss();
  });
  dialog.addEventListener("keydown", (event) => event.stopPropagation());
  dialog.addEventListener("pointerdown", (event) => { pressedBackdrop = event.target === dialog; });
  dialog.addEventListener("click", (event) => {
    if (pressedBackdrop && event.target === dialog) dismiss();
    pressedBackdrop = false;
  });
  edit.addEventListener("click", () => {
    ui["letter-label"].textContent = "편지 수정";
    input.value = record.message;
    setLetterMode(dialog, ui, true);
    updateInput();
    dialog.scrollTop = 0;
    input.focus({ preventScroll: true });
  });
  input.addEventListener("input", updateInput);
  ui["letter-form"].addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!canEdit || input.hidden || save.disabled) return;
    const updated = { ...record, message: input.value.trim() };
    saving = close.disabled = input.disabled = true;
    ui["letter-error"].hidden = true;
    updateInput();
    try {
      await onSave(updated);
      if (destroyed) return;
      record = updated;
      read();
    } catch (error) {
      if (destroyed) return;
      ui["letter-error"].textContent = error?.message || "편지를 저장하지 못했어요. 다시 시도해 주세요.";
      ui["letter-error"].hidden = false;
      input.disabled = false;
      input.focus({ preventScroll: true });
    } finally {
      saving = close.disabled = input.disabled = false;
      updateInput();
    }
  });
  read();
  dialog.showModal();
  ui["crew-author"].focus({ preventScroll: true });
  return {
    destroy() {
      destroyed = true;
      dialog.close();
      host.replaceChildren();
      previousFocus?.focus?.({ preventScroll: true });
    }
  };
}
