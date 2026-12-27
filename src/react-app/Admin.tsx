"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Layers3,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Server,
  Trash2,
  Users,
} from "lucide-react";

const nav: [string, any][] = [
  ["仪表盘", LayoutDashboard],
  ["会员管理", Users],
  ["上游管理", Server],
  ["公告管理", Megaphone],
  ["注册设置", KeyRound],
];

type Upstream = { id: string; name: string; endpoint: string; status: string };
type Member = {
  id: string;
  username: string;
  displayName: string;
  vip: number;
  expiresAt: string | null;
};
type Announcement = { id: string; title: string; content: string; published: boolean };
type AuthorizationCode = {
  codeTag: string;
  status: "generated" | "used" | "expired";
  durationDays: number;
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
  createdBy: string | null;
  usedBy: string | null;
};
type Notice = { message: string; kind: "success" | "error" };
type ActionResult = false | string | void;

function formatDateTime(value: string | null) {
  if (!value) return "—";
  const normalized = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("zh-CN", { hour12: false });
}

export default function AdminClient({
  admin,
  stats,
  upstreams: initialUpstreams,
  announcements: initialAnnouncements,
}: {
  admin: string;
  stats: { members: number; upstreams: number };
  upstreams: Upstream[];
  announcements: Announcement[];
}) {
  const [tab, setTab] = useState("仪表盘");
  const [upstreams, setUpstreams] = useState(initialUpstreams);
  const [upstreamCount, setUpstreamCount] = useState(stats.upstreams);
  const [announcements, setAnnouncements] = useState(initialAnnouncements);
  const [members, setMembers] = useState<Member[]>([]);
  const [registrationEnabled, setRegistrationEnabled] = useState(false);
  const [activeCodes, setActiveCodes] = useState(0);
  const [authorizationCode, setAuthorizationCode] = useState("");
  const [authorizationCodes, setAuthorizationCodes] = useState<AuthorizationCode[]>([]);
  const [codesPage, setCodesPage] = useState(1);
  const [codesPageSize, setCodesPageSize] = useState(50);
  const [codesTotal, setCodesTotal] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [query, setQuery] = useState("");
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const noticeTimer = useRef<number | null>(null);

  useEffect(() => () => {
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
  }, []);

  useEffect(() => {
    void api("/api/admin/registration").then((data) => {
      setRegistrationEnabled(data.enabled);
      setActiveCodes(data.activeCodes);
    }).catch(() => notify("无法读取注册设置", "error"));
  }, []);

  function notify(message: string, kind: Notice["kind"]) {
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
    setNotice({ message, kind });
    noticeTimer.current = window.setTimeout(() => setNotice(null), 3000);
  }

  async function api(url: string, method = "GET", body?: unknown) {
    const response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(data?.error || `请求失败（${response.status}）`);
    }
    if (data === null) throw new Error("服务器返回了无效响应，请稍后重试");
    return data;
  }

  async function loadMembers() {
    const data = await api("/api/admin/members");
    setMembers(data.members);
  }

  async function loadAuthorizationCodes(page = 1) {
    const pageSize = window.matchMedia("(max-width: 599px)").matches ? 10 : 50;
    const data = await api(`/api/admin/registration/codes?page=${page}&pageSize=${pageSize}`);
    setAuthorizationCodes(data.codes);
    setCodesPage(data.page);
    setCodesPageSize(data.pageSize);
    setCodesTotal(data.total);
  }

  async function runAction(
    name: string,
    operation: () => Promise<ActionResult>,
    defaultSuccessMessage?: string,
  ) {
    if (pendingAction !== null) return;
    setPendingAction(name);
    try {
      const result = await operation();
      if (result === false) return;
      const message = typeof result === "string" ? result : defaultSuccessMessage;
      if (message) notify(message, "success");
    } catch (error) {
      const message = error instanceof TypeError
        ? "网络连接失败，请检查网络后重试"
        : error instanceof Error
          ? error.message
          : "请求失败，请稍后重试";
      notify(message, "error");
    } finally {
      setPendingAction(null);
    }
  }

  function changeTab(nextTab: string) {
    setTab(nextTab);
    if (nextTab === "会员管理") void runAction("load-members", loadMembers);
    if (nextTab === "注册设置") void runAction("load-authorization-codes", async () => {
      await loadAuthorizationCodes(1);
      return false;
    });
  }

  async function logout() {
    try {
      await fetch("/api/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role: "ADMIN" }) });
      location.href = "/";
    } catch {
      notify("退出失败，请检查网络后重试", "error");
    }
  }

  const visibleMembers = members.filter((member) =>
    member.username.includes(query) || member.displayName.includes(query),
  );
  const isBusy = pendingAction !== null;

  function addMember() {
    void runAction("add-member", async () => {
      const usernameInput = window.prompt("会员用户名（至少 3 个字符）");
      if (usernameInput === null) return false;
      const username = usernameInput.trim();
      if (username.length < 3) throw new Error("用户名至少需要 3 个字符");

      const password = window.prompt("初始密码（至少 8 个字符）");
      if (password === null) return false;
      if (password.length < 8) throw new Error("初始密码至少需要 8 个字符");

      const created = await api("/api/admin/members", "POST", {
        username,
        password,
        displayName: username,
      });
      setMembers((current) => [
        { id: created.id, username, displayName: username, vip: 0, expiresAt: null },
        ...current,
      ]);
      return "会员已添加";
    });
  }

  function renewMember(member: Member) {
    void runAction(`renew-${member.id}`, async () => {
      const input = window.prompt("延长会员天数（1–3650）", "30");
      if (input === null) return false;
      const days = Number(input);
      if (!Number.isInteger(days) || days < 1 || days > 3650) {
        throw new Error("续期天数须为 1–3650 的整数");
      }
      const result = await api(`/api/admin/members/${member.id}`, "PATCH", { days, vip: true });
      setMembers((current) => current.map((item) => item.id === member.id
        ? { ...item, vip: 1, expiresAt: result.expiresAt }
        : item));
      return `已为 ${member.username} 续期 ${days} 天`;
    });
  }

  function addUpstream() {
    void runAction("add-upstream", async () => {
      const nameInput = window.prompt("上游名称");
      if (nameInput === null) return false;
      const name = nameInput.trim();
      if (!name) throw new Error("请输入上游名称");

      const endpointInput = window.prompt("订阅地址（必须为 https 链接）");
      if (endpointInput === null) return false;
      const endpoint = endpointInput.trim();
      let parsed: URL;
      try {
        parsed = new URL(endpoint);
      } catch {
        throw new Error("请输入有效的 API 地址");
      }
      if (parsed.protocol !== "https:") {
        throw new Error("上游地址必须以 https:// 开头");
      }

      const created = await api("/api/admin/upstreams", "POST", { name, endpoint });
      setUpstreams((current) => [...current, created]);
      setUpstreamCount((count) => count + 1);
      return "上游已添加";
    });
  }

  function editUpstream(upstream: Upstream) {
    void runAction(`edit-upstream-${upstream.id}`, async () => {
      const nameInput = window.prompt("上游名称", upstream.name);
      if (nameInput === null) return false;
      const name = nameInput.trim();
      if (!name) throw new Error("请输入上游名称");

      const endpointInput = window.prompt("订阅地址（必须为 https 链接）", upstream.endpoint);
      if (endpointInput === null) return false;
      const endpoint = endpointInput.trim();
      let parsed: URL;
      try {
        parsed = new URL(endpoint);
      } catch {
        throw new Error("请输入有效的 API 地址");
      }
      if (parsed.protocol !== "https:") {
        throw new Error("上游地址必须以 https:// 开头");
      }

      const updated = await api(`/api/admin/upstreams/${upstream.id}`, "PATCH", { name, endpoint });
      setUpstreams((current) => current.map((item) => item.id === upstream.id ? updated : item));
      return "上游已更新";
    });
  }

  function deleteUpstream(upstream: Upstream) {
    if (!window.confirm(`确定删除上游“${upstream.name}”吗？此操作无法撤销。`)) return;
    void runAction(`delete-upstream-${upstream.id}`, async () => {
      await api(`/api/admin/upstreams/${upstream.id}`, "DELETE");
      setUpstreams((current) => current.filter((item) => item.id !== upstream.id));
      setUpstreamCount((count) => Math.max(0, count - 1));
      return "上游已删除";
    });
  }

  function publishAnnouncement() {
    void runAction("publish-announcement", async () => {
      const titleInput = window.prompt("公告标题");
      if (titleInput === null) return false;
      const title = titleInput.trim();
      if (!title) throw new Error("请输入公告标题");

      const contentInput = window.prompt("公告内容");
      if (contentInput === null) return false;
      const content = contentInput.trim();
      if (!content) throw new Error("请输入公告内容");

      const created = await api("/api/admin/announcements", "POST", { title, content });
      setAnnouncements((current) => [created, ...current]);
      return "公告已发布";
    });
  }

  function toggleRegistration(enabled: boolean) {
    void runAction("registration-toggle", async () => {
      const data = await api("/api/admin/registration", "PATCH", { enabled });
      setRegistrationEnabled(data.enabled);
      return enabled ? "注册入口已开放" : "注册入口已关闭";
    });
  }

  function generateAuthorizationCode() {
    void runAction("generate-authorization-code", async () => {
      const input = window.prompt("授权码开通 VIP 天数（1–3650）", "30");
      if (input === null) return false;
      const durationDays = Number(input);
      if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 3650) {
        throw new Error("VIP 天数须为 1–3650 的整数");
      }
      const data = await api("/api/admin/registration/codes", "POST", { durationDays });
      setAuthorizationCode(data.code);
      setActiveCodes((count) => count + 1);
      await loadAuthorizationCodes(1);
      return `${durationDays} 天会员授权码已生成（仅显示一次，有效期 7 天）`;
    });
  }

  return (
    <main className="admin-shell">
      <aside className="sidebar">
        <nav>
          {nav.map(([label, Icon]) => (
            <button
              key={label}
              className={tab === label ? "active" : ""}
              onClick={() => changeTab(label)}
            >
              <Icon size={18} />{label}
            </button>
          ))}
        </nav>
        <div className="side-bottom">© 2025 SUBHUB</div>
      </aside>

      <section className="admin-main">
        <header className="admin-header">
          <div className="brand"><Layers3 /><b>SUBHUB</b></div>
          <button className="light-btn" onClick={logout}><LogOut size={17} />退出登录</button>
        </header>

        <div className="admin-content">
          <div className="page-heading">
            <div><h1>{tab}</h1><p>欢迎回来，{admin}</p></div>
            <span className="date-label">{new Date().toLocaleDateString("zh-CN")}</span>
          </div>

          {tab === "仪表盘" && <>
            <div className="stats-grid">
              <Stat icon={<Users />} label="会员总数" value={stats.members.toLocaleString()} />
              <Stat icon={<Server />} label="上游节点" value={upstreamCount.toLocaleString()} green />
            </div>
            <div className="dash-grid">
              <div className="panel chart-panel">
                <div className="panel-title"><h3>SUBHUB 管理后台</h3></div>
                <p className="muted">在此管理会员账户、上游节点和系统公告。</p>
              </div>
              <div className="panel quick-panel">
                <h3>快捷操作</h3>
                {[["会员管理", Users], ["上游管理", Server], ["公告管理", Megaphone]].map(([label, Icon]: any) => (
                  <button key={label} className="quick-btn" onClick={() => changeTab(label)}>
                    <Icon size={16} />{label}
                  </button>
                ))}
              </div>
            </div>
          </>}

          {tab === "会员管理" && <div className="panel">
            <div className="panel-title">
              <h3>会员列表</h3>
              <button
                className="primary-small"
                disabled={isBusy}
                onClick={() => void runAction("load-members", loadMembers)}
              >
                <RefreshCw size={14} />{pendingAction === "load-members" ? "加载中…" : "刷新"}
              </button>
            </div>
            <div className="toolbar">
              <div className="search">
                <Search />
                <input
                  placeholder="搜索用户名或昵称"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
              <button className="primary-small" disabled={isBusy} onClick={addMember}>
                <Plus />{pendingAction === "add-member" ? "创建中…" : "添加会员"}
              </button>
            </div>
            <div className="table-scroll">
              <table>
                <thead><tr><th>用户名</th><th>昵称</th><th>会员状态</th><th>到期时间</th><th>操作</th></tr></thead>
                <tbody>{visibleMembers.map((member) => (
                  <tr key={member.id}>
                    <td>{member.username}</td>
                    <td>{member.displayName}</td>
                    <td>{member.vip ? "VIP" : "普通"}</td>
                    <td>{member.expiresAt ? new Date(member.expiresAt).toLocaleDateString() : "—"}</td>
                    <td>
                      <button
                        className="text-btn"
                        disabled={isBusy}
                        onClick={() => renewMember(member)}
                      >
                        {pendingAction === `renew-${member.id}` ? "处理中…" : "续期"}
                      </button>
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </div>}

          {tab === "上游管理" && <div className="panel">
            <div className="panel-title">
              <h3>上游节点</h3>
              <button className="primary-small" disabled={isBusy} onClick={addUpstream}>
                <Plus />{pendingAction === "add-upstream" ? "添加中…" : "添加上游"}
              </button>
            </div>
            <div className="table-scroll">
              <table>
                <thead><tr><th>名称</th><th>接口地址</th><th>状态</th><th>操作</th></tr></thead>
                <tbody>{upstreams.map((upstream) => (
                  <tr key={upstream.id}>
                    <td>{upstream.name}</td>
                    <td>{upstream.endpoint}</td>
                    <td><span className="status-ok">{upstream.status}</span></td>
                    <td className="upstream-actions">
                      <button className="text-btn" disabled={isBusy} onClick={() => editUpstream(upstream)}>
                        <Pencil size={14} />编辑
                      </button>
                      <button className="text-btn danger" disabled={isBusy} onClick={() => deleteUpstream(upstream)}>
                        <Trash2 size={14} />删除
                      </button>
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </div>}

          {tab === "公告管理" && <div className="panel">
            <div className="panel-title">
              <h3>系统公告</h3>
              <button className="primary-small" disabled={isBusy} onClick={publishAnnouncement}>
                <Plus />{pendingAction === "publish-announcement" ? "发布中…" : "发布公告"}
              </button>
            </div>
            <p className="muted">公告发布后会显示在会员中心。</p>
            {announcements.map((announcement) => (
              <div key={announcement.id}>
                <b>{announcement.title}</b><p>{announcement.content}</p>
              </div>
            ))}
          </div>}

          {tab === "注册设置" && <div className="panel registration-panel">
            <div className="panel-title"><h3>会员授权码注册</h3><span className={registrationEnabled ? "status-ok" : "muted"}>{registrationEnabled ? "注册开放中" : "注册已关闭"}</span></div>
            <p className="muted">开放注册后，用户可凭授权码注册并立即开通 VIP；VIP 有效期从注册成功时开始计算。授权码可设置 VIP 天数（默认 30 天），每枚仅能使用一次，生成后 7 天内有效。</p>
            <div className="registration-actions">
              <button className="primary-small" disabled={isBusy} onClick={() => toggleRegistration(!registrationEnabled)}>
                {registrationEnabled ? "关闭注册入口" : "开放注册入口"}
              </button>
              <button className="light-btn" disabled={isBusy} onClick={generateAuthorizationCode}>
                <Plus size={16}/>{pendingAction === "generate-authorization-code" ? "生成中…" : "生成会员授权码"}
              </button>
            </div>
            <p className="muted">当前未使用且未过期的授权码：{activeCodes}</p>
            {authorizationCode && <div className="invite-result" role="status">
              <b>完整授权码仅显示这一次，请立即复制并发送给受邀用户；关闭后无法再次查看。</b>
              <code>{authorizationCode}</code>
              <button className="text-btn" onClick={() => void navigator.clipboard.writeText(authorizationCode).then(() => notify("授权码已复制", "success")).catch(() => notify("复制失败，请手动复制", "error"))}>复制授权码</button>
            </div>}
            <div className="panel-title code-list-heading">
              <h3>授权码记录（共 {codesTotal}）</h3>
              <button className="primary-small" disabled={isBusy} onClick={() => void runAction("load-authorization-codes", async () => {
                await loadAuthorizationCodes(codesPage);
                return false;
              })}>
                <RefreshCw size={14}/>{pendingAction === "load-authorization-codes" ? "读取中…" : "刷新列表"}
              </button>
            </div>
            <p className="muted code-list-note">完整授权码仅在生成时显示一次，请及时复制保存。列表中的哈希尾码仅用于辨认记录，不能用于注册，也无法还原完整授权码。</p>
            <div className="table-scroll authorization-code-table-scroll">
              <table className="authorization-code-table">
                <thead><tr><th>哈希尾码</th><th>状态</th><th>VIP 天数</th><th>生成者</th><th>生成时间</th><th>过期时间</th><th>使用时间</th><th>使用者</th></tr></thead>
                <tbody>
                  {authorizationCodes.map((code, index) => <tr key={`${codesPage}-${index}`}>
                    <td><code>…{code.codeTag}</code></td>
                    <td><span className={`code-status code-status-${code.status}`}>{code.status === "used" ? "已使用" : code.status === "expired" ? "已过期" : "已生成"}</span></td>
                    <td>{code.durationDays} 天</td>
                    <td>{code.createdBy || "—"}</td>
                    <td>{formatDateTime(code.createdAt)}</td>
                    <td>{formatDateTime(code.expiresAt)}</td>
                    <td>{formatDateTime(code.usedAt)}</td>
                    <td>{code.usedBy || "—"}</td>
                  </tr>)}
                  {authorizationCodes.length === 0 && <tr><td colSpan={8}>{pendingAction === "load-authorization-codes" ? "正在读取授权码记录…" : "暂无授权码记录"}</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="authorization-code-cards">
              {authorizationCodes.map((code, index) => <article className="authorization-code-card" key={`mobile-${codesPage}-${index}`}>
                <div className="authorization-code-card-header">
                  <div><span>哈希尾码</span><code>…{code.codeTag}</code></div>
                  <span className={`code-status code-status-${code.status}`}>{code.status === "used" ? "已使用" : code.status === "expired" ? "已过期" : "已生成"}</span>
                </div>
                <div className="authorization-code-card-grid">
                  <div><span>VIP 天数</span><b>{code.durationDays} 天</b></div>
                  <div><span>生成者</span><b>{code.createdBy || "—"}</b></div>
                  <div><span>生成时间</span><b>{formatDateTime(code.createdAt)}</b></div>
                  <div><span>过期时间</span><b>{formatDateTime(code.expiresAt)}</b></div>
                  <div><span>使用时间</span><b>{formatDateTime(code.usedAt)}</b></div>
                  <div><span>使用者</span><b>{code.usedBy || "—"}</b></div>
                </div>
              </article>)}
              {authorizationCodes.length === 0 && <div className="authorization-code-empty">{pendingAction === "load-authorization-codes" ? "正在读取授权码记录…" : "暂无授权码记录"}</div>}
            </div>
            <div className="code-pagination">
              <span>第 {codesPage} 页 / 共 {Math.max(1, Math.ceil(codesTotal / codesPageSize))} 页</span>
              <div>
                <button className="text-btn" disabled={isBusy || codesPage <= 1} onClick={() => void runAction("load-authorization-codes", async () => { await loadAuthorizationCodes(codesPage - 1); return false; })}>上一页</button>
                <button className="text-btn" disabled={isBusy || codesPage * codesPageSize >= codesTotal} onClick={() => void runAction("load-authorization-codes", async () => { await loadAuthorizationCodes(codesPage + 1); return false; })}>下一页</button>
              </div>
            </div>
          </div>}
        </div>
      </section>

      {notice && <div className={`toast ${notice.kind}`} role={notice.kind === "error" ? "alert" : "status"}>
        {notice.kind === "error" ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
        <span>{notice.message}</span>
      </div>}
    </main>
  );
}

function Stat({
  icon,
  label,
  value,
  green = false,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  green?: boolean;
}) {
  return <div className="stat-card">
    <div className="stat-icon">{icon}</div>
    <div>
      <p>{label}</p>
      <strong>{value}</strong>
      {green && <small className="status-ok">● 已配置</small>}
    </div>
  </div>;
}
