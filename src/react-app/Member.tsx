"use client";
import { useState } from "react";
import QRCode from "qrcode";
import { LogOut, Crown, RefreshCw, LockKeyhole, Copy, Headphones, Pencil, Check, X } from "lucide-react";
import v2rayIcon from "./assets/v2ray.png";
import clashIcon from "./assets/clash.png";
import singboxIcon from "./assets/singbox.png";
import shadowrocketIcon from "./assets/shadowrocket.png";
import quantumultIcon from "./assets/quantumultx.png";
import memberAvatar from "./assets/member-avatar.webp";

type User = { id:string; username:string; displayName:string; vip:boolean; expiresAt:string|null; trafficLimitGb:number; trafficUsedGb:number };
type Sub = { id:string; protocol:string; token:string };
const subTargets:Record<string,string> = { V2ray:"mixed", Clash:"clash", "Sing-box":"singbox", Shadowrocket:"mixed", "Quantumult X":"quanx" };
const subscriptionApps = [{name:"Clash",icon:clashIcon},{name:"V2ray",icon:v2rayIcon},{name:"Sing-box",icon:singboxIcon},{name:"Shadowrocket",icon:shadowrocketIcon},{name:"Quantumult X",icon:quantumultIcon}];
function subscriptionUrl(protocol:string,token:string){const target=subTargets[protocol]||"mixed";return `${location.origin}/api/sub/${encodeURIComponent(token)}?target=${encodeURIComponent(target)}`}

export default function MemberClient({user,subscriptions,announcements}:{user:User;subscriptions:Sub[];announcements:{id:string;title:string;content:string}[]}) {
 const [qr,setQr]=useState<string|null>(null),[notice,setNotice]=useState(""),[editing,setEditing]=useState(false),[name,setName]=useState(user.displayName),[authorizationCode,setAuthorizationCode]=useState(""),[activating,setActivating]=useState(false);
 const [passwordModal,setPasswordModal]=useState(false),[currentPassword,setCurrentPassword]=useState(""),[newPassword,setNewPassword]=useState(""),[confirmPassword,setConfirmPassword]=useState(""),[passwordChanging,setPasswordChanging]=useState(false),[passwordMessage,setPasswordMessage]=useState("");
 async function copy(protocol:string,token:string){await navigator.clipboard.writeText(subscriptionUrl(protocol,token));setNotice("订阅链接已复制");setTimeout(()=>setNotice(""),2200)}
 async function showQr(protocol:string,token:string){setQr(await QRCode.toDataURL(subscriptionUrl(protocol,token),{width:220,margin:1}));}
 async function logout(){await fetch("/api/auth/logout",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({role:"MEMBER"})});location.href="/"}
 async function rename(){const r=await fetch("/api/member/profile",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({displayName:name})});if(r.ok)setEditing(false);else setNotice("修改失败")}
 async function reset(){if(!confirm("确定重置所有订阅链接？旧链接将失效。"))return;const r=await fetch("/api/member/reset",{method:"POST"});if(r.ok)location.reload();else setNotice("重置失败")}
 async function activate(e:React.FormEvent){e.preventDefault();setActivating(true);try{const r=await fetch("/api/member/activate-authorization",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({authorizationCode})});const d=await r.json().catch(()=>({}));if(!r.ok){setNotice(d.error||"授权码无效、已使用或已过期");return;}setAuthorizationCode("");location.reload()}catch{setNotice("网络连接失败，请稍后重试")}finally{setActivating(false)}}
 function closePasswordModal(){if(passwordChanging)return;setPasswordModal(false);setCurrentPassword("");setNewPassword("");setConfirmPassword("");setPasswordMessage("")}
 async function changePassword(e:React.FormEvent){e.preventDefault();if(newPassword!==confirmPassword){setPasswordMessage("两次输入的新密码不一致");return;}if(newPassword.length<10||newPassword.length>128){setPasswordMessage("新密码需为 10–128 位");return;}setPasswordChanging(true);setPasswordMessage("");try{const r=await fetch("/api/member/change-password",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({currentPassword,newPassword})});const d=await r.json().catch(()=>({}));if(!r.ok){setPasswordMessage(d.error||"修改密码失败");return;}setPasswordModal(false);setCurrentPassword("");setNewPassword("");setConfirmPassword("");setNotice("密码修改成功");setTimeout(()=>setNotice(""),2200)}catch{setPasswordMessage("网络连接失败，请稍后重试")}finally{setPasswordChanging(false)}}
 const days=user.expiresAt?Math.max(0,Math.ceil((new Date(user.expiresAt).getTime()-Date.now())/86400000)):0;
 const isVip=Boolean(user.vip)&&(!user.expiresAt||new Date(user.expiresAt).getTime()>Date.now());
 return <main className="member-page"><header className="member-top glass"><div className="brand"><span className="brand-mark" aria-hidden="true">SH</span><b>SUBHUB</b></div><button className="light-btn" onClick={logout}><LogOut size={17}/>退出登录</button></header>
 <section className="member-profile glass"><div className="avatar"><img src={memberAvatar} alt="会员头像"/></div><div className="profile-info"><div className="name-row">{editing?<><input value={name} onChange={e=>setName(e.target.value)}/><button className="icon-btn" onClick={rename}><Check/></button><button className="icon-btn" onClick={()=>setEditing(false)}><X/></button></>:<><h2>{user.displayName}</h2><button className="icon-btn" onClick={()=>setEditing(true)}><Pencil size={15}/></button></>}<span className={`vip${isVip ? "" : " vip-inactive"}`}><Crown size={14}/> VIP</span></div><p>剩余流量：<strong>无限制流量</strong></p><p>到期时间：{user.expiresAt?new Date(user.expiresAt).toLocaleDateString("zh-CN"):"未开通"}{isVip?`（剩余 ${days} 天）`:""}</p></div>
 <div className="profile-actions"><button className="light-btn" onClick={reset}><RefreshCw/>重置订阅</button><button className="light-btn" onClick={()=>{setPasswordMessage("");setPasswordModal(true)}}><LockKeyhole/>修改密码</button></div></section>
 {!isVip&&<form className="activation-panel glass" onSubmit={activate}><div className="activation-controls"><input required value={authorizationCode} onChange={e=>setAuthorizationCode(e.target.value)} placeholder="输入会员授权码" autoComplete="off" maxLength={80}/><button className="primary-small" disabled={activating}>{activating?"验证中…":"激活 VIP"}</button><button type="button" className="purchase-code-btn">购买授权码</button></div></form>}
 <section className="subscription glass">
 <h3>🔗 订阅链接 <span className="subscription-format-hints"><small>（支持以下 5 种格式）</small>{!isVip&&<small className="subscription-vip-note">开通或续期 VIP 后可使用</small>}</span></h3>
 <div className="sub-list">
   {subscriptionApps.map(({name,icon},i)=>{
     const s=subscriptions.find(x=>x.protocol===name);
     return <div className="sub-row" key={name}><span className={`proto proto-${i}`}><img src={icon} alt={`${name} App 图标`}/></span><b>{name} 订阅</b>{isVip&&<><span className="sub-spacer"/>{s?<><button className="copy-btn" onClick={()=>copy(s.protocol,s.token)}><Copy size={16}/>复制</button><button className="qr-btn" onClick={()=>showQr(s.protocol,s.token)}>▦</button></>:<span className="muted">未配置</span>}</>}</div>
   })}
 </div>
 <div className="support"><Headphones/>如有问题，请联系管理员</div></section>
 {announcements.length>0&&<section className="glass announcements"><h3>系统公告</h3>{announcements.map(a=><div key={a.id}>{a.title && <b>{a.title}</b>}<p>{a.content}</p></div>)}</section>}
 {notice&&<div className="toast">{notice}</div>}{qr&&<div className="modal-backdrop" onClick={()=>setQr(null)}><div className="qr-modal" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setQr(null)}>×</button><h3>扫描订阅二维码</h3><img src={qr}/></div></div>}
 {passwordModal&&<div className="modal-backdrop" onClick={closePasswordModal}><div className="qr-modal password-modal" onClick={e=>e.stopPropagation()}><button type="button" className="modal-close" onClick={closePasswordModal}>×</button><h3>修改密码</h3><form className="password-change-form" onSubmit={changePassword}><label>当前密码<input type="password" required maxLength={128} autoComplete="current-password" value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)}/></label><label>新密码（10–128 位）<input type="password" required minLength={10} maxLength={128} autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)}/></label><label>确认新密码<input type="password" required minLength={10} maxLength={128} autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)}/></label>{passwordMessage&&<p className="password-message" role="alert">{passwordMessage}</p>}<div className="password-change-actions"><button type="button" className="light-btn" onClick={closePasswordModal} disabled={passwordChanging}>取消</button><button type="submit" className="primary-small" disabled={passwordChanging}>{passwordChanging?"保存中…":"确认修改"}</button></div></form></div></div>}
 </main>
}
