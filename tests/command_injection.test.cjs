// Real express server, real routes, real child_process. Only the external `gh` and
// `wrangler` binaries are replaced by a recorder script on PATH.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inj-'));
const bin = path.join(dir, 'bin');
fs.mkdirSync(bin);
for (const name of ['gh', 'wrangler']) {
  fs.writeFileSync(path.join(bin, name), `#!/bin/sh\nprintf '%s\\n' "$*" >> "${dir}/calls.log"\n`, { mode: 0o755 });
}
const PORT = 3100 + Math.floor(Math.random()*500);
let server;

test.before(async () => {
  server = spawn('node', [path.join(__dirname, '..', 'api-server.js')], {
    env: { ...process.env, PORT: String(PORT), PATH: `${bin}:${process.env.PATH}`, HOME: dir },
    stdio: 'ignore'
  });
  for (let i = 0; i < 50; i++) {
    try { await fetch(`http://127.0.0.1:${PORT}/health`); return; } catch { await new Promise(r => setTimeout(r, 100)); }
  }
  throw new Error('server did not start');
});
test.after(() => server && server.kill());

const post = (p, body, headers = {}) =>
  fetch(`http://127.0.0.1:${PORT}${p}`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body)
  });

test('benign request still reaches gh with the right args (control)', async () => {
  const r = await post('/api/github/repo/create', { name: 'demo', description: 'hello world' });
  assert.strictEqual(r.status, 200);
  assert.match(fs.readFileSync(`${dir}/calls.log`, 'utf8'), /repo create demo --public --description hello world/);
});

test('shell metacharacters in name do not run a command', async () => {
  const marker = path.join(dir, 'INJECTED');
  const r = await post('/api/github/repo/create', { name: `demo; touch ${marker} #`, description: 'x' });
  assert.strictEqual(r.status, 400);
  assert.ok(!fs.existsSync(marker));
});

test('shell metacharacters in free text are passed as one argument, not executed', async () => {
  const marker = path.join(dir, 'INJECTED2');
  const r = await post('/api/github/issue/create', { repo: 'a/b', title: `"; touch ${marker}; "`, body: `$(touch ${marker})` });
  assert.strictEqual(r.status, 200);
  assert.ok(!fs.existsSync(marker));
});

test('wrangler deploy rejects injected project name', async () => {
  const marker = path.join(dir, 'INJECTED3');
  const r = await post('/api/cloudflare/deploy', { directory: dir, project_name: `p; touch ${marker}` });
  assert.strictEqual(r.status, 400);
  assert.ok(!fs.existsSync(marker));
});

test('CORS: foreign origin is not allowed, localhost is', async () => {
  const evil = await fetch(`http://127.0.0.1:${PORT}/health`, { headers: { Origin: 'https://evil.example' } });
  assert.strictEqual(evil.headers.get('access-control-allow-origin'), null);
  const ok = await fetch(`http://127.0.0.1:${PORT}/health`, { headers: { Origin: 'http://localhost:8899' } });
  assert.strictEqual(ok.headers.get('access-control-allow-origin'), 'http://localhost:8899');
});
