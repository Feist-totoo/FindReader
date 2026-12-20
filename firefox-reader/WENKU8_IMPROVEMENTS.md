# 3.3 阅读体验改进

参考 [mikufoxxx/Wenku8_Flutter](https://github.com/mikufoxxx/Wenku8_Flutter)，核对版本为 `ebcd7f1891b54a92fc045c372974d70ec829f10a`。上游 README 说明公开仓库只是部分源码快照，不能单独构建完整应用。本次依据公开模块中的设计思路，以当前扩展的 JavaScript、IndexedDB 和浏览器 DOM 独立实现；没有复制 Dart 源码或引入 Flutter 运行时。

## 已接入

| 参考模块 | 觅览 3.3 实现 | 使用入口 |
| --- | --- | --- |
| [reader_book_style.dart](https://github.com/mikufoxxx/Wenku8_Flutter/blob/ebcd7f1891b54a92fc045c372974d70ec829f10a/lib/reader_book_style.dart) | 字号、行距、段距、页边距、字体、主题与翻页模式可按书保存；关闭后回到全局排版，重新打开保留本书配置。自动接章、点按翻页等操作偏好仍全局共享。 | 阅读 → 设置 → 更多设置 → 本书独立排版 |
| [reader_bookmark_excerpt.dart](https://github.com/mikufoxxx/Wenku8_Flutter/blob/ebcd7f1891b54a92fc045c372974d70ec829f10a/lib/reader_bookmark_excerpt.dart) | 书签保存章节、字符位置、摘录和想法，可编辑、删除、跨章跳回并高亮；重排按字符锚点定位，段落移动时优先重新匹配摘录。 | 阅读顶栏 ☆；目录 → 书签 |
| [reader_catalogue.dart](https://github.com/mikufoxxx/Wenku8_Flutter/blob/ebcd7f1891b54a92fc045c372974d70ec829f10a/lib/reader_catalogue.dart) | 目录按名称／序号搜索、正逆序切换、“当前”定位与缓存标记；滚动时仅生成可见章节附近的按钮，最多 80 行。 | 阅读 → 目录 |
| [offline_cache.dart](https://github.com/mikufoxxx/Wenku8_Flutter/blob/ebcd7f1891b54a92fc045c372974d70ec829f10a/lib/offline_cache.dart) | 每页保存下载断点、计数及循环检测依据；中断后手动继续，无需再逐页走过已完成部分。清缓存更新版本标识，旧请求和旧页面的回写会被拒绝。 | 书架长按书本 → 下载全书／继续下载 |

## 行为细节

- 只有加入书架的书能持久保存书签和独立排版。未入架的预览不会被自动加入书架。
- 选中同一段落中的文字后点 ☆ 会保存选中的摘录；未选择文字时保存当前阅读位置和附近文字。摘录最多 2000 字符，想法最多 1000 字符，每书最多 500 条；暂不做跨段落批注或常驻划线。
- 书签定位支持上下滚动和左右分页。章节文本发生变化、无法匹配摘录时，会回到保存的位置并提示。原站章节失效时仍需可访问的页面或缓存。
- 纯数字目录查询表示目录中的第几条，正逆序不会改变这个编号；其他查询匹配标题和已有卷名。没有从未提供卷结构的站点虚构分卷。
- 下载暂停会等待当前请求结束并保存断点。浏览器关闭／回收后，下一次启动标记为“已暂停”，由用户点“继续下载”；不会静默联网恢复。单次仍最多处理 2000 页，每页间隔至少 700 ms。
- 清网页正文缓存保留书籍信息、阅读进度、书签和本书排版；移出书架会删除整本书及这些数据。相同本地文件再次导入会保留已有进度、书签和排版。
- 旧数据库无需清空或升级版本。旧书默认沿用全局排版，旧缓存读取时补齐版本标识；同扩展 ID 正常升级可保留数据。

## 实现与验证入口

`reading-tools.js` 处理独立排版、目录过滤和摘录重定位；`catalogue-view.js` 处理目录窗口渲染；`bookmarks.js` 接入原版阅读页；`downloads.js` 管理下载断点；`library-store.js` 持久保存并检查缓存版本。

运行 `npm run build` 执行全部自动化测试及扩展校验。新增 `tests/reading-upgrade.test.cjs` 覆盖排版隔离、万章目录、摘录重定位、持久化、重新导入、旧缓存迁移、清理竞态、下载暂停／失败／重启与循环防护。

启动 `node scripts/preview.cjs` 后运行 `python scripts/reading-upgrade-smoke.py`，在真实桌面 Firefox 的独立临时配置里导入千章 TXT，操作书签与设置，并检查滚动／分页跳转。结果见 [VALIDATION.md](VALIDATION.md)。本次仅更新 Firefox 扩展，未修改 Android APK，也未接入 Wenku8 账户、网络接口或上游未公开功能。
