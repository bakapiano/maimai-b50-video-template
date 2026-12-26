<div align="center">
  <img src="editor/public/favicon.webp" alt="maimai DX B50 Video Studio Logo" width="84" height="84" />
  <h1>maimai DX B50 Video Studio</h1>
  <p>
    <strong>开源舞萌 DX B50 谱面视频可视化剪辑与多端渲染工作台</strong>
  </p>
  <p>
    一键同步成绩 / 60fps 谱面与打击音实时预览 / OP 与 ED 配乐 + 0.6s 淡入淡出转场 / 电脑与手机全端适配
  </p>

  <p>
    <a href="https://b50.bakapiano.com/"><strong>打开在线工作台 (b50.bakapiano.com)</strong></a>
    &nbsp;|&nbsp;
    <a href="https://b50.bakapiano.com/downloads/maimai-b50-video-studio-win64-setup.exe">Windows 安装版 (.exe)</a>
    &nbsp;|&nbsp;
    <a href="https://b50.bakapiano.com/downloads/maimai-b50-video-studio-win64-portable.zip">Windows 便携版 (.zip)</a>
    &nbsp;|&nbsp;
    <a href="https://github.com/bakapiano/maimai-b50-video-template/releases/latest">GitHub Releases</a>
    &nbsp;|&nbsp;
    <a href="https://bakapiano.github.io/maimai-b50-video-template/">GitHub Pages 镜像</a>
  </p>
</div>

<p align="center">
  <img src="docs/images/hero-showcase.png" alt="电脑端与手机端工作台" width="100%" />
</p>

## 内置皮肤

内置三套开箱即用皮肤，并支持拖入自定义 `.zip` 皮肤包 60fps 实时预览：

| maimai PRiSM 风格 | maimai CiRCLE 风格 | maimai score hub 风格 |
| :---: | :---: | :---: |
| ![maimai PRiSM 风格](docs/images/skin-prism.png) | ![maimai CiRCLE 风格](docs/images/skin-circle.png) | ![maimai score hub 风格](docs/images/skin-scorehub.png) |

## 三种导出方式

| 导出方式 | 默认规格 | 说明 |
| --- | --- | --- |
| **免费云端渲染** | **1080p 60fps**（约 5.0 Mbps，可选 720p / 30fps） | 登录 maimai score hub 一键提交，支持跨设备同步云端草稿与直链下载；如需更高码率画质推荐使用桌面端或 GitHub Actions |
| **Windows 桌面端 (.exe)** | **1080p 60fps**（高码率可调） | 内置精简 FFmpeg，支持 NVENC / AMF / QSV / libx264 硬件加速，免 GitHub 离线直出 |
| **GitHub Actions** | **1080p 60fps**（高码率可调） | 基于[模板仓库](https://github.com/new?template_name=maimai-b50-video-template&template_owner=bakapiano&name=my-maimai-b50-video&visibility=public) 4 路并行分片免费渲染，自动发布成品 MP4 至个人 Releases |

## 快速上手

- **网页直用**：打开 **[https://b50.bakapiano.com/](https://b50.bakapiano.com/)**，登录 maimai score hub 同步成绩（或上传本地 `b50.json`），剪辑完成后点右上角「导出视频」。
- **Windows 桌面端**：[下载安装版 (.exe)](https://b50.bakapiano.com/downloads/maimai-b50-video-studio-win64-setup.exe) / [下载便携版 (.zip)](https://b50.bakapiano.com/downloads/maimai-b50-video-studio-win64-portable.zip)（国际镜像见 [GitHub Releases](https://github.com/bakapiano/maimai-b50-video-template/releases/latest)）。
- **本地开发与 CLI**（需 Node.js 20+ 与 FFmpeg）：

```bash
git clone https://github.com/bakapiano/maimai-b50-video-template.git
cd maimai-b50-video-template && npm install && npm --prefix editor install

npm run dev:local     # 启动本地一体化编辑器 + 渲染服务
npm run render        # CLI 直接将 data/b50.json 渲染为 output/b50.mp4
npm run render:demo   # 快速渲染 2 首演示片段
```

## 开源致谢与许可

- 谱面解析与实时渲染引擎基于 [Lxns-Network/maimai-prober-frontend](https://github.com/Lxns-Network/maimai-prober-frontend)（`@lxns-network/maimai-chart-engine`）。
- PRiSM / CiRCLE 版式素材与片头片尾配乐参考自 [Nick-bit233/mai-gen-videob50](https://github.com/Nick-bit233/mai-gen-videob50)。
- 成绩同步与云渲染基础设施由 [maimai score hub](https://maiscorehub.bakapiano.com/) 提供支持。
- 代码基于 **MIT License** 开源，各内置皮肤素材遵循对应目录 `LICENSE.md`。
