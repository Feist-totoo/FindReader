# 3.3 阅读体验验证 · 2026-11-21

64 项自动化测试通过，新增 12 项覆盖本书排版、万章目录、摘录重定位、书签持久化、相同文件重新导入、缓存清理竞态与旧缓存兼容、下载失败／暂停／重启恢复和循环检测。`npm run build` 完成，web-ext 校验 0 错误、0 第一方警告，保留 5 条第三方 DOM 解析警告。

Firefox 151.0.1 真实加载扩展，以下 38 项流程检查全部通过：

- `reading-upgrade-smoke.py`：9 项。实际文件导入千章 TXT 与另一独立书籍；本书字号隔离、重新打开与开关保留；共享自动接章设置；目录搜索、逆序序号、过滤后返回当前章及最多 80 行渲染；真实 Range 选择摘录、保存／重开／编辑／删除；跨章定位和 CSS Highlight；水平分页书签定位与无溢出。
- `source-api-smoke.py`：8 项。书源导入、真实权限与 POST／请求头、搜索分页、XPath 目录、多页正文合并、显式入架与按章缓存、GBK、目录刷新和自动接章。
- `firefox-smoke.py`：16 项。原有五种书架、本地／ZIP 导入、网页捕获、动态接续、进度恢复、下载全书等。
- `native-ui-smoke.py`：5 项。展柜拖动阻尼与 90° 转向、简约长按、星图交互、正文锚点保持、原版阅读控件尺寸、目录／查找／自动阅读以及 320px 设置面板。

原始报告分别见 `output/playwright/reading-upgrade-smoke.json`、`source-api-validation-3.3.0.json`、`firefox-smoke.json`、`native-ui-checks.json`；发布报告见 `dist/validation-3.3.0.json`。源码包附带这些报告及阅读改进截图。参考版本与功能边界见 [WENKU8_IMPROVEMENTS.md](WENKU8_IMPROVEMENTS.md)。

测试使用独立桌面 Firefox 临时配置与本地原创样本。下载“重启恢复”由使用同一数据库的新管理器实例回归验证，不冒称完成手机系统强制回收测试。尚未完成 Firefox Android 真机、浏览器地址栏伸缩、触屏文字选择或签名安装验收；本次未重新判定外站可用性，未修改 Kotlin APK。

# 3.2 书源接口验证 · 2026-11-19

52 项自动化测试通过，新增 13 项书源接口回归；Firefox 151.0.1 实际加载扩展的 8 项书源流程检查通过，见 `output/playwright/source-api-validation-3.2.0.json`。原有 16 项集成检查也全部通过，包括五种书架、导入、阅读排版、下载与动态接续，见 `output/playwright/firefox-smoke.json`。覆盖导入合并、权限、真实 POST／请求头、搜索分页、XPath 目录、多页正文、按章缓存、自动下一章和 GBK 响应。

3.2.0 构建及 web-ext 校验通过：0 错误、0 第一方警告，保留 5 条第三方 DOM 解析警告。参考版本及兼容边界见 [SOURCE_API.md](SOURCE_API.md)。本次没有重新判定外站可用性，没有完成安卓真机或签名安装验证。

# 3.1 验证增补 · 2026-11-04

39 项自动化测试通过；Firefox 151.0.1 原有 16 项集成检查通过，新增接续专项检查见 `output/playwright/navigation-validation-3.1.0.json`。构建与 web-ext 校验通过（0 错误、0 第一方警告，5 条原有第三方警告）。

指定两站的网络/验证阻碍尚未解除，不计作真站成功；详细证据、技术来源和支持边界见 [NAVIGATION.md](NAVIGATION.md)。发布记录见 `dist/validation-3.1.0.json`。以下保留 3.0 界面移植时的验证记录。

# 3.0 验证记录 · 2026-11-03

## 实测范围

Windows Firefox 151.0.1 + Selenium/Geckodriver，独立临时配置，真实加载扩展并操作 Firefox 权限弹窗；无模拟 browser API。390、320 CSS 像素视口均断言实际 innerWidth。

另启动只读 Pixel 8 Android 模拟器（不保存快照），安装当前项目 debug APK，导入专用原创样本，采集五种原版书架与阅读／设置截图。同一组书名与 ID、390×713 内容视口用于 Firefox 对照。APK 截图不等于 Firefox Android 扩展安装验证：尚未完成安卓真机安装与浏览器地址栏收缩的实机验收。

## 检查

`npm test`：25 项。已有 19 项提取、消毒、导入、存储、书源、导航等逻辑测试；新增原版相机四角投影、侧墙裁切与侧光、两端阻尼逆变换、CSS 投影矩阵、100 星座图案一致性、球面漂移边界与防重叠、书架模糊搜索。漂移模拟 7／8／100 组各 120 秒。

`npm run lint`：0 错误；保留 5 条第三方库 HTML 解析警告。项目代码新增同类警告会使校验失败。

`python scripts/firefox-smoke.py`：实际网页捕获与入架、权限授予、下一页→下一章自动接续、末尾与循环停止、重开恢复、夜间与分页、五种书架、本地 TXT 接章、JSON 书源搜索／详情／加入书架、全书下载含分页、动态章节后台临时页自动清理、ZIP 内 49 TXT＋嵌套 EPUB、云端第 5 架白日／第 6 架黄昏、星海容量增长、窄屏无横向溢出。

`python scripts/native-ui-smoke.py`：原版 UI 尺寸与截图、真实鼠标指针模拟滑动和长按、展柜起点阻尼回弹及 90° 转向、简约长按连切、星图→星座→书卡、点击开关菜单、46px 顶栏／34px 信息条／46px 设置行、默认字号 62、间距调整、夜间恢复之前主题、300px 目录、关键词连续查找、自动阅读浮条、字号变化保留可见字符位置、320px 设置面板、重开偏好持久化。

原始机器报告：`output/playwright/firefox-smoke.json`、`output/playwright/native-ui-checks.json`。发布归档另附 `dist/validation-3.0.0.json`。

## 限制

没有声称已测试安卓签名安装、所有小说网站或原版自定义书架皮肤。阅读主题 ZIP 仅支持已说明的字段。系统通知栏、音量键、电池、屏幕常亮等以浏览器公开接口为边界。界面源码与截图对照见 UI_PARITY.md。
