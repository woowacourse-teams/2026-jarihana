#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

set -a
source ./.env.example
set +a
export REALTIME_IMAGE=unused-realtime:test
export REALTIME_DEV_TOKEN_KEY=fixture-dev REALTIME_PROD_TOKEN_KEY=fixture-prod
export REALTIME_DEV_DB_PASSWORD=fixture-dev REALTIME_PROD_DB_PASSWORD=fixture-prod
export LIVEKIT_PUBLIC_HOST=example.com LIVEKIT_PUBLIC_IP=198.51.100.10
LIVEKIT_API_SECRET=$(openssl rand -hex 32)
export LIVEKIT_API_SECRET

base=(docker compose --env-file /dev/null --project-name "jarihana-livekit-check-$$" -f compose.yaml)
with_livekit=("${base[@]}" -f compose.livekit.yaml)

[[ $("${base[@]}" config --services | sort) == $'alloy\nrealtime' ]]
[[ $("${with_livekit[@]}" config --services | sort) == $'alloy\nlivekit\nrealtime' ]]
"${with_livekit[@]}" config --format json | node --input-type=module -e '
  import assert from "node:assert/strict";
  import { readFileSync } from "node:fs";
  const { realtime, livekit } = JSON.parse(readFileSync(0, "utf8")).services;
  assert.equal(realtime.environment.LIVEKIT_URL, "wss://example.com");
  assert.equal(realtime.environment.LIVEKIT_API_URL, "http://livekit:7880");
  assert.equal(livekit.environment.LIVEKIT_KEYS, realtime.environment.LIVEKIT_API_KEY + ": " + realtime.environment.LIVEKIT_API_SECRET);
  assert.equal(livekit.command.at(-1), "198.51.100.10");
  assert.deepEqual(livekit.ports.map(({ published, target, protocol }) => [String(published), target, protocol]), [
    ["80", 7880, "tcp"], ["443", 443, "tcp"],
  ]);
'

trap '"${with_livekit[@]}" down' EXIT
"${with_livekit[@]}" up -d --no-deps livekit
curl --fail --silent --show-error --noproxy '*' --retry 10 --retry-delay 1 --retry-all-errors \
  --max-time 2 --output /dev/null http://127.0.0.1:80/
node --input-type=module <<'NODE'
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createConnection } from 'node:net';
import { once } from 'node:events';

const now = Math.floor(Date.now() / 1000);
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const header = encode({ alg: 'HS256', typ: 'JWT' });
const claims = encode({ iss: 'jarihana-realtime', nbf: now, exp: now + 60, video: { roomList: true } });
const data = `${header}.${claims}`;
const signature = createHmac('sha256', process.env.LIVEKIT_API_SECRET).update(data).digest('base64url');
const response = await fetch('http://127.0.0.1:80/twirp/livekit.RoomService/ListRooms', {
  method: 'POST',
  headers: { Authorization: `Bearer ${data}.${signature}`, 'Content-Type': 'application/json' },
  body: '{}',
  signal: AbortSignal.timeout(5000),
});
assert.equal(response.status, 200);
console.log('LiveKit accepted a room API token signed with the Compose secret.');

const media = createConnection({ host: '127.0.0.1', port: 443 });
try {
  await once(media, 'connect', { signal: AbortSignal.timeout(5000) });
  console.log('LiveKit accepted a TCP connection on the published ICE port.');
} finally {
  media.destroy();
}
NODE
