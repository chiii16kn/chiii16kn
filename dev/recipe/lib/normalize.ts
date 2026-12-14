// ============================================================
// 食材名の「ゆれ」をそろえるためのファイルです。
// 例：「玉ねぎ」「たまねぎ」「タマネギ」「玉葱」は同じ食材として扱いたい。
// 人間には同じでも、コンピュータには別の文字列に見えるため、
// 比べる前に「ひらがなにそろえる」「空白を消す」「別名を代表名に置き換える」をします。
// ============================================================

/** 同じ食材の別名のグループ。先頭が代表の名前です */
export const ALIAS_GROUPS: string[][] = [
  ["玉ねぎ", "たまねぎ", "玉葱", "オニオン", "新玉ねぎ"],
  ["じゃがいも", "ジャガイモ", "馬鈴薯", "ポテト", "男爵いも", "メークイン"],
  ["にんじん", "人参", "ニンジン"],
  ["キャベツ", "きゃべつ", "春キャベツ"],
  ["ねぎ", "長ねぎ", "長ネギ", "白ねぎ", "青ねぎ", "小ねぎ", "葱", "万能ねぎ"],
  ["にんにく", "ニンニク", "大蒜"],
  ["生姜", "しょうが", "ショウガ", "しょうが（生）"],
  ["卵", "たまご", "玉子", "鶏卵"],
  ["豆腐", "とうふ", "絹豆腐", "木綿豆腐", "絹ごし豆腐"],
  ["豚こま肉", "豚こま", "豚こま切れ", "豚小間", "豚こま切れ肉", "豚肉こま切れ"],
  ["豚バラ肉", "豚バラ", "豚ばら", "豚バラ薄切り"],
  ["鶏もも肉", "鶏もも", "とりもも", "鶏モモ", "若鶏もも"],
  ["鶏むね肉", "鶏むね", "とりむね", "鶏胸肉", "鶏ムネ"],
  ["ひき肉", "挽肉", "合いびき肉", "合挽肉", "合びき肉"],
  ["ピーマン", "ぴーまん"],
  ["もやし", "モヤシ"],
  ["ほうれん草", "ほうれんそう", "ホウレンソウ"],
  ["小松菜", "こまつな"],
  ["大根", "だいこん", "ダイコン"],
  ["白菜", "はくさい", "ハクサイ"],
  ["トマト", "とまと", "ミニトマト", "プチトマト"],
  ["きゅうり", "キュウリ", "胡瓜"],
  ["なす", "ナス", "茄子"],
  ["しめじ", "シメジ", "ぶなしめじ"],
  ["えのき", "エノキ", "えのきだけ", "えのき茸"],
  ["しいたけ", "シイタケ", "椎茸"],
  ["ブロッコリー", "ぶろっこりー"],
  ["牛乳", "ミルク", "ぎゅうにゅう"],
  ["ベーコン", "べーこん"],
  ["ウインナー", "ソーセージ", "ウィンナー"],
  ["ごはん", "ご飯", "白米", "米飯"],
  ["チンゲン菜", "ちんげん菜", "青梗菜", "チンゲンサイ"],
  ["水菜", "みず菜", "ミズナ"],
  ["にら", "ニラ", "韮"],
  ["オクラ", "おくら"],
  ["さつまいも", "サツマイモ", "薩摩芋", "さつま芋"],
  ["れんこん", "レンコン", "蓮根"],
  ["まいたけ", "マイタケ", "舞茸"],
  ["エリンギ", "えりんぎ"],
  ["鮭", "しゃけ", "塩鮭", "生鮭", "サーモン", "鮭切り身"],
  ["たら", "タラ", "鱈", "生たら"],
  ["えび", "エビ", "海老", "むきえび"],
  ["さば缶", "サバ缶", "鯖缶", "さば水煮缶"],
  ["ツナ缶", "ツナ", "シーチキン"],
  ["厚揚げ", "生揚げ", "あつあげ"],
  ["油揚げ", "あぶらあげ", "油あげ"],
  ["パスタ", "スパゲッティ", "スパゲティ", "スパゲッティー"],
  ["うどん", "冷凍うどん", "ゆでうどん"],
  ["食パン", "しょくぱん", "山型パン"],
  ["チーズ", "ピザ用チーズ", "とろけるチーズ", "スライスチーズ"],
];

/** カタカナ→ひらがな、全角英数→半角、空白除去、小文字化 */
export function basicNormalize(name: string): string {
  return name
    .normalize("NFKC") // 全角英数字や半角カナを標準の形にそろえます
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s　・]/g, "")
    .toLowerCase();
}

// 別名 → 代表名 の早見表を、最初に1回だけ作っておきます
const aliasMap = new Map<string, string>();
for (const group of ALIAS_GROUPS) {
  for (const n of group) aliasMap.set(basicNormalize(n), basicNormalize(group[0]));
}

// 長い別名から順に並べた一覧（「国産玉ねぎ」に「ねぎ」より先に「玉ねぎ」を当てるため）
const aliasKeysLongFirst = [...aliasMap.keys()].sort((a, b) => b.length - a.length);

/**
 * 比較用の名前と、それが別名表に載っている食材かどうかを返します。
 * 「国産玉ねぎ」のように表にない名前でも、表の名前を含んでいれば
 * いちばん長く一致したもの（ここでは「玉ねぎ」）として扱います。
 */
function resolve(name: string): { key: string; known: boolean } {
  const b = basicNormalize(name);
  const exact = aliasMap.get(b);
  if (exact) return { key: exact, known: true };
  const hit = aliasKeysLongFirst.find((k) => k.length >= 2 && b.includes(k));
  if (hit) return { key: aliasMap.get(hit)!, known: true };
  return { key: b, known: false };
}

/** 比較用の名前（別名は代表名に置き換え済み） */
export function canonicalName(name: string): string {
  return resolve(name).key;
}

/**
 * 2つの食材名が同じ食材を指していそうか。
 * ・別名表で同じグループなら同じ（玉ねぎ = タマネギ）
 * ・両方とも表に載っていない名前なら、片方がもう片方を含むとき同じ（2文字以上）
 * 「ねぎ」と「玉ねぎ」は表で別グループなので、別の食材になります。
 */
export function sameIngredient(a: string, b: string): boolean {
  if (sameOne(a, b)) return true;
  // 「しょうゆ・みりん・ごま油」のように区切りで並んだ名前は、1つずつ比べます。
  // まとめてつなげると「みりん・ごま」の中に「りんご」が見つかる、といった誤りが起きるためです。
  const ta = splitNames(a);
  const tb = splitNames(b);
  if (ta.length === 1 && tb.length === 1) return false;
  return ta.some((x) => tb.some((y) => sameOne(x, y)));
}

/** 「・」「、」「/」や空白で区切られた名前を分けます */
function splitNames(name: string): string[] {
  const parts = name.normalize("NFKC").split(/[・、,/\s]+/).filter(Boolean);
  return parts.length ? parts : [name];
}

/** 区切りのない名前どうしの比較 */
function sameOne(a: string, b: string): boolean {
  const x = resolve(a);
  const y = resolve(b);
  if (!x.key || !y.key) return false;
  if (x.key === y.key) return true;
  if (x.known && y.known) return false;
  // 区切りのある名前を「含む」で比べると誤りが出るので、ここでは区切りのない名前だけにします
  if (splitNames(a).length > 1 || splitNames(b).length > 1) return false;
  const [short, long] = x.key.length <= y.key.length ? [x.key, y.key] : [y.key, x.key];
  return short.length >= 2 && long.includes(short);
}

/** 文字列のリストに、その食材が含まれるか（苦手な食材のチェックなどに使います） */
export function includesIngredient(list: string[], name: string): boolean {
  return list.some((x) => sameIngredient(x, name));
}
