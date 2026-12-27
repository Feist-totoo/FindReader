# 自定义觅览书架与阅读器

觅览把书籍、书架和正文分开处理。书架只负责显示书目、选择和管理。切换风格时，阅读进度跟着书籍 ID 保存。修改颜色和构图通常不用改数据库。

## 先选修改方式

| 目标 | 从这里开始 | 需要构建 |
| --- | --- | --- |
| 给 Android 换书封、配色、字体，做一套配套阅读主题 | [青简配置](../examples/jade/theme.json) | 只需打 ZIP |
| 调整双端内置书架、光照、动效或手势 | [共享场景](../app/src/main/assets/atlas/main.js) | Android 与 Windows |
| 调整 Android 阅读菜单、翻页、目录或选书 | [Android 源码](../app/src/main/java/com/quark/reader) | Android |
| 调整 Windows 阅读排版和导入 | [桌面入口](../desktop/desktop.js)与[阅读页](../firefox-reader/src/reader.html) | Windows |
| 支持更多文档格式 | [导入与解析](IMPORT.md) | 两端，需先重新生成解析器 |

## 不写代码，制作 Android 风格包

1. 下载或复制 `examples/jade/theme.json`。将 `id` 改成自己的稳定标识，例如 `bookclub_tea`。在 `shelf.name` 和 `reader.name` 中分别设置书架和阅读主题名称。相同 ID 用于更新同一份主题，保留旧配置副本。
2. 从仓库根目录运行下面的 PowerShell 命令。把配置和图片放在 ZIP 根目录。不要压入书库、源代码或整个项目。
3. Android 书架点方格图标，选「＋ 导入自定义书架风格（.zip）」。选择 ZIP 后切到新书架。带 `reader` 节点的主题也会出现在阅读器的主题列表里。正文中再选择对应主题。
4. 用长书名、无封面书和夜间模式检查标题对比度。导入主题走风格菜单。书架的「＋」用来加书，会按书籍格式扫描 ZIP。

```powershell
Compress-Archive -Path .\examples\jade\* -DestinationPath .\jade.zip -Force
```

### 配置速查

配置用 UTF-8 JSON，颜色可写 `#RRGGBB` 或 `#AARRGGBB`。后者的前两位是透明度。未填写的键从基础主题或解析器默认值取得。配置文件格式见 [ThemeSpec.kt](../app/src/main/java/com/quark/reader/ThemeSpec.kt) 的 `parseShelfSpecFromJson`、`parseThemeSpecFromJson`。

| JSON 路径 | 作用 |
| --- | --- |
| `shelf.layoutMode` | `cabinet`、`carousel`、`grid`、`gallery`、`galaxy` 为 Android 自定义绘制布局。与内置 WebGL 场景是两条渲染路径。 |
| `shelf.colors.bgGradient` | 至少两个颜色。只要纯色可把两端都设成同色。 |
| `shelf.colors.islandBg` / `islandText` | 顶部按钮区背景和文字。按钮看不清时先检查这一对。 |
| `shelf.colors.spinePalette` / `coverTextColor` | 书脊颜色数组和标题颜色。逐色检查，尤其是没有封面的 TXT。 |
| `shelf.colors.boardColor` / `boardHighlightColor` / `frameStroke` | 层板、亮边和框线。是否绘制取决于布局。 |
| `shelf.skin.verticalTitle` / `serifTitle` / `coverCornerDp` | 竖排、衬线与圆角。圆角范围 0–24 dp。 |
| `shelf.skin.particleEffect` | `none`、`petals`、`fireflies`、`snow`、`stars`、`rain`。先用 none 确认文字可读。 |
| `shelf.skin.shelfBgImage` / `boardImage` / `deskImage` / `font` | ZIP 内的图片、装饰与字体文件名，可用 `shelf_bg.jpg`、`board.png`、`desk.png`、`font.ttf`。 |
| `reader.base`、`reader.colors` | 以 `day` 为起点，调整 `bg`、`fg`、`fgTitle`、`fgMeta`、`bar`、`card`、`accent`。 |
| `reader.skin` | 可设置 `bgImage`、`barImage`、`font`、`bgOverlayColor`、`cardRadiusDp`。图片和字体只放有权分发的文件。 |

### 例子

希望背景偏暖、标题横排、无飘落装饰时，把青简的 `shelf.colors.bgGradient` 改成 `["#FAF5E9", "#E7DCC3"]`，保留 `verticalTitle: false`、`particleEffect: "none"`。如果文字颜色也偏浅，换一组深色 `spinePalette`。导入后只有书架改变时，核对 `reader` 是否和 `shelf` 同级。

## Fork 后修改内置场景

在 GitHub 点击 Fork，将自己的仓库克隆到本机。保留上游地址，单独开分支。

```sh
git clone https://github.com/YOUR_NAME/FindReader.git
cd FindReader
git remote add upstream https://github.com/Feist-totoo/FindReader.git
git switch -c feature/tea-shelf
```

共享目录为 `app/src/main/assets/atlas/`。先读 `main.js` 的 `mount` 和 `lessons`。切换时释放旧场景，清空舞台，把书目、回调和上次选中位置交给新场景。Android 的 [AtlasShelf.kt](../app/src/main/java/com/quark/reader/AtlasShelf.kt) 将本地书目送入 WebView。Windows 的 [desktop.js](../desktop/desktop.js) 从 IndexedDB 取书。两端使用同一组标识符。

| 视图标识 | 代码入口 | 应该在哪修改 |
| --- | --- | --- |
| `cli` | `terminal.js`、`terminal.css` | 字符画、命令解析、分页、触控与键盘。终端使用独立的 Shadow DOM，外层工具栏样式在 `shelves.css` 和 `desktop/desktop.css`。 |
| `antique` | `rooms.js`、`worlds.js` | 分架与场景顺序。改变每架容量前看 `shelfPlan` 和 `desktop/rooms.test.mjs`。 |
| `gallery` | `rooms.js` 的 gallery 分支 | 独立展柜、支架、光束、转身角度和命中计算。测试首尾、单书与连续横划。 |
| `minimal` | `papers.js` | 书卡层级、长按、缩放、抛出、抽屉和复位。改变画面坐标时同步反算触点。 |
| `galaxy` | `sky.js`、`sphere.js`、`panorama.js` | 星座层级、四元数转向、星空背景。`catalog.js` 是星座数据，`summer.js` 是星图数据。 |
| 通用外观 | `style.css`、`shelves.css`、`materials.js` | 页面层级、控件、安全区和程序绘制书封。书名模糊要区分 CSS 缩放和纹理分辨率。 |
| 室内陈设 | `chamber.js`、`interiors.js`、`joinery.js`、`scenery.js` | 墙面、梁柱、书架构件和局部装饰。先改具体厅室，避免改变所有地点的相机。 |
| 穿梭动效 | `fracture.js`、`voyage.js`、`lens.js`、`rooms.js` | 破碎、穿行、相机与落位。在动画中途、结束帧及中断后复查焦点。 |

### 快速翻阅

| 场景 | 操作 | 修改位置 |
| --- | --- | --- |
| 书阁 | 从左边缘拉出怀表，拨表盘或上下滑动书名，按下停住。向左划到目标书架，书名亮起后可点开。 | `quick-dial.js` 和 `quick-dial.css` 处理拨动与惯性。`watch-motion.js` 统一控制停顿、开裂、表盘居中和融合，`time-tunnel.js` 绘制刻度环、碎片与光尘。 |
| 简约 | 左下上键收走顶层书卡，下键按相反顺序吐回，松手停止。 | `papers.js` 的 `paperFeeder` 管长按和屏幕，`feedSheet` 处理进出纸动画。两键与手划共享 `history`，归档的卡片不参与。 |
| 收藏馆 | 点「广场」看展览列表，再点书名转到单独的展柜。 | `museum-quick.js` 只创建可见区域和附近的行，`rooms.js` 中的 `focus` 完成转身。 |
| 星空 | 从左侧拉出望远镜，上下选书，点镜心定位。 | `sky.js` 在选书时暂停相机，点镜心后用 `levelTween` 转向，停顿 260 毫秒再放大。 |
| CLI | `ls` 填页码，`open` 填全局书号，`find` 输入关键词。数字删空后再退格一次可退出键盘。 | `terminal.js` 的 `setPad` 和 `padKey` 处理数字，`terminal-quick.css` 控制布局。 |

Windows 也可以点击左侧入口，滚轮或方向键逐本切换，Page Up / Page Down 跨十本，Home / End 到达首尾，回车确认。返回键或 Esc 收起浮层。测试时分别检查空书库、单本、跨架、连续正反操作、切换风格与重新打开。预览过程中保持书籍 ID 和阅读进度不变。

书阁的普通穿越由 `flightMs` 控制，连续操作只更新 `rooms.js` 中的待到达目标，保持每段 3.2 秒的基准时长。怀表展开的 1.58 秒内，旧书架沿 `track` 的前段解构。选书时，指针改变的是隧道的速度和偏转，不能把书籍下标当成播放进度。确认后表盘移到镜头中心，光点接入书廊，沿原轨迹落位。改动后运行 `desktop/watch-motion.test.mjs`，再用手机竖屏和桌面宽屏检查暂停、快速连拨与返回。

### 封面和手势

- Android 由 `MainActivity.showActions` 打开系统选图器，`ShelfCover.change` 在后台解码，再原子替换 `covers/<id>.img`。`AtlasShelf.update` 只把本次书目里的封面映射给 WebView。Windows 在 `desktop.js` 将缩小后的 JPEG 存入 IndexedDB 的 `customCover` 字段，原有 `cover` 仍保留。不要持久化临时 Blob 地址。
- 场景读取 `book.cover`。书阁和收藏馆使用 `materials.js` 的 `paintPhoto`，简约使用 `.paper.photo`，星空在 `sky.js` 的 `describe` 中填入气泡。无图时保留默认装帧。切换图片需检查长书名、横图、透明图片及恢复默认。
- 简约在 `main.js` 通过首次越过 10 像素的采样时间判定长按。420 毫秒后移动已抬起的卡片，提前滑动则按方向翻动顶层。`papers.js` 将手动坐标、纸堆、划走记录和抽屉分开按 ID 保存。`drawStack` 只铺出前 6 张和手动摆放的卡片，另缓存至多 5 个相邻节点。`stopMotion` 按动画时间接续当前位置，反向滑动从 `outgoing` 取回同一张卡片。连续翻动停下 720 毫秒后保存，离开时立即写入。用 `desktop/papers.test.mjs` 检查中断、快速反向、短滑取消、缩放和重入。
- 星空的 `heading`、`rotate`、`levelTween` 使用方位角和俯仰角，摄像机的右向量始终水平。修改自动对准时也要运行 `desktop/atlas.test.mjs` 的两极和跨零度测试。
- CLI 在首次引导关闭后启动。`terminal.js` 的 `boot` 逐行绘制 108 × 15 的字符画，`letters`、`word` 和 `ink` 控制字形、位置与颜色。Android 字体可能把方块和空格画成不同宽度，`sizeArt` 将同类字符定位到固定列。颜色在 `terminal.css` 的 `:host` 中调整。
- 点按、快速下滑和键盘输入都经过 `issue`，依次回显命令、显示等待符、追加结果。`parseCommand` 仅解析本地书架操作。`pageOf` 每页取 7 本，筛选后继续用原书库编号。向上翻页也会新增命令，慢拖可浏览历史。点击打开，长按或右键管理。输入 `help` 查看用法，`reboot` 重播开机画面。
- 阅读返回或封面更新时，`snapshot` / `restore` 最多还原 12 条输出，按书籍 ID 更新详情，回放不会触发打开或管理。切到其他风格再切回来会重新开机。分页、筛选和进度的测试见 `desktop/terminal.test.mjs`。

### 新增风格的最短路径

1. 在 `atlas` 新增模块。沿用 `terminal.js` 或 `papers.js` 的工厂调用结构，接收 `{stage, books, select, label, mode, initial}`。读 `books[i].id` 和 `title` 显示内容。以书籍 ID 打开，不能把数组序号持久化为书籍 ID。
2. 在 `main.js` 注册导入、`lessons`、`mount` 分派。未注册的 key 会由 `resolveStyle` 回落到 CLI。实现绘制和输入接口，特别是 `resize`、`draw`、`focus`、`step`、`enter`、`dispose`。按现有调用处核对参数。离开场景时停止计时器、移除监听、释放纹理、材质和几何体。
3. Android 同步检查 `ThemeSpec.kt` 的 `ShelfTheme`、`MainActivity.kt` 的 `renderStyle` 和风格菜单、`AtlasShelf.kt`。Windows 在 `desktop/desktop.html` 加同名 `data-mode`，用 `desktop/pack.ps1 -StageOnly` 刷新运行目录。只修改构建目录会在下次打包时丢失。
4. 验证空书库、单本、长标题、超过一架、搜索跳转、长按管理、首次演示、返回和横竖屏。Windows 加查鼠标、方向键、回车、右键和滚轮。连续切换十次检查是否重复响应。

## 改正文、菜单和进度

Android 在 `ReaderActivity.kt` 组织菜单和主题，`activity_reader.xml` 提供布局。滚动读 `ScrollReaderView.kt`，分页读 `PagedView.kt`。颜色改变先看 `applyTheme`。字号、行距、页边距或模式变化涉及重新排版，按 `captureCurrentAnchor` → `relayoutWithAnchor` 追踪原文字符位置。用同一章的第二处关键词检查跳转，切换日夜后退出再进，比较首个可见段落。

Windows 的 `desktop/bridge.js`、`desktop/main.cjs` 负责桌面接入。阅读页来自 `firefox-reader/src/reader.html`、`reader.js`、`reader-core.js` 与样式表。改共享文件后再跑 Firefox 测试，保持插件和桌面各自的本地存储逻辑。

## 交给 Agent 的任务示例

```text
阅读 AGENTS.md 和 docs/DIY.md。把我 Fork 的简约书架改成档案袋配色。
只改 minimal 的绘制和样式，保留长按、任意摆放、抽屉、搜索焦点和快捷键。
先列出命中的源码和调用关系，再实现。用 1 本、9 本和长书名检查。
运行 desktop/papers.test.mjs 和 Android 单元测试，给出改动清单、
测试结果及未覆盖的设备。不要把本地书库、签名或录屏放进提交。
```

需要重新编译和打包时见 [README](../README.md#从源码运行)。导入测试、失败情形和样书来源见 [文件导入](IMPORT.md)。
