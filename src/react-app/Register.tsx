import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Layers3, LoaderCircle, LockKeyhole, Mail, ShieldCheck } from "lucide-react";

export default function Register() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    fetch("/api/auth/registration").then(r => r.json()).then(d => setEnabled(Boolean(d.enabled))).catch(() => setEnabled(false));
  }, []);
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function sendCode() {
    setError(""); setMessage(""); setSending(true);
    try {
      const r = await fetch("/api/auth/email-code", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, purpose: "REGISTER" }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error || "验证码发送失败，请稍后重试"); return; }
      setMessage("验证码已发送，请查收邮箱。"); setCooldown(60);
    } catch { setError("网络连接失败，请检查网络后重试"); }
    finally { setSending(false); }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const r = await fetch("/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, code, password, rememberMe }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error || "注册失败，请稍后重试"); return; }
      location.href = "/member";
    } catch { setError("网络连接失败，请检查网络后重试"); }
    finally { setBusy(false); }
  }

  if (enabled === null) return null;
  return <main className="login-page"><div className="orb orb-a"/><div className="orb orb-b"/><form className="login-card glass" onSubmit={submit}>
    <div className="logo-mark"><Layers3 size={70} strokeWidth={2.5}/></div><h1>创建账号</h1>
    {enabled === false ? <><p className="error">当前暂未开放注册，请联系管理员。</p><Link className="gradient-btn register-link" to="/login">返回登录</Link></> : <>
      <label className="field"><Mail size={20}/><input required type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="邮箱地址" autoComplete="email" maxLength={254}/></label>
      <div className="email-code-row"><label className="field"><ShieldCheck size={20}/><input required value={code} onChange={e=>setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6 位邮箱验证码" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6}/></label><button type="button" className="light-btn" disabled={sending || cooldown > 0 || !email} onClick={sendCode}>{sending ? "发送中…" : cooldown > 0 ? `${cooldown}s` : "获取验证码"}</button></div>
      <label className="field"><LockKeyhole size={20}/><input required value={password} onChange={e=>setPassword(e.target.value)} placeholder="设置密码（10–128 位）" type="password" autoComplete="new-password" minLength={10} maxLength={128}/></label>
      <label className="remember-row"><input type="checkbox" checked={rememberMe} onChange={e=>setRememberMe(e.target.checked)}/>保持登录 90 天</label>
      {message&&<p className="success" role="status">{message}</p>}{error&&<p className="error" role="alert">{error}</p>}
      <button className="gradient-btn" disabled={busy}>{busy?<LoaderCircle className="spin"/>:"注册并登录"}</button>
    </>}
    <Link className="gradient-btn register-link" to="/login">已有账号？返回登录</Link>
  </form></main>;
}
