// Public policy only. Node credentials stay in the private input profile.
export const categories = [
  ['YouTube', ['主代理', '下载优选', '全局自动测速', 'DIRECT']],
  ['Netflix', ['主代理', '下载优选', '全局自动测速', 'DIRECT']],
  ['Telegram', ['主代理', '下载优选', '全局自动测速', 'DIRECT']],
  ['微软服务', ['DIRECT', '主代理', '全局自动测速']],
  ['苹果服务', ['DIRECT', '主代理', '全局自动测速']],
  ['国外媒体', ['主代理', '下载优选', '全局自动测速', 'DIRECT']],
  ['游戏平台', ['主代理', 'DIRECT', '全局自动测速']],
  ['广告过滤', ['REJECT', 'DIRECT']],
  ['漏网之鱼', ['主代理', 'DIRECT', '全局自动测速']]
];

export const lists = [
  ['lan', 'LocalAreaNetwork', 'DIRECT'],
  ['unban', 'UnBan', 'DIRECT'],
  ['ads', 'BanAD', '广告过滤'],
  ['app-ads', 'BanProgramAD', '广告过滤'],
  ['ai', 'Ruleset/AI', 'ChatGPT-NonHK'],
  ['youtube', 'Ruleset/YouTube', 'YouTube'],
  ['netflix', 'Ruleset/Netflix', 'Netflix'],
  ['telegram', 'Telegram', 'Telegram'],
  ['onedrive', 'OneDrive', '微软服务'],
  ['bing', 'Bing', '微软服务'],
  ['microsoft', 'Microsoft', '微软服务'],
  ['apple', 'Apple', '苹果服务'],
  ['steam-cn', 'Ruleset/SteamCN', 'DIRECT'],
  ['epic', 'Ruleset/Epic', '游戏平台'],
  ['origin', 'Ruleset/Origin', '游戏平台'],
  ['sony', 'Ruleset/Sony', '游戏平台'],
  ['steam', 'Ruleset/Steam', '游戏平台'],
  ['nintendo', 'Ruleset/Nintendo', '游戏平台'],
  ['china-media', 'ChinaMedia', '国内直连'],
  ['proxy-media', 'ProxyMedia', '国外媒体'],
  ['china-domain', 'ChinaDomain', '国内直连'],
  ['china-ip', 'ChinaCompanyIp', '国内直连'],
  ['proxy', 'ProxyGFWlist', '主代理']
];

function block(text, name) {
  const match = new RegExp('^' + name + ':[ \\t]*(?:#.*)?\\r?\\n[\\s\\S]*?(?=^[A-Za-z][\\w-]*[ \\t]*:|^\\.\\.\\.|(?![\\s\\S]))', 'm').exec(text);
  if (!match) throw Error('Missing block: ' + name);
  return match;
}
function replace(text, name, render) {
  const match = block(text, name);
  return text.slice(0, match.index) + render(match[0]) + text.slice(match.index + match[0].length);
}
function value(s) { return s.replace(/[ \t]+#.*$/, '').trim().replace(/^(['"])(.*)\1$/, '$2'); }

export function fullRouting(input, base, settings) {
  const nl = input.includes('\r\n') ? '\r\n' : '\n';
  const metadata = settings.excludeFilter;
  // Only emit literal proxy references for names present in the input node list.
  // Unknown forms and dynamic providers keep the original general default.
  const staticNames = new Set();
  if (/^proxies:[ \t]*(?:#.*)?\r?$/m.test(input)) {
    const raw = block(input, 'proxies')[0];
    const indent = /^([ \t]*)-(?:[ \t]+|(?=\r?$))/m.exec(raw)?.[1];
    const entries = indent === undefined ? [] : raw.split(new RegExp('^' + indent + '-(?:[ \\t]+|(?=\\r?$))', 'm')).slice(1);
    for (const entry of entries) {
      const found = /(?:^|[{,]\s*|\n[ \t]+)name:[ \t]*['"]?([A-Za-z0-9一-龥-]+)['"]?[ \t]*(?=[,}#\r\n]|$)/u.exec(entry.trim());
      if (found) staticNames.add(found[1]);
    }
  }
  const pools = ['日常优选', '下载优选'];
  const measured = pools.map(name => {
    const nodes = settings.measuredPools[name];
    if (!Array.isArray(nodes) || !nodes.length || nodes.length > 8 || new Set(nodes).size !== nodes.length ||
        nodes.some(node => !/^[A-Za-z0-9一-龥-]+$/u.test(node))) throw Error('Invalid measured node names');
    const available = nodes.filter(node => staticNames.has(node));
    const members = available.length
      ? ['  proxies: ' + JSON.stringify([...available, '全局自动测速'])]
      : ['  proxies: [全局自动测速]', '  include-all: true', '  filter: ' + JSON.stringify('^(?:' + nodes.join('|') + ')$'),
         '  exclude-filter: ' + JSON.stringify(metadata), '  empty-fallback: REJECT'];
    return [
      '- name: ' + name, '  type: ' + (available.length ? 'fallback' : 'url-test'), ...members,
      '  url: https://www.gstatic.com/generate_204', '  expected-status: 204',
      '  interval: 600', '  lazy: true'
    ];
  });
  const primary = settings.measuredPools['日常优选'].some(node => staticNames.has(node))
    ? [...pools, '全局自动测速'] : ['全局自动测速', ...pools];
  const previousFinal = block(input, 'rules')[0].split(/\r?\n/).map(line => value(line.trim().replace(/^-\s*/, '')))
    .find(line => /^(MATCH|FINAL),/.test(line))?.split(',')[1];
  const groupNames = new Set(categories.map(([name]) => name).concat('全局自动测速', '主代理', '国内直连', '中转线路1', '中转线路2', '日常优选', '下载优选'));
  let output = replace(input, 'proxy-groups', old => {
    const indent = /^([ \t]*)-(?:[ \t]+|(?=\r?$))/m.exec(old)?.[1];
    if (indent === undefined) throw Error('Missing group sequence');
    const starts = [...old.matchAll(new RegExp('^' + indent + '-(?:[ \\t]+|(?=\\r?$))', 'gm'))];
    const retained = [];
    const helpers = [];
    let savedFallback;
    const names = new Set();
    for (let i = 0; i < starts.length; i++) {
      const entry = old.slice(starts[i].index, starts[i + 1]?.index ?? old.length);
      const name = value(/(?:^|[,\{])[ \t]*name:[ \t]*([^,}\r\n]+)/m.exec(entry.replace(/^\s*-\s*/, ''))?.[1]
        ?? /^[ \t]+name:[ \t]*([^\r\n]+)/m.exec(entry)?.[1] ?? '');
      names.add(name);
      if (name === '漏网之鱼') savedFallback = entry;
      else if (name === settings.chatgpt.autoGroup) helpers.push(entry);
      else if (!groupNames.has(name)) retained.push(entry);
    }
    const entries = categories.map(([name, choices]) => [
      '- name: ' + name, '  type: select', '  proxies: ' + JSON.stringify(choices),
      ...(['广告过滤', '漏网之鱼'].includes(name) ? [] : [
        '  include-all: true', '  exclude-filter: ' + JSON.stringify(metadata)
      ])
    ]);
    const fallback = entries.find(lines => lines[0] === '- name: 漏网之鱼');
    if (fallback && previousFinal && previousFinal !== '漏网之鱼') {
      fallback[2] = '  proxies: ' + JSON.stringify([...new Set([previousFinal, '主代理', 'DIRECT', '全局自动测速'])]);
    }
    const baseGroups = [];
    baseGroups.push([
      '- name: 主代理', '  type: select', '  proxies: [' + [...primary, '中转线路1', '中转线路2'].join(', ') + ']',
      '  include-all: true', '  exclude-filter: ' + JSON.stringify(metadata)
    ]);
    baseGroups.push([
      '- name: 国内直连', '  type: select', '  proxies: [DIRECT, 主代理]'
    ]);
    for (const number of [1, 2]) entries.push([
      '- name: 中转线路' + number, '  type: select',
      '  include-all: true',
      '  filter: ' + JSON.stringify('中转[ \\t]*(?:线路|节点)[ \\t]*' + number + '(?:[^0-9]|$)'),
      '  exclude-filter: ' + JSON.stringify(metadata),
      '  empty-fallback: REJECT'
    ]);
    entries.push([
      '- name: 全局自动测速', '  type: url-test', '  hidden: true',
      '  include-all: true', '  exclude-filter: ' + JSON.stringify(metadata),
      '  url: https://www.gstatic.com/generate_204', '  expected-status: 204',
      '  interval: 1800', '  tolerance: 150', '  lazy: true', '  empty-fallback: REJECT'
    ]);
    entries.push(...measured);
    const render = lines => lines.map(line => indent + line + nl).join('');
    return old.slice(0, starts[0].index) + retained.join('') + baseGroups.map(render).join('') + helpers.join('')
      + entries.map(lines => lines[0] === '- name: 漏网之鱼' && savedFallback ? savedFallback : render(lines)).join('');
  });

  output = replace(output, 'rule-providers', old => {
    const indent = /^([ \t]+)[^\s#]/m.exec(old)?.[1] ?? '  ';
    const managed = new RegExp('^' + indent + '(?:routing-[\\w-]+|shared-ths|shared-chatgpt):[^\\r\\n]*\\r?\\n[\\s\\S]*?(?=^' + indent + '[^ \\t#]|(?![\\s\\S]))', 'gm');
    let retained = old.replace(managed, '');
    if (!retained.endsWith('\n')) retained += nl;
    for (const [id, path] of [...lists.map(([id, path]) => ['routing-' + id, 'find-n2/mirror/acl4ssr/Clash/' + path + '.list']),
      ['shared-ths', 'shared/ths-direct.list'], ['shared-chatgpt', 'shared/chatgpt.list']]) {
      retained += [id + ':', '  type: http', '  behavior: classical', '  format: text',
        '  path: ./ruleset/' + id + '.list', '  url: ' + base + path, '  proxy: 主代理',
        '  interval: ' + settings.refreshSeconds].map(line => indent + line + nl).join('');
    }
    return retained;
  });

  output = replace(output, 'rules', old => {
    const indent = /^([ \t]*)-[ \t]+/m.exec(old)?.[1] ?? '  ';
    const originals = old.split(/\r?\n/).filter(line => /^\s*- /.test(line)).map(line => value(line.trim().slice(2)));
    const generic = rule => /^(?:GEOIP|GEOSITE),/.test(rule)
      || /^RULE-SET,(?:Local-IP|China-Site|China-IP),/.test(rule);
    const keep = originals.filter(rule => !/^(?:MATCH|FINAL),/.test(rule)
      && !/^RULE-SET,(?:routing-[\w-]+|shared-ths|shared-chatgpt),/.test(rule)
      && !rule.startsWith('DOMAIN,adx.ads.heytapmobi.com,')
      && !/^(?:DOMAIN|DOMAIN-SUFFIX),(?:gemini.google.com|aistudio.google.com|generativelanguage.googleapis.com),/.test(rule));
    const route = id => {
      const entry = lists.find(([name]) => name === id);
      return 'RULE-SET,routing-' + id + ',' + entry[2];
    };
    const ordered = [
      route('lan'), 'RULE-SET,shared-ths,DIRECT', route('unban'),
      'DOMAIN,adx.ads.heytapmobi.com,广告过滤', route('ads'), route('app-ads'),
      'RULE-SET,shared-chatgpt,ChatGPT-NonHK',
      'DOMAIN,gemini.google.com,ChatGPT-NonHK', 'DOMAIN,aistudio.google.com,ChatGPT-NonHK',
      'DOMAIN,generativelanguage.googleapis.com,ChatGPT-NonHK', route('ai'),
      ...['youtube', 'netflix', 'telegram', 'onedrive', 'bing', 'microsoft', 'apple', 'steam-cn',
        'epic', 'origin', 'sony', 'steam', 'nintendo', 'china-media', 'proxy-media'].map(route),
      ...keep.filter(rule => !generic(rule)),
      route('china-domain'), route('china-ip'), route('proxy'),
      ...keep.filter(generic), 'MATCH,漏网之鱼'
    ];
    return 'rules:' + nl + [...new Set(ordered)].map(rule => indent + '- ' + rule + nl).join('');
  });
  return output;
}
