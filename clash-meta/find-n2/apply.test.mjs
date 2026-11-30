import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const script = fileURLToPath(new URL('apply.mjs', import.meta.url));
const nodes = `proxies:
  - {name: Japan-private, type: socks5, server: 192.0.2.10, port: 1080}
  - {name: ���-private, type: socks5, server: 192.0.2.11, port: 1080}
`;
const unmanagedGroup = `  - name: Personal-routing
    type: select
    proxies: [Japan-private, DIRECT]
`;
const blockGroups = `  - name: PikPak-Auto
    type: url-test
    proxies: [Japan-private]
    interval: 600
    tolerance: 0
  - name: ChatGPT-NonHK
    type: url-test
    proxies: [Japan-private]
  - name: PikPak-Select
    type: select
    proxies: [PikPak-Auto, Japan-private]
  - name: ChatGPT-Select
    type: select
    proxies: [ChatGPT-NonHK, Japan-private]
`;
const inlineGroups = `  - {name: 'PikPak-Auto', type: url-test, proxies: [Japan-private], interval: 600}
  - {type: url-test, name: "ChatGPT-NonHK", proxies: [Japan-private]}
  - {name: PikPak-Select, type: select, proxies: [PikPak-Auto, Japan-private]}
  - {type: select, proxies: [ChatGPT-NonHK], name: ChatGPT-Select}
`;
const initialRules = `  - GEOIP,CN,DIRECT
  - RULE-SET,noir-pikpak,PikPak-Select
  - 'RULE-SET,shared-chatgpt,ChatGPT-Select' # previous manual wrapper
  - RULE-SET,noir-pikpak,PikPak-Auto
  - DOMAIN,adx.ads.heytapmobi.com,REJECT
  - MATCH,Personal-routing
`;
const settings = JSON.parse(await readFile(new URL('sources.json', import.meta.url), 'utf8')).consumer;
const expectedRoutes = [
  'DOMAIN,adx.ads.heytapmobi.com,REJECT',
  'RULE-SET,shared-chatgpt,ChatGPT-NonHK',
];

function profile(groups = blockGroups, rules = initialRules) {
  return `mixed-port: 7890
${nodes}proxy-groups:
${groups}${unmanagedGroup}rule-providers:
  private-rules:
    type: file
    behavior: classical
    path: ./private-rules.yaml
rules:
${rules}dns:
  enable: true
  nameserver: [system]
`;
}

async function workspace(t, source) {
  const dir = await mkdtemp(join(tmpdir(), 'find-n2-apply-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const input = join(dir, 'input.yaml');
  const output = join(dir, 'output.yaml');
  await writeFile(input, source);
  return { dir, input, output };
}

function run(input, output) {
  return spawnSync(process.execPath, [script, input, output], { encoding: 'utf8' });
}

function succeeds(result) {
  assert.equal(result.status, 0, result.stderr || result.error?.message);
}

// Read only generated managed groups; keep opaque user YAML byte-for-byte.
function section(yaml, name) {
  const lines = yaml.replaceAll('\r\n', '\n').split('\n');
  const start = lines.findIndex(line => line === `${name}:`);
  assert.notEqual(start, -1, `missing ${name} section`);
  let end = start + 1;
  while (end < lines.length && !/^[A-Za-z][\w-]*:/.test(lines[end])) end++;
  return lines.slice(start + 1, end);
}

function group(yaml, name) {
  const lines = section(yaml, 'proxy-groups');
  const indexes = lines.flatMap((line, index) => line.trim() === `- name: ${name}` ? [index] : []);
  assert.equal(indexes.length, 1, `${name} must exist exactly once`);
  const start = indexes[0];
  const indent = lines[start].match(/^\s*/)[0];
  let end = start + 1;
  while (end < lines.length && !lines[end].startsWith(`${indent}- `)) end++;
  return lines.slice(start + 1, end).join('\n');
}

function field(block, name) {
  return new RegExp(`^\\s+${name}:\\s*(.+)$`, 'm').exec(block)?.[1]?.trim();
}

function assertManagedGroups(yaml, aliases) {
  for (const [entry, auto, alias] of [
    ['ChatGPT-NonHK', 'ChatGPT-�Զ�����', 'ChatGPT-Select'],
  ]) {
    const selector = group(yaml, entry);
    const automatic = group(yaml, auto);
    assert.equal(field(selector, 'type'), 'select');
    assert.equal(field(selector, 'include-all'), 'true');
    assert.ok(field(selector, 'proxies').includes(auto));
    assert.equal(field(automatic, 'type'), 'url-test');
    assert.equal(field(automatic, 'hidden'), 'true');
    assert.equal(field(automatic, 'interval'), '1800');
    assert.equal(field(automatic, 'tolerance'), '150');
    assert.equal(field(selector, 'empty-fallback'), 'REJECT');
    assert.equal(field(automatic, 'empty-fallback'), 'REJECT');
    if (entry.startsWith('PikPak')) {
      assert.equal(field(selector, 'exclude-type'), 'Direct|Compatible|Pass|PassRule|Rematch');
      assert.equal(field(automatic, 'exclude-type'), field(selector, 'exclude-type'));
    }
    assert.equal(field(selector, 'exclude-filter'), field(automatic, 'exclude-filter'));
    if (aliases) {
      const compatibility = group(yaml, alias);
      assert.equal(field(compatibility, 'hidden'), 'true');
      assert.equal(field(compatibility, 'proxies'), `[${entry}]`);
    } else {
      assert.ok(!yaml.includes(`- name: ${alias}\n`), 'do not add an unused compatibility alias');
    }
  }
  assert.ok(!/PikPak/.test(yaml));
  const filter = field(group(yaml, 'ChatGPT-NonHK'), 'exclude-filter').replace(/^'|'$/g, '');
  const exclude = new RegExp(filter.replace(/^\(\?i\)/, ''), 'i');
  for (const name of ['���-private', 'Hong Kong 01', 'HK 02', '???? 03']) assert.ok(exclude.test(name));
  assert.ok(!exclude.test('Japan-private'));
}

function ruleValues(yaml) {
  return section(yaml, 'rules').filter(line => /^\s*- /.test(line)).map(line => line.trim().slice(2));
}

for (const [format, groups] of [['block', blockGroups], ['inline', inlineGroups]]) {
  test(`upgrades ${format} legacy groups, preserves user data, and prioritizes service routes`, async t => {
    const source = profile(groups);
    const { input, output } = await workspace(t, source);
    succeeds(run(input, output));
    const result = await readFile(output, 'utf8');
    assertManagedGroups(result, true);
    assert.ok(result.includes(nodes));
    assert.ok(result.includes(unmanagedGroup));
    assert.ok(result.includes('  private-rules:\n    type: file\n    behavior: classical\n    path: ./private-rules.yaml\n'));
    assert.deepEqual(ruleValues(result), [...expectedRoutes, 'GEOIP,CN,DIRECT', 'MATCH,Personal-routing']);
    assert.equal(await readFile(input, 'utf8'), source);
  });
}

test('a second application is byte-for-byte idempotent and does not invent legacy aliases', async t => {
  const source = profile('').replace(', PikPak-Select]', ']');
  const { dir, input, output } = await workspace(t, source);
  succeeds(run(input, output));
  const first = await readFile(output, 'utf8');
  assertManagedGroups(first, false);
  const secondOutput = join(dir, 'second.yaml');
  succeeds(run(output, secondOutput));
  assert.equal(await readFile(secondOutput, 'utf8'), first);
});

test('preserves CRLF throughout the migrated profile', async t => {
  const source = profile().replaceAll('\n', '\r\n');
  const { input, output } = await workspace(t, source);
  succeeds(run(input, output));
  const result = await readFile(output, 'utf8');
  assert.ok(result.includes('\r\n'));
  assert.ok(!/(?<!\r)\n/.test(result), 'must not mix LF with the original CRLF');
  assertManagedGroups(result, true);
  assert.equal(await readFile(input, 'utf8'), source);
});

test('migrates a rules block containing only old managed entries', async t => {
  const onlyManaged = `  - RULE-SET,noir-pikpak,PikPak-Select
  - RULE-SET,shared-chatgpt,ChatGPT-NonHK
  - DOMAIN,adx.ads.heytapmobi.com,REJECT
  - MATCH,Personal-routing
`;
  const { input, output } = await workspace(t, profile(blockGroups, onlyManaged));
  succeeds(run(input, output));
  const result = await readFile(output, 'utf8');
  assert.deepEqual(ruleValues(result), [...expectedRoutes, 'MATCH,Personal-routing']);
  assert.ok(result.includes('dns:\n  enable: true\n  nameserver: [system]\n'));
});

test('refuses to overwrite an existing output profile', async t => {
  const source = profile();
  const { input, output } = await workspace(t, source);
  const existing = 'already imported private profile\n';
  await writeFile(output, existing);
  const result = run(input, output);
  assert.notEqual(result.status, 0);
  assert.equal(await readFile(output, 'utf8'), existing);
  assert.equal(await readFile(input, 'utf8'), source);
});

test('supports bare-dash group entries without inserting groups into nested node lists', async t => {
  const detached = `  -
    name: Original-selector
    type: select
    proxies:
      - Japan-private
      - ���-private
`;
  const source = profile(detached).replace(unmanagedGroup, '');
  const { input, output } = await workspace(t, source);
  succeeds(run(input, output));
  const result = await readFile(output, 'utf8');
  assertManagedGroups(result, false);
  assert.ok(result.includes(detached), 'preserve the original group and its nested node list');
  for (const name of ['ChatGPT-NonHK', 'ChatGPT-�Զ�����']) {
    assert.ok(result.split('\n').includes(`  - name: ${name}`), `${name} must be a top-level group entry`);
  }
  assert.equal(await readFile(input, 'utf8'), source);
});

test('restores screenshot nodes while keeping regional and metadata filters', async t => {
  const { input, output } = await workspace(t, profile());
  succeeds(run(input, output));
  const result = await readFile(output, 'utf8');
  const restored = ['��ת��·2-�¼���OVH01', '��ת��·2-�ձ�01', '��ת��·2-������л���01'];
  for (const name of ['ChatGPT-NonHK', 'ChatGPT-�Զ�����']) {
    const value = field(group(result, name), 'exclude-filter').replace(/^'|'$/g, '');
    const filter = new RegExp(value.replace(/^\(\?i\)/, ''), 'i');
    for (const node of restored) {
      const excludedByRegion = name.startsWith('ChatGPT') && node.includes('���');
      assert.equal(filter.test(node), excludedByRegion, `${name} must only apply its regional filter to ${node}`);
    }
    for (const node of ['ʣ��������6TB', '����ʱ�䣺2027-01-01', '��ַ��https://example.com', '�ؼ�ҳ:https://example.com']) {
      assert.ok(filter.test(node), `${name} must not offer subscription metadata as a node`);
    }
    for (const node of ['��ת��·2-�¼���OVH02', '��ת��·2-�ձ�02', '��ת��·2-�ձ�010']) {
      assert.ok(!filter.test(node), `${name} must retain ${node}`);
    }
    if (name.startsWith('PikPak')) {
      assert.ok(!filter.test('��ת��·2-������л���02'), 'retain the fourth visible node for PikPak');
    }
  }
});
