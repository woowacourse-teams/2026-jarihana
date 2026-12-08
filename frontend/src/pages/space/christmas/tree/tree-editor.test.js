import { fireEvent, waitFor } from "@testing-library/dom";
import { createTreeEditor } from "./tree-editor.js";
import { createTreeScene } from "./tree-scene.js";

jest.mock("./tree-scene.js", () => ({ createTreeScene: jest.fn() }));

const otherLetter = {
  memberId: 2,
  author: "모카",
  slot: "r6-05",
  type: "bell",
  message: "트리 뒤편의 편지"
};
let host, editor, scene;
const element = (selector) => host.querySelector(selector);
const tick = () => Promise.resolve();

async function open(options = {}) {
  editor = createTreeEditor(host, {
    currentMemberId: 1,
    ornaments: [otherLetter],
    onSave: jest.fn(),
    ...options
  });
  await tick();
  await tick();
}
function chooseSlot(slot, part = "branch") {
  createTreeScene.mock.calls[0][1].onSlot(slot, part);
}
function write(message) {
  fireEvent.click(element("#edit-note"));
  fireEvent.input(element("#tree-editor-note-input"), { target: { value: message } });
  fireEvent.submit(element("#tree-editor-letter-form"));
}

beforeEach(() => {
  jest.clearAllMocks();
  host = document.createElement("div");
  document.body.append(host);
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  scene = Object.fromEntries(
    [
      "setEditing",
      "setDecorations",
      "setSelected",
      "setOwnSlot",
      "setBand",
      "focusSlot",
      "turn",
      "destroy"
    ].map((key) => [key, jest.fn()])
  );
  scene.getSlots = () => [
    { id: "r3-01", band: "middle" },
    { id: "r4-02", band: "middle" },
    { id: "r6-05", band: "top" }
  ];
  createTreeScene.mockResolvedValue(scene);
});
afterEach(() => {
  editor?.destroy();
  host.remove();
});

test("shows free branches before enabling any ornament card", async () => {
  const onSave = jest.fn().mockResolvedValue(undefined);
  await open({ onSave });
  expect(host.querySelectorAll(".tree-swatch[aria-pressed=true]")).toHaveLength(0);
  expect(scene.setEditing).toHaveBeenLastCalledWith(true);
  expect(element("[data-type=bell]")).toBeDisabled();
  chooseSlot("r3-01");
  expect(element("[data-type=bell]")).toBeEnabled();
  expect(element("#apply-ornament")).toBeDisabled();
  fireEvent.click(element("[data-type=bell]"));
  expect(element("[data-type=bell]")).toHaveAttribute("aria-pressed", "true");
  expect(scene.setEditing).toHaveBeenLastCalledWith(true);
  expect(element("#apply-ornament")).toBeEnabled();
  fireEvent.click(element("#apply-ornament"));
  await waitFor(() => expect(onSave).toHaveBeenCalledWith({ slot: "r3-01", type: "bell" }));
  await waitFor(() => expect(element("#edit-saved")).toBeInTheDocument());
  expect(scene.setEditing).toHaveBeenLastCalledWith(true);
  expect(element("#remove-saved")).toHaveClass("tree-save", "tree-danger");
});

test("lists own and other members letters and opens a hidden back letter by author", async () => {
  const own = { memberId: 1, author: "코코", slot: "r3-01", type: "gift", message: "내 편지" };
  await open({ initial: own, ornaments: [own, otherLetter] });
  expect(host.querySelectorAll(".tree-swatch[aria-pressed=true]")).toHaveLength(0);
  expect(scene.setDecorations).toHaveBeenLastCalledWith([otherLetter, { slot: own.slot, type: own.type }]);
  expect(element("#tree-editor-note-preview")).not.toBeVisible();
  fireEvent.click(element("[data-tab=letters]"));
  expect(scene.setDecorations).toHaveBeenLastCalledWith([otherLetter, { slot: own.slot, type: own.type, message: own.message }]);
  expect(element("#tree-editor-ornaments-panel")).not.toBeVisible();
  expect(element("#tree-editor-letters-list")).toHaveTextContent("코코 · 나");
  const others = [...host.querySelectorAll("#tree-editor-letters-list button")].find((button) =>
    button.textContent.includes("모카")
  );
  fireEvent.click(others);
  expect(scene.focusSlot).toHaveBeenCalledWith("r6-05");
  expect(element("#tree-editor-crew-note").open).toBe(true);
  expect(element("#tree-editor-crew-author")).toHaveTextContent("모카");
  expect(element("#tree-editor-crew-text")).toHaveTextContent("트리 뒤편의 편지");
  expect(element("#edit-open-letter")).not.toBeVisible();
  fireEvent.click(element("#close-crew-note"));
  expect(document.activeElement).toBe(others);
  fireEvent.click(element("#tree-editor-letters-list button"));
  expect(element("#edit-open-letter")).toBeVisible();
});

test("keeps slots visible and warns before moving a saved ornament with its letter", async () => {
  const own = { memberId: 1, author: "코코", slot: "r3-01", type: "gift", message: "내 편지" };
  const onSave = jest.fn().mockResolvedValue(undefined);
  await open({ initial: own, ornaments: [own, otherLetter], onSave });
  expect(scene.setEditing).toHaveBeenLastCalledWith(true);
  const lights = element("[data-type=light]");
  expect(lights).toBeDisabled();
  chooseSlot("r4-02");
  expect(element("#tree-editor-decoration-confirm").open).toBe(true);
  expect(element("#tree-editor-confirm-copy")).toHaveTextContent("편지는 새 장식과 함께 옮겨져요.");
  expect(onSave).not.toHaveBeenCalled();
  expect(scene.setDecorations).toHaveBeenLastCalledWith([otherLetter, { slot: own.slot, type: own.type }]);
  fireEvent.click(element("#cancel-decoration-action"));
  expect(element("#tree-editor-decoration-confirm").open).toBe(false);
  expect(lights).toBeDisabled();
  chooseSlot("r4-02");
  fireEvent.click(element("#confirm-decoration-action"));
  expect(lights).toBeEnabled();
  fireEvent.click(lights);
  expect(element("#tree-editor-note-preview")).not.toBeVisible();
  fireEvent.click(element("#apply-ornament"));
  await waitFor(() => expect(onSave).toHaveBeenCalledWith({ slot: "r4-02", type: "light", message: "내 편지" }));
});

test("keeps the removed ornament's slot selected so another ornament can be placed there", async () => {
  const onSave = jest.fn().mockResolvedValue(undefined);
  await open({ initial: { slot: "r3-01", type: "gift" }, onSave });
  const remove = element("#remove-saved");
  expect(remove).toHaveClass("tree-save", "tree-danger");
  expect(element("#apply-ornament")).toBeNull();
  fireEvent.click(remove);
  expect(element("#tree-editor-decoration-confirm").open).toBe(false);
  await waitFor(() => expect(element("#apply-ornament")).toBeVisible());
  expect(onSave).toHaveBeenCalledWith(null);
  expect(element("#apply-ornament")).not.toHaveClass("tree-danger");
  expect(element("#apply-ornament")).toBeDisabled();
  expect(scene.setSelected).toHaveBeenLastCalledWith("r3-01");
  expect(scene.setEditing).toHaveBeenLastCalledWith(true);
  expect(element("[data-type=bell]")).toBeEnabled();
  fireEvent.click(element("[data-type=bell]"));
  fireEvent.click(element("#apply-ornament"));
  await waitFor(() => expect(onSave).toHaveBeenLastCalledWith({ slot: "r3-01", type: "bell" }));
});

test("opens the writing paper before hanging a letter ornament and requires a message", async () => {
  const onSave = jest.fn().mockResolvedValue(undefined);
  await open({ onSave });
  chooseSlot("r4-02");
  fireEvent.click(element("[data-type=letter]"));
  expect(element("#tree-editor-note-preview")).not.toBeVisible();
  fireEvent.click(element("#apply-ornament"));
  expect(element("#tree-editor-crew-note").open).toBe(true);
  expect(element("#save-letter")).toHaveTextContent("편지 달기");
  fireEvent.input(element("#tree-editor-note-input"), { target: { value: "   " } });
  expect(element("#save-letter")).toBeDisabled();
  expect(onSave).not.toHaveBeenCalled();
  fireEvent.click(element("#close-crew-note"));
  expect(scene.setSelected).toHaveBeenLastCalledWith("r4-02");
  fireEvent.click(element("#apply-ornament"));
  fireEvent.input(element("#tree-editor-note-input"), { target: { value: "새해에도 같이 놀아요." } });
  fireEvent.submit(element("#tree-editor-letter-form"));
  await waitFor(() => expect(element("#remove-saved")).toBeVisible());
  expect(onSave).toHaveBeenCalledWith({ slot: "r4-02", type: "letter", message: "새해에도 같이 놀아요." });
  expect(scene.setOwnSlot).toHaveBeenLastCalledWith("r4-02", "나", true);
  expect(scene.setDecorations).toHaveBeenLastCalledWith([otherLetter, {
    slot: "r4-02", type: "letter", message: "새해에도 같이 놀아요."
  }]);
  chooseSlot("r4-02", "letter");
  expect(element("#tree-editor-crew-note").open).toBe(true);
  expect(element("#tree-editor-crew-text")).toHaveTextContent("새해에도 같이 놀아요.");
  fireEvent.click(element("#edit-open-letter"));
  expect(element("#tree-editor-note-input")).toHaveValue("새해에도 같이 놀아요.");
  fireEvent.input(element("#tree-editor-note-input"), { target: { value: "다음에 또 만나요." } });
  fireEvent.submit(element("#tree-editor-letter-form"));
  await waitFor(() => expect(element("#tree-editor-crew-note").open).toBe(false));
  expect(onSave).toHaveBeenLastCalledWith({ slot: "r4-02", type: "letter", message: "다음에 또 만나요." });
  fireEvent.click(element("[data-tab=letters]"));
  expect(element("#tree-editor-letters-list")).toHaveTextContent("다음에 또 만나요.");
  fireEvent.click(element(".tree-letter-list-edit"));
  fireEvent.input(element("#tree-editor-note-input"), { target: { value: "" } });
  expect(element("#save-letter")).toBeDisabled();
});

test("keeps typed letter on failed save, blocks duplicate submit and permits retry", async () => {
  let rejectSave;
  const onSave = jest
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectSave = reject;
        })
    )
    .mockResolvedValue(undefined);
  await open({ onSave });
  chooseSlot("r4-02");
  fireEvent.click(element("[data-type=cane]"));
  write("종이 위에 쓴 편지");
  expect(element("#save-letter")).toBeDisabled();
  fireEvent.submit(element("#tree-editor-letter-form"));
  expect(onSave).toHaveBeenCalledTimes(1);
  rejectSave(new Error("네트워크 연결을 확인해 주세요."));
  await waitFor(() => expect(element("#save-letter")).not.toBeDisabled());
  expect(element("#tree-editor-crew-note").open).toBe(true);
  expect(element("#tree-editor-note-input")).toHaveValue("종이 위에 쓴 편지");
  expect(element("#tree-editor-letter-error")).toHaveTextContent("네트워크 연결을 확인해 주세요.");
  fireEvent.submit(element("#tree-editor-letter-form"));
  await waitFor(() => expect(element("#tree-editor-crew-note").open).toBe(false));
  expect(onSave).toHaveBeenLastCalledWith({
    slot: "r4-02",
    type: "cane",
    message: "종이 위에 쓴 편지"
  });
});

test("edits the saved letter directly from its row while keeping an unfinished ornament move", async () => {
  const own = { memberId: 1, author: "코코", slot: "r3-01", type: "gift", message: "내 편지" };
  const onSave = jest.fn().mockResolvedValue(undefined);
  await open({ initial: own, ornaments: [own, otherLetter], onSave });
  chooseSlot(own.slot, "ornament");
  fireEvent.click(element("#edit-saved"));
  chooseSlot("r4-02");
  fireEvent.click(element("#confirm-decoration-action"));
  const lettersTab = element("[data-tab=letters]");
  fireEvent.click(lettersTab);
  const edits = host.querySelectorAll("#tree-editor-letters-list [aria-label='내 편지 수정']");
  expect(edits).toHaveLength(1);
  fireEvent.click(edits[0]);
  expect(element("#tree-editor-note-input")).toBeVisible();
  expect(element("#tree-editor-note-input")).toHaveValue("내 편지");
  fireEvent.input(element("#tree-editor-note-input"), { target: { value: "수정한 편지" } });
  fireEvent.click(element("#close-crew-note"));
  expect(document.activeElement).toBe(edits[0]);
  expect(onSave).not.toHaveBeenCalled();

  fireEvent.click(edits[0]);
  fireEvent.input(element("#tree-editor-note-input"), { target: { value: "수정한 편지" } });
  fireEvent.submit(element("#tree-editor-letter-form"));
  await waitFor(() => expect(element("#tree-editor-crew-note").open).toBe(false));
  expect(onSave).toHaveBeenNthCalledWith(1, { slot: "r3-01", type: "gift", message: "수정한 편지" });
  expect(document.activeElement).toBe(lettersTab);
  expect(element("#tree-editor-letters-list")).toHaveTextContent("수정한 편지");

  fireEvent.click(element("[data-tab=ornaments]"));
  fireEvent.click(element("#apply-ornament"));
  expect(onSave).toHaveBeenNthCalledWith(2, { slot: "r4-02", type: "gift", message: "수정한 편지" });
});

test("selects, replaces, moves and removes only own decoration while maintaining crew records", async () => {
  const own = { slot: "r3-01", type: "lantern", message: "내 편지" };
  const onSave = jest.fn().mockResolvedValue(undefined);
  await open({ initial: own, onSave });
  fireEvent.click(element("[data-tab=letters]"));
  chooseSlot(own.slot, "ornament");
  expect(element("[data-tab=ornaments]")).toHaveAttribute("aria-selected", "true");
  expect(element("#edit-saved")).toHaveFocus();
  expect(element("#remove-saved")).toBeVisible();
  fireEvent.click(element("#edit-saved"));
  expect(scene.setEditing).toHaveBeenLastCalledWith(true);
  chooseSlot(otherLetter.slot, "letter");
  expect(element("#tree-editor-crew-note").open).toBe(true);
  fireEvent.click(element("#close-crew-note"));
  chooseSlot("r4-02");
  fireEvent.click(element("#confirm-decoration-action"));
  fireEvent.click(element("[data-type=bell]"));
  fireEvent.click(element("#apply-ornament"));
  await waitFor(() => expect(element("#remove-saved")).toBeInTheDocument());
  expect(onSave).toHaveBeenCalledWith({ ...own, slot: "r4-02", type: "bell" });
  fireEvent.click(element("#remove-saved"));
  expect(element("#confirm-decoration-action")).toHaveTextContent("편지와 함께 떼기");
  fireEvent.click(element("#confirm-decoration-action"));
  await waitFor(() => expect(scene.setDecorations).toHaveBeenLastCalledWith([otherLetter]));
  expect(onSave).toHaveBeenLastCalledWith(null);
});

test('normalizes member IDs and refreshes saved letters while preserving an unsaved draft', async () => {
  const own = { memberId: '1', author: '코코', slot: 'r3-01', type: 'gift', message: '첫 편지' };
  await open({ initial: own, ornaments: [own, otherLetter] });
  expect(scene.setDecorations.mock.calls.at(-1)[0]).toHaveLength(2);
  chooseSlot(own.slot, 'ornament');
  fireEvent.click(element('#edit-saved'));
  chooseSlot('r4-02');
  fireEvent.click(element('#confirm-decoration-action'));
  editor.updateOrnaments([{ ...own, type: 'lantern', message: '다른 탭에서 수정' }, otherLetter]);
  expect(element('[data-type=gift]')).toHaveAttribute('aria-pressed', 'true');
  expect(scene.setSelected).toHaveBeenLastCalledWith('r4-02');
  fireEvent.click(element('#cancel-edit'));
  expect(scene.setDecorations.mock.calls.at(-1)[0]).toContainEqual({ slot: 'r3-01', type: 'lantern' });
  fireEvent.click(element('[data-tab=letters]'));
  fireEvent.click(element('#tree-editor-letters-list button'));
  expect(element('#tree-editor-crew-text')).toHaveTextContent('다른 탭에서 수정');
  editor.updateOrnaments([{ ...own, message: '새로 도착한 수정' }, otherLetter]);
  expect(element('#tree-editor-crew-text')).toHaveTextContent('새로 도착한 수정');
});
