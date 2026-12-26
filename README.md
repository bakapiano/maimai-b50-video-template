<div align="center">
  <img src="editor/public/favicon.webp" alt="maimai DX B50 Video Studio Logo" width="88" height="88" />
  <h1>maimai DX B50 Video Studio</h1>
  <p>
    <strong>开源、零门槛、高颜值的舞萌 DX B50 谱面视频可视化剪辑与多端渲染工作台</strong>
  </p>
  <p>
    60fps 实时谱面与打击音预览 / 三套官方风格皮肤 / 0.6s 无缝淡入淡出转场 / 云端与本机多端直出 1080p 60fps 成品 MP4
  </p>

  <p>
    <a href="https://b50.bakapiano.com/"><strong>打开在线工作台 (b50.bakapiano.com)</strong></a>
    &nbsp;|&nbsp;
    <a href="https://b50.bakapiano.com/downloads/maimai-b50-video-studio-win64-setup.exe">Windows 安装版 (.exe)</a>
    &nbsp;|&nbsp;
    <a href="https://b50.bakapiano.com/downloads/maimai-b50-video-studio-win64-portable.zip">Windows 便携版 (.zip)</a>
    &nbsp;|&nbsp;
    <a href="https://github.com/bakapiano/maimai-b50-video-template/releases/latest">GitHub Releases</a>
  </p>

  <p>
    <a href="https://bakapiano.github.io/maimai-b50-video-template/">GitHub Pages 备用镜像</a>
    &nbsp;|&nbsp;
    <a href="https://github.com/new?template_name=maimai-b50-video-template&template_owner=bakapiano&name=my-maimai-b50-video&visibility=public">使用此模板创建个人渲染仓库</a>
  </p>
</div>

---

![桌面端编辑器全景](docs/images/editor-desktop.png)

## 核心特性

### 1. 多源成绩导入与跨设备云端草稿同步

- **maimai score hub 一键登录**：支持标准 OAuth 2.0 授权登录，自动拉取最新 B35 + B15 成绩并在浏览器与移动端之间实时同步云端草稿。
- **智能增量合并**：再次同步最新 B50 成绩时，自动保留每首曲目的个人评语、手动裁剪起点、单曲时长、自定义排序、文字页与皮肤设置，同时处理版本冲突保护。
- **离线即用**：无需注册即可直接使用内置示例数据体验完整功能，也可随时导入/导出本地 `b50.json` 文件。

### 2. 专业时间线剪辑、音画零漂移预览与移动端深度适配

- **硬件时钟 0.00ms 音画同步**：集成真实舞萌 DX 谱面引擎与 Web Audio M4A 解码管线，桌面端与 iOS/macOS 浏览器均保持零漂移同步播放；11 种轻量 `.m4a` 打击音按需加载。
- **Note 密度波形选段**：自动分析谱面密度并推荐高潮片段，支持拖动音轨区间或一键恢复自动裁剪。
- **OP / ED 与自定义文字页**：开箱即带默认片头与片尾文字页，支持在时间线任意位置插入文字卡片，内置 PRiSM / CiRCLE 官方风格开场与结尾背景音乐实时试听。
- **0.6s 智能无缝转场**：相邻片段自动应用 0.6 秒画面与音频交叉淡入淡出（Smart Seam-Only Crossfade），仅在接缝处重编码、主体无损直通，兼顾流畅观感与渲染速度。
- **全功能移动端体验**：针对手机竖屏提供底部折叠播放列表、触摸拖拽排序手柄与 `-5 / -1 / +1 / +5` 快捷微调按键，并针对移动网络优化了 WebP 按需贴图加载与代码分包。

<div align="center">
  <img src="docs/images/editor-mobile.png" alt="移动端编辑器实拍" width="340" />
</div>

### 3. 三套官方风格皮肤与自定义 `.zip` 皮肤包

内置三套开箱即用的高还原度皮肤，并支持下载皮肤模板后拖入任意 `.zip` 皮肤包进行 60fps 实时预览（支持自定义背景、卡片、字体与 OP/ED 背景音乐）：

| maimai PRiSM 风格 | maimai CiRCLE 风格 | maimai score hub 网站风格 |
| :---: | :---: | :---: |
| ![maimai PRiSM 风格](docs/images/skin-prism.png) | ![maimai CiRCLE 风格](docs/images/skin-circle.png) | ![maimai score hub 网站风格](docs/images/skin-scorehub.png) |
| 经典机台吉祥物画框 + 分难度卡片 + 精灵数字 | 2026 CiRCLE 粉绿轨道主题 + 专属片头与配乐 | 简洁暗色毛玻璃成绩卡 + 1:1 机台 8 键环 |

### 4. 三端渲染导出模式对比

![导出与渲染页面](docs/images/export-page.png)

| 导出方式 | 默认画质 | 适用场景 | 特点说明 |
| --- | --- | --- | --- |
| **免费云端渲染** | **1080p 60fps**（约 5.0 Mbps 均衡码率，可选 720p / 30fps） | 手机、平板与轻薄本即开即用 | 登录 maimai score hub 后一键提交，云端自动并行渲染并生成高速直链；如需更高码率画质推荐使用桌面端 (.exe) 或 GitHub Actions |
| **Windows 桌面端本地渲染** | **1080p 60fps**（可自由调节） | 拥有独显或核显的 Windows 玩家 | 支持 NVIDIA NVENC / AMD AMF / Intel QSV / libx264 硬件加速，免 GitHub、离线直出、无限次渲染 |
| **GitHub Actions 云渲染** | **1080p 60fps** | 偏好自托管与 Releases 长期归档 | 基于免费开源模板，4 路并行分片渲染并自动发布成品 MP4 至个人仓库 Releases |

---

## 快速上手

### 普通玩家（推荐）

1. **直接使用网页版**：打开 **[https://b50.bakapiano.com/](https://b50.bakapiano.com/)**（或备用镜像 [GitHub Pages](https://bakapiano.github.io/maimai-b50-video-template/)），登录 maimai score hub 或上传 `b50.json`，编辑完成后点击右上角「导出视频」即可使用免费云端渲染。
2. **下载 Windows 桌面端（免 GitHub 本机硬件加速直出）**：
   - 国内高速直链（推荐）：[下载安装版 (.exe)](https://b50.bakapiano.com/downloads/maimai-b50-video-studio-win64-setup.exe) / [下载便携版 (.zip)](https://b50.bakapiano.com/downloads/maimai-b50-video-studio-win64-portable.zip)
   - 国际镜像：[GitHub Releases 最新版本](https://github.com/bakapiano/maimai-b50-video-template/releases/latest)

### 开发者本地运行

环境要求：Node.js 20+ 与 FFmpeg（本机渲染需可用 `ffmpeg`）。

```bash
# 1. 克隆仓库并安装依赖
git clone https://github.com/bakapiano/maimai-b50-video-template.git
cd maimai-b50-video-template
npm install
cd editor && npm install && cd ..

# 2. 启动本地一体化开发环境（编辑器 + 本地渲染桥接服务）
npm run dev:local
```

仅启动生产构建后的本地桌面服务：

```bash
npm run local
```

### CLI 命令行渲染

仓库内置与网页端、桌面端完全同构的 Node.js 渲染管线，可直接从命令行读取 `data/b50.json` 生成成品 MP4：

```bash
# 渲染完整 B50（默认 1080p 60fps，输出至 output/b50.mp4）
npm run render

# 快速渲染 2 首演示片段验证皮肤与转场效果
npm run render:demo

# 指定输入文件、皮肤与画质参数
npx tsx src/render.ts \
  --input data/b50.json \
  --output output/b50.mp4 \
  --skin maigen-prism \
  --resolution 1080p \
  --fps 60
```

---

## 开源致谢与许可

- 谱面解析与 Canvas 实时渲染引擎基于 [Lxns-Network/maimai-prober-frontend](https://github.com/Lxns-Network/maimai-prober-frontend)（`@lxns-network/maimai-chart-engine`）构建，向落雪咖啡屋及社区贡献者致谢。
- 官方风格 PRiSM / CiRCLE 版式素材与片头/片尾配乐参考自 [Nick-bit233/mai-gen-videob50](https://github.com/Nick-bit233/mai-gen-videob50)，感谢原作者开源分享。
- 成绩同步、云端草稿与云渲染基础设施由 [maimai score hub](https://maiscorehub.bakapiano.com/) 提供支持。
- 本项目源代码基于 **MIT License** 开源，各内置皮肤素材遵循对应目录下的 `LICENSE.md` 许可条款。
