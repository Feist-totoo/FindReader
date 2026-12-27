# 导入文件与测试样本

## Android 手机上怎么加书

1. 在书架点「＋」，列表会显示当前能读取的 TXT、EPUB。按文件名或目录名筛选。勾选 1–9 本，点左下「确认添加」。扫描只列文件，确认后才复制和索引正文。
2. 漏掉的文件可以通过「选目录」指定所在文件夹，或用「选文件」直接选择。群文件若只保存在聊天软件的私有目录，先另存到共享存储中的「下载」或「文档」。
3. 右下「其他形式文件添加」可选择 Word、PDF 或单个 ZIP、RAR。导入压缩包时可以包含多个子目录和超过 9 本书。不要把压缩包和散装书籍混在一次选择中。
4. 导入后检查添加数量和提示。失败时先用系统文件管理器打开原件，确认文件已完整下载。成功的项目会保留，重试时只选失败项，避免重复添加。

### 为什么会提示权限

默认查询系统索引中可见的文件。Android 11 及以上主动点「扫描常用目录」后才会引导开启[所有文件访问权限](https://developer.android.com/training/data-storage/manage-all-files)。这个系统授权允许广泛读写共享存储，扫描功能只读取指定位置。可以选「只选目录」，或在系统设置中撤销权限，继续用系统文件选择器。旧版 Android 按需申请读取共享存储的权限。某些系统会限制选择下载根目录，可改选其下的文件夹，见 [Android 目录选择限制](https://developer.android.com/training/data-storage/shared/documents-files#document-tree-access-restrictions)。

扫描覆盖可用存储卷上的 Download、Documents、Books、Ebooks、小说、书籍、电子书、QQ 收件目录、微信 Download、百度网盘和夸克下载目录。直接遍历时跳过隐藏项、链接和 Android 目录，最多向下 7 层。单次扫描最多 600 个目录和 3,000 条结果。厂商目录名可能不同，手动选目录可以缩小范围。

## Windows 怎么加书

把文件拖到书架，或按 Ctrl+O。支持的格式和直接多选上限与 Android 相同。Windows 不扫描磁盘。导入的副本和进度保存在本机用户数据中，和手机版分别管理。

## 解析范围和失败处理

| 输入 | 处理方式 | 遇到问题时 |
| --- | --- | --- |
| TXT | 探测编码，分段解码并识别章、回和卷。过长的单行或章节会拆成多个可定位片段。 | 乱码时在编辑器里用正确编码打开，再另存为 UTF-8。大文件直接导入，跳过压缩包中转。 |
| EPUB | 按书脊顺序导入正文、插图和纯图片页。原书题名可能与文件名不同。 | 仅使用书内资源。缺图时保留可读的文字。无法读取加密章节或还原复杂的固定版式。 |
| DOCX | 解析主文档 XML 的段落、换行、制表符和表格文本。跳过删除的修订文字。 | 页眉、批注、嵌入对象和版式不随正文导入。不能读取时先另存为标准 DOCX。 |
| DOC | 读取 Word 97–2003 二进制文档的主文本，按字符片段还原。 | 更早的 Word、RTF 或改后缀的 HTML 文件，先用办公软件转换成 DOCX。 |
| PDF | 按页提取文字层，依据文字坐标推断换行和空格。部分无文字页会提示。全空则拒绝入库。 | 扫描件先做 OCR。多栏、竖排、公式、缺字形映射的文件可能乱序或缺字。检查可复制的文字是否正确。 |
| ZIP、RAR | 从各级目录导入上述五种格式，忽略无关附件。不会递归打开内层压缩包。 | 加密、分卷、损坏的包先在本地完整解压。旧 ZIP 若文件名乱码，改用 UTF-8 文件名重新压缩。 |

Word 和 PDF 只提取纯文本，不执行宏，不需要上传。密码保护的文件请先在原软件里打开并导出可读取的副本。转换超时可分卷后再试。Android 需要可用的系统 WebView。

### EPUB 插图与纯图片书

- 1.5.4 起，目录优先读取 EPUB 3 的导航目录或 EPUB 2 的 NCX。正文按照书脊顺序显示。分文件保存的插图页和续文仍可逐页阅读，不再各生成一个目录项。没有可用目录时按文档标题、标题标签和序号回退，保留首段原文。
- 点按插图打开大图，双指缩放，放大后拖动查看细节。双击可放大或复位。Android 点右上角关闭或按返回，Windows 支持滚轮、加减键、方向键、数字 0 和 Esc。
- 翻页模式会把放不下的插图移到下一页并等比缩放，纯图片章节一图一页。滚动模式按顺序连续排列。超长图可以在大图中放大查看。纯图片书没有可搜索的文字层。
- 支持书内 JPEG、PNG、WebP、GIF 位图以及 SVG 容器里引用的位图。Android 静态显示 GIF。跳过网络外链，不执行脚本。纯矢量 SVG、CSS 背景图和复杂叠图暂不保证显示。原书插图按正文顺序作为独立图块排版。
- 更新应用后，请保留书架上已有的书，再次添加原始 EPUB。旧索引缺少完整的原书目录和图片信息。Windows 按原文件摘要匹配，Android 首次升级旧书时还会核对书名、作者、正文和已有插图。唯一匹配后沿用书籍 ID，迁移阅读位置、书签和笔记。遇到同名不同版本或无法唯一匹配的旧副本时，Android 另建书目并保留原书。

### 资源上限

下列为程序的保护值。可成功处理的实际大小还受可用内存和磁盘空间影响。

- 单独导入 DOC 上限 24 MiB，DOCX 和 PDF 各 64 MiB。DOCX 主 XML 上限 32 MiB。PDF 最多 4,000 页、1,600 万个 UTF-16 代码单元。每次文档转换等待上限 110 秒。
- Android EPUB 输入上限 128 MiB，单项 32 MiB，累计展开限制 256 MiB。Windows EPUB 按现有导入器限制为 100 MiB。
- ZIP 最多 10,000 项，单项展开上限 128 MiB。Android 流式读取，展开合计 512 MiB。Windows 输入上限 100 MiB，选中条目展开合计 256 MiB。
- RAR 输入上限 64 MiB、10,000 项，所选条目单项最多 64 MiB，合计最多 128 MiB。嵌入书籍还要满足各自格式的解析条件。

## 代码与构建

| 入口 | 职责 |
| --- | --- |
| [AddBooksPanel.kt](../app/src/main/java/com/quark/reader/AddBooksPanel.kt) 与 [BookDiscovery.kt](../app/src/main/java/com/quark/reader/BookDiscovery.kt) | 选书面板、授权、扫描、取消过期查询和勾选状态。新增常用文件夹时修改 `dirs`，测试拒绝授权和手动选择。 |
| [LocalBookImport.kt](../app/src/main/java/com/quark/reader/LocalBookImport.kt) | 文件类型、批量限制、ZIP 分项解压、错误汇总和临时目录。 |
| [Books.kt](../app/src/main/java/com/quark/reader/Books.kt) 与 [TxtStream.kt](../app/src/main/java/com/quark/reader/TxtStream.kt) | 归一化文本、解析 EPUB、生成按字节偏移的索引。完成正文和索引后才把书目写入书架。 |
| [EpubContents.kt](../app/src/main/java/com/quark/reader/EpubContents.kt) 与 [EpubUpgrade.kt](../app/src/main/java/com/quark/reader/EpubUpgrade.kt) | 目录条目指向对应的书脊片段。重新导入时先生成新文件，再一起提交文件索引、进度和书签。 |
| [EpubImages.kt](../app/src/main/java/com/quark/reader/EpubImages.kt)、[IllustrationSpan.kt](../app/src/main/java/com/quark/reader/IllustrationSpan.kt) 和 [PictureDialog.kt](../app/src/main/java/com/quark/reader/PictureDialog.kt) | Android 用 U+FFFC 标出图片位置，索引按序保存编号与尺寸。原图按书保存在应用私有目录，翻页与滚动共享排版和按需采样。 |
| [importer.js](../firefox-reader/src/importer.js) 和 [illustrations.js](../firefox-reader/src/illustrations.js) | Windows 将本地图片 Blob 与章节一起存入 IndexedDB。正文清洗后才把占位符换成图片，移除章节时释放临时 URL。 |
| [DocumentConverter.kt](../app/src/main/java/com/quark/reader/DocumentConverter.kt) | Android 本地 WebView 只提供桥接页、Worker 和当前输入，分块收回 TXT 或 EPUB。 |
| [desktop.js](../desktop/desktop.js)、[documents.js](../desktop/documents.js)、[stream.js](../desktop/stream.js) | Windows 拖放、打开文件、Worker 生命周期、IndexedDB 分段存储。 |
| [convert.js](../tools/document-engine/convert.js) 与 [word.js](../tools/document-engine/word.js) | 双端共用的 PDF.js、Word、RAR 与桌面 ZIP 解析。修改源文件后重新生成资源。 |

应用已有预构建资源。只改界面时无需安装文档解析器的依赖。更新解析器时，从仓库根目录执行以下命令，再按 [README](../README.md#从源码运行) 重建两端。

```sh
npm ci --prefix tools/document-engine
npm --prefix tools/document-engine run build
```

生成的 `app/src/main/assets/documents/convert.js` 和 `NOTICES.txt` 随源码一同提交。桌面打包从这里复制同一份资源。不要直接编辑压缩后的脚本。支持新格式时还要检查两端的扩展名筛选、MIME 类型、压缩包内过滤、输入大小、失败提示以及混合成功和失败的测试。

## 复现实测

从项目根目录运行 `python tools/samples/fetch.py`。默认下载 Project Gutenberg 的[西游记](https://www.gutenberg.org/ebooks/23962)、[唐诗三百首](https://www.gutenberg.org/ebooks/52323)和[论语](https://www.gutenberg.org/ebooks/23839)。加 `--all` 可取 11 本。原件与来源、SHA-256 写到 `output/public-books/`，无需提交。原版 TXT 含出版说明，可能多出前言或尾页。演示样本整理了首尾说明，用唐诗选段生成了 DOCX、PDF。

- **vivo 真机**　在独立应用副本中扫描样本目录、勾选、打开《西游记》、切换日夜、倒序跳到第 100 回。DOC、DOCX、PDF 各导入一本，RAR 导入三本，混合 ZIP 导入四本。无文字层、加密 PDF 各得到明确提示。视频使用合成中文旁白，Windows 段演示独立用户目录下的拖放。
- **Android 14 模拟器**　将 TXT、EPUB 放进 Download 下的测试子目录，检查授权、发现文件和确认后的书目。用 `DocumentImportDeviceTest` 检查含损坏 PDF 的混合压缩包仍可读入有效项目，验证「青简」示例配置。
- **Windows x64**　用打包后的 Electron 便携版打开相同的文档和压缩包。检查导入数和章节内容，确认空白与加密 PDF 不会新增空书。
- **大文件**　[TxtStreamTest](../app/src/test/java/com/quark/reader/TxtStreamTest.kt) 在 JVM 生成 128 MiB 连续单行，核对输出长度、各段上限、索引连续性和末尾偏移。这项压力测试没有测量手机耗时或内存峰值。

在仅连接一台专用测试设备或模拟器时，可以运行下面的 Android 设备测试。该命令会安装测试应用，请勿指向日常书库。

```sh
./gradlew :app:connectedDebugAndroidTest -Pandroid.testInstrumentationRunnerArguments.class=com.quark.reader.DocumentImportDeviceTest
```
