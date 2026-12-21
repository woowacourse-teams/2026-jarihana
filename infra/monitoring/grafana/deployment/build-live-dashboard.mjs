import assert from 'node:assert/strict';
import { writeFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDashboard } from './build-dashboard.mjs';
import { queryCatalog } from './queries.mjs';

export const liveOutput = new URL('../provisioning/dashboards/json/jarihana-deployment-live.json', import.meta.url);
const colors = JSON.parse(readFileSync(new URL('./source/colors.json', import.meta.url), 'utf8'));
const middleDot = String.fromCharCode(183);
const clone = value => structuredClone(value);
const phase = queryCatalog['prod/deployment_phase'];
export const detailQuery = name => phase.replaceAll('jarihana_deployment_phase', `jarihana_deployment_detail_${name}`);
const timestampFresh = updated => `(time() - ${updated} < 15) and (${updated} <= time() + 5) and (time() - timestamp(${updated}) < 30)`;
export function planObserverActiveQuery() {
  const selector = '{environment="prod",actor="plan-observer"}';
  const code = `jarihana_deployment_substep_code${selector}`;
  const run = `jarihana_deployment_substep_run${selector}`;
  const updated = `jarihana_deployment_substep_updated_timestamp_seconds${selector}`;
  return `max((((${code} >= 101) and (${code} <= 104)) and on(environment,actor) (${run} > 0) and on(environment,actor) (${timestampFresh(updated)})) * 0 + 1) or vector(0)`;
}
export function substepQuery(code) {
  assert(Number.isInteger(code) && code >= 101 && code <= 806);
  const planned = code >= 101 && code <= 104;
  const selector = planned ? '{environment="prod",actor="plan-observer"}' : '{environment="prod"}';
  const active = `jarihana_deployment_substep_code${selector} == ${code}`;
  const sameRun = planned
    ? `jarihana_deployment_substep_run${selector} > 0`
    : `jarihana_deployment_substep_run${selector} == on() group_left() (${detailQuery('run')})`;
  const updated = `jarihana_deployment_substep_updated_timestamp_seconds${selector}`;
  const fresh = timestampFresh(updated);
  const running = planned ? 'vector(1)' : `(${phase}) >= 1 and (${phase}) <= 5`;
  return `max(((${active}) and on(environment,actor) (${sameRun}) and on(environment,actor) (${fresh}) and on() (${running})) * 0 + 1) or vector(0)`;
}
export function activeStageQuery() {
  const stage = `(${detailQuery('stage')})`;
  const fallback = `(((${phase}) == 2) * 0 + 3) or (((${phase}) == 4) * 0 + 7) or (((${phase}) >= 5 and (${phase}) <= 6) * 0 + 8)`;
  const plan = `(${planObserverActiveQuery()})`;
  return `((vector(1) and on() (${plan} > 0)) or ((${stage} >= 0) and on() (${plan} == 0)) or ((${fallback}) and on() (${plan} == 0)) or vector(-1))`;
}
const names = ['대기', '후보 준비', '작업 인계', '트래픽 전환', '안정성 관찰', '종료 확인', '배포 완료', '롤백 중', '롤백 완료', '확인 필요'];
const phaseColor = n => n === 6 ? colors.good : n === 9 ? colors.bad : [2, 3, 7, 8].includes(n) ? colors.warning : colors.blue;
const mappings = Object.fromEntries(names.map((text, n) => [n, { text, color: phaseColor(n) }]));
mappings[-1] = { text: '구성 / 수집 확인', color: colors.unknown };
const operationNames = ['진행 중인 원격 작업 없음', '후보 EC2 시작 / 이미지 준비 / PAUSED 기동', '초기 워커 소유권 설정', '기존 워커 업무 반납 / 실행 중 업무 정리', '후보 워커 소유권 획득 / 활성화', '후보 워커 300초 관찰', '후보 워커 COMPLETE 확정', '이전 앱 정상 종료 / EC2 중지 확인', '워커 소유권 복구', '프론트 배포 파일 준비', 'S3 게시 / CloudFront 갱신', '프론트 HTTP 300초 관찰', '이전 프론트 복구'];
const help = [
  '실행 중인 배포가 없습니다. 마지막 관측과 실제 요청 경로를 확인하세요.',
  '후보 EC2를 켜고 이미지를 준비합니다. PAUSED 기동 후 직접 health와 telemetry를 확인합니다.',
  '기존 워커가 업무를 반납합니다. 실행 중 업무가 정리되고 소유권이 해제되어야 전환합니다.',
  'Nginx 설정 검증과 reload 후 실제 경로를 확인합니다. 프론트 게시와 후보 워커 활성화를 수행합니다.',
  'HTTP와 워커를 각각 최소 300초 관찰합니다. 연속 비정상이나 관측 불명확은 실패 조건입니다.',
  '이전 Nginx 연결 정리를 확인하고 후보를 COMPLETE로 확정합니다. 이전 앱 정상 종료 후 EC2를 중지합니다.',
  '저널의 배포가 완료되었습니다. 아래 실제 요청 경로와 앱 상태로 현재 서비스 상태를 확인하세요.',
  'HTTP 경로와 워커 소유권을 복구합니다. 복구 대상의 실제 route와 상태를 확인하세요.',
  '저널의 롤백이 완료되었습니다. 실제 route와 앱 상태를 함께 확인하세요.',
  '자동 진행을 보류했습니다. 저널 사유와 Actions 실행을 확인하세요. 두 서버가 켜져 있을 수 있습니다.',
];

function target(expr, legend, range = false) {
  return { kind: 'PanelQuery', spec: { hidden: false, refId: legend, query: { datasource: { name: 'prometheus' }, group: 'prometheus', kind: 'DataQuery', version: 'v0', spec: { editorMode: 'code', expr, format: 'time_series', instant: !range, range, legendFormat: legend } } } };
}
function data(queries) { return { kind: 'QueryGroup', spec: { queries, queryOptions: {}, transformations: [] } }; }
function item(name, x, y, width, height) { return { kind: 'GridLayoutItem', spec: { element: { kind: 'ElementReference', name }, x, y, width, height } }; }
function stat(base, id, title, expr, values, options = {}) {
  const panel = clone(base.spec.elements['panel-101']);
  Object.assign(panel.spec, { id, title, description: options.description ?? '', data: data([target(expr, `value_${id}`)]) });
  const viz = panel.spec.vizConfig.spec;
  Object.assign(viz.fieldConfig.defaults, { mappings: values ? [{ type: 'value', options: values }] : [], noValue: '확인 불가', unit: options.unit ?? 'none' });
  viz.options.colorMode = 'value';
  viz.options.text = { valueSize: options.size ?? 24 };
  return panel;
}
export function wrapSubstepTitle(text) {
  const lines = [];
  let line = '';
  const width = value => [...value].reduce((sum, character) => sum + (character.codePointAt(0) > 255 ? 2 : 1), 0);
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && width(next) > 18) { lines.push(line); line = word; }
    else line = next;
  }
  if (line) lines.push(line);
  return lines.join('\n');
}

function node(name, text, x, y, width, height, size = 18, color = colors.text, field) {
  return { name, type: field ? 'metric-value' : 'rectangle', placement: { left: x, top: y, width, height, rotation: 0 }, constraint: { horizontal: 'left', vertical: 'top' }, background: { color: { fixed: 'transparent' } }, border: { color: { fixed: colors.line }, width: 0, radius: 0 }, config: { align: 'left', valign: 'middle', size, color: field ? { field } : { fixed: color }, text: field ? { mode: 'field', field } : { mode: 'fixed', fixed: text } } };
}

export function buildLiveDashboard() {
  const base = buildDashboard();
  const dashboard = clone(base);
  dashboard.metadata = { name: 'jarihana-deployment-live' };
  const spec = dashboard.spec;
  spec.title = '자리하나 / 무중단 배포 라이브';
  spec.description = '현재 단계, 저널의 세부 작업 허가, 대기 조건과 실제 서비스 경로를 함께 확인하는 시안';
  spec.tags.push('live-deployment', 'preview');
  spec.variables = [];
  spec.links = [clone(spec.links[0]), { ...clone(spec.links[0]), title: '기존 배포 관제', url: '/d/jarihana-deployment?var-environment=prod&from=${__from}&to=${__to}' }, clone(spec.links[2])];
  spec.links[0].url = '/d/jarihana-overview?var-environment=prod&from=${__from}&to=${__to}';
  spec.elements = {};
  const elements = spec.elements;
  const items = [];
  const add = (name, panel, x, y, w, h) => { elements[name] = panel; items.push(item(name, x, y, w, h)); };
  const reuse = (id, title, x, y, w, h) => { const panel = clone(base.spec.elements[`panel-${id}`]); panel.spec.title = title; add(`panel-${id}`, panel, x, y, w, h); };
  reuse(101, '01 / 현재 배포 단계', 0, 0, 8, 4);
  elements['panel-101'].spec.vizConfig.spec.options.colorMode = 'value';
  reuse(102, '신규 요청을 받는 슬롯 / 실제 Nginx probe', 8, 0, 6, 4);
  elements['panel-102'].spec.vizConfig.spec.options.colorMode = 'value';
  reuse(112, '배포 제어 상태', 14, 0, 5, 4);
  reuse(113, '수집기 관측 후 경과 / 90초 유효', 19, 0, 5, 4);

  const flow = clone(base.spec.elements['panel-105']);
  flow.spec.id = 201;
  flow.spec.title = '02 / 배포 여정 / 강조된 단계가 최근 journal 상태입니다';
  flow.spec.description = '단계 설명은 처리 목적입니다. 체크리스트 완료 기록이 아닙니다. 프론트 단독과 bootstrap은 일부 단계를 건너뜁니다.';
  const stages = JSON.parse(readFileSync(new URL('./source/flow-stages.json', import.meta.url), 'utf8')).stages;
  const currentStage = activeStageQuery();
  const nodes = [node('board', '', 0, 0, 1760, 1080), node('caption', 'JARIHANA  /  ZERO-DOWNTIME DELIVERY', 24, 16, 1680, 28, 22, colors.blue)];
  nodes[0].background.color.fixed = colors.background;
  const stageQueries = [];
  const overrides = [];
  for (let i = 0; i < stages.length; i++) {
    const { title, children } = stages[i];
    const left = 24 + i * 216;
    const field = `stage_${i + 1}`;
    nodes.push(node(`stage-${i + 1}`, '', left, 88, 200, 48, 26, colors.text, field));
    if (i < 7) nodes.push(node(`arrow-${i + 1}`, '→', left + 192, 96, 24, 32, 22, colors.muted));
    const stem = node(`stem-${i + 1}`, '', left + 16, 252, 2, Math.max(1, children.length - 1) * 120);
    stem.background.color.fixed = colors.line;
    nodes.push(stem);
    children.forEach((text, child) => {
      const top = 200 + child * 120;
      const childField = `substep_${i + 1}_${child + 1}`;
      nodes.push(node(`bullet-${i + 1}-${child}`, '', left + 4, top, 28, 104, 22, colors.muted, childField));
      stageQueries.push(target(substepQuery((i + 1) * 100 + child + 1), childField));
      overrides.push({ matcher: { id: 'byName', options: childField }, properties: [{ id: 'mappings', value: [{ type: 'value', options: { 0: { text: '○', color: colors.muted }, 1: { text: '●', color: colors.blue } } }] }] });
      const lines = wrapSubstepTitle(text).split('\n');
      const labelTop = top + (104 - lines.length * 26) / 2;
      lines.forEach((line, lineIndex) => {
        const name = lineIndex === 0 ? `child-${i + 1}-${child}` : `subline-${i + 1}-${child}-${lineIndex}`;
        nodes.push(node(name, line, left + 24, labelTop + lineIndex * 26, 184, 26, 18, colors.text));
      });
    });
    const opField = `operation_${i + 1}`;
    nodes.push(node(`operation-${i + 1}`, '', left, 144, 200, 40, 20, colors.muted, opField));
    const operationCodes = [[9], [1, 2], [3], [], [10], [4], [5, 11], [6, 7]][i];
    stageQueries.push(target(detailQuery('operation'), opField));
    overrides.push({ matcher: { id: 'byName', options: opField }, properties: [{ id: 'mappings', value: [{ type: 'value', options: Object.fromEntries(Array.from({ length: 14 }, (_, n) => [n - 1, { text: n - 1 < 0 ? '세부 계측 미확인' : operationCodes.includes(n - 1) ? '현재 작업 허가' : '현재 작업 없음', color: operationCodes.includes(n - 1) ? colors.good : colors.muted }])) }] }] });
    stageQueries.push(target(currentStage, field));
    overrides.push({ matcher: { id: 'byName', options: field }, properties: [{ id: 'mappings', value: [{ type: 'value', options: Object.fromEntries(Array.from({ length: 10 }, (_, n) => [n - 1, { text: `${n - 1 === i + 1 ? '●' : '○'} ${i + 1} ${title}`, color: n - 1 === i + 1 ? colors.blue : colors.muted }])) }] }] });
  }
  nodes.push(node('legend', '● 실행 신호가 확인된 세부 작업    ○ 현재 실행이 확인되지 않은 작업 / 부모 단계에 따라 함께 켜지지 않습니다', 24, 936, 1680, 32, 22, colors.muted));
  nodes.push(node('scope-note', '백엔드 단독은 화면 게시를 생략합니다. 프론트 단독은 계획 → 화면 게시 → 관측 → 확정으로 진행합니다.', 24, 976, 1680, 32, 22, colors.muted));
  nodes.push(node('evidence-note', '세부 원은 실행 코드와 현재 배포 ID, 15초 이내 신호로 판정합니다. 실행 계측이 없는 항목은 켜지지 않습니다.', 24, 1016, 1680, 40, 20, colors.warning));
  flow.spec.data = data(stageQueries);
  flow.spec.vizConfig.spec.options.root.elements = nodes;
  flow.spec.vizConfig.spec.options.panZoom = false;
  flow.spec.vizConfig.spec.options.infinitePan = false;
  flow.spec.vizConfig.spec.fieldConfig = { defaults: { mappings: [], color: { mode: 'thresholds' }, noValue: '확인 불가' }, overrides };
  add('flow', flow, 0, 4, 24, 28);
  const detailValues = Object.fromEntries(operationNames.map((text, n) => [n, { text, color: n ? colors.blue : colors.muted }]));
  detailValues[-1] = { text: '세부 계측 미적용 / 확인 불가', color: colors.warning };
  add('operation', stat(base, 202, '03 / 현재 허가된 세부 작업 / 원격 명령의 실행 로그는 아닙니다', detailQuery('operation'), detailValues, { size: 24, description: '저널 pending.operation의 작업 허가입니다. 허가를 받은 원격 작업의 내부 명령 진행 여부는 이 값만으로 확인할 수 없습니다. 수집기 업데이트 후 표시됩니다.' }), 0, 20, 16, 5);
  add('scope', stat(base, 203, '이번 배포 범위', detailQuery('scope'), { '-1': { text: '확인 불가', color: colors.unknown }, 0: { text: '프론트 + 백엔드', color: colors.blue }, 1: { text: '프론트 단독', color: colors.purple }, 2: { text: '백엔드 단독', color: colors.blue }, 3: { text: '초기 소유권 설정', color: colors.warning } }), 16, 20, 8, 5);
  add('explanation', stat(base, 204, '이 단계에서 수행하는 일과 다음 단계로 넘어가는 조건', phase, { ...Object.fromEntries(help.map((text, n) => [n, { text, color: colors.text }])), '-1': { text: '관측이 없거나 유효하지 않습니다. 수집기와 journal을 확인하세요.', color: colors.warning } }, { size: 20 }), 0, 25, 24, 4);
  const started = `(${detailQuery('http_started')})`, finished = `(${detailQuery('http_finished')})`;
  const elapsed = `((${finished} - ${started}) and on() (${finished} > 0) and on() (${started} > 0)) or ((time() - ${started}) and on() (${finished} < 0) and on() (${started} > 0)) or vector(-1)`;
  add('observation', stat(base, 205, '최근 HTTP 관찰 시간 / 최소 300초', elapsed, { '-1': { text: '관찰 시작 기록 없음 / 확인 불가', color: colors.unknown } }, { unit: 's', description: 'HTTP 관찰 시작과 종료 기록의 차이입니다. 워커 관찰 성공이나 전체 배포 성공을 의미하지 않습니다.' }), 0, 29, 8, 4);
  reuse(111, '이전 Nginx worker 연결 정리 / 실제 관측', 8, 29, 8, 4);
  reuse(116, '최근 배포 시작 후 / 완료 후에도 증가', 16, 29, 8, 4);
  const timeline = clone(base.spec.elements['panel-107']);
  Object.assign(timeline.spec, { id: 206, title: '04 / 실제로 관측한 단계 이력 / 공백은 수집되지 않은 구간', data: data([target(phase, 'PROD 배포 단계', true)]) });
  timeline.spec.vizConfig = { group: 'state-timeline', kind: 'VizConfig', version: '13.2.3', spec: { fieldConfig: { defaults: { mappings: [{ type: 'value', options: mappings }], color: { mode: 'fixed', fixedColor: colors.unknown }, custom: { lineWidth: 0, fillOpacity: 80, spanNulls: false }, noValue: '확인 불가' }, overrides: [] }, options: { mergeValues: true, showValue: 'auto', alignValue: 'center', rowHeight: 0.8, legend: { showLegend: false }, tooltip: { mode: 'single', sort: 'none' } } } };
  add('timeline', timeline, 0, 33, 24, 6);
  reuse(105, '05 / 실제 서비스 경로와 서버 증거 / 단계와 별도로 확인', 0, 39, 24, 20);
  elements['panel-105'].spec.vizConfig.spec.options.panZoom = false;
  elements['panel-105'].spec.vizConfig.spec.options.infinitePan = false;
  reuse(110, 'Nginx 슬롯별 완료 요청률 / 2분 평균', 0, 59, 12, 8);
  reuse(107, '호스트별 앱 health', 12, 59, 12, 8);
  reuse(114, '배포 식별자 / Actions run_id와 대조', 0, 67, 24, 6);
  reuse(115, '관측 소스 상태', 0, 73, 24, 6);
  reuse(109, '관측값 읽는 법', 0, 79, 24, 6);
  for (const item of items) if (item.spec.y >= 20) item.spec.y += 12;
  spec.layout = { kind: 'GridLayout', spec: { items } };
  // Apply the user's punctuation convention to inherited display copy only.
  for (const node of elements['panel-105'].spec.vizConfig.spec.options.root.elements) {
    if (node.config?.text?.fixed === `S3 ${middleDot} Frontend`) node.config.text.fixed = 'S3 화면';
  }
  const clean = value => typeof value === 'string' ? value.replaceAll(middleDot, '/') : Array.isArray(value) ? value.map(clean) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clean(v)])) : value;
  return validateLiveDashboard(clean(dashboard));
}
export function validateLiveDashboard(dashboard) {
  assert.equal(dashboard.metadata.name, 'jarihana-deployment-live');
  assert.equal(dashboard.spec.layout.kind, 'GridLayout');
  const ids = new Set();
  for (const { spec: item } of dashboard.spec.layout.spec.items) {
    const panel = dashboard.spec.elements[item.element.name]?.spec;
    assert(panel, `Missing panel ${item.element.name}`);
    assert(!ids.has(panel.id)); ids.add(panel.id);
    assert(item.x + item.width <= 24);
    for (const { spec: query } of panel.data.spec.queries) assert(query.query.spec.expr.includes('environment="prod"'));
  }
  assert.equal(ids.size, Object.keys(dashboard.spec.elements).length);
  assert(!JSON.stringify(dashboard).includes('@query/'));
  return dashboard;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeFileSync(liveOutput, JSON.stringify(buildLiveDashboard(), null, 2) + '\n');
  console.log(fileURLToPath(liveOutput));
}
