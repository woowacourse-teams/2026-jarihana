import { createEditorIcon } from './avatar-editor-icons.js';

const faceAndHair = [
  { id: 'face', name: '얼굴', fields: ['face', 'skin'] },
  { id: 'hair', name: '머리', fields: ['hair', 'hairColor'] },
  { id: 'eyebrows', name: '눈썹', fields: ['eyebrows'] },
  { id: 'eyes', name: '눈', fields: ['eyes'] },
  { id: 'nose', name: '코', fields: ['nose'] },
  { id: 'mouth', name: '입', fields: ['mouth'] },
];
const clothes = [
  { id: 'outfit', name: '상의', fields: ['outfit'] },
  { id: 'bottom', name: '하의', fields: [] },
  { id: 'belt', name: '허리띠', fields: [] },
];
const clothingAndAccessories = [
  { id: 'clothes', name: '옷', icon: 'outfit', children: clothes },
  { id: 'shoes', name: '신발', fields: ['shoes', 'shoeColor'] },
  { id: 'hat', name: '모자', fields: ['hat', 'hatColor'] },
  { id: 'glasses', name: '안경', fields: ['glasses'] },
  { id: 'bag', name: '가방', fields: ['bag', 'bagColor'] },
  { id: 'backwear', name: '망토·날개', fields: [] },
  { id: 'handheld', name: '소지품', fields: ['handheld'] },
];
export const CATEGORIES = [
  ...faceAndHair,
  ...clothingAndAccessories.flatMap(category => category.children ?? category),
];

function tabList(label, options, onSelect, sub = false) {
  const list = document.createElement('div');
  list.classList.add('wardrobe-tabs', sub ? 'outfit-tabs' : 'part-tabs');
  list.setAttribute('role', 'tablist');
  list.setAttribute('aria-label', label);
  const buttons = options.map(({ id, name, icon }, index) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.id = 'avatar-tab-' + id;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', 'avatar-panel-' + id);
    tab.dataset.phCaptureAttributeAction = sub ? 'avatar_outfit_tab_change' : 'avatar_lab_category_change';
    if (!sub) tab.append(createEditorIcon(icon ?? id));
    tab.append(name);
    tab.addEventListener('click', () => onSelect(id));
    tab.addEventListener('keydown', event => {
      const count = options.length;
      const next = { Home: 0, End: count - 1, ArrowLeft: (index + count - 1) % count, ArrowRight: (index + 1) % count }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      onSelect(options[next].id);
      buttons[next].focus();
    });
    list.append(tab);
    return tab;
  });
  function mark(id, focus = false) {
    buttons.forEach((tab, index) => {
      const selected = options[index].id === id;
      tab.tabIndex = selected ? 0 : -1;
      tab.setAttribute('aria-selected', String(selected));
      if (selected && focus) tab.focus();
    });
  }
  return { list, mark };
}

export function createPartNavigation(root, panels, onSelect) {
  const menu = document.createElement('div');
  menu.className = 'part-navigation';
  const switcher = document.createElement('div');
  switcher.className = 'wardrobe-tabs part-sections';
  switcher.setAttribute('role', 'group');
  switcher.setAttribute('aria-label', '꾸미기 분류');
  menu.append(switcher);
  root.append(menu);

  const clothing = document.createElement('div');
  clothing.id = 'avatar-panel-clothes';
  clothing.className = 'part-clothes';
  clothing.setAttribute('role', 'tabpanel');
  clothing.setAttribute('aria-labelledby', 'avatar-tab-clothes');
  const sub = tabList('옷 종류', clothes, select, true);
  clothing.append(sub.list);
  root.append(clothing);
  const isClothing = id => clothes.some(part => part.id === id);
  for (const [id, { panel }] of panels) (isClothing(id) ? clothing : root).append(panel);

  let garment = 'outfit';
  function section(label, icon, options) {
    const button = document.createElement('button');
    button.type = 'button';
    button.append(createEditorIcon(icon), label);
    button.dataset.phCaptureAttributeAction = 'avatar_section_change';
    const tabs = tabList('꾸밀 부분', options, select);
    const group = { button, tabs, options, last: options[0].id };
    button.addEventListener('click', () => select(group.last));
    switcher.append(button);
    menu.append(tabs.list);
    return group;
  }
  const sections = [
    section('얼굴·헤어', 'portrait', faceAndHair),
    section('의상·소품', 'hanger', clothingAndAccessories),
  ];

  function select(id, focus = false) {
    if (id === 'clothes') id = garment;
    const inClothes = isClothing(id);
    const category = inClothes ? 'clothes' : id;
    for (const group of sections) {
      const active = group.options.some(option => option.id === category);
      group.button.setAttribute('aria-pressed', String(active));
      group.tabs.list.hidden = !active;
      if (active) {
        group.last = category;
        group.tabs.mark(category, focus);
      }
    }
    clothing.hidden = !inClothes;
    if (inClothes) {
      garment = id;
      sub.mark(id);
    }
    for (const [key, { panel }] of panels) panel.hidden = key !== id;
    onSelect(id);
  }
  return select;
}
