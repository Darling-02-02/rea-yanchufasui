import { useEffect, useMemo, useRef, useState } from "react";
import { api, post } from "../api";
import type { ComputeInfo, Message, ModelInfo, Session, Skill, ToastItem, User } from "../types";

type Props = {
  user: User | null;
  session: Session | null;
  sessions: Session[];
  models: ModelInfo[];
  computes: ComputeInfo[];
  skills: Skill[];
  onSelectSession: (id: string) => void;
  onNewSession: () => void;
  onDeleteSession: (id: string) => void;
  onUpdateSession: (id: string, body: Partial<Session>) => Promise<Session | null>;
  onToggleSkill: (skillId: string) => void;
  onRefreshSessions: () => Promise<Session[]>;
  onRefreshUser: () => Promise<void>;
  notify: (text: string, type?: ToastItem["type"]) => void;
  pendingPrompt: string;
  onConsumePendingPrompt: () => void;
};

function fmtTime(s?: string) {
  if (!s) return "";
  try {
    return new Date(s).toLocaleString("zh-CN", { hour12: false, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  } catch {
    return s.slice(0, 16);
  }
}

export default function ChatView(props: Props) {
  const { session, sessions, models, computes, skills, notify } = props;
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [running, setRunning] = useState(false);
  const [runId, setRunId] = useState("");
  const [tick, setTick] = useState(0);
  const [loading, setLoading] = useState(false);
  const [model, setModel] = useState(session?.model || models[0]?.id || "group/smart-split");
  const [compute, setCompute] = useState(session?.compute || "local");
  const [auto, setAuto] = useState(!!session?.agent_auto);
  const [skillOpen, setSkillOpen] = useState(false);
  const esRef = useRef<EventSource | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!session) return;
    setModel(session.model || models[0]?.id || "group/smart-split");
    setCompute(session.compute || "local");
    setAuto(!!session.agent_auto);
  }, [session?.id, session?.model, session?.compute, session?.agent_auto, models]);

  async function loadMessages(sid: string) {
    setLoading(true);
    try {
      const st = await api<{ messages: Message[]; running: boolean; run_id: string | null; tick: number }>(
        `/api/chat/state?session_id=${encodeURIComponent(sid)}`
      );
      setMessages(st.messages);
      setTick(st.tick || 0);
      if (st.running && st.run_id) {
        setRunning(true);
        setRunId(st.run_id);
        attachStream(st.run_id, sid);
      } else {
        setRunning(false);
        setRunId("");
      }
    } catch (e: any) {
      notify("加载会话失败：" + (e?.message || String(e)), "bad");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    closeStream();
    setMessages([]);
    setRunning(false);
    setRunId("");
    setTick(0);
    if (session?.id) loadMessages(session.id);
    return () => closeStream();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.id]);

  useEffect(() => {
    if (props.pendingPrompt) {
      setInput(props.pendingPrompt);
      props.onConsumePendingPrompt();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.pendingPrompt]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, running]);

  useEffect(() => {
    if (!running || !session) return;
    const t = window.setInterval(async () => {
      try {
        const st = await api<{ tick: number; running: boolean }>(`/api/chat/state?session_id=${encodeURIComponent(session.id)}`);
        setTick(st.tick || 0);
      } catch {
        /* ignore */
      }
    }, 1000);
    return () => window.clearInterval(t);
  }, [running, session?.id]);

  function closeStream() {
    if (esRef.current) {
      esRef.current.close();
      esRef.current = null;
    }
  }

  function upsertAssistant(updater: (m: Message) => Message) {
    setMessages((prev) => {
      const next = [...prev];
      for (let i = next.length - 1; i >= 0; i--) {
        if (next[i].role === "assistant") {
          next[i] = updater(next[i]);
          return next;
        }
      }
      return next;
    });
  }

  function attachStream(rid: string, sid: string) {
    closeStream();
    const es = new EventSource(`/api/stream?run_id=${encodeURIComponent(rid)}&start=0`);
    esRef.current = es;
    let finished = false;
    es.onmessage = (e) => {
      let ev: any;
      try {
        ev = JSON.parse(e.data);
      } catch {
        return;
      }
      if (ev.type === "thinking") {
        upsertAssistant((m) => ({ ...m, thinking: (m.thinking || "") + ev.data }));
      } else if (ev.type === "content") {
        upsertAssistant((m) => ({ ...m, content: (m.content || "") + ev.data }));
      } else if (ev.type === "error") {
        notify("模型错误：" + String(ev.data), "bad");
      } else if (ev.type === "done") {
        finished = true;
        closeStream();
        setRunning(false);
        refreshAfterRun(sid);
      }
    };
    es.onerror = () => {
      if (finished) return;
      if (es.readyState === EventSource.CLOSED) {
        closeStream();
        setRunning(false);
        refreshAfterRun(sid);
      }
    };
  }

  async function refreshAfterRun(sid: string) {
    try {
      const r = await api<{ messages: Message[] }>(`/api/sessions/${sid}`);
      setMessages(r.messages);
      await props.onRefreshSessions();
      await props.onRefreshUser();
    } catch {
      /* ignore */
    }
  }

  async function send() {
    if (!session) {
      notify("请先新建一个会话", "warn");
      return;
    }
    const text = input.trim();
    if (!text) {
      notify("请输入分析需求", "warn");
      return;
    }
    if (running) {
      notify("上一条回复仍在生成，请稍候或先停止", "warn");
      return;
    }
    setInput("");
    const now = new Date().toISOString();
    setMessages((prev) => [
      ...prev,
      { id: -Date.now(), role: "user", content: text, thinking: "", created_at: now },
      { id: -Date.now() - 1, role: "assistant", content: "", thinking: "", model, created_at: now },
    ]);
    setRunning(true);
    setTick(0);
    try {
      const r = await post<{ run_id: string }>("/api/chat", {
        session_id: session.id,
        message: text,
        model,
        compute,
        skills: session.selected_skills,
        agent_auto: auto,
      });
      setRunId(r.run_id);
      attachStream(r.run_id, session.id);
      props.onRefreshSessions();
    } catch (e: any) {
      setRunning(false);
      notify("发送失败：" + (e?.message || String(e)), "bad");
      refreshAfterRun(session.id);
    }
  }

  async function stop() {
    if (!session) return;
    try {
      await post("/api/chat/stop", { run_id: runId, session_id: session.id });
    } catch {
      /* ignore */
    }
    closeStream();
    setRunning(false);
    window.setTimeout(() => refreshAfterRun(session.id), 500);
  }

  async function changeModel(v: string) {
    setModel(v);
    if (session) await props.onUpdateSession(session.id, { model: v });
  }
  async function changeCompute(v: string) {
    setCompute(v);
    if (session) await props.onUpdateSession(session.id, { compute: v });
  }
  async function toggleAuto() {
    const v = !auto;
    setAuto(v);
    if (session) await props.onUpdateSession(session.id, { agent_auto: v });
  }

  const selectedSkillObjects = useMemo(() => {
    const ids = new Set(session?.selected_skills || []);
    return skills.filter((s) => ids.has(s.id));
  }, [skills, session?.selected_skills]);

  const modelOptions = useMemo(() => {
    const list = [...models];
    if (session?.model && !list.some((m) => m.id === session.model)) {
      list.unshift({ id: session.model, label: session.model });
    }
    return list;
  }, [models, session?.model]);

  return (
    <div className="chat-layout">
      <aside className="session-side">
        <div className="side-head">
          <button className="btn primary" onClick={props.onNewSession}>＋ 新建对话</button>
        </div>
        <div className="session-list">
          {sessions.map((s) => (
            <div
              key={s.id}
              className={"session-item" + (s.id === session?.id ? " active" : "")}
              onClick={() => props.onSelectSession(s.id)}
            >
              <div className="session-title">
                <span>{s.title || "未命名"}</span>
                <button
                  className="icon-btn"
                  title="删除会话"
                  onClick={(e) => {
                    e.stopPropagation();
                    props.onDeleteSession(s.id);
                  }}
                >
                  ×
                </button>
              </div>
              <div className="session-meta">{fmtTime(s.updated_at)} · {s.model}</div>
            </div>
          ))}
          {sessions.length === 0 && <div className="empty">还没有会话，点上方新建。</div>}
        </div>
        <div className="side-foot">
          <div className="muted small">账号：{props.user?.name || "—"}</div>
          <div className="muted small">会话按账号隔离；每会话独立技能与环境。</div>
        </div>
      </aside>

      <section className="chat-main">
        <div className="chat-head">
          <div>
            <b>{session?.title || "灵敏度加满的工作台"}</b>
            <span className="muted small"> · {model} · {compute === "local" ? "本机" : compute}</span>
          </div>
          <div className="chat-head-right">
            <span className="chip">tick #{tick}</span>
            <span className={"chip " + (running ? "warn" : "ok")}>{running ? "SSE streaming…" : "idle"}</span>
          </div>
        </div>

        <div className="messages">
          {loading && <div className="empty">加载消息中…</div>}
          {!loading && messages.length === 0 && (
            <div className="empty chat-empty">
              <div className="big-ico">◈</div>
              <h3>从一个想法，开始你的分析</h3>
              <p>描述研究问题，选择 Agent / 算力 / 技能，发送后由所选 Agent 流式返回。</p>
              <div className="example-row">
                {["帮我规划一个 bulk RNA-seq 差异分析流程", "单细胞聚类 resolution 怎么选？", "解释一下这个技能的适用场景"].map((x) => (
                  <button key={x} className="chip-btn" onClick={() => setInput(x)}>{x}</button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m) => (
            <div key={m.id} className={"msg " + m.role}>
              <div className="avatar">{m.role === "user" ? "你" : "B"}</div>
              <div className="bubble">
                <div className="msg-meta">
                  {m.role === "user" ? "你" : "生信科研助手"}
                  {m.model ? " · " + m.model : ""}
                </div>
                {m.role === "assistant" && (m.thinking || (running && !m.content)) && (
                  <details className="thinking" open={running && !m.content}>
                    <summary>思维链（SSE 增量）</summary>
                    <pre>{m.thinking || "思考中…"}</pre>
                  </details>
                )}
                <div className="msg-content">
                  {m.content || (running && m.role === "assistant" ? "正在生成…" : "")}
                </div>
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>

        <div className="composer">
          <div className="ctrl-bar">
            <label className="ctrl-label">
              Agent
              <select value={model} onChange={(e) => changeModel(e.target.value)}>
                {modelOptions.map((m) => (
                  <option key={m.id} value={m.id} disabled={m.available === false}>
                    {m.label || m.id}{m.available === false ? "（不可用）" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="ctrl-label">
              算力
              <select value={compute} onChange={(e) => changeCompute(e.target.value)}>
                {computes.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </label>
            <div className="skill-picker-wrap">
              <button className={"btn sm" + (selectedSkillObjects.length ? " active" : "")} onClick={() => setSkillOpen((v) => !v)}>
                技能 {selectedSkillObjects.length}
              </button>
              {skillOpen && (
                <div className="skill-pop">
                  <div className="pop-head">
                    <b>按对话挂载技能</b>
                    <button className="link-btn" onClick={() => setSkillOpen(false)}>关闭</button>
                  </div>
                  <div className="pop-list">
                    {skills.map((s) => {
                      const on = session?.selected_skills.includes(s.id);
                      return (
                        <label key={s.id} className="pop-item">
                          <input type="checkbox" checked={!!on} onChange={() => props.onToggleSkill?.(s.id)} />
                          <span>
                            <b>{s.name}</b>
                            <small>{s.category} · {s.author}</small>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
            <label className="check-label">
              <input type="checkbox" checked={auto} onChange={toggleAuto} />
              自动执行
            </label>
            <span className="muted small">{auto ? "自动执行已开启（使用 auto 场景提示词）" : "自动执行未开启"}</span>
          </div>

          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="描述你的分析需求，或直接提问…（Enter 发送，Shift+Enter 换行）"
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
          />

          <div className="composer-foot">
            <div className="quick-btns">
              <button className="quick" onClick={() => notify("分析流程：可用「代码者 / 任务」组合执行")}>分析流程</button>
              <button className="quick" onClick={() => notify("定时任务：当前版本在「任务」页查看执行历史")}>定时任务</button>
              <button className="quick" onClick={() => notify("总结并生成报告：可把会话内容复制到代码者生成 Markdown")}>总结并生成报告</button>
              <button className="quick" onClick={() => notify("发布为教案：复刻版暂未开放内容市场")}>发布为教案</button>
            </div>
            <div className="composer-actions">
              {running ? (
                <button className="btn danger" onClick={stop}>停止</button>
              ) : (
                <button className="btn primary" onClick={send} disabled={!session}>发送</button>
              )}
            </div>
          </div>
          <div className="selected-skills small muted">
            当前会话技能：{selectedSkillObjects.length ? selectedSkillObjects.map((s) => s.name).join("、") : "无"}
          </div>
        </div>
      </section>
    </div>
  );
}
