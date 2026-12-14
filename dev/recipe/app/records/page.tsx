"use client";
// ============================================================
// 「記録」画面です。がんばりが目に見えると続けやすいので、
//   ・今月の「使い切り率」（使い切った ÷（使い切った＋捨てた））
//   ・作った回数・続けて自炊した日数
//   ・バッジ（小さな目標）
//   ・最近作った料理
// を表示します。設定（苦手・アレルギー・バックアップ）への入り口もここに置きます。
// ============================================================

import { monthMoney, yen } from "@/lib/money";
import { BackupTip } from "@/components/KeepSafe";
import Link from "next/link";
import { useStore } from "@/components/StoreProvider";
import { badges, cheer, monthStats } from "@/lib/foodLog";
import { formatShort, diffDays } from "@/lib/dates";

export default function RecordsPage() {
  const { data, ready, today } = useStore();
  if (!ready) return <p className="muted">読み込み中…</p>;
  const s = monthStats(data, today);
  const money = monthMoney(data.foodLog, today);
  const list = badges(data, today);
  const got = list.filter((b) => b.got).length;
  const recent = [...data.history].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 8);
  const month = Number(today.slice(5, 7));

  return (
    <>
      <header className="page-header">
        <div>
          <h1>記録</h1>
          <p className="page-sub">{month}月のがんばり</p>
        </div>
        <Link className="btn secondary small-btn" href="/settings" aria-label="設定">
          ⚙️ 設定
        </Link>
      </header>

      <BackupTip />

      <div className="hero mint rate-card">
        <div className="ring" style={{ ["--p" as string]: `${s.rate ?? 0}` }} aria-hidden>
          <span>{s.rate === null ? "–" : `${s.rate}%`}</span>
        </div>
        <div>
          <p className="hero-label">今月の使い切り率</p>
          <p className="small" style={{ margin: 0 }}>
            {cheer(s)}
          </p>
        </div>
      </div>

      <div className="stat-grid">
        <div className="stat">
          <span className="stat-num">{s.cooked}</span>
          <span className="stat-label">🍳 作った</span>
        </div>
        <div className="stat">
          <span className="stat-num">{s.streak}</span>
          <span className="stat-label">🔥 連続日数</span>
        </div>
        <div className="stat">
          <span className="stat-num">{s.used}</span>
          <span className="stat-label">♻️ 使い切った</span>
        </div>
        <div className="stat">
          <span className="stat-num">{s.wasted}</span>
          <span className="stat-label">🗑 捨てた</span>
        </div>
      </div>

      {(money.saved > 0 || money.wasted > 0) && (
        <div className="card money-card">
          <p className="money-main">
            💰 今月使い切った食材 <strong>約{yen(money.saved)}円分</strong>
          </p>
          {money.wasted > 0 && <p className="small money-sub">🗑 捨ててしまった食材 約{yen(money.wasted)}円分</p>}
          <p className="small muted" style={{ margin: "6px 0 0" }}>
            金額は、スーパーのよく買う量の一般的な値段からの目安です。
          </p>
        </div>
      )}

      <h2 className="section-title">
        バッジ<span className="count">
          {got}/{list.length}
        </span>
      </h2>
      <div className="badges">
        {list.map((b) => (
          <div key={b.id} className={`badge ${b.got ? "got" : ""}`} title={b.hint}>
            <span className="badge-emoji" aria-hidden>
              {b.got ? b.emoji : "🔒"}
            </span>
            <span className="badge-title">{b.title}</span>
            {!b.got && <span className="badge-hint">{b.hint}</span>}
          </div>
        ))}
      </div>

      <h2>最近作った料理</h2>
      {recent.length === 0 ? (
        <div className="card">
          <p className="small muted" style={{ margin: 0 }}>
            まだありません。「献立」や「レシピ」で「作った！」を押すと、ここに残ります。
          </p>
        </div>
      ) : (
        <div className="card">
          {recent.map((m) => (
            <div key={m.id} className="history-row">
              <span>🍽 {m.recipeName}</span>
              <span className="muted small">
                {formatShort(m.date)}
                {diffDays(m.date, today) === 0 ? "・今日" : ""}
              </span>
            </div>
          ))}
        </div>
      )}
      <p className="muted small" style={{ marginTop: 16 }}>
        「使い切った」「捨てた」は、冷蔵庫の食材の小窓や、「作った」のあとの整理で記録されます。
      </p>
    </>
  );
}
