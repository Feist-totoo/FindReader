# 觅览阅读器 · FindReader

觅览是一款可以自定义书架的本地文本阅读器。适合读下载的电子书、收藏的长文和群里传阅的文档。Android 与 Windows x64 都能导入 TXT、EPUB、Word、PDF 和压缩包。另有独立的 Firefox 安卓阅读扩展。

想做自己的书架？[Fork 仓库](https://github.com/Feist-totoo/FindReader/fork)，从[书架与阅读器 DIY 指南](docs/DIY.md)开始。用编程助手修改时，可以让它先读 [AGENTS.md](AGENTS.md)。

[![最新版本](https://img.shields.io/github/v/release/Feist-totoo/FindReader?color=14786e&label=Release)](https://github.com/Feist-totoo/FindReader/releases/latest)　[Android APK](https://github.com/Feist-totoo/FindReader/releases/download/v1.5.6/FindReader-v1.5.6.apk) · [Windows x64 独立 EXE](https://github.com/Feist-totoo/FindReader/releases/download/v1.5.6/FindReader-v1.5.6-Windows-x64.exe) · [Windows x64 便携 ZIP](https://github.com/Feist-totoo/FindReader/releases/download/v1.5.6/FindReader-v1.5.6-Windows-x64.zip) · [更新说明](https://github.com/Feist-totoo/FindReader/releases/tag/v1.5.6)

![觅览阅读器](art/FindReader-v1.4.0.jpg)

[六座书阁](docs/1.3.2-六座书阁.md) · [导入说明与实测](docs/IMPORT.md)

## 安装 v1.5.6

- **Android 7.0 及以上**　APK 使用 Release 构建，沿用此前 GitHub 版本的签名与包名 `com.quark.reader`，版本代码为 17。已安装同签名旧版的用户可直接覆盖安装。
- **Windows x64**　直接运行独立 EXE，或完整解压 ZIP 后启动 `FindReader/FindReader.exe`。两种形式均已包含运行环境，未做 Windows 代码签名。按 Ctrl+O 导入，Ctrl+F 搜索，Page Up 和 Page Down 翻页。
- 两端书库和阅读进度各自保存。Windows 版主打本地阅读，联网书源和章节下载由 Android 版提供。

## 选一座书架

在书籍的「···」里选「自定义封面」即可从本机选图。书阁、收藏馆可长按书籍，Windows 也可右键。图片仅用于当前设备上的这本书，可以随时换图或恢复默认。

首次进入默认打开 CLI。每种书架都有可跳过的分步演示，Android 在风格菜单中重播，Windows 按 F1 重播。

| 风格 | 试一试 |
| --- | --- |
| **CLI** | 每页 7 本，快速下滑或按 ↓ 追加下一页，上滑或按 ↑ 追加上一页，慢拖回看历史。点 `ls` 输入页码，点 `open` 输入书号，退格可改数字。用 `find` 搜书，`info 3` 管理第 3 本的封面，`help` 查看命令。 |
| **书阁** | 上下滑动切换书架，点架号直达六座书阁。从左侧拉出怀表，拨动选书，按住停下。向左划，穿过隧道后目标书名会亮起。 |
| **简约** | 长按抬起后自由散放，轻点露出的卡片阅读。上划丢出顶层，下划依次取回。按住左下方的上键或下键可连续收书或退回，松手即停。拖空白处平移，双指缩放，右侧抽屉可归档。 |
| **收藏馆** | 在独立展柜间每次转身 90°，点书或说明牌阅读。点底部「广场」，从展览列表按书名直达展柜。自选封面陈列在展柜旁的立牌上。 |
| **星空** | 拖动探索广州夏夜的星空，越过水面看另一半天球。轻点明亮的星辰查看封面和进度。从左侧拉出望远镜，上下选书，点镜心转向目标星辰，再自动放大星座。 |

![六座书阁实景对照](art/validation-1.3.2/six.jpg)

## 导入与阅读

- **Android**　书架点「＋」，勾选 TXT、EPUB 后点左下「确认添加」。可以只选文件或目录。Android 11 及以上全量扫描常用目录时需主动开启「所有文件访问权限」。聊天软件私有目录中的文件请先另存到共享存储。
- **Windows**　将文件拖到书架，或按 Ctrl+O 选择文件。桌面版不扫描磁盘。
- **批量导入**　一次选 1–9 本，或单独选一个 ZIP、RAR。Word（DOC、DOCX）和 PDF 在本地转为纯文本。无文字层的扫描件需先做 OCR，复杂版式可能乱序。详见[支持范围、大小限制和失败处理](docs/IMPORT.md)。
- **EPUB 插图**　按原书顺序阅读图文和纯图片页，点图放大，双指或滚轮缩放。旧书需要补图或更新目录时，请保留书架上的书，重新导入同一份 EPUB。匹配成功后会迁移进度、书签和笔记。详见[插图支持与旧书升级](docs/IMPORT.md#epub-插图与纯图片书)。
- **大文件**　大 TXT 建议直接导入。Android 分块探测编码、增量解码并写入索引，按字节偏移读取。Windows 分段写入 IndexedDB。[大文件测试记录](docs/1.2.0-双端测试.md)
- **联网书源**　Android 支持导入多书源 JSON、搜索和预览。主动加入书架后再保存书目，按章缓存或选择离线下载。[书源格式](docs/source-format.md) · [书源工作台 MCP](tools/source-mcp/README.md)
- **阅读定位**　支持连续滚动、左右分页、反向翻页、全文查找和书签摘录。Android 用 ReadingAnchor 记录原文位置，续读、切换日夜模式或改变字号时保留阅读位置。
- **排版**　可为单本书设置字体、字号、行距和背景。Android 支持导入包含 `theme.json`、背景和字体的 ZIP 主题包。

## 自己修改

- **先试配色**　将[青简主题示例](examples/jade/theme.json)保存为 `theme.json`，压缩成 ZIP 并确保文件位于压缩包根目录，然后在 Android 的书架风格菜单中导入。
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

准备 Node.js、NSIS 3 和 Electron 45.7.0 的 Windows x64 运行时压缩包。构建输出完整 ZIP 和自解压运行的 EXE。可用 `-MakeNSIS` 指定 `makensis.exe` 的路径，仅本地调试可使用 `-StageOnly`。在项目根目录用 PowerShell 运行以下命令，将运行时路径换成本机文件路径。

```powershell
npm ci --prefix desktop
node --test "desktop/*.test.mjs"
.\desktop\pack.ps1 -Runtime "C:\Downloads\electron-v45.7.0-win32-x64.zip"
```

[共享书架资源](app/src/main/assets/atlas) · [Android 阅读器](app/src/main/java/com/quark/reader) · [Windows 客户端](desktop) · [Firefox 安卓扩展 v3.3.0](firefox-reader/README.md)
