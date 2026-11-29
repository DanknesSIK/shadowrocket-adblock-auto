import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const [original, output, branch = 'main'] = process.argv.slice(2);
if (!original || !output || resolve(original) === resolve(output) || !/^[\w.-]+$/.test(branch)) {
  throw new Error('Usage: node apply.mjs PRIVATE-PROFILE.yaml NEW-OUTPUT.yaml [branch]');
}

const manifest = JSON.parse(await readFile(new URL('sources.json', import.meta.url), 'utf8'));
const settings = manifest.consumer;
const source = await readFile(original, 'utf8');
const clean = source.replace(/^\uFEFF/, '');
const endline = clean.includes('\r\n') ? '\r\n' : '\n';
const base = 'https://raw.githubusercontent.com/DanknesSIK/shadowrocket-adblock-auto/' + branch + '/clash-meta/';

function servicePolicy(policy) {
  const names = settings.excludedNodeNames ?? [];
  const exactNames = names.map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return {
    ...policy,
    excludeFilter: policy.excludeFilter + (exactNames.length ? '|^(?:' + exactNames.join('|') + ')$' : '')
  };
}

function topLevelBlock(input, name) {
  const expression = new RegExp('^' + name + ':[ \\t]*(?:#.*)?\\r?\\n[\\s\\S]*?(?=^[A-Za-z][A-Za-z0-9_-]*[ \\t]*:|^\\.\\.\\.|(?![\\s\\S]))', 'm');
  const block = expression.exec(input);
  if (!block) throw new Error('Missing block: ' + name);
  return block;
}

function sequenceValue(value) {
  return value.replace(/[ \t]+#.*$/, '').trim().replace(/^(['"])(.*)\1$/, '$2');
}

function autoGroup(name, policy, lazy) {
  return [
    '- name: ' + name,
    '  type: url-test',
    '  hidden: true',
    '  include-all: true',
    "  exclude-filter: '" + policy.excludeFilter.replaceAll("'", "''") + "'",
    ...(policy.excludeType ? ['  exclude-type: ' + policy.excludeType] : []),
    '  url: ' + policy.healthUrl,
    '  expected-status: ' + policy.healthStatus,
    '  interval: ' + policy.testIntervalSeconds,
    '  tolerance: ' + policy.toleranceMs,
    '  lazy: ' + lazy,
    '  empty-fallback: REJECT'
  ];
}

function selectorGroup(name, auto, excludeFilter, excludeType) {
  return [
    '- name: ' + name,
    '  type: select',
    '  proxies: [' + auto + ']',
    '  include-all: true',
    "  exclude-filter: '" + excludeFilter.replaceAll("'", "''") + "'",
    ...(excludeType ? ['  exclude-type: ' + excludeType] : []),
    '  empty-fallback: REJECT'
  ];
}

function aliasGroup(name, target) {
  return [
    '- name: ' + name,
    '  type: select',
    '  hidden: true',
    '  proxies: [' + target + ']'
  ];
}

// Replace managed entries as well as adding missing ones. The original helper
// only appended Select groups, leaving the visible Auto tabs unselectable.
function updateGroups(input, replacements, aliases) {
  const match = topLevelBlock(input, 'proxy-groups');
  const block = match[0];
  // YAML also allows a bare sequence dash followed by the mapping on the next
  // line. Skipping it would mistake a group's nested proxies list for the group
  // sequence and insert new groups at the wrong indentation.
  const first = /^([ \t]*)-(?:[ \t]+|(?=\r?$))/m.exec(block);
  if (!first) throw new Error('Missing proxy-groups sequence');
  const indent = first[1];
  const starts = [...block.matchAll(new RegExp('^' + indent + '-(?:[ \\t]+|(?=\\r?$))', 'gm'))];
  const managedNames = new Set([...replacements.keys(), ...aliases.keys()]);
  const retained = [];
  const existingAliases = new Set();
  for (let index = 0; index < starts.length; index++) {
    const entry = block.slice(starts[index].index, starts[index + 1]?.index ?? block.length);
    const nameValue = /(?:^|[,\{])[ \t]*name:[ \t]*([^,}\r\n]+)/m.exec(entry.replace(/^\s*-\s*/, ''))?.[1]
      ?? /^[ \t]+name:[ \t]*([^\r\n]+)/m.exec(entry)?.[1];
    const name = nameValue === undefined ? null : sequenceValue(nameValue);
    if (aliases.has(name)) existingAliases.add(name);
    if (!managedNames.has(name)) retained.push(entry);
  }
  const render = lines => lines.map(line => indent + line + endline).join('');
  const entries = [...replacements.entries()];
  const selectors = entries.filter(([, lines]) => lines.includes('  type: select'));
  const helpers = entries.filter(([, lines]) => !lines.includes('  type: select'));
  let updated = block.slice(0, first.index)
    + selectors.map(([, lines]) => render(lines)).join('')
    + retained.map(entry => entry.endsWith('\n') ? entry : entry + endline).join('')
    + helpers.map(([, lines]) => render(lines)).join('');
  for (const name of existingAliases) updated += render(aliasGroup(name, aliases.get(name)));
  return input.slice(0, match.index) + updated + input.slice(match.index + block.length);
}

const pikpak = settings.pikpakGroup;
const pikpakPolicy = servicePolicy(settings);
const chatgpt = servicePolicy(settings.chatgpt);
let result = updateGroups(clean, new Map([
  [pikpak, selectorGroup(pikpak, settings.pikpakAutoGroup, pikpakPolicy.excludeFilter, pikpakPolicy.excludeType)],
  [chatgpt.group, selectorGroup(chatgpt.group, chatgpt.autoGroup, chatgpt.excludeFilter)],
  [settings.pikpakAutoGroup, autoGroup(settings.pikpakAutoGroup, pikpakPolicy, false)],
  [chatgpt.autoGroup, autoGroup(chatgpt.autoGroup, chatgpt, true)]
]), new Map([
  [settings.pikpakSelector, pikpak],
  [chatgpt.selector, chatgpt.group]
]));

// Mihomo skips a matching proxy rule when the selected node lacks UDP support.
// An adjacent identical REJECT rule prevents falling through to China/DIRECT.
const pikpakMatchers = [
  ...settings.pikpakProcesses.map(name => ['PROCESS-NAME,' + name, '']),
  ...settings.pikpakRequired.map(rule => [rule, '']),
  ...settings.pikpakIpCidrs.map(cidr => ['IP-CIDR,' + cidr, ',no-resolve']),
  ['RULE-SET,noir-pikpak', '']
];
const managedRoutes = [settings.adRule,
  ...pikpakMatchers.flatMap(([matcher, options]) => [
    matcher + ',' + pikpak + options,
    matcher + ',REJECT' + options
  ]),
  'RULE-SET,shared-chatgpt,' + chatgpt.group
];
const obsoleteRoutes = new Set([
  ...managedRoutes,
  'RULE-SET,noir-pikpak,' + settings.pikpakSelector,
  'RULE-SET,shared-chatgpt,' + chatgpt.selector
]);
const rulesBlock = topLevelBlock(result, 'rules');
const ruleIndent = /^([ \t]*)-[ \t]+/m.exec(rulesBlock[0])?.[1];
if (ruleIndent === undefined) throw new Error('Missing rules sequence');
const updatedRules = rulesBlock[0].replace(/^([ \t]*-[ \t]+)([^\r\n]+)(\r?\n|$)/gm, (line, prefix, value) => {
  return obsoleteRoutes.has(sequenceValue(value)) ? '' : line;
});
// Place the service routes before generic DIRECT/MATCH rules on every upgrade.
const routedRules = updatedRules.replace(/^(rules:[^\r\n]*\r?\n)/,
  header => header + managedRoutes.map(rule => ruleIndent + '- ' + rule + endline).join(''));
result = result.slice(0, rulesBlock.index) + routedRules + result.slice(rulesBlock.index + rulesBlock[0].length);

const match = topLevelBlock(result, 'rule-providers');
let providers = match[0];
for (const path of manifest.acl.paths) {
  const old = 'https://cdn.jsdelivr.net/gh/' + manifest.acl.repo + '@' + manifest.acl.ref + '/' + path;
  providers = providers.replaceAll(old, base + 'find-n2/mirror/acl4ssr/' + path);
}

const providerEntry = /^([ \t]+)[^\s#][^\r\n]*:/m.exec(providers);
if (!providerEntry) throw new Error('Missing rule-providers entries');
const indent = providerEntry[1];
for (const [name, filename, location] of [
  ['noir-pikpak', 'noir-pikpak.list', 'find-n2/mirror/pikpak.list'],
  ['shared-chatgpt', 'shared-chatgpt.list', 'shared/chatgpt.list']
]) {
  const declaration = new RegExp('^' + indent + '["\\\']?' + name + '["\\\']?[ \\t]*:', 'm');
  if (declaration.test(providers)) continue;
  if (!providers.endsWith('\n')) providers += endline;
  providers += [
    name + ':',
    '  type: http',
    '  behavior: classical',
    '  format: text',
    '  path: ./ruleset/' + filename,
    '  url: ' + base + location,
    '  interval: ' + settings.refreshSeconds
  ].map(line => indent + line + endline).join('');
}
result = result.slice(0, match.index) + providers + result.slice(match.index + match[0].length);

function setTopLevelScalar(input, key, value) {
  const expression = new RegExp('^' + key + ':[^\\r\\n]*(?:\\r?\\n|$)', 'm');
  const line = key + ': ' + value + endline;
  return expression.test(input) ? input.replace(expression, line) : line + input;
}

function securePikPakDns(input) {
  const found = topLevelBlock(input, 'dns');
  const lines = found[0].replaceAll('\r\n', '\n').split('\n');
  if (lines.at(-1) === '') lines.pop();
  const indent = /^([ \t]+)[^\s#]/m.exec(found[0])?.[1] ?? '  ';
  const child = new RegExp('^' + indent + '[^ \\t#]');
  const scalar = (key, value) => {
    const index = lines.findIndex(line => line.startsWith(indent + key + ':'));
    const replacement = indent + key + ': ' + value;
    if (index < 0) lines.push(replacement); else lines[index] = replacement;
  };
  scalar('enable', 'true');
  scalar('prefer-h3', 'false');
  // Node hostnames must bootstrap without recursively requiring PikPak-Auto.
  if (!lines.some(line => line.startsWith(indent + 'proxy-server-nameserver:'))) {
    lines.push(indent + 'proxy-server-nameserver: [system]');
  }
  const start = lines.findIndex(line => line.startsWith(indent + 'nameserver-policy:'));
  let end = start + 1;
  const kept = [];
  let policyIndent = indent + '  ';
  if (start >= 0) {
    const tail = lines[start].slice((indent + 'nameserver-policy:').length).trim();
    if (tail && tail !== '{}' && !tail.startsWith('#')) {
      throw new Error('Expand dns.nameserver-policy to a block mapping before applying');
    }
    while (end < lines.length && !child.test(lines[end])) end++;
    const old = lines.slice(start + 1, end);
    const firstEntry = old.find(line => /^\s*[^\s#][\s\S]*:[ \t]*(?:\S|$)/.test(line));
    if (firstEntry) policyIndent = /^\s*/.exec(firstEntry)[0];
    const entry = new RegExp('^' + policyIndent + '(?:["\']([^"\']+)["\']|([^:#][^:]*)):[ \\t]*(.*)$');
    let index = 0;
    while (index < old.length) {
      const parsed = entry.exec(old[index]);
      if (!parsed) { kept.push(old[index++]); continue; }
      let next = index + 1;
      while (next < old.length && !entry.test(old[next])) next++;
      const key = (parsed[1] ?? parsed[2]).trim();
      const plain = key.replace(/^(?:\+\.|\*\.)/, '');
      const managed = key === 'rule-set:noir-pikpak' || settings.pikpakDnsDomains.some(domain =>
        plain === domain || plain.endsWith('.' + domain));
      if (!managed) kept.push(...old.slice(index, next));
      index = next;
    }
  }
  const policies = [
    indent + 'nameserver-policy:',
    ...settings.pikpakDnsDomains.map(domain => policyIndent + "'+." + domain + "': " + JSON.stringify(settings.pikpakDnsServers)),
    policyIndent + "'rule-set:noir-pikpak': " + JSON.stringify(settings.pikpakDnsServers),
    ...kept
  ];
  if (start < 0) lines.push(...policies); else lines.splice(start, end - start, ...policies);
  return input.slice(0, found.index) + lines.join(endline) + endline + input.slice(found.index + found[0].length);
}

result = setTopLevelScalar(result, 'mode', 'rule');
if (!/^find-process-mode:[ \t]*['"]?(?:strict|always)['"]?(?:[ \t]*(?:#.*)?)?$/m.test(result.replaceAll('\r\n', '\n'))) {
  result = setTopLevelScalar(result, 'find-process-mode', 'strict');
}
result = securePikPakDns(result);

await writeFile(output, result, { flag: 'wx' });
console.log('Prepared a private profile with PikPak proxy-only routing, guarded UDP, and proxied service DNS.');

