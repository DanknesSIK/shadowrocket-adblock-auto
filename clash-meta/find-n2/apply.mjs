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
    '  url: ' + policy.healthUrl,
    '  expected-status: ' + policy.healthStatus,
    '  interval: ' + policy.testIntervalSeconds,
    '  tolerance: ' + policy.toleranceMs,
    '  lazy: ' + lazy,
    '  empty-fallback: REJECT'
  ];
}

function selectorGroup(name, auto, excludeFilter) {
  return [
    '- name: ' + name,
    '  type: select',
    '  proxies: [' + auto + ']',
    '  include-all: true',
    "  exclude-filter: '" + excludeFilter.replaceAll("'", "''") + "'",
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
  [pikpak, selectorGroup(pikpak, settings.pikpakAutoGroup, pikpakPolicy.excludeFilter)],
  [chatgpt.group, selectorGroup(chatgpt.group, chatgpt.autoGroup, chatgpt.excludeFilter)],
  [settings.pikpakAutoGroup, autoGroup(settings.pikpakAutoGroup, pikpakPolicy, false)],
  [chatgpt.autoGroup, autoGroup(chatgpt.autoGroup, chatgpt, true)]
]), new Map([
  [settings.pikpakSelector, pikpak],
  [chatgpt.selector, chatgpt.group]
]));

const managedRoutes = [
  settings.adRule,
  'RULE-SET,noir-pikpak,' + pikpak,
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

await writeFile(output, result, { flag: 'wx' });
console.log('Prepared a private local profile with automatic and manual choices for PikPak and ChatGPT.');

