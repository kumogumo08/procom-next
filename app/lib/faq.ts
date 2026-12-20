export const FAQ_THEMES = ['modern', 'neon', 'pop', 'elegant'] as const;
export const FAQ_LIMIT = 10;
export const QUESTION_LIMIT = 60;
export const ANSWER_LIMIT = 500;
export type FaqItem = { id: number; question: string; answer: string };
export type Faq = { theme: typeof FAQ_THEMES[number]; items: FaqItem[] };

export function validateFaq(raw: unknown, order: unknown): string | null {
  const count = Array.isArray(order) ? order.filter(id => id === 'FAQ').length : 0;
  if (count > 1) return 'FAQは1ブロックまで設置できます。';
  if (!count && raw === undefined) return null;
  const faq = raw as Faq | undefined;
  if (!faq || !Array.isArray(faq.items) || (count && !faq.items.length))
    return 'FAQに質問と回答を追加してください。';
  if (!FAQ_THEMES.includes(faq.theme) || Object.keys(faq).some(k => k !== 'theme' && k !== 'items'))
    return 'FAQのデザインを確認してください。';
  if (faq.items.length > FAQ_LIMIT) return 'FAQは10問までです。';
  const ids = new Set<number>();
  for (const [index, item] of faq.items.entries()) {
    if (!item || !Number.isSafeInteger(item.id) || ids.has(item.id) ||
        Object.keys(item).some(k => !['id', 'question', 'answer'].includes(k)))
      return 'FAQの項目を確認してください。';
    ids.add(item.id);
    if (typeof item.question !== 'string' || !item.question.trim() ||
        /[\r\n]/.test(item.question) || item.question.length > QUESTION_LIMIT)
      return `FAQの${index + 1}問目の質問を60文字以内で入力してください。`;
    if (typeof item.answer !== 'string' || !item.answer.trim() || item.answer.length > ANSWER_LIMIT)
      return `FAQの${index + 1}問目の回答を500文字以内で入力してください。`;
  }
  return null;
}
