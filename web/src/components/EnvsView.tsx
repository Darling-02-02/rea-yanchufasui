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

type SshHost = {
  id: string;
  name: string;
  alias: string;
  host: string;
  port: number;
  username: string;
  identity_file: string;
  source: "config" | "manual";
};

type SshData = {
  available: boolean;
  ssh_path: string;
  config_path: string;
  config_exists: boolean;
  config_count: number;
  hosts: SshHost[];
};

type SshResult = {
  ok: boolean;
  host_id: string;
  target?: string;
  exit_code: number | null;
  latency_ms?: number;
  duration_ms?: number;
  output?: string;
  stdout?: string;
  stderr?: string;
  error?: string;
};

const SAMPLE_YAML = `name: scrna\ndependencies:\n  - python=3.11\n  - scanpy\n  - anndata\n  - pip:\n      - scanpy\n`;

export default function EnvsView({ notify }: { notify: (text: string, type?: ToastItem["type"]) => void }) {
  const [data, setData] = useState<EnvResponse | null>(null);
  const [base, setBase] = useState("local");
  const [name, setName] = useState("");
  const [template, setTemplate] = useState("单细胞");
  const [yaml, setYaml] = useState(SAMPLE_YAML);
  const [creating, setCreating] = useState(false);
  const [ssh, setSsh] = useState<SshData | null>(null);
  const [sshSel, setSshSel] = useState("");
  const [sshResults, setSshResults] = useState<Record<string, SshResult>>({});
  const [sshTesting, setSshTesting] = useState("");
  const [sshCmd, setSshCmd] = useState("whoami; uname -a");
  const [sshOut, setSshOut] = useState("");
  const [sshRunning, setSshRunning] = useState(false);
  const [sshForm, setSshForm] = useState({ name: "", host: "", port: 22, username: "", identity_file: "" });

  async function loadSsh() {
    try {
      const r = await api<SshData>("/api/ssh/hosts");
      setSsh(r);
      setSshSel((prev) => (prev && r.hosts.some((h) => h.id === prev) ? prev : r.hosts[0]?.id || ""));
    } catch (e: any) {
      notify("加载 SSH 主机失败：" + (e?.message || String(e)), "bad");
    }
  }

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
    loadSsh();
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

  async function testSsh(id: string) {
    setSshTesting(id);
    try {
      const r = await post<SshResult>("/api/ssh/test", { id });
      setSshResults((prev) => ({ ...prev, [id]: r }));
      if (r.ok) notify(`SSH 连接成功：${r.target || id} · ${r.latency_ms}ms`, "ok");
      else notify("SSH 连接失败：" + (r.error || "未知错误"), "bad");
    } catch (e: any) {
      notify("SSH 连接失败：" + (e?.message || String(e)), "bad");
    } finally {
      setSshTesting("");
    }
  }

  async function addSsh() {
    if (!sshForm.host.trim()) {
      notify("请输入主机地址", "warn");
      return;
    }
    try {
      const r = await post<{ host: SshHost }>("/api/ssh/hosts", sshForm);
      notify("SSH 主机已保存：" + r.host.name, "ok");
      setSshForm({ name: "", host: "", port: 22, username: "", identity_file: "" });
      await loadSsh();
      setSshSel(r.host.id);
    } catch (e: any) {
      notify("保存失败：" + (e?.message || String(e)), "bad");
    }
  }

  async function removeSsh(id: string) {
    try {
      await del(`/api/ssh/hosts/${id}`);
      notify("SSH 主机已删除");
      await loadSsh();
    } catch (e: any) {
      notify("删除失败：" + (e?.message || String(e)), "bad");
    }
  }

  async function runSsh() {
    if (!sshSel) {
      notify("请先选择一台 SSH 主机", "warn");
      return;
    }
    if (!sshCmd.trim()) {
      notify("请输入远程命令", "warn");
      return;
    }
    setSshRunning(true);
    setSshOut("");
    try {
      const r = await post<SshResult>("/api/ssh/exec", { id: sshSel, command: sshCmd });
      setSshOut(
        `$ ${sshCmd}\n[exit ${r.exit_code ?? "—"}${r.duration_ms !== undefined ? " · " + r.duration_ms + "ms" : ""}]\n\n` +
        (r.stdout || "") + (r.stderr ? "\n[stderr]\n" + r.stderr : "")
      );
      if (!r.ok) notify("远程命令退出码非 0", "warn");
    } catch (e: any) {
      setSshOut(String(e?.message || e));
      notify("远程执行失败：" + (e?.message || String(e)), "bad");
    } finally {
      setSshRunning(false);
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
  const selectedSsh = ssh?.hosts.find((h) => h.id === sshSel) || null;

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

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h3>SSH 主机</h3>
          <div className="row">
            <span className={"chip " + (ssh?.available ? "ok" : "bad")}>{ssh?.available ? "OpenSSH 可用" : "未检测到 ssh"}</span>
            <button className="btn sm" onClick={loadSsh}>重新扫描</button>
          </div>
        </div>
        <p className="muted small">
          自动读取 <code>~/.ssh/config</code>，使用本机 SSH 密钥 / ssh-agent 登录；不保存密码。
          {ssh ? ` 当前发现 ${ssh.hosts.length} 台主机（配置文件 ${ssh.config_exists ? "已存在" : "不存在"}）。` : ""}
        </p>
        {ssh && !ssh.available && <div className="banner bad-text">未检测到 ssh 客户端，请先安装 OpenSSH（Windows 可在「可选功能」中启用）。</div>}

        <div className="two-col">
          <div>
            <div className="section-title">已发现的主机</div>
            {(ssh?.hosts || []).map((h) => {
              const res = sshResults[h.id];
              return (
                <div key={h.id} className={"env-row" + (sshSel === h.id ? " active" : "")} onClick={() => setSshSel(h.id)}>
                  <div className="env-main">
                    <b>{h.name}</b>
                    <small>
                      {h.username ? h.username + "@" : ""}{h.host}{h.port !== 22 ? ":" + h.port : ""} · {h.source === "config" ? "~/.ssh/config" : "手动"}{h.identity_file ? " · key" : ""}
                    </small>
                  </div>
                  {res && <span className={"chip " + (res.ok ? "ok" : "bad")}>{res.ok ? `${res.latency_ms}ms` : "失败"}</span>}
                  <button className="btn sm" onClick={(e) => { e.stopPropagation(); testSsh(h.id); }} disabled={sshTesting === h.id}>
                    {sshTesting === h.id ? "连接中…" : "测试连接"}
                  </button>
                  {h.source === "manual" && <button className="btn danger sm" onClick={(e) => { e.stopPropagation(); removeSsh(h.id); }}>删除</button>}
                </div>
              );
            })}
            {ssh && ssh.hosts.length === 0 && <div className="empty">未发现主机。可在 ~/.ssh/config 中配置，或在右侧手动添加。</div>}
            {sshResults[sshSel] && !sshResults[sshSel].ok && <div className="banner bad-text">{sshResults[sshSel].error}</div>}
          </div>

          <div>
            <div className="section-title">添加主机</div>
            <div className="form-row">
              <label>名称<input value={sshForm.name} onChange={(e) => setSshForm({ ...sshForm, name: e.target.value })} placeholder="如：实验室服务器" /></label>
              <label>主机<input value={sshForm.host} onChange={(e) => setSshForm({ ...sshForm, host: e.target.value })} placeholder="192.168.1.10 或 example.org" /></label>
            </div>
            <div className="form-row">
              <label>端口<input type="number" min={1} max={65535} value={sshForm.port} onChange={(e) => setSshForm({ ...sshForm, port: Number(e.target.value) })} /></label>
              <label>用户名<input value={sshForm.username} onChange={(e) => setSshForm({ ...sshForm, username: e.target.value })} placeholder="留空使用本机用户名" /></label>
            </div>
            <label>私钥路径（可选）<input value={sshForm.identity_file} onChange={(e) => setSshForm({ ...sshForm, identity_file: e.target.value })} placeholder="~/.ssh/id_ed25519" /></label>
            <button className="btn primary" onClick={addSsh}>保存主机</button>
          </div>
        </div>

        {selectedSsh && (
          <>
            <div className="section-title" style={{ marginTop: 12 }}>在 {selectedSsh.name} 上执行</div>
            <div className="row">
              <input style={{ flex: 1 }} value={sshCmd} onChange={(e) => setSshCmd(e.target.value)} placeholder="whoami; uname -a" />
              <button className="btn primary" onClick={runSsh} disabled={sshRunning}>{sshRunning ? "执行中…" : "执行"}</button>
            </div>
            {sshOut && <pre className="log-box" style={{ marginTop: 8 }}>{sshOut}</pre>}
          </>
        )}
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
