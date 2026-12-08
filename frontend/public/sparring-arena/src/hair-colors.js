export const HAIR_COLORS = Object.freeze({
  hairLeftPanel:'왼쪽 배색', hairMidLeft:'가운데 왼쪽 배색', hairMidRight:'가운데 오른쪽 배색', hairRightPanel:'오른쪽 배색', hairBand:'머리 띠색',
  hairInnerLeft:'왼쪽 안쪽 배색', hairInnerRight:'오른쪽 안쪽 배색',
  hairFront: '앞머리', hairSide: '옆머리', hairBack: '뒷머리', hairCrown: '정수리', hairTie: '묶은 머리',
});

export const RAINBOW_FRINGE = Object.freeze({
  hairLeftPanel:'#ecc55c', hairInnerLeft:'#e9a16d', hairMidLeft:'#d995a4',
  hairMidRight:'#adc49e', hairInnerRight:'#83a6c7', hairRightPanel:'#4e424d',
});
const fringeSections = Object.keys(RAINBOW_FRINGE);
const capSections = ['hairFront','hairSide','hairBack','hairCrown'];
export function activeHairColors(style) {
  if (style === 'panelFringe') return fringeSections;
  if (style === 'panelCrop') return ['hairLeftPanel','hairMidLeft','hairMidRight','hairRightPanel','hairBand'];
  if (style === 'topBun') return [...capSections,'hairTie','hairBand'];
  if (style === 'bald') return [];
  if (style === 'sparseRadialStrands') return ['hairCrown','hairSide'];
  if (['twoStrands','threeStrands','loopCurls'].includes(style)) return ['hairCrown'];
  if (style === 'wisps') return ['hairFront'];
  if (style === 'outlinedBun') return ['hairFront','hairSide','hairTie'];
  if (['sideBun','sideLoop','highSideKnot'].includes(style)) return [...capSections,'hairTie'];
  return capSections;
}
