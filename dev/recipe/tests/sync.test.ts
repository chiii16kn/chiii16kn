import { describe, expect, it } from "vitest";
import { createSyncCode, decryptText, deriveKeys, encryptText, fingerprint, formatCode, ID_PATTERN, isValidSyncCode, normalizeCode } from "@/lib/sync";

describe("同期コードと暗号", () => {
  it("同期コードは32文字で、毎回違う", () => {
    const a = createSyncCode();
    expect(a.replace(/-/g, "")).toHaveLength(32);
    expect(a).toMatch(/^([0-9A-Z]{4}-){7}[0-9A-Z]{4}$/);
    expect(createSyncCode()).not.toBe(a);
    expect(isValidSyncCode(a)).toBe(true);
  });
  it("入力のゆれ（小文字・空白・O/I）を許す", () => {
    const code = createSyncCode();
    expect(isValidSyncCode(` ${code.toLowerCase().replace(/-/g, " ")} `)).toBe(true);
    expect(normalizeCode("oOiIlL-1")).toBe("001111" + "1");
  });
  it("短い・変な文字のコードは受け付けない", () => {
    expect(isValidSyncCode("")).toBe(false);
    expect(isValidSyncCode("ABCD-EFGH")).toBe(false);
    expect(isValidSyncCode(formatCode("U".repeat(32)))).toBe(false);
  });
  it("同じコードからは同じ名札・合言葉ができ、用途ごとに別の値になる", async () => {
    const code = createSyncCode();
    const a = (await deriveKeys(code))!;
    const b = (await deriveKeys(code.toLowerCase()))!;
    expect(a.id).toBe(b.id);
    expect(a.auth).toBe(b.auth);
    expect(a.id).toMatch(ID_PATTERN);
    expect(a.id).not.toBe(a.auth);
    const c = (await deriveKeys(createSyncCode()))!;
    expect(c.id).not.toBe(a.id);
  });
  it("暗号化して開くと元に戻り、暗号文に中身は見えない", async () => {
    const k = (await deriveKeys(createSyncCode()))!;
    const blob = await encryptText(k, "玉ねぎ 3個");
    expect(blob).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(await decryptText(k, blob)).toBe("玉ねぎ 3個");
    expect(await encryptText(k, "玉ねぎ 3個")).not.toBe(blob); // 毎回違う（IVが違う）
  });
  it("別のコード・改ざん・別の保管庫への貼り替えでは開かない", async () => {
    const k = (await deriveKeys(createSyncCode()))!;
    const other = (await deriveKeys(createSyncCode()))!;
    const blob = await encryptText(k, "secret");
    expect(await decryptText(other, blob)).toBeNull();
    expect(await decryptText(k, blob.slice(0, -2) + (blob.endsWith("AA") ? "BB" : "AA"))).toBeNull();
    expect(await decryptText({ ...k, id: other.id }, blob)).toBeNull();
    expect(await decryptText(k, "x")).toBeNull();
  });
  it("指紋は同じ文字なら同じ、違えば変わる", async () => {
    expect(await fingerprint("a")).toBe(await fingerprint("a"));
    expect(await fingerprint("a")).not.toBe(await fingerprint("b"));
  });
});
