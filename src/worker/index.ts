import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { sign, verify } from 'hono/jwt';
import { z } from 'zod';

type D1Statement = { bind(...values: unknown[]): D1Statement; first<T = any>(): Promise<T | null>; all<T = any>(): Promise<{ results: T[] }>; run(): Promise<unknown> };
type D1Database = { prepare(sql: string): D1Statement; batch(statements: D1Statement[]): Promise<unknown[]> };
type AssetFetcher = { fetch(request: Request): Promise<Response> };
type Env = { Bindings: { DB: D1Database; ASSETS: AssetFetcher; AUTH_SECRET: string } };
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
async function registrationEnabled(db: D1Database) {
  const setting: any = await db.prepare("SELECT value FROM app_settings WHERE key='registration_enabled'").first();
  return setting?.value === '1';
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
const cookieOptions = { httpOnly: true as const, secure: true, sameSite: 'Lax' as const, path: '/', maxAge: 604800 };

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
    return await c.env.DB.prepare('SELECT id, username, display_name AS displayName, role, vip, expires_at AS expiresAt, traffic_limit_gb AS trafficLimitGb, traffic_used_gb AS trafficUsedGb FROM users WHERE id=?').bind(payload.sub).first();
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
app.use('/api/*', async (c, next) => { c.header('Cache-Control', 'no-store'); await next(); });
app.get('/api/health', c => json(c, { ok: true, service: 'subhub-workers', time: now() }));
app.post('/api/auth/login', async c => {
  const parsed = z.object({ username: z.string().min(1), password: z.string().min(1) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return json(c, { error: '请求参数无效' }, 400);
  const user: any = await c.env.DB.prepare('SELECT id,username,password_hash,role FROM users WHERE username=?').bind(parsed.data.username).first();
  if (!user || !(await passwordVerify(parsed.data.password, user.password_hash))) return json(c, { error: '用户名或密码错误' }, 401);
  const token = await sign({ sub: user.id, role: user.role, exp: Math.floor(Date.now()/1000) + 604800 }, c.env.AUTH_SECRET);
  const cookieName = user.role === 'ADMIN' ? 'subhub_admin_session' : 'subhub_member_session';
  setCookie(c, cookieName, token, { ...cookieOptions, secure: new URL(c.req.url).protocol === 'https:' }); return json(c, { role: user.role });
});
app.get('/api/auth/registration', async c => json(c, { enabled: await registrationEnabled(c.env.DB) }));
app.post('/api/auth/register', async c => {
  if (!(await registrationEnabled(c.env.DB))) return json(c, { error: '当前暂未开放注册' }, 403);
  const ip = c.req.header('CF-Connecting-IP') || 'unknown';
  const ipHash = await sha256(`${c.env.AUTH_SECRET}:${ip}`);
  const windowStart = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  await c.env.DB.prepare('DELETE FROM registration_attempts WHERE attempted_at < ?').bind(windowStart).run();
  const recent: any = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM registration_attempts WHERE ip_hash=? AND attempted_at>=?').bind(ipHash, windowStart).first();
  if (Number(recent?.n || 0) >= 5) return json(c, { error: '尝试次数过多，请 15 分钟后再试' }, 429);
  await c.env.DB.prepare('INSERT INTO registration_attempts(ip_hash,attempted_at) VALUES(?,?)').bind(ipHash, now()).run();

  const parsed = z.object({
    authorizationCode: z.string().trim().min(12).max(80),
    username: z.string().trim().min(3).max(32).regex(/^[a-zA-Z0-9_.-]+$/),
    displayName: z.string().trim().max(30).optional().default(''),
    password: z.string().min(10).max(128),
    website: z.string().max(0).optional().default(''),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return json(c, { error: '请检查注册信息：用户名须为 3–32 位字母、数字或 ._-，密码至少 10 位' }, 400);
  if (parsed.data.website) return json(c, { error: '注册失败，请稍后重试' }, 400);

  const codeHash = await sha256(parsed.data.authorizationCode.toUpperCase());
  const checkedAt = now();
  const authorization: any = await c.env.DB.prepare('SELECT duration_days AS durationDays FROM registration_invites WHERE code_hash=? AND used_at IS NULL AND expires_at>?').bind(codeHash, checkedAt).first();
  if (!authorization) return json(c, { error: '授权码无效、已使用或已过期' }, 400);
  const hashedPassword = await passwordHash(parsed.data.password);
  const createdAt = now();
  const expiresAt = new Date(new Date(createdAt).getTime() + Number(authorization.durationDays) * 86400000).toISOString();
  const uid = id();
  const username = parsed.data.username.toLowerCase();
  const displayName = parsed.data.displayName || username;
  try {
    const results: any[] = await c.env.DB.batch([
      c.env.DB.prepare('UPDATE registration_invites SET used_at=?,used_by=? WHERE code_hash=? AND used_at IS NULL AND expires_at>?').bind(createdAt, uid, codeHash, createdAt),
      c.env.DB.prepare("INSERT INTO users(id,username,password_hash,display_name,role,vip,expires_at) SELECT ?,?,?,?,'MEMBER',1,? WHERE EXISTS(SELECT 1 FROM registration_invites WHERE code_hash=? AND used_at=? AND used_by=?)").bind(uid, username, hashedPassword, displayName, expiresAt, codeHash, createdAt, uid),
      ...subscriptionProtocols.map(protocol => c.env.DB.prepare('INSERT INTO subscriptions(id,user_id,protocol,token) SELECT ?,id,?,? FROM users WHERE id=?').bind(id(), protocol, newSubscriptionToken(), uid)),
    ]);
    if (Number(results[0]?.meta?.changes || 0) !== 1 || Number(results[1]?.meta?.changes || 0) !== 1) {
      return json(c, { error: '授权码无效、已使用或已过期' }, 400);
    }
  } catch (error) {
    console.error('Registration transaction failed', error);
    return json(c, { error: '注册失败，用户名可能已被使用' }, 400);
  }
  const token = await sign({ sub: uid, role: 'MEMBER', exp: Math.floor(Date.now()/1000) + 604800 }, c.env.AUTH_SECRET);
  setCookie(c, 'subhub_member_session', token, { ...cookieOptions, secure: new URL(c.req.url).protocol === 'https:' });
  return json(c, { ok: true, role: 'MEMBER' }, 201);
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
    const setting: any = await c.env.DB.prepare("SELECT value FROM app_settings WHERE key='registration_enabled'").first();
    const codes: any = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM registration_invites WHERE used_at IS NULL AND expires_at>?').bind(now()).first();
    return json(c, { enabled: setting?.value === '1', activeCodes: Number(codes?.n || 0) });
  } catch { return json(c, { error: '无权限' }, 403); }
});
app.get('/api/admin/registration/codes', async c => {
  try {
    await requireAdmin(c);
  } catch { return json(c, { error: '无权限' }, 403); }
  try {
    const requestedPageSize = Number.parseInt(c.req.query('pageSize') || '50', 10);
    const pageSize = Number.isFinite(requestedPageSize) ? Math.min(100, Math.max(10, requestedPageSize)) : 50;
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
app.patch('/api/admin/registration', async c => {
  try {
    await requireAdmin(c);
    const parsed = z.object({ enabled: z.boolean() }).safeParse(await c.req.json());
    if (!parsed.success) return json(c, { error: '设置无效' }, 400);
    await c.env.DB.prepare("INSERT INTO app_settings(key,value,updated_at) VALUES('registration_enabled',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").bind(parsed.data.enabled ? '1' : '0', now()).run();
    return json(c, { enabled: parsed.data.enabled });
  } catch { return json(c, { error: '更新注册设置失败' }, 400); }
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
app.post('/api/admin/announcements', async c => { try { await requireAdmin(c); const b=z.object({title:z.string().min(1),content:z.string().min(1)}).parse(await c.req.json()); const aid=id(); await c.env.DB.prepare('INSERT INTO announcements(id,title,content) VALUES(?,?,?)').bind(aid,b.title,b.content).run(); return json(c,{id:aid,...b,published:true}); } catch { return json(c,{error:'发布失败'},400); } });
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
    const headers = new Headers({
      'Content-Type': response.headers.get('content-type') || 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    for (const name of ['profile-update-interval', 'subscription-userinfo', 'content-disposition']) {
      const value = response.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(response.body, { status: 200, headers });
  } catch {
    return c.text('Upstream subscription is unavailable', 502);
  }
});
app.notFound(c => c.env.ASSETS.fetch(c.req.raw));
app.onError((err,c)=>{ console.error(err); return json(c,{error:'服务器内部错误'},500); });
export default app;
