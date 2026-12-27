import { useEffect, useState } from "react";
import { Layers3, LockKeyhole, LoaderCircle, Mail } from "lucide-react";
import { Link } from "react-router-dom";

export default function Login() {
  const [email,setEmail]=useState(""), [password,setPassword]=useState(""), [error,setError]=useState(""), [busy,setBusy]=useState(false);
  const [rememberMe,setRememberMe]=useState(true);
  const [registrationEnabled,setRegistrationEnabled]=useState<boolean|null>(null);
  useEffect(()=>{fetch("/api/auth/registration").then(r=>r.json()).then(d=>setRegistrationEnabled(Boolean(d.enabled))).catch(()=>setRegistrationEnabled(false));},[]);
  async function submit(e:React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const r=await fetch("/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password,rememberMe})});
      const d=await r.json().catch(()=>({}));
      if(!r.ok){setError(d.error||"登录失败");return;}
      location.href=d.role==="ADMIN"?"/admin":"/member";
    } catch { setError("网络连接失败，请检查网络后重试"); }
    finally { setBusy(false); }
  }
  if(registrationEnabled===null) return null;
  return <main className="login-page"><div className="orb orb-a"/><div className="orb orb-b"/><form className="login-card glass" onSubmit={submit}>
    <div className="logo-mark"><Layers3 size={70} strokeWidth={2.5}/></div><h1>会员登录</h1><p className="muted">欢迎回来，请登录您的账户</p>
    <label className="field"><Mail size={20}/><input required type="text" value={email} onChange={e=>setEmail(e.target.value)} placeholder="注册邮箱" autoComplete="username"/></label>
    <label className="field"><LockKeyhole size={20}/><input required value={password} onChange={e=>setPassword(e.target.value)} placeholder="请输入登录密码" type="password" autoComplete="current-password"/></label>
    <label className="remember-row"><input type="checkbox" checked={rememberMe} onChange={e=>setRememberMe(e.target.checked)}/>保持登录 90 天</label>
    {error&&<p className="error" role="alert">{error}</p>}<button className="gradient-btn" disabled={busy}>{busy?<LoaderCircle className="spin"/>:"登 录"}</button>
    <div className="login-links"><Link to="/forgot-password">忘记密码？</Link>{registrationEnabled&&<Link to="/register">邮箱注册</Link>}</div>
    <p className="login-foot muted">管理员可暂用现有管理员用户名登录</p>
  </form></main>
}
