# 书架与阅读器优化验证记录

最近验证日期：2026-12-04。

## 2026-12-04 Android 1.1.2 滚动阅读页边距

- 将滚动正文容器为底部状态栏预留的 34dp 从右侧移到底部。以 1260 × 2800、560 dpi 模拟截图尺寸时，正文布局宽度从 1029 像素恢复到 1148 像素，左右各 56 像素。滚到章末时正文可完整显示在状态栏上方。
- 36 项单元测试通过。Android 14 Pixel 8 模拟器的页边距专项通过，完整回归 14 项首轮通过，书签交互在单独复测时通过。首轮未打开书签按钮。
- 交付 `dist/FindReader-1.1.2-test.apk`。包名 `com.quark.reader`，versionCode 4，签名与上一版相同。SHA-256 为 `73de93039fba370e7721d8fe25fc019524dddeb450812b8f58ebea083c7ff2c6`。

## 2026-11-27 Android 1.1.1 阅读定位修复

- 续读、正文搜索和排版共用章节与原文字符位置。连续滚动额外保存当前行在视口中的偏移。联网书优先用章节 URL 恢复，详情页的「开始阅读」沿用现有进度。参考 [ModuReader 的进度会话](https://github.com/sobranie2406/modureader/blob/83e39a7989801d59d30c4a958c7b205931a8c14e/lib/service/book_player/reader_progress_session.dart)和 [搜索定位](https://github.com/sobranie2406/modureader/blob/83e39a7989801d59d30c4a958c7b205931a8c14e/lib/widgets/reading_page/book_search.dart)。
- 36 项单元测试和 14 项 Android 14 Pixel 8 模拟器检查通过。新增回归覆盖滚动续读及日夜切换的像素偏移、跨章搜索的命中文字与屏幕位置、分页模式的搜索和重开定位，以及联网目录改序后的详情页续读。联网用例使用受控缓存。
- `dist/FindReader-1.1.1-test.apk` 从 1.1.0 覆盖安装成功。包名 `com.quark.reader`，versionCode 3，Android debug v2 签名校验通过。SHA-256 为 `288e74746e68f9914a0d1b50bed6f186d115d6f718ac13bef9f6c3cbb2166b04`。

## 2026-11-21：Android 1.1.0 阅读体验同步

- **交付**：`dist/FindReader-1.1.0-test.apk`，包名 `com.quark.reader`，versionCode 2，最低 Android 7.0 / API 24。使用工程现有 debug 签名，APK v2 签名校验通过。SHA-256：`71e961ed65d277d6286c9edf6bdd5fcacdf28d5b76de8828dde6da5260714856`。
- **界面保持**：保留原五种书架、原滚动／分页正文、46dp 阅读顶栏、300dp 目录抽屉和现有安全区处理。新增本书独立排版、书签摘录、目录筛选和缓存提示；两种阅读模式长按正文均打开摘录选择面板，避免正文获得文字选择焦点而跳动。
- **构建和单元测试**：JDK 17 / SDK 34；`testDebugUnitTest assembleDebug assembleDebugAndroidTest` 成功。36 项单元测试全部通过：GalleryCamera 6、LocalBookImport 2、ReadingTools 9、ShelfBehavior 8、SourceEngine 11。
- **设备回归**：独立只读 Pixel 8 / Android 14 模拟器，原生 AndroidJUnitRunner **10 项全部通过**。覆盖独立排版隔离及恢复、缓存清除保留书签、清除／移除后晚到请求不得写回、失败下载续传、暂停和遗留运行状态恢复、千章目录查询定位、书签编辑及跨章跳转、分页长按摘录、滚动文字选择原始字符定位、详情页下载暂停／续传／完成状态刷新。网络失败与延迟响应使用受控输入，不代表所有外部站点均已通过在线验收。
- **安装验收**：交付 APK 在模拟器中 `adb install -r` 成功；覆盖安装后应用私有目录的专用验证文件仍保留。原书架冷启动成功，AndroidRuntime 没有异常日志。截图和原始设备测试输出保存在 `art/validation-1.1.0/`，机器可读结果见 `art/validation-1.1.0/result.json`。
- **范围**：未改用 Flutter 或浏览器页面替代原生界面；测试 APK 不包含测试书目和测试 APK。下载在当前进程内运行，退出详情页不取消；系统回收进程后由用户点击继续下载。本轮验证了保存的遗留运行状态恢复，未将其表述为真实系统杀进程保活测试。尚需用户实际手机测试。

使用入口和数据约定见 [Android 1.1.0 说明](docs/android-1.1-reading-upgrade.md)。以下为历史验证记录。

## 一、2026-10-27 第二轮（阅读器专项修复与自定义皮肤 MCP）验证记录

- **源码静态审查与根因核验**：
  1. **文本界面间距设置**：确认原实现中 `Prefs.paraSp` 未传入 `ScrollReaderView` 与 `PagedView`，且 `chipsRow2` 点击后未重绘选中态。现已通过 `ParagraphSpacingSpan`（`LineHeightSpan`）将段间距独立注入每个段落尾部，点击选项后实时更新高亮并以顶部三行为基准重排。
  2. **删除亮度与护眼设置**：已从 `view_settings.xml`、`activity_reader.xml`、`ReaderActivity.kt`、`Prefs.kt` 中彻底移除亮度滑块、护眼开关与 `eyeOverlay` 遮罩。
  3. **翻页模式替换为“上下滚动，从左往右，从右往左”**：已替换设置面板选项为 `上下滚动 (scroll)`、`从左往右 (ltr)`、`从右往左 (rtl)`，并在 `PagedView` 中实现 `ltr`/`rtl` 的手势滑动方向、点击左右两侧翻页方向及拖拽阴影方向。
  4. **字体/行间距变化及背景切换以画面最上面三行作为基准**：实现 `ReadingAnchor` 与 `ChapterTextFormatter` 双向字符偏移映射，在字号、行距、段距、页边距、字体、背景颜色/皮肤、翻页模式切换时均锁定画面最上面三行文字对应的原始字符偏移，消除内容跳变与位置丢失。
  5. **按章节跳转精确到位**：修复 `Books.kt` 流式导入时章节字节偏移错位问题（升级为 `INDEX_VERSION = 2` 规范化章节字节写出，旧缓存自动重建），并修复 `ReaderActivity`/`ScrollReaderView` 跳章时未布局 `blk.top == 0` 及上一章/下一章按钮重复调用的问题。
  6. **章节标题加粗加大**：扩展 `Books.CH_RE` 覆盖“第X章/节/回/卷/集/部/篇/季/话/幕”、数字序号章节及“序章/楔子/番外/后记”等，新增章内二级小标题识别 `SUB_HEADING_RE`，并使用 `ChineseBoldSpan`（`Typeface.BOLD` + `isFakeBoldText = true`）与 `RelativeSizeSpan(1.26f / 1.18f)` 确保所有章节标题显著加粗加大。
  7. **右上角改为记事本式关键词查找**：移除顶栏原宫格菜单，改为查找图标按钮，点击展开包含输入框、“查找下一个”按钮和关闭按钮的查找栏，支持跨章节循环查找、精确跳转与匹配词高亮。
  8. **自定义主题皮肤包（.zip）与 MCP Server**：完成 `CustomThemeManager` 与 `SkinBackgroundDrawable`，并在 `mcp-theme-server/quark_theme_mcp.py` 实现标准 JSON-RPC 2.0 MCP Server，预生成并通过校验 3 套示例皮肤包（`QuarkReader-Skin-bamboo_mist.zip`、`QuarkReader-Skin-ink_scroll.zip`、`QuarkReader-Skin-cyber_neon.zip`）。
- **新增单元测试**：新增 `app/src/test/java/com/quark/reader/ReaderFeaturesTest.kt`（覆盖翻页模式映射、章节与副标题正则、TXT 章节字节偏移精确性、顶部三行锚点分页映射、自定义主题 ZIP 解压与色板解析）。
- **构建环境说明**：当前云端沙盒环境无外网连接且未预装 Android SDK (`android.jar`) 与 `kotlinc`，因此本次在沙盒内完成了 Python MCP Server 的端到端协议与皮肤包生成测试，Android 工程已完成全部 Kotlin/XML 源码与单元测试编写；在本地安装了 JDK 17 + Android SDK 34 的机器上直接运行 `./gradlew testDebugUnitTest assembleDebug` 即可编译新 APK。

## 二、既有书架优化验证记录

- 100 个离线星座模板数量、唯一性、点坐标范围与连通性已核验。
- 单元测试覆盖初始 7 个星座、49/50/56/57 本的扩容边界、700 本以上书籍映射、100 个星座持续运动及静态障碍的球面防重叠约束。另验证 7–700 个星座布局的完整角范围均在 30°–70° 仰角环带内，跨 0°/360° 接缝防重叠及相机最短转向。
- 云端首次展示白日及第 1–7 本书；1 本时仅 1 架，50 本时 8 架；第 5 架白日、第 6 架黄昏，末架再滑不回首页。49 本展示 7 个星座，50 本展示 8 个星座。
