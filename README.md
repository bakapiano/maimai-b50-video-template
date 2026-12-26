<div align="center">
  <img src="editor/public/favicon.webp" alt="maimai DX B50 Video Studio Logo" width="84" height="84" />
  <h1>maimai DX B50 Video Studio</h1>
  <p>
    <strong>开源舞萌 B50 视频制作工具</strong>
  </p>

  <p>
    <a href="https://b50.bakapiano.com/">
      <img src="https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E5%B7%A5%E4%BD%9C%E5%8F%B0-b50.bakapiano.com-4f46e5?style=for-the-badge&logo=googlechrome&logoColor=white" alt="打开在线工作台" />
    </a>
    <a href="https://b50-static.bakapiano.com/downloads/maimai-b50-video-studio-win64-setup.exe">
      <img src="https://img.shields.io/badge/Windows-%E5%AE%89%E8%A3%85%E7%89%88_.exe-0078D6?style=for-the-badge&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0id2hpdGUiPjxwYXRoIGQ9Ik0yIDMuNUwxMC44IDIuM1YxMS4zSDJWMy41Wk0xMS45IDIuMUwyMiAwLjdWMTEuM0gxMS45VjIuMVpNMiAxMi40SDEwLjhWMjEuNUwyIDIwLjNWMTIuNFpNMTEuOSAxMi40SDIyVjIzTDExLjkgMjEuNlYxMi40WiIvPjwvc3ZnPg%3D%3D" alt="Windows 安装版 (.exe)" />
    </a>
    <a href="https://b50-static.bakapiano.com/downloads/maimai-b50-video-studio-win64-portable.zip">
      <img src="https://img.shields.io/badge/Windows-%E4%BE%BF%E6%90%BA%E7%89%88_.zip-334155?style=for-the-badge&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSJ3aGl0ZSIgc3Ryb2tlLXdpZHRoPSIyLjIiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCI%2BPHBhdGggZD0iTTIxIDE1djRhMiAyIDAgMCAxLTIgMkg1YTIgMiAwIDAgMS0yLTJ2LTQiLz48cG9seWxpbmUgcG9pbnRzPSI3IDEwIDEyIDE1IDE3IDEwIi8%2BPGxpbmUgeDE9IjEyIiB5MT0iMTUiIHgyPSIxMiIgeTI9IjMiLz48L3N2Zz4%3D" alt="Windows 便携版 (.zip)" />
    </a>
  </p>

  <p>
    <a href="https://github.com/bakapiano/maimai-b50-video-template/releases/latest">
      <img src="https://img.shields.io/github/v/release/bakapiano/maimai-b50-video-template?style=flat-square&logo=github&label=Releases&color=10b981" alt="GitHub Releases" />
    </a>
    <a href="https://bakapiano.github.io/maimai-b50-video-template/">
      <img src="https://img.shields.io/badge/GitHub_Pages-%E5%A4%87%E7%94%A8%E9%95%9C%E5%83%8F-24292f?style=flat-square&logo=githubpages&logoColor=white" alt="GitHub Pages 备用镜像" />
    </a>
    <a href="#开源致谢与许可">
      <img src="https://img.shields.io/badge/License-MIT-64748b?style=flat-square" alt="MIT License" />
    </a>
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
- **Windows 桌面端**：[下载安装版 (.exe)](https://b50-static.bakapiano.com/downloads/maimai-b50-video-studio-win64-setup.exe) / [下载便携版 (.zip)](https://b50-static.bakapiano.com/downloads/maimai-b50-video-studio-win64-portable.zip)（国际镜像见 [GitHub Releases](https://github.com/bakapiano/maimai-b50-video-template/releases/latest)）。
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
