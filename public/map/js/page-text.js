// Words on the page shell and the start menu: there before the content files load, so they live here and
// not in data/ui.json. Write only `zh`; `node tools/translate.cjs` fills `en` and `ja`.
export const PAGE = {
  "title": {"zh": "新潟冒险地图", "en": "Niigata Adventure Map", "ja": "新潟ぼうけんマップ"},
  "language": {"zh": "语言", "en": "Language", "ja": "言語"},
  "quality": {"zh": "画质", "en": "Graphics", "ja": "画質"},
  "qualityLite": {"zh": "载入最快，画面从简", "en": "Loads fastest, with a simpler picture", "ja": "読み込みが最も速く、表示はシンプルです"},
  "qualityAuto": {"zh": "按这台电脑自动选", "en": "Chosen to suit this computer", "ja": "お使いのパソコンに合わせて選びます"},
  "qualityFixed": {"zh": "档位越高越精细，也越吃显卡", "en": "Higher is finer, and harder on the graphics card", "ja": "高いほど細かく描き、グラフィックスの負荷も上がります"},
  "sound": {"zh": "声音", "en": "Sound", "ja": "サウンド"},
  "soundOn": {"zh": "开", "en": "On", "ja": "オン"},
  "soundOff": {"zh": "关", "en": "Off", "ja": "オフ"},
  "back": {"zh": "返回", "en": "Back", "ja": "戻る"},
  "start": {"zh": "开始", "en": "Start", "ja": "はじめる"},
  "stage": {"zh": "交互式新潟地图", "en": "Interactive map of Niigata", "ja": "インタラクティブ新潟マップ"},
  "hintDrag": {"zh": "拖动探索", "en": "Drag to explore", "ja": "ドラッグで探索"},
  "hintZoom": {"zh": "滚轮缩放", "en": "Scroll to zoom", "ja": "ホイールでズーム"},
  "hintZoomTouch": {"zh": "双指捏合缩放", "en": "Pinch to zoom", "ja": "ピンチでズーム"},
  "hintClick": {"zh": "点击地点查看", "en": "Click a spot to view", "ja": "場所をクリックして表示"},
  "hintClose": {"zh": "关闭操作提示", "en": "Dismiss controls hint", "ja": "操作ヒントを閉じる"},
  "artLab": {"zh": "美术实验室", "en": "Art Lab", "ja": "アートラボ"},
  "town": {"zh": "小镇", "en": "Town", "ja": "町"},
  "trip": {"zh": "查看行程", "en": "View itinerary", "ja": "行程を見る"}
};
// A touch screen has no wheel: where the main pointer is a finger (the same question css/map.css asks for the
// compass), the arrival hint's middle word is the pinch. Asked once, here, so whoever writes the hint needs no change.
if (globalThis.matchMedia?.('(pointer: coarse)').matches) PAGE.hintZoom = PAGE.hintZoomTouch;
export const STEPS = {
  "data": {"zh": "读取地图数据…", "en": "Loading map data…", "ja": "地図データを読み込んでいます…"},
  "terrain": {"zh": "铺开山与海…", "en": "Unfolding mountains and sea…", "ja": "山と海を広げています…"},
  "roads": {"zh": "修路架桥…", "en": "Building roads and bridges…", "ja": "道を通し、橋を架けています…"},
  "fields": {"zh": "开垦稻田…", "en": "Tilling rice paddies…", "ja": "田んぼを耕しています…"},
  "towns": {"zh": "种树盖房…", "en": "Planting trees, building houses…", "ja": "木を植えて家を建てています…"},
  "finish": {"zh": "准备出发…", "en": "Getting ready to go…", "ja": "出発の準備中…"}
};
// The start menu's picture qualities: the light scene, then the graphics panel's own presets (perf-switches.js).
export const QUALITY_LABELS = {
  "lite": {"zh": "轻量", "en": "Lite", "ja": "軽量"},
  "auto": {"zh": "自动", "en": "Auto", "ja": "自動"},
  "low": {"zh": "低", "en": "Low", "ja": "低"},
  "medium": {"zh": "中", "en": "Medium", "ja": "中"},
  "high": {"zh": "高", "en": "High", "ja": "高"},
  "ultra": {"zh": "极高", "en": "Ultra", "ja": "最高"}
};
