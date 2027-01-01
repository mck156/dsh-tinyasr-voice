# dsh-tinyasr-voice

DSH（DeepSeek Harness）的本地语音识别后端插件：把 [tinyasr](https://github.com/dkaraush/tinyasr)（通过 Python 包 tinyasr-kit）接入 DSH 官方的 **Voice input（语音输入）** 插件，实现离线语音输入。不需要 Docker，不需要 MCP，不需要云服务。

## 兼容性（请先读）

- **仅测试于 DSH `0.4.1-alpha.1` + Windows x64**（Python 3.15）。
- DSH 的语音输入目前是实验性功能，本插件依赖它的内部 `speechToText` 接口和 provider 契约；其它 DSH 版本（更老或更新）**未测试，可能不兼容**。
- `package.json` 声明 `engines.dsh: ^0.4.1-alpha.1`（DSH 0.4.x 范围内允许加载），但只有 0.4.1-alpha.1 实测过。
- 需要先启用 DSH 官方的 **Voice input** 插件（它提供语音输入界面和 `speechToText` 服务）。
- **Windows x64 的固定语言和自动识别默认使用随插件内置的 C worker**；其它平台、禁用原生，或原生 worker 不可用/运行失败时会回退到 Python worker。Python 仍然必需（模型扫描、下载、回退，以及不支持原生时的识别）。

## 前置条件

- DSH 桌面版（测试版本 0.4.1-alpha.1）
- Python 3.11+，且 `python`（Windows）或 `python3`（其它平台）能在 PATH 上执行
- 首次使用某种语言时需要联网下载模型（tinyasr-kit 从 Hugging Face 下载）

## 安装

1. 安装 Python 依赖（会带上 numpy、av 和 tinyasr.dll）：

   ```powershell
   pip install tinyasr-kit
   ```

2. 获取本仓库到本地并进入仓库目录（仓库根目录就是插件包目录，含 `package.json`）：

   ```powershell
   git clone https://github.com/mck156/dsh-tinyasr-voice.git
   cd dsh-tinyasr-voice
   ```

   也可以在 GitHub 页面点 **Code → Download ZIP** 后解压。
3. 打开 DSH 的 **Plugins（插件）** 页面 → **Add plugin**，选择本仓库目录；安装后启用 **TinyASR 本地语音转写**。
4. 确保 **Voice input（语音输入）** 插件已启用。打开它的详情 → **识别服务** 选 **TinyASR**；**识别语言** 选 **自动识别**（或固定一种语言）。
5. 在聊天输入框点麦克风图标，说话后点“停止并转写”即可。

## 模型（在插件详情页选择下载）

- 模型**不在仓库里**，也**不会在启动或识别时自动下载**。打开 **Plugins → TinyASR 本地语音转写（TinyASR speech-to-text）详情页**，在“语音识别模型”区域可以看到 10 种语言哪些已下载、哪些未下载，点击对应语言的“下载”即可（下载中是“取消”）；已下载的语言旁有“卸载模型”，点击后需要再次确认才会删除。
- 也可以使用官方 Voice input 页面里的准备按钮：如果保存的识别语言明确且未下载，准备卡会提示“首次使用需要下载本地识别模型”，点击“下载并准备”会下载该语言；如果保存的是“自动识别”且一个模型都没有，这个按钮不知道该下载哪种语言，会显示准备失败并提示到本插件详情页选择（这是官方准备卡没有语言选择的限制）。
- **语音输入的语言列表始终保留全部 10 种语言类别**。DSH `0.4.1-alpha.1` 的官方界面没有“单个语言不可选/置灰”的接口，所以未下载的语言仍会显示且可被选中。为了让官方准备卡不只看“有没有任意模型”，Host 会监听当前识别服务/语言：识别服务是 TinyASR 且当前选中的明确语言没有模型时，准备卡会提示“首次使用需要下载本地识别模型”，不再显示“本地语音已就绪”；切回已下载的语言会恢复“已就绪”。插件在官方 Voice input 的详情页增加了“TinyASR 模型状态”区块，显示当前识别服务、当前识别语言和每一种模型是否已下载；如果当前没有选择 TinyASR 或当前语言未下载，会给出醒目提示和切换指引。这个区块会通过语音目录的实时订阅跟随服务、语言和模型状态更新，也可以点“刷新”重新扫描磁盘。**语音输入的“自动（推荐）”不会自动选中第三方 TinyASR，需在“识别服务”里手动选择 TinyASR。**
- 自动识别只在已下载的语言之间判断。选“自动识别”但没有任何模型时 provider 处于未准备状态；选中未下载的明确语言时，TinyASR 也会进入未准备状态（准备卡提示需要下载模型）。固定一种语言录音时，worker 只接收并加载该语言模型；自动识别会把全部已下载语言作为候选，但模型按实际出现的语种按需加载。Windows x64 的内置 C worker 默认最多缓存 1 个模型；其它平台或回退到 Python 时，tinyasr-kit 默认最多缓存 4 个模型文件（每个约 50 MB 内存）。
- 首次下载任意语言时还会一并下载共用的 VAD、语种识别（tinylid）和分段（tinypar）模型（约 7 MB）。每种语言模型约 30–50 MB，10 种全部约 285 MiB。
- **共享模型文件**：English / Русский 共用 `en-ru-uk.tzf`，Español / Português 共用 `en-es-it-pt.tzf`，Français / Deutsch 共用 `fr-de.tzf`。卸载其中一种语言会删除共用的模型文件，共用它的其他语言也会一起变为未下载，需要时再分别下载即可。
- 默认缓存位置：`%USERPROFILE%\.cache\tinyasr`（tinyasr-kit 的默认值；可用配置里的 `modelDir` 改）。下载后即可离线使用；手动删除模型文件后，在模型页或语音输入的状态区点“刷新”（会重新扫描磁盘）或重启 DSH，语言会重新变为未下载。
- 可下载并使用的语言：中文、English、粤语、日本語、한국어、Español、Français、Deutsch、Русский、Português（部分语言共享同一个模型文件，例如 English/Russian、Spanish/Portuguese、French/German）。

## 语言与自动识别

- 显式选一种语言：整段录音按该语言识别。
- 选“自动识别”：按停顿（默认约 0.5 秒以上）和约 8 秒的窗口切分录音，逐段在**已下载**的语言里判断语种并分别转写，因此**同一段录音可以在语言之间切换**（换语言后的一句建议至少 1.5 秒语音）。同一句话内混说（code-switching）不保证准确。
- Windows x64 默认由内置 C worker 做分段、判语种和逐段识别；其它平台或回退时由 Python worker 完成。两者使用相同的分段阈值和已下载语言候选。
- 可用环境变量调整自动识别：`TINYASR_PAD_S`（默认 0.10）、`TINYASR_LANG_GAP_S`（默认 0.3，越小所需停顿越短）、`TINYASR_MIN_WINDOW_S`（默认 1.5）。

## 可选配置

在 profile 的 `cordis.patch.yml` 里给本插件行加 `config`；不配也能用（全部走默认值）：

```yaml
- id: speech-to-text-tinyasr
  config:
    python: C:\Python311\python.exe      # 指定解释器；默认 Windows 上用 python，其它平台 python3（也可用环境变量 TINYASR_PYTHON）
    modelDir: D:\tinyasr-models            # 模型缓存目录；默认 tinyasr-kit 的缓存目录
    # languages: [auto, zh, en]           # 只暴露部分语言（必须包含 auto）
    # noteFile: D:\...\README.md          # 可选：把“当前语音识别”状态块写到某个 Markdown 文件（作者自用功能，默认关闭）
    # nativeWorker: false                  # 可选：关闭 Windows x64 的 C worker（固定和自动均改用 Python）
    # nativeAutoModels: 1                  # 可选：自动识别最多缓存几个模型（1–4，默认 1；越大切换越快、内存越高）
```

`noteFile` 是可选的本机提示功能：语音识别选 TinyASR 时在指定 Markdown 文件标题下插入状态块，切到其它识别服务或停用插件时自动移除。

`nativeWorker: false` 或环境变量 `TINYASR_NATIVE_WORKER=0` 会让 Windows x64 的固定和自动识别都改用 Python。内置 C worker、DLL、tinylid 或所需模型文件缺失，或 C worker 运行失败时，也会自动回退到 Python。`nativeAutoModels` 只控制自动识别 C worker 的模型缓存上限（1–4，默认 1；也可用环境变量 `TINYASR_NATIVE_AUTO_MODELS` 指定）：缓存 1 最省内存，频繁切换语种时设为 4 可以减少重新加载。`TINYASR_THREADS` 可设置识别线程数（默认 `min(4, CPU数)`）。

## 隐私

- 录音和识别都在本机完成，音频不会上传。除首次下载模型外，识别过程不需要联网。
- 插件只做一件事：在本机启动 worker（Windows x64 的固定语言和自动识别用内置 C worker，回退用 Python worker）调用 tinyasr；不启动服务器、不监听端口。

## 资源开销

- **空闲时**：不常驻 Python 进程，也不把语音模型留在内存里；模型文件留在磁盘上。DSH 进程里只有语言状态、识别目录订阅和可选的 noteFile 状态块。
- **每次录音**：Host 启动一个独立 worker 进程，识别完就退出并释放进程内存；识别时默认最多使用 4 个 CPU 线程。
- **固定语言**：只把该语言的模型交给 worker。Windows x64 使用内置 C worker：实测中文 5.5 秒样音工作集峰值约 **91 MB**（Python worker 约 132 MB），英文 2.2 秒约 **73 MB**（Python worker 约 115 MB），识别文本与 Python 一致。其它平台或设置 `nativeWorker: false` 时仍为 Python 数值；不同语言、音频长度和 CPU 会有差异。
- **原生回退**：内置 C worker 不可用或运行失败时会自动用 Python 重试，此时内存为 Python 数值，日志里会有一条回退警告。
- **自动识别（Windows x64）**：所有已下载语言作为候选，C worker 按段判语种后只加载该语言的模型；默认只缓存 1 个模型（`nativeAutoModels` 1–4）。实测 4 语混合 21.8 秒约 **100.6 MB**（Python 约 254.3 MB），中英 12 秒混合约 **101.9 MB**（Python 约 197.0 MB），只有一个候选时约 91 MB。模型用完按上限回收，进程退出后全部释放。
- **自动识别的耗时取舍**：缓存 1 在切换语种时需要重新加载模型。短样音 4 语混合为 1114 ms（Python 约 1196 ms），但 57.6 秒、中英交替 12 段时缓存 1 为 3190 ms，Python 为 1820 ms，缓存 4 为 1517 ms。经常频繁切换时建议把 `nativeAutoModels` 设为 4（4 语混合约 209 MB / 961 ms）；其它平台或回退到 Python 时，tinyasr-kit 默认最多缓存 4 个模型。
- **磁盘**：已下载的模型会一直保留在缓存目录；全部 10 种语言约 285 MiB。Windows 可能在进程退出后把模型文件留在可回收的文件缓存中，任务管理器里看到的缓存占用不等于插件进程常驻内存。
- **并发**：每个同时进行的识别请求各有一个 worker，内存会随并发数增加。
- **下载、卸载和启动扫描**：各是一个短命的 Python 进程，不加载语音模型权重。

## 已知限制

- 只在 DSH 0.4.1-alpha.1 + Windows x64 实测过；其它 DSH 版本、其它平台未测试。
- 依赖 DSH 的实验性 speechToText 接口，DSH 升级后可能需要适配。
- 同一句话内多语言混说不可靠；非上述 10 种语言默认不支持（增加新语言需要同时改插件的语言列表，并确认 tinyasr-kit 有对应模型；用 `config.languages` 只能裁掉已有语言）。
- 语音输入回填只有文本，没有翻译、时间戳或说话人。
- Windows x64 的固定语言和自动识别默认用内置 C worker；其它平台、`nativeWorker: false` 或原生失败时用 Python worker。自动识别 C worker 使用与 Python 相同的分段/判语种规则，但模型缓存上限由 `nativeAutoModels` 控制（默认 1）。
- 受 DSH `0.4.1-alpha.1` 语音输入界面限制，无法把未下载的语言选项置灰或禁用；本插件保留全部语言类别，但 provider 的就绪状态会按当前所选语言计算（识别服务为 TinyASR 且选中未下载的明确语言时不再显示已就绪，而是提示需要下载模型）。
- 语音输入的“自动（推荐）”不会自动选中第三方 provider TinyASR，需要在“识别服务”里手动选择 TinyASR。

## 卸载

在 Plugins 里停用或移除本插件；在 Voice input 详情里切回其它识别服务（或“自动”）。只想删除模型时，到本插件详情页对相应语言点“卸载模型”；不再需要全部模型时可手动删除缓存目录。不再需要本插件时可执行 `pip uninstall tinyasr-kit`。

## 许可证

- 本插件代码：MIT（见 [LICENSE](LICENSE)）。
- 第三方：tinyasr-kit（MIT）、tinyasr 及其模型（Apache-2.0）、NumPy（BSD-3-Clause）、PyAV（BSD-3-Clause）；构建原生 worker 时使用了 TCC（LGPL-2.1，编译器不随插件提供）。详见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

## 文件结构

- `index.js`：DSH Host 插件，向 `ctx.speechToText` 注册 `tinyasr-local`（显示名 TinyASR）；查询已下载模型、监听当前识别服务/语言并据此计算准备状态、按页面请求运行 `models_worker.py`（下载或卸载）、每次识别启动 worker（Windows x64 固定和自动识别优先用内置 C worker，回退用 `stt_worker.py`）。已下载集合编码在 `info.languages` 中 `auto` 的位置（官方语言菜单按固定顺序渲染，因此显示不受影响）；固定语言只把该语言传给 worker，自动识别把全部已下载语言作为候选（模型按需加载，C 默认缓存 1 个，可用 nativeAutoModels 调至 4）
- `client.js`：DSH Client 插件，注册到 `plugins.bundle.config`（插件详情页的“语音识别模型”列表，支持下载、取消、卸载模型）和 `plugins.detail.section`（官方 Voice input 详情页的“TinyASR 模型状态”，显示当前识别服务/语言和已下载集合），并通过现有 speech Remote 触发下载/卸载/取消/重新扫描，还可打开本插件的模型管理页
- `stt_worker.py`：Python worker（原生回退和其它平台），stdin 收 16 kHz 单声道 WAV，stdout 输出 JSON；只允许已下载语言，自动识别时按停顿分段判语种
- `models_worker.py`：模型清单与下载/卸载 helper（`status` / `download <language>` / `remove <language>`）；`status` 还会返回原生 worker 需要的 DLL、VAD、tinylid、段落模型和已解析的模型路径
- `native/`：Windows x64 固定语言与自动识别 C worker 的源码、预编译可执行文件、构建脚本和说明（见 `native/README.md`）
- `cordis.patch.yml`：bundle patch，插入行 `speech-to-text-tinyasr`
- `locale/`、`icon.svg`：插件显示名称/描述和图标
