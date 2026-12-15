import { AVATAR_PARTS } from '../src/avatar-part-definitions.js';
import { AVATAR_OPTIONS, AVATAR_PALETTE, avatarAppearanceKey } from '../src/avatar-appearance.js';
import { isBarefoot } from '../src/equipment-colors.js';
import { hasFringeDesign } from '../src/studio-fringe.js';
import { appearanceWithPart, BARE_FEET, colorOverrides, createAvatarDraft } from './avatar-draft.js';
import { createEditorIcon } from './avatar-editor-icons.js';
import { CATEGORIES, createPartNavigation } from './avatar-editor-navigation.js';
import { mountAvatarDetails } from './avatar-details-editor.js';
import { hasStockHat, partItems } from './avatar-item-options.js';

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
  outfit: { label: '상의 색', action: 'avatar_lab_outfit_change' },
  shoes: { label: '신발 모양', action: 'avatar_lab_shoes_change' },
  shoeColor: { label: '신발 색', action: 'avatar_lab_shoe_color_change' },
  hat: { label: '모자 모양', action: 'avatar_lab_hat_change' },
  hatColor: { label: '모자 색', action: 'avatar_lab_hat_color_change' },
  bag: { label: '가방 모양', action: 'avatar_lab_bag_change' },
  bagColor: { label: '가방 색', action: 'avatar_lab_bag_color_change' },
  handheld: { label: '손에 드는 물건', action: 'avatar_lab_handheld_change' },
};
function createChoice({ value, name, group, action, select, color }) {
  const empty = value === 'none' || value === '';
  const caption = empty ? '없음' : name;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'part-option';
  button.dataset.phCaptureAttributeAction = action;
  button.setAttribute('aria-label', group ? group + ': ' + caption : caption);
  button.setAttribute('aria-pressed', 'false');
  if (empty) {
    button.append(createEditorIcon('none'));
    if (name && name !== caption) button.title = name;
  } else if (color) {
    const swatch = document.createElement('span');
    swatch.className = 'part-swatch';
    swatch.style.backgroundColor = color;
    swatch.setAttribute('aria-hidden', 'true');
    button.append(swatch);
  } else {
    const image = document.createElement('img');
    image.alt = '';
    image.width = image.height = 72;
    button.append(image);
  }
  const text = document.createElement('span');
  text.textContent = caption;
  button.append(text);
  button.addEventListener('click', select);
  return button;
}

export function createAvatarEditor(root, { portrait, onChange, initial, historyRoot, canRenderPortraits = () => true }) {
  const draft = createAvatarDraft(initial), buttons = new Map();
  const groups = new Map(), paintedLinks = [], detailPanels = new Map();
  const choiceLists = new Map();
  const initialDetails = draft.get().details;
  let active = initialDetails?.face || initialDetails?.scar ? 'face' : 'hair';
  let pending = 0, detailThumbnails;
  const visibleHair = new Set();
  let readyHair = new WeakMap();
  const hairObserver = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) visibleHair.add(target);
      else visibleHair.delete(target);
    }
    if (active === 'hair') thumbnails();
  });
  function syncDetails() {
    const opened = new Map(Array.from(detailPanels, ([id, {detail}]) => [
      id, new Map(Array.from(detail.querySelectorAll('details'), node => [node.firstChild.textContent, node.open])),
    ]));
    detailThumbnails = mountAvatarDetails(detailPanels, draft.get(), { choiceLists, createChoice, onChange: appearance => {
      if (draft.replace(appearance)) sync(false);
    } });
    for (const [id, {detail}] of detailPanels) {
      for (const node of detail.querySelectorAll('details')) {
        const title = node.firstChild.textContent;
        const previous = opened.get(id);
        if (previous.has(title)) node.open = previous.get(title);
      }
    }
  }
  function syncPanelLayout() {
    const hasControls = container => [...container.children].some(child => !child.hidden);
    for (const {panel,picker,pickerFields,pickerExtras,settings,selected,palette,detail,viewSwitch} of detailPanels.values()) {
      picker.hidden = ![pickerFields,pickerExtras].some(hasControls);
      settings.hidden = ![selected,palette,detail.firstElementChild].some(hasControls);
      viewSwitch.hidden = picker.hidden || settings.hidden;
      panel.classList.toggle('part-panel--split', !viewSwitch.hidden);
    }
  }
  function thumbnails() {
    if (pending) cancelAnimationFrame(pending);
    pending = 0;
    if (!canRenderPortraits()) return;
    const appearance = draft.get();
    const fields = CATEGORIES.find(category => category.id === active).fields;
    const hairKey = active === 'hair' ? avatarAppearanceKey(appearance) : '';
    const jobs = fields.filter(field => !AVATAR_PALETTE[field] && !groups.get(field).hidden)
      .flatMap(field => Array.from(buttons.get(field), ([value, button]) => ({ field, value, button })))
      .filter(({ field, button }) => field !== 'hair'
        || ((!hairObserver || visibleHair.has(button)) && readyHair.get(button) !== hairKey));
    const extra = detailThumbnails(active);
    const total = jobs.length + extra.length;
    if (!total) return;

    let index = 0;
    const perFrame = active === 'hair' ? 1 : 6;
    function renderNext() {
      pending = 0;
      for (const { field, value, button } of jobs.slice(index, index + perFrame)) {
        const image = button.querySelector('img');
        if (!image) continue;
        const look = appearanceWithPart(appearance, field, value);
        const valueAppearance = field === 'hair' ? appearanceWithPart(look, 'hat', 'none') : look;
        const framing = { shoes: 'feet', bag: 'bag', handheld: 'handheld' }[field];
        image.src = framing ? portrait(valueAppearance, 128, framing) : portrait(valueAppearance, 128);
        if (field === 'hair') readyHair.set(button, hairKey);
      }
      if (index < jobs.length) index = Math.min(index + perFrame, jobs.length);
      else {
        const { button, look, framing } = extra[index - jobs.length];
        button.querySelector('img').src = portrait(look(), 128, framing);
        index++;
      }
      if (index < total) pending = requestAnimationFrame(renderNext);
    }
    pending = requestAnimationFrame(renderNext);
  }

  function sync(refreshDetails = true) {
    const appearance = draft.get();
    const painted = Boolean(appearance.details?.face);
    const colors = appearance.details?.colors;
    const bareFeet = isBarefoot(colors);
    const equipped = new Map(Object.entries(partItems).map(([part,kinds]) => [
      part, appearance.details?.items?.find(item => kinds.includes(item.kind)),
    ]));
    for (const [field, choices] of buttons) {
      groups.get(field).hidden = (painted && PAINTED_FACE_FIELDS.has(field))
        || (field === 'hatColor' && !hasStockHat(appearance.hat, appearance.details?.items))
        || (field === 'bagColor' && appearance.bag === 'none')
        || (field === 'shoeColor' && bareFeet)
        || (field === 'hairColor' && appearance.hair === 'bald'
          && !equipped.get('hair') && !hasFringeDesign(appearance.details?.hairDesign));
      const preset = AVATAR_PALETTE[field]?.[appearance[field]];
      const overridden = colorOverrides[field]?.some(key => colors?.[key] && colors[key] !== preset);
      for (const [value, button] of choices) {
        const coloredItem = field === 'hairColor' ? equipped.get('hair') : null;
        const selected = field === 'shoes' && bareFeet
          ? value === BARE_FEET
          : coloredItem
            ? coloredItem.color === AVATAR_PALETTE[field][value]
            : !overridden && appearance[field] === value && !equipped.get(field);
        button.setAttribute('aria-pressed', String(selected));
      }
    }
    for (const link of paintedLinks) link.hidden = !painted;

    undo.disabled = !draft.canUndo(); redo.disabled = !draft.canRedo(); reset.disabled = draft.isInitial();
    if (refreshDetails) syncDetails();
    syncPanelLayout();
    onChange(appearance);
    thumbnails();
  }
  for (const category of CATEGORIES) {
    const panel = document.createElement('div'); panel.className = 'part-panel'; panel.id = `avatar-panel-${category.id}`;
    panel.dataset.view = 'picker';
    panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', `avatar-tab-${category.id}`);
    if (historyRoot) panel.tabIndex = 0;
    const picker = document.createElement('div');
    picker.className = 'part-picker'; picker.id = `${panel.id}-choices`;
    picker.setAttribute('role', 'group'); picker.setAttribute('aria-label', '파츠 카드');
    const pickerFields = document.createElement('div'); pickerFields.className = 'part-picker-fields';
    const pickerExtras = document.createElement('div'); pickerExtras.className = 'part-picker-extras';
    picker.append(pickerFields, pickerExtras);
    const settings = document.createElement('div');
    settings.className = 'part-settings'; settings.id = `${panel.id}-settings`;
    settings.setAttribute('role', 'group'); settings.setAttribute('aria-label', '상세 설정');
    const heading = document.createElement('h3'); heading.className = 'part-settings-title'; heading.textContent = '상세 설정';
    const selected = document.createElement('div'); selected.className = 'part-selected avatar-detail-panel';
    const palette = document.createElement('div'); palette.className = 'part-palette';
    const detail = document.createElement('div'); detail.className = 'part-detail';
    const viewSwitch = document.createElement('div'); viewSwitch.className = 'part-view-switch';
    viewSwitch.setAttribute('role', 'group'); viewSwitch.setAttribute('aria-label', '편집 화면 보기');
    for (const [view,title,destination] of [['picker','파츠 선택',picker],['settings','상세 설정',settings]]) {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = title;
      button.dataset.phCaptureAttributeAction = 'avatar_lab_panel_view_change';
      button.setAttribute('aria-controls', destination.id);
      button.setAttribute('aria-pressed', String(view === panel.dataset.view));
      button.addEventListener('click', () => {
        panel.dataset.view = view;
        for (const choice of viewSwitch.children) choice.setAttribute('aria-pressed', String(choice === button));
      });
      viewSwitch.append(button);
    }
    if (PAINTED_FACE_FIELDS.has(category.id)) {
      const link = document.createElement('button');
      link.type = 'button';
      link.className = 'painted-face-link';
      link.textContent = '표정 방식 바꾸기';
      link.dataset.phCaptureAttributeAction = 'avatar_detail_face_open';
      link.addEventListener('click', () => selectCategory('face', true));
      paintedLinks.push(link);
      palette.append(link);
    }
    for (const field of category.fields) {
      const group = document.createElement('fieldset'), legend = document.createElement('legend');
      legend.textContent = field === 'handheld' ? category.name : FIELDS[field].label;
      group.className = 'part-group'; group.append(legend);
      groups.set(field, group);
      const colors = AVATAR_PALETTE[field];
      const choices = document.createElement('div'); choices.className = colors ? 'part-colors' : 'part-options';
      choiceLists.set(field, choices);
      const registry = new Map(); buttons.set(field, registry);
      const options = field === 'shoes' ? [...AVATAR_OPTIONS[field], BARE_FEET] : AVATAR_OPTIONS[field];
      options.filter(value => field !== 'handheld' || value !== 'book').forEach(value => {
        const name = value === BARE_FEET ? '맨발' : AVATAR_PARTS[field][value].label;
        const button = createChoice({
          value, name, group: FIELDS[field].label, action: FIELDS[field].action, color: colors?.[value],
          select() {
            if (draft.setPart(field, value)) {
              sync();
              if (!colors) settings.scrollTop = 0;
            }
          },
        });
        button.dataset.part = field; button.dataset.value = value;
        registry.set(value, button); choices.append(button);
        if (field === 'hair') hairObserver?.observe(button);
      });
      group.append(choices);
      (colors ? palette : pickerFields).append(group);
    }
    settings.append(heading, selected, palette, detail);
    const notice = document.createElement('p'); notice.className = 'part-notice'; notice.setAttribute('role', 'status');
    detailPanels.set(category.id,{panel,picker,pickerFields,pickerExtras,settings,selected,palette,detail,viewSwitch,notice});
    panel.append(viewSwitch, picker, settings, notice);
  }
  const selectCategory = createPartNavigation(root, detailPanels, id => {
    active = id;
    thumbnails();
  });
  function historyButton(label, icon, action, change) {
    const button = document.createElement('button');
    button.type = 'button';
    button.title = label;
    button.setAttribute('aria-label', label);
    const text = document.createElement('span');
    text.textContent = label;
    button.append(createEditorIcon(icon), text);
    button.dataset.phCaptureAttributeAction = action;
    button.addEventListener('click', () => { if (change()) sync(); });
    toolbar.append(button);
    return button;
  }
  const toolbar = document.createElement('div'); toolbar.className = 'edit-history'; toolbar.setAttribute('role', 'group'); toolbar.setAttribute('aria-label', '편집 기록');
  const undo = historyButton('되돌리기', 'undo', 'avatar_lab_undo', draft.undo);
  const redo = historyButton('다시 하기', 'redo', 'avatar_lab_redo', draft.redo);
  const reset = historyButton('처음 모습으로', 'reset', 'avatar_lab_reset', draft.reset);
  (historyRoot ?? root).append(toolbar);
  syncDetails();
  selectCategory(active);
  sync(false);
  return {
    replace(appearance) { if (draft.replace(appearance)) sync(); },
    getAppearance: draft.get,
    refreshThumbnails() { readyHair = new WeakMap(); thumbnails(); },
    dispose() {
      if (pending) cancelAnimationFrame(pending);
      hairObserver?.disconnect();
      toolbar.remove();
      root.replaceChildren();
    },
  };
}
