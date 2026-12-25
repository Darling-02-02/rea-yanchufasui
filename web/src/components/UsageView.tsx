import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import type { AgentInfo, ToastItem } from "../types";

type UsageDetail = {
  model?: string;
  content_len?: number;
  thinking_len?: number;
  language?: string;
  duration_ms?: number;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  } | null;
};
type UsageItem = { id: number; kind: string; detail: UsageDetail; created_at: string };
type UsageResponse = {
  ok: boolean;
  agents: AgentInfo[];
  default_agent: string;
  calls: number;
  items: UsageItem[];
};

const KIND_LABEL: Record<string, string> = {
  model_call: "Agent 调用",
  agent_call: "编排调用",
  task_compute: "代码任务",
};

export default function UsageView({ notify }: { notify: (text: string, type?: ToastItem["type"]) => void }) {
  const [data, setData] = useState<UsageResponse | null>(null);
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    try {
      setData(await api<UsageResponse>("/api/usage"));
    } catch (e: any) {
      notify("加载用量失败：" + (e?.message || String(e)), "bad");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const totals = useMemo(() => {
    const items = data?.items || [];
    let prompt = 0, completion = 0, chars = 0;
    for (const x of items) {
      prompt += Number(x.detail?.usage?.prompt_tokens || 0);
      completion += Number(x.detail?.usage?.completion_tokens || 0);
      chars += Number(x.detail?.content_len || 0);
    }
    return { prompt, completion, chars, calls: items.length };
  }, [data]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>Agent 用量</h2>
          <p className="muted">DSH / Codex / Claude / OpenCode 等 Agent 直接以本地 CLI 运行，这里记录调用与输出。</p>
        </div>
        <button className="btn" onClick={load} disabled={loading}>{loading ? "刷新中…" : "刷新"}</button>
      </div>

      <div className="stat-grid">
        <div className="stat-card"><span className="stat-k">Agent 运行时</span><b>{(data?.agents || []).filter((a) => a.available).length} / {(data?.agents || []).length} 可用</b><small>{(data?.agents || []).filter((a) => a.available).map((a) => a.label).join(" · ") || "未检测到"}</small></div>
        <div className="stat-card"><span className="stat-k">默认 Agent</span><b>{data?.default_agent || "dsh"}</b><small>可在设置中切换</small></div>
        <div className="stat-card"><span className="stat-k">记录调用</span><b>{totals.calls}</b><small>最近 100 条</small></div>
        <div className="stat-card"><span className="stat-k">Token 合计</span><b>{totals.prompt + totals.completion}</b><small>输入 {totals.prompt} · 输出 {totals.completion}</small></div>
      </div>

      <div className="card">
        <h3>调用记录</h3>
        <table className="tbl">
          <thead><tr><th>时间</th><th>类型</th><th>模型 / 语言</th><th>输出字符</th><th>思维链</th><th>Tokens</th></tr></thead>
          <tbody>
            {(data?.items || []).map((x) => (
              <tr key={x.id}>
                <td className="muted">{x.created_at?.slice(5, 16).replace("T", " ")}</td>
                <td><span className="chip">{KIND_LABEL[x.kind] || x.kind}</span></td>
                <td>{(x.detail as any)?.model || (x.detail as any)?.agent || x.detail?.language || "—"}</td>
                <td className="mono">{x.detail?.content_len ?? (x.detail as any)?.output_len ?? "—"}</td>
                <td className="mono">{x.detail?.thinking_len ?? "—"}</td>
                <td className="mono">{x.detail?.usage?.total_tokens ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {(data?.items || []).length === 0 && <div className="empty">还没有调用记录。去「灵敏度加满的工作台」发一条消息，或运行一段代码。</div>}
      </div>

      <div className="banner">
        说明：这里只记录调用元数据（Agent、字符数、tokens）。各 Agent 自己的账号与费用由对应 CLI 管理。
      </div>
    </div>
  );
}
