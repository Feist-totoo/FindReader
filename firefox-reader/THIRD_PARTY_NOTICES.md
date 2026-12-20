# 第三方组件

- Mozilla Readability 0.6.0，Apache-2.0；原始许可 `src/vendor/Readability-LICENSE.md`，源码 https://github.com/mozilla/readability 。
- DOMPurify 3.4.17，Apache-2.0 或 MPL-2.0；原始许可 `src/vendor/DOMPurify-LICENSE`，源码 https://github.com/cure53/DOMPurify 。
- fflate 0.8.2，MIT；原始许可 `src/vendor/fflate-LICENSE`，源码 https://github.com/101arrowz/fflate 。
- web-ext、jsdom、fake-indexeddb、Prettier 仅作为构建/测试依赖，不随扩展运行。

Readability 未修改，但被 `scripts/vendor.cjs` 包装进可序列化注入函数。生成结果完整保留原始版权说明，无代码混淆。星座图案和初始书源配置来自本仓库 Android 工程，其余浏览器运行逻辑为 Web 实现。
