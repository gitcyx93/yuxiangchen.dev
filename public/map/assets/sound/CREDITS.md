# 声音素材来源与授权（CREDITS）

本文件区分**已经提交到仓库的二进制音频**与 [SOURCES.md](SOURCES.md) 中**仅找到来源、尚未下载的候选**。请勿将候选误标为已入库。

## 地图短音效第一批：原创合成（10 种，每种两版）

`map/` 下的 mp3 全部剪自真实录音，都是 CC0 或公有领域，不要求署名，2026-12-23 下载，许可照各自页面当场写的抄。剪法、滤镜和响度见 [make-map.py](make-map.py)。Astra（只听音量和像不像）听过两次并按它的意见改过，**主人还没听过。** 只有树莺能确认是日本的鸟声录音，其余多在别国录的或没写地点。

- `morning / day / dusk / night`：日夜盘切到清晨、白天、黄昏、夜晚；冬天的夜晚用 `night_winter`。
- `forest / field / town` 接四季：拉近时按画面里林地、田地、城镇的占比偶尔响一声；入夜后白天的鸟和蝉换成 `night`。规则在 `js/map-cues.js`。

| 这里的文件 | 录音 | 作者 | 许可 |
|---|---|---|---|
| `morning`、`town_spring` | [Réveil des oiseaux.ogg](https://commons.wikimedia.org/wiki/File:R%C3%A9veil_des_oiseaux.ogg) | Joseph Sardin | CC0 |
| `town_spring_01`（车铃） | [Rotating Bicycle Bell](https://opengameart.org/content/rotating-bicycle-bell) | AntumDeluge | CC0 |
| `day` | [Ambient Bird Sounds](https://opengameart.org/content/ambient-bird-sounds) | isaiah658 | CC0 |
| `dusk`（放慢到 0.55 倍）、`town_summer` | [Windchime.ogg](https://commons.wikimedia.org/wiki/File:Windchime.ogg) | stephan | Public domain |
| `night`、`field_autumn`（放慢到 0.66 倍） | [Crickets Ambient Noise - loopable](https://opengameart.org/content/crickets-ambient-noise-loopable) | Wolfgang_ | CC0 |
| `night_winter` | [Spotted Owl](https://www.nps.gov/subjects/sound/sounds-spotted-owl.htm) | National Park Service（美国国家公园管理局） | 公有领域 |
| `forest_spring`（日本树莺） | [SND 4458a.ogg](https://commons.wikimedia.org/wiki/File:SND_4458a.ogg) | Fg2 | Public domain |
| `forest_summer`（韩国录的，日本也有这种蝉） | [HyalessaFuscata KR.flac](https://commons.wikimedia.org/wiki/File:HyalessaFuscata_KR.flac) | 金旻秀 (kim.min.su) | CC0 |
| `forest_autumn`、`forest_winter` | [Lower Geyser Basin Wind In Trees](https://www.nps.gov/yell/learn/photosmultimedia/sounds-soundscapes.htm) | National Park Service（美国国家公园管理局） | 公有领域 |
| `forest_autumn`（干叶） | [Different steps on wood, stone, leaves, gravel and mud](https://opengameart.org/content/different-steps-on-wood-stone-leaves-gravel-and-mud) | TinyWorlds | CC0 |
| `field_spring`（德国池塘的蛙） | [Bad Waldliesborn - Brandscherenteich.oga](https://commons.wikimedia.org/wiki/File:Bad_Waldliesborn_-_Brandscherenteich.oga) | Ath | CC0 |
| `field_summer` | [Swale.ogg](https://commons.wikimedia.org/wiki/File:Swale.ogg) | Ksd5 | CC0 |
| `field_winter` | [Park ambiences](https://opengameart.org/content/park-ambiences) | Thimras | CC0 |
| `town_autumn`（比利时的柴油动车） | [Sound of SNCB NMBS Class 41 departing.ogg](https://commons.wikimedia.org/wiki/File:Sound_of_SNCB_NMBS_Class_41_departing.ogg) | Bert76 | CC0 |
| `town_winter` | [42 Snow and Gravel Footsteps](https://opengameart.org/content/42-snow-and-gravel-footsteps) | qubodup，录音 Corsica_S | CC0 |

原始文件 SHA-256：

```
3f05e887cd67965cf547dd2e1bc75492ba50dbd46ab8c82958efedc05e0cf6c5  com/sparrows.ogg
b153454003b7bd494cf486d1129cd66d6bdbee5e572ead34f8680a3df43142a0  bikebell/bicycle-1.wav
359e4e3f9da9d75aac64cede511c7e3ef8b461f9d9f8c230f8f80e44c4b3e35f  isaiah/birds-isaiah658.ogg
4aa26861a69604490cc3ef935c3c190c6be3374332e38671d935c34d1e482a97  com/chime.ogg
3b26c4d529c722716eac9eab52f64cf4e7507d35f8cd4e01ff08b097a2746cbd  crickets/crickets-oneloop.mp3
72451e56c402534c790520f066dd2392ee151e438eef9487b798ddd03d3f07d2  nps/nri-SpottedOwlYOSE.mp3
1e9706ac4ec01d373ff1a029eb8bd8b3f519fbd9f717c985b09e12e84f707678  com/uguisu.ogg
7631d247da997a0df786dea1aa10fe1f3bdb3504f045f85a230618711e2e144a  com/minmin.flac
99c01be96dea5aa960175cad7ce7ac7f0d232a6d8a6fe9c03f88e3f73fb95146  nps/yell-040201LowerGeyserBasinWindInTreesBinaural01011.mp3
987d072b7deaa65177e005ddd8185f2351be7c9a76cd7575dea560549c39b33b  steps/a.zip
5b05e13b1f17f35bb7c8a2947f8556444da0f1b74ff83d9fbb9655e6c21471e4  com/frogpond.oga
b71def4798508e588229a5f801fefaed9ac51c5dbad224274123c92e6d183fff  com/swale.ogg
5c381856745b4706e7eba55eb9271a61a530e90c05df8126adb2db89ecfa6c5a  park/park_ambience_wind.wav
bff834138ac0eea1827e29375d9146ba3308d46c26ce219fe12edd7bf5e8159b  com/dmu.ogg
206306b51f8eeedf82043d6628174ec8ff9b16230dffb5192a5c74688e62abd4  corsica/corsica_s-walking_in_snow.7z
```

## 已入库：Kenney CC0 原始 OGG 试音候选（14 个）

| 目录 | 原文件名 | 原作者/发布者 | 原始来源与许可 | 中转镜像 | 状态 |
| --- | --- | --- | --- | --- | --- |
| `assets/sound/ui/kenney-candidates/interface-sounds/` | `click_001.ogg`, `click_002.ogg`, `close_001.ogg`, `open_001.ogg`, `switch_001.ogg`, `switch_002.ogg`, `scroll_001.ogg`, `tick_001.ogg`, `pluck_001.ogg`, `glass_001.ogg`, `drop_001.ogg`, `bong_001.ogg` | Kenney | [Interface Sounds — CC0](https://kenney.nl/assets/interface-sounds) | [GeorgeQLe/assets-sfx-ui](https://github.com/GeorgeQLe/assets-sfx-ui/tree/main/assets/kenney/interface-sounds/Audio) | 待试听/定版 |
| `assets/sound/ui/kenney-candidates/ui-audio/` | `click1.ogg`, `switch1.ogg` | Kenney | [UI Audio — CC0](https://kenney.nl/assets/ui-audio) | [GeorgeQLe/assets-sfx-ui](https://github.com/GeorgeQLe/assets-sfx-ui/tree/main/assets/kenney/ui-audio/Audio) | 待试听/定版 |

许可证：[Creative Commons CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。可改编、可商用、无需署名；此处仍保留原作者与来源供审计。文件沿用 Kenney 原始命名与 OGG 编码，未剪切、未规范化或改动音色。仓库导入时检查了源/目标 Git blob SHA 一致性。复核时将镜像固定到提交 `760afd035e8fc3cd7fb5bc58d49a967649875e3e`，14 个文件逐字节一致，总计 103,094 字节，并全部通过 FFmpeg 完整解码。逐文件大小、SHA-256、Git blob SHA-1 和固定版本下载地址见 [kenney-manifest.json](kenney-manifest.json)。这些检查不代表已试听或音色已验收。

**注意：**以上小包只是交互原型的听感对照，不保证是“真实木块、玻璃、纸张的现场录音”，不要因为文件名像 wood / bell 就直接定稿。尤其路线铅笔、真实水滴、马林巴和弥彦钟声应采用 [SOURCES.md](SOURCES.md) 已查到的真实录音，在取得原件、试听、压缩后再入库。行程单独验收的声音见下。

## 行程已通过：选定片段，已接入播放

以下均为试听通过的片段，来自 Freesound 预览，不是原始无损下载。均经剪辑、转 44.1 kHz 单声道及电平调整，再用 FFmpeg（libmp3lame）压成 96 kbps 单声道 MP3（现用 9 个合计约 0.5 MB；玩具马达和搅拌两条 11-26 撤下）；剪好的 WAV 原件在提交 bad3f06 里：

- [木板路脚步](trip/03-154663.mp3)：[Footsteps_Deck_Walking.aif — crcavol](https://freesound.org/people/crcavol/sounds/154663/)，[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)，截段后循环交叉淡化。
- [大天鹅 B](trip/16-167239.mp3)：[whooper_swans_01_48khz.wav — Kemppila](https://freesound.org/people/Kemppila/sounds/167239/)，[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)，截取开头 8 秒、尾淡出。芬兰群叫与水声，非福岛潟现场。署名及改动说明在行程页「Good to know」的 Sound credits 里（`data/trips/craft-cuisine-culture.json` 的 `tips`）。

### 行程第二批（7 个；玩具马达 11-26 撤下）

均为 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。闹钟来自 SFX Kit，其他来自 Freesound 预览。已截段、转单声道并调整电平及淡化；小车与雪地步声做循环交叉淡化，咖啡由萃取与注杯两段拼接。

- `02-walk-snow.mp3`：[Footsteps on snow.wav — Islabonita](https://freesound.org/people/Islabonita/sounds/220956/)。
- `05-sleep-snore.mp3`：[Slow Snore.wav — bsmacbride](https://freesound.org/people/bsmacbride/sounds/108522/)。
- `06A-wake-alarm.mp3`：[time-alarm — Wyzowl](https://github.com/wyzowl/sfx-kit/blob/92780e7/sounds/time/time-alarm.wav)。
- `06B-wake-rooster.mp3`：[Rooster chicken calls_2.wav — AGFX](https://freesound.org/people/AGFX/sounds/43382/)。
- `10-snap-crowd.mp3`：[Paparazzi Edit — dkreidler](https://freesound.org/people/dkreidler/sounds/723007/)。
- `11-coffee-brew-pour.mp3`：[Moka Express Brewing — oggers](https://freesound.org/people/oggers/sounds/510933/) + [Pouring coffee — Maajora](https://freesound.org/people/Maajora/sounds/432775/)。
- `12-hammer-series.mp3`：[HAMMER_1.wav — pablodavilla](https://freesound.org/people/pablodavilla/sounds/592112/)。

## 后续真正使用 CC BY 音源时必须补充

每个导出的文件都要记：`导出文件名`、`原始录音标题`、`作者`、`原始链接`、`CC BY 版本及协议 URL`、`修改类型（剪辑/降噪/循环/混音）`，并在地图可访问的致谢页展示。不同文件不可只写“来自 Freesound”。

已定位但未入库的 CC BY 候选包括（其中第一项因授权声明冲突而暂不允许使用）：

- 日本稻田蛙：[Robin_Dupuy · Japan rice paddies](https://freesound.org/people/Robin_Dupuy/sounds/853181/) — **不可直接使用**：平台标注 CC BY 4.0，但作者正文同时写“All rights reserved”，并说完整录音另需购买；必须先取得作者解释/许可。
- ヒグラシ：[Tanna japonensis v01](https://commons.wikimedia.org/wiki/File:Tanna_japonensis_v01.ogg) — 作者 [Σ64](https://commons.wikimedia.org/wiki/User:%CE%A364)，可选择 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)；录于日本神奈川县川崎市麻生区，2011-07-17。尚未下载或修改，实际使用时仍需登记导出文件及变更。

- 大天鹅备选：[YleArkisto · whooper flock](https://freesound.org/people/YleArkisto/sounds/264374/) — CC BY 4.0。

**禁止 CC BY-NC**，包括无许可标记、创作者声明与许可冲突、以及第三方镜像无法溯源的素材。素材必须经过实际试听并再次核对授权之后，才能转为正式使用。

## 已使用的兼容导出（2026-11-07）

`ui/runtime/` 的 `click.wav`、`toggle.wav`、`bong.wav`、`drop.wav`、`glass.wav` 分别来自上述已校验的 `click_001.ogg`、`switch_002.ogg`、`bong_001.ogg`、`drop_001.ogg`、`glass_001.ogg`。仅解码为 44.1 kHz 单声道 16-bit PCM WAV，未剪辑或规范化音量，供最低 iOS 16.4 与浏览器的 Web Audio 兼容解码。原件仍保留，逐文件来源、输出 SHA-256 与转换说明在 [runtime-manifest.json](runtime-manifest.json)。这些短音效已接入交互；字节和解码检查不代表真实木器录音或已在用户设备完成听感验收。
