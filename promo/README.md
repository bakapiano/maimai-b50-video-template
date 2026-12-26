# maimai DX B50 Video Studio — B站宣传片工程

面向 **Bilibili（16:9 / 1920×1080 / 60fps）** 的 `maimai DX B50 Video Studio`（[b50.bakapiano.com](https://b50.bakapiano.com/)）宣传片制作工程。

- 完整分镜、字幕文案与 B 站投稿配套见：[SCRIPT.md](./SCRIPT.md)

---

## 1. 创作原则

1. **直奔主题，不堆宣传词，不做拉踩**
   - 去掉所有空泛的广告语和抒情句，也不贬低其他工具或社区项目；开场直接亮出工具名称、网址与真实界面，用实际操作和成品画面说话。
2. **文案面向普通舞萌玩家，去技术化**
   - 屏幕文案与简介中不出现 `NVENC / AMF / QSV` 等底层编码术语，也避免使用 `·` 分隔符，统一用自然直白的中文表述。
3. **渲染方案客观中立，按需自行选择**
   - 明确说明 3 种导出路线各自的适用场景：
     - **GitHub Actions**：适合能正常访问 GitHub 的玩家，使用开源模板自动云端渲染并发布到 Releases。
     - **Windows 桌面端（`.exe`）**：适合使用 Windows 电脑的玩家，调用本机显卡加速离线导出。
     - **网页云端渲染**：适合手机、平板或不方便装软件的玩家，**明确说明为自建算力，高峰期可能需要排队**（界面实时显示排队位次与预计耗时）。
4. **明确致谢核心依赖项目**
   - **落雪咖啡屋（Lxns-Network）**：提供核心的谱面预览引擎（`maimai-chart-engine`），以及谱面、曲绘、音频与打击音公开资源。
   - **mai-gen-videob50（Python 版 B50 生成器，Nick-bit233）**：提供 PRiSM / CiRCLE 两套皮肤版式、成绩卡片素材，以及片头（OP）与片尾（ED）配乐和文案参考。
   - 底层通用开源工具：FFmpeg（视频合成与编码）、Tauri（桌面端打包）。

---

## 2. 推荐工程架构（待脚本拍板后搭建）

采用 **「真实脚本渲染成片 + Playwright 自动化录屏 + Remotion 代码剪辑」** 的可复现管线：

```text
b50-promo-video/
├── README.md                     # 本文件：工程说明与制作流程
├── SCRIPT.md                     # B 站宣传片分镜脚本与投稿文案
├── package.json                  # (待建) Remotion 4 + Playwright + FFmpeg 依赖
├── storyboard.json               # (待建) 节拍点、场景帧数与字幕配置
├── scripts/
│   ├── render-showcase-clips.mjs # (待建) 调用主项目渲染三皮肤同帧对照与 OP+转场真片
│   ├── capture-ui.mjs            # (待建) Playwright 自动录制桌面端(1080p)与移动端(390px)交互
│   └── build-pv.mjs              # (待建) 一键检查素材并渲染 1080p 60fps 成品 MP4
├── assets/
│   ├── rendered-clips/           # (待产) PRiSM / CiRCLE / scorehub 同时间戳 1080p60 成品片段
│   ├── ui-captures/              # (待产) 桌面端与移动端界面实录素材
│   └── audio/                    # (待产) 背景乐、OP/ED 配乐与提示音
└── src/
    ├── Root.tsx                  # (待建) 16:9 1920x1080 60fps 主工程 (PromoBilibili)
    ├── scenes/                   # (待建) Act0_Opening ~ Act5_Outro 分镜组件
    └── components/               # (待建) 浏览器框、手机框、字幕卡、虚拟平滑光标
```

---

## 3. 拍板清单（待讨论确认）

在正式初始化 Remotion / Playwright 代码前，待确认以下 4 项细节：

- [ ] **配音方式**：纯 BGM 配大字字幕卡（推荐，节奏干脆），还是加入 AI / 真人旁白？
- [ ] **演示曲目**：Act 2 成品展示选用哪 2 到 3 首辨识度高、谱面视觉表现好的舞萌曲目？（同时考虑 B 站防消音与版权风险）
- [ ] **主线 BGM**：全程使用内置 PRiSM / CiRCLE 配乐衔接演示曲目，还是另选一首无版权电子曲作为主线 BGM？
- [ ] **演示数据**：直接沿用脱敏示例 `Demo Player`（15,371），还是单独定制一组演示数据与评语？
