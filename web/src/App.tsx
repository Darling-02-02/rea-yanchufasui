import { useCallback, useEffect, useMemo, useState } from "react";
import { api, patch, post } from "./api";
import type { ComputeInfo, ModelInfo, PromptItem, Session, ToastItem, User, SkillsBundle } from "./types";
import { DEFAULT_PLUGIN_ID, PLUGINS, type PluginCtx } from "./plugins";
import { THEMES, applyTheme, readTheme, type ThemeId } from "./theme";

export type ViewId = string;

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<ViewId>(DEFAULT_PLUGIN_ID);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [computes, setComputes] = useState<ComputeInfo[]>([]);
  const [defaultModel, setDefaultModel] = useState("group/smart-split");
  const [sessions, setSessions] = useState<Session[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState("");
  const [skillsData, setSkillsData] = useState<SkillsBundle>({ total: 0, categories: [], skills: [] });
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [prompts, setPrompts] = useState<PromptItem[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pendingPrompt, setPendingPrompt] = useState("");
  const [statusText, setStatusText] = useState("连接中…");
  const [theme, setTheme] = useState<ThemeId>(readTheme);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const notify = useCallback((text: string, type: ToastItem["type"] = "info") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, text, type }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3200);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const r = await api<{ user: User }>("/api/auth/me");
      setUser(r.user);
    } catch {
      /* ignore */
    }
  }, []);

  const refreshSessions = useCallback(async () => {
    const r = await api<{ sessions: Session[] }>("/api/sessions");
    setSessions(r.sessions);
    setCurrentSessionId((cur) => (cur && r.sessions.some((s) => s.id === cur) ? cur : r.sessions[0]?.id || ""));
    return r.sessions;
  }, []);

  const refreshSkills = useCallback(async () => {
    const r = await api<SkillsBundle>("/api/skills");
    setSkillsData({ total: r.total, categories: r.categories, skills: r.skills });
  }, []);

  const refreshMeta = useCallback(async () => {
    const [m, st] = await Promise.all([
      api<{ models: ModelInfo[]; computes: ComputeInfo[]; default: string }>("/api/models"),
      api<{ settings: Record<string, string>; prompts: PromptItem[] }>("/api/settings"),
    ]);
    setModels(m.models);
    setComputes(m.computes);
    setDefaultModel(m.default);
    setSettings(st.settings);
    setPrompts(st.prompts);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        try {
          await api("/api/auth/me");
        } catch (e: any) {
          if (e?.status === 401) await post("/api/auth/demo");
          else throw e;
        }
        const me = await api<{ user: User }>("/api/auth/me");
        if (cancelled) return;
        setUser(me.user);
        await refreshMeta();
        await refreshSkills();
        const ss = await refreshSessions();
        if (ss.length === 0) {
          const created = await post<{ session: Session }>("/api/sessions", {});
          if (!cancelled) {
            setSessions([created.session]);
            setCurrentSessionId(created.session.id);
          }
        }
        setStatusText("已连接 · Magpie + PubMed");
      } catch (e: any) {
        if (!cancelled) {
          setStatusText("连接失败");
          notify("初始化失败：" + (e?.message || String(e)), "bad");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [notify, refreshMeta, refreshSessions, refreshSkills]);

  const currentSession = sessions.find((s) => s.id === currentSessionId) || null;

  async function createSession() {
    try {
      const r = await post<{ session: Session }>("/api/sessions", {});
      setSessions((prev) => [r.session, ...prev]);
      setCurrentSessionId(r.session.id);
      setView("chat");
    } catch (e: any) {
      notify("新建会话失败：" + (e?.message || String(e)), "bad");
    }
  }

  async function deleteSession(id: string) {
    try {
      await api(`/api/sessions/${id}`, { method: "DELETE" });
      const rest = sessions.filter((s) => s.id !== id);
      setSessions(rest);
      if (currentSessionId === id) setCurrentSessionId(rest[0]?.id || "");
      notify("已删除会话");
    } catch (e: any) {
      notify("删除失败：" + (e?.message || String(e)), "bad");
    }
  }

  async function updateSession(id: string, body: Partial<Session>) {
    try {
      const r = await patch<{ session: Session }>(`/api/sessions/${id}`, body);
      setSessions((prev) => prev.map((s) => (s.id === id ? r.session : s)));
      return r.session;
    } catch (e: any) {
      notify("更新会话失败：" + (e?.message || String(e)), "bad");
      return null;
    }
  }

  async function toggleSkill(skillId: string) {
    if (!currentSession) {
      notify("请先新建/选择一个会话", "warn");
      return;
    }
    const has = currentSession.selected_skills.includes(skillId);
    const next = has ? currentSession.selected_skills.filter((x) => x !== skillId) : [...currentSession.selected_skills, skillId];
    await updateSession(currentSession.id, { selected_skills: next });
    notify(has ? "已取消技能挂载" : "已挂载到当前会话");
  }

  function sendToChat(prompt: string) {
    setPendingPrompt(prompt);
    setView("chat");
  }

  async function logout() {
    try {
      await post("/api/auth/logout");
    } catch {
      /* ignore */
    }
    window.location.reload();
  }

  const ctx: PluginCtx = useMemo(
    () => ({
      user,
      session: currentSession,
      sessions,
      models,
      computes,
      skills: skillsData.skills,
      skillsData,
      settings,
      prompts,
      notify,
      selectSession: setCurrentSessionId,
      newSession: createSession,
      deleteSession,
      updateSession,
      toggleSkill,
      refreshSessions,
      refreshUser,
      refreshSkills,
      refreshMeta,
      sendToChat,
      pendingPrompt,
      consumePendingPrompt: () => setPendingPrompt(""),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, currentSession, sessions, models, computes, skillsData, settings, prompts, notify, refreshSessions, refreshUser, refreshSkills, refreshMeta, pendingPrompt]
  );

  const active = PLUGINS.find((p) => p.id === view) || PLUGINS[0];

  if (loading) {
    return (
      <div className="center-screen">
        <div className="boot-card">
          <div className="logo big">◈</div>
          <h2>生信工作台</h2>
          <p>正在连接 FastAPI 后端 / Magpie / PubMed…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo">◈</span>
          <div>
            <b>生信工作台</b>
            <small>生信分析 · 插件化工作台</small>
          </div>
        </div>
        <nav className="topnav">
          {PLUGINS.map((n) => (
            <button key={n.id} className={"nav-tab" + (view === n.id ? " active" : "")} onClick={() => setView(n.id)} title={n.description}>
              <span className="ico">{n.icon}</span>
              {n.label}
            </button>
          ))}
        </nav>
        <div className="top-right">
          <select className="theme-select" value={theme} onChange={(e) => setTheme(e.target.value as ThemeId)} title="切换主题">
            {THEMES.map((t) => (
              <option key={t.id} value={t.id}>{t.label}</option>
            ))}
          </select>
          <button className="balance-pill" title="Biomamba bit 余额" onClick={() => setView("bit")}>
            ◉ {user ? user.balance.toFixed(2) : "—"} bit
          </button>
          <span className="user-chip" title={user?.email || ""}>{user?.name || "未登录"}</span>
          <button className="ghost-btn" onClick={logout} title="退出当前账号">退出</button>
        </div>
      </header>

      <main className={"main view-" + view}>{active.render(ctx)}</main>

      <footer className="statusbar">
        <span className="dot ok" /> {statusText}
        <span>场景：{active.label}</span>
        <span>会话：{currentSession?.title || "—"}</span>
        <span>模型：{currentSession?.model || defaultModel}</span>
        <span>插件：{PLUGINS.length} 个已注册</span>
        <span className="spacer">后端：FastAPI · 模型：Magpie · 文献：PubMed</span>
      </footer>

      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={"toast " + (t.type || "info")}>{t.text}</div>
        ))}
      </div>
    </div>
  );
}
