import { useEffect, useState } from "react";
import { api, del, post } from "../api";
import type { LitProject, LitReport, ToastItem } from "../types";

type Props = {
  notify: (text: string, type?: ToastItem["type"]) => void;
  onSendToChat: (prompt: string) => void;
};

export default function LiteratureView({ notify, onSendToChat }: Props) {
  const [projects, setProjects] = useState<LitProject[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [reports, setReports] = useState<LitReport[]>([]);
  const [selectedReportId, setSelectedReportId] = useState("");
  const [name, setName] = useState("");
  const [keywords, setKeywords] = useState("");
  const [mode, setMode] = useState("精读");
  const [count, setCount] = useState(5);
  const [years, setYears] = useState("2023-2026");
  const [loading, setLoading] = useState(false);
  const [pane, setPane] = useState<"literature" | "knowledge">("literature");

  async function loadProjects() {
    try {
      const r = await api<{ projects: LitProject[] }>("/api/literature/projects");
      setProjects(r.projects);
      if (!selectedProjectId && r.projects[0]) {
        setSelectedProjectId(r.projects[0].id);
        loadProject(r.projects[0].id);
      }
    } catch (e: any) {
      notify("加载文献项目失败：" + (e?.message || String(e)), "bad");
    }
  }

  async function loadProject(pid: string) {
    try {
      const r = await api<{ project: LitProject; reports: LitReport[] }>(`/api/literature/projects/${pid}`);
      setReports(r.reports);
      setSelectedReportId(r.reports[0]?.id || "");
    } catch (e: any) {
      notify("加载报告失败：" + (e?.message || String(e)), "bad");
    }
  }

  useEffect(() => {
    loadProjects();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function search() {
    const kw = keywords.trim();
    if (!kw) {
      notify("请输入 PubMed 关键词", "warn");
      return;
    }
    setLoading(true);
    try {
      const r = await post<{ project: LitProject; reports: LitReport[] }>("/api/literature/projects", {
        name: name.trim() || kw,
        keywords: kw,
        mode,
        count,
        years,
      });
      notify(`PubMed 检索完成：返回 ${r.reports.length} 篇`, "ok");
      setProjects((p) => [r.project, ...p]);
      setSelectedProjectId(r.project.id);
      setReports(r.reports);
      setSelectedReportId(r.reports[0]?.id || "");
      setName("");
    } catch (e: any) {
      notify("PubMed 检索失败：" + (e?.message || String(e)), "bad");
    } finally {
      setLoading(false);
    }
  }

  async function removeProject(pid: string) {
    try {
      await del(`/api/literature/projects/${pid}`);
      const rest = projects.filter((p) => p.id !== pid);
      setProjects(rest);
      if (selectedProjectId === pid) {
        setSelectedProjectId(rest[0]?.id || "");
        if (rest[0]) loadProject(rest[0].id);
        else setReports([]);
      }
      notify("项目已删除");
    } catch (e: any) {
      notify("删除失败：" + (e?.message || String(e)), "bad");
    }
  }

  const report = reports.find((r) => r.id === selectedReportId) || null;

  function downloadMarkdown() {
    if (!report) return;
    const md = [
      `# ${report.title}`,
      "",
      `- PMID: ${report.pmid || "—"}`,
      `- 作者: ${report.authors || "—"}`,
      `- 期刊/年份: ${report.journal || "—"} / ${report.year || "—"}`,
      `- 链接: ${report.url || "—"}`,
      "",
      "## 摘要",
      report.abstract || "（无摘要）",
      "",
      "## 摘要级要点",
      report.summary || "—",
      "",
      "## 方法线索",
      report.methods || "—",
      "",
      "## 发现",
      ...(report.findings || []).map((f) => `- ${f}`),
      "",
      "## 证据边界",
      report.boundary || "—",
    ].join("\n");
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `pubmed-${report.pmid || report.id}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    notify("已下载 Markdown（PubMed 摘要级报告）", "ok");
  }

  return (
    <div className="page literature-page">
      <div className="page-head">
        <div>
          <h2>RAG 库速递</h2>
          <p className="muted">文献检索与知识库检索增强：文献走真实 NCBI E-utilities，知识库为后续接入位。</p>
        </div>
        {pane === "literature" && <button className="btn" onClick={loadProjects}>刷新项目</button>}
      </div>

      <div className="cat-chips" style={{ marginBottom: 10 }}>
        <button className={"chip-btn" + (pane === "literature" ? " on" : "")} onClick={() => setPane("literature")}>文献</button>
        <button className={"chip-btn" + (pane === "knowledge" ? " on" : "")} onClick={() => setPane("knowledge")}>知识库</button>
      </div>

      {pane === "knowledge" && (
        <div className="two-col">
          <div className="card">
            <h3>知识库检索</h3>
            <p className="muted">知识库接入位：后续可接入本地或云端向量库，对上传的文档做切片、向量化与检索增强，并把命中片段送入分析会话。</p>
            <div className="form-row">
              <label>知识库名称<input placeholder="如：实验室项目文档" disabled /></label>
              <label>嵌入模型
                <select disabled>
                  <option>bge-m3</option>
                  <option>text-embedding-3-large</option>
                  <option>自定义</option>
                </select>
              </label>
            </div>
            <label>文档目录<input placeholder="接入后从会话工作区或指定目录导入" disabled /></label>
            <div className="row">
              <button className="btn primary" disabled>接入知识库（待实现）</button>
              <span className="chip">待接入</span>
            </div>
          </div>
          <div className="card">
            <h3>预留能力</h3>
            <div className="report-block"><div className="k">文档入库</div><div className="v">PDF / Markdown / TXT / DOCX 解析、切片与元数据。</div></div>
            <div className="report-block"><div className="k">向量检索</div><div className="v">相似度召回、重排与引用来源回溯。</div></div>
            <div className="report-block"><div className="k">RAG 注入</div><div className="v">把命中片段按 token 预算注入 Agent 上下文。</div></div>
            <div className="report-block boundary"><div className="k">当前边界</div><div className="v">此页只是占位，不会上传或索引任何文件；文献页功能不受影响。</div></div>
          </div>
        </div>
      )}

      {pane === "literature" && (
      <div className="lit-layout">
        <div className="lit-left">
          <div className="card">
            <h3>新建 PubMed 检索</h3>
            <label>项目名<input value={name} onChange={(e) => setName(e.target.value)} placeholder="如：单细胞空间转录组" /></label>
            <label>关键词（多个用逗号分隔）<input value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="single-cell, spatial transcriptomics" /></label>
            <div className="form-row">
              <label>阅读方式
                <select value={mode} onChange={(e) => setMode(e.target.value)}>
                  <option>精读</option>
                  <option>略读</option>
                </select>
              </label>
              <label>篇数
                <input type="number" min={1} max={20} value={count} onChange={(e) => setCount(Number(e.target.value))} />
              </label>
              <label>年份
                <input value={years} onChange={(e) => setYears(e.target.value)} placeholder="2023-2026" />
              </label>
            </div>
            <button className="btn primary" onClick={search} disabled={loading}>{loading ? "检索 PubMed 中…" : "启动检索"}</button>
            <p className="small muted">说明：检索受 NCBI 速率限制；默认最多 20 篇，摘要级报告不能替代全文精读。</p>
          </div>

          <div className="card">
            <h3>我的检索项目</h3>
            {projects.length === 0 && <div className="empty">还没有检索项目。</div>}
            {projects.map((p) => (
              <div
                key={p.id}
                className={"proj-row" + (p.id === selectedProjectId ? " active" : "")}
                onClick={() => { setSelectedProjectId(p.id); loadProject(p.id); }}
              >
                <div className="proj-main">
                  <b>{p.name}</b>
                  <small>{p.keywords.join(" · ")} · {p.mode} · {p.count} 篇 · {p.years}</small>
                </div>
                <span className="chip ok">{p.status}</span>
                <button className="icon-btn" title="删除项目" onClick={(e) => { e.stopPropagation(); removeProject(p.id); }}>×</button>
              </div>
            ))}
          </div>
        </div>

        <div className="lit-right">
          <div className="card report-card">
            {!report && <div className="empty">在左侧启动检索后，这里会显示 PubMed 报告。</div>}
            {report && (
              <>
                <div className="report-head">
                  <div>
                    <h3>{report.title}</h3>
                    <div className="muted small">{report.authors}</div>
                    <div className="muted small">{report.journal} · {report.year} · PMID {report.pmid}</div>
                  </div>
                  <div className="row wrap">
                    <button className="btn sm primary" onClick={downloadMarkdown}>下载 Markdown</button>
                    <button className="btn sm" onClick={() => onSendToChat(`请基于这篇 PubMed 文献继续分析：${report.title}（PMID ${report.pmid}）。\n摘要：${report.abstract.slice(0, 1800)}`)}>转入分析会话</button>
                    <a className="btn sm" href={report.url} target="_blank" rel="noreferrer">原文</a>
                  </div>
                </div>
                <div className="report-tabs">
                  {reports.map((r) => (
                    <button key={r.id} className={"chip-btn" + (r.id === selectedReportId ? " on" : "")} onClick={() => setSelectedReportId(r.id)}>
                      PMID {r.pmid}
                    </button>
                  ))}
                </div>
                <div className="report-block"><div className="k">研究问题 / 摘要</div><div className="v">{report.abstract || "（PubMed 未提供摘要）"}</div></div>
                <div className="report-block"><div className="k">摘要级要点</div><div className="v">{report.summary}</div></div>
                <div className="report-block"><div className="k">方法线索（摘要抽取）</div><div className="v">{report.methods}</div></div>
                <div className="report-block"><div className="k">主要发现（摘要句）</div><ul>{report.findings.map((f, i) => <li key={i}>{f}</li>)}</ul></div>
                <div className="report-block boundary"><div className="k">证据边界</div><div className="v">{report.boundary}</div></div>
              </>
            )}
          </div>
        </div>
      </div>
      )}
    </div>
  );
}
