"use client";
// ============================================================
// 「設定」画面です。
// ・苦手な食材・アレルギーの食材（提案から外します）
// ・バックアップ：書き出し（ファイル保存／コピー）と読み込み
// ・データをすべて消す
// ============================================================

import { DEMO_BACKUP_KEY } from "@/lib/demo";
import { servingsOf, SERVINGS_VISIBLE } from "@/lib/servings";
import { formatShort } from "@/lib/dates";
import { useRef, useState } from "react";
import { useStore } from "@/components/StoreProvider";
import { SyncSection } from "@/components/SyncSection";
import { PageHeader } from "@/components/PageHeader";
import { exportData, importData, emptyData } from "@/lib/storage";
import { includesIngredient } from "@/lib/normalize";
import type { Settings } from "@/lib/types";

export default function SettingsPage() {
  const { data, update, ready, notify, today } = useStore();
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  if (!ready) return <p className="muted">読み込み中…</p>;

  function setList(key: keyof Settings, list: string[]) {
    update((d) => ({ ...d, settings: { ...d.settings, [key]: list } }));
  }

  /** バックアップした日を覚えておき、「そろそろバックアップを」の声かけに使います */
  function markBackup() {
    update((d) => ({ ...d, settings: { ...d.settings, lastBackup: today } }));
  }

  function setServings(n: number) {
    update((d) => ({ ...d, settings: { ...d.settings, servings: n } }));
    notify(`👥 これからのレシピは${n}人分の量で出します`);
  }

  function download() {
    const text = exportData(data);
    // 文字をファイルの形にして、ダウンロードのリンクを一時的に作って押します
    const blob = new Blob([text], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `recipe-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    markBackup();
    notify("バックアップのファイルを書き出しました");
  }

  async function copyBackup() {
    try {
      await navigator.clipboard.writeText(exportData(data));
      markBackup();
      notify("バックアップをコピーしました。メモアプリなどに貼り付けて保存してください");
    } catch {
      notify("コピーできませんでした。「ファイルに書き出す」をお使いください");
    }
  }

  function applyImport(text: string) {
    const r = importData(text);
    if (!r.ok) return setImportError(r.error);
    setImportError(null);
    const ok = window.confirm(`バックアップ（食材 ${r.data.items.length} 件）を読み込みます。今のデータは置き換わります。よろしいですか？`);
    if (!ok) return;
    const before = data;
    update(() => r.data);
    setImportText("");
    notify("バックアップを読み込みました", () => update(() => before));
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    try {
      applyImport(await file.text());
    } catch {
      setImportError("ファイルを読み込めませんでした。");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <>
      <PageHeader icon="⚙️" title="設定" sub="苦手な食材・アレルギーと、データのバックアップ" />

      {/* 「何人分で作る？」は指示書（一人暮らし）にないため隠しています（SERVINGS_VISIBLE を true にすると出ます） */}
      {SERVINGS_VISIBLE && (
        <>
          <h2>何人分で作る？</h2>
          <p className="muted small">レシピの材料の量と、「作った」で冷蔵庫から引く量が、この人数分になります。</p>
          <div className="segmented" role="group" aria-label="何人分">
            {[1, 2, 3, 4].map((n) => (
              <button key={n} type="button" className={servingsOf(data.settings) === n ? "on" : ""} aria-pressed={servingsOf(data.settings) === n} onClick={() => setServings(n)}>
                {n}人
              </button>
            ))}
          </div>
        </>
      )}

      <h2>アレルギーの食材</h2>
      <p className="muted small">提案から必ず外します。Claudeへの依頼文にも「絶対に使わない」と書きます。</p>
      <TagEditor list={data.settings.allergies} onChange={(l) => setList("allergies", l)} placeholder="例：えび" />

      <h2>苦手な食材</h2>
      <p className="muted small">提案から外します。</p>
      <TagEditor list={data.settings.dislikes} onChange={(l) => setList("dislikes", l)} placeholder="例：セロリ" />

      <h2>他の端末と同期</h2>
      <SyncSection />

      <h2>バックアップ</h2>
      <div className="card">
        <p className="small">
          データはこの端末のブラウザの中だけに保存されています。Safariの「履歴とWebサイトデータを消去」をすると消えるので、ときどき書き出しておくと安心です。
        </p>
        <p className="small muted">
          {data.settings.lastBackup ? `前回のバックアップ：${formatShort(data.settings.lastBackup)}` : "まだ一度もバックアップしていません"}
        </p>
        <div className="btn-row">
          <button onClick={download}>ファイルに書き出す</button>
          <button className="secondary" onClick={() => void copyBackup()}>
            コピーする
          </button>
        </div>
        <hr />
        <p className="small">
          <strong>読み込み</strong>（今のデータと置き換わります）
        </p>
        <input ref={fileRef} type="file" accept="application/json,.json,.txt" onChange={(e) => void onFile(e.target.files?.[0])} aria-label="バックアップのファイル" />
        <textarea
          placeholder="コピーしておいたバックアップをここに貼り付け"
          value={importText}
          onChange={(e) => setImportText(e.target.value)}
          style={{ marginTop: 8, minHeight: 80 }}
          aria-label="バックアップの文字"
        />
        <button className="secondary full" disabled={!importText.trim()} onClick={() => applyImport(importText)}>
          貼り付けた内容を読み込む
        </button>
        {importError && (
          <p className="error-text" role="alert">
            {importError}
          </p>
        )}
      </div>

      <h2>データを消す</h2>
      <div className="card">
        <p className="small">在庫・献立・記録・設定をすべて消します。先にバックアップを書き出すことをおすすめします。</p>
        <button
          className="danger"
          onClick={() => {
            if (!window.confirm("すべてのデータを消します。よろしいですか？（数秒間は取り消せます）")) return;
            const before = data;
            update(() => emptyData());
            // 見本の途中だった場合も、見本を終えた状態にします
            localStorage.removeItem(DEMO_BACKUP_KEY);
            window.dispatchEvent(new Event("meguru-demo"));
            notify("すべてのデータを消しました", () => update(() => before));
          }}
        >
          すべてのデータを消す
        </button>
      </div>

      <h2>このアプリについて</h2>
      <div className="card small">
        <p>・登録やログインはありません。データはこの端末の中に保存されます。「他の端末と同期」を使ったときだけ、暗号化したデータが保存先に預けられます（保存先には中身が読めません）。</p>
        <p>・Claudeとのやり取りは、コピーと貼り付けで行います（有料のAPIは使いません）。</p>
        <p>・期限は目安です。食べられるかの最終判断は、実物を確かめてご自身でしてください。</p>
      </div>
    </>
  );
}

/** 食材名のリストを、追加・削除できる部品 */
function TagEditor({ list, onChange, placeholder }: { list: string[]; onChange: (l: string[]) => void; placeholder: string }) {
  const [value, setValue] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  function add() {
    // 「、」や「,」で区切って、まとめて入れることもできます
    const names = value.split(/[、,，\s]+/).map((s) => s.trim()).filter(Boolean);
    if (names.length === 0) return setMsg("食材名を入れてください");
    const fresh = names.filter((n) => !includesIngredient(list, n));
    if (fresh.length === 0) return setMsg("すでに入っています");
    onChange([...list, ...fresh]);
    setValue("");
    setMsg(null);
  }

  return (
    <div className="card">
      {list.length === 0 ? (
        <p className="muted small">まだありません</p>
      ) : (
        <div className="chips">
          {list.map((n) => (
            <button key={n} className="chip" onClick={() => onChange(list.filter((x) => x !== n))} aria-label={`${n}を外す`}>
              {n} ✕
            </button>
          ))}
        </div>
      )}
      <form
        className="grid2"
        style={{ gridTemplateColumns: "1fr auto", marginTop: 8 }}
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} aria-label="食材名" />
        <button type="submit">追加</button>
      </form>
      {msg && <p className="error-text">{msg}</p>}
    </div>
  );
}
