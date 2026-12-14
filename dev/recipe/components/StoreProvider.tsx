"use client";
// ↑ この部品はブラウザの中で動く、という印です。
//   localStorage（端末の保存場所）はブラウザにしかないため必要です。

// ============================================================
// アプリ全体のデータを持ち、どの画面からでも使えるようにする部品です。
// たとえるなら「家族共用の冷蔵庫メモ」を1枚だけ用意して、
// どの部屋（画面）からでも同じメモを見たり書いたりできるようにする仕組みです。
// データが変わるたびに、自動で端末に保存します。
// ============================================================

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { emptyData, loadData, saveData, STORAGE_KEY } from "@/lib/storage";
import { todayString } from "@/lib/dates";
import type { AppData } from "@/lib/types";

interface ToastState {
  id: number;
  message: string;
  undo?: () => void;
}

interface Store {
  data: AppData;
  /** データを書き換えます。「今のデータを受け取って新しいデータを返す関数」を渡します */
  update: (fn: (prev: AppData) => AppData) => void;
  /** 端末からの読み込みが終わったか */
  ready: boolean;
  /** 今日の日付 */
  today: string;
  /** 画面下に短いお知らせを出します。undo を渡すと「取り消す」ボタンが付きます */
  notify: (message: string, undo?: () => void) => void;
}

const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(emptyData);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 最初に1回だけ、端末からデータを読み込みます
  useEffect(() => {
    const result = loadData(window.localStorage);
    if (result.error) {
      // 読めなかった元のデータは、念のため別の名前で残しておきます（上書きで消さないため）
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) window.localStorage.setItem(`${STORAGE_KEY}:broken`, raw);
      } catch {
        /* 退避もできない場合はあきらめます */
      }
    }
    setData(result.data);
    setLoadError(result.error);
    setReady(true);
  }, []);

  // データが変わるたびに端末へ保存します（読み込みが終わるまでは保存しません）
  useEffect(() => {
    if (!ready) return;
    setSaveError(saveData(window.localStorage, data));
  }, [data, ready]);

  const update = useCallback((fn: (prev: AppData) => AppData) => setData((prev) => fn(prev)), []);

  const notify = useCallback((message: string, undo?: () => void) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), message, undo });
    // 取り消しボタンがあるときは長めに表示します
    toastTimer.current = setTimeout(() => setToast(null), undo ? 6000 : 3500);
  }, []);

  const store: Store = { data, update, ready, today: todayString(), notify };

  return (
    <StoreContext.Provider value={store}>
      {(loadError || saveError) && (
        <div className="notice error" style={{ margin: 0, borderRadius: 0 }} role="alert">
          {saveError ?? loadError}
        </div>
      )}
      {children}
      {toast && (
        <div className="toast" role="status" key={toast.id}>
          <span style={{ flex: 1 }}>{toast.message}</span>
          {toast.undo && (
            <button
              onClick={() => {
                toast.undo?.();
                setToast(null);
              }}
            >
              取り消す
            </button>
          )}
        </div>
      )}
    </StoreContext.Provider>
  );
}

/** 画面の部品からデータを使うための関数です */
export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore は StoreProvider の内側で使ってください");
  return store;
}
