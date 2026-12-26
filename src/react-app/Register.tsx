import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { KeyRound, Layers3, LoaderCircle, LockKeyhole, UserRound } from "lucide-react";

export default function Register() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [authorizationCode, setAuthorizationCode] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch("/api/auth/registration").then(r => r.json()).then(d => setEnabled(Boolean(d.enabled))).catch(() => setEnabled(false));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const r = await fetch("/api/auth/register", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ authorizationCode, username, displayName, password, website: "" }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error || "注册失败，请稍后重试"); return; }
      location.href = "/member";
    } catch {
      setError("网络连接失败，请检查网络后重试");
    } finally { setBusy(false); }
  }

  return <main className="login-page"><div className="orb orb-a"/><div className="orb orb-b"/><form className="login-card glass" onSubmit={submit}>
    <div className="logo-mark"><Layers3 size={70} strokeWidth={2.5}/></div><h1>会员注册</h1>
    <p className="muted">使用会员授权码注册，成功后立即开通 VIP</p>
    {enabled === false ? <><p className="error">当前暂未开放注册，请联系管理员。</p><Link className="gradient-btn register-link" to="/login">返回登录</Link></> : enabled === null ? <p className="muted">正在检查注册状态…</p> : <>
      <label className="field"><KeyRound size={20}/><input required value={authorizationCode} onChange={e=>setAuthorizationCode(e.target.value)} placeholder="会员授权码" autoComplete="off" maxLength={80}/></label>
      <label className="field"><UserRound size={20}/><input required value={username} onChange={e=>setUsername(e.target.value)} placeholder="用户名（3–32 位字母、数字或 ._-）" autoComplete="username" minLength={3} maxLength={32}/></label>
      <label className="field"><UserRound size={20}/><input value={displayName} onChange={e=>setDisplayName(e.target.value)} placeholder="显示名称（选填）" autoComplete="nickname" maxLength={30}/></label>
      <label className="field"><LockKeyhole size={20}/><input required value={password} onChange={e=>setPassword(e.target.value)} placeholder="密码（至少 10 位）" type="password" autoComplete="new-password" minLength={10} maxLength={128}/></label>
      <p className="muted">VIP 有效期从注册成功时开始计算，具体天数由授权码决定。</p>
      <input className="honeypot" tabIndex={-1} autoComplete="off" aria-hidden="true" value="" onChange={()=>{}} name="website" />
      {error&&<p className="error" role="alert">{error}</p>}
      <button className="gradient-btn" disabled={busy}>{busy?<LoaderCircle className="spin"/>:"创建账号"}</button>
    </>}
    <div className="login-foot"><Link to="/login">已有账号？返回登录</Link></div>
  </form></main>;
}
