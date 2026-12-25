import { useEffect, useState } from "react";
import { api, post } from "../api";
import type { AgentInfo, ToastItem } from "../types";

type AgentResult = {
  agent: string;
  label: string;
  ok: boolean;
  exit_code: number | null;
  error: string | null;
  output: string;
};

export default function OrchestrationView({ notify }: { notify: (text: string, type?: ToastItem["type"]) => void }) {
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [goal, setGoal] = useState("");
  const [mode, setMode] = useState<"parallel" | "sequential">("parallel");
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<AgentResult[]>([]);
  const [runId, setRunId] = useState("");
  const [showMissing, setShowMissing] = useState(false);

  async function loadAgents(announce = false) {
    try {
      const r = await api<{ agents: AgentInfo[] }>("/api/agents");
      setAgents(r.agents);
      setSelected((prev) => {
        if (prev.size) return prev;
        return new Set(r.agents.filter((a) => a.available).slice(0, 2).map((a) => a.id));
      });
      if (announce) {
        const n = r.agents.filter((a) => a.available).length;
        notify(`已重新扫描：发现 ${n} 个本机 Agent`, "ok");
      }
    } catch (e: any) {
      notify("加载 Agent 失败：" + (e?.message || String(e)), "bad");
    }
  }

  useEffect(() => {
    loadAgents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function run() {
    if (!goal.trim()) {
      notify("请先写编排目标", "warn");
      return;
    }
    if (selected.size === 0) {
      notify("至少选一个 Agent", "warn");
      return;
    }
    setRunning(true);
    setResults([]);
    setRunId("");
    try {
      const r = await post<{ run_id: string; results: AgentResult[] }>("/api/orchestrate", {
        goal,
        agents: [...selected],
        mode,
      });
      setResults(r.results);
      setRunId(r.run_id);
      notify(`编排完成：${r.results.length} 个 Agent`, "ok");
    } catch (e: any) {
      notify("编排失败：" + (e?.message || String(e)), "bad");
    } finally {
      setRunning(false);
    }
  }

  const available = agents.filter((a) => a.available);
  const visible = showMissing ? agents : available;
  const missingCount = agents.length - available.length;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>多 Agent 编排</h2>
          <p className="muted">工作台会自动扫描主机上已安装的 Agent CLI；选择多个 Agent，按并行或串行方式执行同一个目标，串行时后一个 Agent 会看到前一个的输出。</p>
        </div>
        <div className="row">
          <button className="btn" onClick={() => loadAgents(true)}>重新识别</button>
          <span className="chip">已识别 {available.length} 个本机 Agent</span>
        </div>
      </div>

      <div className="card">
        <div className="section-title">本机已发现的 Agent</div>
        {available.length === 0 && (
          <div className="banner bad-text">未在 PATH 中发现受支持的 Agent CLI。安装 dsh / codex / claude / opencode / qoder 等任一后点「重新识别」。</div>
        )}
        <div className="agent-grid">
          {visible.map((a) => (
            <label key={a.id} title={a.path || undefined} className={"agent-card" + (selected.has(a.id) ? " on" : "") + (!a.available ? " off" : "")}>
              <input type="checkbox" checked={selected.has(a.id)} disabled={!a.available} onChange={() => toggle(a.id)} />
              <span>
                <b>{a.label}</b>
                <small>{a.available ? (a.hint || "可用") : "未安装 / 不在 PATH"}</small>
              </span>
              <span className={"chip " + (a.available ? "ok" : "bad")}>{a.available ? "ready" : "missing"}</span>
            </label>
          ))}
        </div>
        {missingCount > 0 && (
          <button className="link-btn" style={{ marginTop: 8 }} onClick={() => setShowMissing((v) => !v)}>
            {showMissing ? "收起未安装项" : `显示未安装的 ${missingCount} 个支持项`}
          </button>
        )}

        <div className="form-row" style={{ marginTop: 10 }}>
          <label>编排模式
            <select value={mode} onChange={(e) => setMode(e.target.value as "parallel" | "sequential")}>
              <option value="parallel">并行 · 每个 Agent 独立执行</option>
              <option value="sequential">串行 · 前一个输出传给下一个</option>
            </select>
          </label>
          <label>说明
            <span className="small muted" style={{ paddingTop: 6 }}>最多同时挂 4 个 Agent；实际耗时取决于各 CLI。</span>
          </label>
        </div>

        <label>编排目标
          <textarea rows={5} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="例如：审阅这个 FastAPI 项目的权限边界，列出真实风险并给出修复顺序。" />
        </label>
        <div className="row">
          <button className="btn primary" onClick={run} disabled={running}>{running ? "编排运行中…（可能几分钟）" : "开始编排"}</button>
          {runId && <span className="muted small">run: {runId}</span>}
        </div>
      </div>

      {results.length > 0 && (
        <div className="orch-results">
          {results.map((r) => (
            <div key={r.agent} className="card">
              <div className="report-head">
                <div>
                  <h3>{r.label}</h3>
                  <div className="muted small">{r.agent} · exit {r.exit_code ?? "—"}</div>
                </div>
                <span className={"chip " + (r.ok ? "ok" : "bad")}>{r.ok ? "完成" : "失败"}</span>
              </div>
              {r.error && <div className="banner bad-text">{r.error}</div>}
              <pre className="log-box">{r.output || "（无输出）"}</pre>
            </div>
          ))}
        </div>
      )}

      <div className="banner">
        实现参考 Orca 的多 Agent 编排思路：统一 Agent 适配器、fan-out / sequential 两种拓扑、每个 Agent 独立工作目录与输出汇总。当前版本直接调用本地 Agent CLI。
      </div>
    </div>
  );
}
