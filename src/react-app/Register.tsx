import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LoaderCircle, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import AuthLayout from "./AuthLayout";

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
    let active = true;
    fetch("/api/auth/registration", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { enabled: false }))
      .then((d) => { if (active) setEnabled(Boolean(d.enabled)); })
      .catch(() => { if (active) setEnabled(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function sendCode() {
    setError("");
    setMessage("");
    setSending(true);
    try {
      const r = await fetch("/api/auth/email-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, purpose: "REGISTER" }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(d.error || "验证码发送失败，请稍后重试");
        return;
      }
      setMessage("验证码已发送，请查收邮箱。");
      setCooldown(60);
    } catch {
      setError("网络连接失败，请检查网络后重试");
    } finally {
      setSending(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code, password, rememberMe }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(d.error || "注册失败，请稍后重试");
        return;
      }
      location.href = "/member";
    } catch {
      setError("网络连接失败，请检查网络后重试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      mode="register"
      registrationEnabled={enabled}
      title={enabled === false ? "注册暂未开放" : "注册账号"}
      subtitle={enabled === false ? "当前暂未开放新账号注册" : "验证邮箱后，设置密码即可创建账号"}
    >
      {enabled === null ? (
        <div className="auth-closed" role="status">
          <p>正在确认注册状态…</p>
        </div>
      ) : enabled === false ? (
        <div className="auth-closed" role="status">
          <p>注册功能暂时关闭。如需开通，请联系管理员。</p>
          <Link className="auth-secondary" to="/login">返回账号登录</Link>
        </div>
      ) : (
        <form className="auth-form" onSubmit={submit}>
          <label className="auth-field-group">
            <span className="auth-field-label">邮箱地址</span>
            <span className="field">
              <Mail size={19} aria-hidden="true" />
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="请输入常用邮箱"
                autoComplete="email"
                maxLength={254}
              />
            </span>
          </label>

          <div className="auth-code-row">
            <label className="auth-field-group">
              <span className="auth-field-label">邮箱验证码</span>
              <span className="field">
                <ShieldCheck size={19} aria-hidden="true" />
                <input
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="输入 6 位验证码"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                />
              </span>
            </label>
            <button
              type="button"
              className="light-btn auth-code-button"
              disabled={sending || cooldown > 0 || !email}
              onClick={sendCode}
            >
              {sending ? "发送中…" : cooldown > 0 ? `${cooldown}s 后重发` : "获取验证码"}
            </button>
          </div>

          <label className="auth-field-group">
            <span className="auth-field-label">设置密码</span>
            <span className="field">
              <LockKeyhole size={19} aria-hidden="true" />
              <input
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="10–128 位字符"
                type="password"
                autoComplete="new-password"
                minLength={10}
                maxLength={128}
              />
            </span>
          </label>

          <label className="remember-row auth-remember">
            <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
            <span>保持登录 <strong>90 天</strong></span>
          </label>

          {message && <p className="auth-feedback auth-feedback-success" role="status">{message}</p>}
          {error && <p className="auth-feedback auth-feedback-error" role="alert">{error}</p>}

          <button className="gradient-btn auth-submit" disabled={busy}>
            {busy ? <><LoaderCircle className="spin" size={19} />正在创建账号…</> : "注册并登录"}
          </button>
        </form>
      )}
    </AuthLayout>
  );
}
