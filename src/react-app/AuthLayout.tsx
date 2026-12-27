import type { ReactNode } from "react";
import { Link } from "react-router-dom";

type AuthMode = "login" | "register";

interface AuthLayoutProps {
  mode: AuthMode;
  registrationEnabled: boolean | null;
  title: string;
  subtitle: string;
  children: ReactNode;
}

export default function AuthLayout({ mode, registrationEnabled, title, subtitle, children }: AuthLayoutProps) {
  const loginActive = mode === "login";

  return (
    <main className="auth-page">
      <section className="auth-card glass" aria-labelledby="auth-title">
        <div className="auth-brand" aria-label="SUBHUB">
          <span className="auth-brand-mark" aria-hidden="true">SH</span>
          <span className="auth-brand-copy">
            <strong className="auth-brand-name">SUBHUB</strong>
            <span className="auth-brand-caption">会员订阅服务</span>
          </span>
        </div>

        <header className="auth-heading">
          <h1 id="auth-title">{title}</h1>
          <p>{subtitle}</p>
        </header>

        <nav className="auth-tabs" aria-label="账号入口">
          <Link
            className={`auth-tab${loginActive ? " auth-tab-active" : ""}`}
            to="/login"
            aria-current={loginActive ? "page" : undefined}
          >
            账号登录
          </Link>
          {registrationEnabled ? (
            <Link
              className={`auth-tab${!loginActive ? " auth-tab-active" : ""}`}
              to="/register"
              aria-current={!loginActive ? "page" : undefined}
            >
              注册账号
            </Link>
          ) : (
            <button className="auth-tab auth-tab-disabled" type="button" disabled>
              <span>注册账号</span>
              <small>{registrationEnabled === null ? "查询中" : "暂未开放"}</small>
            </button>
          )}
        </nav>

        <div className="auth-content">{children}</div>
        <p className="auth-card-footer">邮箱验证 · 安全会话</p>
      </section>
      <p className="auth-page-footer">SUBHUB</p>
    </main>
  );
}
