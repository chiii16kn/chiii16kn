"use client";
// ============================================================
// 他の端末との同期を動かす部品です（設定画面の「他の端末と同期」とつながっています）。
//
// 動き
//   ・同期コードは、この端末の中（localStorage）にだけ置きます。
//   ・データが変わったら、少し待ってから暗号化して送ります。
//   ・アプリを開いたとき・画面に戻ってきたとき・オンラインに戻ったとき・数分おきに、
//     サーバーに新しいデータがないか見に行きます。
//   ・2台が別々に変更していた場合は、あとから保存した方を採用し、
//     置き換わる側の内容は「取り消す」で戻せるようにします。
// ============================================================

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useStore } from "@/components/StoreProvider";
import { createSyncCode, decryptText, deriveKeys, encryptText, fingerprint, isValidSyncCode, MAX_BLOB, type SyncKeys } from "@/lib/sync";
import { exportData, importData } from "@/lib/storage";
import type { AppData } from "@/lib/types";

const META_KEY = "recipe-app:sync";
const PUSH_DELAY = 2500;
const POLL_MS = 3 * 60 * 1000;

interface Meta {
  code: string;
  /** サーバーの版番号（最後に合わせた時点） */
  rev: number;
  /** 最後に合わせた時点のデータの指紋 */
  synced: string;
  /** 最後に合わせた時刻（ミリ秒） */
  syncedAt: number;
  /** この端末で最後にデータを変えた時刻（ミリ秒）。送る前の変更があるかの判断に使います */
  changedAt: number;
}

export type SyncState = "off" | "idle" | "syncing" | "error" | "unavailable";

interface SyncApi {
  state: SyncState;
  message: string | null;
  code: string | null;
  lastSyncedAt: number | null;
  /** 新しい同期コードを作って同期を始めます（サーバーに今のデータを置きます） */
  start: () => Promise<boolean>;
  /** 別の端末の同期コードで参加します（この端末のデータは、サーバーの内容に置き換わります） */
  join: (code: string) => Promise<boolean>;
  /** この端末の同期をやめます。deleteRemote なら、サーバーのデータも消します */
  stop: (deleteRemote: boolean) => Promise<void>;
  syncNow: () => Promise<void>;
}

const SyncContext = createContext<SyncApi | null>(null);

export function useSync(): SyncApi {
  const v = useContext(SyncContext);
  if (!v) throw new Error("useSync は SyncManager の内側で使ってください");
  return v;
}

function readMeta(): Meta | null {
  try {
    const raw = localStorage.getItem(META_KEY);
    return raw ? (JSON.parse(raw) as Meta) : null;
  } catch {
    return null;
  }
}
function writeMeta(m: Meta | null) {
  try {
    if (m) localStorage.setItem(META_KEY, JSON.stringify(m));
    else localStorage.removeItem(META_KEY);
  } catch {
    /* 保存できないときは、次回また合わせます */
  }
}

type Remote = { kind: "ok"; rev: number; savedAt: number; blob: string } | { kind: "none" } | { kind: "unavailable" } | { kind: "error" };

async function fetchRemote(id: string): Promise<Remote> {
  try {
    const res = await fetch(`/api/sync/${id}`, { cache: "no-store" });
    if (res.status === 404) return { kind: "none" };
    if (res.status === 503) return { kind: "unavailable" };
    if (!res.ok) return { kind: "error" };
    const j = (await res.json()) as { rev: number; savedAt: number; blob: string };
    return { kind: "ok", rev: j.rev, savedAt: j.savedAt, blob: j.blob };
  } catch {
    return { kind: "error" };
  }
}

type Push = { kind: "ok"; rev: number } | { kind: "conflict" } | { kind: "unavailable" } | { kind: "toolarge" } | { kind: "error" };

async function pushRemote(keys: SyncKeys, baseRev: number, blob: string): Promise<Push> {
  try {
    const res = await fetch(`/api/sync/${keys.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "x-sync-auth": keys.auth },
      body: JSON.stringify({ baseRev, blob }),
    });
    if (res.status === 409) return { kind: "conflict" };
    if (res.status === 503) return { kind: "unavailable" };
    if (res.status === 413) return { kind: "toolarge" };
    if (!res.ok) return { kind: "error" };
    return { kind: "ok", rev: ((await res.json()) as { rev: number }).rev };
  } catch {
    return { kind: "error" };
  }
}

export function SyncManager({ children }: { children: ReactNode }) {
  const { data, update, ready, notify } = useStore();
  const [state, setState] = useState<SyncState>("off");
  const [message, setMessage] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  const dataRef = useRef(data);
  dataRef.current = data;
  const metaRef = useRef<Meta | null>(null);
  const keysRef = useRef<SyncKeys | null>(null);
  const busy = useRef(false);
  const pushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setMeta = useCallback((m: Meta | null) => {
    metaRef.current = m;
    writeMeta(m);
    setCode(m?.code ?? null);
    setLastSyncedAt(m?.syncedAt ?? null);
  }, []);

  const fail = useCallback((s: SyncState, text: string) => {
    setState(s);
    setMessage(text);
  }, []);

  /** サーバーの内容を見て、この端末へ取り込むか、この端末の内容を送るかを決めます */
  const run = useCallback(
    async (opts: { forcePull?: boolean } = {}): Promise<boolean> => {
      const meta = metaRef.current;
      const keys = keysRef.current;
      if (!meta || !keys || busy.current) return false;
      if (typeof navigator !== "undefined" && !navigator.onLine) return false;
      busy.current = true;
      setState("syncing");
      try {
        const remote = await fetchRemote(keys.id);
        if (remote.kind === "unavailable") return (fail("unavailable", "同期の保存先がまだ準備されていません。しばらくは、この端末だけで使えます。"), false);
        if (remote.kind === "error") return (fail("error", "通信できませんでした。あとで自動でやり直します。"), false);

        const nowPrint = await fingerprint(JSON.stringify(dataRef.current));
        const localChanged = nowPrint !== meta.synced;

        // 取り込み
        if (remote.kind === "ok" && (remote.rev > meta.rev || opts.forcePull)) {
          const text = await decryptText(keys, remote.blob);
          const parsed = text ? importData(text) : null;
          if (!parsed || !parsed.ok) return (fail("error", "サーバーのデータを開けませんでした。同期コードが違うか、データが壊れています。"), false);

          // こちらにも未送信の変更があり、こちらの方が新しい場合は、送る側に回ります
          const takeRemote = opts.forcePull || !localChanged || remote.savedAt >= meta.changedAt;
          if (takeRemote) {
            const before = dataRef.current;
            const incoming: AppData = parsed.data;
            const incomingPrint = await fingerprint(JSON.stringify(incoming));
            if (incomingPrint !== nowPrint) {
              update(() => incoming);
              if (localChanged && !opts.forcePull) notify("他の端末の新しい内容に置き換えました", () => update(() => before));
              else if (!opts.forcePull) notify("他の端末の変更を取り込みました");
            }
            setMeta({ ...meta, rev: remote.rev, synced: incomingPrint, syncedAt: Date.now() });
            setState("idle");
            setMessage(null);
            return true;
          }
          // こちらの方が新しい → 版だけ追いついて、下で送る
          meta.rev = remote.rev;
        }

        // 送信（変更があるとき、またはサーバーに何もないとき）
        if (localChanged || remote.kind === "none") {
          const plain = exportData(dataRef.current);
          const blob = await encryptText(keys, plain);
          if (blob.length > MAX_BLOB) return (fail("error", "データが大きすぎて同期できません。古い記録を整理してください。"), false);
          const baseRev = remote.kind === "ok" ? meta.rev : 0;
          const r = await pushRemote(keys, baseRev, blob);
          if (r.kind === "conflict") {
            // 送っている間に別の端末が書いた → 次の回で取り込み直します
            setMeta({ ...meta });
            setState("idle");
            busy.current = false;
            setTimeout(() => void run(), 500);
            return false;
          }
          if (r.kind === "unavailable") return (fail("unavailable", "同期の保存先がまだ準備されていません。"), false);
          if (r.kind === "toolarge") return (fail("error", "データが大きすぎて同期できません。"), false);
          if (r.kind === "error") return (fail("error", "送れませんでした。あとで自動でやり直します。"), false);
          setMeta({ ...meta, rev: r.rev, synced: nowPrint, syncedAt: Date.now() });
        } else {
          setMeta({ ...meta, syncedAt: Date.now() });
        }
        setState("idle");
        setMessage(null);
        return true;
      } finally {
        busy.current = false;
      }
    },
    [fail, notify, setMeta, update],
  );

  // 起動時：保存してある同期の設定を読み込みます
  useEffect(() => {
    if (!ready) return;
    const m = readMeta();
    if (!m) return;
    void deriveKeys(m.code).then((k) => {
      if (!k) return;
      keysRef.current = k;
      metaRef.current = m;
      setCode(m.code);
      setLastSyncedAt(m.syncedAt);
      setState("idle");
      void run();
    });
  }, [ready, run]);

  // データが変わったら、少し待ってから送ります
  useEffect(() => {
    const meta = metaRef.current;
    if (!ready || !meta) return;
    void fingerprint(JSON.stringify(data)).then((p) => {
      const m = metaRef.current;
      if (!m || p === m.synced) return;
      m.changedAt = Date.now();
      writeMeta(m);
      if (pushTimer.current) clearTimeout(pushTimer.current);
      pushTimer.current = setTimeout(() => void run(), PUSH_DELAY);
    });
  }, [data, ready, run]);

  // 画面に戻ったとき・オンラインに戻ったとき・数分おきに見に行きます
  useEffect(() => {
    const check = () => void run();
    const onVisible = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", check);
    const t = setInterval(() => document.visibilityState === "visible" && check(), POLL_MS);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", check);
      clearInterval(t);
    };
  }, [run]);

  const begin = useCallback(
    async (rawCode: string, pull: boolean): Promise<boolean> => {
      const keys = await deriveKeys(rawCode);
      if (!keys) return false;
      keysRef.current = keys;
      const meta: Meta = { code: rawCode, rev: 0, synced: "", syncedAt: 0, changedAt: Date.now() };
      setMeta(meta);
      const ok = await run({ forcePull: pull });
      if (!ok) {
        // 始められなかったので元に戻します
        keysRef.current = null;
        setMeta(null);
      }
      return ok;
    },
    [run, setMeta],
  );

  const start = useCallback(async () => {
    setMessage(null);
    return begin(createSyncCode(), false);
  }, [begin]);

  const join = useCallback(
    async (raw: string) => {
      setMessage(null);
      if (!isValidSyncCode(raw)) {
        fail("off", "同期コードの形が合っていません。32文字（4文字ずつハイフン区切り）かを確かめてください。");
        return false;
      }
      const keys = await deriveKeys(raw);
      if (!keys) return false;
      const remote = await fetchRemote(keys.id);
      if (remote.kind === "none") return (fail("off", "この同期コードのデータが見つかりません。コードを確かめてください。"), false);
      if (remote.kind === "unavailable") return (fail("unavailable", "同期の保存先がまだ準備されていません。"), false);
      if (remote.kind === "error") return (fail("off", "通信できませんでした。"), false);
      const before = dataRef.current;
      const ok = await begin(raw, true);
      if (ok) notify("同期を始めました。この端末のデータは置き換わりました", () => update(() => before));
      return ok;
    },
    [begin, fail, notify, update],
  );

  const stop = useCallback(
    async (deleteRemote: boolean) => {
      const keys = keysRef.current;
      if (deleteRemote && keys) {
        try {
          await fetch(`/api/sync/${keys.id}`, { method: "DELETE", headers: { "x-sync-auth": keys.auth } });
        } catch {
          /* 消せなくても、この端末の同期はやめます */
        }
      }
      if (pushTimer.current) clearTimeout(pushTimer.current);
      keysRef.current = null;
      setMeta(null);
      setState("off");
      setMessage(null);
    },
    [setMeta],
  );

  const syncNow = useCallback(async () => {
    await run();
  }, [run]);

  return <SyncContext.Provider value={{ state, message, code, lastSyncedAt, start, join, stop, syncNow }}>{children}</SyncContext.Provider>;
}
