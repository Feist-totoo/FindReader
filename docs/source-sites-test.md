# 四站书源实测记录

站点探测日期：2026-10-30。结果仅覆盖样例查询、样书及章节，不表示全站内容均兼容。

| 请求站点 | 实际使用地址 | 结果 | 默认状态 |
| --- | --- | --- | --- |
| esjzone.one | https://esjzone.one | 原创区关键词“王牌”搜索 3 本，样书目录 38 章，首章约 3293 字；搜索、详情、目录、正文均返回有效内容 | 启用 |
| novelia.cc | https://n.novelia.cc/api/novel | 主域 TLS 失败；参考 Ciallo 已有公开 API 入口，关键词“春”搜索、详情、15 章目录、首章 199 段中文通过 | 启用 |
| bilinovel.com | https://www.bilinovel.net | .com 重定向 .net；详情、公开目录和正文前两分页有效；真实搜索表单 GET/POST 返回 HTTP 200 空内容 | 停用，待修复搜索 |
| novalpie.cc | https://novalpie.cc/api | 首页可达，匿名搜索返回 HTTP 401“未登录”；没有继续访问受限正文 | 停用，需登录支持 |

原始请求、状态及数量见 `tools/source-mcp/evidence/live-20261030.json` 和 `stage-two.json`，解析样本也在该目录。配置为 `sources/esjzone.json`、`novelia.json`、`bilinovel.json`、`novalpie.json`，Android 预置合集为 `app/src/main/assets/book-sources.json`。MCP `test_source` 可用于重新验证；传入 book_url 跳过搜索时，只能标为部分通过。

2026-11-03 工程复核：Android JVM 测试 27 项通过，debug APK 构建成功；MCP 固定样本及 stdio 协议测试 22 项通过。此复核不是四站再次联网验证，也不是 Android 真机验收。

后续用户选择 Firefox 安卓扩展作为网页阅读模式交付方式。扩展位于 `firefox-reader/`，提取用户当前已加载的网页；不会调用这些 JSON 书源，也不会替代站点的登录流程。
