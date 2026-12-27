import { useLanguage } from '../language-provider';

/** For screens that mix fixed text with user content: translate at the source, not by rewriting the DOM. */
export function useT() {
  const { language } = useLanguage();
  const t = (en: string, ar: string) => (language === 'ar' ? ar : en);
  return { t, locale: language === 'ar' ? 'ar-JO' : 'en-GB', dir: language === 'ar' ? 'rtl' : 'ltr' };
}
