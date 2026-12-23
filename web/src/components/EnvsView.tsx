import { useEffect, useState } from "react";
import { api, del, post } from "../api";
import type { EnvInfo, ToastItem } from "../types";

type EnvResponse = {
  ok: boolean;
  base: string;
  envs: EnvInfo[];
  templates: string[];
  system: {
    os: string;
    platform: string;
    python: string;
    python_path: string;
    r_available: boolean;
    r_path: string;
    node_available: boolean;
    node_path: string;
    conda_available: boolean;
    conda_path: string;
  };
};

const SAMPLE_YAML = `name: scrna\ndependencies:\n  - python=3.11\n  - scanpy\n  - anndata\n  - pip:\n      - scanpy\n`;

export default function EnvsView({ notify }: { notify: (text: string, type?: ToastItem["type"]) => void }) {
  const [data, setData] = useState<EnvResponse | null>(null);
  const [base, setBase] = useState("local");
  const [name, setName] = useState("");
  const [template, setTemplate] = useState("单细胞");
  const [yaml, setYaml] = useState(SAMPLE_YAML);
  const [creating, setCreating] = useState(false);

  async function load() {
    try {
      const r = await api<EnvResponse>("/api/envs");
      setData(r);
      setBase(r.base || "local");
    } catch (e: any) {
      notify("加载环境失败：" + (e?.message || String(e)), "bad");
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function createEnv() {
    if (!name.trim()) {
      notify("请输入环境名", "warn");
      return;
    }
    setCreating(true);
    try {
      const r = await post<{ ok: boolean; env: EnvInfo }>("/api/envs", { name, template, yaml });
      notify("环境创建成功：" + r.env.name, "ok");
      setName("");
      await load();
    } catch (e: any) {
      notify("创建失败：" + (e?.message || String(e)), "bad");
    } finally {
      setCreating(false);
    }
  }

  async function removeEnv(id: string) {
    try {
      await del(`/api/envs/${id}`);
      notify("环境已删除");
      await load();
    } catch (e: any) {
      notify("删除失败：" + (e?.message || String(e)), "bad");
    }
  }

  function selectBase(v: string) {
    setBase(v);
    try {
      localStorage.setItem("dsapp_exec_env", v);
    } catch {
      /* ignore */
    }
    notify("基础环境选择已记录：" + v);
  }

  const sys = data?.system;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>环境</h2>
          <p className="muted">两层隔离：基础环境（系统 / conda / venv） + 对话私有层（后续扩展）。本机 Windows / Linux 通用。</p>
        </div>
        <button className="btn" onClick={load}>重新扫描</button>
      </div>

      <div className="stat-grid">
        <div className="stat-card"><span className="stat-k">操作系统</span><b>{sys?.os || "—"}</b><small>{sys?.platform || ""}</small></div>
        <div className="stat-card"><span className="stat-k">Python</span><b>{sys?.python || "—"}</b><small>{sys?.python_path || ""}</small></div>
        <div className="stat-card"><span className="stat-k">R</span><b>{sys?.r_available ? "可用" : "未检测到"}</b><small>{sys?.r_path || "需要 Rscript 在 PATH"}</small></div>
        <div className="stat-card"><span className="stat-k">Node</span><b>{sys?.node_available ? "可用" : "未检测到"}</b><small>{sys?.node_path || ""}</small></div>
        <div className="stat-card"><span className="stat-k">conda</span><b>{sys?.conda_available ? "可用" : "未检测到"}</b><small>{sys?.conda_path || "未安装时仅显示 venv"}</small></div>
      </div>

      <div className="two-col">
        <div className="card">
          <h3>基础环境</h3>
          <p className="muted small">当前会话默认使用这里选中的基础环境；本机代码执行使用系统 Python（venv 创建后可在下方看到路径）。</p>
          <select value={base} onChange={(e) => selectBase(e.target.value)} style={{ width: "100%" }}>
            <option value="local">local · 本机 Python/R</option>
            <option value="venv">venv · 使用已创建的 venv</option>
          </select>
          <div className="env-list">
            {(data?.envs || []).map((e) => (
              <div key={e.id} className={"env-row" + (base === e.id ? " active" : "")}>
                <div className="env-main">
                  <b>{e.name}</b>
                  <small>{e.langs?.join(" / ")} · {e.kind}{e.path ? " · " + e.path : ""}</small>
                </div>
                <span className={"chip " + (e.status === "ready" ? "ok" : "warn")}>{e.status || "ready"}</span>
                {e.kind === "venv" && <button className="btn danger sm" onClick={() => removeEnv(e.id)}>删除</button>}
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <h3>新建环境</h3>
          <p className="muted small">复刻版使用当前 Python 创建 venv（真实创建，可能需要几秒）；模板 / YAML 作为配置记录，不会自动 pip 安装重依赖。</p>
          <label>环境名<input value={name} onChange={(e) => setName(e.target.value)} placeholder="如：scrna-test" /></label>
          <label>内置模板
            <select value={template} onChange={(e) => setTemplate(e.target.value)}>
              {(data?.templates || []).map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label>环境配置（YAML）<textarea rows={7} value={yaml} onChange={(e) => setYaml(e.target.value)} /></label>
          <div className="row">
            <button className="btn primary" onClick={createEnv} disabled={creating}>{creating ? "创建中…" : "创建 venv 环境"}</button>
            <span className="muted small">创建目录：server/data/envs/&lt;name&gt;</span>
          </div>
        </div>
      </div>

      <div className="card">
        <h3>模板环境</h3>
        <div className="tpl-grid">
          {(data?.templates || []).map((t) => (
            <button key={t} className="tpl-btn" onClick={() => { setTemplate(t); setYaml(`name: ${t}\ndependencies:\n  - python=3.11\n  - pip\n`); notify("已填入模板：" + t); }}>{t}</button>
          ))}
        </div>
      </div>
    </div>
  );
}
