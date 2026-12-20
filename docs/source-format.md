# 觅览书源格式 v1

Firefox 插件 3.2 的独立兼容接口见 [SOURCE_API.md](../firefox-reader/SOURCE_API.md)，包括新增 XPath、请求描述和四阶段接口。本文仍描述 Android / Python MCP 的规则范围。

本规范对应 `SourceEngine.kt` 与 `tools/source-mcp/server.py` 的共同声明式规则子集。漫画示例中的字段名可以保留，但这不是完整 Legado/Ciallo JavaScript 引擎；不执行 `@js:`、`<js>`、`javascript:`、正文解码脚本或网站脚本。遇到不支持的规则应明确失败，不能静默当作抓取成功。

## 文件和身份

UTF-8 JSON 支持单个对象、对象数组或 `{"sources": [...]}`。一次最多 500 个源、2 MiB。建议输出对象数组。`bookSourceName` 与绝对 HTTP(S) `bookSourceUrl` 必填，`enable` 为布尔值。未验证或受阻的来源使用 `enable: false`。同一来源以 base URL 标识，重新导入同一 URL 可更新规则。`bookSourceGroup`、`sourceRemark`、`validation` 是分组/说明/验证记录；HTTP 200 或语法有效均不等于源可用。

```json
[
  {
    "bookSourceName": "示例站",
    "bookSourceUrl": "https://example.com",
    "bookSourceGroup": "小说",
    "enable": false,
    "ruleSearchUrl": "/search?q=searchKey&page=searchPage",
    "ruleSearchList": "article.book",
    "ruleSearchName": "h3@text",
    "ruleSearchNoteUrl": "a@href",
    "ruleBookName": "h1@text",
    "ruleChapterList": "#chapters a",
    "ruleChapterName": "text",
    "ruleChapterUrl": "a@href",
    "ruleBookContent": "#content@html",
    "validation": {"status": "draft"}
  }
]
```

以上仅为格式示例，不是可联网阅读的站点。

## 请求

`ruleSearchUrl` 支持绝对/相对 URL，`searchKey`、`{{key}}`、`{keyword}` 被替换为编码后的关键词，`searchPage`、`{{page}}`、`{page}` 替换为页码。用户页码从 1 开始，`searchPageOffset: -1` 可适配从 0 开始的 API。搜索地址留空时不能搜索，不猜测接口。

`searchMethod` 为 GET（默认）或 POST。`searchBody` 支持同样占位符，`charset` 默认 UTF-8。也兼容 `searchUrl` 的 `URL,{"method":"POST","body":"q=searchKey"}` 写法；建议新源使用分开的字段。`headers` 为源级请求头对象；`httpUserAgent` 可覆盖 UA；`bookDelayTime` 以毫秒计，范围限制 0–10,000。JSON POST 配置 `headers: {"Content-Type":"application/json"}`。`bookSingleThread` 可保留，当前抓取按顺序执行，不提供并发参数。

所有提取出的相对链接以当前响应页面 URL 解析。协议仅允许 HTTP/HTTPS。详情与目录请求均使用 GET。登录 URL 可作为说明保留，自动登录与会话续期暂未实现。

## 规则语法

| 语法 | 含义与示例 |
| --- | --- |
| `CSS@text` | 文本，包括原有换行；`h1@text` |
| `CSS@html` | 元素内部 HTML；`#content@html`，正文阶段移除脚本、样式和常见广告容器 |
| `CSS@属性` | `a@href`、`img@data-src`、`meta[property=og:image]@content`；也支持 `@attr(href)`、`@attr:href` |
| `@text` / `text` | 当前节点的所有正文文本；列表字段中常用于章节名 |
| `href` / `@href` | 当前片段首个元素的属性，适用于列表规则本身已选中 a |
| `@ownText` | 仅元素直接文本，不含子节点 |
| `id.list@a` / `class.book@h3` | 旧式选择器链，对应 `#list a` / `.book h3` |
| `selectorA&&selectorB` | 列表规则合并、去重，按每组的 DOM 顺序输出 |
| `ruleA|ruleB` 或 `ruleA||ruleB` | CSS 字段提取首个非空结果；括号、属性和引号内的分隔符不会被拆分 |
| `regex:pattern##group` | DOTALL 正则，group 默认 0（整个匹配）；`regex:<h1>(.*?)</h1>##1`。列表取所有匹配，字段取第一个 |
| `json:$.items` | JSON 点路径，终点数组展开为多个节点；也接受 `$.items` |
| `json:items[0].title` / `json:items[*].title` | 数字索引、数组/对象 wildcard；支持 `json:$['items'][0]`，不支持完整 JSONPath 过滤表达式 |
| `json:a|json:b` | 首个非空 JSON 路径；普通字段取首项，正文规则把全部段落用空行连接 |
| `template:/api/book/{providerId}/{novelId}` | 从当前 JSON 节点插值，值以 UTF-8 URL 编码，不执行代码 |
| `template:{bookUrl}/chapter/{chapterId}` | `bookUrl` 是当前书籍详情 URL，`*Url` 字段不再次编码；缺失字段返回空，允许跳过只有卷名的节点 |

CSS 字段选中多个元素时，text 用换行连接，HTML/属性直接连接；链接字段应尽量选中唯一元素，避免拼出多个地址。CSS 解析由 Android 的 jsoup 与工作台 BeautifulSoup/soupsieve 实现，建议使用两端共同支持的标准选择器（标签、类、ID、属性、后代、子元素）；避免 jsoup 专属伪类。

`@Header:{...}` 旧后缀会被剥除但不执行，工作台给出警告。请用源级 `headers`。正则不是跨 Python/Java 的完整等价语言，避免依赖引擎专属特性。

## 字段和空值默认

规则可省略或设为空字符串。默认仅做保守的常见结构提取；未找到必需结果会报告失败，不生成虚构书名、目录或正文。

| 阶段字段 | 空值默认 |
| --- | --- |
| `ruleSearchUrl` | 无默认，明确不能搜索 |
| `ruleSearchList` | `article, .bookbox, .book, .novel-item, .search-result` |
| `ruleSearchName` | `h3@text|h2@text|a@text` |
| `ruleSearchNoteUrl` | `a@href` |
| `ruleSearchAuthor` | `.author@text` |
| `ruleSearchCoverUrl` | `img@data-src|img@src` |
| `ruleBookName` | `h1@text`；应用可保留搜索标题，工作台详情测试要求提取非空以暴露规则遗漏 |
| `ruleBookAuthor` | `.author@text|meta[property=og:novel:author]@content` |
| `ruleIntroduce` | `.description@text|#intro@text|meta[name=description]@content` |
| `ruleCoverUrl` | `meta[property=og:image]@content` |
| `ruleTocUrl` | 详情页即目录页 |
| `ruleChapterList` | `#list a, #chapters a, .chapter-list a, .chapters a, #chapterList a` |
| `ruleChapterName` | `text` |
| `ruleChapterUrl` | `a@href`，再尝试当前节点 href |
| `ruleChapterUrlNext` | 无下一页，不猜测分页 |
| `ruleBookContent` | `#content@html|#chaptercontent@html|.chapter-content@html|article@html` |
| `ruleContentUrlNext` | 无下一页，不自动进入下一章 |

列表缺少名称或有效地址的节点会跳过，书籍/章节按 URL 去重。目录分页和正文分页应指向同一目录/章节的下一页；不能把“下一章”当作“下一页”。应用设硬上限，工作台默认只探测 3 页，遇到还有未测分页返回 partial。

`ruleFindUrl`、`ruleSearchUrlNext`、`ruleBookKind`、`ruleSearchKind`、`ruleBookLastChapter`、`ruleSearchLastChapter`、章节父子 ID、weight 等可保留为兼容元数据，当前页面不依赖这些字段。发现分类入口、搜索分页自动遍历、动态 ruleContentUrl 与 ruleBookContentDecoder 暂未实现；非空解码/动态正文 URL 规则不会被工作台当作兼容来源通过。

兼容别名：`name/baseUrl/searchUrl/enabled`；Legado 基础嵌套 `ruleSearch`、`ruleBookInfo`、`ruleToc`、`ruleContent`；Ciallo 风格 `htmlSearch`、`htmlChapters`、`htmlContent`。已有平铺字段优先，嵌套字段补齐空值。具体映射以工作台 `validate_sources` 返回的 `normalized` 和 Android `SourceStore.normalize` 为准。

## 验证与用户流程

建议 `validation` 记录 `status`（draft / blocked / partial / passed）、`checkedAt`、逐阶段 URL/HTTP/内容 hash/匹配数量以及错误。不要仅凭首页可访问启用来源。工作台 `test_source` 只验证一个查询、首本书、第一章；因未测分页、跳过搜索而 partial 的源必须说明限制。请求失败不应伪造离线内容以通过测试。

搜索结果、详情和试读不自动加入书架。用户点击“加入书架”后才创建本地书架记录，章节按阅读需要缓存；整本下载必须由用户主动操作。来源规则及 MCP 测试不触发整本下载。只使用网站公开提供的内容和接口，不绕过验证码、登录或付费限制。
