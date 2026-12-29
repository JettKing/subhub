const promotionalNames = [
  '💬欢迎关注我的频道,❗️',
  '💬徐胖虎资源社,❗️',
  '💬https://t.me/xph_fx,❗️',
  '💬如遇不可用请更新订阅,❗️',
  '💬置顶广告投放联系@XphyBot,❗️',
] as const;
export const DEFAULT_SUBSCRIPTION_NAMING_SETTINGS = {
  profileTitle: 'SUBHUB',
  sourcePrefix: 'SUBHUB｜',
  promotionalNames,
} as const;
export type SubscriptionNamingSettings = {
  profileTitle: string;
  sourcePrefix: string;
  promotionalNames: readonly string[];
};
export const sourceRemarkPromotionalNames = promotionalNames;

export function normalizeSubscriptionNamingSettings(value: unknown): SubscriptionNamingSettings {
  const candidate = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const normalizeText = (input: unknown, fallback: string, maxLength: number) => {
    if (typeof input !== 'string') return fallback;
    const text = input.trim();
    return text && text.length <= maxLength && !/[\u0000-\u001f\u007f]/u.test(text) ? text : fallback;
  };
  const requestedTitle = normalizeText(candidate.profileTitle, DEFAULT_SUBSCRIPTION_NAMING_SETTINGS.profileTitle, 80);
  const profileTitle = /^[A-Za-z0-9][A-Za-z0-9 ._-]*$/u.test(requestedTitle)
    ? requestedTitle
    : DEFAULT_SUBSCRIPTION_NAMING_SETTINGS.profileTitle;
  const requestedPrefix = normalizeText(candidate.sourcePrefix, DEFAULT_SUBSCRIPTION_NAMING_SETTINGS.sourcePrefix, 40);
  const sourcePrefix = /[|｜]$/u.test(requestedPrefix) ? requestedPrefix : DEFAULT_SUBSCRIPTION_NAMING_SETTINGS.sourcePrefix;
  const requestedPromotions = Array.isArray(candidate.promotionalNames) && candidate.promotionalNames.length === promotionalNames.length
    ? candidate.promotionalNames
    : promotionalNames;
  const normalizedPromotions = requestedPromotions.map((name, index) => normalizeText(name, promotionalNames[index], 120));
  return { profileTitle, sourcePrefix, promotionalNames: normalizedPromotions };
}

const uriSchemes = new Set([
  'vmess', 'vless', 'trojan', 'ss', 'ssr', 'socks', 'socks5', 'http',
  'hysteria', 'hysteria2', 'hy2', 'tuic', 'wireguard', 'anytls', 'mieru', 'juicity',
]);

function decodeBase64Utf8(value: string): string | null {
  const normalized = value.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  if (!normalized || !/^[A-Za-z0-9+/]*$/.test(normalized) || normalized.length % 4 === 1) return null;
  try {
    const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
    const binary = atob(padded);
    return new TextDecoder().decode(Uint8Array.from(binary, character => character.charCodeAt(0)));
  } catch {
    return null;
  }
}

function encodeBase64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function encodeBase64Url(value: string): string {
  return encodeBase64Utf8(value).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unwrapBase64Payload(content: string, recognizes: (value: string) => boolean): { value: string; encoded: boolean } {
  if (recognizes(content.trim())) return { value: content, encoded: false };
  const decoded = decodeBase64Utf8(content.trim());
  return decoded && recognizes(decoded.trim())
    ? { value: decoded, encoded: true }
    : { value: content, encoded: false };
}

function rewrapBase64Payload(content: string, encoded: boolean): string {
  return encoded ? encodeBase64Utf8(content) : content;
}

function decodeTextScalar(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try { return JSON.parse(trimmed) as string; } catch { return trimmed.slice(1, -1); }
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) return trimmed.slice(1, -1).replace(/''/g, "'");
  return trimmed.replace(/\s+#.*$/, '').trim();
}

function stripExistingSourcePrefix(name: string, sourcePrefix: string): string {
  let original = name.trim();
  const source = sourcePrefix.replace(/[|｜]$/u, '');
  const existingPrefixes = [sourcePrefix, `${source}｜`, `${source}|`];
  while (true) {
    const existingPrefix = existingPrefixes.find(prefix => prefix && original.slice(0, prefix.length).toLowerCase() === prefix.toLowerCase());
    if (!existingPrefix) break;
    original = original.slice(existingPrefix.length).trim();
  }
  return original;
}

function makeRemark(name: string, index: number, settings: SubscriptionNamingSettings): string {
  if (index < settings.promotionalNames.length) return settings.promotionalNames[index];
  const original = stripExistingSourcePrefix(name, settings.sourcePrefix) || `节点${index + 1}`;
  return `${settings.sourcePrefix}${original}`;
}

function splitFragment(value: string): { base: string; fragment: string | null } {
  const index = value.indexOf('#');
  return index < 0
    ? { base: value, fragment: null }
    : { base: value.slice(0, index), fragment: value.slice(index + 1) };
}

function decodeFragment(fragment: string | null): string {
  if (fragment === null) return '';
  try { return decodeURIComponent(fragment).trim(); } catch { return fragment.trim(); }
}

function parseVmess(value: string): Record<string, unknown> | null {
  const decoded = decodeBase64Utf8(value);
  if (!decoded) return null;
  try {
    const parsed = JSON.parse(decoded);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

function ssrParts(base: string): { before: string; params: URLSearchParams } | null {
  const encoded = base.slice('ssr://'.length);
  const decoded = decodeBase64Utf8(encoded);
  if (!decoded) return null;
  const marker = decoded.indexOf('/?');
  if (marker < 0) return null;
  return { before: decoded.slice(0, marker + 2), params: new URLSearchParams(decoded.slice(marker + 2)) };
}

function nodeUriName(line: string, index: number): string {
  const { base, fragment } = splitFragment(line.trim());
  const fragmentName = decodeFragment(fragment);
  const separator = base.indexOf('://');
  const scheme = separator < 0 ? '' : base.slice(0, separator).toLowerCase();

  if (scheme === 'vmess') {
    const config = parseVmess(base.slice(separator + 3));
    const configured = typeof config?.ps === 'string' ? config.ps.trim() : '';
    const server = typeof config?.add === 'string' ? config.add.trim() : '';
    return configured || fragmentName || server || `节点${index + 1}`;
  }
  if (scheme === 'ssr') {
    const parts = ssrParts(base);
    const remark = parts?.params.get('remarks');
    const decodedRemark = remark ? decodeBase64Utf8(remark) : null;
    return decodedRemark?.trim() || fragmentName || `节点${index + 1}`;
  }
  if (fragmentName) return fragmentName;

  try {
    const hostname = new URL(line).hostname;
    if (hostname) return hostname;
  } catch { /* Fall through to a stable positional name. */ }
  return `节点${index + 1}`;
}

function renameUri(line: string, newName: string): string {
  const trimmed = line.trim();
  const { base, fragment } = splitFragment(trimmed);
  const separator = base.indexOf('://');
  const scheme = separator < 0 ? '' : base.slice(0, separator).toLowerCase();
  const rewrittenFragment = fragment === null ? '' : `#${encodeURIComponent(newName)}`;

  if (scheme === 'vmess') {
    const config = parseVmess(base.slice(separator + 3));
    if (config) {
      config.ps = newName;
      return `vmess://${encodeBase64Utf8(JSON.stringify(config))}${rewrittenFragment}`;
    }
  }

  if (scheme === 'ssr') {
    const parts = ssrParts(base);
    if (parts) {
      parts.params.set('remarks', encodeBase64Url(newName));
      return `ssr://${encodeBase64Url(`${parts.before}${parts.params.toString()}`)}${rewrittenFragment}`;
    }
  }

  return `${base}#${encodeURIComponent(newName)}`;
}

function isNodeUri(line: string): boolean {
  const match = /^([a-z][a-z0-9+.-]*):\/\//i.exec(line.trim());
  return Boolean(match && uriSchemes.has(match[1].toLowerCase()));
}

function rewriteMixedUris(content: string, settings: SubscriptionNamingSettings): string {
  const trimmed = content.trim();
  const decoded = decodeBase64Utf8(trimmed);
  const encodedFeed = Boolean(decoded && !content.includes('://') && decoded.split(/\r?\n/).some(isNodeUri));
  const plain = encodedFeed ? decoded! : content;
  const newline = plain.includes('\r\n') ? '\r\n' : '\n';
  const lines = plain.split(/\r?\n/);
  let nodeIndex = 0;
  const renamed = lines.map(line => {
    if (!isNodeUri(line)) return line;
    const newName = makeRemark(nodeUriName(line, nodeIndex), nodeIndex, settings);
    nodeIndex += 1;
    const leading = line.match(/^\s*/)?.[0] || '';
    const trailing = line.match(/\s*$/)?.[0] || '';
    const value = line.trim();
    return `${leading}${renameUri(value, newName)}${trailing}`;
  });
  if (nodeIndex === 0) return content;
  const result = renamed.join(newline);
  return encodedFeed ? encodeBase64Utf8(result) : result;
}

function quoteYaml(value: string): string {
  return JSON.stringify(value);
}

function splitYamlInlineList(value: string): string[] {
  const entries: string[] = [];
  let start = 0;
  let quote: '"' | "'" | null = null;
  let escaped = false;
  let braceDepth = 0;
  let bracketDepth = 0;
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (escaped) { escaped = false; continue; }
    if (character === '\\' && quote === '"') { escaped = true; continue; }
    if (quote) {
      if (character === quote) {
        if (quote === "'" && value[index + 1] === "'") { index += 1; continue; }
        quote = null;
      }
      continue;
    }
    if (character === '"' || character === "'") { quote = character; continue; }
    if (character === '{') { braceDepth += 1; continue; }
    if (character === '}' && braceDepth > 0) { braceDepth -= 1; continue; }
    if (character === '[') { bracketDepth += 1; continue; }
    if (character === ']' && bracketDepth > 0) { bracketDepth -= 1; continue; }
    if (character === ',' && braceDepth === 0 && bracketDepth === 0) { entries.push(value.slice(start, index)); start = index + 1; }
  }
  entries.push(value.slice(start));
  return entries;
}

function replaceYamlListItems(value: string, replacements: Map<string, string>): string {
  return splitYamlInlineList(value).map(entry => {
    const leading = entry.match(/^\s*/)?.[0] || '';
    const trailing = entry.match(/\s*$/)?.[0] || '';
    const scalar = entry.trim();
    const renamed = replacements.get(decodeTextScalar(scalar));
    return renamed ? `${leading}${quoteYaml(renamed)}${trailing}` : entry;
  }).join(',');
}

function rewriteClash(content: string, settings: SubscriptionNamingSettings): string {
  const lines = content.split(/\r?\n/);
  const replacements = new Map<string, string>();
  let section = '';
  let itemIndent = -1;
  let nodeIndex = 0;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const topLevel = /^([A-Za-z0-9_-]+):\s*(?:#.*)?$/.exec(line);
    if (topLevel) {
      section = topLevel[1];
      itemIndent = -1;
    }
    if (section !== 'proxies') continue;

    const item = /^(\s*)-\s+/.exec(line);
    if (item) itemIndent = item[1].length;
    if (itemIndent < 0) continue;
    const indent = line.match(/^\s*/)?.[0].length || 0;
    if (!item && line.trim() && indent <= itemIndent) { itemIndent = -1; continue; }

    const flowMap = /^(\s*-\s*)\{(.*)\}(\s+#.*)?$/.exec(line);
    if (flowMap) {
      const fields = splitYamlInlineList(flowMap[2]);
      const nameIndex = fields.findIndex(field => /^\s*name\s*:/i.test(field));
      if (nameIndex >= 0) {
        const name = /^(\s*name\s*:\s*)(.*?)(\s*)$/i.exec(fields[nameIndex]);
        if (name && name[2].trim()) {
          const oldName = decodeTextScalar(name[2]);
          const newName = makeRemark(oldName, nodeIndex, settings);
          nodeIndex += 1;
          replacements.set(oldName, newName);
          fields[nameIndex] = `${name[1]}${quoteYaml(newName)}${name[3] || ''}`;
          lines[index] = `${flowMap[1]}{${fields.join(',')}}${flowMap[3] || ''}`;
        }
      }
      continue;
    }

    const name = /^(\s*(?:-\s*)?name\s*:\s*)(.*?)(\s+#.*)?$/.exec(line);
    if (!name || !name[2].trim() || name[2].trim().startsWith('{')) continue;
    const oldName = decodeTextScalar(name[2]);
    const newName = makeRemark(oldName, nodeIndex, settings);
    nodeIndex += 1;
    replacements.set(oldName, newName);
    lines[index] = `${name[1]}${quoteYaml(newName)}${name[3] || ''}`;
  }

  if (nodeIndex === 0) return content;
  section = '';
  for (let index = 0; index < lines.length; index += 1) {
    const topLevel = /^([A-Za-z0-9_-]+):\s*(?:#.*)?$/.exec(lines[index]);
    if (topLevel) section = topLevel[1];
    if (section !== 'proxy-groups') continue;

    const inline = /(\bproxies\s*:\s*\[)([^\]]*)(\])/i.exec(lines[index]);
    if (inline) {
      lines[index] = lines[index].replace(inline[0], `${inline[1]}${replaceYamlListItems(inline[2], replacements)}${inline[3]}`);
      continue;
    }

    const item = /^(\s*-\s+)(?!name\s*:)(.+?)(\s+#.*)?$/i.exec(lines[index]);
    if (item) {
      const oldName = decodeTextScalar(item[2]);
      const newName = replacements.get(oldName);
      if (newName) lines[index] = `${item[1]}${quoteYaml(newName)}${item[3] || ''}`;
    }
  }
  const newline = content.includes('\r\n') ? '\r\n' : '\n';
  return lines.join(newline);
}

const nonNodeSingboxTypes = new Set(['direct', 'block', 'dns', 'dns-out', 'selector', 'urltest', 'url-test', 'reject']);

function rewriteSingBox(content: string, settings: SubscriptionNamingSettings): string {
  let config: unknown;
  try { config = JSON.parse(content); } catch { return content; }
  if (!config || typeof config !== 'object' || !Array.isArray((config as { outbounds?: unknown }).outbounds)) return content;

  const outbounds = (config as { outbounds: Array<Record<string, unknown>> }).outbounds;
  const replacements = new Map<string, string>();
  let nodeIndex = 0;
  for (const outbound of outbounds) {
    if (!outbound || typeof outbound !== 'object' || typeof outbound.tag !== 'string') continue;
    const type = typeof outbound.type === 'string' ? outbound.type.toLowerCase() : '';
    if (nonNodeSingboxTypes.has(type)) continue;
    const oldName = outbound.tag;
    const newName = makeRemark(oldName, nodeIndex, settings);
    nodeIndex += 1;
    replacements.set(oldName, newName);
    outbound.tag = newName;
  }
  if (nodeIndex === 0) return content;

  const replaceReferences = (value: unknown): unknown => {
    if (typeof value === 'string') return replacements.get(value) || value;
    if (Array.isArray(value)) return value.map(replaceReferences);
    if (value && typeof value === 'object') {
      for (const [key, nested] of Object.entries(value)) {
        (value as Record<string, unknown>)[key] = replaceReferences(nested);
      }
    }
    return value;
  };
  replaceReferences(config);
  return JSON.stringify(config, null, 2);
}

function isSingBoxConfig(value: string): boolean {
  try {
    const config = JSON.parse(value);
    return Boolean(config && typeof config === 'object' && Array.isArray((config as { outbounds?: unknown }).outbounds));
  } catch {
    return false;
  }
}

function parseQuantumultTag(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try { return JSON.parse(trimmed) as string; } catch { return trimmed.slice(1, -1); }
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) return trimmed.slice(1, -1).replace(/''/g, "'");
  return trimmed;
}

const quantumultNodeLine = /^\s*(?:shadowsocks|ss|ssr|vmess|vless|trojan|http|socks5|hysteria|hysteria2|tuic|wireguard)\s*=/i;
const quantumultTag = /(^|,\s*)tag\s*=\s*("(?:\\.|[^"])*"|'(?:''|[^'])*'|[^,\r\n]*)/i;

function rewriteQuantumultX(content: string, settings: SubscriptionNamingSettings): string {
  const lines = content.split(/\r?\n/);
  let nodeIndex = 0;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!quantumultNodeLine.test(line)) continue;
    const tag = quantumultTag.exec(line);
    const oldName = tag ? parseQuantumultTag(tag[2]) : `节点${nodeIndex + 1}`;
    const newName = makeRemark(oldName, nodeIndex, settings);
    nodeIndex += 1;
    if (tag) {
      lines[index] = line.replace(tag[0], `${tag[1]}tag=${JSON.stringify(newName)}`);
    } else {
      lines[index] = `${line}, tag=${JSON.stringify(newName)}`;
    }
  }
  if (nodeIndex === 0) return content;
  const newline = content.includes('\r\n') ? '\r\n' : '\n';
  return lines.join(newline);
}

export function applySourceRemarks(
  protocol: string,
  content: string,
  configuredSettings: SubscriptionNamingSettings = DEFAULT_SUBSCRIPTION_NAMING_SETTINGS,
): string {
  if (!content.trim()) return content;
  const settings = normalizeSubscriptionNamingSettings(configuredSettings);
  switch (protocol) {
    case 'Clash': {
      const payload = unwrapBase64Payload(content, value => /^\s*proxies\s*:/m.test(value));
      return rewrapBase64Payload(rewriteClash(payload.value, settings), payload.encoded);
    }
    case 'Sing-box': {
      const payload = unwrapBase64Payload(content, isSingBoxConfig);
      return rewrapBase64Payload(rewriteSingBox(payload.value, settings), payload.encoded);
    }
    case 'Quantumult X': {
      const payload = unwrapBase64Payload(content, value => value.split(/\r?\n/).some(line => quantumultNodeLine.test(line)));
      return rewrapBase64Payload(rewriteQuantumultX(payload.value, settings), payload.encoded);
    }
    case 'V2ray':
    case 'Shadowrocket':
    default: return rewriteMixedUris(content, settings);
  }
}
