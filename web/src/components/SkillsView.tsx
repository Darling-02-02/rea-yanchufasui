import { useEffect, useMemo, useRef, useState } from "react";
import { api, del, post } from "../api";
import type { Session, Skill, SkillsBundle, ToastItem } from "../types";

type Props = {
  data: SkillsBundle;
  session: Session | null;
  onRefresh: () => Promise<void>;
  onToggleSkill: (skillId: string) => void;
  notify: (text: string, type?: ToastItem["type"]) => void;
};

export default function SkillsView({ data, session, onRefresh, onToggleSkill, notify }: Props) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [activeId, setActiveId] = useState<string>(data.skills[0]?.id || "");
  const [detail, setDetail] = useState<Skill | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: "", category: "通用科研工具", author: "", description: "", tags: "", body: "" });
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!activeId && data.skills[0]) setActiveId(data.skills[0].id);
  }, [data.skills, activeId]);

  useEffect(() => {
    if (!activeId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const r = await api<{ skill: Skill }>(`/api/skills/${activeId}`);
        if (!cancelled) setDetail(r.skill);
      } catch (e: any) {
        if (!cancelled) notify("加载技能详情失败：" + (e?.message || String(e)), "bad");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeId, notify]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.skills.filter((s) => {
      if (category && s.category !== category) return false;
      if (!q) return true;
      return (s.name + " " + s.description + " " + s.tags.join(" ") + " " + s.category).toLowerCase().includes(q);
    });
  }, [data.skills, query, category]);

  async function createSkill() {
    if (!form.name.trim() || !form.body.trim()) {
      notify("技能名和正文不能为空", "warn");
      return;
    }
    try {
      const r = await post<{ skill: Skill }>("/api/skills", form);
      notify("技能已创建：" + r.skill.name, "ok");
      setShowCreate(false);
      setForm({ name: "", category: "通用科研工具", author: "", description: "", tags: "", body: "" });
      await onRefresh();
      setActiveId(r.skill.id);
    } catch (e: any) {
      notify("创建失败：" + (e?.message || String(e)), "bad");
    }
  }

  async function uploadSkill(file: File) {
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await post<{ created: Skill[] }>("/api/skills/upload", fd);
      notify("已导入 " + r.created.length + " 个技能", "ok");
      await onRefresh();
      if (r.created[0]) setActiveId(r.created[0].id);
    } catch (e: any) {
      notify("导入失败：" + (e?.message || String(e)), "bad");
    }
  }

  async function importHostSkills() {
    try {
      const r = await post<{ scanned: number; imported: number; updated: number; skipped: number }>("/api/skills/import-host");
      notify(`已扫描 ${r.scanned} 个本机技能：新增 ${r.imported}，更新 ${r.updated}，已存在 ${r.skipped}`, "ok");
      await onRefresh();
    } catch (e: any) {
      notify("导入本机技能失败：" + (e?.message || String(e)), "bad");
    }
  }

  async function forkSkill(id: string) {
    try {
      const r = await post<{ skill: Skill }>(`/api/skills/${id}/fork`);
      notify("已另存为我的：" + r.skill.name, "ok");
      await onRefresh();
      setActiveId(r.skill.id);
    } catch (e: any) {
      notify("另存失败：" + (e?.message || String(e)), "bad");
    }
  }

  async function deleteSkill(id: string) {
    try {
      await del(`/api/skills/${id}`);
      notify("技能已删除");
      await onRefresh();
      if (activeId === id) setActiveId("");
    } catch (e: any) {
      notify("删除失败：" + (e?.message || String(e)), "bad");
    }
  }

  const selected = new Set(session?.selected_skills || []);

  return (
    <div className="page skills-page">
      <div className="page-head">
        <div>
          <h2>技能库</h2>
          <p className="muted">
            共 {data.total} 条 · 当前筛选 {filtered.length} 条 · 已挂载 {selected.size} 条
            {!session && <span className="warn-text"> · 请先选择会话</span>}
          </p>
        </div>
        <div className="head-actions">
          <button className="btn" onClick={importHostSkills} title="扫描本机 DSH / Agent / Claude / Codex / OpenCode 技能目录">导入本机技能</button>
          <button className="btn" onClick={() => fileRef.current?.click()}>上传技能包</button>
          <input
            ref={fileRef}
            type="file"
            accept=".md,.txt,.zip"
            style={{ display: "none" }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) uploadSkill(f);
              e.target.value = "";
            }}
          />
          <button className="btn primary" onClick={() => setShowCreate((v) => !v)}>{showCreate ? "收起表单" : "新建技能"}</button>
        </div>
      </div>

      <div className="banner">
        Skill 是封装好、可被 Agent 调用的独立能力单元；<b>按对话挂载</b>，全部技能都包含在软件内，不分免费/收费。首次打开会自动导入本机已有的 Agent 技能，也可手动点「导入本机技能」；内置技能只读，可「另存为我的」再改。
      </div>

      {showCreate && (
        <div className="card create-card">
          <div className="form-grid">
            <label>技能名<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="如：my-rnaseq-flow" /></label>
            <label>分类
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {(data.categories.length ? data.categories.map((c) => c.name) : ["通用科研工具"]).map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label>作者<input value={form.author} onChange={(e) => setForm({ ...form, author: e.target.value })} placeholder="留空使用当前账号" /></label>
            <label>标签<input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="逗号分隔：RNA-seq, DESeq2" /></label>
          </div>
          <label>简介<input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="一句话说明技能用途" /></label>
          <label>技能正文（SKILL.md）
            <textarea rows={7} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="# 技能名&#10;&#10;步骤、输入、输出、约束…" />
          </label>
          <div className="row">
            <button className="btn primary" onClick={createSkill}>保存技能</button>
            <button className="btn" onClick={() => setShowCreate(false)}>取消</button>
          </div>
        </div>
      )}

      <div className="skills-layout">
        <div className="card skills-list-card">
          <div className="filter-row">
            <input className="search" placeholder="搜索技能名 / 简介 / 标签…" value={query} onChange={(e) => setQuery(e.target.value)} />
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">全部分类</option>
              {data.categories.map((c) => <option key={c.name} value={c.name}>{c.name} · {c.count}</option>)}
            </select>
          </div>
          <div className="cat-chips">
            <button className={"chip-btn" + (!category ? " on" : "")} onClick={() => setCategory("")}>全部</button>
            {data.categories.map((c) => (
              <button key={c.name} className={"chip-btn" + (category === c.name ? " on" : "")} onClick={() => setCategory(c.name)}>
                {c.name} · {c.count}
              </button>
            ))}
          </div>
          <div className="skill-list">
            {filtered.map((s) => (
              <div key={s.id} className={"skill-row" + (s.id === activeId ? " active" : "")} onClick={() => setActiveId(s.id)}>
                <input
                  type="checkbox"
                  checked={selected.has(s.id)}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => onToggleSkill(s.id)}
                  title="挂载到当前会话"
                />
                <div className="skill-main">
                  <div className="skill-name">
                    {s.name}
                    <span className="chip">{s.builtin ? "内置" : "社区"}</span>
                    <span className="chip">{s.category}</span>

                  </div>
                  <div className="skill-desc">{s.description}</div>
                  <div className="skill-tags">
                    {s.tags.map((t) => <span key={t} className="tag">{t}</span>)}
                  </div>
                </div>
                <button className="link-btn" onClick={(e) => { e.stopPropagation(); setActiveId(s.id); }}>查看</button>
              </div>
            ))}
            {filtered.length === 0 && <div className="empty">没有匹配的技能。</div>}
          </div>
        </div>

        <div className="card skill-detail-card">
          {!detail && <div className="empty">选择左侧一条技能查看正文。</div>}
          {detail && (
            <>
              <div className="detail-head">
                <div>
                  <h3>{detail.name}</h3>
                  <div className="row wrap">
                    <span className="chip">{detail.author}</span>
                    <span className="chip">{detail.category}</span>

                  </div>
                </div>
                <div className="row wrap">
                  <button className="btn primary sm" onClick={() => onToggleSkill(detail.id)}>
                    {selected.has(detail.id) ? "已挂载 ✓" : "挂载到当前会话"}
                  </button>
                  <button className="btn sm" onClick={() => forkSkill(detail.id)}>另存为我的</button>
                  {!detail.builtin && <button className="btn danger sm" onClick={() => deleteSkill(detail.id)}>删除</button>}
                </div>
              </div>
              <p className="muted">{detail.description}</p>
              <div className="skill-body">
                <pre>{detail.body || "（无正文）"}</pre>
              </div>
              <div className="small muted">标签：{detail.tags.length ? detail.tags.join(" · ") : "无"}</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
