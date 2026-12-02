// About 页的文案，中文、英文、日文三份，结构相同。
// 2026-12-02：主人给了要点（中国人、住新潟、MBA 在读、做过摄影师、做 iOS 和 Mac 开发、在做的项目），
// 让 agent 写，字要少。三种语言的句子都是 agent 写的，等主人改。

export type Lang = 'zh' | 'en' | 'ja';

type Link = { label: string; href: string };

type Project = {
  name: string;
  desc: string;
  /** 项目下面的一排小链接 */
  links?: Link[];
  /** 右侧的状态小字，如「制作中」 */
  meta?: string;
};

export type About = {
  htmlLang: string;
  path: string;
  langName: string;
  title: string;
  description: string;
  name: string;
  nameLocal?: string;
  /** 一句一个元素，换行只落在句与句之间 */
  lede: string[];
  photo: { src: string; alt: string; href: string; caption: string };
  labels: { work: string; contact: string; langs: string };
  work: Project[];
  contact: Link[];
  contactNote: string;
};

const PHOTO = '/portrait-retouch/portrait.webp';
const RETOUCH = '/portrait-retouch/';
const MAIL = { label: 'chen@yuxiangchen.dev', href: 'mailto:chen@yuxiangchen.dev' };
const GITHUB = { label: 'GitHub', href: 'https://github.com/gitcyx93' };
const ARCHIVE = 'https://github.com/gitcyx93/niigata-data-archive';
const FILMS = {
  spring: '/niigata/takada-yozakura.html',
  summer: '/niigata/nagaoka-hanabi.html',
  autumn: '/niigata/yahiko.html',
  winter: '/niigata/yuzawa.html',
};

export const LANGS: Lang[] = ['zh', 'en', 'ja'];

export const ABOUT: Record<Lang, About> = {
  zh: {
    htmlLang: 'zh-CN',
    path: '/',
    langName: '中文',
    title: 'Chen Yuxiang',
    description: '陈宇翔。中国人，住在日本新潟。MBA 在读，做过摄影师，现在做 iOS 和 Mac 应用。',
    name: 'Chen Yuxiang',
    nameLocal: '陈宇翔',
    lede: ['中国人，住在日本新潟。', 'MBA 在读。', '做过摄影师，现在做 iOS 和 Mac 应用。'],
    photo: { src: PHOTO, alt: '陈宇翔在弥彦山顶的标牌前', href: RETOUCH, caption: '这张照片是怎么修的' },
    labels: { work: '在做的', contact: '联系', langs: '语言' },
    work: [
      { name: 'iOS / Mac 应用', desc: '【占位：应用名和一句话，等主人补】' },
      {
        name: '新潟四季小动画',
        desc: '每季一段竖屏短片，用网页代码画的。',
        links: [
          { label: '春 · 高田夜樱', href: FILMS.spring },
          { label: '夏 · 长冈花火', href: FILMS.summer },
          { label: '秋 · 弥彦', href: FILMS.autumn },
          { label: '冬 · 越后汤泽', href: FILMS.winter },
        ],
      },
      { name: '新潟立体地图', desc: '把整个县做成一张能走进去的地图。', meta: '制作中' },
      { name: '新潟数据档案', desc: '早期用公开数据画的新潟图表。', links: [{ label: 'GitHub', href: ARCHIVE }], meta: '归档' },
    ],
    contact: [MAIL, GITHUB],
    contactNote: '不用注册，不用关注，直接写信就行。',
  },
  en: {
    htmlLang: 'en',
    path: '/en/',
    langName: 'English',
    title: 'Chen Yuxiang',
    description: 'Chen Yuxiang. From China, living in Niigata, Japan. MBA student, former photographer, now building iOS and Mac apps.',
    name: 'Chen Yuxiang',
    lede: ['From China, living in Niigata, Japan.', 'MBA student.', 'Former photographer, now building iOS and Mac apps.'],
    photo: { src: PHOTO, alt: 'Chen Yuxiang at the summit marker of Mount Yahiko', href: RETOUCH, caption: 'How this photo was retouched' },
    labels: { work: 'Now', contact: 'Contact', langs: 'Language' },
    work: [
      { name: 'iOS / Mac apps', desc: '[Placeholder: app name and one line, to be filled in]' },
      {
        name: 'Niigata in four seasons',
        desc: 'One short vertical film per season, drawn in web code.',
        links: [
          { label: 'Spring · Takada at night', href: FILMS.spring },
          { label: 'Summer · Nagaoka fireworks', href: FILMS.summer },
          { label: 'Autumn · Yahiko', href: FILMS.autumn },
          { label: 'Winter · Echigo-Yuzawa', href: FILMS.winter },
        ],
      },
      { name: 'Niigata 3D map', desc: 'The whole prefecture as a map you can walk into.', meta: 'In progress' },
      { name: 'Niigata data archive', desc: 'Early charts of Niigata from public data.', links: [{ label: 'GitHub', href: ARCHIVE }], meta: 'Archived' },
    ],
    contact: [MAIL, GITHUB],
    contactNote: 'No sign-up, no follow. Just write.',
  },
  ja: {
    htmlLang: 'ja',
    path: '/ja/',
    langName: '日本語',
    title: 'Chen Yuxiang',
    description: '陳宇翔。中国出身、新潟在住。MBA 在学中。元フォトグラファーで、いまは iOS と Mac のアプリを作っています。',
    name: 'Chen Yuxiang',
    nameLocal: '陳宇翔',
    lede: ['中国出身、新潟在住。', 'MBA 在学中。', '元フォトグラファー。', 'いまは iOS と Mac のアプリを作っています。'],
    photo: { src: PHOTO, alt: '弥彦山の山頂標識の前に立つ陳宇翔', href: RETOUCH, caption: 'この写真の仕上げ方' },
    labels: { work: 'いま作っているもの', contact: '連絡先', langs: '言語' },
    work: [
      { name: 'iOS / Mac アプリ', desc: '【仮：アプリ名とひとこと。本人が記入】' },
      {
        name: '新潟 四季のミニアニメ',
        desc: '季節ごとに一本、縦型のショート。ウェブのコードで描いています。',
        links: [
          { label: '春 · 高田の夜桜', href: FILMS.spring },
          { label: '夏 · 長岡花火', href: FILMS.summer },
          { label: '秋 · 弥彦', href: FILMS.autumn },
          { label: '冬 · 越後湯沢', href: FILMS.winter },
        ],
      },
      { name: '新潟立体マップ', desc: '県まるごと、歩いて入れる地図に。', meta: '制作中' },
      { name: '新潟データアーカイブ', desc: '公開データで描いた、初期の新潟のグラフ。', links: [{ label: 'GitHub', href: ARCHIVE }], meta: 'アーカイブ' },
    ],
    contact: [MAIL, GITHUB],
    contactNote: '登録もフォローもいりません。メールをどうぞ。',
  },
};
