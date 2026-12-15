// ============================================================
// 同期の窓口（サーバー側）です。暗号化された文字を預かって返すだけで、中身は読めません。
//   GET    … 預かっている暗号文を返す（名札を知っている人だけが引き出せる。名札は同期コードから作る）
//   PUT    … 暗号文を保存する（書き込みの合言葉と、手元の版番号が合っているときだけ）
//   DELETE … 預かっているデータを消す（書き込みの合言葉が必要）
// ============================================================

import { NextResponse } from "next/server";
import { deleteVault, getVault, isConfigured, putVault } from "@/lib/syncServer";
import { ID_PATTERN, MAX_BLOB } from "@/lib/sync";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: HEADERS });

type Ctx = { params: Promise<{ id: string }> };

async function guard(ctx: Ctx): Promise<{ id: string } | NextResponse> {
  if (!isConfigured()) return reply({ error: "unconfigured" }, 503);
  const { id } = await ctx.params;
  if (!ID_PATTERN.test(id)) return reply({ error: "bad-id" }, 400);
  return { id };
}

export async function GET(_req: Request, ctx: Ctx) {
  const g = await guard(ctx);
  if (g instanceof NextResponse) return g;
  try {
    const vault = await getVault(g.id);
    if (!vault) return reply({ error: "not-found" }, 404);
    return reply({ rev: vault.r, savedAt: vault.t, blob: vault.b });
  } catch {
    return reply({ error: "store" }, 502);
  }
}

export async function PUT(req: Request, ctx: Ctx) {
  const g = await guard(ctx);
  if (g instanceof NextResponse) return g;
  const auth = req.headers.get("x-sync-auth") ?? "";
  if (!/^[A-Za-z0-9_-]{43}$/.test(auth)) return reply({ error: "auth" }, 401);

  // 大きすぎる物は、読み込む前に断ります
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > MAX_BLOB + 1000) return reply({ error: "too-large" }, 413);
  let body: { baseRev?: unknown; blob?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply({ error: "bad-body" }, 400);
  }
  const { baseRev, blob } = body;
  if (typeof baseRev !== "number" || !Number.isInteger(baseRev) || baseRev < 0) return reply({ error: "bad-body" }, 400);
  if (typeof blob !== "string" || !/^[A-Za-z0-9_-]+$/.test(blob)) return reply({ error: "bad-body" }, 400);
  if (blob.length > MAX_BLOB) return reply({ error: "too-large" }, 413);

  try {
    const r = await putVault(g.id, auth, baseRev, blob);
    if (r.ok) return reply({ rev: r.rev });
    return reply({ error: r.reason }, r.reason === "auth" ? 401 : 409);
  } catch {
    return reply({ error: "store" }, 502);
  }
}

export async function DELETE(req: Request, ctx: Ctx) {
  const g = await guard(ctx);
  if (g instanceof NextResponse) return g;
  const auth = req.headers.get("x-sync-auth") ?? "";
  if (!/^[A-Za-z0-9_-]{43}$/.test(auth)) return reply({ error: "auth" }, 401);
  try {
    return (await deleteVault(g.id, auth)) ? reply({ ok: true }) : reply({ error: "auth" }, 401);
  } catch {
    return reply({ error: "store" }, 502);
  }
}
