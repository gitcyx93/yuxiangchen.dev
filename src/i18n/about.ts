// About 页的文案，中文、英文、日文三份，结构相同。
// 2026-12-02：主人给了要点（中国人、住新潟、MBA 在读、做过摄影师、做 iOS 和 Mac 开发、在做的项目），
// 让 agent 写，字要少。三种语言的句子都是 agent 写的，等主人改。

export type Lang = 'zh' | 'en' | 'ja';

type Link = { label: string; href: string; hrefLang?: string };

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
  photo: { src: string; alt: string; href: string; caption: string; hrefLang: string };
  labels: { work: string; contact: string; langs: string };
  work: Project[];
  contact: Link[];
  contactNote: string;
};

const PHOTO = '/portrait-retouch/portrait.webp';
const RETOUCH = '/portrait-retouch/';
const RETOUCH_JA = '/ja/portrait-retouch/';
const MAIL = { label: 'chen@yuxiangchen.dev', href: 'mailto:chen@yuxiangchen.dev' };
const GITHUB = { label: 'GitHub', href: 'https://github.com/gitcyx93' };
const ARCHIVE = 'https://github.com/gitcyx93/niigata-data-archive';
// 站内的几页。后三页是草稿（noindex），正文还没定；它们只有中文
const MAP = '/map/';
const INBOUND = '/niigata-inbound/';
const PHOTO_EDITING = '/photo-editing/';
// 计算器：同一页，中文和日文；短链在 public/_redirects
const BREAKEVEN = '/breakeven/';
const DECIDE = '/decide/';
const SCAN = '/scan/';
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
    photo: { src: PHOTO, alt: '陈宇翔在弥彦山顶的标牌前', href: RETOUCH, hrefLang: 'zh-CN', caption: '这张照片是怎么修的' },
    labels: { work: '在做的', contact: '联系', langs: '语言' },
    work: [
      // TODO（主人补）：应用名和一句话。没补之前这一行只显示名字
      { name: 'iOS / Mac 应用', desc: '' },
      { name: '划算计算器', desc: '买哪个划算，每月赚多少才不亏。数字都能改，图可以拖。', links: [{ label: '盈亏平衡', href: BREAKEVEN, hrefLang: 'zh-CN' }, { label: '方案比较', href: DECIDE, hrefLang: 'zh-CN' }] },
      { name: '3D 商品摄影', desc: '商品扫描一次，场景随便换。', links: [{ label: '打开', href: SCAN, hrefLang: 'zh-CN' }] },
      {
        name: '新潟四季小动画',
        desc: '每季一段竖屏短片，用网页代码画的。',
        links: [
          { label: '春 · 高田夜樱', href: FILMS.spring, hrefLang: 'zh-CN' },
          { label: '夏 · 长冈花火', href: FILMS.summer, hrefLang: 'zh-CN' },
          { label: '秋 · 弥彦山海', href: FILMS.autumn, hrefLang: 'zh-CN' },
          { label: '冬 · 越后汤泽', href: FILMS.winter, hrefLang: 'zh-CN' },
        ],
      },
      { name: '新潟立体地图', desc: '把整个县做成一张能走进去的地图。', links: [{ label: '打开', href: MAP }], meta: '制作中' },
      { name: '新潟的外国客人', desc: '他们从哪里来、去哪里、什么季节来。用日本观光厅的数据画的。', links: [{ label: '打开', href: INBOUND, hrefLang: 'zh-CN' }], meta: '草稿' },
      { name: '照片编辑简史', desc: '从今天往回走，看人们是怎么修照片的。', links: [{ label: '打开', href: PHOTO_EDITING, hrefLang: 'zh-CN' }], meta: '草稿' },
      { name: '肖像后期', desc: '把一张肖像拆成三层，每一层接受多少，自己定。', links: [{ label: '打开', href: RETOUCH, hrefLang: 'zh-CN' }], meta: '草稿' },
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
    photo: { src: PHOTO, alt: 'Chen Yuxiang at the summit marker of Mount Yahiko', href: RETOUCH_JA, hrefLang: 'ja', caption: 'How this photo was retouched (Japanese)' },
    labels: { work: 'Now', contact: 'Contact', langs: 'Language' },
    work: [
      { name: 'iOS / Mac apps', desc: '' },
      { name: 'Is it worth it?', desc: 'Which option pays off, and how much you need to earn each month to break even. You can edit the numbers and drag the charts.', links: [{ label: 'Break-even (Japanese)', href: `/ja${BREAKEVEN}`, hrefLang: 'ja' }, { label: 'Compare options (Japanese)', href: `/ja${DECIDE}`, hrefLang: 'ja' }] },
      { name: '3D product photography', desc: 'Scan a product once, then place it in any scene.', links: [{ label: 'Open (Japanese)', href: `/ja${SCAN}`, hrefLang: 'ja' }] },
      {
        name: 'Niigata in four seasons',
        desc: 'One short vertical film per season, drawn in web code.',
        links: [
          { label: 'Spring · Takada night blossoms (Simplified Chinese)', href: FILMS.spring, hrefLang: 'zh-CN' },
          { label: 'Summer · Nagaoka fireworks (Simplified Chinese)', href: FILMS.summer, hrefLang: 'zh-CN' },
          { label: 'Autumn · Yahiko in autumn (Simplified Chinese)', href: FILMS.autumn, hrefLang: 'zh-CN' },
          { label: 'Winter · Echigo-Yuzawa snow (Simplified Chinese)', href: FILMS.winter, hrefLang: 'zh-CN' },
        ],
      },
      { name: 'Niigata 3D map', desc: 'The whole prefecture as a map you can walk into.', links: [{ label: 'Open (some content in Chinese)', href: `${MAP}#en`, hrefLang: 'en' }], meta: 'In progress' },
      { name: 'Foreign guests in Niigata', desc: 'Where they come from, where they go, and in which season, drawn from Japan Tourism Agency data.', links: [{ label: 'Open (Simplified Chinese)', href: INBOUND, hrefLang: 'zh-CN' }], meta: 'Draft' },
      { name: 'A short history of photo editing', desc: 'Walking back from today to see how people have retouched photographs.', links: [{ label: 'Open (Simplified Chinese)', href: PHOTO_EDITING, hrefLang: 'zh-CN' }], meta: 'Draft' },
      { name: 'Portrait retouching', desc: 'One portrait split into three layers; you decide how much of each to accept.', links: [{ label: 'Open (Japanese)', href: RETOUCH_JA, hrefLang: 'ja' }], meta: 'Draft' },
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
    photo: { src: PHOTO, alt: '弥彦山の山頂標識の前に立つ陳宇翔', href: RETOUCH_JA, hrefLang: 'ja', caption: 'この写真の仕上げ方' },
    labels: { work: 'いま作っているもの', contact: '連絡先', langs: '言語' },
    work: [
      { name: 'iOS / Mac アプリ', desc: '' },
      { name: 'お得度シミュレーター', desc: 'どれを買うと得か、毎月いくら稼げば黒字か。数字を変えたり、グラフをドラッグしたりできます。', links: [{ label: '損益分岐', href: `/ja${BREAKEVEN}`, hrefLang: 'ja' }, { label: 'プラン比較', href: `/ja${DECIDE}`, hrefLang: 'ja' }] },
      { name: '3D 商品撮影', desc: '商品のスキャンは一度、場面は何度でも。', links: [{ label: '開く', href: `/ja${SCAN}`, hrefLang: 'ja' }] },
      {
        name: '新潟 四季のミニアニメ',
        desc: '季節ごとに一本、縦型のショート。ウェブのコードで描いています。',
        links: [
          { label: '春・高田の夜桜（簡体字中国語）', href: FILMS.spring, hrefLang: 'zh-CN' },
          { label: '夏・長岡花火（簡体字中国語）', href: FILMS.summer, hrefLang: 'zh-CN' },
          { label: '秋・弥彦の秋（簡体字中国語）', href: FILMS.autumn, hrefLang: 'zh-CN' },
          { label: '冬・越後湯沢 雪国（簡体字中国語）', href: FILMS.winter, hrefLang: 'zh-CN' },
        ],
      },
      { name: '新潟立体マップ', desc: '県まるごと、歩いて入れる地図に。', links: [{ label: '開く（一部は中国語）', href: `${MAP}#ja`, hrefLang: 'ja' }], meta: '制作中' },
      { name: '新潟を訪れる外国人客', desc: 'どこから来て、どこへ行き、どの季節に来るのか。観光庁のデータで描きました。', links: [{ label: '開く（簡体字中国語）', href: INBOUND, hrefLang: 'zh-CN' }], meta: '下書き' },
      { name: '写真編集の小史', desc: '現在からさかのぼって、人が写真をどう加工してきたかをたどります。', links: [{ label: '開く（簡体字中国語）', href: PHOTO_EDITING, hrefLang: 'zh-CN' }], meta: '下書き' },
      { name: 'ポートレートの仕上げ', desc: '一枚の肖像を三層に分け、各層をどこまで受け入れるかは自分で決めます。', links: [{ label: '開く', href: RETOUCH_JA, hrefLang: 'ja' }], meta: '下書き' },
      { name: '新潟データアーカイブ', desc: '公開データで描いた、初期の新潟のグラフ。', links: [{ label: 'GitHub', href: ARCHIVE }], meta: 'アーカイブ' },
    ],
    contact: [MAIL, GITHUB],
    contactNote: '登録もフォローもいりません。メールをどうぞ。',
  },
};
