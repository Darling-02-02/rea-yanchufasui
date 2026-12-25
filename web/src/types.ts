export type User = {
  id: number;
  email: string;
  name: string;
  balance: number;
  is_admin?: boolean;
  created_at?: string;
};

export type Session = {
  id: string;
  title: string;
  model: string;
  compute: string;
  agent_auto: boolean;
  selected_skills: string[];
  created_at?: string;
  updated_at?: string;
};

export type Message = {
  id: number;
  role: "user" | "assistant";
  content: string;
  thinking: string;
  model?: string | null;
  created_at?: string;
};

export type Skill = {
  id: string;
  name: string;
  category: string;
  author: string;
  builtin: boolean;
  price: number;
  tags: string[];
  description: string;
  body?: string;
  created_at?: string;
};

export type SkillsBundle = {
  total: number;
  categories: { name: string; count: number }[];
  skills: Skill[];
};

export type AgentInfo = {
  id: string;
  label: string;
  available: boolean;
  hint?: string;
  path?: string;
};

export type ModelInfo = {
  id: string;
  label: string;
  owned_by?: string;
  context?: number;
  discount?: string;
  available?: boolean;
  hint?: string;
};

export type ComputeInfo = {
  id: string;
  label: string;
  note?: string;
};

export type EnvInfo = {
  id: string;
  name: string;
  kind: string;
  langs: string[];
  path?: string;
  status?: string;
};

export type TaskInfo = {
  id: string;
  session_id?: string | null;
  name: string;
  status: string;
  kind: string;
  started_at: string;
  finished_at?: string | null;
  duration?: string | null;
  env?: string | null;
  log: string;
};

export type LitProject = {
  id: string;
  name: string;
  keywords: string[];
  mode: string;
  count: number;
  years: string;
  status: string;
  created_at: string;
};

export type LitReport = {
  id: string;
  project_id: string;
  pmid?: string;
  title: string;
  authors: string;
  journal: string;
  year: string;
  abstract: string;
  summary: string;
  methods: string;
  findings: string[];
  boundary: string;
  url: string;
  created_at?: string;
};

export type LedgerItem = {
  id: number;
  kind: string;
  amount: number;
  balance_after: number;
  note: string;
  created_at: string;
};

export type PromptItem = {
  id: number;
  scene: string;
  key: string;
  label: string;
  body: string;
  updated_at: string;
};

export type ToastItem = {
  id: number;
  text: string;
  type?: "info" | "warn" | "bad" | "ok";
};
