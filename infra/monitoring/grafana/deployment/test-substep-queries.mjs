import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { substepQuery, activeStageQuery } from './build-live-dashboard.mjs';

const directory = resolve(process.env.SUBSTEP_QUERY_EVIDENCE_DIR ?? '/tmp/jarihana-substep-promql');
mkdirSync(directory, { recursive: true });
const metric = (name, values, actor) => ({ series: `${name}{environment="prod"${actor ? `,actor="${actor}"` : ''}}`, values });
const base = [
  metric('jarihana_deployment_collector_timestamp_seconds', '0+5x70'),
  { series: 'jarihana_deployment_source_success{environment="prod",source="config"}', values: '1x70' },
  metric('jarihana_deployment_phase', '1x70'),
  metric('jarihana_deployment_detail_run', '123x70'),
  metric('jarihana_deployment_substep_code', '204x70', 'app-B'),
  metric('jarihana_deployment_substep_run', '123x70', 'app-B'),
  metric('jarihana_deployment_substep_updated_timestamp_seconds', '0+5x70', 'app-B'),
];
const planBase = [
  metric('jarihana_deployment_collector_timestamp_seconds', '0+5x70'),
  { series: 'jarihana_deployment_source_success{environment="prod",source="config"}', values: '1x70' },
  metric('jarihana_deployment_phase', '6x70'),
  metric('jarihana_deployment_detail_stage', '8x70'),
  metric('jarihana_deployment_detail_run', '122x70'),
  metric('jarihana_deployment_substep_code', '102x70', 'plan-observer'),
  metric('jarihana_deployment_substep_run', '123x70', 'plan-observer'),
  metric('jarihana_deployment_substep_updated_timestamp_seconds', '0+5x70', 'plan-observer'),
];
const change = (name, values) => base.map(row => row.series.startsWith(`${name}{`) ? { ...row, values } : row);
const changePlan = (name, values) => planBase.map(row => row.series.startsWith(`${name}{`) ? { ...row, values } : row);
const cases = [
  ['only the executing readiness row lights', base, { 204: 1, 201: 0, 202: 0, 203: 0, 205: 0 }],
  ['a previous run never lights', change('jarihana_deployment_substep_run', '122x70'), { 204: 0 }],
  ['completed deployment has no active substeps', change('jarihana_deployment_phase', '6x70'), { 204: 0 }],
  ['rollback never lights a forward substep', change('jarihana_deployment_phase', '7x70'), { 204: 0 }],
  ['dead heartbeat expires at exactly fifteen seconds', change('jarihana_deployment_substep_updated_timestamp_seconds', '285x70'), { 204: 0 }],
  ['future heartbeat is rejected', change('jarihana_deployment_substep_updated_timestamp_seconds', '310x70'), { 204: 0 }],
  ['frozen collector payload is rejected', change('jarihana_deployment_collector_timestamp_seconds', '0x70'), { 204: 0 }],
  ['no execution metric cannot inherit the parent stage', base.filter(row => !row.series.startsWith('jarihana_deployment_substep_code{')), { 204: 0 }],
  ['plan signals can precede and override a previous completed journal', planBase, { 102: 1, 101: 0, stage: 1 }],
  ['plan signals expire and reveal the actual last journal stage', changePlan('jarihana_deployment_substep_updated_timestamp_seconds', '285x70'), { 102: 0, stage: 8 }],
  ['plan signals from another actor never light', [...planBase.filter(row => !row.series.includes('actor="plan-observer"')), ...['other'].flatMap(actor => [metric('jarihana_deployment_substep_code', '102x70', actor), metric('jarihana_deployment_substep_run', '123x70', actor), metric('jarihana_deployment_substep_updated_timestamp_seconds', '0+5x70', actor)])], { 102: 0, stage: 8 }],
  ['two actual actors may observe in parallel', [
    ...change('jarihana_deployment_phase', '4x70').filter(row => !row.series.includes('actor=')),
    ...['coordinator', 'app-B'].flatMap((actor, index) => [metric('jarihana_deployment_substep_code', `${701 + index}x70`, actor), metric('jarihana_deployment_substep_run', '123x70', actor), metric('jarihana_deployment_substep_updated_timestamp_seconds', '0+5x70', actor)]),
], { 701: 1, 702: 1, 703: 0 }],
];
const suite = { rule_files: [], evaluation_interval: '5s', tests: cases.map(([name, input_series, expected]) => ({ name, interval: '5s', input_series, promql_expr_test: Object.entries(expected).map(([code, value]) => ({ expr: code === 'stage' ? activeStageQuery() : substepQuery(Number(code)), eval_time: '300s', exp_samples: [{ labels: '{}', value }] })) })) };
const file = resolve(directory, 'substeps.json');
writeFileSync(file, JSON.stringify(suite, null, 2));
if (process.argv.includes('--generate-only')) console.log(file);
else {
  const image = process.env.PROMTOOL_IMAGE ?? 'prom/prometheus:v3.15.0';
  const result = spawnSync('docker', ['run', '--rm', '--network=none', '--entrypoint', '/bin/promtool', '-v', `${directory}:/work:ro`, image, 'test', 'rules', '/work/substeps.json'], { encoding: 'utf8' });
  process.stdout.write(result.stdout ?? ''); process.stderr.write(result.stderr ?? '');
  assert.equal(result.status, 0, result.error?.message ?? 'PromQL substep fixtures failed');
}
