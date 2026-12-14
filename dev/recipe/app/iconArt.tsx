// ============================================================
// アプリのアイコンの絵です（「めぐるごはん」・パステルカラー）。
//   ・真ん中：ごはんを盛ったお茶わん（青菜をひとつまみ）
//   ・まわり：ぐるっと回る2本の矢印 ＝ 余った食材が次の料理へ「めぐる」
// SVG（図形を数字で描く画像の形式）で描いています。座標は 100×100 のマス目です。
// 文字を使わないので、フォントのダウンロードが要らず、ビルドで失敗しにくくなります。
// iPhone はホーム画面のアイコンの角を自動で丸めるので、背景は四角いまま塗ります。
//
// 練習：BG（背景色）や BOWL（お茶わんの色）を変えると、アイコンの色が変わります。
// ============================================================

const BG = "#8fd3b1"; // 背景（パステルのミント。アプリのメインの色と同じ）
const RING = "#ffffff"; // めぐる矢印
const BOWL = "#ffb59e"; // お茶わん
const BOWL_DARK = "#f0957a"; // お茶わんの縁と高台（底の台）
const RICE = "#fffdf7"; // ごはん
const LEAF = "#5fbf92"; // 青菜

export function IconArt({ size }: { size: number }) {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex" }}>
      <svg width={size} height={size} viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
        <rect x="0" y="0" width="100" height="100" fill={BG} />

        {/* めぐる矢印（上の弧）：左から右上へ、時計回り */}
        <path d="M15.2 37.3 A37 37 0 0 1 78.3 26.2" fill="none" stroke={RING} strokeWidth="5" strokeLinecap="round" />
        <polygon points="82.2,30.8 82.1,23.0 74.5,29.4" fill={RING} stroke={RING} strokeWidth="1.5" strokeLinejoin="round" />
        {/* めぐる矢印（下の弧）：右から左下へ、時計回り */}
        <path d="M84.8 62.7 A37 37 0 0 1 21.7 73.8" fill="none" stroke={RING} strokeWidth="5" strokeLinecap="round" />
        <polygon points="17.8,69.2 17.9,77.0 25.5,70.6" fill={RING} stroke={RING} strokeWidth="1.5" strokeLinejoin="round" />

        {/* ごはん（こんもりした山） */}
        <path d="M31 53 Q31 35 50 34 Q69 35 69 53 Z" fill={RICE} />
        {/* 青菜 */}
        <ellipse cx="57" cy="39.5" rx="5" ry="2.4" fill={LEAF} transform="rotate(-28 57 39.5)" />
        <ellipse cx="51.5" cy="38.5" rx="3.6" ry="1.8" fill={LEAF} transform="rotate(20 51.5 38.5)" />
        {/* お茶わん */}
        <path d="M27 52 H73 Q72 70 50 72 Q28 70 27 52 Z" fill={BOWL} />
        <rect x="27" y="51" width="46" height="2.6" rx="1.3" fill={BOWL_DARK} />
        <rect x="43" y="71" width="14" height="4" rx="1.5" fill={BOWL_DARK} />
        {/* お茶わんの模様（小さな点） */}
        <circle cx="40" cy="61" r="1.6" fill={RICE} opacity="0.85" />
        <circle cx="50" cy="63" r="1.6" fill={RICE} opacity="0.85" />
        <circle cx="60" cy="61" r="1.6" fill={RICE} opacity="0.85" />
      </svg>
    </div>
  );
}
