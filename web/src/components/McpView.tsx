import { useEffect, useMemo, useState } from "react";
import { api, post } from "../api";
import type { ToastItem } from "../types";

type McpServer = {
  id: string;
  name: string;
  description: string;
  builtin: boolean;
  status: string;
  error?: string;
  tools: number;
};

type McpTool = {
  server: string;
  name: string;
  description: string;
  inputSchema: {
    type?: string;
    properties?: Record<string, any>;
    required?: string[];
  };
};

function sampleArgs(schema: McpTool["inputSchema"]): string {
  const props = schema?.properties || {};
  const required = new Set(schema?.required || []);
  const out: Record<string, any> = {};
  for (const [key, spec] of Object.entries(props)) {
    if (!required.has(key) && spec?.default === undefined) continue;
    if (spec?.default !== undefined) out[key] = spec.default;
    else if (spec?.type === "array") out[key] = [];
    else if (spec?.type === "integer" || spec?.type === "number") out[key] = 0;
    else if (spec?.type === "boolean") out[key] = false;
    else out[key] = "";
  }
  return JSON.stringify(out, null, 2);
}

export default function McpView({ notify }: { notify: (text: string, type?: ToastItem["type"]) => void }) {
  const [servers, setServers] = useState<McpServer[]>([]);
  const [tools, setTools] = useState<McpTool[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeName, setActiveName] = useState("");
  const [argsText, setArgsText] = useState("{}");
  const [calling, setCalling] = useState(false);
  const [resultText, setResultText] = useState("");
  const [resultOk, setResultOk] = useState<boolean | null>(null);
  const [elapsed, setElapsed] = useState<number | null>(null);

  async function loadAll() {
    setLoading(true);
    try {
      const s = await api<{ servers: McpServer[] }>("/api/mcp/servers");
      setServers(s.servers);
      const t = await api<{ tools: McpTool[] }>("/api/mcp/tools");
      setTools(t.tools);
      if (!activeName && t.tools[0]) selectTool(t.tools[0]);
    } catch (e: any) {
      notify("加载 MCP 失败：" + (e?.message || String(e)), "bad");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function refresh() {
    setLoading(true);
    try {
      const s = await post<{ servers: McpServer[] }>("/api/mcp/refresh", {});
      setServers(s.servers);
      const t = await api<{ tools: McpTool[] }>("/api/mcp/tools");
      setTools(t.tools);
      notify(`已刷新：${t.tools.length} 个 MCP 工具`, "ok");
    } catch (e: any) {
      notify("刷新 MCP 失败：" + (e?.message || String(e)), "bad");
    } finally {
      setLoading(false);
    }
  }

  function selectTool(tool: McpTool) {
    setActiveName(tool.name);
    setArgsText(sampleArgs(tool.inputSchema));
    setResultText("");
    setResultOk(null);
    setElapsed(null);
  }

  const active = useMemo(() => tools.find((t) => t.name === activeName) || null, [tools, activeName]);

  async function callTool() {
    if (!active) return;
    let parsed: any;
    try {
      parsed = JSON.parse(argsText || "{}");
    } catch (e: any) {
      notify("参数不是合法 JSON：" + (e?.message || String(e)), "warn");
      return;
    }
    setCalling(true);
    setResultText("");
    setResultOk(null);
    const started = Date.now();
    try {
      const r = await post<{ ok: boolean; text: string; is_error?: boolean }>("/api/mcp/call", {
        server: active.server,
        tool: active.name,
        arguments: parsed,
      });
      setResultText(r.text || "（无输出）");
      setResultOk(!!r.ok);
      setElapsed(Date.now() - started);
      if (!r.ok) notify("工具返回错误", "warn");
    } catch (e: any) {
      setResultText(e?.message || String(e));
      setResultOk(false);
      setElapsed(Date.now() - started);
      notify("MCP 调用失败：" + (e?.message || String(e)), "bad");
    } finally {
      setCalling(false);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>生信 MCP</h2>
          <p className="muted">
            内置标准 stdio MCP 服务：PubMed / GEO / Ensembl / MyGene / UniProt / PDB / AlphaFold / KEGG / Reactome / STRING / g:Profiler / ClinicalTrials / Europe PMC / InterPro。
            对话与编排里的 DSH / Claude 会自动挂载这些工具。
          </p>
        </div>
        <div className="row">
          <span className="chip">{tools.length} 个工具</span>
          <button className="btn" onClick={refresh} disabled={loading}>{loading ? "扫描中…" : "刷新"}</button>
        </div>
      </div>

      <div className="two-col">
        <div className="card">
          <div className="section-title">MCP 服务器</div>
          {servers.map((s) => (
            <div key={s.id} className="mcp-server">
              <div className="row">
                <b>{s.name}</b>
                <span className={"chip " + (s.status === "ready" ? "ok" : s.status === "error" ? "bad" : "")}>{s.status}</span>
                {!s.builtin && <span className="chip">外部</span>}
              </div>
              <div className="small muted">{s.description}</div>
              {s.error && <div className="banner bad-text">{s.error}</div>}
              <div className="small muted">工具 {s.tools} 个</div>
            </div>
          ))}
          <div className="section-title" style={{ marginTop: 12 }}>工具列表</div>
          <div className="mcp-tools">
            {tools.map((t) => (
              <button key={t.server + ":" + t.name} className={"mcp-tool" + (activeName === t.name ? " on" : "")} onClick={() => selectTool(t)} title={t.description}>
                <b>{t.name}</b>
                <small>{t.description}</small>
              </button>
            ))}
            {tools.length === 0 && <div className="empty">尚未发现工具。点「刷新」重试。</div>}
          </div>
        </div>

        <div className="card">
          {!active && <div className="empty">选择左侧一个工具，填写参数并调用。</div>}
          {active && (
            <>
              <div className="row">
                <h3 style={{ margin: 0 }}>{active.name}</h3>
                <span className="chip">{active.server}</span>
              </div>
              <p className="muted">{active.description}</p>
              <label>参数（JSON）
                <textarea rows={8} value={argsText} onChange={(e) => setArgsText(e.target.value)} spellCheck={false} />
              </label>
              <div className="row">
                <button className="btn primary" onClick={callTool} disabled={calling}>{calling ? "调用中…" : "调用工具"}</button>
                {resultOk !== null && (
                  <>
                    <span className={"chip " + (resultOk ? "ok" : "bad")}>{resultOk ? "成功" : "失败"}</span>
                    {elapsed !== null && <span className="small muted">{elapsed} ms</span>}
                  </>
                )}
              </div>
              {resultText && <pre className="log-box" style={{ marginTop: 8 }}>{resultText}</pre>}
              <div className="small muted" style={{ marginTop: 10 }}>
                DSH / Claude 的 MCP 配置由工作台自动生成，位置：隔离 DSH home / data/mcp-claude.json。
              </div>
            </>
          )}
        </div>
      </div>

      <div className="banner">
        这是真正的 Model Context Protocol：工作台通过 stdio JSON-RPC 2.0 连接生信服务（initialize → tools/list → tools/call），既可以在本页直接调用，也会作为 MCP 工具注入到 Agent 会话中。外部 MCP 可在数据目录的 <code>mcp-servers.json</code> 中追加。
      </div>
    </div>
  );
}
