import type { ReactNode } from "react";
import type {
  ComputeInfo,
  ModelInfo,
  PromptItem,
  Session,
  Skill,
  SkillsBundle,
  ToastItem,
  User,
} from "./types";
import ChatView from "./components/ChatView";
import SkillsView from "./components/SkillsView";
import EnvsView from "./components/EnvsView";
import CoderView from "./components/CoderView";
import FilesView from "./components/FilesView";
import OrchestrationView from "./components/OrchestrationView";
import McpView from "./components/McpView";
import LiteratureView from "./components/LiteratureView";
import TasksView from "./components/TasksView";
import UsageView from "./components/UsageView";
import SettingsView from "./components/SettingsView";

export type PluginCtx = {
  user: User | null;
  session: Session | null;
  sessions: Session[];
  models: ModelInfo[];
  computes: ComputeInfo[];
  skills: Skill[];
  skillsData: SkillsBundle;
  settings: Record<string, string>;
  prompts: PromptItem[];
  notify: (text: string, type?: ToastItem["type"]) => void;
  selectSession: (id: string) => void;
  newSession: () => void;
  deleteSession: (id: string) => void;
  updateSession: (id: string, body: Partial<Session>) => Promise<Session | null>;
  toggleSkill: (id: string) => void;
  refreshSessions: () => Promise<Session[]>;
  refreshUser: () => Promise<void>;
  refreshSkills: () => Promise<void>;
  refreshMeta: () => Promise<void>;
  sendToChat: (prompt: string) => void;
  pendingPrompt: string;
  consumePendingPrompt: () => void;
};

export type WorkbenchPlugin = {
  id: string;
  label: string;
  icon: string;
  order: number;
  description: string;
  render: (ctx: PluginCtx) => ReactNode;
};

/**
 * Every workbench area is a plugin descriptor. Adding a module means adding one
 * entry here (and, if needed, a renderer); the shell only knows the registry.
 */
export const PLUGINS: WorkbenchPlugin[] = [
  {
    id: "chat",
    label: "对话",
    icon: "◈",
    order: 10,
    description: "会话、多 Agent 流式对话、技能挂载与自动执行",
    render: (c: PluginCtx) => (
      <ChatView
        user={c.user}
        session={c.session}
        sessions={c.sessions}
        models={c.models}
        computes={c.computes}
        skills={c.skills}
        onSelectSession={c.selectSession}
        onNewSession={c.newSession}
        onDeleteSession={c.deleteSession}
        onUpdateSession={c.updateSession}
        onToggleSkill={c.toggleSkill}
        onRefreshSessions={c.refreshSessions}
        onRefreshUser={c.refreshUser}
        notify={c.notify}
        pendingPrompt={c.pendingPrompt}
        onConsumePendingPrompt={c.consumePendingPrompt}
      />
    ),
  },
  {
    id: "skills",
    label: "技能",
    icon: "✦",
    order: 20,
    description: "技能库、分类、上传与按会话挂载",
    render: (c: PluginCtx) => (
      <SkillsView
        data={c.skillsData}
        session={c.session}
        onRefresh={c.refreshSkills}
        onToggleSkill={c.toggleSkill}
        notify={c.notify}
      />
    ),
  },
  {
    id: "envs",
    label: "环境",
    icon: "▤",
    order: 30,
    description: "基础环境、venv、模板与系统探测",
    render: (c: PluginCtx) => <EnvsView notify={c.notify} />,
  },
  {
    id: "coder",
    label: "代码者",
    icon: "⌘",
    order: 40,
    description: "跨平台代码执行与 Notebook",
    render: (c: PluginCtx) => <CoderView session={c.session} notify={c.notify} onRefreshUser={c.refreshUser} />,
  },
  {
    id: "orchestrate",
    label: "编排",
    icon: "⇄",
    order: 45,
    description: "多 Agent 并行/串行编排（DSH / Codex / Claude / OpenCode）",
    render: (c: PluginCtx) => <OrchestrationView notify={c.notify} />,
  },
  {
    id: "mcp",
    label: "MCP",
    icon: "⊛",
    order: 47,
    description: "生信 MCP 服务器与工具（PubMed / GEO / Ensembl / UniProt / PDB / KEGG …）",
    render: (c: PluginCtx) => <McpView notify={c.notify} />,
  },
  {
    id: "files",
    label: "文件",
    icon: "▢",
    order: 50,
    description: "会话工作区文件上传、列表与下载",
    render: (c: PluginCtx) => <FilesView session={c.session} notify={c.notify} />,
  },
  {
    id: "literature",
    label: "文献速递",
    icon: "▦",
    order: 60,
    description: "真实 PubMed 检索与摘要级证据报告",
    render: (c: PluginCtx) => <LiteratureView notify={c.notify} onSendToChat={c.sendToChat} />,
  },
  {
    id: "tasks",
    label: "任务",
    icon: "◷",
    order: 70,
    description: "执行历史、日志与停止",
    render: (c: PluginCtx) => <TasksView notify={c.notify} />,
  },
  {
    id: "usage",
    label: "用量",
    icon: "◔",
    order: 80,
    description: "各 Agent 调用与用量记录",
    render: (c: PluginCtx) => <UsageView notify={c.notify} />,
  },
  {
    id: "settings",
    label: "设置",
    icon: "⚙",
    order: 90,
    description: "账号、模型、PubMed 与管理提示词",
    render: (c: PluginCtx) => (
      <SettingsView
        user={c.user}
        models={c.models}
        settings={c.settings}
        prompts={c.prompts}
        onRefreshMeta={c.refreshMeta}
        onRefreshUser={c.refreshUser}
        notify={c.notify}
      />
    ),
  },
].sort((a, b) => a.order - b.order);

export const DEFAULT_PLUGIN_ID = "chat";
