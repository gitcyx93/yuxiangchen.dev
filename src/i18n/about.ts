// About 页的文案。先做中文；英文、日文版按同样的结构补一份即可。
// 2026-12-02：主人给了要点（中国人、住新潟、MBA 在读、做过摄影师、做 iOS 和 Mac 开发、在做的项目），
// 让 agent 写，字要少，只要文字和一张照片。下面的句子是 agent 写的，等主人改。

export type Lang = 'zh';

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
  title: string;
  description: string;
  name: string;
  nameLocal: string;
  /** 一句一个元素，换行只落在句与句之间 */
  lede: string[];
  photo: { src: string; alt: string; href: string; caption: string };
  labels: { work: string; contact: string };
  work: Project[];
  contact: Link[];
  contactNote: string;
};

export const ABOUT: Record<Lang, About> = {
  zh: {
    htmlLang: 'zh-CN',
    title: 'Chen Yuxiang',
    description: '陈宇翔。中国人，住在日本新潟。MBA 在读，做过摄影师，现在做 iOS 和 Mac 应用。',
    name: 'Chen Yuxiang',
    nameLocal: '陈宇翔',
    lede: ['中国人，住在日本新潟。', 'MBA 在读。', '做过摄影师，现在做 iOS 和 Mac 应用。'],
    photo: {
      src: '/portrait-retouch/portrait.webp',
      alt: '陈宇翔在弥彦山顶的标牌前',
      href: '/portrait-retouch/',
      caption: '这张照片是怎么修的 →',
    },
    labels: { work: '在做的', contact: '联系' },
    work: [
      {
        name: 'iOS / Mac 应用',
        desc: '【占位：应用名和一句话，等主人补】',
      },
      {
        name: '新潟四季小动画',
        desc: '每季一段竖屏短片，用网页代码画的。',
        links: [
          { label: '春 · 高田夜樱', href: '/niigata/takada-yozakura.html' },
          { label: '夏 · 长冈花火', href: '/niigata/nagaoka-hanabi.html' },
          { label: '秋 · 弥彦', href: '/niigata/yahiko.html' },
          { label: '冬 · 越后汤泽', href: '/niigata/yuzawa.html' },
        ],
      },
      {
        name: '新潟立体地图',
        desc: '把整个县做成一张能走进去的地图。',
        meta: '制作中',
      },
      {
        name: '新潟数据档案',
        desc: '早期用公开数据画的新潟图表。',
        links: [{ label: 'GitHub', href: 'https://github.com/gitcyx93/niigata-data-archive' }],
        meta: '归档',
      },
    ],
    contact: [
      { label: 'chen@yuxiangchen.dev', href: 'mailto:chen@yuxiangchen.dev' },
      { label: 'GitHub', href: 'https://github.com/gitcyx93' },
    ],
    contactNote: '不用注册，不用关注，直接写信就行。',
  },
};
