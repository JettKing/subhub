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
async function currentUser(c: any) {
  const token = getCookie(c, 'subhub_session'); if (!token) return null;
  try { const payload = await verify(token, c.env.AUTH_SECRET, 'HS256'); if (!payload.sub) return null;
    return await c.env.DB.prepare('SELECT id, username, display_name AS displayName, role, vip, expires_at AS expiresAt, traffic_limit_gb AS trafficLimitGb, traffic_used_gb AS trafficUsedGb FROM users WHERE id=?').bind(payload.sub).first();
  } catch { return null; }
}
async function requireUser(c: any) { const u = await currentUser(c); if (!u) throw new Error('UNAUTHORIZED'); return u; }
async function requireAdmin(c: any) { const u: any = await requireUser(c); if (u.role !== 'ADMIN') throw new Error('FORBIDDEN'); return u; }
app.use('/api/*', async (c, next) => { c.header('Cache-Control', 'no-store'); await next(); });
app.get('/api/health', c => json(c, { ok: true, service: 'subhub-workers', time: now() }));
app.post('/api/auth/login', async c => {
  const parsed = z.object({ username: z.string().min(1), password: z.string().min(1) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return json(c, { error: '请求参数无效' }, 400);
  const user: any = await c.env.DB.prepare('SELECT id,username,password_hash,role FROM users WHERE username=?').bind(parsed.data.username).first();
  if (!user || !(await passwordVerify(parsed.data.password, user.password_hash))) return json(c, { error: '用户名或密码错误' }, 401);
  const token = await sign({ sub: user.id, role: user.role, exp: Math.floor(Date.now()/1000) + 604800 }, c.env.AUTH_SECRET);
  setCookie(c, 'subhub_session', token, { ...cookieOptions, secure: new URL(c.req.url).protocol === 'https:' }); return json(c, { role: user.role });
});
app.post('/api/auth/logout', c => { deleteCookie(c, 'subhub_session', { path: '/' }); return json(c, { ok: true }); });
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
  const token = c.req.param('token').replace(/\.(?:yaml|yml|json|conf|txt)$/i, '');
  const subscription: any = await c.env.DB.prepare('SELECT s.protocol,s.enabled,u.vip,u.expires_at AS expiresAt FROM subscriptions s JOIN users u ON u.id=s.user_id WHERE s.token=?').bind(token).first();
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

  let response: Response | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      response = await fetch(target.toString(), { headers: requestHeaders, signal: AbortSignal.timeout(20000) });
      if (response.ok) break;
    } catch {
      if (attempt === 1) return c.text('Upstream subscription is unavailable', 502);
    }
  }
  if (!response?.ok || (response.url && new URL(response.url).protocol !== 'https:')) return c.text('Upstream subscription is unavailable', 502);
  const length = Number(response.headers.get('content-length') || 0);
  if (length > 2 * 1024 * 1024) return c.text('Upstream subscription response is too large', 502);
  const headers = new Headers({
    'Content-Type': response.headers.get('content-type') || 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  for (const name of ['profile-update-interval', 'subscription-userinfo']) {
    const value = response.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(response.body, { status: 200, headers });
});
app.notFound(c => c.env.ASSETS.fetch(c.req.raw));
app.onError((err,c)=>{ console.error(err); return json(c,{error:'服务器内部错误'},500); });
export default app;
