// ============================================================
// 他の端末との同期に使う「暗号まわり」のファイルです。
//
// しくみ（ログインなし・サーバーは中身を読めない）
//   1. 最初の端末で、ランダムな「同期コード」を作ります（この端末の中だけで作ります）。
//   2. 同期コードから、用途の違う3つの値を作ります（HKDF）。
//        ・保管庫の名前（id）  … サーバー上の置き場所の名札
//        ・書き込みの合言葉（auth）… 書き換え・削除ができる証拠
//        ・暗号の鍵（enc）     … データを暗号化する鍵。サーバーには送りません
//   3. データは AES-GCM で暗号化してから送ります。サーバーが持つのは暗号文だけです。
//   4. 2台目の端末に同じ同期コードを入れると、同じ3つの値ができて、同じ保管庫につながります。
// 同期コードを知っている人だけが読み書きできるので、コードは家の鍵のように扱ってください。
// ============================================================

const enc = new TextEncoder();
const dec = new TextDecoder();

/** 紛らわしい文字（I L O U）を除いた32文字（Crockford形式）。5ビットで1文字です */
const B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

const CODE_BYTES = 20; // 160ビット。当てずっぽうでは破れない長さです（32文字）

/** バイト列 → 文字（base64url） */
export function toB64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** 文字（base64url） → バイト列 */
export function fromB64(text: string): Uint8Array {
  const pad = text.replace(/-/g, "+").replace(/_/g, "/");
  const s = atob(pad + "=".repeat((4 - (pad.length % 4)) % 4));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function bytesToCode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return out; // 20バイト = 160ビット = ちょうど32文字
}

function codeToBytes(code: string): Uint8Array | null {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of code) {
    const i = B32.indexOf(ch);
    if (i < 0) return null;
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return out.length === CODE_BYTES ? new Uint8Array(out) : null;
}

/** 見やすいように4文字ずつハイフンで区切ります */
export function formatCode(raw: string): string {
  return raw.match(/.{1,4}/g)?.join("-") ?? raw;
}

/** 入力された同期コードを整えます（空白・ハイフンを除き、大文字にし、O→0、I/L→1 と読み替えます） */
export function normalizeCode(input: string): string {
  return input
    .replace(/[\s\-ー－]/g, "")
    .toUpperCase()
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
}

/** 新しい同期コードを作ります（この端末の乱数だけを使います） */
export function createSyncCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_BYTES));
  return formatCode(bytesToCode(bytes));
}

export function isValidSyncCode(input: string): boolean {
  return codeToBytes(normalizeCode(input)) !== null;
}

export interface SyncKeys {
  /** サーバー上の保管庫の名札（公開されても困らない） */
  id: string;
  /** 書き込みの合言葉（サーバーにはそのまま送るが、サーバーは hash だけ保存する） */
  auth: string;
  /** 暗号の鍵（端末の外には出さない） */
  key: CryptoKey;
}

async function hkdf(master: Uint8Array, info: string, bits: number): Promise<ArrayBuffer> {
  const base = await crypto.subtle.importKey("raw", master as BufferSource, "HKDF", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: enc.encode("meguru-sync-v1"), info: enc.encode(info) }, base, bits);
}

/** 同期コードから、id・合言葉・暗号の鍵を作ります。コードが正しくなければ null */
export async function deriveKeys(code: string): Promise<SyncKeys | null> {
  const master = codeToBytes(normalizeCode(code));
  if (!master) return null;
  const id = toB64(new Uint8Array(await hkdf(master, "id", 256)));
  const auth = toB64(new Uint8Array(await hkdf(master, "auth", 256)));
  const raw = await hkdf(master, "enc", 256);
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  return { id, auth, key };
}

/** 文字を暗号化します。保管庫の名札を「付け足しの認証データ」にして、別の保管庫へ貼り替えても開かないようにします */
export async function encryptText(keys: SyncKeys, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(keys.id) }, keys.key, enc.encode(text)));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return toB64(out);
}

/** 暗号文を開きます。鍵が違う・改ざんされている場合は null */
export async function decryptText(keys: SyncKeys, blob: string): Promise<string | null> {
  try {
    const all = fromB64(blob);
    if (all.length < 13) return null;
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: all.slice(0, 12), additionalData: enc.encode(keys.id) },
      keys.key,
      all.slice(12),
    );
    return dec.decode(pt);
  } catch {
    return null;
  }
}

/** 文字の指紋（SHA-256）。「前回送った時から変わったか」の判定に使います */
export async function fingerprint(text: string): Promise<string> {
  return toB64(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text))));
}

/** サーバーに送ってよい暗号文の大きさの上限（文字数） */
export const MAX_BLOB = 700_000;

/** 保管庫の名札の形（base64url の32バイト = 43文字） */
export const ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;
