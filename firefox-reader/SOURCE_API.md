# Firefox 书源接口 3.2

2026-11-19。参考 [Aminark/legado-ios](https://github.com/Aminark/legado-ios/tree/5f033e4d00ff0ac7055aec7020c536ab800c8cbc) 的规则分组、请求描述与解析模式：

- [BookSourceRules](https://github.com/Aminark/legado-ios/blob/5f033e4d00ff0ac7055aec7020c536ab800c8cbc/Sources/LegadoCore/Domain/BookSourceRules.swift)
- [LegadoURLBuilder](https://github.com/Aminark/legado-ios/blob/5f033e4d00ff0ac7055aec7020c536ab800c8cbc/Sources/LegadoCore/Networking/LegadoURLBuilder.swift)
- [RuleExpression](https://github.com/Aminark/legado-ios/blob/5f033e4d00ff0ac7055aec7020c536ab800c8cbc/Sources/LegadoCore/RuleEngine/RuleExpression.swift)

这是在扩展中独立实现的 JavaScript 适配层，没有移植上游 Swift / JavaScriptCore 运行时，不声明完整 Legado 兼容。**Android APK 与 Python MCP 引擎本次没有修改**，新增语法的适用范围是 Firefox 插件。

## 使用与存储

书架 `＋ → 书源搜索 → 导入 JSON`，选择导入的书源后搜索。导入按地址更新同源配置，保留其他书源；有效条目可导入，错误逐项显示。支持单个对象、数组、`{"sources": [...]}`，每次最多 500 条、2 MB。`enabled/enable=false` 的来源不能搜索。

搜索带页码模板时显示“更多结果”，空页或全是重复结果时停止。详情读取完整目录，不下载正文；明确加入书架才保存书籍。阅读按章缓存，下载全书仍是独立操作。

完整示例：[tests/fixtures/legado-source.json](tests/fixtures/legado-source.json)。运行 `node scripts/preview.cjs` 后可使用本机测试服务；示例不是外部网络书源。

## 四阶段接口

加载顺序：`source-format.js → source-rules.js → source-engine.js`。通用导航／正文兜底还需 `navigation.js`、`extractor-function.js`。

```js
const api = ReaderSource.create(sourceJSON, fetchPage);
const result = await api.search("书名", 1); // { books, page, hasMore }
const info = await api.getBookInfo(result.books[0]);
const chapters = await api.getChapterList(info);
const article = await api.getChapterContent(chapters[0].url, { ...info, chapters });
```

`fetchPage(url, options)` 返回 `{url, html}`；`url` 为最终响应地址。`options` 包含 `method/headers/body/credentials/charset`。`charset` 给适配器解码用，调用 Fetch 前应移除。扩展的实现检查站点权限、HTTP 状态、20 秒超时和 4 MB 响应限制；无显式 charset 时从 HTTP / HTML 元数据识别编码。

| 层 | 接口 | 作用 |
| --- | --- | --- |
| 格式 | `ReaderSourceFormat.normalize/importJSON/diagnostics` | 旧新字段归一、合并导入、兼容提示 |
| 请求 | `ReaderSourceFormat.prepare/link` | URL 模板、请求选项、请求头、请求体 |
| 规则 | `ReaderSourceRules.select/values` | DOM / JSON 单值和多值提取 |
| 流程 | `ReaderSource.create` | 四阶段实例，无存储副作用 |
| 原接口 | `ReaderSource.search/detail/chapter` | 原书架与阅读器继续使用 |
| 后台消息 | `searchSourcePage/sourceInfo/sourceToc/sourceChapter` | 扩展权限和网络入口 |

详情返回 `bookTitle/byline/description/cover/kind/lastChapter/wordCount/bookUrl/bookRequest/tocUrl/tocRequest/sourceConfig`；目录章节为 `{title,url,request,isVip,isPay}`。`request` 保留 URL 后的 JSON 选项，`url` 保持有效 HTTP 链接。入架保存和目录刷新保留这些参数。

## 已实现

- `bookSourceName/bookSourceUrl/enabled/header/searchUrl`；`ruleSearch/ruleBookInfo/ruleToc/ruleContent` 支持对象或 JSON 字符串；未知字段保留。旧扁平字段非空时优先，嵌套组补齐空值。书籍元数据和声明式 `ruleBookInfo.init` 根节点选择已接入。
- `URL,{"method":"POST","body":"q={{key}}&page={{page}}","headers":{...}}`，GET / POST / HEAD；全局 `header` JSON 字符串或 `headers` 对象，逐请求覆盖，头名称忽略大小写。JSON 请求体替换后序列化，关键词中的引号不会破坏 JSON。
- `{{key}}/{{page}}/searchKey/searchPage/{keyword}/{page}` 和 `searchPageOffset`。URL、表单值按 UTF-8 编码；响应支持 TextDecoder 的 GBK/GB18030 等编码。非 UTF-8 中文搜索词编码暂不支持，会明确报错。
- CSS、`@css:`、`@@`；`id./class./tag.`、`children`；`@text/@html/@all/@ownText/@textNodes/@属性`；链式列表；`.0`、`.-1`、`!0`、`[0,2]`、`[1:3]` 等索引。CSS 属性内部的 `@`、`|` 不会被错误拆分。
- `@xpath:`、`//`、`./`：浏览器 XPath，支持元素、属性、文本和标量。
- `@json:/json:/$.`：字段、引号字段、数组下标、负索引、通配符、切片。暂不支持过滤表达式、递归路径和脚本求值。
- `||` 备用、`&&` 合并、`%%` 交错，保留旧 `|` 备用；`规则##正则##替换##` 末段存在时只替换首次。兼容旧 `regex:表达式##捕获组` 和 `template:/path/{字段}` / `{bookUrl}`。正则有长度、复杂度检查，不是完整 Java 正则实现。
- `ruleToc.nextTocUrl` 多分页链接、请求去重、章节去重、`-chapterList` 倒序、`isVolume` 分卷标题过滤、`isVip/isPay` 标记。任何目录分页没有章节或请求失败都会报错，不将部分目录当作完整结果。最多 100 页 / 10000 章。
- 明确 `ruleContent.nextContentUrl` 且已知所属章节时合并同章分页，遇到目录中的下一章即停止。没有完整目录时保留逐页加载。循环、重复、回跳和上限触发错误；单章最多 100 页 / 16M 字符。正文标题与 `replaceRegex` 净化已接入；普通网页继续使用原有懒加载导航。
- `bookDelayTime`（0～10000 ms）与 `bookSingleThread` 对同源请求排队；不自动重试 POST。

## 边界

不执行 `@js:`、`<js>`、`java.*`、`jsLib`、`@get/@put`、WebView 注入、解密／资源截获或登录脚本。常见脚本／WebView／代理请求选项会报错；其他未知元数据保留。发现页、书源编辑器、换源聚合、链接式搜索分页、完整 JavaScript 运行时不在此次范围。脚本规则导入时有提示，执行错误包含书源、阶段和字段。

支持普通请求头与 Firefox 的 User-Agent；自定义 `Cookie/Referer/Origin/Host` 等受限头明确报错，Cookie 会话交给浏览器管理，`enabledCookieJar=false` 使用 `omit`。参见 [MDN 请求头限制](https://developer.mozilla.org/en-US/docs/Glossary/Forbidden_request_header)。不绕过网站登录、验证码或付费限制。

## 验证

`npm test`：52 项通过，新增 13 项接口回归。`python scripts/source-api-smoke.py`：Firefox 151.0.1 真实安装临时扩展，8 项检查通过，覆盖权限弹窗、文件导入、POST／请求头、搜索翻页、XPath 目录、入架不下载、GBK 解码、多页正文和自动下一章。

记录：`output/playwright/source-api-validation-3.2.0.json`。测试使用原创 localhost 夹具，不代表所有网站成功。尚未完成 Firefox 安卓真机验收；测试包未做 AMO 签名。
