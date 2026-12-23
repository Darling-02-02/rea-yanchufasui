import { useEffect, useRef, useState } from "react";
import { api, post } from "../api";
import type { Session, ToastItem } from "../types";

type FileItem = { name: string; path: string; size: number; mtime: number };

export default function FilesView({
  session,
  notify,
}: {
  session: Session | null;
  notify: (text: string, type?: ToastItem["type"]) => void;
}) {
  const [files, setFiles] = useState<FileItem[]>([]);
  const [cwd, setCwd] = useState("");
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  async function load() {
    if (!session?.id) {
      setFiles([]);
      return;
    }
    try {
      const r = await api<{ files: FileItem[]; cwd: string }>(`/api/files?session_id=${encodeURIComponent(session.id)}`);
      setFiles(r.files || []);
      setCwd(r.cwd || "");
    } catch (e: any) {
      notify("加载文件失败：" + (e?.message || String(e)), "bad");
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.id]);

  async function upload(file: File) {
    if (!session) {
      notify("请先选择会话", "warn");
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      await post(`/api/files/upload?session_id=${encodeURIComponent(session.id)}`, fd);
      notify("已上传：" + file.name, "ok");
      await load();
    } catch (e: any) {
      notify("上传失败：" + (e?.message || String(e)), "bad");
    } finally {
      setUploading(false);
    }
  }

  function fmtSize(n: number) {
    if (n < 1024) return n + " B";
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
    return (n / 1024 / 1024).toFixed(2) + " MB";
  }

  return (
    <div className="page files-page">
      <div className="page-head">
        <div>
          <h2>文件</h2>
          <p className="muted">会话工作区：上传文件、查看运行产物。路径与「代码者」执行目录一致。</p>
        </div>
        <div className="head-actions">
          <button className="btn" onClick={load}>刷新</button>
          <button className="btn primary" onClick={() => inputRef.current?.click()} disabled={!session || uploading}>
            {uploading ? "上传中…" : "上传文件"}
          </button>
          <input
            ref={inputRef}
            type="file"
            style={{ display: "none" }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) upload(f);
              e.target.value = "";
            }}
          />
        </div>
      </div>

      <div className="banner">
        当前会话：<b>{session?.title || "—"}</b> · 工作区：<code>{cwd || "—"}</code>
      </div>

      <div className="card">
        <table className="tbl">
          <thead><tr><th>文件名</th><th>相对路径</th><th>大小</th><th>修改时间</th><th>操作</th></tr></thead>
          <tbody>
            {files.map((f) => (
              <tr key={f.path}>
                <td>{f.name}</td>
                <td className="mono">{f.path}</td>
                <td>{fmtSize(f.size)}</td>
                <td className="muted">{new Date(f.mtime * 1000).toLocaleString("zh-CN", { hour12: false })}</td>
                <td>
                  <a className="link-btn" href={`/api/files/download?session_id=${encodeURIComponent(session?.id || "")}&path=${encodeURIComponent(f.path)}`}>下载</a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {files.length === 0 && <div className="empty">会话工作区还没有文件。上传一个或用「代码者」生成产物。</div>}
      </div>
    </div>
  );
}
