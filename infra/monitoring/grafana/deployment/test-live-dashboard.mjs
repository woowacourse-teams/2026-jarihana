import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildLiveDashboard, liveOutput, detailQuery, wrapSubstepTitle, substepQuery, planObserverActiveQuery, activeStageQuery } from './build-live-dashboard.mjs';
const detailsScript = fileURLToPath(new URL('../../deployment/details.sh', import.meta.url));

function details(journal, phase, lease = 1) {
  const result = spawnSync('bash', ['-c', 'source "$1"; observe_details', 'details-test', detailsScript], { encoding: 'utf8', env: { ...process.env, JOURNAL: JSON.stringify(journal), PHASE: String(phase), LEASE: String(lease), BG_OBSERVABILITY_NOW: '1000' } });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test('eight horizontal stages preserve the reference child counts and field-bound circles', () => {
  const dashboard = buildLiveDashboard();
  assert.deepEqual(JSON.parse(readFileSync(liveOutput, 'utf8')), dashboard);
  const flow = dashboard.spec.elements.flow.spec;
  const nodes = flow.vizConfig.spec.options.root.elements;
  const childCounts = [6, 5, 4, 4, 3, 3, 3, 6];
  assert.equal(nodes.filter(node => node.name.startsWith('child-')).length, 34);
  for (let stage = 1; stage <= 8; stage++) {
    const parent = nodes.find(node => node.name === `stage-${stage}`);
    assert.equal(parent.config.text.field, `stage_${stage}`);
    assert(flow.data.spec.queries.some(q => q.spec.refId === parent.config.text.field));
    for (let child = 0; child < childCounts[stage - 1]; child++) {
      const node = nodes.find(node => node.name === `child-${stage}-${child}`);
      assert(node.placement.top > parent.placement.top);
      assert.equal(node.placement.left, parent.placement.left + 24);
      const indicator = nodes.find(node => node.name === `bullet-${stage}-${child}`);
      assert.equal(indicator.type, 'metric-value');
      const field = `substep_${stage}_${child + 1}`;
      assert.equal(indicator.config.text.field, field);
      const query = flow.data.spec.queries.find(query => query.spec.refId === field);
      const parentQuery = flow.data.spec.queries.find(query => query.spec.refId === parent.config.text.field);
      assert.notEqual(query.spec.query.spec.expr, parentQuery.spec.query.spec.expr);
      assert.equal(query.spec.query.spec.expr, substepQuery(stage * 100 + child + 1));
      const override = flow.vizConfig.spec.fieldConfig.overrides.find(override => override.matcher.options === field);
      const values = override.properties.find(property => property.id === 'mappings').value[0].options;
      assert.equal(values[1].text, '●');
      assert.equal(values[0].text, '○');
    }
  }
  const items = dashboard.spec.layout.spec.items.map(item => item.spec);
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i], b = items[j];
    assert(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, `Overlap ${a.element.name}/${b.element.name}`);
  }
});

test('details preserve real grants, distinguish scopes and locate split SWITCHING stages', () => {
  const base = { mode: 'deploy', run_id: 123, pending: { operation: 'prepare', issued_at: 900, deadline: 1300 } };
  assert.deepEqual(details(base, 1), { operation: 1, stage: 2, scope: 0, run: 123, issued: 900, deadline: 1300, http_started: -1, http_finished: -1 });
  for (const [operation, expected, stage] of [['frontend-stage', 9, 1], ['frontend-publish', 10, 5], ['activate', 4, 6]]) {
    const value = details({ ...base, pending: { ...base.pending, operation } }, operation === 'frontend-stage' ? 1 : 3);
    assert.equal(value.operation, expected); assert.equal(value.stage, stage);
  }
  assert.equal(details({ ...base, frontend_only: true }, 1).scope, 1);
  assert.equal(details({ ...base, backend_only: true }, 1).scope, 2);
  assert.equal(details({ ...base, mode: 'bootstrap' }, 1).scope, 3);
  assert.equal(details({ ...base, pending: null }, 3).stage, 4);
});

test('missing, expired and terminal data cannot invent in-progress remote work', () => {
  assert.equal(details(null, -1).operation, -1);
  assert.equal(details({ pending: { operation: 'activate' } }, -1, 0).stage, -1);
  assert.equal(details({ pending: { operation: 'activate' } }, 3, 0).operation, -1);
  for (const phase of [6, 8, 9]) assert.equal(details({ pending: { operation: 'stop' } }, phase, 0).operation, 0);
  assert.equal(details({ pending: { operation: 'unrecognized' } }, 3).operation, -1);
  assert.equal(details({ pending: null, http_observed_started_at: 1100 }, 4).http_started, -1);
  assert.equal(details({ pending: null, http_observed_started_at: 600, http_observed_finished_at: 950 }, 6).http_finished, 950);
});

test('detail queries keep payload freshness checks rather than fresh scrape timestamps alone', () => {
  const expr = detailQuery('operation');
  assert(expr.includes('time() - timestamp(jarihana_deployment_detail_operation'));
  assert(expr.includes('jarihana_deployment_collector_timestamp_seconds'));
  assert(expr.includes('source="config"'));
  assert(expr.endsWith('or vector(-1)'));
});


test('long reference titles wrap at spaces while preserving every word', () => {
  const { stages } = JSON.parse(readFileSync(new URL('./source/flow-stages.json', import.meta.url), 'utf8'));
  for (const { children } of stages) for (const title of children) {
    const wrapped = wrapSubstepTitle(title);
    assert.equal(wrapped.replaceAll('\n', ' '), title);
    for (const line of wrapped.split('\n')) assert(line.length > 1);
  }
  assert.equal(wrapSubstepTitle('프론트 빌드와 산출물 전달'), '프론트 빌드와\n산출물 전달');
});


test('live plan indicators use the exact GitHub Actions step while other indicators require the journal run', () => {
  for (const code of [101, 102, 103, 104]) {
    const query = substepQuery(code);
    assert(query.includes(`jarihana_deployment_substep_code{environment="prod",actor="plan-observer"} == ${code}`));
    assert(query.includes('jarihana_deployment_substep_run{environment="prod",actor="plan-observer"} > 0'));
    assert(!query.includes('jarihana_deployment_detail_run'));
    assert(query.includes('< 15'));
  }
  const query = substepQuery(204);
  assert(query.includes('jarihana_deployment_substep_code{environment="prod"} == 204'));
  assert(query.includes('jarihana_deployment_substep_run'));
  assert(query.includes('jarihana_deployment_detail_run'));
  assert(query.includes('< 15'));
  assert(query.includes('<= time() + 5'));
  assert(query.includes('<= 5'));
  assert(query.endsWith('or vector(0)'));
});

test('the plan column can lead the previous journal before a new plan is written', () => {
  assert(planObserverActiveQuery().includes('actor="plan-observer"'));
  assert(activeStageQuery().includes('vector(1) and on()'));
  assert(activeStageQuery().includes('jarihana_deployment_detail_stage'));
});
