# pwp-emulator

基于 **pnpm + TypeScript + Vite + Canvas 2D / WebGL** 的 Phigros 网页模拟器。

需要 Node.js 22 或更高版本以及 pnpm 10。

```sh
pnpm install
pnpm dev
```

访问终端打印的地址（默认 `http://localhost:5173`）。`pnpm build` 会检查 TypeScript 并生成可独立部署的 `dist/`，`pnpm preview` 预览构建产物。支持部署到子路径。

功能：

- 原生控件单页界面，使用原生选谱下拉框、Autoplay 复选框、搜索和折叠设置；始终提供内置 True Home, True World 演示。
- 通过文件选择或拖放导入 PEZ / ZIP / ZEPC 曲包，或同时选择谱面、音频与可选曲绘。支持 Phigros v1/v3 JSON、PEC、RPE 和独立解析的 RPEN；支持变 BPM、分离 XY、分层事件、缓动、父子线、假音符及基本文字/颜色/缩放事件。ZEPC 曲包用 YAML 描述多难度，难度可覆盖音频、曲绘、后期特效、字体、贴图、打击音与 Lua 脚本，并可通过沙箱脚本读取状态、修改显示和触发播放控制，见 [ZEPC 曲包与 Lua 脚本](docs/zepc.md)。RPEN 支持噪域分层皮肤、多 pass GLSL 及谱面 shader 事件，见 [RPEN 说明](docs/rpen.md)；基础适配见 [谱面导入说明](docs/chart-adapters.md)。
- 支持 `info.yml` / `info.yaml`、`info.txt`、`info.csv`、`info.json`，以及 RPE `META`；`info.txt` 支持 `Name`、`Song`、`Picture`、`Chart`、`Level`、`Composer`、`Charter`、`Illustrator`。一首音乐可供多张谱面共享，多首音乐时需要明确填写对应关系。ZEPC 清单资源以清单目录为根，谱面内引用会先查谱面目录，详见 [ZEPC 曲包与 Lua 脚本](docs/zepc.md)。
- RPE 自定义判定线图片/GIF、纹理与文字锚点、`gifEvents` 进度，以及七种 `attachUI` HUD 绑定；移动、旋转和缩放后的暂停按钮保留对应点击区域。GIF 逐帧解码需要支持 ImageDecoder 的浏览器。
- 设置中可调整 PEC/RPE/RPEN/PWP 谱面宽高比（0 跟随谱面/info.yml），即时生效并保存；HUD 保持原尺寸，左右定位在 cover 内侧。
- Autoplay 与手动 Tap / Drag / Hold / Flick 判定，多点触控、鼠标、键盘输入，分数、连击、准确率与结算；手动、Autoplay 和视频导出共用打击序列帧与粒子，Perfect 金色、Good 蓝色。
- 手动触摸生效方块会锁定该手指至松开，并触发触摸光晕和音乐低通；支持移动/旋转方块、减算区域及多指，暂停与跳转会清理状态。规则与还原范围见 [Block 接触说明](docs/block-touch.md)。
- 0.5–2 倍速、时间轴跳转、重开、偏移、音量、音符大小、背景亮度、全屏与特效开关。设置保存在浏览器；导入谱面只保留在当前页面会话。
- Canvas 2D 绘制谱面与 HUD，字体按最终像素栅格化并适配高 DPI；WebGL/WebGL2 执行后期特效；无法使用 WebGL 时降级绘制。
- 「设置 → 游玩与过场界面」可切换现代 / 1.x 样式，并独立控制曲名左侧的白色侧标。设置即时保存，也用于视频导出；默认仍为现代样式且不显示侧标。1.x 使用旧式 Loading、含曲目信息的判定线入场、游玩 HUD、暂停／倒计时和结算。
- Loading、暂停和结算使用恢复的 Unity 场景与动画；玩家资料在 HTML 设置中编辑，头像列表自动读取 `assets/avatars/`，loading 提示读取 `assets/tips.txt`。
- 浏览器离线渲染：FFmpeg.wasm 导出 H.264、HEVC、ProRes 或 FFV1；WebCodecs 可请求硬件编码。支持 MP4、MKV、MOV、WebM、Loading / Result、结算 BGM 和自定义收藏品。导出使用自动演奏、原始 1× 音轨，音轨不包含打击音。参数、静态部署多线程和限制见 [视频导出](docs/video-export.md)。

快捷键：空格播放/暂停，左右方向键跳转 2 秒，B 切换控制栏，L 定位选谱，V 打开视频导出。手动键位为 A/S/D/F 和 J/K/N/M；按键采用全屏判定，指针按判定线位置判定。Hold 需持续按住，Flick 通过滑动或按键触发。

跳转和切换模式会重置本次判定；跳过的音符按 Miss 处理。此处手动判定用于模拟器练习，不保证与游戏本体逐帧一致。

原有资源工具仍可使用：`py import_library.py` 生成 `assets/library/index.json`，`extract_backgrounds.py` 和 `build_hud_font.py` 处理背景与 HUD。未生成谱面库时也可运行内置演示和导入谱面。

代码结构：

```text
src/main.ts             应用界面、谱面库与设置交互
src/app/                设置类型、默认值与持久化
src/chart/import/       PEZ / ZIP / ZEPC 曲包 / 松散文件导入、元数据与资源匹配
src/chart/formats/      Phigros / PEC / RPE / RPEN / PWP YAML 适配、事件编译与缓动编号转换
src/chart/script/       PWP Lua 沙箱、钩子与脚本覆盖层
src/chart/animation/    共用 RPE 缓动、分层事件与父子线状态
src/chart/geometry/     视口、判定线、音符投影与 Hold 几何
src/gameplay/           判定、统计、方块接触与打击反馈事件
src/audio/              音乐接触滤波
src/player/             播放流程协调、输入、时钟与场景切换
src/render/          共用画帧管线、纹理、字体、粒子与绘制
src/render/video/    离线时间轴、音轨、编码与容器封装
src/ui/hud/             HUD 排版与文本绘制
src/ui/scenes/          场景绘制 scene.ts 与入场/结束动画
src/ui/results/         结算同步动画、成绩、音乐与收藏品
assets/shaders/         GLSL 着色器
assets/                 按用途整理的资源（构建时复制到 dist）
tests/                  判定、导入及场景动画的回归测试
```

目录表达领域，文件名优先单个单词，必要时用缩写；不在文件名中重复堆叠目录信息。实时播放与视频输出共用 `render/frame.ts`，不另建一套导出渲染器。模块边界和缓动转换见 [代码结构](docs/structure.md)。

`pnpm typecheck` 检查应用与测试的类型，`pnpm test` 运行 `tests/` 下的回归测试。研究参考模型、资源恢复及浏览器复现入口集中在工作区的 `research/reproduction/`，不放在 `src/` 中。GitHub Pages 工作流使用 pnpm 安装、测试并发布 `dist/`。

从 Phi-TK / Phire 适配的解析积分、动画查找、帧内准备和解码并发优化见 [优化迁移说明](docs/optimizations.md)。

资源目录说明见 [assets/README.md](assets/README.md)。背景继续统一放在 `assets/backgrounds/`；音乐和谱面仍位于 `assets/library/`。

## License
本仓库代码采用 GNU General Public License v3.0（GPL-3.0-only）发布，完整条款见 [LICENSE](LICENSE)。
第三方资源（如 Phigros 相关素材、音乐、谱面等）版权归各自所有者，不适用本许可。
FFmpeg 依赖保留 MIT / GPL-2.0-or-later 等上游许可，声明见 [third-party/ffmpeg](third-party/ffmpeg/README.md)。

## Windows、macOS 和 Android

原生应用通过 Tauri 2 加载同一套播放器。`pnpm build:native` 生成 `dist-native/`，包括内置 True Home, True World 和单线程 FFmpeg.wasm。本地曲包可通过文件选择导入。工作区生成的曲库和愚人节曲包仍由网页版处理。

| 平台 | GitHub Actions 产物 |
| --- | --- |
| Windows ARM64 | NSIS 安装程序 `.exe`，需要 WebView2 |
| macOS 15.4+ | Apple Silicon（ARM64）`.dmg`。最低系统版本取决于内置 Ogg 音频的 WebKit 支持 |
| Android 7.0+ | ARM64（`arm64-v8a`）`.apk`，使用 Gradle 调试密钥签名供侧载测试 |

在 GitHub Actions 的 **Native builds** 下载产物。工作流可手动运行，也在 PR、推送 `master` 或 `codex/**` 分支以及 `v*` 标签时运行。Windows 和 macOS 产物未配置发行证书或 Apple 公证。

桌面本地开发需要 Rust 1.92.0 或更新版本、Node.js 22 和 pnpm 10。Windows 需要 MSVC Build Tools，macOS 需要 Xcode Command Line Tools。

```sh
pnpm install --frozen-lockfile
pnpm tauri dev
```

Android 本地打包另需 JDK 21、Android SDK 37.0、Build Tools 37.0.0 和 NDK 28.2.13676358。设置 `ANDROID_HOME` 和 `NDK_HOME` 后运行：

```sh
rustup target add aarch64-linux-android
pnpm tauri android init --ci --skip-targets-install
pnpm tauri icon src-tauri/icon.svg
node scripts/android.mjs
pnpm tauri android build --apk --target aarch64
```
