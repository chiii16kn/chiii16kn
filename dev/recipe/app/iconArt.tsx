// アイコンの絵です（緑の背景に、白いお皿と黄色い目玉焼き）。
// 文字を使わず図形だけで描くので、フォントのダウンロードが要りません。
export function IconArt({ size }: { size: number }) {
  const u = size / 100; // 1目盛り = アイコンの1%
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#2f8f5b" }}>
      <div style={{ width: 70 * u, height: 70 * u, borderRadius: "50%", background: "#ffffff", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ width: 46 * u, height: 40 * u, borderRadius: "50%", background: "#fff6dc", border: `${2 * u}px solid #f0dc9a`, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ width: 18 * u, height: 18 * u, borderRadius: "50%", background: "#f5b301" }} />
        </div>
      </div>
    </div>
  );
}
