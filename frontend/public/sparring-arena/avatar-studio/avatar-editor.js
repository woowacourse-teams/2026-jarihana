import { AVATAR_PARTS } from '../src/avatar-part-definitions.js';
import { AVATAR_OPTIONS, AVATAR_PALETTE, avatarAppearanceKey } from '../src/avatar-appearance.js';
import { appearanceWithPart, colorOverrides, createAvatarDraft } from './avatar-draft.js';
import { createEditorIcon } from './avatar-editor-icons.js';
import { mountAvatarDetails } from './avatar-details-editor.js';

const PAINTED_FACE_FIELDS = new Set(['eyes', 'eyebrows', 'nose', 'mouth']);

const FIELDS = {
  face: { label: '얼굴형', action: 'avatar_lab_face_change' },
  skin: { label: '피부색', action: 'avatar_lab_skin_change' },
  hair: { label: '머리 모양', action: 'avatar_lab_hair_change' },
  hairColor: { label: '머리색', action: 'avatar_lab_hair_color_change' },
  eyes: { label: '눈', action: 'avatar_lab_eyes_change' },
  eyebrows: { label: '눈썹', action: 'avatar_lab_eyebrows_change' },
  nose: { label: '코', action: 'avatar_lab_nose_change' },
  mouth: { label: '입', action: 'avatar_lab_mouth_change' },
  glasses: { label: '안경', action: 'avatar_lab_glasses_change' },
  outfit: { label: '옷 색', action: 'avatar_lab_outfit_change' },
  shoes: { label: '신발 모양', action: 'avatar_lab_shoes_change' },
  shoeColor: { label: '신발 색', action: 'avatar_lab_shoe_color_change' },
  hat: { label: '모자 모양', action: 'avatar_lab_hat_change' },
  hatColor: { label: '모자 색', action: 'avatar_lab_hat_color_change' },
  bag: { label: '가방 모양', action: 'avatar_lab_bag_change' },
  bagColor: { label: '가방 색', action: 'avatar_lab_bag_color_change' },
  handheld: { label: '손에 드는 물건', action: 'avatar_lab_handheld_change' },
};
const CATEGORIES = [
  { id: 'face', name: '얼굴', fields: ['face', 'skin'] },
  { id: 'hair', name: '머리', fields: ['hair', 'hairColor'] },
  { id: 'eyebrows', name: '눈썹', fields: ['eyebrows'] },
  { id: 'eyes', name: '눈', fields: ['eyes'] },
  { id: 'nose', name: '코', fields: ['nose'] },
  { id: 'mouth', name: '입', fields: ['mouth'] },
  { id: 'glasses', name: '안경', fields: ['glasses'] },
  { id: 'outfit', name: '옷', fields: ['outfit'] },
  { id: 'shoes', name: '신발', fields: ['shoes', 'shoeColor'] },
  { id: 'hat', name: '모자', fields: ['hat', 'hatColor'] },
  { id: 'bag', name: '가방', fields: ['bag', 'bagColor'] },
  { id: 'details', name: '세부 설정', fields: [] },
  { id: 'handheld', name: '소지품', fields: ['handheld'] },
];

export function createAvatarEditor(root, { portrait, onChange, initial }) {
  const draft = createAvatarDraft(initial), buttons = new Map(), tabs = [], panels = [];
  const groups = new Map(), paintedLinks = [];
  let active = draft.get().details ? 'details' : 'hair';
  let pending = 0, detailPanel, detailsStale = true;
  const visibleHair = new Set(), readyHair = new WeakMap();
  const hairObserver = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) visibleHair.add(target);
      else visibleHair.delete(target);
    }
    if (active === 'hair') thumbnails();
  });
  function syncDetails() {
    if (!detailsStale || active !== 'details') return;
    const previous = new Map([...detailPanel.querySelectorAll('details')].map(node => [node.firstChild.textContent, node.open]));
    mountAvatarDetails(detailPanel, draft.get(), appearance => {
      if (draft.replace(appearance)) sync(false);
    });
    for (const node of detailPanel.querySelectorAll('details')) {
      const title = node.firstChild.textContent;
      if (previous.has(title)) node.open = previous.get(title);
    }
    detailsStale = false;
  }
  const tablist = document.createElement('div'); tablist.className = 'part-tabs';
  tablist.setAttribute('role', 'tablist'); tablist.setAttribute('aria-label', '꾸밀 부분');
  root.append(tablist);
  function thumbnails() {
    if (pending) cancelAnimationFrame(pending);
    pending = 0;
    const appearance = draft.get();
    const fields = CATEGORIES.find(category => category.id === active).fields;
    const hairKey = active === 'hair' ? avatarAppearanceKey(appearance) : '';
    const jobs = fields.filter(field => !AVATAR_PALETTE[field] && !groups.get(field).hidden)
      .flatMap(field => Array.from(buttons.get(field), ([value, button]) => ({ field, value, button })))
      .filter(({ field, button }) => field !== 'hair'
        || ((!hairObserver || visibleHair.has(button)) && readyHair.get(button) !== hairKey));
    if (!jobs.length) return;

    let index = 0;
    const perFrame = active === 'hair' ? 1 : 6;
    function renderNext() {
      pending = 0;
      for (const { field, value, button } of jobs.slice(index, index + perFrame)) {
        const valueAppearance = appearanceWithPart(appearance, field, value);
        if (field === 'hair') valueAppearance.hat = 'none';
        const framing = { shoes: 'feet', bag: 'bag', handheld: 'handheld' }[field];
        const image = button.querySelector('img');
        image.src = framing ? portrait(valueAppearance, 128, framing) : portrait(valueAppearance, 128);
        if (field === 'hair') readyHair.set(button, hairKey);
      }
      index += perFrame;
      if (index < jobs.length) pending = requestAnimationFrame(renderNext);
    }
    pending = requestAnimationFrame(renderNext);
  }

  function sync(refreshDetails = true) {
    const appearance = draft.get();
    const painted = Boolean(appearance.details?.face);
    for (const [field, choices] of buttons) {
      groups.get(field).hidden = painted && PAINTED_FACE_FIELDS.has(field);
      const overridden = colorOverrides[field]?.some(key => appearance.details?.colors?.[key]);
      for (const [value, button] of choices) {
        button.setAttribute('aria-pressed', String(!overridden && appearance[field] === value));
      }
    }
    for (const link of paintedLinks) link.hidden = !painted;

    undo.disabled = !draft.canUndo(); redo.disabled = !draft.canRedo(); reset.disabled = draft.isInitial();
    if (refreshDetails) {
      detailsStale = true;
      syncDetails();
    }
    onChange(appearance);
    thumbnails();
  }
  function selectCategory(id, focus = false) {
    active = id;
    for (const tab of tabs) {
      const chosen = tab.id === `avatar-tab-${id}`;
      tab.setAttribute('aria-selected', String(chosen)); tab.tabIndex = chosen ? 0 : -1;
      if (chosen && focus) tab.focus();
    }
    for (const panel of panels) panel.hidden = panel.id !== `avatar-panel-${id}`;
    syncDetails();
    thumbnails();
  }
  for (const category of CATEGORIES) {
    const tab = document.createElement('button'); tab.type = 'button'; tab.id = `avatar-tab-${category.id}`;
    tab.setAttribute('role', 'tab'); tab.setAttribute('aria-controls', `avatar-panel-${category.id}`);
    tab.dataset.phCaptureAttributeAction = 'avatar_lab_category_change';
    const label = document.createElement('span'); label.textContent = category.name;
    tab.append(createEditorIcon(category.id), label);
    tab.addEventListener('click', () => selectCategory(category.id));
    tab.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const current = tabs.indexOf(tab);
      const index = event.key === 'Home' ? 0 : event.key === 'End' ? CATEGORIES.length - 1 : (current + (event.key === 'ArrowRight' ? 1 : -1) + CATEGORIES.length) % CATEGORIES.length;
      selectCategory(CATEGORIES[index].id, true);
    });
    tabs.push(tab); tablist.append(tab);
    const panel = document.createElement('div'); panel.className = 'part-panel'; panel.id = `avatar-panel-${category.id}`;
    panel.classList.toggle('part-panel--mixed', category.fields.length > 1);
    panel.classList.toggle('part-panel--colors', Boolean(AVATAR_PALETTE[category.fields[0]]));
    panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', tab.id);
    if (category.id === 'details') detailPanel = panel;
    if (PAINTED_FACE_FIELDS.has(category.id)) {
      const link = document.createElement('button');
      link.type = 'button';
      link.className = 'painted-face-link';
      link.textContent = '사용 중인 2D 표정 편집';
      link.dataset.phCaptureAttributeAction = 'avatar_detail_face_open';
      link.addEventListener('click', () => selectCategory('details', true));
      paintedLinks.push(link);
      panel.append(link);
    }
    for (const field of category.fields) {
      const group = document.createElement('fieldset'), legend = document.createElement('legend');
      legend.textContent = FIELDS[field].label; group.className = 'part-group'; group.append(legend);
      groups.set(field, group);
      const choices = document.createElement('div'); choices.className = AVATAR_PALETTE[field] ? 'part-colors' : 'part-options';
      const registry = new Map(); buttons.set(field, registry);
      AVATAR_OPTIONS[field].forEach(value => {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'part-option';
        button.dataset.part = field; button.dataset.value = value; button.dataset.phCaptureAttributeAction = FIELDS[field].action;
        button.setAttribute('aria-label', `${FIELDS[field].label}: ${AVATAR_PARTS[field][value].label}`);
        button.setAttribute('aria-pressed', 'false');
        if (AVATAR_PALETTE[field]) {
          const swatch = document.createElement('span'); swatch.className = 'part-swatch';
          swatch.style.backgroundColor = AVATAR_PALETTE[field][value]; swatch.setAttribute('aria-hidden', 'true'); button.append(swatch);
        } else {
          const image = document.createElement('img'); image.alt = ''; image.width = image.height = 72; button.append(image);
        }
        const name = document.createElement('span'); name.textContent = AVATAR_PARTS[field][value].label; button.append(name);
        button.addEventListener('click', () => { if (draft.setPart(field, value)) sync(); });
        registry.set(value, button); choices.append(button);
        if (field === 'hair') hairObserver?.observe(button);
      });
      group.append(choices); panel.append(group);
    }
    panels.push(panel); root.append(panel);
  }
  const toolbar = document.createElement('div'); toolbar.className = 'edit-history'; toolbar.setAttribute('role', 'group'); toolbar.setAttribute('aria-label', '편집 기록');
  function historyButton(label, action, change) {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = label;
    button.dataset.phCaptureAttributeAction = action;
    button.addEventListener('click', () => { if (change()) sync(); }); toolbar.append(button); return button;
  }
  const undo = historyButton('되돌리기', 'avatar_lab_undo', draft.undo);
  const redo = historyButton('다시 하기', 'avatar_lab_redo', draft.redo);
  const reset = historyButton('처음 모습으로', 'avatar_lab_reset', draft.reset);
  root.append(toolbar); selectCategory(active); sync();
  return {
    replace(appearance) { if (draft.replace(appearance)) sync(); },
    getAppearance: draft.get,
    dispose() { if (pending) cancelAnimationFrame(pending); hairObserver?.disconnect(); root.replaceChildren(); },
  };
}
