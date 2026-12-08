import { fireEvent, getByRole, within } from '@testing-library/dom';
import { createAvatarEditor } from '../../public/sparring-arena/avatar-studio/avatar-editor.js';
import { createAvatarDraft } from '../../public/sparring-arena/avatar-studio/avatar-draft.js';
import { itemSections } from '../../public/sparring-arena/avatar-studio/avatar-item-options.js';
import { AVATAR_PALETTE, AVATAR_PRESETS } from '../../public/sparring-arena/src/avatar-appearance.js';
import { ITEM_KINDS } from '../../public/sparring-arena/src/avatar-details.js';

it('모든 추가 파츠는 선택 카드 목록 한 곳에 속한다', () => {
  expect(itemSections.flatMap(({ kinds }) => kinds).sort()).toEqual([...ITEM_KINDS].sort());
});

it('파츠 변경은 다른 파츠를 보존하며 반환값이나 나중 편집이 이전 snapshot을 바꾸지 않는다', () => {
  const draft = createAvatarDraft(), first = draft.get();
  expect(draft.setPart('hair', 'bob')).toBe(true);
  expect(draft.get()).toEqual({ ...first, hair: 'bob' });
  const changed = draft.get(); changed.skin = 'deep';
  expect(draft.get().skin).toBe(first.skin);
  expect(first.hair).toBe('curly');
  expect(draft.setPart('hair', 'invalid')).toBe(false);
  expect(draft.setPart('version', 2)).toBe(false);
});

it('추천 스타일 선택·초기화도 되돌리고 다시 할 수 있고 새 편집은 재실행 기록을 비운다', () => {
  const draft = createAvatarDraft(), first = draft.get();
  draft.setPart('mouth', 'open'); const custom = draft.get();
  draft.replace(AVATAR_PRESETS[1].appearance); draft.undo(); expect(draft.get()).toEqual(custom);
  draft.redo(); expect(draft.get()).toMatchObject(AVATAR_PRESETS[1].appearance);
  draft.reset(); expect(draft.get()).toEqual(first);
  draft.undo(); expect(draft.get()).toMatchObject(AVATAR_PRESETS[1].appearance);
  draft.setPart('nose', 'wide'); expect(draft.canRedo()).toBe(false);
});

describe('파츠 편집 화면', () => {
  let root, editor, onChange, portrait;
  beforeEach(() => {
    jest.useFakeTimers(); root = document.createElement('div'); document.body.append(root);
    onChange = jest.fn(); portrait = jest.fn(() => 'data:image/png;base64,preview');
    editor = createAvatarEditor(root, { portrait, onChange });
  });
  afterEach(() => { editor.dispose(); root.remove(); jest.useRealTimers(); });
  const click = (name, role = 'button') => fireEvent.click(getByRole(root, role, { name, exact: true }));

  it('파츠 화면의 썸네일은 렌더링할 수 있을 때만 그린다', () => {
    editor.dispose();
    root.replaceChildren();
    let visible = false;
    editor = createAvatarEditor(root, { portrait, onChange, canRenderPortraits: () => visible });
    click('얼굴', 'tab');
    jest.advanceTimersByTime(50);
    expect(portrait).not.toHaveBeenCalled();

    visible = true;
    editor.refreshThumbnails();
    jest.advanceTimersByTime(50);
    expect(portrait).toHaveBeenCalled();
  });

  it('서로 다른 탭의 파츠를 섞어 고르면 조합 전체를 미리보기로 전달한다', () => {
    click('머리 모양: 단발머리'); click('머리색: 구릿빛'); click('얼굴', 'tab'); click('얼굴형: 넓은 얼굴');
    click('입', 'tab'); click('입: 동그란 입'); click('코', 'tab'); click('코: 작은 코');
    const appearance = onChange.mock.lastCall[0];
    expect(appearance).toMatchObject({ hair: 'bob', hairColor: 'copper', face: 'wide', mouth: 'open', nose: 'small' });
    expect(AVATAR_PRESETS.some(preset => Object.entries(appearance).every(([key, value]) => preset.appearance[key] === value))).toBe(false);
    expect(root.querySelector('[aria-label="입: 동그란 입"]')).toHaveAttribute('aria-pressed', 'true');
    jest.advanceTimersByTime(20);
    expect(portrait).toHaveBeenCalledWith(expect.objectContaining({ hair: 'bob', face: 'wide', nose: 'small' }), 128);
    click('되돌리기'); expect(onChange.mock.lastCall[0].nose).toBe('round');
    click('다시 하기'); expect(onChange.mock.lastCall[0].nose).toBe('small');
  });

  it('얼굴에서 2D 표정을 켜고 입 탭에서 모양을 고른 뒤 되돌린다', () => {
    click('얼굴', 'tab');
    const face = within(getByRole(root, 'tabpanel'));
    fireEvent.change(face.getByLabelText('표정 방식'), { target: { value: 'simple' } });
    expect(face.queryByRole('button', { name: /^입 모양:/ })).toBeNull();
    click('입', 'tab');
    const mouth = within(getByRole(root, 'tabpanel'));
    expect(mouth.queryByRole('button', { name: '입: 동그란 입' })).toBeNull();
    click('입 모양: V자 미소');
    expect(mouth.getByRole('button', { name: '입 모양: V자 미소' })).toHaveAttribute('aria-pressed', 'true');
    expect(onChange.mock.lastCall[0].details.face).toMatchObject({ preset: 'simple', mouthShape: 'v' });
    click('되돌리기');
    expect(mouth.getByRole('button', { name: '입 모양: 표정 기본 입' })).toHaveAttribute('aria-pressed', 'true');
    click('표정 방식 바꾸기');
    expect(getByRole(root, 'tab', { name: '얼굴' })).toHaveFocus();
    click('되돌리기');
    expect(onChange.mock.lastCall[0].details).toBeUndefined();
  });

  it('2D 눈꺼풀과 입 안쪽 색이 그림에 반영되는 표정에서만 설정을 보여 준다', () => {
    click('얼굴', 'tab');
    const panel = () => within(getByRole(root, 'tabpanel'));
    fireEvent.change(panel().getByLabelText('표정 방식'), { target: { value: 'round' } });
    click('눈', 'tab');
    expect(panel().getByRole('slider', { name: '눈꺼풀' })).toBeVisible();
    click('눈 모양: 동공이 있는 타원 고리눈');
    expect(panel().queryByRole('slider', { name: '눈꺼풀' })).toBeNull();
    click('입', 'tab');
    expect(panel().getByLabelText('입 안쪽 색')).not.toBeVisible();
    fireEvent.change(panel().getByRole('slider', { name: '입꼬리' }), { target: { value: '.75' } });
    expect(panel().getByLabelText('입 안쪽 색')).toBeVisible();
    click('입 모양: 굵게 꺾인 찡그린 입');
    expect(panel().queryByRole('slider', { name: '입꼬리' })).toBeNull();
    expect(panel().getByLabelText('입 안쪽 색')).not.toBeVisible();
  });

  it('흉터 카드로 모양을 교체할 때 위치를 보존하고 없음 카드로 제거한다', () => {
    click('얼굴', 'tab');
    const panel = within(getByRole(root, 'tabpanel'));
    click('흉터 모양: 봉합 자국');
    fireEvent.change(panel.getByLabelText('흉터 위치'), { target: { value: 'right' } });
    click('흉터 모양: 사선 흉터');
    expect(editor.getAppearance().details.scar).toMatchObject({ style: 'slash', side: 'right' });
    click('흉터 모양: 없음');
    expect(editor.getAppearance().details?.scar).toBeUndefined();
    expect(panel.queryByLabelText('흉터 위치')).toBeNull();
    click('되돌리기');
    expect(panel.getByRole('button', { name: '흉터 모양: 사선 흉터' })).toHaveAttribute('aria-pressed', 'true');
    expect(panel.getByLabelText('흉터 위치')).toHaveValue('right');
  });

  it('2D 눈썹 카드로 눈과 입을 보존하며 눈썹만 바꾼다', () => {
    editor.replace({
      ...editor.getAppearance(),
      details: { face: { preset: 'soft-brows', eyeShape: 'dots', mouthShape: 'v' } },
    });
    click('눈썹', 'tab');
    const panel = within(getByRole(root, 'tabpanel'));
    expect(panel.getByRole('button', { name: '눈썹 모양: 표정 기본 눈썹' })).toHaveAttribute('aria-pressed', 'true');
    click('눈썹 모양: 굵은 일자 눈썹');
    expect(editor.getAppearance().details.face).toMatchObject({
      preset: 'soft-brows', browShape: 'block-brows', eyeShape: 'dots', mouthShape: 'v',
    });
    expect(panel.getByRole('slider', { name: '눈썹 길이' })).toBeVisible();
    click('눈썹 모양: 없음');
    expect(editor.getAppearance().details.face.browShape).toBe('none');
    expect(panel.queryByRole('slider', { name: '눈썹 길이' })).toBeNull();
    click('되돌리기');
    expect(panel.getByRole('button', { name: '눈썹 모양: 굵은 일자 눈썹' })).toHaveAttribute('aria-pressed', 'true');
    click('눈썹 모양: 표정 기본 눈썹');
    expect(editor.getAppearance().details.face.browShape).toBeUndefined();
  });

  it('리본 머리핀은 앞머리 가운데에 붙고 망토와 날개는 등에서 바꿀 수 있다', () => {
    click('모자', 'tab');
    click('모자 모양: 리본 머리핀');
    expect(within(getByRole(root, 'tabpanel')).queryByLabelText('위치', { exact: true })).toBeNull();
    click('망토·날개', 'tab');
    const backwear = within(getByRole(root, 'tabpanel'));
    click('망토');
    expect(backwear.getByRole('slider', { name: '크기' })).toBeVisible();
    expect(backwear.getByRole('slider', { name: '길이' })).toBeVisible();
    fireEvent.change(backwear.getByLabelText('망토 형태'), { target: { value: 'train' } });
    expect(editor.getAppearance().details.items).toEqual([
      expect.objectContaining({ kind: 'bow-pin', anchor: 'hairCenter', size: 1.01, length: 1 }),
      expect.objectContaining({ kind: 'cape', anchor: 'back', cut: 'train' }),
    ]);
    click('망토');
    expect(editor.getAppearance().details.items).toEqual([expect.objectContaining({ kind: 'bow-pin' })]);
    click('되돌리기');
    expect(backwear.getByLabelText('망토 형태')).toHaveValue('train');
    click('깃털 날개 한 쌍');
    expect(editor.getAppearance().details.items).toEqual([
      expect.objectContaining({ kind: 'bow-pin' }), expect.objectContaining({ kind: 'wing-pair', anchor: 'back' }),
    ]);
  });

  it('새 옷 장식 카드를 고르면 같은 위치에서 바로 교체하고 한 번에 되돌린다', () => {
    click('망토·날개', 'tab');
    click('망토');
    click('옷', 'tab');
    const outfit = within(getByRole(root, 'tabpanel'));
    const picker = within(outfit.getByRole('group', { name: '파츠 카드' }));
    const settings = within(outfit.getByRole('group', { name: '상세 설정' }));
    const charm = picker.getByRole('button', { name: '참 장식' });
    const badge = picker.getByRole('button', { name: '목걸이 명찰' });
    expect(picker.getByRole('button', { name: '옷 모양: 재킷' })).toBeVisible();
    expect(settings.getByRole('button', { name: '옷 색: 크림' })).toBeVisible();
    expect(picker.queryByRole('button', { name: '옷 색: 크림' })).toBeNull();
    expect(within(charm).getByText('× 빼기')).not.toBeVisible();
    fireEvent.click(charm);
    expect(within(charm).getByText('× 빼기')).toBeVisible();
    expect(charm).toHaveAttribute('data-ph-capture-attribute-action', 'avatar_detail_item_remove');
    expect(settings.queryByRole('button', { name: '빼기' })).toBeNull();
    fireEvent.change(settings.getByLabelText('위치'), { target: { value: 'leftHand' } });
    expect(settings.getByRole('slider', { name: '크기' })).toBeVisible();
    expect(picker.queryByLabelText('위치')).toBeNull();
    fireEvent.click(badge);
    expect(charm).toHaveAttribute('aria-pressed', 'false');
    expect(badge).toHaveAttribute('aria-pressed', 'true');
    expect(editor.getAppearance().details.items).toEqual([
      expect.objectContaining({ kind: 'cape', anchor: 'back' }),
      expect.objectContaining({ kind: 'lanyard-badge', anchor: 'leftHand' }),
    ]);
    click('되돌리기');
    expect(editor.getAppearance().details.items[1]).toMatchObject({ kind: 'charm', anchor: 'leftHand' });
    click('다시 하기');
    const selectedBadge = picker.getByRole('button', { name: '목걸이 명찰', pressed: true });
    fireEvent.click(selectedBadge);
    expect(editor.getAppearance().details.items).toEqual([expect.objectContaining({ kind: 'cape' })]);
    expect(selectedBadge).toHaveAttribute('aria-pressed', 'false');
    expect(selectedBadge).toHaveAttribute('data-ph-capture-attribute-action', 'avatar_detail_item_add');
    click('되돌리기');
    expect(editor.getAppearance().details.items[1]).toMatchObject({ kind: 'lanyard-badge', anchor: 'leftHand' });
    fireEvent.click(picker.getByRole('button', { name: '없음' }));
    expect(editor.getAppearance().details.items).toEqual([expect.objectContaining({ kind: 'cape' })]);
  });

  it('머리핀의 위치와 치수는 고정하고 이미 저장된 값은 유지한다', () => {
    editor.replace({
      ...AVATAR_PRESETS[0].appearance,
      hat: 'cap',
      details: { items: [{ id: 'saved-pin', kind: 'lightning-pin', anchor: 'hairLeft', color: '#112233', size: .79, length: 1.32 }] },
    });
    click('모자', 'tab');
    const hats = within(getByRole(root, 'tabpanel'));
    const cap = hats.getByRole('button', { name: '모자 모양: 캡' });
    const flower = hats.getByRole('button', { name: '모자 모양: 꽃 머리핀' });
    expect(flower.parentElement).toBe(cap.parentElement);
    expect(hats.getByRole('button', { name: '모자 모양: 번개 머리핀', pressed: true })).toBeVisible();
    expect(hats.queryByRole('group', { name: '모자 색', exact: true })).toBeNull();
    expect(hats.queryByRole('group', { name: '장식 색', exact: true })).toBeNull();
    fireEvent.change(hats.getByLabelText('번개 색'), { target: { value: '#123456' } });
    fireEvent.change(hats.getByLabelText('테두리 색'), { target: { value: '#fedcba' } });
    expect(hats.queryByLabelText('위치', { exact: true })).toBeNull();
    expect(hats.queryByRole('slider')).toBeNull();
    expect(editor.getAppearance().details.items[0]).toMatchObject({
      kind: 'lightning-pin', anchor: 'hairLeft', size: .79, length: 1.32, color: '#123456', accentColor: '#fedcba',
    });
    click('모자 모양: 번개 머리핀');
    expect(editor.getAppearance().details).toBeUndefined();
    expect(hats.getByRole('group', { name: '모자 색', exact: true })).toBeVisible();
    click('되돌리기');
    expect(editor.getAppearance().details.items[0]).toMatchObject({ kind: 'lightning-pin', anchor: 'hairLeft', size: .79, length: 1.32 });
    click('모자 모양: 꽃 머리핀');
    expect(editor.getAppearance().details.items).toEqual([expect.objectContaining({ kind: 'flower-pin', anchor: 'hairRight', size: 1, length: 1 })]);
    click('모자 모양: 번개 머리핀');
    expect(hats.getByRole('status')).toBeEmptyDOMElement();
    expect(editor.getAppearance().details.items).toEqual([expect.objectContaining({ kind: 'lightning-pin', anchor: 'hairRight', size: .97, length: 1 })]);
    click('모자 모양: 캡');
    expect(hats.getByRole('group', { name: '모자 색', exact: true })).toBeVisible();
    expect(hats.getByLabelText('모자 챙·띠')).toBeVisible();
    click('모자 모양: 모자 없음');
    expect(hats.queryByRole('group', { name: '상세 설정' })).toBeNull();
  });

  it('가방을 골라야 색이 나오고 종류에 따라 해당하는 장식 색이 바뀐다', () => {
    click('가방', 'tab');
    const bags = within(getByRole(root, 'tabpanel'));
    expect(bags.queryByRole('group', { name: '상세 설정' })).toBeNull();
    click('가방 모양: 백팩');
    const colors = within(bags.getByRole('group', { name: '가방 색', exact: true }));
    expect(colors.getByRole('button', { name: '가방 색: 코랄' })).toBeVisible();
    fireEvent.change(colors.getByLabelText('직접 선택'), { target: { value: '#123456' } });
    expect(editor.getAppearance().details.colors.bag).toBe('#123456');
    expect(bags.getByLabelText('가방 금속 장식')).toBeVisible();
    click('가방 모양: 포도송이 크로스백');
    expect(bags.queryByLabelText('가방 금속 장식')).toBeNull();
    expect(bags.getByLabelText('포도 가방 잎')).toBeVisible();
    click('가방 모양: 가방 없음');
    expect(bags.queryByRole('group', { name: '상세 설정' })).toBeNull();
    click('되돌리기');
    expect(bags.getByLabelText('포도 가방 잎')).toBeVisible();
  });

  it('기존 맨발 아바타를 편집하면 발 색과 신발 색이 착용 상태에 맞게 바뀐다', () => {
    editor.replace({ ...AVATAR_PRESETS[0].appearance, details: { colors: { feet: '#123456' } } });
    click('신발', 'tab');
    const shoes = within(getByRole(root, 'tabpanel'));
    expect(shoes.getByRole('button', { name: '신발 모양: 맨발', pressed: true })).toBeVisible();
    expect(shoes.getByLabelText('발', { exact: true })).toHaveValue('#123456');
    expect(shoes.queryByLabelText('신발 밑창')).toBeNull();
    expect(shoes.queryByRole('group', { name: '신발 색' })).toBeNull();
    click('신발 모양: 하이탑');
    expect(shoes.queryByLabelText('발', { exact: true })).toBeNull();
    expect(shoes.getByLabelText('신발 밑창')).toBeVisible();
    click('신발 색: 코랄');
    expect(editor.getAppearance()).toMatchObject({
      shoes: 'highTop', shoeColor: 'coral', details: { colors: { feet: '#123456', shoes: AVATAR_PALETTE.shoeColor.coral } },
    });
    click('신발 모양: 맨발');
    expect(shoes.getByLabelText('발', { exact: true })).toHaveValue('#123456');
    click('되돌리기');
    expect(shoes.getByRole('button', { name: '신발 모양: 하이탑', pressed: true })).toBeVisible();
  });

  it('민소매에서 소매 설정을 숨기고 긴팔로 돌아오면 이전 편집값을 복원한다', () => {
    click('옷', 'tab');
    const outfit = within(getByRole(root, 'tabpanel'));
    const change = (label, value) => fireEvent.change(outfit.getByLabelText(label, { exact: true }), { target: { value } });
    change('상의 무늬', 'plaid');
    change('소매 줄무늬', 'on');
    click('소맷단 배색 넣기');
    change('소맷단 색', '#123456');
    change('소매 길이', 'sleeveless');
    expect(outfit.queryByLabelText('소매', { exact: true })).toBeNull();
    expect(outfit.queryByLabelText('소매 줄무늬')).toBeNull();
    expect(outfit.queryByLabelText('소맷단 색')).toBeNull();
    expect(outfit.getByLabelText('상의 무늬')).toHaveValue('plaid');
    change('소매 길이', 'long');
    expect(outfit.getByLabelText('소매')).toBeVisible();
    expect(outfit.getByLabelText('소매 줄무늬')).toHaveValue('on');
    expect(outfit.getByLabelText('소맷단 색')).toHaveValue('#123456');
  });

  it('한 잎 새싹은 같은 목록의 두 카드로 고르고 색을 유지하며 크기를 바꾼다', () => {
    editor.replace({
      ...AVATAR_PRESETS[0].appearance,
      details: { items: [{ id: 'saved-leaf', kind: 'single-leaf', anchor: 'head', color: '#66733a', size: .45, length: .55 }] },
    });
    click('모자', 'tab');
    const hats = within(getByRole(root, 'tabpanel'));
    const small = hats.getByRole('button', { name: '모자 모양: 작은 한 잎 새싹' });
    const regular = hats.getByRole('button', { name: '모자 모양: 한 잎 새싹' });
    expect(small.parentElement).toBe(regular.parentElement);
    expect(small).toHaveAttribute('aria-pressed', 'true');
    expect(editor.getAppearance().details.items[0]).toMatchObject({ size: .45, length: .55 });
    click('모자 모양: 한 잎 새싹');
    expect(editor.getAppearance().details.items).toEqual([expect.objectContaining({
      id: 'saved-leaf', color: '#66733a', size: .7, length: 1,
    })]);
    click('모자 모양: 작은 한 잎 새싹');
    expect(editor.getAppearance().details.items[0]).toMatchObject({ size: .43, length: .52 });
    click('되돌리기');
    expect(hats.getByRole('button', { name: '모자 모양: 한 잎 새싹' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('뾰족 모자와 무지 고깔을 각각의 고정 치수로 적용한다', () => {
    click('모자', 'tab');
    const hats = within(getByRole(root, 'tabpanel'));
    click('모자 모양: 무지 고깔');
    expect(editor.getAppearance().details.items[0]).toMatchObject({ kind: 'pointed-hat', hatStyle: 'plain-cone', size: 1.04, length: 1.1 });
    expect(hats.queryByLabelText('뾰족 모자 형태')).toBeNull();
    click('모자 모양: 뾰족 모자');
    expect(editor.getAppearance().details.items[0]).toMatchObject({ kind: 'pointed-hat', size: 1.18, length: .86 });
    expect(editor.getAppearance().details.items[0].hatStyle).toBeUndefined();
    expect(hats.queryByRole('slider')).toBeNull();
  });

  it('솟은 머리카락과 머리핀을 함께 고르고 기본 머리로 바꿔도 핀을 유지한다', () => {
    click('머리 모양: 넓은 일자 앞머리와 둥근 턱선 단발');
    const hair = within(getByRole(root, 'tabpanel'));
    expect(hair.getByRole('slider', { name: '단발 길이' })).toBeVisible();
    click('머리 모양: 솟은 머리카락');
    expect(hair.queryByRole('slider', { name: '단발 길이' })).toBeNull();
    click('머리색: 구릿빛');
    click('모자', 'tab');
    click('모자 모양: 리본 머리핀');
    expect(editor.getAppearance().details.items).toEqual([
      expect.objectContaining({ kind: 'tuft', color: AVATAR_PALETTE.hairColor.copper }),
      expect.objectContaining({ kind: 'bow-pin', anchor: 'hairCenter' }),
    ]);
    click('머리', 'tab');
    click('머리 모양: 단발머리');
    expect(editor.getAppearance()).toMatchObject({ hair: 'bob', details: { items: [{ kind: 'bow-pin' }] } });
  });

  it('기존 책을 한 카드로 표시하고 바닥 소지품과 함께 적용한다', () => {
    editor.replace({ ...AVATAR_PRESETS[0].appearance, handheld: 'book' });
    click('소지품', 'tab');
    const belongings = within(getByRole(root, 'tabpanel'));
    const book = belongings.getByRole('button', { name: /책$/ });
    const ball = belongings.getByRole('button', { name: '공', exact: true });
    expect(book.parentElement).toBe(ball.parentElement);
    expect(book).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(ball);
    expect(editor.getAppearance()).toMatchObject({ handheld: 'book', details: { items: [{ kind: 'ball', anchor: 'ground' }] } });
    fireEvent.click(book);
    expect(editor.getAppearance()).toMatchObject({ handheld: 'none', details: { items: [{ kind: 'ball', anchor: 'ground' }] } });
    click('되돌리기');
    expect(editor.getAppearance()).toMatchObject({ handheld: 'book', details: { items: [{ kind: 'ball', anchor: 'ground' }] } });
    click('손에 드는 물건: 차가운 커피');
    click('손에 드는 물건: 책');
    expect(editor.getAppearance()).toMatchObject({ handheld: 'none', details: { items: [
      { kind: 'ball', anchor: 'ground' }, { kind: 'book', anchor: 'rightHand' },
    ] } });
  });

  it('기본 모자와 새싹·뾰족 모자를 같은 선택지에서 바꾸고 모자색을 적용한다', () => {
    click('모자', 'tab');
    click('모자 모양: 버킷햇');
    click('모자 모양: 새싹');
    expect(editor.getAppearance()).toMatchObject({ hat: 'none', details: { items: [{kind:'sprout'}] } });
    const hats = within(getByRole(root, 'tabpanel'));
    expect(hats.queryByRole('group', { name: '모자 색', exact: true })).toBeNull();
    fireEvent.change(hats.getByLabelText('색', { exact: true }), { target: { value: AVATAR_PALETTE.hatColor.mint } });
    expect(editor.getAppearance().details.items[0].color).toBe(AVATAR_PALETTE.hatColor.mint);
    click('모자 모양: 뾰족 모자');
    expect(editor.getAppearance().details.items).toEqual([expect.objectContaining({kind:'pointed-hat'})]);
    click('모자 모양: 캡');
    expect(editor.getAppearance().hat).toBe('cap');
    expect(editor.getAppearance().details).toBeUndefined();
    click('되돌리기');
    expect(getByRole(root,'button',{name:'모자 모양: 뾰족 모자'})).toHaveAttribute('aria-pressed','true');
  });

  it('화살표와 Home/End로 탭을 이동하고 선택하지 않은 패널은 숨긴다', () => {
    const hair = getByRole(root, 'tab', { name: '머리' }); hair.focus();
    fireEvent.keyDown(hair, { key: 'ArrowRight' });
    expect(getByRole(root, 'tab', { name: '눈썹' })).toHaveFocus();
    fireEvent.keyDown(getByRole(root, 'tab', { name: '눈썹' }), { key: 'ArrowRight' });
    const eyes = getByRole(root, 'tab', { name: '눈' });
    expect(eyes).toHaveFocus(); expect(eyes).toHaveAttribute('aria-selected', 'true');
    expect(within(getByRole(root, 'tabpanel')).getByRole('button', { name: '눈: 작은 눈' })).toBeVisible();
    fireEvent.keyDown(eyes, { key: 'End' });
    expect(getByRole(root, 'tab', { name: '소지품' })).toHaveFocus();
    expect(root.querySelector('#avatar-panel-hair').hidden).toBe(true);
  });

  it('신발 모양과 색을 독립적으로 고르고 발 부분 썸네일을 보여 주며 되돌릴 수 있다', () => {
    const before = onChange.mock.lastCall[0];
    click('신발', 'tab'); click('신발 모양: 하이탑'); click('신발 색: 검정');
    expect(onChange.mock.lastCall[0]).toEqual({ ...before, shoes: 'highTop', shoeColor: 'ink' });
    jest.advanceTimersByTime(20);
    expect(portrait).toHaveBeenCalledWith(expect.objectContaining({ shoes: 'slipOn', shoeColor: 'ink' }), 128, 'feet');
    click('되돌리기');
    expect(onChange.mock.lastCall[0]).toEqual({ ...before, shoes: 'highTop' });
    click('다시 하기');
    expect(onChange.mock.lastCall[0].shoeColor).toBe('ink');
  });

  it('편집 초기화와 추천 스타일은 실제 선택·버튼 상태를 일치시킨다', () => {
    click('머리 모양: 긴 생머리'); click('처음 모습으로');
    expect(getByRole(root, 'button', { name: '머리 모양: 곱슬머리' })).toHaveAttribute('aria-pressed', 'true');
    expect(getByRole(root, 'button', { name: '처음 모습으로' })).toBeDisabled();
    editor.replace(AVATAR_PRESETS[1].appearance);
    expect(getByRole(root, 'button', { name: '머리 모양: 단발머리' })).toHaveAttribute('aria-pressed', 'true');
    expect([...root.querySelectorAll('button')].every(button => button.dataset.phCaptureAttributeAction)).toBe(true);
  });

  it('모자·색상·선글라스를 골라도 머리와 신발을 유지하고 각 선택을 되돌릴 수 있다', () => {
    const original = onChange.mock.lastCall[0];
    click('모자', 'tab'); click('모자 모양: 버킷햇'); click('모자 색: 민트');
    click('안경', 'tab'); click('안경: 선글라스');
    expect(onChange.mock.lastCall[0]).toEqual({ ...original, hat: 'bucket', hatColor: 'mint', glasses: 'sunglasses' });
    click('되돌리기'); expect(onChange.mock.lastCall[0]).toEqual({ ...original, hat: 'bucket', hatColor: 'mint' });
    click('다시 하기'); expect(onChange.mock.lastCall[0].glasses).toBe('sunglasses');
    click('모자', 'tab'); click('모자 모양: 모자 없음');
    expect(onChange.mock.lastCall[0]).toEqual({ ...original, hatColor: 'mint', glasses: 'sunglasses' });
  });

  it('안경 색과 의상 무늬를 각 탭에서 바꾸고 다른 탭의 설정을 보존한다', () => {
    click('안경', 'tab');
    const glasses = within(getByRole(root, 'tabpanel'));
    expect(glasses.queryByLabelText('선글라스 렌즈')).toBeNull();
    click('안경: 선글라스');
    fireEvent.change(glasses.getByLabelText('선글라스 렌즈'), { target: { value: '#123456' } });
    click('옷', 'tab');
    const outfit = within(getByRole(root, 'tabpanel'));
    expect(outfit.queryByLabelText('선글라스 렌즈')).toBeNull();
    click('옷 모양: 재킷');
    fireEvent.change(outfit.getByLabelText('상의 무늬'), { target: { value: 'plaid' } });
    expect(editor.getAppearance().details).toMatchObject({
      colors: { glassesLens: '#123456' },
      outfit: { shape: 'jacket', pattern: 'plaid' },
    });
  });

  it('가방과 소지품을 섞어 고르고 해당 물건을 확대한 썸네일로 비교한다', () => {
    const original = onChange.mock.lastCall[0];
    click('가방', 'tab'); click('가방 모양: 백팩'); click('가방 색: 네이비');
    jest.advanceTimersByTime(20);
    expect(portrait).toHaveBeenCalledWith(expect.objectContaining({ bag: 'shoulder' }), 128, 'bag');
    click('소지품', 'tab'); click('손에 드는 물건: 차가운 커피');
    jest.advanceTimersByTime(20);
    expect(portrait).toHaveBeenCalledWith(expect.objectContaining({ handheld: 'hotCoffee' }), 128, 'handheld');
    expect(onChange.mock.lastCall[0]).toEqual({ ...original, bag: 'backpack', bagColor: 'navy', handheld: 'icedCoffee' });
    click('되돌리기'); expect(onChange.mock.lastCall[0]).toEqual({ ...original, bag: 'backpack', bagColor: 'navy' });
  });
});
