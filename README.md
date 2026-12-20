# 觅览阅读器 · FindReader

觅览是一款可以自定义书架的本地文本阅读器。适合读下载的电子书、收藏的长文和群里传阅的文档。Android 与 Windows x64 都能导入 TXT、EPUB、Word、PDF 和压缩包。另有独立的 Firefox 安卓阅读扩展。

想做自己的书架？[Fork 仓库](https://github.com/Feist-totoo/FindReader/fork)，从[书架与阅读器 DIY 指南](docs/DIY.md)开始。用编程助手修改时，可以让它先读 [AGENTS.md](AGENTS.md)。

[![最新版本](https://img.shields.io/github/v/release/Feist-totoo/FindReader?color=14786e&label=Release)](https://github.com/Feist-totoo/FindReader/releases/latest)　[Android 7.0+ 下载](https://github.com/Feist-totoo/FindReader/releases/download/v1.4.0/FindReader-v1.4.0.apk)　·　[Windows x64 下载](https://github.com/Feist-totoo/FindReader/releases/download/v1.4.0/FindReader-v1.4.0-Windows-x64.zip)　·　[更新说明与校验值](https://github.com/Feist-totoo/FindReader/releases/tag/v1.4.0)

[![觅览 v1.4.0 · 点击下载 Android 真机演示](art/FindReader-v1.4.0.jpg)](https://github.com/Feist-totoo/FindReader/releases/download/v1.4.0/FindReader-v1.4.0-Guide.mp4)

[下载 73 秒真机演示](https://github.com/Feist-totoo/FindReader/releases/download/v1.4.0/FindReader-v1.4.0-Guide.mp4) · [中文字幕](https://github.com/Feist-totoo/FindReader/releases/download/v1.4.0/FindReader-v1.4.0-Guide.srt) · [六座书阁](docs/1.3.2-六座书阁.md) · [导入说明与实测](docs/IMPORT.md)

## 安装 v1.4.0

- **Android**　APK 沿用 GitHub v1.0.0 的调试签名和包名 `com.quark.reader`，版本代码为 10，可直接覆盖安装。书架使用本地 WebView 资源，正文使用 Kotlin 原生视图。
- **Windows x64**　完整解压 ZIP 后启动 `FindReader/FindReader.exe`。便携版未做代码签名。可拖入书籍，按 Ctrl+O 导入，Ctrl+F 搜索，Page Up 和 Page Down 翻页。
- 两端书库和阅读进度各自保存。Windows 版主打本地阅读，联网书源和章节下载由 Android 版提供。

## 选一座书架

首次进入默认打开 CLI。每种书架都有可跳过的分步演示，Android 在风格菜单中重播，Windows 按 F1 重播。

| 风格 | 试一试 |
| --- | --- |
| **CLI** | 输入书名筛选，输入 `open 3` 打开第 3 号书，输入 `help` 查看命令。 |
| **书阁** | 上下滑动穿过破碎、重组的书架，点架号直达长安、佛罗伦萨、伊斯法罕、京都、亚历山大或雅典。 |
| **简约** | 长按移动书卡，双指缩放桌面。上划丢出顶层书卡，下划取回，也可以拖入右侧抽屉归档。 |
| **收藏馆** | 在独立展柜间每次转身 90°，点书或说明牌阅读。 |
| **星空** | 拖动探索以广州夏夜为参考的星空，越过水面看另一半天球。选中星座后，点亮的星辰会显示书名。 |

![六座书阁实景对照](art/validation-1.3.2/six.jpg)

## 导入与阅读

- **Android**　书架点「＋」，勾选 TXT、EPUB 后点左下「确认添加」。可以只选文件或目录。Android 11 及以上全量扫描常用目录时需主动开启「所有文件访问权限」。聊天软件私有目录中的文件请先另存到共享存储。
- **Windows**　将文件拖到书架，或按 Ctrl+O 选择文件。桌面版不扫描磁盘。
- **批量导入**　一次选 1–9 本，或单独选一个 ZIP、RAR。Word（DOC、DOCX）和 PDF 在本地转为纯文本。无文字层的扫描件需先做 OCR，复杂版式可能乱序。详见[支持范围、大小限制和失败处理](docs/IMPORT.md)。
- **大文件**　大 TXT 建议直接导入。Android 分块探测编码、增量解码并写入索引，按字节偏移读取。Windows 分段写入 IndexedDB。[大文件测试记录](docs/1.2.0-双端测试.md)
- **联网书源**　Android 支持导入多书源 JSON、搜索和预览。主动加入书架后再保存书目，按章缓存或选择离线下载。[书源格式](docs/source-format.md) · [书源工作台 MCP](tools/source-mcp/README.md)
- **阅读定位**　支持连续滚动、左右分页、反向翻页、全文查找和书签摘录。Android 用 ReadingAnchor 记录原文位置，续读、切换日夜模式或改变字号时保留阅读位置。
- **排版**　可为单本书设置字体、字号、行距和背景。Android 支持导入包含 `theme.json`、背景和字体的 ZIP 主题包。

## 自己修改

- **先试配色**　下载 [青简主题包](https://github.com/Feist-totoo/FindReader/releases/download/v1.4.0/FindReader-v1.4.0-Jade.zip)，在 Android 的书架风格菜单中导入。修改 [theme.json](examples/jade/theme.json) 即可调整书架和阅读配色。
- **调整画面与交互**　[DIY 指南](docs/DIY.md)列出五种场景的入口、光照材质、手势、菜单和进度代码，附新增风格步骤和 Agent 任务示例。
- **准备测试素材**　运行 `python tools/samples/fetch.py` 下载三本样书，追加 `--all` 下载 11 本。样书保存在 `output/public-books/`。改文档解析器前先看[导入说明](docs/IMPORT.md)。

## 从源码运行

### Android

准备 JDK 17、Android SDK 34，使用 Android Studio 打开项目，或在项目根目录运行以下命令。Windows 可将 `./gradlew` 换成 `.\gradlew.bat`。

```sh
git clone https://github.com/Feist-totoo/FindReader.git
cd FindReader
./gradlew :app:testDebugUnitTest :app:assembleDebug
```

输出文件为 `app/build/outputs/apk/debug/app-debug.apk`。自行构建会使用本机调试签名。

### Windows x64

准备 Node.js 和 Electron 45.7.0 的 Windows x64 运行时压缩包。在项目根目录用 PowerShell 运行以下命令，将运行时路径换成本机文件路径。

```powershell
npm ci --prefix desktop
node --test "desktop/*.test.mjs"
.\desktop\pack.ps1 -Runtime "C:\Downloads\electron-v45.7.0-win32-x64.zip"
```

[共享书架资源](app/src/main/assets/atlas) · [Android 阅读器](app/src/main/java/com/quark/reader) · [Windows 客户端](desktop) · [Firefox 安卓扩展 v3.3.0](firefox-reader/README.md)
