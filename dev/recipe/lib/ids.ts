// ============================================================
// データ1つ1つに付ける「背番号」（ID）を作ります。
// crypto.randomUUID() という便利な機能もありますが、
// iPhone で http://（鍵マークなし）のページを開いたときは使えないため、
// どこでも動く簡単な作り方にしています。
// ============================================================

let counter = 0;

export function newId(): string {
  counter = (counter + 1) % 1000;
  return (
    Date.now().toString(36) +
    counter.toString(36) +
    Math.random().toString(36).slice(2, 7)
  );
}
