"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Server,
  SlidersHorizontal,
  Save,
  RotateCcw,
  Trash2,
  Users,
} from "lucide-react";
import { DEFAULT_SUBSCRIPTION_NAMING_SETTINGS } from "../worker/subscription-names";

const nav: [string, any][] = [
  ["仪表盘", LayoutDashboard],
  ["会员管理", Users],
  ["上游管理", Server],
  ["公告管理", Megaphone],
  ["订阅规则", SlidersHorizontal],
  ["会员授权码", KeyRound],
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
type SubscriptionNamingSettings = { profileTitle: string; sourcePrefix: string; promotionalNames: string[] };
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
type Notice = { message: string; kind: "success" | "error" | "deleted" | "published" };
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
  const [subscriptionNamingSettings, setSubscriptionNamingSettings] = useState<SubscriptionNamingSettings>({
    profileTitle: DEFAULT_SUBSCRIPTION_NAMING_SETTINGS.profileTitle,
    sourcePrefix: DEFAULT_SUBSCRIPTION_NAMING_SETTINGS.sourcePrefix,
    promotionalNames: [...DEFAULT_SUBSCRIPTION_NAMING_SETTINGS.promotionalNames],
  });
  const [subscriptionNamingLoaded, setSubscriptionNamingLoaded] = useState(false);
  const [showFullNamingPreview, setShowFullNamingPreview] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [activeCodes, setActiveCodes] = useState(0);
  const [authorizationCode, setAuthorizationCode] = useState("");
  const [authorizationCodes, setAuthorizationCodes] = useState<AuthorizationCode[]>([]);
  const [codesPage, setCodesPage] = useState(1);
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
      setActiveCodes(data.activeCodes);
    }).catch(() => notify("无法读取授权码信息", "error"));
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
    const data = await api(`/api/admin/registration/codes?page=${page}`);
    setAuthorizationCodes(data.codes);
    setCodesPage(data.page);
    setCodesTotal(data.total);
  }

  async function loadSubscriptionNamingSettings() {
    const data = await api("/api/admin/subscription-naming");
    setSubscriptionNamingSettings({
      profileTitle: data.settings.profileTitle,
      sourcePrefix: data.settings.sourcePrefix,
      promotionalNames: [...data.settings.promotionalNames],
    });
    setSubscriptionNamingLoaded(true);
  }

  async function runAction(
    name: string,
    operation: () => Promise<ActionResult>,
    defaultSuccessMessage?: string,
    successKind: Notice["kind"] = "success",
  ) {
    if (pendingAction !== null) return;
    setPendingAction(name);
    try {
      const result = await operation();
      if (result === false) return;
      const message = typeof result === "string" ? result : defaultSuccessMessage;
      if (message) notify(message, successKind);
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
    if (nextTab === "订阅规则" && !subscriptionNamingLoaded) void runAction("load-subscription-naming", async () => {
      await loadSubscriptionNamingSettings();
      return false;
    });
    if (nextTab === "会员授权码") void runAction("load-authorization-codes", async () => {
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
      const titleInput = window.prompt("公告标题（选填，留空则不显示）");
      if (titleInput === null) return false;
      const title = titleInput.trim();

      const contentInput = window.prompt("公告内容");
      if (contentInput === null) return false;
      const content = contentInput.trim();
      if (!content) throw new Error("请输入公告内容");

      const created = await api("/api/admin/announcements", "POST", { title, content });
      setAnnouncements((current) => [created, ...current]);
      return "公告已发布";
    }, undefined, "published");
  }

  function editAnnouncement(announcement: Announcement) {
    void runAction(`edit-announcement-${announcement.id}`, async () => {
      const titleInput = window.prompt("公告标题（选填，留空则不显示）", announcement.title);
      if (titleInput === null) return false;
      const title = titleInput.trim();

      const contentInput = window.prompt("公告内容", announcement.content);
      if (contentInput === null) return false;
      const content = contentInput.trim();
      if (!content) throw new Error("请输入公告内容");

      const updated = await api(`/api/admin/announcements/${encodeURIComponent(announcement.id)}`, "PATCH", { title, content });
      setAnnouncements((current) => current.map((item) => item.id === announcement.id ? updated : item));
      return "公告已更新";
    });
  }

  function deleteAnnouncement(announcement: Announcement) {
    if (isBusy) return;
    const label = announcement.title || announcement.content.slice(0, 40);
    if (!window.confirm(`确定删除公告“${label}”吗？删除后会员中心将不再显示，此操作无法撤销。`)) return;
    void runAction(`delete-announcement-${announcement.id}`, async () => {
      await api(`/api/admin/announcements/${encodeURIComponent(announcement.id)}`, "DELETE");
      setAnnouncements((current) => current.filter((item) => item.id !== announcement.id));
      return "公告已删除";
    }, undefined, "deleted");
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

  function updatePromotionalName(index: number, value: string) {
    setSubscriptionNamingSettings((current) => ({
      ...current,
      promotionalNames: current.promotionalNames.map((name, itemIndex) => itemIndex === index ? value : name),
    }));
  }

  function saveSubscriptionNamingSettings() {
    void runAction("save-subscription-naming", async () => {
      const data = await api("/api/admin/subscription-naming", "PUT", subscriptionNamingSettings);
      setSubscriptionNamingSettings({
        profileTitle: data.settings.profileTitle,
        sourcePrefix: data.settings.sourcePrefix,
        promotionalNames: [...data.settings.promotionalNames],
      });
      return "订阅规则已保存，新的订阅请求立即生效";
    });
  }

  function restoreDefaultSubscriptionNamingSettings() {
    setSubscriptionNamingSettings({
      profileTitle: DEFAULT_SUBSCRIPTION_NAMING_SETTINGS.profileTitle,
      sourcePrefix: DEFAULT_SUBSCRIPTION_NAMING_SETTINGS.sourcePrefix,
      promotionalNames: [...DEFAULT_SUBSCRIPTION_NAMING_SETTINGS.promotionalNames],
    });
    notify("已填入默认规则，点击保存后生效", "success");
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
          <div className="brand"><span className="brand-mark" aria-hidden="true">SH</span><b>SUBHUB</b></div>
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
                <p className="muted">在此管理会员、上游节点、系统公告、会员授权码和订阅命名规则。</p>
              </div>
              <div className="panel quick-panel">
                <h3>快捷操作</h3>
                {[["会员管理", Users], ["上游管理", Server], ["公告管理", Megaphone], ["订阅规则", SlidersHorizontal], ["会员授权码", KeyRound]].map(([label, Icon]: any) => (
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
                <RefreshCw size={14} />{pendingAction === "load-members" ? "加载中…" : "刷新数据"}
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
                        className="announcement-action-btn edit"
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
                    <td>
                      <div className="upstream-actions">
                        <button className="announcement-action-btn edit" disabled={isBusy} onClick={() => editUpstream(upstream)}>
                          <Pencil size={14} />编辑
                        </button>
                        <button className="announcement-action-btn delete" disabled={isBusy} onClick={() => deleteUpstream(upstream)}>
                          <Trash2 size={14} />删除
                        </button>
                      </div>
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
              <div key={announcement.id} className="admin-announcement">
                <div className="admin-announcement-body">
                  {announcement.title && <b>{announcement.title}</b>}<p>{announcement.content}</p>
                </div>
                <div className="announcement-actions">
                  <button className="announcement-action-btn edit" disabled={isBusy} onClick={() => editAnnouncement(announcement)}>
                    <Pencil size={14} />{pendingAction === `edit-announcement-${announcement.id}` ? "保存中…" : "编辑"}
                  </button>
                  <button className="announcement-action-btn delete" disabled={isBusy} onClick={() => deleteAnnouncement(announcement)}>
                    <Trash2 size={14} />{pendingAction === `delete-announcement-${announcement.id}` ? "删除中…" : "删除"}
                  </button>
                </div>
              </div>
            ))}
            {announcements.length === 0 && <p className="muted">暂无公告，点击“发布公告”添加。</p>}
          </div>}

          {tab === "订阅规则" && <div className="panel subscription-naming-panel">
            <div className="panel-title naming-panel-title">
              <div>
                <h3>订阅品牌与节点备注</h3>
                <p className="muted">统一管理五种客户端订阅的配置名称和节点显示名。</p>
              </div>
              {subscriptionNamingLoaded && <button className="primary-small" disabled={isBusy} onClick={() => void runAction("reload-subscription-naming", async () => {
                await loadSubscriptionNamingSettings();
                return "已读取最新规则";
              })}>
                <RefreshCw size={14} />{pendingAction === "reload-subscription-naming" ? "读取中…" : "重新读取"}
              </button>}
            </div>
            {!subscriptionNamingLoaded ? <div className="naming-loading">
              <p className="muted">{pendingAction === "load-subscription-naming" ? "正在读取当前订阅规则…" : "尚未读取订阅规则"}</p>
              {pendingAction !== "load-subscription-naming" && <button className="primary-small" disabled={isBusy} onClick={() => void runAction("load-subscription-naming", async () => {
                await loadSubscriptionNamingSettings();
                return false;
              })}><RefreshCw size={14} />读取规则</button>}
            </div> : <>
              <div className="naming-setting-grid">
                <label className="naming-field">
                  <span>整个订阅配置名称</span>
                  <input value={subscriptionNamingSettings.profileTitle} maxLength={80} disabled={isBusy} onChange={(event) => setSubscriptionNamingSettings((current) => ({ ...current, profileTitle: event.target.value }))} />
                  <small>客户端通过订阅响应头读取；仅支持英文、数字、空格、点、下划线和短横线。</small>
                </label>
                <label className="naming-field">
                  <span>其余节点的固定前缀</span>
                  <input value={subscriptionNamingSettings.sourcePrefix} maxLength={40} disabled={isBusy} onChange={(event) => setSubscriptionNamingSettings((current) => ({ ...current, sourcePrefix: event.target.value }))} />
                  <small>请保留末尾分隔符，例如 SUBHUB｜。</small>
                </label>
              </div>
              <section className="promotion-editor">
                <div className="promotion-editor-heading">
                  <h4>前五条节点备注</h4>
                  <span>按节点顺序依次应用到每种客户端格式</span>
                </div>
                <div className="promotion-fields">
                  {subscriptionNamingSettings.promotionalNames.map((name, index) => <label className="promotion-field" key={index}>
                    <span>{String(index + 1).padStart(2, "0")}</span>
                    <input aria-label={`第 ${index + 1} 条宣传备注`} value={name} maxLength={120} disabled={isBusy} onChange={(event) => updatePromotionalName(index, event.target.value)} />
                  </label>)}
                </div>
              </section>
              <section className="naming-preview" aria-live="polite">
                <div className="naming-preview-header">
                  <div className="naming-preview-heading"><h4>实时预览</h4><span>{showFullNamingPreview ? "完整示例" : "精简摘要"}</span></div>
                  <button className="naming-preview-toggle" type="button" aria-expanded={showFullNamingPreview} aria-controls="subscription-naming-full-preview" onClick={() => setShowFullNamingPreview((expanded) => !expanded)}>
                    {showFullNamingPreview ? "收起预览" : "查看完整预览"}{showFullNamingPreview ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                </div>
                <div className="naming-preview-profile"><span>配置名称</span><strong>{subscriptionNamingSettings.profileTitle || "—"}</strong></div>
                <div id="subscription-naming-full-preview">
                  {showFullNamingPreview ? <div className="naming-preview-nodes">
                    {subscriptionNamingSettings.promotionalNames.map((name, index) => <div key={index}><span>{String(index + 1).padStart(2, "0")}</span><b>{name || "（未填写）"}</b></div>)}
                    <div><span>其余</span><b>{subscriptionNamingSettings.sourcePrefix}全球国家地区</b></div>
                  </div> : <div className="naming-preview-summary">
                    <span>前五条</span><b>5 条宣传备注</b>
                    <span>其余示例</span><b>{subscriptionNamingSettings.sourcePrefix}全球国家地区</b>
                  </div>}
                </div>
              </section>
              <div className="naming-actions">
                <button className="light-btn" disabled={isBusy} onClick={restoreDefaultSubscriptionNamingSettings}><RotateCcw size={15} />恢复默认</button>
                <button className="primary-small" disabled={isBusy} onClick={saveSubscriptionNamingSettings}><Save size={15} />{pendingAction === "save-subscription-naming" ? "保存中…" : "保存订阅规则"}</button>
              </div>
              <p className="naming-note">保存后，五种订阅格式的新请求立即使用新规则；已导入的客户端请手动更新订阅。</p>
            </>}
          </div>}

          {tab === "会员授权码" && <div className="panel authorization-code-panel">
            <div className="panel-title"><h3>会员授权码管理</h3></div>
            <p className="muted">可生成会员授权码供会员开通或续期 VIP。授权码可设置 VIP 天数（默认 30 天），每枚仅能使用一次，生成后 7 天内有效。</p>
            <div className="registration-actions">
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
            <div className="table-scroll">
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
            <div className="code-pagination">
              <span>第 {codesPage} 页 / 共 {Math.max(1, Math.ceil(codesTotal / 50))} 页</span>
              <div>
                <button className="text-btn" disabled={isBusy || codesPage <= 1} onClick={() => void runAction("load-authorization-codes", async () => { await loadAuthorizationCodes(codesPage - 1); return false; })}>上一页</button>
                <button className="text-btn" disabled={isBusy || codesPage * 50 >= codesTotal} onClick={() => void runAction("load-authorization-codes", async () => { await loadAuthorizationCodes(codesPage + 1); return false; })}>下一页</button>
              </div>
            </div>
          </div>}
        </div>
      </section>

      {notice && <div className={`toast toast-${notice.kind}`} role={notice.kind === "error" ? "alert" : "status"}>
        {notice.kind === "error" ? <AlertCircle size={18} /> : notice.kind === "deleted" ? <Trash2 size={18} /> : <CheckCircle2 size={18} />}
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
