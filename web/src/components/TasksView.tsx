import { useEffect, useState } from "react";
import { api, del, post } from "../api";
import type { TaskInfo, ToastItem } from "../types";

function statusClass(s: string) {
  if (s === "成功") return "ok";
  if (s === "运行中") return "warn";
  if (s === "失败") return "bad";
  return "";
}

export default function TasksView({ notify }: { notify: (text: string, type?: ToastItem["type"]) => void }) {
  const [tasks, setTasks] = useState<TaskInfo[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<TaskInfo | null>(null);

  async function load() {
    try {
      const r = await api<{ tasks: TaskInfo[] }>("/api/tasks");
      setTasks(r.tasks);
      setSelectedId((cur) => (cur && r.tasks.some((t) => t.id === cur) ? cur : r.tasks[0]?.id || ""));
    } catch (e: any) {
      notify("加载任务失败：" + (e?.message || String(e)), "bad");
    }
  }

  useEffect(() => {
    load();
    const t = window.setInterval(load, 5000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    api<{ task: TaskInfo }>(`/api/tasks/${selectedId}`)
      .then((r) => setDetail(r.task))
      .catch(() => setDetail(null));
  }, [selectedId, tasks]);

  async function stopTask(id: string) {
    try {
      await post(`/api/tasks/${id}/stop`, {});
      notify("已发送停止（任务记录标记为失败）");
      await load();
    } catch (e: any) {
      notify("停止失败：" + (e?.message || String(e)), "bad");
    }
  }

  async function removeTask(id: string) {
    try {
      await del(`/api/tasks/${id}`);
      notify("任务已删除");
      await load();
    } catch (e: any) {
      notify("删除失败：" + (e?.message || String(e)), "bad");
    }
  }

  return (
    <div className="page tasks-page">
      <div className="page-head">
        <div>
          <h2>执行历史</h2>
          <p className="muted">代码者运行、文献任务与示例任务都会进入这里；每 5 秒刷新一次（真实后端）。</p>
        </div>
        <button className="btn" onClick={load}>刷新</button>
      </div>

      <div className="tasks-layout">
        <div className="card">
          <table className="tbl">
            <thead>
              <tr><th>ID</th><th>任务</th><th>状态</th><th>类型</th><th>开始</th><th>耗时</th></tr>
            </thead>
            <tbody>
              {tasks.map((t) => (
                <tr key={t.id} className={t.id === selectedId ? "active" : ""} onClick={() => setSelectedId(t.id)}>
                  <td className="mono">{t.id}</td>
                  <td>{t.name}</td>
                  <td><span className={"chip " + statusClass(t.status)}>{t.status}</span></td>
                  <td>{t.kind}</td>
                  <td className="muted">{t.started_at?.slice(5, 16).replace("T", " ")}</td>
                  <td className="muted">{t.duration || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {tasks.length === 0 && <div className="empty">暂无任务。</div>}
        </div>

        <div className="card task-detail">
          {!detail && <div className="empty">选择左侧任务查看日志。</div>}
          {detail && (
            <>
              <div className="report-head">
                <div>
                  <h3>{detail.name}</h3>
                  <div className="muted small">{detail.id} · {detail.kind} · {detail.env || "—"}</div>
                </div>
                <span className={"chip " + statusClass(detail.status)}>{detail.status}</span>
              </div>
              <pre className="log-box">{detail.log || "（无日志）"}</pre>
              <div className="row" style={{ marginTop: 10 }}>
                <button className="btn danger sm" onClick={() => stopTask(detail.id)} disabled={detail.status !== "运行中"}>停止任务</button>
                <button className="btn sm" onClick={() => removeTask(detail.id)}>删除</button>
              </div>
              <p className="small muted">当前版本代码运行为同步子进程（30s 超时）；停止按钮对已结束任务只做记录标记。</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
