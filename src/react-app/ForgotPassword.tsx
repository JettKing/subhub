import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LoaderCircle, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import AuthLayout from "./AuthLayout";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [cooldown, setCooldown] = useState(0);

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
      const response = await fetch("/api/auth/email-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, purpose: "RESET_PASSWORD" }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || "验证码发送失败，请稍后重试");
        return;
      }
      setMessage("若该邮箱已注册，验证码将发送至该邮箱。");
      setCooldown(60);
    } catch {
      setError("网络连接失败，请检查网络后重试");
    } finally {
      setSending(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code, password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || "重设密码失败，请稍后重试");
        return;
      }
      setMessage("密码已更新，请使用新密码登录。");
      setCode("");
      setPassword("");
    } catch {
      setError("网络连接失败，请检查网络后重试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      mode="recovery"
      title="重设密码"
      subtitle="通过邮箱验证码验证身份并设置新密码"
    >
      <form className="auth-form" onSubmit={submit}>
        <label className="auth-field-group">
          <span className="auth-field-label">注册邮箱</span>
          <span className="field">
            <Mail size={19} aria-hidden="true" />
            <input
              required
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="请输入注册邮箱"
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
                onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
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
          <span className="auth-field-label">新密码</span>
          <span className="field">
            <LockKeyhole size={19} aria-hidden="true" />
            <input
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="10–128 位字符"
              type="password"
              autoComplete="new-password"
              minLength={10}
              maxLength={128}
            />
          </span>
        </label>

        {message && <p className="auth-feedback auth-feedback-success" role="status">{message}</p>}
        {error && <p className="auth-feedback auth-feedback-error" role="alert">{error}</p>}

        <button className="gradient-btn auth-submit" disabled={busy}>
          {busy ? <><LoaderCircle className="spin" size={19} />正在更新密码…</> : "确认重设密码"}
        </button>
      </form>

      <div className="auth-bottom-links">
        <Link to="/login">返回账号登录</Link>
      </div>
    </AuthLayout>
  );
}
