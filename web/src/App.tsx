import { useCallback, useEffect, useState } from "react";
import { api, patch, post } from "./api";
import type {
  ComputeInfo,
  ModelInfo,
  PromptItem,
  Session,
  Skill,
  ToastItem,
  User,
} from "./types";
import ChatView from "./components/ChatView";
import SkillsView from "./components/SkillsView";
import EnvsView from "./components/EnvsView";
import CoderView from "./components/CoderView";
import FilesView from "./components/FilesView";
import LiteratureView from "./components/LiteratureView";
import TasksView from "./components/TasksView";
import BitView from "./components/BitView";
import MoreView from "./components/MoreView";
import SettingsView from "./components/SettingsView";

export type ViewId = "chat" | "skills" | "envs" | "coder" | "files" | "literature" | "tasks" | "bit" | "more" | "settings";

const NAV: { id: ViewId; label: string; icon: string }[] = [
  { id: "chat", label: "言出法随", icon: "◈" },
  { id: "skills", label: "技能", icon: "✦" },
  { id: "envs", label: "环境", icon: "▤" },
  { id: "coder", label: "代码者", icon: "⌘" },
  { id: "files", label: "文件", icon: "▢" },
  { id: "literature", label: "文献速递", icon: "▦" },
  { id: "tasks", label: "任务", icon: "◷" },
  { id: "bit", label: "Biomamba_bit", icon: "◉" },
  { id: "more", label: "更多", icon: "⋯" },
  { id: "settings", label: "设置", icon: "⚙" },
];

export type SkillsBundle = {
  total: number;
  categories: { name: string; count: number }[];
  skills: Skill[];
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<ViewId>("chat");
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

  if (loading) {
    return (
      <div className="center-screen">
        <div className="boot-card">
          <div className="logo big">◈</div>
          <h2>言出法随 · 复刻系统</h2>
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
            <b>言出法随</b>
            <small>REA 复刻系统 · 真实后端</small>
          </div>
        </div>
        <nav className="topnav">
          {NAV.map((n) => (
            <button key={n.id} className={"nav-tab" + (view === n.id ? " active" : "")} onClick={() => setView(n.id)}>
              <span className="ico">{n.icon}</span>
              {n.label}
            </button>
          ))}
        </nav>
        <div className="top-right">
          <button className="balance-pill" title="Biomamba bit 余额" onClick={() => setView("bit")}>
            ◉ {user ? user.balance.toFixed(2) : "—"} bit
          </button>
          <span className="user-chip" title={user?.email || ""}>{user?.name || "未登录"}</span>
          <button className="ghost-btn" onClick={logout} title="退出当前账号">退出</button>
        </div>
      </header>

      <main className={"main view-" + view}>
        {view === "chat" && (
          <ChatView
            user={user}
            session={currentSession}
            sessions={sessions}
            models={models}
            computes={computes}
            skills={skillsData.skills}
            onSelectSession={setCurrentSessionId}
            onNewSession={createSession}
            onDeleteSession={deleteSession}
            onUpdateSession={updateSession}
            onToggleSkill={toggleSkill}
            onRefreshSessions={refreshSessions}
            onRefreshUser={refreshUser}
            notify={notify}
            pendingPrompt={pendingPrompt}
            onConsumePendingPrompt={() => setPendingPrompt("")}
          />
        )}
        {view === "skills" && (
          <SkillsView
            data={skillsData}
            session={currentSession}
            onRefresh={refreshSkills}
            onToggleSkill={toggleSkill}
            notify={notify}
          />
        )}
        {view === "envs" && <EnvsView notify={notify} />}
        {view === "coder" && <CoderView session={currentSession} notify={notify} onRefreshUser={refreshUser} />}
        {view === "files" && <FilesView session={currentSession} notify={notify} />}
        {view === "literature" && <LiteratureView notify={notify} onSendToChat={sendToChat} />}
        {view === "tasks" && <TasksView notify={notify} />}
        {view === "bit" && <BitView user={user} onRefreshUser={refreshUser} notify={notify} />}
        {view === "more" && <MoreView notify={notify} />}
        {view === "settings" && (
          <SettingsView
            user={user}
            models={models}
            settings={settings}
            prompts={prompts}
            onRefreshMeta={refreshMeta}
            onRefreshUser={refreshUser}
            notify={notify}
          />
        )}
      </main>

      <footer className="statusbar">
        <span className="dot ok" /> {statusText}
        <span>场景：{NAV.find((n) => n.id === view)?.label}</span>
        <span>会话：{currentSession?.title || "—"}</span>
        <span>模型：{currentSession?.model || defaultModel}</span>
        <span>协议：<code>POST /api/chat</code> + <code>GET /api/stream</code> SSE</span>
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
