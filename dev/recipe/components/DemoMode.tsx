"use client";
// ============================================================
// 見本の冷蔵庫で試す：始めるボタンと、「見本を表示中」の帯です。
// ============================================================
import { useEffect, useState } from "react";
import { useStore } from "./StoreProvider";
import { DEMO_BACKUP_KEY, demoData, endDemo } from "@/lib/demo";
import { exportData, importData } from "@/lib/storage";

/** 見本を始めるボタン（ようこそ画面用） */
export function DemoStartButton() {
  const { data, update, today, notify } = useStore();
  function start() {
    try {
      // 今のデータ（設定や記録）を、見本を終えたときに戻せるようにしまっておきます
      localStorage.setItem(DEMO_BACKUP_KEY, exportData(data));
    } catch {
      notify("端末に保存できないため、見本を始められませんでした");
      return;
    }
    update((d) => demoData(today, d));
    window.dispatchEvent(new Event("meguru-demo"));
    notify("👀 見本の冷蔵庫です。「献立を考える」を押してみてください");
  }
  return (
    <button className="secondary full" onClick={start} style={{ marginTop: 8 }}>
      👀 見本の冷蔵庫で試してみる
    </button>
  );
}

/** 見本を表示中の帯（終えると、始める前のデータに戻ります） */
export function DemoBanner() {
  const { update, notify } = useStore();
  const [on, setOn] = useState(false);
  useEffect(() => {
    const check = () => setOn(localStorage.getItem(DEMO_BACKUP_KEY) !== null);
    check();
    window.addEventListener("meguru-demo", check);
    return () => window.removeEventListener("meguru-demo", check);
  }, []);
  if (!on) return null;

  function finish() {
    if (!window.confirm("見本を終わります。見本の食材や、見本で作った献立・記録は消えて、始める前の状態に戻ります（自分で入れた食材は残ります）。よろしいですか？")) return;
    const saved = localStorage.getItem(DEMO_BACKUP_KEY);
    const r = saved ? importData(saved) : null;
    update((d) => endDemo(d, r && r.ok ? r.data : null));
    localStorage.removeItem(DEMO_BACKUP_KEY);
    setOn(false);
    notify("見本を終わりました。自分の食材を入れてはじめましょう");
  }

  return (
    <div className="notice info demo-banner" role="status">
      <span>👀 <b>見本のデータ</b>で表示中</span>
      <button className="small-btn" onClick={finish}>
        見本を終わる
      </button>
    </div>
  );
}
