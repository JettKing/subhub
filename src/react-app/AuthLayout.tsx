import type { ReactNode } from "react";
import { Link } from "react-router-dom";

type AuthMode = "login" | "register" | "recovery";

interface AuthLayoutProps {
  mode: AuthMode;
  title: string;
  subtitle: string;
  children: ReactNode;
}

export default function AuthLayout({ mode, title, subtitle, children }: AuthLayoutProps) {
  const loginActive = mode === "login";
  const registerActive = mode === "register";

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
          <Link
            className={`auth-tab${registerActive ? " auth-tab-active" : ""}`}
            to="/register"
            aria-current={registerActive ? "page" : undefined}
          >
            注册账号
          </Link>
        </nav>

        <div className="auth-content">{children}</div>
        <p className="auth-card-footer">邮箱验证 · 安全会话</p>
      </section>
      <p className="auth-page-footer">SUBHUB</p>
    </main>
  );
}
