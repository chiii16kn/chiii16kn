// ============================================================
// 同期の「サーバー側」の保存係です（ブラウザでは使いません）。
// サーバーが保存するのは、暗号化された文字・版番号・書き込みの合言葉の「指紋」だけです。
// 同期コードも暗号の鍵も届かないので、保存先の中身を見られても、データは読めません。
//
// 保存先：Vercel の無料の保存機能（Upstash Redis）。
//   環境変数 KV_REST_API_URL / KV_REST_API_TOKEN（または UPSTASH_REDIS_REST_URL / _TOKEN）が
//   設定されているときだけ動きます。設定がなければ「同期は準備中」と返し、アプリ本体は今まで通りです。
// ============================================================

import { createHash } from "node:crypto";

export interface Vault {
  /** 書き込みの合言葉の SHA-256（合言葉そのものは保存しない） */
  a: string;
  /** 版番号。書き込むたびに1増える */
  r: number;
  /** 最後に保存した時刻（ミリ秒） */
  t: number;
  /** 暗号化されたデータ */
  b: string;
}

function config(): { url: string; token: string } | null {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

export const isConfigured = () => config() !== null;

async function redis(command: (string | number)[]): Promise<unknown> {
  const c = config();
  if (!c) throw new Error("not configured");
  const res = await fetch(c.url, {
    method: "POST",
    headers: { Authorization: `Bearer ${c.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`store ${res.status}`);
  const json = (await res.json()) as { result?: unknown; error?: string };
  if (json.error) throw new Error("store error");
  return json.result;
}

const keyOf = (id: string) => `meguru:sync:${id}`;

export const hashAuth = (auth: string) => createHash("sha256").update(auth).digest("base64url");


export async function getVault(id: string): Promise<Vault | null> {
  const raw = await redis(["GET", keyOf(id)]);
  if (typeof raw !== "string") return null;
  try {
    return JSON.parse(raw) as Vault;
  } catch {
    return null;
  }
}

// 「合言葉と版が合っているときだけ書く」を、1つの命令として一度に行います（同時書き込みで食い違わないように）
const PUT_SCRIPT = `
local cur = redis.call('GET', KEYS[1])
if cur then
  local o = cjson.decode(cur)
  if o.a ~= ARGV[1] then return 'auth' end
  if o.r ~= tonumber(ARGV[2]) then return 'conflict' end
end
redis.call('SET', KEYS[1], ARGV[3])
return 'ok'
`;

export type PutResult = { ok: true; rev: number } | { ok: false; reason: "auth" | "conflict" };

export async function putVault(id: string, auth: string, baseRev: number, blob: string): Promise<PutResult> {
  const next: Vault = { a: hashAuth(auth), r: baseRev + 1, t: Date.now(), b: blob };
  const out = await redis(["EVAL", PUT_SCRIPT, 1, keyOf(id), next.a, baseRev, JSON.stringify(next)]);
  if (out === "ok") return { ok: true, rev: next.r };
  return { ok: false, reason: out === "auth" ? "auth" : "conflict" };
}

const DEL_SCRIPT = `
local cur = redis.call('GET', KEYS[1])
if not cur then return 'ok' end
if cjson.decode(cur).a ~= ARGV[1] then return 'auth' end
redis.call('DEL', KEYS[1])
return 'ok'
`;

export async function deleteVault(id: string, auth: string): Promise<boolean> {
  return (await redis(["EVAL", DEL_SCRIPT, 1, keyOf(id), hashAuth(auth)])) === "ok";
}
