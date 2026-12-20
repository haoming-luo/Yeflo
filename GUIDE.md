# Yeflo PDF 编辑器 · 使用指南

在首页点击「检查更新」，Mac 也可从 Yeflo 菜单进入。桌面版仅在主动检查时请求 GitHub 的最新正式版本信息，更新需自行下载安装。单文件版直接打开发布页。PDF 和文件名不会发送给 GitHub。

## 把表格复制到 Word

在一个格子里拖动，选的是文字。拖到另一格，选的是矩形区域。点表格左上角的小表格图标可选整张表，或直接右键「复制表格」。按 ⌘C（Windows / Linux：Ctrl+C），在 Word 中正常粘贴。选择「仅保留文本」会丢失表格结构。

有续表时，点击浮条中的页码，核对合并预览后再复制。只点「复制表格」会保留当前选区，不自动追加其他页面。未识别出表格时，右键「框选表格」，从一角拖到另一角。预览里可修改文字，不会改动 PDF。

扫描页请等本机识别完成。倾斜扫描、无框多行表头和跨页断行可能识别不准，尤其要核对数值、小数点与空白格。普通矩形表可在预览中合并相邻行或列，或在当前光标处分列。分列会在其他行插入空格位，不会猜测其他行的拆分位置。

- macOS：解压后打开 Yeflo.app。通用二进制，使用本地签名，未经 Apple 公证。建议使用新版 macOS。
- Windows x64：本分支需要 .NET Framework 4.8 和 Microsoft Edge WebView2 Runtime。完整解压，保留 web 文件夹及运行文件，打开 Yeflo.exe。此前 Electron 版的常用签名保存在独立的本机配置中，需重新导入。
- Linux x64：解压后运行目录中的 ./Yeflo。需要支持 Electron 的桌面环境和系统库。
- 离线单文件：使用新版 Chrome 或 Edge 打开 Yeflo.html。

⌘S（Windows / Linux：Ctrl+S）将当前文件的修改写回原件。多份文件一起整理时改为另存副本。若页数或顺序改变、检测到表单或数字签名信息，软件会提示另存为，请选择不同的文件名。网页版需要浏览器提供写入权限。保存会把标注和手写签名写入页面。副本可能不再保留表单、附件、链接或有效数字签名，请保留原件。

⇧⌘S（Windows / Linux：Ctrl+Shift+S）另存副本。提取部分页面请用「导出」。重复打开同一文件会切回已有标签；需要重复页面时，在「整理」中选页并点击「复制」。

直接拖入一份或多份 PDF。标签切换来源，× 从工作区移除该文件，误关可以撤销。阅读时各标签独立滚动、搜索和导出；切到「整理」可跨文件排序和合并。

阅读侧栏只用于选页和导航，点击缩略图后用 ↑ ↓ 翻页。排序请进入「整理」。底部可以适合宽度或显示整页。在「整理」中直接点选多页，再点取消，Shift 连选，空格预览。拖动页面排序，从空白处拖动框选，Shift 追加，⌘/Ctrl 切换，Esc 取消。合并默认带入选区，按各文件原页码取页，留空表示全部。交叉合并会依次从各文件取一页，支持两份及以上 PDF，较长文件的剩余页面继续按顺序输出。「合并并导出 PDF」直接保存新文件，不改变工作区。导出支持 1,3-5、逐页、固定页数或以分号分组。

「整理 → 页码」可选位置、字体、字号、开始页和起始编号。例如跳过封面，从第 2 页开始，起始编号填 1。应用后可重新设置或移除本次添加的页码。导出后页码是 PDF 正文的一部分。

「整理 → 添加目录」填写目标页码、标题和级别。点条目右侧的「＋」或在标题中按回车，在该条下方插入。用上下箭头或 ⌥ / Alt + ↑ ↓ 移动条目，页码保持不变。导出按列表顺序写入 PDF 书签，不插入额外的目录页。

跨词拖选会补全首尾单词。要精确选到词中间，按住 Option（Windows / Linux：Alt）再拖动。单词内仍可逐字选取。

### 桌面快捷键

| 操作 | macOS | Windows / Linux |
| --- | --- | --- |
| 进入或退出全屏 | ⌃⌘F | F11 |
| 铺满 / 还原 | Fn ⌃ F / Fn ⌃ R | 双击标题栏 |
| 打开 / 关闭标签 | ⌘O / ⌘W | Ctrl+O / Ctrl+W |
| 阅读 / 整理 / 侧栏 | ⌘1 / 2 / 3 | Ctrl+1 / 2 / 3 |
| 查找 / 下一处 / 上一处 | ⌘F / ⌘G / ⇧⌘G | Ctrl+F / Ctrl+G / Ctrl+Shift+G |
| 撤销 / 重做 | ⌘Z / ⇧⌘Z | Ctrl+Z / Ctrl+Shift+Z 或 Ctrl+Y |
| 放大 / 缩小 / 适合页面 | ⌘+ / ⌘− / ⌘0 | Ctrl++ / Ctrl+− / Ctrl+0 |
| 文字 / 图片 / 画笔 / 高亮 | ⇧⌘T / I / P / H | Ctrl+Shift+T / I / P / H |

专注阅读只隐藏工具栏，按 Esc 返回。Mac 双击标题栏空白处遵循“系统设置 → 桌面与程序坞”的双击设置。⌘W 关闭最后一个标签时关窗，⌘Q 退出应用。浏览器可能保留部分快捷键。

右键点击纸面可定位插入文字、图片或签名。勾选保存时，最多三个常用签名以图片形式保存在本机应用或浏览器存储中，未单独加密，请勿在共享设备上保存。点击常用签名旁的 × 移除。签名不是证书签名。请保留原件；重新导出可能影响数字签名，重排后应检查表单和链接。无文字层或仅带页码的扫描页停留片刻后自动识别，可直接拖选、复制与高亮；识别失败可点「重新识别」。Mac 使用系统识别，Windows、Linux 和离线 HTML 使用内置的 Tesseract.js-core 6.0.0 与简体中文、英文 tessdata_fast（Apache-2.0），无需联网。结果只在当前会话可选、可查，请核对识别文字。

## Build

Run `python3 build.py` for the standalone HTML. On macOS with Swift command line tools, Python 3 and Pillow installed, run `bash mac-build.sh`. Windows and Linux desktop bundles are built by the Desktop packages workflow. Run `node smoke.cjs` with Playwright and Chrome installed to exercise the offline build with generated documents.

The application code is MIT licensed. Third-party components keep their licenses: pdf-lib and JSZip (MIT option), PDF.js (Apache-2.0, adapted for offline bundling), bundled fonts and codecs (see vendor), and Electron (see desktop distributions).
