# 修改觅览

- 先读 [DIY 指南](docs/DIY.md) 和 [文件导入](docs/IMPORT.md)。用户说的「书架」可能指双端共享的内置场景，也可能指 Android 的自定义 ZIP 主题。先定位运行路径。
- 双端内置场景从 `app/src/main/assets/atlas/main.js` 进入。Android 原生正文看 `ReaderActivity.kt`。Windows 的阅读页由 `desktop/pack.ps1` 从 `firefox-reader/src/` 复制。
- 修饰 UI 时保留书籍 ID、原文字符偏移、搜索跳转和进度。切换风格要检查首次演示、控件隐藏、返回、缩放、触摸和键盘输入。文档转换源码在 `tools/document-engine`。更新后生成资源，并核对 Android 与 Windows 使用同一份文件。
- Android 运行 `.\gradlew.bat :app:testDebugUnitTest :app:assembleDebug`。桌面运行 `node --test "desktop/*.test.mjs"`。改动共享阅读页时在 `firefox-reader` 中运行 `npm test`。具体重建和人工回归步骤见上述文档。
- 测试样书可以用 `python tools/samples/fetch.py` 下载。用单独的应用 ID 或临时用户目录做录屏和清库测试，避免接触真实用户书库。将构建包、缓存、录屏和个人文件保留在 `dist/` 与 `output/`。交付时说明实测平台、样本和未验证的边界。
