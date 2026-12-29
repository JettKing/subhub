import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/worker/subscription-names.ts', import.meta.url), 'utf8');
const javascript = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext });
const moduleUrl = `data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`;
const { applySourceRemarks, sourceRemarkPromotionalNames } = await import(moduleUrl);

function getUriRemark(line) {
  if (line.startsWith('vmess://')) {
    const payload = line.split('#', 1)[0].slice('vmess://'.length);
    return JSON.parse(Buffer.from(payload, 'base64').toString('utf8')).ps;
  }
  const hash = line.indexOf('#');
  return hash < 0 ? '' : decodeURIComponent(line.slice(hash + 1));
}

function expectedNames() {
  return [
    ...sourceRemarkPromotionalNames,
    'SUBHUB｜HK-06',
  ];
}

function encodeFeed(value) {
  return Buffer.from(value, 'utf8').toString('base64');
}

function decodeFeed(value) {
  return Buffer.from(value.trim(), 'base64').toString('utf8');
}

test('V2ray base64 subscriptions replace the first five remarks and prefix the rest idempotently', () => {
  const input = Array.from({ length: 6 }, (_, index) => {
    const originalName = `HK-${String(index + 1).padStart(2, '0')}`;
    if (index === 0) {
      const vmess = Buffer.from(JSON.stringify({ v: '2', add: 'hk-01.example', port: '443', id: 'uuid', ps: originalName })).toString('base64');
      return `vmess://${vmess}`;
    }
    return `vless://uuid@hk-${String(index + 1).padStart(2, '0')}.example:443?encryption=none#${originalName}`;
  }).join('\n');
  const encoded = Buffer.from(input, 'utf8').toString('base64');
  const first = applySourceRemarks('V2ray', encoded);
  const decoded = Buffer.from(first, 'base64').toString('utf8').split('\n');
  assert.deepEqual(decoded.map(getUriRemark), expectedNames());
  assert.equal(applySourceRemarks('V2ray', first), first);
});

test('Shadowrocket mixed URI output receives the same node-name policy', () => {
  const input = Array.from({ length: 6 }, (_, index) =>
    `trojan://password@node-${index + 1}.example:443#HK-${String(index + 1).padStart(2, '0')}`,
  ).join('\n');
  const output = applySourceRemarks('Shadowrocket', input).split('\n');
  assert.deepEqual(output.map(getUriRemark), expectedNames());
  const encodedOutput = applySourceRemarks('Shadowrocket', encodeFeed(input));
  assert.deepEqual(decodeFeed(encodedOutput).split('\n').map(getUriRemark), expectedNames());
  assert.equal(applySourceRemarks('Shadowrocket', encodedOutput), encodedOutput);
});

test('Clash renames proxy entries and keeps proxy-group references valid', () => {
  const proxies = Array.from({ length: 6 }, (_, index) =>
    `  - name: HK-${String(index + 1).padStart(2, '0')}\n    type: ss\n    server: node-${index + 1}.example\n    port: 443`,
  ).join('\n');
  const input = `proxies:\n${proxies}\nproxy-groups:\n  - name: Auto\n    type: select\n    proxies: [HK-01, HK-06]\n`;
  const output = applySourceRemarks('Clash', input);
  assert.ok(output.includes(`- name: "${sourceRemarkPromotionalNames[0]}"`));
  assert.ok(output.includes('- name: "SUBHUB｜HK-06"'));
  assert.ok(output.includes(`proxies: ["${sourceRemarkPromotionalNames[0]}", "SUBHUB｜HK-06"]`));
  assert.equal(applySourceRemarks('Clash', output), output);
});

test('Clash rewrites inline flow-map proxy names and nested group references', () => {
  const proxies = Array.from({ length: 6 }, (_, index) =>
    `  - {name: HK-${String(index + 1).padStart(2, '0')}, type: vless, server: node-${index + 1}.example, port: 443, ws-opts: {path: "/ws,edge", headers: {Host: "node-${index + 1}.example"}}}`,
  ).join('\n');
  const input = `proxies:\n${proxies}\nproxy-groups:\n  - name: Auto\n    type: select\n    proxies: [HK-01, HK-06]\n`;
  const output = applySourceRemarks('Clash', input);
  assert.ok(output.includes(`{name: "${sourceRemarkPromotionalNames[0]}", type: vless`));
  assert.ok(output.includes('{name: "SUBHUB｜HK-06", type: vless'));
  assert.ok(output.includes(`proxies: ["${sourceRemarkPromotionalNames[0]}", "SUBHUB｜HK-06"]`));
  assert.ok(output.includes('path: "/ws,edge"'));
  assert.equal(applySourceRemarks('Clash', output), output);
});

test('Sing-box renames node tags and updates selector and route references', () => {
  const outbounds = Array.from({ length: 6 }, (_, index) => ({
    type: 'vless',
    tag: `HK-${String(index + 1).padStart(2, '0')}`,
    server: `node-${index + 1}.example`,
    server_port: 443,
  }));
  outbounds.push({ type: 'selector', tag: 'Auto', outbounds: ['HK-01', 'HK-06'] });
  const input = JSON.stringify({ outbounds, route: { rules: [{ outbound: 'HK-06' }] } });
  const output = JSON.parse(applySourceRemarks('Sing-box', input));
  assert.equal(output.outbounds[0].tag, sourceRemarkPromotionalNames[0]);
  assert.equal(output.outbounds[5].tag, 'SUBHUB｜HK-06');
  assert.deepEqual(output.outbounds[6].outbounds, [sourceRemarkPromotionalNames[0], 'SUBHUB｜HK-06']);
  assert.equal(output.route.rules[0].outbound, 'SUBHUB｜HK-06');
  assert.equal(applySourceRemarks('Sing-box', JSON.stringify(output)), JSON.stringify(output, null, 2));
});

test('Quantumult X updates tag fields safely when promotional names contain commas', () => {
  const input = Array.from({ length: 6 }, (_, index) =>
    `shadowsocks=node-${index + 1}.example:443, method=aes-128-gcm, password=secret, tag=HK-${String(index + 1).padStart(2, '0')}`,
  ).join('\n');
  const output = applySourceRemarks('Quantumult X', input).split('\n');
  assert.ok(output[0].includes(`tag=${JSON.stringify(sourceRemarkPromotionalNames[0])}`));
  assert.ok(output[4].includes(`tag=${JSON.stringify(sourceRemarkPromotionalNames[4])}`));
  assert.ok(output[5].includes('tag="SUBHUB｜HK-06"'));
  assert.equal(applySourceRemarks('Quantumult X', output.join('\n')), output.join('\n'));
});

test('Clash, Sing-box and Quantumult X rewrite Base64-wrapped upstream bodies and preserve the wrapper', () => {
  const clashText = `proxies:\n${Array.from({ length: 6 }, (_, index) =>
    `  - name: HK-${String(index + 1).padStart(2, '0')}\n    type: ss\n    server: node-${index + 1}.example\n    port: 443`,
  ).join('\n')}\nproxy-groups:\n  - name: Auto\n    type: select\n    proxies: [HK-01, HK-06]\n`;
  const clashInput = encodeFeed(clashText);
  const clashOutput = applySourceRemarks('Clash', clashInput);
  const rewrittenClash = decodeFeed(clashOutput);
  assert.ok(rewrittenClash.includes(`- name: "${sourceRemarkPromotionalNames[0]}"`));
  assert.ok(rewrittenClash.includes('- name: "SUBHUB｜HK-06"'));
  assert.ok(rewrittenClash.includes(`proxies: ["${sourceRemarkPromotionalNames[0]}", "SUBHUB｜HK-06"]`));
  assert.equal(applySourceRemarks('Clash', clashOutput), clashOutput);

  const singboxText = JSON.stringify({
    outbounds: Array.from({ length: 6 }, (_, index) => ({ type: 'vless', tag: `HK-${String(index + 1).padStart(2, '0')}`, server: `node-${index + 1}.example`, server_port: 443 })),
  });
  const singboxInput = encodeFeed(singboxText);
  const singboxOutput = applySourceRemarks('Sing-box', singboxInput);
  const rewrittenSingbox = JSON.parse(decodeFeed(singboxOutput));
  assert.equal(rewrittenSingbox.outbounds[0].tag, sourceRemarkPromotionalNames[0]);
  assert.equal(rewrittenSingbox.outbounds[5].tag, 'SUBHUB｜HK-06');
  assert.equal(applySourceRemarks('Sing-box', singboxOutput), singboxOutput);

  const quanxText = Array.from({ length: 6 }, (_, index) =>
    `shadowsocks=node-${index + 1}.example:443, method=aes-128-gcm, password=secret, tag=HK-${String(index + 1).padStart(2, '0')}`,
  ).join('\n');
  const quanxInput = encodeFeed(quanxText);
  const quanxOutput = applySourceRemarks('Quantumult X', quanxInput);
  const rewrittenQuanx = decodeFeed(quanxOutput);
  assert.ok(rewrittenQuanx.includes(`tag=${JSON.stringify(sourceRemarkPromotionalNames[0])}`));
  assert.ok(rewrittenQuanx.includes('tag="SUBHUB｜HK-06"'));
  assert.equal(applySourceRemarks('Quantumult X', quanxOutput), quanxOutput);
});

test('custom administrator naming settings apply consistently to all five subscription formats', () => {
  const customNames = ['PROMO-A', 'PROMO-B', 'PROMO-C', 'PROMO-D', 'PROMO-E'];
  const settings = {
    profileTitle: 'SUBHUB TEST',
    sourcePrefix: 'CUSTOM｜',
    promotionalNames: customNames,
  };
  const expected = [...customNames, 'CUSTOM｜HK-06'];
  const mixedInput = Array.from({ length: 6 }, (_, index) =>
    `trojan://password@node-${index + 1}.example:443#HK-${String(index + 1).padStart(2, '0')}`,
  ).join('\n');

  for (const protocol of ['V2ray', 'Shadowrocket']) {
    const output = applySourceRemarks(protocol, mixedInput, settings);
    assert.deepEqual(output.split('\n').map(getUriRemark), expected, `${protocol} should use the saved names`);
    assert.equal(applySourceRemarks(protocol, output, settings), output, `${protocol} should remain idempotent`);
  }

  const clashInput = `proxies:\n${Array.from({ length: 6 }, (_, index) =>
    `  - name: HK-${String(index + 1).padStart(2, '0')}\n    type: ss\n    server: node-${index + 1}.example\n    port: 443`,
  ).join('\n')}\n`;
  const clashOutput = applySourceRemarks('Clash', clashInput, settings);
  for (const name of expected) assert.ok(clashOutput.includes(`name: "${name}"`));
  assert.equal(applySourceRemarks('Clash', clashOutput, settings), clashOutput);

  const singboxInput = JSON.stringify({ outbounds: Array.from({ length: 6 }, (_, index) => ({
    type: 'vless', tag: `HK-${String(index + 1).padStart(2, '0')}`, server: `node-${index + 1}.example`, server_port: 443,
  })) });
  const singboxOutput = applySourceRemarks('Sing-box', singboxInput, settings);
  assert.deepEqual(JSON.parse(singboxOutput).outbounds.map((item) => item.tag), expected);
  assert.equal(applySourceRemarks('Sing-box', singboxOutput, settings), JSON.stringify(JSON.parse(singboxOutput), null, 2));

  const quanxInput = Array.from({ length: 6 }, (_, index) =>
    `shadowsocks=node-${index + 1}.example:443, method=aes-128-gcm, password=secret, tag=HK-${String(index + 1).padStart(2, '0')}`,
  ).join('\n');
  const quanxOutput = applySourceRemarks('Quantumult X', quanxInput, settings);
  for (const name of expected) assert.ok(quanxOutput.includes(`tag=${JSON.stringify(name)}`));
  assert.equal(applySourceRemarks('Quantumult X', quanxOutput, settings), quanxOutput);
});
