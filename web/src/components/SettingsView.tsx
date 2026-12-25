import { useEffect, useState } from "react";
import { api, post, put } from "../api";
import type { ModelInfo, PromptItem, ToastItem, User } from "../types";

type SystemInfo = {
  os: string;
  platform: string;
  python: string;
  python_path: string;
  r_available: boolean;
  node_available: boolean;
  conda_available: boolean;
};

type Props = {
  user: User | null;
  models: ModelInfo[];
  settings: Record<string, string>;
  prompts: PromptItem[];
  onRefreshMeta: () => Promise<void>;
  onRefreshUser: () => Promise<void>;
  notify: (text: string, type?: ToastItem["type"]) => void;
};

export default function SettingsView({ user, models, settings, prompts = [], onRefreshMeta, onRefreshUser, notify }: Props) {
  const [form, setForm] = useState({
    default_model: settings.default_model || "group/smart-split",
    default_compute: settings.default_compute || "local",
    pubmed_email: settings.pubmed_email || "",
  });
  const [system, setSystem] = useState<SystemInfo | null>(null);
  const isAdmin = !!user?.is_admin;
  const [activePromptId, setActivePromptId] = useState<number | null>(prompts[0]?.id ?? null);
  const [promptDraft, setPromptDraft] = useState({ label: "", body: "" });
  const [newPrompt, setNewPrompt] = useState({ scene: "chat", key: "", label: "", body: "" });

  useEffect(() => {
    setForm({
      default_model: settings.default_model || "group/smart-split",
      default_compute: settings.default_compute || "local",
      pubmed_email: settings.pubmed_email || "",
    });
  }, [settings]);

  useEffect(() => {
    api<{ system: SystemInfo }>("/api/settings").then((r) => setSystem(r.system)).catch(() => {});
  }, []);

  useEffect(() => {
    const p = prompts.find((x) => x.id === activePromptId) || prompts[0];
    if (p) {
      setActivePromptId(p.id);
      setPromptDraft({ label: p.label, body: p.body });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prompts]);

  async function saveSettings() {
    try {
      await put("/api/settings", form);
      notify("设置已保存", "ok");
      await onRefreshMeta();
    } catch (e: any) {
      notify("保存失败：" + (e?.message || String(e)), "bad");
    }
  }

  async function savePrompt() {
    if (activePromptId == null) return;
    try {
      await put(`/api/admin/prompts/${activePromptId}`, promptDraft);
      notify("提示词已保存", "ok");
      await onRefreshMeta();
    } catch (e: any) {
      notify("保存失败：" + (e?.message || String(e)), "bad");
    }
  }

  async function addPrompt() {
    if (!newPrompt.label.trim() || !newPrompt.body.trim()) {
      notify("标签和正文不能为空", "warn");
      return;
    }
    try {
      const r = await post<{ prompt: PromptItem }>("/api/admin/prompts", newPrompt);
      notify("提示词已新增", "ok");
      setNewPrompt({ scene: "chat", key: "", label: "", body: "" });
      await onRefreshMeta();
      setActivePromptId(r.prompt.id);
    } catch (e: any) {
      notify("新增失败：" + (e?.message || String(e)), "bad");
    }
  }

  const activePrompt = prompts.find((p) => p.id === activePromptId) || null;

  return (
    <div className="page settings-page">
      <div className="page-head">
        <div>
          <h2>设置</h2>
          <p className="muted">模型 / 默认参数 / 系统提示词（对话与自动执行场景）/ 账号与系统信息。</p>
        </div>
      </div>

      <div className="two-col">
        <div className="card">
          <h3>账号</h3>
          <div className="kv"><span>昵称</span><b>{user?.name || "—"}</b></div>
          <div className="kv"><span>邮箱</span><b>{user?.email || "—"}</b></div>
          <button className="btn sm" onClick={onRefreshUser}>刷新账号</button>

          <h3 style={{ marginTop: 18 }}>模型与 PubMed</h3>
          {!isAdmin && <p className="small muted">普通账号仅查看此处；管理员设置需要在启动后端前配置 YCFS_ADMIN_EMAIL。</p>}
          <label>默认模型
            <select disabled={!isAdmin} value={form.default_model} onChange={(e) => setForm({ ...form, default_model: e.target.value })}>
              {models.map((m) => <option key={m.id} value={m.id}>{m.label || m.id}</option>)}
            </select>
          </label>
          <label>默认算力
            <select disabled={!isAdmin} value={form.default_compute} onChange={(e) => setForm({ ...form, default_compute: e.target.value })}>
              <option value="local">local · 本机 Python/R</option>
              <option value="venv">venv · 本机 venv</option>
            </select>
          </label>
          <label>PubMed 联系邮箱（NCBI E-utilities）
            <input disabled={!isAdmin} value={form.pubmed_email} onChange={(e) => setForm({ ...form, pubmed_email: e.target.value })} placeholder="you@example.com" />
          </label>
          {isAdmin && <button className="btn primary" onClick={saveSettings}>保存设置</button>}
        </div>

        <div className="card">
          <h3>系统信息</h3>
          {!system && <div className="muted small">加载中…</div>}
          {system && (
            <>
              <div className="kv"><span>OS</span><b>{system.os}</b></div>
              <div className="kv"><span>Platform</span><b>{system.platform}</b></div>
              <div className="kv"><span>Python</span><b>{system.python}</b></div>
              <div className="kv"><span>Python 路径</span><b className="mono small">{system.python_path}</b></div>
              <div className="kv"><span>R</span><b>{system.r_available ? "可用" : "未检测到"}</b></div>
              <div className="kv"><span>Node</span><b>{system.node_available ? "可用" : "未检测到"}</b></div>
              <div className="kv"><span>conda</span><b>{system.conda_available ? "可用" : "未检测到"}</b></div>
            </>
          )}
          <div className="banner" style={{ marginTop: 12 }}>
            后端：FastAPI + SQLite；多 Agent：自动探测本机已安装的 CLI（DSH / Codex / Claude / Qoder / OpenCode / Gemini / Qwen / Copilot / Cursor / Aider / Goose / Crush / Droid）；DSH 运行于隔离 home，并只读复用本机 ~/.dsh 的模型配置；文献：NCBI PubMed E-utilities。
          </div>
        </div>
      </div>

      <div className="card">
        <div className="row wrap">
          <h3 style={{ margin: 0 }}>系统提示词</h3>
          <span className="muted small">场景：chat（对话）/ auto（自动执行）</span>
        </div>
        {!isAdmin && <div className="banner">系统提示词仅管理员可查看和修改。当前账号是普通用户。</div>}
        <div className="prompt-layout" hidden={!isAdmin}>
          <div className="prompt-list">
            {prompts.map((p) => (
              <button key={p.id} className={"prompt-item" + (p.id === activePromptId ? " active" : "")} onClick={() => { setActivePromptId(p.id); setPromptDraft({ label: p.label, body: p.body }); }}>
                <span className="chip">{p.scene}</span>
                <span>{p.label}</span>
              </button>
            ))}
          </div>
          <div className="prompt-editor">
            {activePrompt && (
              <>
                <div className="muted small">key: {activePrompt.key} · scene: {activePrompt.scene}</div>
                <label>标签<input value={promptDraft.label} onChange={(e) => setPromptDraft({ ...promptDraft, label: e.target.value })} /></label>
                <label>正文<textarea rows={9} value={promptDraft.body} onChange={(e) => setPromptDraft({ ...promptDraft, body: e.target.value })} /></label>
                <button className="btn primary" onClick={savePrompt}>保存当前提示词</button>
              </>
            )}
          </div>
        </div>

        {isAdmin && <>
        <div className="divider" />
        <h3>新增提示词片段</h3>
        <div className="form-grid">
          <label>场景
            <select value={newPrompt.scene} onChange={(e) => setNewPrompt({ ...newPrompt, scene: e.target.value })}>
              <option value="chat">chat</option>
              <option value="auto">auto</option>
            </select>
          </label>
          <label>key（可空）<input value={newPrompt.key} onChange={(e) => setNewPrompt({ ...newPrompt, key: e.target.value })} placeholder="custom" /></label>
          <label>标签<input value={newPrompt.label} onChange={(e) => setNewPrompt({ ...newPrompt, label: e.target.value })} /></label>
        </div>
        <label>正文<textarea rows={4} value={newPrompt.body} onChange={(e) => setNewPrompt({ ...newPrompt, body: e.target.value })} /></label>
        <button className="btn" onClick={addPrompt}>新增片段</button>
        </>}
      </div>
    </div>
  );
}
