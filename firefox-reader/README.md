# 觅览 · Firefox 阅读器 3.3

Firefox 安卓版／桌面版 142+ 的独立扩展阅读器。3.0 根据当前 APK 的 Kotlin View／Canvas 源码移植五种内置书架和文本阅读界面，保留已有导入、书源、缓存、下载和连续阅读能力；不是运行 APK，也不会自动访问或迁移 Android 应用私有目录里的藏书。

## 3.3 阅读体验

参考 Wenku8_Flutter，加入本书独立排版、书签摘录与想法、长目录搜索定位、可恢复的下载断点。顶栏 ☆ 保存书签；目录可切换书签列表；设置 → 更多设置开启本书排版。清网页正文缓存保留书签、排版和进度，并阻止过期请求把已清理正文写回。参考模块、用法及边界见 [WENKU8_IMPROVEMENTS.md](WENKU8_IMPROVEMENTS.md)。

## 3.2 书源接口

参考 legado-ios 接入搜索、详情、目录、正文四阶段接口，保留原有书架和阅读器。支持 Legado 嵌套／字符串规则组、URL 请求参数、POST JSON／表单、请求头、XPath、规则组合与替换、目录多页合并、同章分页合并和目录接章。JSON 导入合并旧书源，搜索支持“更多结果”。接口说明、兼容边界和本地测试示例见 [SOURCE_API.md](SOURCE_API.md)。

## 3.1 接续优化

- 下一页检测增加 head 中的 `rel=next`、图标的 aria-label/title/alt、带章节标题的按钮、data-url、静态 location 地址、数字分页和下拉章节。对 hlib.cc 的 `rp(参数, 页码)` 做受限解析，不执行网站传入的 JavaScript。
- 没有找到后续时，再用临时标签页等待动态导航，然后按照目录接章。优先接同章分页，避免把分页当作整章结束。续页保留所属章节，重新打开仍能从目录找到下一章。
- 打开可识别的目录页时，扩展显示目录入口；阅读/入架会获取分页目录并合并去重，入架仅加载首章。正文进入阅读后，在取得站点权限时后台补充目录，不下载其他章节正文。目录上限 100 页／10000 章，遇到失败提示重试，不把部分目录当作完整成功。
- 短页进入阅读后无需触发滑动也会检查接续。没有后续依据时显示“暂未识别后续”，可重新检测；正文按去除标签和空白后的文本判重。
- 声明式书源的 `ruleToc.nextTocUrl` / `ruleChapterUrlNext` 支持分页目录；即使正文规则留空，也使用 `ruleContent.nextContentUrl` / `ruleContentUrlNext`。

技术来源、站点实测限制和复现方式见 [NAVIGATION.md](NAVIGATION.md)。没有新增书架或正文界面设计。

## 使用

在小说网页中，通过 Firefox 的扩展菜单打开“觅览 · 书架与阅读器”。首先进入专门的书架页面，底部展示刚捕获的网页，可以“阅读”或“入架”。以后直接打开这个书架标签页即可继续阅读。

- **本地书籍**：右上角 `＋` → 本地书籍，最多同时选择 9 个 TXT／EPUB，或单独选择一个 ZIP。ZIP 会递归查找文件夹中的全部 TXT／EPUB，不递归解压 ZIP 中的 ZIP。单文件／单层解压上限 100 MB，超限或损坏会提示。TXT 支持 UTF-8、GB18030，识别章节标题；EPUB 按 spine 顺序导入文字章节和封面。
- **网页阅读**：入架仅缓存当前已读页面，不自动下载全书。靠近页面末尾／分页模式最后两屏时自动接续。第一次可在阅读末尾点击“加载下一章”，或点击正文 → 设置 → 更多设置 → “允许网站访问，开启连续阅读”，由 Firefox 询问该网站访问权限。优先识别“下一页”，其次“下一章”，确认末尾时停止，暂未识别到后续时可以重试；循环链接、重复正文和网络失败会显示原因。
- **动态章节**：静态提取不到正文时，临时打开非活动标签页，等待网页渲染后提取，并关闭扩展创建的标签页。不会跳转或关闭用户的原网页。仍需登录或验证码时，应回到原网站正常完成访问。
- **书源搜索**：`＋` → 书源搜索，导入 JSON 后可搜索、查看详情／全书目录、试读、加入书架。查看搜索结果不会创建藏书；明确“加入书架”才持久保存，阅读时按章缓存。
- **书籍管理**：长按书本（桌面右键）可以继续读、改名、更换封面、下载全书、暂停下载、清除网页正文缓存或移出书架。移除／清缓存会询问确认。本地导入的书不提供清缓存，避免只剩书名而丢失正文。
- **离线与下载**：已缓存章节、本地 TXT／EPUB 可离线读；全书下载优先复用缓存，按目录和同章分页抓取，单次最多 2000 页，至少间隔 700 ms。逐页持久保存断点；关闭浏览器、网络失败或手动暂停后，可点“继续下载”从未完成处接着下载。下载完成是“缓存到扩展”，不是导出 TXT／EPUB 文件。

## 书架与排版

书架以 `MainActivity.kt`、`CloudShelfView.kt`、`HemisphereSkyView.kt` 为依据，图标从 APK VectorDrawable 转换，100 个星座图案使用同一份数据。CSS 像素对应 Android dp；相机、阻尼、球面环带与碰撞计算在 `native-geometry.js` 中移植。

- **简约**：居中卡片、底部收纳槽、两旁倾斜卡片；按钮点按／长按连续切换，滑动切换，点非当前卡片先居中，再点阅读。
- **古朴**：木柜两层 4＋3 本、带边框的竖排书脊、案台与文房四宝，左右翻架。
- **收藏馆**：一本书一个玻璃展柜，真实四角透视投影；yaw 每次 90°，区间 `[0, (N−1)×90°]`，两端弹性阻尼，天顶光和邻墙侧光。
- **云端**：每组 7 本分别浮在云上，白日 → 黄昏 → 夜晚 → 黎明反复循环；第 5 架为白日，数量随书籍增加。
- **星海**：先点星座放大，再点星点展开书卡；拖动环视半球。初始 7 组、每组 7 本，满额后增加。星座球面范围始终在仰角 30°～70°；填满后闪烁并缓慢无规则漂移，用球面距离检查避免重叠。超过 100 组复用图案。
- **搜索**：右上半透明图标打开书名搜索；匹配整词、分词、按顺序出现的关联字。选中后使用对应书架的相机／卡片／云朵／星图定位动画。

阅读页按 `activity_reader.xml`、`view_settings.xml`、`ThemeSpec.kt` 和 `ScrollReaderView.kt` 重建：

- 默认隐藏菜单；点击正文开关 46px 顶栏与底部菜单，34px 信息条显示时钟、进度。浏览器提供电池接口时才显示真实电量。
- 底部“目录／夜间／设置”，设置为原版四行卡片。字号标签 42～86，按原版 `×0.295` 映射实际字高，默认 62；原版九套颜色、字体、行距、段距、页边距。
- 300px 左侧目录抽屉、顺逆排序、章节名／序号搜索、当前章定位、缓存标记；长目录只渲染可见部分。书签与摘录支持编辑想法、跨章定位和高亮；正文查找仍支持本地书全文／在线书已缓存章节。
- 上下滚动、左右分页、反向分页；可选择点两侧翻页，默认关闭。换字体／间距／模式保存可见字符锚点。
- 自动阅读浮条支持暂停、加减速和关闭；下一页优先于下一章，持续缓存与接续。
- 本地字体导入；阅读主题 ZIP 支持 `theme.json`／`skin.json`／`manifest.json` 中的原版颜色、渐变与背景图字段。复杂主题中的控件图片、主题字体和自定义书架皮肤尚未移植。

使用 `100dvh` 与安全区适配浏览器可用区域。Firefox 外部地址栏、系统通知栏和操作栏不由扩展绘制；音量键、系统亮度等原生能力不能照搬。常亮仅在浏览器提供 Wake Lock 时可用。原版 APK 与桌面 Firefox 的同尺寸对照见 [UI 对照说明](UI_PARITY.md)；不同系统字体和文字栅格化仍有差异，不声明逐像素相同。

## 书源格式与兼容边界

支持单个书源对象、对象数组，或 `{ "sources": [...] }`。3.2 的完整接口及兼容表见 [SOURCE_API.md](SOURCE_API.md)，Android / MCP 旧格式见 [书源规范](../docs/source-format.md)。扩展支持：

- CSS、XPath，`@text`、`@html`、属性、`id.`／`class.`／`tag.` 简写；`&&` 合并、`||` 备用、`%%` 交错、正则替换及索引。
- `json:字段.子字段`、`$.字段`、数组下标、`[*]`。
- `template:/path/{providerId}/{novelId}`、`{bookUrl}` 和 JSON 项目字段。
- `regex:表达式##捕获组`，对规则和输入设有长度限制；复杂嵌套重复／反向引用规则会要求简化。
- GET／表单与 JSON POST 搜索、逐请求选项、普通请求头、`searchKey`、`searchPage`、`searchPageOffset`。
- 原项目的扁平字段，以及常用 `ruleSearch`／`ruleBookInfo`／`ruleToc`／`ruleContent` 分组字段。

空规则会使用通用标题、链接、常见目录容器或 Readability 正文提取。**不是完整 Legado／漫画源脚本运行时**：不执行 `@js:`、解密／登录脚本；受限的自定义 Cookie／Referer 等头明确报错。支持 Firefox 的 User-Agent，浏览器会话 Cookie 按权限正常使用。非 UTF-8 中文搜索词编码暂不支持；正文图片和 EPUB 插图暂不进入文字阅读页。

随包包含既有四站书源配置。ESJ、Novelia 的既有验证记录和哔哩轻小说、Novalpie 默认停用原因见 [站点报告](../docs/source-sites-test.md)。这些历史站点记录不应当作本版在安卓浏览器上的实测结果。本版通过本地确定性网站验证 CSS／JSON 搜索、目录、阅读和下载流程。

## 安装与更新

`dist/findreader-firefox-3.3.0-unsigned.zip` 是 **未签名构建包**，不是可直接装入安卓 Firefox 正式版的已签名 XPI。沿用 1.0 的扩展 ID，签名并更新同一扩展时保留浏览器本地数据；卸载扩展会删除其存储。

1. 向 [Mozilla 开发者中心](https://addons.mozilla.org/developers/)提交 ZIP，可选择“自行分发 / unlisted”。
2. 获取 Mozilla 签名的 `.xpi`。
3. 安卓 Firefox 设置 → 关于 Firefox，连续点击 Firefox 图标五次，回到设置 → 从文件安装扩展，选择签名 XPI。

签名需要所有者的 Mozilla 账户，本项目没有代为提交。参考 [Mozilla 签名说明](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/)和 [自行分发安装说明](https://extensionworkshop.com/documentation/publish/install-self-distributed/)。

桌面调试：`about:debugging#/runtime/this-firefox` → 临时载入附加组件 → `src/manifest.json`。Android 调试见 [Mozilla Android 开发文档](https://extensionworkshop.com/documentation/develop/developing-extensions-for-firefox-for-android/)。

## 开发与验证

```powershell
cd firefox-reader
npm ci
npm run build
```

真实浏览器集成测试：先在一个终端运行 `node scripts/preview.cjs`，再在另一个终端运行 `python scripts/firefox-smoke.py` 和 `python scripts/native-ui-smoke.py`。需要 Firefox、Python Selenium／Geckodriver；使用独立临时配置，不操作用户日常浏览器。测试服务器提供本地原创章节，**不模拟 browser API**。测试结果和截图在 `output/playwright/`。详情见 [VALIDATION.md](VALIDATION.md)。

`npm run vendor` 从锁定版本复制 Readability、DOMPurify、fflate 和许可，并生成自包含网页提取函数。生成文件不要手改。`web-ext lint` 保留 5 条第三方库 HTML 操作警告；项目自身同类警告会使校验失败。无远程脚本和代码混淆，源码随包附带。

## 数据与权限

书架、章节正文、封面和进度存储在扩展 IndexedDB；偏好和书源在 `storage.local`；未入架网页在 `storage.session`，当前网页捕获最多保留 20 份，关闭对应阅读标签页时清理。不会自动把搜索结果写进书架，没有遥测、云同步或开发者服务器。

初始权限为 `activeTab`、`scripting`、`storage`；联网读取时通过用户点击请求具体站点访问权限。Firefox 的主机匹配不含端口号，见 [MDN 匹配模式](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Match_patterns)。请求使用浏览器现有会话，扩展不枚举 Cookie；阅读页不载入原站追踪图片。DOMPurify 清理显示正文，CSP 禁止远程代码。已授权站点仍按正常访问限制处理，不绕过登录或付费限制。
