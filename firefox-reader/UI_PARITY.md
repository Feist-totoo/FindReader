# 原版 UI 移植对照

依据当前仓库的 APK 源码与运行截图，不再使用 2.0 的网格书架或常驻阅读工具条。

| 原版来源 | 扩展实现 |
| --- | --- |
| MainActivity.kt：玻璃岛、古朴、简约、展柜 | library.html/css、native-shelf.js、native-glass.svg、native-pedestal.svg |
| GalleryCamera.kt | native-geometry.js：视角、四角投影、阻尼、侧光 |
| CloudShelfView.kt | native-shelf.js：7 朵云、布局、漂浮、天色循环 |
| HemisphereSkyView.kt、ConstellationField.kt、SkyGeometry.kt | native-shelf.js、native-geometry.js、相同 constellations.json |
| activity_reader.xml、view_settings.xml | reader.html/css：隐藏菜单、目录抽屉、设置卡片、查找、自动阅读 HUD |
| ScrollReaderView.kt、Prefs.kt | reader-core.js、reader.js：字号档位、间距、首行字符锚点 |
| ThemeSpec.kt、res/drawable/ic_*.xml | native-themes.js、icons/*.svg |

同一组样本书、相同 ID 保证封面渐变颜色一致。APK 采集于只读 Pixel 8 模拟器，1170×2340、480dpi；裁除系统栏后缩到 390×713。Firefox 151.0.1 的内容视口为 390×713。对照截图保存在 output/reference/comparison-*.png，左为 APK、右为扩展。

截图中的书籍是本次测试生成的原创样本。动态星光、云朵漂浮的采样时刻不同；桌面系统字体与 Android 字体也不同，因此图像并非逐像素一致。UI 的关键尺寸和真实交互另有自动测试，不用截图相似度代替功能验证。

浏览器外壳与 OS 状态栏仍归 Firefox／Android；扩展不伪造系统电量。自定义书架皮肤、阅读主题控件图片等未在本次内置界面移植中完成，说明保留在 README。
