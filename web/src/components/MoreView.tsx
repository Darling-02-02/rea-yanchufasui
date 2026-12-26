import type { ToastItem } from "../types";

export default function MoreView({ notify }: { notify: (text: string, type?: ToastItem["type"]) => void }) {
  const items = [
    { icon: "◍", title: "论坛", desc: "原站支持发帖、回复、图片与邮箱回复通知。复刻版后端尚未接入。" },
    { icon: "☎", title: "语音通话", desc: "原站支持 ASR / TTS 与语音通话；复刻版预留，可接本地 whisper/tts。" },
    { icon: "▣", title: "内容市场 / 教案", desc: "原站支持技能/教案付费解锁、作者分成、终身订阅；复刻版预留。" },
    { icon: "⚙", title: "分析与定时流程", desc: "原站的「分析流程 / 定时任务 / 总结并生成报告」；复刻版目前用任务页记录执行历史。" },
  ];
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>更多模块（预留壳）</h2>
          <p className="muted">按「全模块壳」目标铺开；以下模块原站存在，但本复刻尚未实现具体后端，因此明确标注为预留。</p>
        </div>
      </div>
      <div className="card-grid">
        {items.map((x) => (
          <div key={x.title} className="card more-card">
            <div className="more-ico">{x.icon}</div>
            <h3>{x.title}</h3>
            <p className="muted">{x.desc}</p>
            <button className="btn sm" onClick={() => notify(x.title + "：当前为预留壳，尚未实现")}>查看状态</button>
          </div>
        ))}
      </div>
      <div className="banner">已实现：会话、技能、环境、代码者/Notebook、文件、RAG库速递（文献 + 知识库接入位）、任务、bit、设置/提示词、账号。</div>
    </div>
  );
}
