# 1.6.5 游玩场景资源

来源：`Phigros_1.6.5(42).apk` → `assets/bin/Data/data.unity3d`。APK SHA-256 `7652d713142757fb493872ad7267562b3770d2acd310c11b5a92169417f34ef8`。以下编号均为 Unity PathID，不是原生地址。

| 资源 | 序列化文件和 PathID |
| --- | --- |
| 暂停框、退出、重试、继续 | `sharedassets6.assets` Sprite 141–144 |
| 恢复倒计时图集 | `sharedassets6.assets` Counting Clip 63 的 48 个 Sprite 引用，按引用顺序缩至 128×128 后放入 8×6 WebP 图集 |
| 结算重试图标、成绩面板、评级底板、曲名底板与竖线 | `sharedassets25.assets` Sprite 12、14–17 |
| 结算返回底板、玩家底板、重试底板 | `sharedassets2.assets` Sprite 111、116、123 |
| 结算返回图标 | `sharedassets0.assets` Sprite 145 |
| 结算评级 V、φ、C、A、B、S、False | `sharedassets13.assets` Sprite 1120、814、919、1203、982、805、643 |
| Loading 填充和淡入淡出 | `sharedassets0.assets` Clip 80、82、83 |
| 判定线展开、曲目信息、HUD 入场／退场、暂停与继续 | `sharedassets6.assets` Clip 60、62、63、65–68 |
| 结算入场、按钮和曲绘遮罩 | `sharedassets25.assets` Clip 6–8 |

`curves.json` 的普通轨道键格式为 `[时间, 三次系数, 二次系数, 一次系数, 值]`，由 Unity `m_StreamedClip` 提取，时间单位为秒；`countdown` 是 `[时间, 图集帧索引]` 的阶梯序列。
