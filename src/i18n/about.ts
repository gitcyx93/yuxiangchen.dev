// About 页的文案。先做中文；英文、日文版按同样的结构补一份即可。
// 2026-12-02：主人给了要点（中国人、住新潟、MBA 在读、做过摄影师、做 iOS 和 Mac 开发、在做的项目），
// 让 agent 写，字要少。下面的句子是 agent 写的，等主人改。

export type Lang = 'zh';

export type PinId = 'takada' | 'nagaoka' | 'yahiko' | 'yuzawa';

type Season = {
  id: PinId;
  season: string;
  name: string;
  href: string;
  thumb: string;
  /** 这一季从几月开始（1–12），用来按当前月份默认选中 */
  from: number;
  /** 地图项目同一季白天的开场画面 */
  map: string;
  /** 地点在地图画面上的位置（百分比），由县界轮廓对齐画面算出 */
  at: [number, number];
};

type Project = {
  name: string;
  desc: string;
  href?: string;
  meta: string;
};

export type About = {
  htmlLang: string;
  title: string;
  description: string;
  name: string;
  nameLocal: string;
  lede: string;
  niigata: {
    label: string;
    hint: string;
    play: string;
    open: string;
    seasons: Season[];
    map: Project & { imageAlt: string };
  };
  labels: { work: string; contact: string };
  work: Project[];
  contact: { label: string; value: string; href: string }[];
  contactNote: string;
};

export const ABOUT: Record<Lang, About> = {
  zh: {
    htmlLang: 'zh-CN',
    title: 'Chen Yuxiang',
    description: '陈宇翔。中国人，住在日本新潟。MBA 在读，做过摄影师，现在做 iOS 和 Mac 应用。',
    name: 'Chen Yuxiang',
    nameLocal: '陈宇翔',
    lede: '中国人，住在日本新潟。MBA 在读。做过摄影师，现在做 iOS 和 Mac 应用。',
    niigata: {
      label: '新潟',
      hint: '我住的地方。点地图上的季节。',
      play: '播放',
      open: '全屏 ↗',
      seasons: [
        { id: 'takada', season: '春', name: '高田夜樱', href: '/niigata/takada-yozakura.html', thumb: '/niigata/thumbs/takada-yozakura.webp', from: 3, map: '/niigata/map-spring.webp', at: [30.24, 74.48] },
        { id: 'nagaoka', season: '夏', name: '长冈花火', href: '/niigata/nagaoka-hanabi.html', thumb: '/niigata/thumbs/nagaoka-hanabi.webp', from: 6, map: '/niigata/map-summer.webp', at: [51.26, 57.68] },
        { id: 'yahiko', season: '秋', name: '弥彦', href: '/niigata/yahiko.html', thumb: '/niigata/thumbs/yahiko.webp', from: 9, map: '/niigata/map-autumn.webp', at: [50.73, 44.98] },
        { id: 'yuzawa', season: '冬', name: '越后汤泽', href: '/niigata/yuzawa.html', thumb: '/niigata/thumbs/yuzawa.webp', from: 12, map: '/niigata/map-winter.webp', at: [50.16, 82.85] },
      ],
      map: {
        name: '新潟立体地图',
        desc: '把整个县做成一张能走进去的地图。',
        meta: '制作中',
        imageAlt: '新潟立体地图的开场画面：新潟县和佐渡岛',
      },
    },
    labels: { work: '在做的', contact: '联系' },
    work: [
      {
        name: 'iOS / Mac 应用',
        desc: '【占位：应用名和一句话，等主人补】',
        meta: '',
      },
      {
        name: '新潟数据档案',
        href: 'https://github.com/gitcyx93/niigata-data-archive',
        desc: '早期用公开数据画的新潟图表。',
        meta: '归档 →',
      },
    ],
    contact: [
      { label: 'Email', value: 'chen@yuxiangchen.dev', href: 'mailto:chen@yuxiangchen.dev' },
      { label: 'GitHub', value: 'gitcyx93', href: 'https://github.com/gitcyx93' },
    ],
    contactNote: '不用注册，不用关注，直接写信就行。',
  },
};
