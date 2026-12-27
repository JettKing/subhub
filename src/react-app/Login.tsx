import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LoaderCircle, LockKeyhole, Mail } from "lucide-react";
import AuthLayout from "./AuthLayout";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [registrationEnabled, setRegistrationEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/registration", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { enabled: false }))
      .then((d) => { if (active) setRegistrationEnabled(Boolean(d.enabled)); })
      .catch(() => { if (active) setRegistrationEnabled(false); });
    return () => { active = false; };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, rememberMe }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(d.error || "登录失败，请检查账号和密码");
        return;
      }
      location.href = d.role === "ADMIN" ? "/admin" : "/member";
    } catch {
      setError("网络连接失败，请检查网络后重试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      mode="login"
      registrationEnabled={registrationEnabled}
      title="账号登录"
      subtitle="使用注册邮箱和密码登录 SUBHUB"
    >
      <form className="auth-form" onSubmit={submit}>
        <label className="auth-field-group">
          <span className="auth-field-label">登录账号</span>
          <span className="field">
            <Mail size={19} aria-hidden="true" />
            <input
              required
              type="text"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="注册邮箱或管理员用户名"
              autoComplete="username"
              maxLength={254}
            />
          </span>
        </label>

        <label className="auth-field-group">
          <span className="auth-field-label">登录密码</span>
          <span className="field">
            <LockKeyhole size={19} aria-hidden="true" />
            <input
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="请输入密码"
              type="password"
              autoComplete="current-password"
              maxLength={128}
            />
          </span>
        </label>

        <label className="remember-row auth-remember">
          <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
          <span>保持登录 <strong>90 天</strong></span>
        </label>

        {error && <p className="auth-feedback auth-feedback-error" role="alert">{error}</p>}

        <button className="gradient-btn auth-submit" disabled={busy}>
          {busy ? <><LoaderCircle className="spin" size={19} />正在登录…</> : "账号登录"}
        </button>
      </form>

      <div className="auth-bottom-links">
        <Link to="/forgot-password">忘记密码？</Link>
      </div>
      <p className="auth-legacy-note">管理员账号仍可使用原用户名登录</p>
    </AuthLayout>
  );
}
