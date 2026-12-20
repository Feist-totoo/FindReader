# 觅览阅读器 · FindReader

一个书库，五种书架。支持 Android 和 Windows x64，另有独立的 Firefox 安卓阅读扩展。

[![最新版本](https://img.shields.io/github/v/release/Feist-totoo/FindReader?color=14786e&label=Release)](https://github.com/Feist-totoo/FindReader/releases/latest)　[Android 7.0+ 下载](https://github.com/Feist-totoo/FindReader/releases/download/v1.3.2/FindReader-v1.3.2.apk)　·　[Windows x64 下载](https://github.com/Feist-totoo/FindReader/releases/download/v1.3.2/FindReader-v1.3.2-Windows-x64.zip)　·　[更新说明与校验值](https://github.com/Feist-totoo/FindReader/releases/tag/v1.3.2)

[![觅览 v1.3.2 · 点击下载 Android 真机演示](art/FindReader-v1.3.2.jpg)](https://github.com/Feist-totoo/FindReader/releases/download/v1.3.2/FindReader-v1.3.2-Demo.mp4)

[下载 73 秒真机演示](https://github.com/Feist-totoo/FindReader/releases/download/v1.3.2/FindReader-v1.3.2-Demo.mp4) · [查看六座书阁](docs/1.3.2-六座书阁.md)

## 安装 v1.3.2

- **Android**　APK 沿用 GitHub v1.0.0 的调试签名和包名 `com.quark.reader`，版本代码为 9，可直接覆盖安装。书架使用本地 WebView 资源，正文使用 Kotlin 原生视图。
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

- **本地导入**　一次选取最多 9 本 TXT 或 EPUB，或选一个 ZIP 一并导入。大 TXT 建议直接导入。Android 分块探测编码、增量解码并写入索引，按字节偏移读取。Windows 分段写入 IndexedDB。[大文件测试记录](docs/1.2.0-双端测试.md)
- **联网书源**　Android 支持导入多书源 JSON、搜索和预览。主动加入书架后再保存书目，按章缓存或选择离线下载。[书源格式](docs/source-format.md) · [书源工作台 MCP](tools/source-mcp/README.md)
- **阅读定位**　支持连续滚动、左右分页、反向翻页、全文查找和书签摘录。Android 用 ReadingAnchor 记录原文位置，续读、切换日夜模式或改变字号时保留阅读位置。
- **排版**　可为单本书设置字体、字号、行距和背景。Android 支持导入包含 `theme.json`、背景和字体的 ZIP 主题包。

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
