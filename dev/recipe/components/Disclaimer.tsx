// 期限についての注意書きです。
// 期限はあくまで目安で、アプリもAIも実物を見ていないことを、いつも画面に出しておきます。

export function Disclaimer({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <p className="muted small">
        ※期限は目安です。アプリもAIも実物を見ていません。食べられるかは、見た目・におい・パッケージの表示を確かめてご自身で判断してください。
      </p>
    );
  }
  return (
    <div className="notice" role="note">
      <strong>期限は「目安」です。</strong>
      アプリもAI（Claude）も実物を見ていないため、安全かどうかは判断できません。
      食べられるかの最終判断は、見た目・におい・パッケージの表示を確かめて<strong>ご自身で</strong>してください。
      パッケージに期限が書いてあれば、そちらを優先して入力してください。
    </div>
  );
}
