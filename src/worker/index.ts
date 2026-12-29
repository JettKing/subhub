import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { sign, verify } from 'hono/jwt';
import { z } from 'zod';

import {
  applySourceRemarks,
  DEFAULT_SUBSCRIPTION_NAMING_SETTINGS,
  normalizeSubscriptionNamingSettings,
} from './subscription-names';

type D1Statement = { bind(...values: unknown[]): D1Statement; first<T = any>(): Promise<T | null>; all<T = any>(): Promise<{ results: T[] }>; run(): Promise<unknown> };
type D1Database = { prepare(sql: string): D1Statement; batch(statements: D1Statement[]): Promise<unknown[]> };
type AssetFetcher = { fetch(request: Request): Promise<Response> };
type Env = { Bindings: { DB: D1Database; ASSETS: AssetFetcher; AUTH_SECRET: string; BREVO_API_KEY?: string; BREVO_SENDER_EMAIL?: string; BREVO_SENDER_NAME?: string } };
const app = new Hono<Env>();
const id = () => crypto.randomUUID();
const subscriptionProtocols = ['V2ray', 'Clash', 'Sing-box', 'Shadowrocket', 'Quantumult X'];
const upstreamTargets: Record<string, string> = {
  'V2ray': 'mixed',
  'Clash': 'clash',
  'Sing-box': 'singbox',
  'Shadowrocket': 'mixed',
  'Quantumult X': 'quanx',
};
const upstreamUserAgents: Record<string, string> = {
  'V2ray': 'v2rayNG',
  'Clash': 'ClashMeta',
  'Sing-box': 'sing-box',
  'Shadowrocket': 'Shadowrocket',
  'Quantumult X': 'Quantumult X',
};
const newSubscriptionToken = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join('');
const json = (c: any, data: unknown, status = 200) => c.json(data, status);
const now = () => new Date().toISOString();
async function sha256(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}
function normalizedEmail(value: string) { return value.trim().toLowerCase(); }
function sessionAge(rememberMe: boolean) { return rememberMe ? 90 * 86400 : 30 * 86400; }
async function sendVerificationEmail(env: Env['Bindings'], email: string, code: string, purpose: 'REGISTER' | 'RESET_PASSWORD') {
  if (!env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL) return false;
  const isReset = purpose === 'RESET_PASSWORD';
  const subject = isReset ? 'SUBHUB 密码重设验证码' : 'SUBHUB 邮箱注册验证码';
  const action = isReset ? '重设密码' : '完成邮箱验证';
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'accept': 'application/json', 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({
      sender: { name: env.BREVO_SENDER_NAME || 'SUBHUB', email: env.BREVO_SENDER_EMAIL },
      to: [{ email }], subject,
      textContent: `您的 SUBHUB ${action}验证码是 ${code}，10 分钟内有效。请勿将验证码告诉他人。`,
      htmlContent: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#26345b"><h2>SUBHUB ${action}</h2><p>您的验证码：</p><p style="font-size:32px;letter-spacing:8px;font-weight:700">${code}</p><p>验证码 10 分钟内有效。请勿将验证码告诉他人。</p></div>`
    })
  });
  if (!response.ok) console.error('Brevo transactional email rejected', response.status);
  return response.ok;
}
function isPublicHttpsEndpoint(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return false;
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.lan')) return false;
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
      const [a, b, c, d] = ipv4.slice(1).map(Number);
      if ([a, b, c, d].some(n => n > 255) || a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return false;
    }
    if (host.includes(':')) return false;
    return true;
  } catch {
    return false;
  }
}
const cookieOptions = { httpOnly: true as const, secure: true, sameSite: 'Lax' as const, path: '/' };

async function passwordHash(password: string, salt: string = crypto.randomUUID()) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 100000, hash: 'SHA-256' }, key, 256);
  return `${salt}:${Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('')}`;
}
async function passwordVerify(password: string, stored: string) {
  const [salt, expected] = stored.split(':'); if (!salt || !expected) return false;
  const actual = await passwordHash(password, salt); return actual === stored;
}
async function userFromSession(c: any, cookieName: string) {
  const token = getCookie(c, cookieName); if (!token) return null;
  try {
    const payload = await verify(token, c.env.AUTH_SECRET, 'HS256');
    if (!payload.sub) return null;
    const user: any = await c.env.DB.prepare('SELECT id, username, email, display_name AS displayName, role, vip, expires_at AS expiresAt, traffic_limit_gb AS trafficLimitGb, traffic_used_gb AS trafficUsedGb, auth_version AS authVersion FROM users WHERE id=?').bind(payload.sub).first();
    if (!user || Number(payload.av ?? 1) !== Number(user.authVersion ?? 1)) return null;
    return user;
  } catch { return null; }
}
async function currentUser(c: any, role?: 'ADMIN' | 'MEMBER') {
  const cookies = role === 'ADMIN' ? ['subhub_admin_session', 'subhub_session']
    : role === 'MEMBER' ? ['subhub_member_session', 'subhub_session']
      : ['subhub_admin_session', 'subhub_member_session', 'subhub_session'];
  for (const cookieName of cookies) {
    const user: any = await userFromSession(c, cookieName);
    if (user && (!role || user.role === role)) return user;
  }
  return null;
}
async function requireUser(c: any) { const u = await currentUser(c, 'MEMBER'); if (!u) throw new Error('UNAUTHORIZED'); return u; }
async function requireAdmin(c: any) { const u: any = await currentUser(c, 'ADMIN'); if (!u) throw new Error('UNAUTHORIZED'); return u; }
const subscriptionNamingSettingsKey = 'subscription_naming';
const safeSingleLine = (maxLength: number) => z.string().trim().min(1).max(maxLength).refine(value => !/[\u0000-\u001f\u007f]/u.test(value));
const subscriptionNamingSettingsSchema = z.object({
  profileTitle: z.string().trim().min(1).max(80).regex(/^[A-Za-z0-9][A-Za-z0-9 ._-]*$/u),
  sourcePrefix: z.string().trim().min(2).max(40).regex(/[|｜]$/u).refine(value => !/[\u0000-\u001f\u007f]/u.test(value)),
  promotionalNames: z.array(safeSingleLine(120)).length(5),
}).strict();
async function readSubscriptionNamingSettings(db: D1Database) {
  const row: any = await db.prepare('SELECT value FROM app_settings WHERE key=?').bind(subscriptionNamingSettingsKey).first();
  if (!row?.value) return DEFAULT_SUBSCRIPTION_NAMING_SETTINGS;
  try { return normalizeSubscriptionNamingSettings(JSON.parse(row.value)); }
  catch { return DEFAULT_SUBSCRIPTION_NAMING_SETTINGS; }
}
function contentDispositionForTitle(title: string) {
  const fallback = title.replace(/[^A-Za-z0-9._ -]/g, '_').replace(/[. ]+$/g, '').slice(0, 80) || 'SUBHUB';
  const encoded = encodeURIComponent(title).replace(/[!'()*]/g, character => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}
app.use('/api/*', async (c, next) => { c.header('Cache-Control', 'no-store'); await next(); });
app.get('/api/health', c => json(c, { ok: true, service: 'subhub-workers', time: now() }));
app.post('/api/auth/login', async c => {
  const parsed = z.object({ email: z.string().trim().min(1).max(254), password: z.string().min(1).max(128), rememberMe: z.boolean().optional().default(true) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return json(c, { error: '请求参数无效' }, 400);
  const loginId = parsed.data.email.trim();
  const canonicalEmail = normalizedEmail(loginId);
  let user: any = await c.env.DB.prepare('SELECT id,username,email,password_hash,role,auth_version AS authVersion FROM users WHERE lower(email)=?').bind(canonicalEmail).first();
  // Keep existing accounts usable until their email has been added; new member accounts always use email.
  if (!user) user = await c.env.DB.prepare('SELECT id,username,email,password_hash,role,auth_version AS authVersion FROM users WHERE username=? AND email IS NULL').bind(loginId).first();
  if (!user || !(await passwordVerify(parsed.data.password, user.password_hash))) return json(c, { error: '邮箱或密码错误' }, 401);
  const age = sessionAge(parsed.data.rememberMe);
  const token = await sign({ sub: user.id, role: user.role, av: Number(user.authVersion || 1), exp: Math.floor(Date.now()/1000) + age }, c.env.AUTH_SECRET);
  const cookieName = user.role === 'ADMIN' ? 'subhub_admin_session' : 'subhub_member_session';
  setCookie(c, cookieName, token, { ...cookieOptions, maxAge: age, secure: new URL(c.req.url).protocol === 'https:' }); return json(c, { role: user.role });
});
app.get('/api/auth/registration', c => json(c, { enabled: true }));
app.post('/api/auth/email-code', async c => {
  const parsed = z.object({ email: z.string().trim().email().max(254), purpose: z.enum(['REGISTER', 'RESET_PASSWORD']) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return json(c, { error: '请输入有效邮箱' }, 400);
  const { purpose } = parsed.data;
  const email = normalizedEmail(parsed.data.email);
  if (!c.env.BREVO_API_KEY || !c.env.BREVO_SENDER_EMAIL) return json(c, { error: '邮箱验证码服务尚未配置，请联系管理员' }, 503);
  const ip = c.req.header('CF-Connecting-IP') || 'unknown';
  const ipHash = await sha256(`${c.env.AUTH_SECRET}:${ip}`);
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const minuteAgo = new Date(Date.now() - 60 * 1000).toISOString();
  const [emailCount, ipCount, recent] = await Promise.all([
    c.env.DB.prepare('SELECT COUNT(*) AS n FROM email_verification_codes WHERE email=? AND purpose=? AND requested_at>=?').bind(email, purpose, hourAgo).first<any>(),
    c.env.DB.prepare('SELECT COUNT(*) AS n FROM email_verification_codes WHERE ip_hash=? AND requested_at>=?').bind(ipHash, hourAgo).first<any>(),
    c.env.DB.prepare('SELECT id FROM email_verification_codes WHERE email=? AND purpose=? AND requested_at>=? LIMIT 1').bind(email, purpose, minuteAgo).first<any>()
  ]);
  if (recent || Number(emailCount?.n || 0) >= 5 || Number(ipCount?.n || 0) >= 20) return json(c, { error: '验证码请求过于频繁，请稍后再试' }, 429);
  const account: any = await c.env.DB.prepare('SELECT id FROM users WHERE lower(email)=?').bind(email).first();
  if (purpose === 'REGISTER' && account) return json(c, { error: '该邮箱已注册，请直接登录或重设密码' }, 409);
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
  const codeId = id();
  const requestedAt = now();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const codeHash = await sha256(`${c.env.AUTH_SECRET}:email-code:${purpose}:${email}:${code}`);
  await c.env.DB.prepare('DELETE FROM email_verification_codes WHERE requested_at<?').bind(hourAgo).run();
  await c.env.DB.prepare('UPDATE email_verification_codes SET consumed_at=? WHERE email=? AND purpose=? AND consumed_at IS NULL').bind(requestedAt, email, purpose).run();
  await c.env.DB.prepare('INSERT INTO email_verification_codes(id,email,purpose,code_hash,ip_hash,requested_at,expires_at) VALUES(?,?,?,?,?,?,?)').bind(codeId, email, purpose, codeHash, ipHash, requestedAt, expiresAt).run();
  // Keep reset responses indistinguishable for unknown accounts, while still counting attempts for rate limiting.
  if (purpose === 'RESET_PASSWORD' && !account) {
    await c.env.DB.prepare('UPDATE email_verification_codes SET consumed_at=? WHERE id=?').bind(requestedAt, codeId).run();
    return json(c, { ok: true, message: '若该邮箱已注册，验证码将发送至该邮箱。' });
  }
  let sent = false;
  try { sent = await sendVerificationEmail(c.env, email, code, purpose); }
  catch { console.error('Brevo transactional email request failed'); }
  if (!sent) {
    await c.env.DB.prepare('UPDATE email_verification_codes SET consumed_at=? WHERE id=? AND consumed_at IS NULL').bind(now(), codeId).run();
    return json(c, { error: '验证码邮件发送失败，请稍后重试' }, 502);
  }
  return json(c, { ok: true, message: '验证码已发送，请查收邮箱。' });
});
async function validEmailCode(db: D1Database, secret: string, email: string, purpose: 'REGISTER' | 'RESET_PASSWORD', code: string) {
  const record: any = await db.prepare('SELECT id,code_hash,expires_at AS expiresAt,attempts FROM email_verification_codes WHERE email=? AND purpose=? AND consumed_at IS NULL ORDER BY requested_at DESC LIMIT 1').bind(email, purpose).first();
  const expected = await sha256(`${secret}:email-code:${purpose}:${email}:${code}`);
  if (!record || Number(record.attempts) >= 5 || new Date(record.expiresAt).getTime() <= Date.now() || record.code_hash !== expected) {
    if (record && Number(record.attempts) < 5) await db.prepare('UPDATE email_verification_codes SET attempts=attempts+1 WHERE id=? AND consumed_at IS NULL AND attempts<5').bind(record.id).run();
    return null;
  }
  return record;
}
app.post('/api/auth/register', async c => {
  const parsed = z.object({ username: z.string().trim().min(3).max(30).regex(/^\S+$/u), email: z.string().trim().email().max(254), code: z.string().regex(/^\d{6}$/), password: z.string().min(10).max(128), rememberMe: z.boolean().optional().default(true) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return json(c, { error: '用户名须为 3–30 个字符且不能含空格，并请检查邮箱、验证码和密码' }, 400);
  const email = normalizedEmail(parsed.data.email);
  const username = parsed.data.username;
  const ip = c.req.header('CF-Connecting-IP') || 'unknown';
  const ipHash = await sha256(`${c.env.AUTH_SECRET}:${ip}`);
  const windowStart = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  await c.env.DB.prepare('DELETE FROM registration_attempts WHERE attempted_at<?').bind(windowStart).run();
  const recent: any = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM registration_attempts WHERE ip_hash=? AND attempted_at>=?').bind(ipHash, windowStart).first();
  if (Number(recent?.n || 0) >= 5) return json(c, { error: '尝试次数过多，请 15 分钟后再试' }, 429);
  await c.env.DB.prepare('INSERT INTO registration_attempts(ip_hash,attempted_at) VALUES(?,?)').bind(ipHash, now()).run();
  const existing: any = await c.env.DB.prepare('SELECT id FROM users WHERE lower(email)=?').bind(email).first();
  if (existing) return json(c, { error: '该邮箱已注册，请直接登录或重设密码' }, 409);
  const existingUsername: any = await c.env.DB.prepare('SELECT id FROM users WHERE username=?').bind(username).first();
  if (existingUsername) return json(c, { error: '该用户名已被使用，请换一个用户名' }, 409);
  const challenge = await validEmailCode(c.env.DB, c.env.AUTH_SECRET, email, 'REGISTER', parsed.data.code);
  if (!challenge) return json(c, { error: '验证码无效或已过期，请重新获取' }, 400);
  const claimToken = id();
  const claimedAt = now();
  const hashedPassword = await passwordHash(parsed.data.password);
  const uid = id();
  const displayName = username;
  try {
    const results: any[] = await c.env.DB.batch([
      c.env.DB.prepare('UPDATE email_verification_codes SET consumed_at=?,consume_token=? WHERE id=? AND consumed_at IS NULL AND expires_at>? AND attempts<5').bind(claimedAt, claimToken, challenge.id, claimedAt),
      c.env.DB.prepare("INSERT INTO users(id,username,email,password_hash,display_name,role,vip,auth_version) SELECT ?,?,?,?,?, 'MEMBER',0,1 WHERE EXISTS(SELECT 1 FROM email_verification_codes WHERE id=? AND email=? AND purpose='REGISTER' AND consume_token=?)").bind(uid, username, email, hashedPassword, displayName, challenge.id, email, claimToken),
      ...subscriptionProtocols.map(protocol => c.env.DB.prepare('INSERT INTO subscriptions(id,user_id,protocol,token) SELECT ?,id,?,? FROM users WHERE id=?').bind(id(), protocol, newSubscriptionToken(), uid)),
    ]);
    if (Number(results[0]?.meta?.changes || 0) !== 1 || Number(results[1]?.meta?.changes || 0) !== 1) return json(c, { error: '验证码无效或已过期，请重新获取' }, 400);
  } catch (error) {
    console.error('Email registration failed', error);
    return json(c, { error: '注册失败，请检查用户名或邮箱是否已使用后重试' }, 400);
  }
  const age = sessionAge(parsed.data.rememberMe);
  const token = await sign({ sub: uid, role: 'MEMBER', av: 1, exp: Math.floor(Date.now()/1000) + age }, c.env.AUTH_SECRET);
  setCookie(c, 'subhub_member_session', token, { ...cookieOptions, maxAge: age, secure: new URL(c.req.url).protocol === 'https:' });
  return json(c, { ok: true, role: 'MEMBER' }, 201);
});
app.post('/api/auth/reset-password', async c => {
  const parsed = z.object({ email: z.string().trim().email().max(254), code: z.string().regex(/^\d{6}$/), password: z.string().min(10).max(128) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return json(c, { error: '请检查邮箱、6 位验证码和新密码（10–128 位）' }, 400);
  const email = normalizedEmail(parsed.data.email);
  const challenge = await validEmailCode(c.env.DB, c.env.AUTH_SECRET, email, 'RESET_PASSWORD', parsed.data.code);
  if (!challenge) return json(c, { error: '验证码无效或已过期，请重新获取' }, 400);
  const claimToken = id();
  const claimedAt = now();
  const hashedPassword = await passwordHash(parsed.data.password);
  const results: any[] = await c.env.DB.batch([
    c.env.DB.prepare('UPDATE email_verification_codes SET consumed_at=?,consume_token=? WHERE id=? AND consumed_at IS NULL AND expires_at>? AND attempts<5').bind(claimedAt, claimToken, challenge.id, claimedAt),
    c.env.DB.prepare("UPDATE users SET password_hash=?,auth_version=auth_version+1,updated_at=? WHERE lower(email)=? AND EXISTS(SELECT 1 FROM email_verification_codes WHERE id=? AND purpose='RESET_PASSWORD' AND consume_token=?)").bind(hashedPassword, claimedAt, email, challenge.id, claimToken),
  ]);
  if (Number(results[0]?.meta?.changes || 0) !== 1 || Number(results[1]?.meta?.changes || 0) !== 1) return json(c, { error: '无法重设密码，请重新获取验证码' }, 400);
  return json(c, { ok: true });
});
app.post('/api/auth/logout', async c => {
  const parsed = z.object({ role: z.enum(['ADMIN', 'MEMBER']) }).safeParse(await c.req.json().catch(() => null));
  const secure = new URL(c.req.url).protocol === 'https:';
  const options = { path: '/', secure };
  if (!parsed.success) {
    deleteCookie(c, 'subhub_admin_session', options);
    deleteCookie(c, 'subhub_member_session', options);
    deleteCookie(c, 'subhub_session', options);
    return json(c, { ok: true });
  }
  const role = parsed.data.role;
  deleteCookie(c, role === 'ADMIN' ? 'subhub_admin_session' : 'subhub_member_session', options);
  const legacyUser: any = await userFromSession(c, 'subhub_session');
  if (legacyUser?.role === role) deleteCookie(c, 'subhub_session', options);
  return json(c, { ok: true });
});
app.get('/api/auth/me', async c => { const u = await currentUser(c); return u ? json(c, { user: u }) : json(c, { user: null }, 401); });
app.get('/api/admin/subscription-naming', async c => {
  try {
    await requireAdmin(c);
    return json(c, { settings: await readSubscriptionNamingSettings(c.env.DB) });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return json(c, { error: '请先登录管理员账号' }, 401);
    console.error('Read subscription naming settings failed', error);
    return json(c, { error: '读取订阅规则失败' }, 500);
  }
});
app.put('/api/admin/subscription-naming', async c => {
  try {
    await requireAdmin(c);
    const parsed = subscriptionNamingSettingsSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return json(c, { error: '请检查配置名、节点前缀和五条备注；节点前缀须以 | 或 ｜ 结尾' }, 400);
    const settings = normalizeSubscriptionNamingSettings(parsed.data);
    await c.env.DB.prepare(`
      INSERT INTO app_settings(key,value,updated_at) VALUES(?,?,?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at
    `).bind(subscriptionNamingSettingsKey, JSON.stringify(settings), now()).run();
    return json(c, { settings });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return json(c, { error: '请先登录管理员账号' }, 401);
    console.error('Save subscription naming settings failed', error);
    return json(c, { error: '保存订阅规则失败' }, 500);
  }
});
app.get('/api/admin/overview', async c => { try { const a: any = await requireAdmin(c);
  const [members, upstreams, announcements] = await Promise.all([
    c.env.DB.prepare("SELECT COUNT(*) n FROM users WHERE role='MEMBER'").first(),
    c.env.DB.prepare('SELECT id,name,endpoint,status FROM upstreams').all(),
    c.env.DB.prepare('SELECT id,title,content,published FROM announcements ORDER BY created_at DESC').all()
  ]);
  return json(c, { admin:a.displayName, stats:{members:(members as any)?.n||0,upstreams:upstreams.results.length}, upstreams:upstreams.results, announcements:announcements.results });
 } catch { return json(c,{error:'无权限' },403); } });
app.get('/api/admin/members', async c => { try { await requireAdmin(c); const r=await c.env.DB.prepare("SELECT id,username,display_name AS displayName,vip,expires_at AS expiresAt,traffic_limit_gb AS trafficLimitGb,traffic_used_gb AS trafficUsedGb FROM users WHERE role='MEMBER' ORDER BY created_at DESC").all(); return json(c,{members:r.results}); } catch { return json(c,{error:'无权限'},403); } });
app.get('/api/admin/registration', async c => {
  try {
    await requireAdmin(c);
    const codes: any = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM registration_invites WHERE used_at IS NULL AND expires_at>?').bind(now()).first();
    return json(c, { enabled: true, activeCodes: Number(codes?.n || 0) });
  } catch { return json(c, { error: '无权限' }, 403); }
});
app.get('/api/admin/registration/codes', async c => {
  try {
    await requireAdmin(c);
  } catch { return json(c, { error: '无权限' }, 403); }
  try {
    const pageSize = 50;
    const requestedPage = Number.parseInt(c.req.query('page') || '1', 10);
    const page = Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1;
    const nowValue = now();
    const total: any = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM registration_invites').first();
    const result: any = await c.env.DB.prepare(`
      SELECT SUBSTR(ri.code_hash, -12) AS codeTag,
        ri.expires_at AS expiresAt, ri.created_at AS createdAt,
        ri.used_at AS usedAt, ri.duration_days AS durationDays,
        creator.username AS createdBy, used.username AS usedBy,
        CASE WHEN ri.used_at IS NOT NULL THEN 'used'
             WHEN ri.expires_at <= ? THEN 'expired'
             ELSE 'generated' END AS status
      FROM registration_invites ri
      LEFT JOIN users creator ON creator.id = ri.created_by
      LEFT JOIN users used ON used.id = ri.used_by
      ORDER BY ri.created_at DESC, ri.code_hash DESC
      LIMIT ? OFFSET ?
    `).bind(nowValue, pageSize, (page - 1) * pageSize).all();
    return json(c, { codes: result.results, total: Number(total?.n || 0), page, pageSize });
  } catch { return json(c, { error: '读取授权码列表失败' }, 500); }
});
app.post('/api/admin/registration/codes', async c => {
  try {
    const admin: any = await requireAdmin(c);
    const parsed = z.object({ durationDays: z.number().int().min(1).max(3650) }).safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return json(c, { error: 'VIP 天数须为 1–3650 的整数' }, 400);
    const bytes = crypto.getRandomValues(new Uint8Array(12));
    const code = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();
    await c.env.DB.prepare('INSERT INTO registration_invites(code_hash,expires_at,created_by,duration_days) VALUES(?,?,?,?)').bind(await sha256(code), expiresAt, admin.id, parsed.data.durationDays).run();
    return json(c, { code, expiresAt, durationDays: parsed.data.durationDays }, 201);
  } catch { return json(c, { error: '生成授权码失败' }, 400); }
});
app.post('/api/admin/members', async c => {
  try {
    await requireAdmin(c);
    const b = z.object({ username: z.string().min(3), password: z.string().min(8), displayName: z.string().min(1) }).parse(await c.req.json());
    const uid = id();
    const statements = [
      c.env.DB.prepare('INSERT INTO users(id,username,password_hash,display_name,role) VALUES(?,?,?,?,?)').bind(uid, b.username, await passwordHash(b.password), b.displayName, 'MEMBER'),
      ...subscriptionProtocols.map(protocol => c.env.DB.prepare('INSERT INTO subscriptions(id,user_id,protocol,token) VALUES(?,?,?,?)').bind(id(), uid, protocol, newSubscriptionToken())),
    ];
    await c.env.DB.batch(statements);
    return json(c, { id: uid });
  } catch {
    return json(c, { error: '创建失败，请检查用户名是否重复及密码长度' }, 400);
  }
});
app.patch('/api/admin/members/:id', async c => { try { await requireAdmin(c); const b=z.object({days:z.number().int().min(1).max(3650),vip:z.boolean().optional()}).parse(await c.req.json()); const u:any=await c.env.DB.prepare('SELECT expires_at FROM users WHERE id=?').bind(c.req.param('id')).first(); if(!u) return json(c,{error:'会员不存在'},404); const base=u.expires_at && new Date(u.expires_at)>new Date()?new Date(u.expires_at):new Date(); const expiresAt=new Date(base.getTime()+b.days*86400000).toISOString(); await c.env.DB.prepare('UPDATE users SET expires_at=?,vip=?,updated_at=? WHERE id=?').bind(expiresAt,b.vip===false?0:1,now(),c.req.param('id')).run(); return json(c,{ok:true,expiresAt}); } catch { return json(c,{error:'续期失败'},400); } });
app.post('/api/admin/upstreams', async c => {
  try {
    await requireAdmin(c);
    const parsed = z.object({ name: z.string().trim().min(1).max(100), endpoint: z.string().url() }).safeParse(await c.req.json());
    if (!parsed.success || !isPublicHttpsEndpoint(parsed.data.endpoint)) return json(c, { error: '上游地址必须是有效的公网 HTTPS 地址' }, 400);
    const uid = id();
    await c.env.DB.prepare('INSERT INTO upstreams(id,name,endpoint) VALUES(?,?,?)').bind(uid, parsed.data.name, parsed.data.endpoint).run();
    return json(c, { id: uid, ...parsed.data, status: '正常' });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return json(c, { error: '请先登录' }, 401);
    if (error instanceof Error && error.message === 'FORBIDDEN') return json(c, { error: '无权限' }, 403);
    return json(c, { error: '添加上游失败' }, 400);
  }
});
app.patch('/api/admin/upstreams/:id', async c => {
  try {
    await requireAdmin(c);
    const parsed = z.object({ name: z.string().trim().min(1).max(100), endpoint: z.string().url() }).safeParse(await c.req.json());
    if (!parsed.success) return json(c, { error: '名称或 API 地址无效' }, 400);
    if (!isPublicHttpsEndpoint(parsed.data.endpoint)) return json(c, { error: '上游地址必须是有效的公网 HTTPS 地址' }, 400);
    const existing: any = await c.env.DB.prepare('SELECT id,status FROM upstreams WHERE id=?').bind(c.req.param('id')).first();
    if (!existing) return json(c, { error: '上游不存在' }, 404);
    await c.env.DB.prepare('UPDATE upstreams SET name=?,endpoint=? WHERE id=?').bind(parsed.data.name, parsed.data.endpoint, c.req.param('id')).run();
    return json(c, { id: existing.id, ...parsed.data, status: existing.status });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return json(c, { error: '请先登录' }, 401);
    if (error instanceof Error && error.message === 'FORBIDDEN') return json(c, { error: '无权限' }, 403);
    return json(c, { error: '更新上游失败' }, 400);
  }
});
app.delete('/api/admin/upstreams/:id', async c => {
  try {
    await requireAdmin(c);
    const existing = await c.env.DB.prepare('SELECT id FROM upstreams WHERE id=?').bind(c.req.param('id')).first();
    if (!existing) return json(c, { error: '上游不存在' }, 404);
    await c.env.DB.prepare('DELETE FROM upstreams WHERE id=?').bind(c.req.param('id')).run();
    return json(c, { ok: true });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return json(c, { error: '请先登录' }, 401);
    if (error instanceof Error && error.message === 'FORBIDDEN') return json(c, { error: '无权限' }, 403);
    return json(c, { error: '删除上游失败' }, 400);
  }
});
const announcementSchema = z.object({ title: z.string().trim().optional(), content: z.string().trim().min(1) });
async function requireAnnouncementAdmin(c: any) {
  try {
    return await requireAdmin(c);
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED' && await currentUser(c)) throw new Error('FORBIDDEN');
    throw error;
  }
}
function announcementError(c: any, error: unknown, message: string) {
  if (error instanceof Error && error.message === 'UNAUTHORIZED') return json(c, { error: '请先登录' }, 401);
  if (error instanceof Error && error.message === 'FORBIDDEN') return json(c, { error: '无权限' }, 403);
  console.error(message, error);
  return json(c, { error: message }, 500);
}
app.post('/api/admin/announcements', async c => {
  try {
    await requireAnnouncementAdmin(c);
    const parsed = announcementSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return json(c, { error: '标题须为文本，正文不能为空' }, 400);
    const aid = id();
    const title = parsed.data.title ?? '';
    const content = parsed.data.content;
    await c.env.DB.prepare('INSERT INTO announcements(id,title,content) VALUES(?,?,?)').bind(aid, title, content).run();
    return json(c, { id: aid, title, content, published: true });
  } catch (error) {
    return announcementError(c, error, '发布公告失败');
  }
});
app.patch('/api/admin/announcements/:id', async c => {
  try {
    await requireAnnouncementAdmin(c);
    const aid = c.req.param('id');
    const existing = await c.env.DB.prepare('SELECT id,title,content,published FROM announcements WHERE id=?').bind(aid).first();
    if (!existing) return json(c, { error: '公告不存在' }, 404);
    const parsed = announcementSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return json(c, { error: '标题须为文本，正文不能为空' }, 400);
    const title = parsed.data.title ?? existing.title;
    const content = parsed.data.content;
    const result: any = await c.env.DB.prepare('UPDATE announcements SET title=?,content=? WHERE id=?').bind(title, content, aid).run();
    if (result?.meta?.changes === 0) return json(c, { error: '公告不存在' }, 404);
    return json(c, { id: existing.id, title, content, published: existing.published });
  } catch (error) {
    return announcementError(c, error, '更新公告失败');
  }
});
app.delete('/api/admin/announcements/:id', async c => {
  try {
    await requireAnnouncementAdmin(c);
    const result: any = await c.env.DB.prepare('DELETE FROM announcements WHERE id=?').bind(c.req.param('id')).run();
    if (result?.meta?.changes === 0) return json(c, { error: '公告不存在' }, 404);
    return json(c, { ok: true });
  } catch (error) {
    return announcementError(c, error, '删除公告失败');
  }
});
app.get('/api/member/data', async c => {
  try {
    const u: any = await requireUser(c);
    const existing: any = await c.env.DB.prepare('SELECT protocol FROM subscriptions WHERE user_id=?').bind(u.id).all();
    const present = new Set(existing.results.map((row: any) => row.protocol));
    const missing = subscriptionProtocols.filter(protocol => !present.has(protocol));
    if (missing.length) {
      await c.env.DB.batch(missing.map(protocol => c.env.DB.prepare('INSERT OR IGNORE INTO subscriptions(id,user_id,protocol,token) VALUES(?,?,?,?)').bind(id(), u.id, protocol, newSubscriptionToken())));
    }
    const [subs, ann] = await Promise.all([
      c.env.DB.prepare('SELECT id,protocol,token FROM subscriptions WHERE user_id=? AND enabled=1 ORDER BY created_at').bind(u.id).all(),
      c.env.DB.prepare('SELECT id,title,content FROM announcements WHERE published=1 ORDER BY created_at DESC LIMIT 3').all(),
    ]);
    return json(c, { user: u, subscriptions: subs.results, announcements: ann.results });
  } catch {
    return json(c, { error: '未登录' }, 401);
  }
});
app.post('/api/member/activate-authorization', async c => {
  try {
    const user: any = await requireUser(c);
    const parsed = z.object({ authorizationCode: z.string().trim().min(12).max(80) }).safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return json(c, { error: '请输入有效授权码' }, 400);
    const codeHash = await sha256(parsed.data.authorizationCode.toUpperCase());
    const checkedAt = now();
    const invite: any = await c.env.DB.prepare('SELECT duration_days AS durationDays FROM registration_invites WHERE code_hash=? AND used_at IS NULL AND expires_at>?').bind(codeHash, checkedAt).first();
    if (!invite) return json(c, { error: '授权码无效、已使用或已过期' }, 400);
    const existing: any = await c.env.DB.prepare('SELECT expires_at AS expiresAt FROM users WHERE id=?').bind(user.id).first();
    const previousExpiry = existing?.expiresAt ? new Date(existing.expiresAt) : null;
    const startsAt = previousExpiry && previousExpiry.getTime() > Date.now() ? previousExpiry : new Date();
    const expiresAt = new Date(startsAt.getTime() + Number(invite.durationDays) * 86400000).toISOString();
    const claimToken = id();
    const results: any[] = await c.env.DB.batch([
      c.env.DB.prepare('UPDATE registration_invites SET used_at=?,used_by=?,used_token=? WHERE code_hash=? AND used_at IS NULL AND expires_at>?').bind(checkedAt, user.id, claimToken, codeHash, checkedAt),
      c.env.DB.prepare('UPDATE users SET vip=1,expires_at=?,updated_at=? WHERE id=? AND EXISTS(SELECT 1 FROM registration_invites WHERE code_hash=? AND used_token=? AND used_by=?)').bind(expiresAt, checkedAt, user.id, codeHash, claimToken, user.id),
    ]);
    if (Number(results[0]?.meta?.changes || 0) !== 1 || Number(results[1]?.meta?.changes || 0) !== 1) return json(c, { error: '授权码已被使用，请重新检查' }, 400);
    return json(c, { ok: true, expiresAt });
  } catch { return json(c, { error: '激活失败，请先登录并检查授权码' }, 400); }
});
app.post('/api/member/change-password', async c => {
  try {
    const user: any = await requireUser(c);
    const parsed = z.object({ currentPassword: z.string().min(1).max(128), newPassword: z.string().min(10).max(128) }).safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return json(c, { error: '请输入当前密码和 10–128 位新密码' }, 400);
    const account: any = await c.env.DB.prepare('SELECT password_hash AS passwordHash, auth_version AS authVersion FROM users WHERE id=? AND role=?').bind(user.id, 'MEMBER').first();
    if (!account || !(await passwordVerify(parsed.data.currentPassword, account.passwordHash))) return json(c, { error: '当前密码不正确' }, 400);
    if (await passwordVerify(parsed.data.newPassword, account.passwordHash)) return json(c, { error: '新密码不能与当前密码相同' }, 400);

    const nowSeconds = Math.floor(Date.now() / 1000);
    let session: any = null;
    for (const cookieName of ['subhub_member_session', 'subhub_session']) {
      const token = getCookie(c, cookieName);
      if (!token) continue;
      try {
        const payload: any = await verify(token, c.env.AUTH_SECRET, 'HS256');
        if (payload.sub === user.id && payload.role === 'MEMBER' && Number(payload.exp || 0) > nowSeconds) { session = payload; break; }
      } catch { /* Try the next supported member-session cookie. */ }
    }
    if (!session) return json(c, { error: '登录状态已失效，请重新登录' }, 401);

    const nextAuthVersion = Number(account.authVersion ?? 1) + 1;
    const hashedPassword = await passwordHash(parsed.data.newPassword);
    const result: any = await c.env.DB.prepare('UPDATE users SET password_hash=?,auth_version=?,updated_at=? WHERE id=? AND role=? AND password_hash=?').bind(hashedPassword, nextAuthVersion, now(), user.id, 'MEMBER', account.passwordHash).run();
    if (Number(result?.meta?.changes || 0) !== 1) return json(c, { error: '账户信息已变化，请重新登录后再试' }, 409);

    const expiresAt = Number(session.exp);
    const remaining = Math.max(1, expiresAt - nowSeconds);
    const renewedSession = await sign({ sub: user.id, role: 'MEMBER', av: nextAuthVersion, exp: expiresAt }, c.env.AUTH_SECRET);
    setCookie(c, 'subhub_member_session', renewedSession, { ...cookieOptions, maxAge: remaining, secure: new URL(c.req.url).protocol === 'https:' });
    return json(c, { ok: true });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return json(c, { error: '请先登录' }, 401);
    console.error('Member password change failed', error);
    return json(c, { error: '修改密码失败，请稍后重试' }, 500);
  }
});
app.patch('/api/member/profile', async c => { try { const u:any=await requireUser(c); const {displayName}=z.object({displayName:z.string().min(1).max(30)}).parse(await c.req.json()); await c.env.DB.prepare('UPDATE users SET display_name=?,updated_at=? WHERE id=?').bind(displayName,now(),u.id).run(); return json(c,{ok:true}); } catch { return json(c,{error:'更新失败'},400); } });
app.post('/api/member/reset', async c => { try { const u:any=await requireUser(c); const stmts=[c.env.DB.prepare('DELETE FROM subscriptions WHERE user_id=?').bind(u.id),...subscriptionProtocols.map(protocol=>c.env.DB.prepare('INSERT INTO subscriptions(id,user_id,protocol,token) VALUES(?,?,?,?)').bind(id(),u.id,protocol,newSubscriptionToken()))]; await c.env.DB.batch(stmts); return json(c,{ok:true}); } catch { return json(c,{error:'重置失败'},400); } });
app.get('/api/sub/:token', async c => {
  const subscription: any = await c.env.DB.prepare('SELECT s.protocol,s.enabled,u.vip,u.expires_at AS expiresAt FROM subscriptions s JOIN users u ON u.id=s.user_id WHERE s.token=?').bind(c.req.param('token')).first();
  if (!subscription || !subscription.enabled || !subscription.vip || (subscription.expiresAt && new Date(subscription.expiresAt) < new Date())) return c.text('Subscription unavailable', 404);

  const upstream: any = await c.env.DB.prepare("SELECT endpoint FROM upstreams WHERE status='正常' ORDER BY created_at ASC, id ASC LIMIT 1").first();
  if (!upstream) return c.text('No subscription upstream is configured', 503);
  if (!isPublicHttpsEndpoint(upstream.endpoint)) return c.text('Configured upstream must use public HTTPS', 502);

  const target = new URL(upstream.endpoint);
  const formatTarget = upstreamTargets[subscription.protocol] || 'mixed';
  target.searchParams.set('target', formatTarget);
  const requestHeaders = new Headers();
  requestHeaders.set('user-agent', upstreamUserAgents[subscription.protocol] || 'v2rayNG');
  const accept = c.req.header('accept');
  if (accept) requestHeaders.set('accept', accept);

  try {
    const response = await fetch(target.toString(), { headers: requestHeaders, signal: AbortSignal.timeout(12000) });
    if (!response.ok || (response.url && new URL(response.url).protocol !== 'https:')) return c.text('Upstream subscription is unavailable', 502);
    const length = Number(response.headers.get('content-length') || 0);
    if (length > 2 * 1024 * 1024) return c.text('Upstream subscription response is too large', 502);
    const upstreamBody = await response.text();
    if (new TextEncoder().encode(upstreamBody).byteLength > 2 * 1024 * 1024) return c.text('Upstream subscription response is too large', 502);
    const namingSettings = await readSubscriptionNamingSettings(c.env.DB);
    const rewrittenBody = applySourceRemarks(subscription.protocol, upstreamBody, namingSettings);
    const headers = new Headers({
      'Content-Type': response.headers.get('content-type') || 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': contentDispositionForTitle(namingSettings.profileTitle),
      'Profile-Title': namingSettings.profileTitle,
    });
    for (const name of ['profile-update-interval', 'subscription-userinfo']) {
      const value = response.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(rewrittenBody, { status: 200, headers });
  } catch {
    return c.text('Upstream subscription is unavailable', 502);
  }
});
app.notFound(c => c.env.ASSETS.fetch(c.req.raw));
app.onError((err,c)=>{ console.error(err); return json(c,{error:'服务器内部错误'},500); });
export default app;
