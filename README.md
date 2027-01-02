# dsh-tinyasr-voice

DSH（DeepSeek Harness）的本地语音识别后端插件：语音识别由随插件内置的 C worker 和 tinyasr.dll（TinyASR 0.2.0，API 11）完成；模型的扫描、下载和卸载由插件自带的 Python helper 和固定模型清单管理，不再依赖 tinyasr-kit。接入 DSH 官方的 **Voice input（语音输入）** 插件，实现离线语音输入。不需要 Docker，不需要 MCP，不需要云服务。

## 兼容性（请先读）

- **仅测试于 DSH `0.4.1-alpha.1` + Windows x64**（Python 3.15；TinyASR 0.2.0 / API 11）。
- DSH 的语音输入目前是实验性功能，本插件依赖它的内部 `speechToText` 接口和 provider 契约；其它 DSH 版本（更老或更新）**未测试，可能不兼容**。
- `package.json` 声明 `engines.dsh: ^0.4.1-alpha.1`（DSH 0.4.x 范围内允许加载），但只有 0.4.1-alpha.1 实测过。
- 需要先启用 DSH 官方的 **Voice input** 插件（它提供语音输入界面和 `speechToText` 服务）。
- **Windows x64 的固定语言和自动识别均由随插件内置的 C worker 完成，没有 Python 识别回退。** 插件已内置 `tinyasr.dll`（API 11）；Python 仍然必需，但只用于模型扫描、下载和卸载，识别进程不加载 Python。

## 前置条件

- DSH 桌面版（测试版本 0.4.1-alpha.1）
- Python 3.11+，且 `python`（Windows）或 `python3`（其它平台）能在 PATH 上执行
- 首次使用某种语言时需要联网下载模型（插件从 Hugging Face 的固定 revision 下载并校验 sha256）

## 安装

1. 获取本仓库到本地并进入仓库目录（仓库根目录就是插件包目录，含 `package.json`）：

   ```powershell
   git clone https://github.com/mck156/dsh-tinyasr-voice.git
   cd dsh-tinyasr-voice
   ```

   也可以在 GitHub 页面点 **Code → Download ZIP** 后解压。
2. 安装插件目录的 JavaScript 依赖（Host 需要 `@deepseek-ai/schemastery` 来声明可在界面保存的配置；依赖锁定在 `package-lock.json`）：

   ```powershell
   npm install --omit=dev
   ```

   Python 3.11+ 仍然需要（只用于模型管理，且只用标准库）；不需要再执行 `pip install tinyasr-kit`。
3. 打开 DSH 的 **Plugins（插件）** 页面 → **Add plugin**，选择本仓库目录；安装后启用 **TinyASR 本地语音转写**。
4. 确保 **Voice input（语音输入）** 插件已启用。打开它的详情 → **识别服务** 选 **TinyASR**；**识别语言** 选 **自动识别**（或固定一种语言）。
5. 在聊天输入框点麦克风图标，说话后点“停止并转写”即可。

## 模型（在插件详情页选择下载）

- 模型**不在仓库里**，也**不会在启动或识别时自动下载**。打开 **Plugins → TinyASR 本地语音转写（TinyASR speech-to-text）详情页**，在“语音识别模型”区域可以看到 10 种语言哪些已下载、哪些未下载，点击对应语言的“下载”即可（下载中是“取消”）；已下载的语言旁有“卸载模型”，点击后需要再次确认才会删除。
- 也可以使用官方 Voice input 页面里的准备按钮：如果保存的识别语言明确且未下载，准备卡会提示“首次使用需要下载本地识别模型”，点击“下载并准备”会下载该语言；如果保存的是“自动识别”且一个模型都没有，这个按钮不知道该下载哪种语言，会显示准备失败并提示到本插件详情页选择（这是官方准备卡没有语言选择的限制）。
- **语音输入的语言列表始终保留全部 10 种语言类别**。DSH `0.4.1-alpha.1` 的官方界面没有“单个语言不可选/置灰”的接口，所以未下载的语言仍会显示且可被选中。为了让官方准备卡不只看“有没有任意模型”，Host 会监听当前识别服务/语言：识别服务是 TinyASR 且当前选中的明确语言没有模型时，准备卡会提示“首次使用需要下载本地识别模型”，不再显示“本地语音已就绪”；切回已下载的语言会恢复“已就绪”。插件在官方 Voice input 的详情页增加了“TinyASR 模型状态”区块，显示当前识别服务、当前识别语言和每一种模型是否已下载；如果当前没有选择 TinyASR 或当前语言未下载，会给出醒目提示和切换指引。这个区块会通过语音目录的实时订阅跟随服务、语言和模型状态更新，也可以点“刷新”重新扫描磁盘。**语音输入的“自动（推荐）”不会自动选中第三方 TinyASR，需在“识别服务”里手动选择 TinyASR。**
- 自动识别只在已下载的语言之间判断。选“自动识别”但没有任何模型时 provider 处于未准备状态；选中未下载的明确语言时，TinyASR 也会进入未准备状态（准备卡提示需要下载模型）。固定一种语言录音时，worker 只接收并加载该语言模型；自动识别会把全部已下载语言作为候选，但模型按实际出现的语种按需加载。内置 C 自动 worker 默认最多缓存 1 个模型；可在插件详情页的“自动识别的模型缓存”里选择 1–4（Voice input 详情页的 TinyASR 状态区也有同一设置），改动立即生效。
- 首次下载任意语言时还会一并下载共用的 VAD、语种识别（tinylid）和分段（tinypar）模型（约 7 MB）。每种语言模型压缩下载约 30–40 MB；English 升级为独立模型后，10 种语言的总下载量会比旧版多一些。
- **共享模型文件**：Español / Português 共用 `en-es-it-pt.tzf`，Français / Deutsch 共用 `fr-de.tzf`。English 使用独立的 `en.tzf`，Русский 使用 `en-ru-uk.tzf`；卸载 English 不再删除 Russian 的模型，反过来也一样。
- **English 模型**：使用上游 0.2.0 新增的 `en.tzf`（模型语言代码 `en-US`）。从旧版升级时，已经下载的中文、粤语、俄语等文件可以继续用（沿用原缓存子目录 `0b8ad96c026b`），但 English 需要重新下载一次。
- 默认缓存位置：`%USERPROFILE%\.cache\tinyasr`（可用配置里的 `modelDir` 改）。模型清单、固定 revision 和 sha256 在插件的 `models_manifest.json` 中，下载时校验；下载后即可离线使用。手动删除模型文件后，在模型页或语音输入的状态区点“刷新”（会重新扫描磁盘）或重启 DSH，语言会重新变为未下载。
- 可下载并使用的语言：中文、English、粤语、日本語、한국어、Español、Français、Deutsch、Русский、Português（共享模型文件：Spanish/Portuguese、French/German）。

## 语言与自动识别

- 显式选一种语言：整段录音按该语言识别。
- 选“自动识别”：按停顿（默认约 0.5 秒以上）和约 8 秒的窗口切分录音，逐段在**已下载**的语言里判断语种并分别转写，因此**同一段录音可以在语言之间切换**（换语言后的一句建议至少 1.5 秒语音）。同一句话内混说（code-switching）不保证准确。
- 自动识别的分段、判语种和逐段识别全部由内置 C worker 完成；Python 识别 worker 已移除。
- 可用环境变量调整自动识别：`TINYASR_PAD_S`（默认 0.10）、`TINYASR_LANG_GAP_S`（默认 0.3，越小所需停顿越短）、`TINYASR_MIN_WINDOW_S`（默认 1.5）。
- 排查自动识别时，可设置 `TINYASR_DEBUG=1`：自动识别 worker 会把每个候选窗口的范围、tinylid 判出的语种和置信度写到 stderr。插件本身不保存录音。
- **关于“中文被识别成英文”**（实测于 TinyASR 0.2.0；中文模型与 0.1.0 相同）：
  - 固定中文时不会切换语言或调用 tinylid，但中文模型本身允许中英混写：纯英文语音也会输出英文句子；噪声、耳语或含糊发音下，中文语音里也可能出现英文单词或拉丁字母片段（例如 −5 dB 噪声样音曾把“达摩院”识别成“法国人 CT”）。这是模型输出行为，插件无法靠语言选择避免。
  - 自动识别会按停顿逐窗口调用 tinylid。tinylid 需要足够的清晰语音才可靠（配套的 tinyasr-kit 0.1.0 文档建议至少约 3 秒）；很短、太小声、带噪或含糊的中文片段可能被判成另一个**已下载**的语言，于是同一段录音里出现中英文交替或其它语种的乱码。减少不需要的已下载语言可以缩小候选范围；固定选中文也能排除判语种造成的切换，但不能消除上面说的模型自身中英混写。

## 可选配置

在 profile 的 `cordis.patch.yml` 里给本插件行加 `config`；不配也能用（全部走默认值）：

```yaml
- id: speech-to-text-tinyasr
  config:
    python: C:\Python311\python.exe      # 模型管理用解释器；默认 Windows 上用 python，其它平台 python3（也可用环境变量 TINYASR_PYTHON）
    modelDir: D:\tinyasr-models            # 模型缓存目录；默认 %USERPROFILE%\.cache\tinyasr
    # languages: [auto, zh, en]           # 只暴露部分语言（必须包含 auto）
    # noteFile: D:\...\README.md          # 可选：把“当前语音识别”状态块写到某个 Markdown 文件（作者自用功能，默认关闭）
    # nativeAutoModels: 1                  # 可选：自动识别最多缓存几个模型（1–4，默认 1；越大切换越快、内存越高；也可在插件界面直接选择）
```

`noteFile` 是可选的本机提示功能：语音识别选 TinyASR 时在指定 Markdown 文件标题下插入状态块，切到其它识别服务或停用插件时自动移除。

`python` 只用于模型管理 helper，不参与识别；模型清单、下载和校验都在插件内完成，不再依赖 `tinyasr-kit`。`nativeAutoModels` 只控制自动识别 C worker 的模型缓存上限（1–4，默认 1）：缓存 1 最省内存，频繁切换语种时设为 4 可以减少重新加载。它可在插件详情页或 Voice input 详情页的 TinyASR 状态区直接选择，保存后立即生效；没有保存过值时，可用环境变量 `TINYASR_NATIVE_AUTO_MODELS` 指定默认值。内置 C worker、DLL、tinylid 或所需模型文件缺失，或 C worker 运行失败时会直接报错，不再回退 Python。`TINYASR_THREADS` 可设置识别线程数（默认 `min(4, CPU数)`）。

## 隐私

- 录音和识别都在本机完成，音频不会上传。除首次下载模型外，识别过程不需要联网。
- 插件在本机做两件事：用内置 C worker 识别固定语言和自动识别，用 Python helper 扫描、下载或卸载模型。不启动服务器、不监听端口。

## 资源开销

- **空闲时**：不常驻 Python 进程，也不把语音模型留在内存里；模型文件留在磁盘上。DSH 进程里只有语言状态、识别目录订阅和可选的 noteFile 状态块。
- **每次录音**：Host 启动一个独立 worker 进程，识别完就退出并释放进程内存；识别时默认最多使用 4 个 CPU 线程。
- **说明**：下面的内存和耗时数字主要来自 0.1.0 / API 10 时期与旧 Python worker 的对比；0.2.0 的 API 11 DLL 尚未重新测量。
- **固定语言**：只把该语言的模型交给 C worker。实测中文 5.5 秒样音工作集峰值约 **91 MB**（旧 Python worker 约 132 MB），英文 2.2 秒约 **73 MB**（旧 Python worker 约 115 MB），识别文本与旧 Python worker 一致；不同语言、音频长度和 CPU 会有差异。
- **自动识别（Windows x64）**：所有已下载语言作为候选，C worker 按段判语种后只加载该语言的模型；默认只缓存 1 个模型（`nativeAutoModels` 1–4）。实测 4 语混合 21.8 秒约 **100.6 MB**（旧 Python worker 约 254.3 MB），中英 12 秒混合约 **101.9 MB**（旧 Python worker 约 197.0 MB），只有一个候选时约 91 MB。模型用完按上限回收，进程退出后全部释放。
- **自动识别的耗时取舍**：缓存 1 在切换语种时需要重新加载模型。短样音 4 语混合为 1114 ms（旧 Python worker 约 1196 ms），但 57.6 秒、中英交替 12 段时缓存 1 为 3190 ms，旧 Python worker 为 1820 ms，缓存 4 为 1517 ms。经常频繁切换时建议把 `nativeAutoModels` 设为 4（4 语混合约 209 MB / 961 ms）。
- **磁盘**：已下载的模型会一直保留在缓存目录；全部 10 种语言大约几百 MB（English 与 Russian 现在各自使用独立模型）。Windows 可能在进程退出后把模型文件留在可回收的文件缓存中，任务管理器里看到的缓存占用不等于插件进程常驻内存。
- **并发**：每个同时进行的识别请求各有一个 worker，内存会随并发数增加。
- **下载、卸载和启动扫描**：各是一个短命的 Python 进程，不加载语音模型权重。

## 已知限制

- 只在 DSH 0.4.1-alpha.1 + Windows x64 实测过；其它 DSH 版本、其它平台未测试。
- 依赖 DSH 的实验性 speechToText 接口，DSH 升级后可能需要适配。
- 同一句话内多语言混说不可靠；非上述 10 种语言默认不支持（增加新语言需要同时改插件的语言列表和 `models_manifest.json`；用 `config.languages` 只能裁掉已有语言）。
- 语音输入回填只有文本，没有翻译、时间戳或说话人。
- 固定语言和自动识别都只使用随插件内置的 Windows x64 C worker；不支持其它平台，也没有 Python 识别回退。C worker、DLL、tinylid 或模型文件缺失/运行失败时会直接报错。模型扫描、下载和卸载仍需 Python 解释器（只用标准库，不再依赖 tinyasr-kit）。自动识别的模型缓存上限由 `nativeAutoModels` 控制（默认 1）。
- 受 DSH `0.4.1-alpha.1` 语音输入界面限制，无法把未下载的语言选项置灰或禁用；本插件保留全部语言类别，但 provider 的就绪状态会按当前所选语言计算（识别服务为 TinyASR 且选中未下载的明确语言时不再显示已就绪，而是提示需要下载模型）。
- 语音输入的“自动（推荐）”不会自动选中第三方 provider TinyASR，需要在“识别服务”里手动选择 TinyASR。
- 固定语言模式使用中文模型时仍可能输出英文（模型本身允许中英混写）；自动识别对短促、安静、含糊或带噪的中文片段可能判错语种。详见“语言与自动识别”一节。
- 0.8.0 试验分支内置的 `tinyasr.dll` 目前由 Rust 1.101.0 GNU 工具链从上游 0.2.0 构建（API 11）；正式发布前建议用 MSVC 工具链重新构建并更新校验信息。

## 卸载

在 Plugins 里停用或移除本插件；在 Voice input 详情里切回其它识别服务（或“自动”）。只想删除模型时，到本插件详情页对相应语言点“卸载模型”；不再需要全部模型时可手动删除缓存目录。不再需要本插件时在 Plugins 里停用或移除即可；Python 解释器可以保留给其它用途。

## 许可证

- 本插件代码：MIT（见 [LICENSE](LICENSE)）。
- 第三方：TinyASR 0.2.0 及 `tinyasr.dll`、TinyASR 模型（Apache-2.0）；DLL 已随插件内置（`native/LICENSE-tinyasr.txt`），模型在运行时下载。Rust 标准库（MIT/Apache-2.0）随 DLL 包含。构建原生 worker 时使用了 TCC（LGPL-2.1，编译器不随插件提供）。详见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

## 文件结构

- `index.js`：DSH Host 插件，向 `ctx.speechToText` 注册 `tinyasr-local`（显示名 TinyASR）；查询已下载模型、监听当前识别服务/语言并据此计算准备状态、按页面请求运行 `models_worker.py`（下载或卸载）、每次识别启动内置 C worker（Windows x64 固定语言或自动识别）。导出 `Config` schema，让 `nativeAutoModels` 成为可实时更新的 DSH 设置。已下载集合编码在 `info.languages` 中 `auto` 的位置（官方语言菜单按固定顺序渲染，因此显示不受影响）；固定语言只把该语言传给 worker，自动识别把全部已下载语言作为候选（模型按需加载，C 默认缓存 1 个，可用 nativeAutoModels 调至 4）
- `client.js`：DSH Client 插件，注册到 `plugins.bundle.config`（插件详情页的“语音识别模型”列表，支持下载、取消、卸载模型和“自动识别的模型缓存”1–4 选择器）和 `plugins.detail.section`（官方 Voice input 详情页的“TinyASR 模型状态”，显示当前识别服务/语言、已下载集合和同一个缓存选择器），通过 `configForms` 保存 `nativeAutoModels`，通过现有 speech Remote 触发下载/卸载/取消/重新扫描，还可打开本插件的模型管理页
- `models_worker.py`：只用 Python 标准库的模型管理 helper（`status` / `download <language>` / `remove <language>`）；读取 `models_manifest.json`，下载时校验 sha256，`status` 返回内置 DLL、VAD、tinylid、段落模型和已解析的模型路径
- `models_manifest.json`：TinyASR 0.2.0 对应的固定模型清单（HF revision、下载大小、sha256、10 种界面语言到模型文件/语言代码的映射）
- `native/`：Windows x64 固定语言/自动识别 C worker 的源码和可执行文件、内置 TinyASR 0.2.0 API 11 `tinyasr.dll`、上游许可证、构建脚本和说明（见 `native/README.md`）
- `cordis.patch.yml`：bundle patch，插入行 `speech-to-text-tinyasr`
- `locale/`、`icon.svg`：插件显示名称/描述和图标
