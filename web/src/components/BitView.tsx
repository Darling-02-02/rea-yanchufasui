import { useEffect, useMemo, useState } from "react";
import { api, post } from "../api";
import type { LedgerItem, ToastItem, User } from "../types";

const KIND_LABEL: Record<string, string> = {
  signup_gift: "注册赠送",
  model_call: "模型调用",
  task_compute: "任务算力",
  skill_generate: "技能生成",
  daily_checkin: "每日签到",
  online_recharge: "在线充值",
  storage: "文件存储",
  upload: "上传",
  download: "下载",
  skill_purchase: "购买技能",
  lesson_purchase: "购买教案",
  review_settlement: "核对补扣",
};

export default function BitView({
  user,
  onRefreshUser,
  notify,
}: {
  user: User | null;
  onRefreshUser: () => Promise<void>;
  notify: (text: string, type?: ToastItem["type"]) => void;
}) {
  const [balance, setBalance] = useState(user?.balance ?? 0);
  const [ledger, setLedger] = useState<LedgerItem[]>([]);

  async function load() {
    try {
      const r = await api<{ balance: number; ledger: LedgerItem[] }>("/api/bit");
      setBalance(r.balance);
      setLedger(r.ledger);
    } catch (e: any) {
      notify("加载账单失败：" + (e?.message || String(e)), "bad");
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function checkin() {
    try {
      const r = await post<{ balance: number }>("/api/bit/checkin", {});
      setBalance(r.balance);
      notify("签到成功 +0.5 bit", "ok");
      await load();
      await onRefreshUser();
    } catch (e: any) {
      notify("签到失败：" + (e?.message || String(e)), "bad");
    }
  }

  async function recharge(amount: number) {
    try {
      const r = await post<{ balance: number }>("/api/bit/recharge", { amount });
      setBalance(r.balance);
      notify(`充值 +${amount} bit（本地演示）`, "ok");
      await load();
      await onRefreshUser();
    } catch (e: any) {
      notify("充值失败：" + (e?.message || String(e)), "bad");
    }
  }

  const spendByKind = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of ledger) {
      if (x.amount < 0) m.set(x.kind, (m.get(x.kind) || 0) + Math.abs(x.amount));
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [ledger]);
  const totalSpend = spendByKind.reduce((s, [, v]) => s + v, 0) || 1;

  return (
    <div className="page bit-page">
      <div className="page-head">
        <div>
          <h2>Biomamba_bit</h2>
          <p className="muted">真实账本：模型调用、任务算力会真实扣费；签到/充值写入 SQLite 流水。</p>
        </div>
        <button className="btn" onClick={load}>刷新</button>
      </div>

      <div className="bit-layout">
        <div className="card balance-card">
          <span className="muted small">当前余额</span>
          <div className="big">{balance.toFixed(4)}<small> bit</small></div>
          <div className="row wrap" style={{ marginTop: 10 }}>
            <button className="btn primary" onClick={checkin}>每日签到 +0.5</button>
            <button className="btn" onClick={() => recharge(10)}>充值 +10（演示）</button>
          </div>
          <p className="small muted" style={{ marginTop: 10 }}>
            计费说明：模型调用按输出长度估算扣费；代码任务每次扣 0.01 bit。真实商业计费需接入计费策略。
          </p>
          <div className="usage-bars">
            {spendByKind.map(([k, v]) => (
              <div key={k} className="bar-row">
                <div className="bar-top"><span>{KIND_LABEL[k] || k}</span><span>{v.toFixed(4)} bit</span></div>
                <div className="bar"><i style={{ width: Math.max(4, (v / totalSpend) * 100) + "%" }} /></div>
              </div>
            ))}
            {spendByKind.length === 0 && <div className="muted small">暂无消费记录。</div>}
          </div>
        </div>

        <div className="card">
          <h3>账单流水</h3>
          <table className="tbl">
            <thead><tr><th>类型</th><th>变动</th><th>余额</th><th>备注</th><th>时间</th></tr></thead>
            <tbody>
              {ledger.map((x) => (
                <tr key={x.id}>
                  <td>{KIND_LABEL[x.kind] || x.kind}</td>
                  <td className={"mono " + (x.amount >= 0 ? "pos" : "neg")}>{x.amount >= 0 ? "+" : ""}{x.amount.toFixed(4)}</td>
                  <td className="mono">{x.balance_after.toFixed(4)}</td>
                  <td className="muted">{x.note}</td>
                  <td className="muted">{x.created_at?.slice(5, 16).replace("T", " ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {ledger.length === 0 && <div className="empty">暂无流水。</div>}
        </div>
      </div>
    </div>
  );
}
