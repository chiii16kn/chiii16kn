// 期限についての注意書きです。
// 期限はあくまで目安で、アプリもAIも実物を見ていないことを、いつも画面に出しておきます。
// 大事な一文は常に見えるようにし、くわしい説明は「詳しく」を押すと開くようにしています
// （長い文が毎回画面の上を占めると、一覧が見づらくなるため）。

export function Disclaimer() {
  return (
    <details className="caution">
      <summary>
        <span aria-hidden>⚠️</span>
        <span>
          期限は<strong>目安</strong>です。アプリもAIも実物を見ていません。食べるかの<strong>最終判断はご自身で</strong>。
          <span className="caution-more">詳しく</span>
        </span>
      </summary>
      <p>
        安全かどうかは、アプリにもAI（Claude）にも判断できません。食べる前に、見た目・におい・パッケージの表示を確かめてください。
        パッケージに期限が書いてあれば、食材の「編集」でその日付を入れると、そちらが優先されます。
      </p>
    </details>
  );
}
