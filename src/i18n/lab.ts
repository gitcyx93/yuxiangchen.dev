import type { Lang } from './about';

export type LabSlug = 'seasons' | 'optics' | 'pond' | 'tiles' | 'chime' | 'musicbox' | 'lantern' | 'herbarium';

export const HOME_PATH: Record<Lang, string> = {
  zh: '/',
  en: '/en/',
  ja: '/ja/',
};

export function subPath(lang: Lang, slug: LabSlug): string {
  return lang === 'zh' ? `/${slug}/` : `/${lang}/${slug}/`;
}

export const LAB_NAV: Record<Lang, { home: string; langsLabel: string; htmlLang: string; langName: string }> = {
  zh: { home: '首页', langsLabel: '语言', htmlLang: 'zh-CN', langName: '中文' },
  en: { home: 'Home', langsLabel: 'Language', htmlLang: 'en', langName: 'English' },
  ja: { home: 'ホーム', langsLabel: '言語', htmlLang: 'ja', langName: '日本語' },
};
