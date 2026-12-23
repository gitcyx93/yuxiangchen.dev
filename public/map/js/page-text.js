// Words on the page shell and the opening label: there before the content files load, so they live here and
// not in data/ui.json. Write only `zh`; `node tools/translate.cjs` fills `en` and `ja`.
export const PAGE = {
  "titleA": {"zh": "新潟", "en": "Niigata", "ja": "新潟"},
  "titleB": {"zh": "冒险地图", "en": "Adventure Map", "ja": "ぼうけんマップ"},
  "openingLabel": {"zh": "新潟冒险地图开场", "en": "Niigata Adventure Map intro", "ja": "新潟ぼうけんマップのオープニング"},
  "stage": {"zh": "交互式新潟地图", "en": "Interactive map of Niigata", "ja": "インタラクティブ新潟マップ"},
  "tipsLabel": {"zh": "旅行小知识", "en": "Travel tips", "ja": "旅の豆知識"},
  "tipsHead": {"zh": "旅途手记", "en": "Travel journal", "ja": "旅ノート"},
  "skip": {"zh": "跳过开场", "en": "Skip intro", "ja": "イントロをスキップ"},
  "skipHint": {"zh": "地图就绪后自动出发", "en": "Starts automatically once the map is ready", "ja": "マップの準備ができたら自動で出発します"},
  "skipped": {"zh": "已跳过开场", "en": "Intro skipped", "ja": "イントロをスキップ済み"},
  "skippedHint": {"zh": "地图就绪后直接进入", "en": "Opens straight to the map once ready", "ja": "マップの準備ができたらそのまま開きます"},
  "start": {"zh": "开始探索", "en": "Start exploring", "ja": "探索を始める"},
  "startHint": {"zh": "也可以直接拖动或滚动地图", "en": "Or just drag or scroll the map", "ja": "そのままドラッグやスクロールでも動かせます"},
  "hintDrag": {"zh": "拖动探索", "en": "Drag to explore", "ja": "ドラッグで探索"},
  "hintZoom": {"zh": "滚轮缩放", "en": "Scroll to zoom", "ja": "ホイールでズーム"},
  "hintZoomTouch": {"zh": "双指捏合缩放", "en": "Pinch to zoom", "ja": "ピンチでズーム"},
  "hintClick": {"zh": "点击地点查看", "en": "Click a spot to view", "ja": "場所をクリックして表示"},
  "hintClose": {"zh": "关闭操作提示", "en": "Dismiss controls hint", "ja": "操作ヒントを閉じる"},
  "artLab": {"zh": "美术实验室", "en": "Art Lab", "ja": "アートラボ"},
  "trip": {"zh": "查看行程", "en": "View itinerary", "ja": "行程を見る"},
  "date": {"zh": "{m} 月 {d} 日", "en": "{m}/{d}", "ja": "{m}月{d}日"}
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
export const SEASON_LABELS = {
  "spring": {"zh": "春日", "en": "Spring", "ja": "春"},
  "summer": {"zh": "盛夏", "en": "Summer", "ja": "夏"},
  "autumn": {"zh": "秋日", "en": "Autumn", "ja": "秋"},
  "winter": {"zh": "冬日", "en": "Winter", "ja": "冬"}
};
export const PERIOD_LABELS = {
  "morning": {"zh": "晨光", "en": "Dawn", "ja": "朝"},
  "day": {"zh": "日间", "en": "Day", "ja": "昼"},
  "dusk": {"zh": "暮色", "en": "Dusk", "ja": "夕暮れ"},
  "night": {"zh": "夜色", "en": "Night", "ja": "夜"}
};
// Something worth reading while waiting (user 11-12): short, practical notes for a trip. Keyed by the seasons
// it suits; this season's come first. Keep each to what stays true from year to year.
export const TIPS = [
  {"seasons": "summer", "zh": "长冈花火大会每年 8 月 2 日、3 日举行，不论星期几。观览席要提前购票，住宿更要早订。", "en": "The Nagaoka Fireworks Festival takes place every August 2 and 3, whatever the day of the week. Seats require advance tickets, and lodging sells out even earlier.", "ja": "長岡まつり大花火大会は曜日に関係なく毎年8月2日・3日に開催されます。観覧席は事前購入が必要で、宿はさらに早めの予約が必須です。"},
  {"seasons": "summer", "zh": "富士摇滚音乐节每年 7 月下旬在苗场举行，那几天汤泽一带的住宿很紧。", "en": "Fuji Rock Festival is held in Naeba in late July each year, and lodging around Yuzawa fills up fast.", "ja": "フジロックは毎年7月下旬に苗場で開催され、期間中は湯沢周辺の宿が大変混み合います。"},
  {"seasons": "summer", "zh": "新潟的海岸朝西，晴天的傍晚几乎处处能看到太阳落进日本海。", "en": "Niigata’s coast faces west, so on clear evenings you can watch the sun sink into the Sea of Japan almost anywhere.", "ja": "新潟の海岸は西向きのため、晴れた夕方はほぼどこからでも日本海に沈む夕日が見られます。"},
  {"seasons": "winter", "zh": "雪季的周末和年末年初，汤泽、妙高的住宿很难订，定了日期就先订房。", "en": "Lodging in Yuzawa and Myoko books out quickly on snow-season weekends and over New Year—reserve your room as soon as your dates are set.", "ja": "雪シーズンの週末や年末年始は湯沢・妙高の宿が取りにくいため、日程が決まったら先に予約しておきましょう。"},
  {"seasons": "winter", "zh": "GALA 汤泽滑雪场和新干线车站直接相连，出了检票口就是缆车；这个车站只在雪季开放。", "en": "GALA Yuzawa Ski Resort connects directly to the Shinkansen station—step out of the ticket gate right to the gondola. The station opens only during snow season.", "ja": "GALA湯沢スキー場は新幹線駅に直結しており、改札を出ればすぐゴンドラ乗り場。駅はスキーシーズンのみ営業します。"},
  {"seasons": "winter", "zh": "冬天在新潟开车必须用雪地胎，山区道路可能因大雪临时封闭。", "en": "Winter tires are mandatory for driving in Niigata in winter, and mountain roads may close temporarily due to heavy snow.", "ja": "冬の新潟で運転するならスタッドレスタイヤが必須です。山間部の道路は大雪で一時通行止めになることがあります。"},
  {"seasons": "winter autumn", "zh": "瓢湖的天鹅每年 10 月飞来，停留到次年 3 月，清晨和傍晚最多。", "en": "Swans arrive at Lake Hyoko each October and stay until March, with the largest flocks at dawn and dusk.", "ja": "瓢湖の白鳥は毎年10月に飛来し翌年3月まで滞在します。早朝と夕方が一番多く見られます。"},
  {"seasons": "spring", "zh": "高田城址公园的夜樱是日本三大夜樱之一，花期通常在 4 月上中旬。", "en": "Takada Castle Site Park is one of Japan’s top three night-cherry-blossom spots, usually blooming in early to mid-April.", "ja": "高田城址公園の夜桜は日本三大夜桜のひとつで、見頃は例年4月上〜中旬です。"},
  {"seasons": "spring autumn", "zh": "星峠梯田的“水镜”出现在春天插秧前和秋天收割后，清晨最美；积雪期很难到达。", "en": "The “water mirror” at Hoshitoge Rice Terraces appears before spring planting and after autumn harvest, best at dawn; access is difficult in deep snow.", "ja": "星峠の棚田の「水鏡」は春の田植え前と秋の稲刈り後に現れ、早朝が最も美しいです。積雪期はアクセスが難しくなります。"},
  {"seasons": "autumn", "zh": "弥彦神社的菊花祭在每年 11 月举行；神社后面可以坐缆车上弥彦山看日本海。", "en": "Yahiko Shrine’s Chrysanthemum Festival is held every November; behind the shrine, a ropeway goes up Mt. Yahiko for views over the Sea of Japan.", "ja": "彌彦神社の菊まつりは毎年11月に開催。神社の裏からロープウェイで弥彦山に登れば、日本海を一望できます。"},
  {"seasons": "autumn", "zh": "新米在 9 月下旬到 10 月上市，这时候到鱼沼，一碗白饭就值得专程去。", "en": "New-crop rice arrives from late September to October—visit Uonuma then, when a plain bowl of rice alone is worth the trip.", "ja": "新米は9月下旬から10月に出回ります。この時期の魚沼は、白いご飯一杯のためだけに訪れる価値があります。"},
  {"seasons": "spring summer autumn", "zh": "清津峡溪谷隧道在黄金周、盂兰盆节和红叶季等旺季需要提前在网上预约。", "en": "Kiyotsu Gorge Tunnel requires advance online booking during peak periods like Golden Week, Obon, and autumn foliage.", "ja": "清津峡渓谷トンネルは、ゴールデンウィークやお盆、紅葉シーズンなどの繁忙期は事前のオンライン予約が必要です。"},
  {"seasons": "spring summer autumn winter", "zh": "从东京坐上越新干线，到越后汤泽约 1 小时 15 分，到新潟约 2 小时。", "en": "On the Joetsu Shinkansen from Tokyo, it takes ~1 hr 15 min to Echigo-Yuzawa and ~2 hr to Niigata.", "ja": "東京から上越新幹線で越後湯沢まで約1時間15分、新潟まで約2時間です。"},
  {"seasons": "spring summer autumn winter", "zh": "去佐渡从新潟港坐船到两津港：汽车渡轮约 2 个半小时，喷射船约 67 分钟；冬天风浪大时会停航。", "en": "Ferries to Sado run from Niigata Port to Ryotsu Port: ~2 hr 30 min by car ferry or ~67 min by jetfoil. Sailings may be canceled in rough winter seas.", "ja": "佐渡へは新潟港から両津港まで、カーフェリーで約2時間半、ジェットフォイルで約67分。冬は荒天で欠航することがあります。"},
  {"seasons": "spring summer autumn winter", "zh": "新潟是日本酒藏最多的县。越后汤泽站和新潟站里的 Ponshu 馆可以用代币试饮县内各家的酒。", "en": "Niigata has more sake breweries than any other prefecture in Japan. At Ponshukan inside Echigo-Yuzawa and Niigata stations, you can sample local brews using tokens.", "ja": "新潟は日本一酒蔵が多い県。越後湯沢駅や新潟駅構内の「ぽんしゅ館」では、コインを使って県内の地酒を飲み比べできます。"},
  {"seasons": "spring summer autumn winter", "zh": "大地艺术祭每三年举办一届，作品散布在越后妻有的山村里；不在会期也有常设作品可看。", "en": "The Echigo-Tsumari Art Triennale is held every three years across the mountain villages of Echigo-Tsumari, with permanent artworks open even between festivals.", "ja": "「大地の芸術祭」は3年に一度開催され、越後妻有の山里に作品が点在します。会期外でも常設作品を楽しめます。"}
];
