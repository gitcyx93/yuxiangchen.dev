export type ScanLang = 'zh' | 'ja';
export const SCAN_LANGS: ScanLang[] = ['zh', 'ja'];

export const FILMS = [
  { key: 'a-tea', still: 's-tea' },
  { key: 'bowl-trio', still: 's-ice' },
  { key: 'b-water', still: 's-water' },
  { key: 'shoe-door', still: 's-door' },
  { key: 'shoe-step', still: 's-sand' },
] as const;

export const SCENES = ['s-ice', 's-dark', 's-warm', 's-tea', 's-water'] as const;

// Studio 8x10 (Tokyo), tax included, read 2026-12-23:
// https://www.studio8x10.com/price.html
export const PRICE = {
  pack3h: 44000, pack5h: 69300, extra15m: 3850,
  movie: 24200, stylist: 41800, backdrop: 4400, edit: 24200,
};
export const HOURS_PER_SCENE = 1.5; // our estimate, stated on the page

const SRC = {
  price: 'https://www.studio8x10.com/price.html',
  movie: 'https://www.studio8x10.com/e-movie.html',
  eano: 'https://eano.jp/plan/',
  partner: 'https://satsueipartner.com/cost/product/',
};

export const SCAN = {
  zh: {
    htmlLang: 'zh-CN', path: '/scan/', name: '中文',
    title: '扫描一次，场景随便换',
    desc: '一只碗、一双鞋，用 iPhone 扫成模型，背景、灯光、机位都在电脑里换。',
    h1: ['扫描一次，', '场景随便换'],
    lede: '碗和鞋都用 iPhone 扫成了模型。换机位、换灯、换背景，不用再碰实物。',
    bowl: '碗', shoe: '鞋', object: '商品', backdrop: '背景',
    bg: { paper: '白纸', ice: '冰蓝', dark: '暗棚', clay: '陶土' },
    lamp: '灯，可以拖动', canvas: '3D 模型，可以拖动旋转', langs: '语言',
    filmsH: '两个模型，五条片子',
    filmsP: 'iPhone 记录深度和照片，电脑把形状和花纹一起重建成模型，再放进 Blender 布景、打光、运镜。茶、热气、水面和沙地，都是在电脑里加的。',
    films: { 'a-tea': '窗光下的一碗茶', 'bowl-trio': '冰蓝、暗棚、暖棚', 'b-water': '一滴水', 'shoe-door': '留门', 'shoe-step': '最后一步' },
    billH: ['同样的场景，', '搬进影棚拍'],
    billP: '一次拍摄要凑齐场地、灯光、相机、摄影师、布景和剪辑。点选场景，看要花多少。',
    scenes: { 's-ice': '冰蓝', 's-dark': '暗棚', 's-warm': '暖棚', 's-tea': '窗光与茶', 's-water': '水面' },
    billName: '影棚账单', per: '每个场景：照片，加一条 30 秒内的短片',
    rows: { studio: '影棚、摄影师、器材', movie: '摄像机和视频灯光', stylist: '布景师', backdrop: '换背景', edit: '剪辑' },
    hours: '{n} 小时', once: '1 次', times: '{n} 次', clips: '{n} 条',
    total: '合计', yen: '{n} 日元起',
    again: '改天想再补一个场景', againV: '再付 {n} 日元起',
    vsH: '换成模型', studioCol: '影棚', modelCol: '模型',
    vs: [
      ['商品要到场', '每次开拍都要', '扫描那一次'],
      ['占用影棚', '{h}', '不用'],
      ['换背景和灯光', '搬 {n} 套布景', '在电脑里换'],
      ['改天补一个场景', '重新约人、重新布置', '打开同一个模型'],
      ['花时间的地方', '布置、拍摄、修图、剪辑', '扫描、布景、渲染、剪辑'],
    ],
    noteH: '价格从哪里来',
    notes: [
      { t: '账单用东京一家影棚公开的价目表，含税，2026 年 12 月 23 日查看。', a: [['Studio 8x10 价目表', SRC.price], ['视频拍摄', SRC.movie]] },
      { t: '每个场景 1.5 小时是估算，包括布置、打光、拍照片和短片，选几个场景都按一天拍完算。这家影棚自己给的参考是：带模特的商品，照片和短片一起拍，3 小时 3 到 5 件。', a: [] },
      { t: '只要白底照片的话，影棚很便宜：同一家 3 张 1,540 日元起。贵在换场景和拍短片。', a: [] },
      { t: '另外两家可以对照（EANO 为不含税价，撮影パートナー没有写明）。EANO：白底加简单布景的照片，一次 8 万到 15 万日元；修图一张 500 日元起。撮影パートナー：有布景的商品照，一张 3 万日元起。', a: [['EANO', SRC.eano], ['撮影パートナー', SRC.partner]] },
    ],
    endH: '自己转一转',
    end: { bowl: '往碗里倒水，看能装多少', shoe: '按脚长找尺码' },
  },
  ja: {
    htmlLang: 'ja', path: '/ja/scan/', name: '日本語',
    title: 'スキャンは一度、場面は何度でも',
    desc: '碗と靴をiPhoneでスキャンして3Dモデルに。背景も照明もカメラも、パソコンの中で変えられます。',
    h1: ['スキャンは一度、', '場面は何度でも'],
    lede: '碗も靴も、iPhoneでスキャンした3Dモデルです。カメラの位置も照明も背景も、実物に触れずに変えられます。',
    bowl: '碗', shoe: '靴', object: '商品', backdrop: '背景',
    bg: { paper: '白紙', ice: '氷の青', dark: '暗いスタジオ', clay: '土色' },
    lamp: '照明（ドラッグで移動）', canvas: '3Dモデル（ドラッグで回転）', langs: '言語',
    filmsH: '2つのモデルから、5本の映像',
    filmsP: 'iPhoneで奥行きと写真を記録し、パソコンで形と柄をまとめて3Dモデルに復元。それをBlenderに置いて、セットを組み、光を当て、カメラを動かします。お茶も湯気も水面も砂地も、パソコンの中で加えたものです。',
    films: { 'a-tea': '窓明かりの茶', 'bowl-trio': '氷、暗がり、温もり', 'b-water': 'ひとしずく', 'shoe-door': '閉まりきらぬ戸', 'shoe-step': '最後の一歩' },
    billH: ['同じ場面を、', 'スタジオで撮ると'],
    billP: '一度の撮影に、場所、照明、カメラ、カメラマン、セット、編集がすべて必要です。場面を選ぶと、費用が出ます。',
    scenes: { 's-ice': '氷の青', 's-dark': '暗いスタジオ', 's-warm': '暖色のセット', 's-tea': '窓明かりと茶', 's-water': '水面' },
    billName: 'スタジオの費用', per: '1場面につき、写真と30秒以内の動画1本',
    rows: { studio: 'スタジオ・カメラマン・機材', movie: '動画カメラと動画用照明', stylist: 'スタイリスト', backdrop: '背景の交換', edit: '動画の編集' },
    hours: '{n}時間', once: '1回', times: '{n}回', clips: '{n}本',
    total: '合計', yen: '{n}円〜',
    again: '後日、もう1場面撮り足すと', againV: 'さらに{n}円〜',
    vsH: 'モデルに置きかえると', studioCol: 'スタジオ', modelCol: '3Dモデル',
    vs: [
      ['商品の用意', '撮影のたびに必要', 'スキャンの一度だけ'],
      ['スタジオの利用', '{h}', '不要'],
      ['背景と照明の変更', 'セットを{n}回組む', 'パソコンの中で変える'],
      ['後日の撮り足し', '人を集めて、組み直す', '同じモデルを開く'],
      ['時間がかかるところ', '準備、撮影、写真の補正、編集', 'スキャン、セット、レンダリング、編集'],
    ],
    noteH: '料金の出どころ',
    notes: [
      { t: '東京のスタジオが公開している料金表で計算しています。税込、2026年12月23日に確認。', a: [['スタジオ エイト・バイ・テン 料金表', SRC.price], ['動画撮影', SRC.movie]] },
      { t: '1場面あたり1.5時間は見積もりです。準備、照明、写真と動画の撮影を含み、何場面でも1日で撮り終える計算です。同スタジオの目安では、モデル着用の商品で写真と動画を同時に撮る場合、3時間で3〜5型です。', a: [] },
      { t: '白背景の写真だけなら、スタジオでも安く済みます。同じスタジオで3カット1,540円から。費用がかさむのは、場面の変更と動画です。', a: [] },
      { t: 'ほかの2社の例（EANOは税抜、撮影パートナーは税の表記なし）。EANOは、白背景と簡単なイメージ写真の撮影で一度に8万〜15万円、レタッチは1カット500円から。撮影パートナーは、商品イメージ撮影が1カット3万円から。', a: [['EANO', SRC.eano], ['撮影パートナー', SRC.partner]] },
    ],
    endH: '手にとるように、回してみる',
    end: { bowl: '水を注いで、容量を見る', shoe: '足の長さからサイズを選ぶ' },
  },
} as const;
