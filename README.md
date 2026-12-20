<p align="center"><img src="logo.png" width="104" alt="Yeflo"></p>
<h1 align="center">Yeflo PDF Editor</h1>
<p align="center"><strong>Beautifully simple. Effortlessly powerful. Completely free.</strong><br>美极至简，大巧天工。</p>
<p align="center"><a href="https://github.com/haoming-luo/Yeflo-PDF-Editor/releases/latest"><strong>下载 Yeflo · Download</strong></a>　·　<a href="GUIDE.md">使用指南</a>　·　<a href="LICENSE">MIT</a></p>

---

**阅读时，留给内容更多空间。** 选中文字就能高亮。遇到扫描件，Yeflo 会在本机识别文字，方便搜索和复制。

**从论文里复制一段话。** 沿一栏拖选，复制时自动合并行尾换行。跨词拖选英文时，首尾单词自动补全。想从词中间开始？按住 Option（Windows / Linux 用 Alt）再拖动。

**公式跟着正文走。** 简单符号和不等式（如 σ、κ、ZT > 1）可保留为文字。复杂公式可随正文以图片粘贴到支持富文本的应用，纯文本中则显示「[公式]」。

**把表格直接粘进 Word。** 在格子里拖动选文字，跨格拖动选表格。遇到跨页长表，点「续表」预览，修正单元格后再复制，粘贴后仍能编辑。

**整理时，像摆弄纸张一样。** 拖入几份 PDF，挑出需要的页，拖到喜欢的顺序，存成一份新文件。

**签个名，不必再打印。** 手写一次，存为常用签名。下次打开合同，点一下就能放到纸上。

### 离线识别

无需切换语言。支持简体中文、繁体中文、英语、法语、德语、西班牙语、日语和韩语。Mac 使用系统 Vision，语种取决于系统版本；其他版本内置轻量模型，按需加载。扫描件中的数字、公式和混排文字请对照原文核对。

### [下载最新正式版](https://github.com/haoming-luo/Yeflo-PDF-Editor/releases/latest)

**边读边写。** 桌面窗口最小可缩至 420 × 400，方便和笔记并排。窗口变窄时，侧栏自动收起，整理工具收进「更多」。

**一份文件，一个标签。** 再次打开同一份 PDF，会回到原来的标签。需要重复某一页，在「整理」中选中它，点「复制」。

**保存当前文件。** Mac 按 ⌘S，Windows 和 Linux 按 Ctrl+S。想保留原件，多按一个 Shift 即可另存副本。涉及页面重排、交互表单或数字签名时，建议保留原件。网页版写回原件需要浏览器授权。[更多快捷键](GUIDE.md)

Windows 版使用系统 WebView2，首次启动可能需要几秒。离线 OCR 按需读取本地语言包。各版本通过后台线程解析 PDF，阅读时提取的正文可用于后续搜索。[测试说明](benchmark/README.md)

桌面版下载后解压即可使用。无需安装也可以选择单文件 HTML 版，用浏览器打开，断网也能用。

| 平台 | 文件 |
| --- | --- |
| macOS · Apple 芯片与 Intel | [Yeflo-macOS-universal.zip](https://github.com/haoming-luo/Yeflo-PDF-Editor/releases/latest/download/Yeflo-macOS-universal.zip) |
| Windows · x64 | [Yeflo-Windows-x64.zip](https://github.com/haoming-luo/Yeflo-PDF-Editor/releases/latest/download/Yeflo-Windows-x64.zip) |
| Linux · x64 | [Yeflo-Linux-x64.tar.gz](https://github.com/haoming-luo/Yeflo-PDF-Editor/releases/latest/download/Yeflo-Linux-x64.tar.gz) |
| 浏览器 · 单文件 | [Yeflo.html](https://github.com/haoming-luo/Yeflo-PDF-Editor/releases/latest/download/Yeflo.html) |

PDF 和识别结果都留在本机。桌面版可通过「检查更新」访问 GitHub 查看新版本。
