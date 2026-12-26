
"use client";
import { useEffect, useState } from "react";
import { Layers3, LockKeyhole, LoaderCircle } from "lucide-react";
import { Link } from "react-router-dom";
import Loading from "./Loading";
export default function Login() {
  const [username,setUsername]=useState(""), [password,setPassword]=useState(""), [error,setError]=useState(""), [busy,setBusy]=useState(false);
  const [registrationEnabled,setRegistrationEnabled]=useState<boolean|null>(null);
  useEffect(()=>{fetch("/api/auth/registration").then(r=>r.json()).then(d=>setRegistrationEnabled(Boolean(d.enabled))).catch(()=>setRegistrationEnabled(false));},[]);
  async function submit(e:React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    const r=await fetch("/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username,password})});
    const d=await r.json(); setBusy(false);
    if(!r.ok){setError(d.error||"登录失败");return;}
    location.href=d.role==="ADMIN"?"/admin":"/member";
  }
  if(registrationEnabled===null) return <Loading message="正在加载登录页面…"/>;
  return <main className="login-page"><div className="orb orb-a"/><div className="orb orb-b"/><form className="login-card glass" onSubmit={submit}>
    <div className="logo-mark"><Layers3 size={70} strokeWidth={2.5}/></div><h1>会员登录</h1><p className="muted">欢迎回来，请登录您的账户</p>
    <label className="field"><LockKeyhole size={20}/><input value={username} onChange={e=>setUsername(e.target.value)} placeholder="用户名" autoComplete="username"/></label>
    <label className="field"><LockKeyhole size={20}/><input value={password} onChange={e=>setPassword(e.target.value)} placeholder="请输入登录密码" type="password" autoComplete="current-password"/></label>
    {error&&<p className="error">{error}</p>}<button className="gradient-btn" disabled={busy}>{busy?<LoaderCircle className="spin"/>:"登 录"}</button>
    {registrationEnabled&&<Link className="gradient-btn register-link" to="/register">授权码注册</Link>}
    <div className="login-foot">忘记密码？请联系管理员</div>
  </form></main>
}
