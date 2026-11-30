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
  const managedNames = new Set([...replacements.keys(), ...aliases.keys(), ...retiredPikPakNames]);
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

const retiredPikPakNames = new Set([
  settings.pikpakGroup, settings.pikpakAutoGroup, settings.pikpakSelector
]);
const chatgpt = servicePolicy(settings.chatgpt);
let result = updateGroups(clean, new Map([
  [chatgpt.group, selectorGroup(chatgpt.group, chatgpt.autoGroup, chatgpt.excludeFilter)],
  [chatgpt.autoGroup, autoGroup(chatgpt.autoGroup, chatgpt, true)]
]), new Map([[chatgpt.selector, chatgpt.group]]));

const existingRules = topLevelBlock(result, 'rules')[0];
const finalRule = existingRules.split(/\r?\n/).map(line => line.trim().replace(/^-\s*/, ''))
  .find(line => /^(?:MATCH|FINAL),/.test(line));
if (!finalRule) throw new Error('Missing normal fallback route');
const normalGroup = finalRule.split(',')[1].trim();
if (retiredPikPakNames.has(normalGroup)) throw new Error('Choose a normal fallback route before removing PikPak');
const groupsBlock = topLevelBlock(result, 'proxy-groups');
const groups = groupsBlock[0].replace(/([\[\],\s])(['"]?)(PikPak-Auto|PikPak-�Զ�����|PikPak-Select)\2(?=[\],\s]|$)/g,
  (_, prefix) => prefix + normalGroup);
result = result.slice(0, groupsBlock.index) + groups + result.slice(groupsBlock.index + groupsBlock[0].length);

const obsoleteRoutes = new Set([
  ...settings.pikpakRequired.flatMap(rule => [rule + ',REJECT']),
  ...settings.pikpakProcesses.map(name => 'PROCESS-NAME,' + name + ',REJECT'),
  ...settings.pikpakIpCidrs.map(cidr => 'IP-CIDR,' + cidr + ',REJECT,no-resolve'),
  'RULE-SET,noir-pikpak,REJECT', 'RULE-SET,shared-pikpak,REJECT',
  'RULE-SET,shared-chatgpt,' + chatgpt.group,
  'RULE-SET,shared-chatgpt,' + chatgpt.selector,
  settings.adRule
]);
const managedRoutes = [settings.adRule, 'RULE-SET,shared-chatgpt,' + chatgpt.group];
const rulesBlock = topLevelBlock(result, 'rules');
const ruleIndent = /^([ \t]*)-[ \t]+/m.exec(rulesBlock[0])?.[1];
if (ruleIndent === undefined) throw new Error('Missing rules sequence');
const updatedRules = rulesBlock[0].replace(/^([ \t]*-[ \t]+)([^\r\n]+)(\r?\n|$)/gm, (line, prefix, value) => {
  const rule = sequenceValue(value);
  const parts = rule.split(',');
  const target = parts[2];
  return obsoleteRoutes.has(rule) || retiredPikPakNames.has(target)
    || ['noir-pikpak', 'shared-pikpak'].includes(parts[1]) ? '' : line;
});
// Place the service routes before generic DIRECT/MATCH rules on every upgrade.
const routedRules = updatedRules.replace(/^(rules:[^\r\n]*\r?\n)/,
  header => header + managedRoutes.map(rule => ruleIndent + '- ' + rule + endline).join(''));
result = result.slice(0, rulesBlock.index) + routedRules + result.slice(rulesBlock.index + rulesBlock[0].length);

const match = topLevelBlock(result, 'rule-providers');
let providers = match[0];
const mappingIndent = /^([ \\t]+)[^\\s#]/m.exec(providers)?.[1] ?? '  ';
const retiredProviders = new RegExp('^' + mappingIndent + '[\"\\\']?(?:noir-pikpak|shared-pikpak)[\"\\\']?:[^\\r\\n]*\\r?\\n[\\s\\S]*?(?=^' + mappingIndent + '[^ \\t#]|(?![\\s\\S]))', 'gm');
providers = providers.replace(retiredProviders, '');
for (const path of manifest.acl.paths) {
  const old = 'https://cdn.jsdelivr.net/gh/' + manifest.acl.repo + '@' + manifest.acl.ref + '/' + path;
  providers = providers.replaceAll(old, base + 'find-n2/mirror/acl4ssr/' + path);
}

const providerEntry = /^([ \t]+)[^\s#][^\r\n]*:/m.exec(providers);
if (!providerEntry) throw new Error('Missing rule-providers entries');
const indent = providerEntry[1];
for (const [name, filename, location] of [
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

function removePikPakDns(input) {
  const found = topLevelBlock(input, 'dns');
  const lines = found[0].replaceAll('\r\n', '\n').split('\n');
  if (lines.at(-1) === '') lines.pop();
  const indent = /^([ \t]+)[^\s#]/m.exec(found[0])?.[1] ?? '  ';
  const child = new RegExp('^' + indent + '[^ \\t#]');
  const start = lines.findIndex(line => line.startsWith(indent + 'nameserver-policy:'));
  if (start < 0) return input;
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
      const managed = ['rule-set:noir-pikpak', 'rule-set:shared-pikpak'].includes(key) || settings.pikpakDnsDomains.some(domain =>
        plain === domain || plain.endsWith('.' + domain));
      if (!managed) kept.push(...old.slice(index, next));
      index = next;
    }
  }
  const policies = kept.some(line => line.trim() && !line.trimStart().startsWith('#'))
    ? [indent + 'nameserver-policy:', ...kept] : [];
  lines.splice(start, end - start, ...policies);
  return input.slice(0, found.index) + lines.join(endline) + endline + input.slice(found.index + found[0].length);
}

result = removePikPakDns(result);

await writeFile(output, result, { flag: 'wx' });
console.log('Prepared a private profile with normal PikPak routing and selectable ChatGPT.');
