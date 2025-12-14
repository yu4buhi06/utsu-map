/**
 * MVPの最低限フィルタ（完璧ではない）
 * - 電話番号らしきもの
 * - メール
 * - URL
 * - 住所っぽい「丁目」「番地」「号」など
 */
export function violatesBasicRules(comment: string): string | null {
  const s = comment.trim();
  if (!s) return null;

  // email
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(s)) return "メールアドレスは投稿できません。";

  // URL
  if (/https?:\/\//i.test(s) || /www\./i.test(s)) return "URLは投稿できません。";

  // phone (very rough)
  if (/(\d{2,4}[-(]?\d{2,4}[-)]?\d{3,4})/.test(s)) return "電話番号らしき文字列は投稿できません。";

  // address-ish
  if (/(丁目|番地|号|マンション|アパート|ビル|部屋)/.test(s)) return "住所らしき情報は投稿できません。";

  return null;
}
