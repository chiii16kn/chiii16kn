// ============================================================
// アプリで使う「データの形」をまとめたファイルです。
// TypeScript の type / interface は「この箱にはこういう項目が入る」という設計図です。
// 設計図を1か所にまとめておくと、項目名の書き間違いを自動で見つけてもらえます。
// ============================================================

/** 日付は "2026-12-14" のような文字列で持ちます（時刻を持たないので、時差のずれが起きません） */
export type DateString = string;

/** Claude に相談して決めた「メモを反映した日持ち」 */
export interface MemoAdvice {
  /** 相談したときのメモの文。メモを書き換えたら、この相談結果は使わなくなります */
  memo: string;
  /** 何日もつか（最短の目安） */
  days: number;
  /** 日数を「買った日」から数えるか、「メモを書いた日」から数えるか */
  from: "purchase" | "memo";
  /** Claude が示した理由 */
  reason: string;
}

/** 冷蔵庫の中の食材1つ分 */
export interface Ingredient {
  id: string;
  name: string;
  /** 量（例：200）。単位は unit に入ります */
  amount: number;
  /** 量の単位（例：g、個、本） */
  unit: string;
  /** 個数・パック数（例：2パック）。分からなければ null */
  count: number | null;
  /** 買った日 */
  purchasedOn: DateString;
  /** 一言メモ（例：冷凍した） */
  memo: string;
  /** メモを最後に書き換えた日。「冷凍した日」などの代わりに使います */
  memoOn: DateString;
  /** 冷蔵での日持ちの最短目安（日数）。自動で入り、手で直せます */
  baseDays: number;
  /** baseDays を誰が決めたか：table=食材表から自動 / default=表になく仮の値 / manual=手で入力 */
  baseDaysSource: "table" | "default" | "manual";
  /** 期限の日付を手で決めた場合の日付。パッケージの表示を写すときに使います */
  expiryManual: DateString | null;
  /** Claude に相談したメモの反映結果 */
  memoAdvice: MemoAdvice | null;
}

/** 「作った」記録。最近食べた物・最近食べていない食材の計算に使います */
export interface MealRecord {
  id: string;
  date: DateString;
  recipeName: string;
  /** 使った食材名 */
  ingredients: string[];
}

/** 設定 */
export interface Settings {
  /** 苦手な食材（提案から外します） */
  dislikes: string[];
  /** アレルギーの食材（提案から外します） */
  allergies: string[];
  /** 何人分で作るか（1〜6。なければ1人分） */
  servings?: number;
  /** 最後にバックアップを書き出した日（なければ、まだ一度もしていない） */
  lastBackup?: DateString;
}

/** レシピの材料1つ分 */
export interface RecipeIngredient {
  name: string;
  /** 量。「少々」など数で言えないときは null */
  amount: number | null;
  unit: string;
  /** 代わりに使える食材（例：ほうれん草 → 小松菜・チンゲン菜）。在庫にあるほうを使います */
  alts?: string[];
}

/** 料理の種類（1日2品のとき、主菜と副菜を組み合わせるのに使います） */
export type RecipeKind = "主菜" | "副菜" | "汁物" | "主食";

/** レシピ1品 */
export interface Recipe {
  id: string;
  name: string;
  /** 調理時間の目安（分）。分からなければ null */
  minutes: number | null;
  ingredients: RecipeIngredient[];
  steps: string[];
  /** なぜこのレシピを選んだか */
  why: string;
  /** 料理の種類（分からなければなし） */
  kind?: RecipeKind;
  /** 材料の量が何人分か（なければ1人分） */
  servings?: number;
}

/** 食材の行方の記録（使い切った／捨てた）。「記録」画面の使い切り率に使います */
export interface FoodEvent {
  id: string;
  date: DateString;
  name: string;
  /** used=使い切った / wasted=捨てた */
  kind: "used" | "wasted";
  /** 金額の目安（円）。古い記録にはありません */
  value?: number;
}

/** 1日分の献立 */
export interface PlanDay {
  day: number;
  recipes: Recipe[];
}

/** 買い足す食材 */
export interface ShoppingItem {
  id: string;
  name: string;
  amount: number | null;
  unit: string;
  /** どのレシピのためか */
  forRecipe: string;
  checked: boolean;
}

/** 数日分の献立の提案 */
export interface Plan {
  createdOn: DateString;
  /** どこから来た提案か：trial=お試しモード / claude=Claudeの返答 */
  source: "trial" | "claude";
  days: PlanDay[];
  shopping: Omit<ShoppingItem, "id" | "checked">[];
  comment: string;
  /** 作り終えたレシピの id */
  doneRecipeIds: string[];
}

/** よく買う食材の記録1つ分 */
export interface BuyStat {
  count: number;
  amount: number;
  unit: string;
}

/**
 * 使う流れの「段階」。
 * add=食材を入れる / decide=ごはんを決める / shop=買い物 / cook=作る / tidy=余りの整理
 */
export type FlowStep = "add" | "decide" | "shop" | "cook" | "tidy";

/** 今どの段階にいるか。途中でアプリを閉じても、ホームから続きに戻れるように保存します */
export interface FlowState {
  step: FlowStep;
  /** 作る予定のレシピ（献立の中の id）。決まっていなければ null */
  recipeId: string | null;
  /** レシピの名前（「続きから：○○を作る」の表示用） */
  recipeName: string | null;
  /** 余りの整理で確かめる食材（在庫の id） */
  itemIds: string[];
  /** この段階になった日。古すぎる続きは出しません */
  on: DateString;
}

/** 端末に保存するデータ全体 */
export interface AppData {
  /** データの形の版。将来形を変えたときに古いデータを直すために使います */
  version: 1;
  items: Ingredient[];
  settings: Settings;
  history: MealRecord[];
  /** よく買う食材の記録（食材名 → 回数と、前回の量・単位） */
  buyStats: Record<string, BuyStat>;
  plan: Plan | null;
  shopping: ShoppingItem[];
  /** 保存したレシピ（お気に入り・自分で登録したレシピ・Claudeの提案を保存した物） */
  saved: Recipe[];
  /** 食材の行方の記録（新しい物ほど後ろ。最新の500件まで） */
  foodLog: FoodEvent[];
  /** 今の段階（流れの途中でなければ null） */
  flow: FlowState | null;
}
