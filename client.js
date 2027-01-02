window.__ModuleLoader__.load({
  id: 'dsh-tinyasr-voice',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'tinyasrSpeech'
    const PROVIDER_ID = 'tinyasr-local'
    const VOICE_BUNDLE = '@deepseek-ai/dsh-experimental-voice-input-bundle'
    const BUNDLE_ID = 'dsh-tinyasr-voice'
    const PERSONAL_CLEAR_SOURCE = 'personal-clear'
    const PERSONAL_UNDO_SOURCE = 'personal-undo-curator'
    /** Host Loader row id, which is also this plugin's settings namespace. */
    const CONFIG_ID = 'speech-to-text-tinyasr'
    const SHARED_WITH = {
      es: ['pt'], pt: ['es'],
      fr: ['de'], de: ['fr'],
    }
    const LANGUAGES = [
      ['zh', '中文'], ['en', 'English'], ['yue', '粤语'], ['ja', '日本語'], ['ko', '한국어'],
      ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['ru', 'Русский'], ['pt', 'Português'],
    ]
    const LABELS = Object.fromEntries(LANGUAGES)
    const LANGUAGE_NAMES = {
      zh: { auto: '自动识别', zh: '中文', en: '英语', yue: '粤语', ja: '日语', ko: '韩语', es: '西班牙语', fr: '法语', de: '德语', ru: '俄语', pt: '葡萄牙语' },
      en: { auto: 'Detect automatically', zh: 'Chinese', en: 'English', yue: 'Cantonese', ja: 'Japanese', ko: 'Korean', es: 'Spanish', fr: 'French', de: 'German', ru: 'Russian', pt: 'Portuguese' },
      ja: { auto: '自動検出', zh: '中国語', en: '英語', yue: '広東語', ja: '日本語', ko: '韓国語', es: 'スペイン語', fr: 'フランス語', de: 'ドイツ語', ru: 'ロシア語', pt: 'ポルトガル語' },
      es: { auto: 'Detectar automáticamente', zh: 'chino', en: 'ingles', yue: 'cantonés', ja: 'japonés', ko: 'coreano', es: 'español', fr: 'francés', de: 'alemán', ru: 'ruso', pt: 'portugués' },
      fr: { auto: 'Détecter automatiquement', zh: 'Chinois', en: 'Anglais', yue: 'Cantonais', ja: 'Japonais', ko: 'Coréen', es: 'Espagnol', fr: 'Français', de: 'Allemand', ru: 'Russe', pt: 'Portugais' },
      de: { auto: 'Automatisch erkennen', zh: 'Chinesisch', en: 'Englisch', yue: 'Kantonesisch', ja: 'Japanisch', ko: 'Koreanisch', es: 'Spanisch', fr: 'Französisch', de: 'Deutsch', ru: 'Russisch', pt: 'Portugiesisch' },
      ru: { auto: 'Определять автоматически', zh: 'Китайский', en: 'Английский', yue: 'Кантонский', ja: 'Японский', ko: 'Корейский', es: 'Испанский', fr: 'Французский', de: 'Немецкий', ru: 'Русский', pt: 'Португальский' },
      pt: { auto: 'Detectar automaticamente', zh: 'Chinês', en: 'Inglês', yue: 'cantonês', ja: 'Japonês', ko: 'Coreano', es: 'espanhol', fr: 'francês', de: 'alemão', ru: 'russo', pt: 'português' },
    }
    function withLanguageNames(base, locale) {
      const names = LANGUAGE_NAMES[locale] || LANGUAGE_NAMES.en
      const labels = {}
      for (const [code] of LANGUAGES) labels['lang_' + code] = names[code] || LABELS[code] || code
      return { ...base, ...labels, languageAuto: names.auto || base.languageAuto || 'Auto-detect' }
    }
    function languageLabel(t, code) {
      if (!code) return ''
      const key = 'lang_' + code
      const value = t(key)
      return value && value !== key ? value : (LABELS[code] || code)
    }
    const zh = {
      title: '语音识别模型',
      hint: '模型只在点击“下载”后获取，不会在启动或识别时自动下载。语音输入的语言列表会保留本插件声明的全部语言类别（默认 10 种）；DSH 目前不支持把单个语言选项置灰，未下载的语言仍会出现在列表里。选中未下载的语言时，TinyASR 不会再显示“已就绪”，而是提示需要先下载模型。首次下载任意语言会一并下载共用的 VAD、语种识别和分段模型。下载后请在语音输入里把“识别服务”选为 TinyASR。',
      sharedHint: '部分语言共用同一个模型文件：{g1}、{g2}；卸载其中一个会同时删除共用它的语言模型，这些语言会一起变成未下载。',
      summary: '已下载 {downloaded} / {total} 个语言模型',
      downloaded: '已下载',
      notDownloaded: '未下载',
      download: '下载',
      downloadingShort: '下载中…',
      downloading: '正在下载：{language}',
      remove: '卸载模型',
      confirmRemove: '确认卸载 {language}？',
      confirmRemoveShared: '确认卸载 {language}？它与 {partners} 共用模型，卸载后这些语言都会变成未下载。',
      removeConfirm: '卸载',
      removing: '正在卸载…',
      busy: '处理中…',
      cancel: '取消',
      reload: '刷新',
      failed: '操作失败：{message}',
      noProvider: '找不到 TinyASR provider（请确认官方 Voice input 插件已启用）。',
      loadFailed: '读取模型状态失败：{message}',
      noneDownloaded: '还没有下载任何语言模型。下载一个语言并在语音输入的“识别服务”里选择 TinyASR 后即可使用。',
      loading: '正在读取模型状态…',
      voiceTitle: 'TinyASR 模型状态',
      voiceHint: '语音输入的语言下拉会保留全部声明的语言类别（默认 10 种）。DSH 当前不支持把未下载的语言选项置灰，所以未下载的语言仍可选；选中未下载语言且识别服务是 TinyASR 时，官方卡片会提示“首次使用需要下载本地识别模型”，不再显示“已就绪”。自动识别只会在已下载语言之间判断。请在 插件（Plugins）→ TinyASR 本地语音转写 → 语音识别模型 里下载或卸载模型。',
      voiceSummary: '已下载 {downloaded} / {total}',
      voiceLoading: '正在读取 TinyASR 模型状态…',
      currentService: '当前识别服务：{provider}',
      currentLanguage: '当前识别语言：{language}',
      languageAuto: '自动识别',
      providerMismatch: '当前语音输入没有选择 TinyASR，下面的模型不会被使用。请在 插件（Plugins）→ 语音输入（Voice input）→ 识别服务 选择 TinyASR。',
      languageMismatch: '当前识别语言 {language} 的模型未下载，TinyASR 当前未就绪。请在模型管理页下载，或点击官方卡片里的准备按钮。',
      autoNoModels: '当前识别语言为自动识别，但还没有下载任何语言模型，自动识别暂时无法使用。',
      openModels: '打开模型管理',
      autoCacheTitle: '自动识别的模型缓存',
      autoCacheHint: '自动识别时，最多同时在内存里保留几个语言模型。缓存 1 个最省内存；缓存 4 个在频繁切换语言时更快，但会占用更多内存。改动立即生效。',
      autoCacheLoading: '正在读取缓存设置…',
      autoCacheUnavailable: '现在无法读取或保存缓存设置（插件配置服务不可用）。',
      autoCacheCurrent: '当前：缓存 {count} 个模型',
      autoCacheSaving: '正在保存…',
      autoCacheReadOnly: '当前配置是只读的，不能在这里修改。',
      autoCacheSaveFailed: '保存失败，缓存数没有改变。',
      autoCacheOption: '{count} 个',
      personalTitle: '个人词库（自动学习）',
      personalHint: '只从启用后你直接发送的真人消息中自动提取词条，不回扫历史消息。本地学习只保存词条、纠错映射和计数，不保存原始消息或录音。只有开启下面的“发送后自动整理词库”时，才会把本轮用户消息、助手回复和相关词条文本发给所选的辅助模型；音频始终不发送。词库只存在于本机，不会修改或训练识别模型。',
      personalUseHint: '下次语音识别会自动把词库作为 TinyASR 的上下文参考。关闭后不再学习，也不会用于识别；有可用词条时会使用更精细的解码，识别会略慢。',
      personalToggle: '自动学习',
      personalOn: '已开启',
      personalOff: '已关闭',
      personalLoading: '正在读取词库设置…',
      personalUnavailable: '现在无法读取或保存词库设置（插件配置服务不可用）。',
      personalReadOnly: '当前配置是只读的，不能在这里修改。',
      personalSaving: '正在保存…',
      personalSaveFailed: '保存失败，设置没有改变。',
      personalCount: '已积累 {count} 个词条，其中 {active} 个会用于下次识别。',
      personalEmpty: '词库还是空的。正常发送消息后会自动积累。',
      personalClear: '清空词库',
      personalClearConfirm: '确认清空？这不会关闭自动学习。',
      personalClearYes: '清空',
      personalClearNo: '取消',
      personalClearing: '正在清空…',
      personalClearFailed: '清空失败，词库没有改变。',
      curatorTitle: '发送后自动整理词库',
      curatorHint: '开启后，若一轮回复正常完成且你发送的消息提到词库里的词（包括本轮刚学到的），插件会把本轮用户消息、助手回复和相关词库文本交给单独配置的模型，由它提出新增、替换或删除词条；插件验证后才生效。音频不会发给模型，调用异步进行，不阻塞识别和回复。',
      curatorModelHint: '词库维护模型由 DSH 辅助模型任务「TinyASR 个人词库」控制：在本插件详情页的模型设置里可单独选择模型，默认跟随共享辅助模型。',
      curatorToggle: '自动整理词库',
      curatorOn: '已开启',
      curatorOff: '已关闭',
      curatorSaving: '正在保存…',
      curatorSaveFailed: '保存失败，设置没有改变。',
      curatorNeedsLearning: '请先开启上面的自动学习。',
      curatorUnavailable: '当前 DSH 没有可用的辅助模型服务，暂时无法自动整理词库。',
      curatorLastChange: '上次自动整理：新增 {added}、替换 {replaced}、删除 {removed}',
      curatorUndo: '撤销上次自动修改',
      curatorUndoing: '正在撤销…',
      curatorUndoFailed: '撤销失败，词库没有改变。',
    }
    const en = {
      title: 'Speech recognition models',
      hint: 'Models are downloaded only when you click Download; they are never downloaded automatically at startup or during recognition. The Voice input language list keeps every language this plugin declares (10 by default); DSH does not currently support disabling individual language options, so undownloaded languages stay listed. Selecting an undownloaded language with TinyASR selected makes the official card ask to download the model instead of showing Ready. Downloading any language also fetches the shared VAD, language-ID and paragraph models. After downloading, set Recognition service to TinyASR in Voice input.',
      sharedHint: 'Some languages share one model file: {g1}, {g2}. Removing one language deletes the shared file, so every language using it becomes undownloaded too.',
      summary: '{downloaded} / {total} language models downloaded',
      downloaded: 'Downloaded',
      notDownloaded: 'Not downloaded',
      download: 'Download',
      downloadingShort: 'Downloading…',
      downloading: 'Downloading: {language}',
      remove: 'Uninstall model',
      confirmRemove: 'Uninstall {language}?',
      confirmRemoveShared: 'Uninstall {language}? It shares its model with {partners}; uninstalling makes all of them unavailable.',
      removeConfirm: 'Uninstall',
      removing: 'Uninstalling…',
      busy: 'Working…',
      cancel: 'Cancel',
      reload: 'Refresh',
      failed: 'Operation failed: {message}',
      noProvider: 'TinyASR provider not found (is the official Voice input plugin enabled?).',
      loadFailed: 'Could not read model status: {message}',
      noneDownloaded: 'No language models downloaded yet. Download one and set Recognition service to TinyASR in Voice input to use it.',
      loading: 'Reading model status…',
      voiceTitle: 'TinyASR model status',
      voiceHint: 'The Voice input language list keeps every language this plugin declares (10 by default). DSH does not currently support disabling individual options, so undownloaded languages remain selectable; selecting one while TinyASR is the recognition service makes the official card show the first-use download prompt instead of Ready. Auto-detection chooses only among downloaded languages. Download or uninstall models in Plugins → TinyASR speech-to-text → Speech recognition models.',
      voiceSummary: '{downloaded} / {total} downloaded',
      voiceLoading: 'Reading TinyASR model status…',
      currentService: 'Current recognition service: {provider}',
      currentLanguage: 'Current recognition language: {language}',
      languageAuto: 'Auto-detect',
      providerMismatch: 'Voice input is not set to TinyASR, so the models below are not used. Open Plugins → Voice input → Recognition service and select TinyASR.',
      languageMismatch: 'The model for the current recognition language, {language}, is not downloaded, so TinyASR is not ready. Download it on the model page or use the preparation button on the official card.',
      autoNoModels: 'The current recognition language is Auto-detect, but no language models are downloaded, so auto-detection cannot be used yet.',
      openModels: 'Open model manager',
      autoCacheTitle: 'Model cache for automatic recognition',
      autoCacheHint: 'How many language models automatic recognition keeps in memory at once. Caching 1 uses the least memory; caching 4 is faster when you switch languages often, but uses more memory. Changes take effect immediately.',
      autoCacheLoading: 'Reading the cache setting…',
      autoCacheUnavailable: 'The cache setting is not available right now (plugin configuration service unavailable).',
      autoCacheCurrent: 'Current: {count} model(s) cached',
      autoCacheSaving: 'Saving…',
      autoCacheReadOnly: 'This configuration is read-only; it cannot be changed here.',
      autoCacheSaveFailed: 'Could not save; the cache size was not changed.',
      autoCacheOption: '{count}',
      personalTitle: 'Personal vocabulary (automatic learning)',
      personalHint: 'Learns terms only from your own directly sent messages after this setting is on, and never scans old messages. Local learning stores only terms, correction mappings, and counts, not original messages or audio. Only when "Organize vocabulary after sending" below is on are this turn\'s user message, assistant reply, and related vocabulary terms sent to the selected auxiliary model; audio is never sent. The vocabulary stays on this computer and never modifies or retrains the recognition models.',
      personalUseHint: 'The vocabulary is used as TinyASR context the next time you dictate. When off, it is neither learned nor used. When terms are available, recognition uses a finer search and is slightly slower.',
      personalToggle: 'Automatic learning',
      personalOn: 'On',
      personalOff: 'Off',
      personalLoading: 'Reading the vocabulary setting…',
      personalUnavailable: 'The vocabulary setting is not available right now (plugin configuration service unavailable).',
      personalReadOnly: 'This configuration is read-only; it cannot be changed here.',
      personalSaving: 'Saving…',
      personalSaveFailed: 'Could not save; the setting was not changed.',
      personalCount: 'Terms learned: {count}; used for the next recognition: {active}.',
      personalEmpty: 'The vocabulary is empty. Send normal messages and it will fill automatically.',
      personalClear: 'Clear vocabulary',
      personalClearConfirm: 'Clear it? This does not turn off automatic learning.',
      personalClearYes: 'Clear',
      personalClearNo: 'Cancel',
      personalClearing: 'Clearing…',
      personalClearFailed: 'Could not clear; the vocabulary was not changed.',
      curatorTitle: 'Automatic vocabulary maintenance after sending',
      curatorHint: 'When enabled, after a reply completes, if your sent message mentions a term in the vocabulary (including one just learned this turn), the plugin sends this turn\'s user message, assistant reply, and related vocabulary text to a separately configured model. It proposes additions, replacements, and removals; the plugin validates them before applying. Audio is never sent, and the call runs asynchronously without blocking recognition or replies.',
      curatorModelHint: 'The maintenance model is controlled by the DSH auxiliary-model task “TinyASR personal vocabulary”: choose a separate model in this plugin\'s detail page; it defaults to the shared auxiliary model.',
      curatorToggle: 'Automatic vocabulary maintenance',
      curatorOn: 'On',
      curatorOff: 'Off',
      curatorSaving: 'Saving…',
      curatorSaveFailed: 'Could not save; the setting was not changed.',
      curatorNeedsLearning: 'Turn on automatic learning above first.',
      curatorUnavailable: 'The DSH auxiliary-model service is unavailable, so vocabulary maintenance cannot run right now.',
      curatorLastChange: 'Last automatic change: {added} added, {replaced} replaced, {removed} removed',
      curatorUndo: 'Undo last automatic change',
      curatorUndoing: 'Undoing…',
      curatorUndoFailed: 'Could not undo; the vocabulary was not changed.',
    }

    function format(template, values) {
      return String(template).replace(/\{(\w+)\}/g, (_, key) => (key in values ? String(values[key]) : '{' + key + '}'))
    }

    /** The Host encodes the downloaded set by placing `auto` between downloaded and remaining languages. */
    function parseStatus(provider) {
      const listed = provider && Array.isArray(provider.languages) ? provider.languages : []
      const marker = listed.indexOf('auto')
      const languages = marker > 0 ? listed.slice(0, marker) : []
      const prep = provider && provider.preparation ? provider.preparation : null
      const error = prep && prep.phase === 'failed' && typeof prep.message === 'string' ? prep.message : ''
      return { languages, error }
    }
    function providerOf(catalog) {
      return catalog && Array.isArray(catalog.providers)
        ? catalog.providers.find((candidate) => candidate.id === PROVIDER_ID)
        : undefined
    }

    function useCatalog(loadCatalog, subscribeCatalog) {
      const [catalog, setCatalog] = React.useState(null)
      const [error, setError] = React.useState('')
      const refresh = React.useCallback(async () => {
        try {
          const next = await loadCatalog()
          setCatalog(next)
          setError('')
        } catch (failure) {
          setError(failure && failure.message ? failure.message : String(failure))
        }
      }, [loadCatalog])
      React.useEffect(() => {
        void refresh()
        if (typeof subscribeCatalog !== 'function') return undefined
        return subscribeCatalog(
          (next) => { setCatalog(next); setError('') },
          (failure) => { setError(failure && failure.message ? failure.message : String(failure)) },
        )
      }, [refresh, subscribeCatalog])
      return { catalog, error, refresh }
    }

    /** Live nativeAutoModels setting shared by both plugin pages. */
    function AutoCacheSetting(props) {
      const t = props.t || ((key) => key)
      const cache = props.autoCache || null
      const form = cache && cache.form ? cache.form : null
      const readSnapshot = () => {
        if (!form || typeof form.getSnapshot !== 'function') return null
        try { return form.getSnapshot() } catch { return null }
      }
      const [snapshot, setSnapshot] = React.useState(readSnapshot)
      const [pending, setPending] = React.useState(0)
      const [failed, setFailed] = React.useState(false)

      React.useEffect(() => {
        if (!form) return undefined
        const update = () => {
          try { setSnapshot(form.getSnapshot()) } catch {}
        }
        update()
        if (typeof form.subscribe !== 'function') return undefined
        return form.subscribe(update)
      }, [form])

      const value = snapshot && snapshot.status === 'ready' && snapshot.value ? snapshot.value.nativeAutoModels : undefined
      const current = typeof value === 'number' ? value : undefined
      const writable = !!(snapshot && snapshot.status === 'ready' && snapshot.writable)
      const saving = pending !== 0
      const choose = (count) => {
        if (!cache || typeof cache.save !== 'function' || !writable || saving || current === count) return
        setPending(count)
        setFailed(false)
        void Promise.resolve(cache.save(count)).then((saved) => {
          setPending(0)
          setFailed(!saved)
        }, () => {
          setPending(0)
          setFailed(true)
        })
      }

      const titleStyle = { margin: '0 0 4px', fontSize: '13px', fontWeight: 600 }
      const textStyle = { margin: '4px 0', fontSize: '12px', lineHeight: 1.6, color: 'var(--dsw-alias-label-secondary)' }
      const warningStyle = { ...textStyle, color: 'var(--dsw-alias-state-error-primary)' }
      const optionStyle = (active, disabled) => ({
        minWidth: '40px', fontSize: '12px', padding: '4px 10px', borderRadius: '6px',
        border: '1px solid ' + (active ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l2)'),
        background: active ? 'var(--dsw-alias-bg-layer-2)' : 'var(--dsw-alias-bg-base)',
        color: 'var(--dsw-alias-label-primary)', fontWeight: active ? 600 : 400,
        cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.55 : 1,
      })
      const status = snapshot ? snapshot.status : 'loading'
      return h('div', {
        style: { marginTop: '12px', padding: '10px 12px', border: '1px solid var(--dsw-alias-border-l2)', borderRadius: '8px', background: 'var(--dsw-alias-bg-base)' },
        'aria-label': t('autoCacheTitle'),
      },
        h('h4', { style: titleStyle }, t('autoCacheTitle')),
        h('p', { style: textStyle }, t('autoCacheHint')),
        form && status === 'loading' && h('p', { style: textStyle, 'aria-live': 'polite' }, t('autoCacheLoading')),
        (!form || status === 'unavailable') && h('p', { style: warningStyle }, t('autoCacheUnavailable')),
        current !== undefined && h('div', { role: 'group', 'aria-label': t('autoCacheTitle'), style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' } },
          [1, 2, 3, 4].map((count) => h('button', {
            key: count,
            type: 'button',
            'aria-pressed': current === count,
            'aria-label': format(t('autoCacheOption'), { count }),
            style: optionStyle(current === count, !writable || saving),
            disabled: !writable || saving,
            onClick: () => choose(count),
          }, format(t('autoCacheOption'), { count }))),
        ),
        current !== undefined && h('p', { style: textStyle, 'aria-live': 'polite' }, format(t('autoCacheCurrent'), { count: current }) + (saving ? ' · ' + t('autoCacheSaving') : '')),
        current !== undefined && snapshot && !snapshot.writable && h('p', { style: textStyle }, t('autoCacheReadOnly')),
        failed && h('p', { style: warningStyle, role: 'alert' }, t('autoCacheSaveFailed')),
      )
    }

    /** Automatic personal vocabulary: toggle, local count, and a clear action. */
    function PersonalLearningSetting(props) {
      const t = props.t || ((key) => key)
      const learning = props.personalLearning || null
      const form = learning && learning.form ? learning.form : null
      const readSnapshot = () => {
        if (!form || typeof form.getSnapshot !== 'function') return null
        try { return form.getSnapshot() } catch { return null }
      }
      const [snapshot, setSnapshot] = React.useState(readSnapshot)
      const [pending, setPending] = React.useState(false)
      const [failed, setFailed] = React.useState(false)
      const [confirming, setConfirming] = React.useState(false)
      const [clearing, setClearing] = React.useState(false)
      const [clearFailed, setClearFailed] = React.useState(false)
      const [curatorPending, setCuratorPending] = React.useState(false)
      const [curatorFailed, setCuratorFailed] = React.useState(false)
      const [undoing, setUndoing] = React.useState(false)
      const [undoFailed, setUndoFailed] = React.useState(false)

      React.useEffect(() => {
        if (!form) return undefined
        const update = () => {
          try { setSnapshot(form.getSnapshot()) } catch {}
        }
        update()
        if (typeof form.subscribe !== 'function') return undefined
        return form.subscribe(update)
      }, [form])

      const value = snapshot && snapshot.status === 'ready' && snapshot.value ? snapshot.value.personalLearning : undefined
      const enabled = value !== false
      const curatorValue = snapshot && snapshot.status === 'ready' && snapshot.value ? snapshot.value.personalCurator : undefined
      const curatorEnabled = curatorValue === true
      const writable = !!(snapshot && snapshot.status === 'ready' && snapshot.writable)
      const status = snapshot ? snapshot.status : 'loading'
      const saving = pending
      const choose = (next) => {
        if (!learning || typeof learning.save !== 'function' || !writable || saving || next === enabled) return
        setPending(true)
        setFailed(false)
        void Promise.resolve(learning.save(next)).then((saved) => {
          setPending(false)
          setFailed(!saved)
        }, () => {
          setPending(false)
          setFailed(true)
        })
      }
      const chooseCurator = (next) => {
        if (!learning || typeof learning.saveCurator !== 'function' || !writable || curatorPending || next === curatorEnabled) return
        setCuratorPending(true)
        setCuratorFailed(false)
        void Promise.resolve(learning.saveCurator(next)).then((saved) => {
          setCuratorPending(false)
          setCuratorFailed(!saved)
        }, () => {
          setCuratorPending(false)
          setCuratorFailed(true)
        })
      }
      const undo = () => {
        if (typeof props.undoPersonal !== 'function' || undoing) return
        setUndoing(true)
        setUndoFailed(false)
        void Promise.resolve(props.undoPersonal()).then(() => {
          setUndoing(false)
        }, () => {
          setUndoing(false)
          setUndoFailed(true)
        })
      }
      const clear = () => {
        if (!learning || typeof learning.clear !== 'function' || clearing) return
        setClearing(true)
        setClearFailed(false)
        void Promise.resolve(learning.clear()).then(() => {
          setClearing(false)
          setConfirming(false)
        }, () => {
          setClearing(false)
          setClearFailed(true)
        })
      }

      const vocab = props.personalLexicon || null
      const countValue = vocab && vocab.count !== undefined && vocab.count !== null ? Number(vocab.count) : NaN
      const activeValue = vocab && vocab.activeCount !== undefined && vocab.activeCount !== null ? Number(vocab.activeCount) : NaN
      const count = Number.isFinite(countValue) ? countValue : undefined
      const active = Number.isFinite(activeValue) ? activeValue : 0
      const lastCurator = vocab && vocab.lastCurator ? vocab.lastCurator : null
      const curatorStatus = props.curatorStatus || null
      const curatorState = curatorStatus && typeof curatorStatus.state === 'string' ? curatorStatus.state : ''
      const curatorUnavailable = curatorState === 'unavailable'
      const titleStyle = { margin: '0 0 4px', fontSize: '13px', fontWeight: 600 }
      const textStyle = { margin: '4px 0', fontSize: '12px', lineHeight: 1.6, color: 'var(--dsw-alias-label-secondary)' }
      const warningStyle = { ...textStyle, color: 'var(--dsw-alias-state-error-primary)' }
      const toggleStyle = (on, disabled) => ({
        display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '12px', padding: '4px 12px',
        borderRadius: '999px', border: '1px solid ' + (on ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l2)'),
        background: on ? 'var(--dsw-alias-bg-layer-2)' : 'var(--dsw-alias-bg-base)',
        color: on ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-secondary)',
        fontWeight: on ? 600 : 400, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.55 : 1,
      })
      const smallButtonStyle = (disabled, danger) => ({
        fontSize: '12px', padding: '4px 12px', borderRadius: '6px',
        border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-bg-base)',
        color: danger ? 'var(--dsw-alias-state-error-primary)' : 'var(--dsw-alias-label-primary)',
        cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.45 : 1, whiteSpace: 'nowrap',
      })

      return h('div', {
        style: { marginTop: '12px', padding: '10px 12px', border: '1px solid var(--dsw-alias-border-l2)', borderRadius: '8px', background: 'var(--dsw-alias-bg-base)' },
        'aria-label': t('personalTitle'),
      },
        h('h4', { style: titleStyle }, t('personalTitle')),
        h('p', { style: textStyle }, t('personalHint')),
        h('p', { style: textStyle }, t('personalUseHint')),
        form && status === 'loading' && h('p', { style: textStyle, 'aria-live': 'polite' }, t('personalLoading')),
        (!form || status === 'unavailable') && h('p', { style: warningStyle }, t('personalUnavailable')),
        form && status === 'ready' && h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '6px' } },
          h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' } }, t('personalToggle')),
          h('button', {
            type: 'button',
            role: 'switch',
            'aria-checked': enabled,
            'aria-label': t('personalToggle'),
            style: toggleStyle(enabled, !writable || saving),
            disabled: !writable || saving,
            onClick: () => { choose(!enabled) },
          }, enabled ? t('personalOn') : t('personalOff')),
          saving && h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)' }, 'aria-live': 'polite' }, t('personalSaving')),
        ),
        count !== undefined && count > 0 && h('p', { style: textStyle, 'aria-live': 'polite' }, format(t('personalCount'), { count, active })),
        count !== undefined && count === 0 && h('p', { style: textStyle, 'aria-live': 'polite' }, t('personalEmpty')),
        snapshot && status === 'ready' && !snapshot.writable && h('p', { style: textStyle }, t('personalReadOnly')),
        form && status === 'ready' && h('div', {
          style: { marginTop: '10px', paddingTop: '8px', borderTop: '1px solid var(--dsw-alias-border-l2)' },
        },
          h('h5', { style: { margin: '0 0 4px', fontSize: '12px', fontWeight: 600 } }, t('curatorTitle')),
          h('p', { style: textStyle }, t('curatorHint')),
          h('p', { style: textStyle }, t('curatorModelHint')),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '6px' } },
            h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' } }, t('curatorToggle')),
            h('button', {
              type: 'button',
              role: 'switch',
              'aria-checked': curatorEnabled,
              'aria-label': t('curatorToggle'),
              style: toggleStyle(curatorEnabled, !writable || curatorPending || !enabled),
              disabled: !writable || curatorPending || !enabled,
              onClick: () => { chooseCurator(!curatorEnabled) },
            }, curatorEnabled ? t('curatorOn') : t('curatorOff')),
            curatorPending && h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)' }, 'aria-live': 'polite' }, t('curatorSaving')),
          ),
          !enabled && h('p', { style: textStyle }, t('curatorNeedsLearning')),
          curatorUnavailable && h('p', { style: warningStyle, role: 'alert' }, t('curatorUnavailable')),
          lastCurator && h('p', { style: textStyle, 'aria-live': 'polite' }, format(t('curatorLastChange'), {
            added: Number.isFinite(Number(lastCurator.added)) ? Number(lastCurator.added) : 0,
            replaced: Number.isFinite(Number(lastCurator.replaced)) ? Number(lastCurator.replaced) : 0,
            removed: Number.isFinite(Number(lastCurator.removed)) ? Number(lastCurator.removed) : 0,
          })),
          lastCurator && h('button', {
            type: 'button',
            style: smallButtonStyle(undoing || clearing, false),
            disabled: undoing || clearing,
            onClick: () => { undo() },
          }, undoing ? t('curatorUndoing') : t('curatorUndo')),
          curatorFailed && h('p', { style: warningStyle, role: 'alert' }, t('curatorSaveFailed')),
          undoFailed && h('p', { style: warningStyle, role: 'alert' }, t('curatorUndoFailed')),
        ),
        count !== undefined && count > 0 && !confirming && h('button', {
          type: 'button',
          style: smallButtonStyle(clearing, true),
          disabled: clearing,
          onClick: () => { setConfirming(true); setClearFailed(false) },
        }, clearing ? t('personalClearing') : t('personalClear')),
        count !== undefined && count > 0 && confirming && h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '4px' } },
          h('span', { role: 'status', style: { flex: '1 1 200px', fontSize: '12px', lineHeight: 1.5, color: 'var(--dsw-alias-label-secondary)' } }, t('personalClearConfirm')),
          h('button', {
            type: 'button',
            style: smallButtonStyle(clearing, true),
            disabled: clearing,
            'aria-label': t('personalClearYes'),
            onClick: () => { clear() },
          }, clearing ? t('personalClearing') : t('personalClearYes')),
          h('button', {
            type: 'button',
            style: smallButtonStyle(clearing, false),
            disabled: clearing,
            'aria-label': t('personalClearNo'),
            onClick: () => { setConfirming(false) },
          }, t('personalClearNo')),
        ),
        failed && h('p', { style: warningStyle, role: 'alert' }, t('personalSaveFailed')),
        clearFailed && h('p', { style: warningStyle, role: 'alert' }, t('personalClearFailed')),
      )
    }

    function ModelManager(props) {
      const t = props.t || ((key) => key)
      const { catalog, error, refresh } = useCatalog(props.loadCatalog, props.subscribeCatalog)
      const [actionError, setActionError] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [confirming, setConfirming] = React.useState('')
      const [removingCode, setRemovingCode] = React.useState('')
      const provider = providerOf(catalog)
      const status = parseStatus(provider)
      const downloaded = new Set(status.languages)
      const offeredCodes = provider && Array.isArray(provider.languages)
        ? LANGUAGES.map(([code]) => code).filter((code) => provider.languages.includes(code))
        : LANGUAGES.map(([code]) => code)
      const languages = offeredCodes.map((code) => [code, languageLabel(t, code)])
      const prep = (provider && provider.preparation) || { phase: 'ready' }
      const activePhase = ['checking', 'loading', 'waking', 'downloading', 'cancelling'].includes(prep.phase)
      const removing = removingCode !== '' && prep.phase === 'checking'

      React.useEffect(() => {
        if (!activePhase) return undefined
        const timer = setInterval(() => { void refresh() }, 1000)
        return () => clearInterval(timer)
      }, [activePhase, refresh])

      React.useEffect(() => {
        if (removingCode && prep.phase !== 'checking') setRemovingCode('')
      }, [removingCode, prep.phase])

      const run = async (action) => {
        setActionError('')
        setBusy(true)
        try {
          await action()
          await refresh()
        } catch (failure) {
          setActionError(failure && failure.message ? failure.message : String(failure))
        } finally {
          setBusy(false)
        }
      }
      const startDownload = (code) => { setConfirming(''); return run(() => props.prepare(code)) }
      const startRemove = (code) => { setConfirming(''); setRemovingCode(code); return run(() => props.remove(code)) }
      const clearPersonalAndRefresh = async () => {
        if (typeof props.clearPersonal !== 'function') return
        await props.clearPersonal()
        await refresh()
      }
      const undoCuratorAndRefresh = async () => {
        if (typeof props.undoCurator !== 'function') return
        await props.undoCurator()
        await refresh()
      }

      const sectionStyle = { marginTop: '16px', padding: '12px 14px', border: '1px solid var(--dsw-alias-border-l2)', borderRadius: '10px', color: 'var(--dsw-alias-label-primary)', background: 'var(--dsw-alias-bg-layer-1)' }
      const titleStyle = { margin: '0 0 6px', fontSize: '14px', fontWeight: 600 }
      const textStyle = { margin: '4px 0', fontSize: '12px', lineHeight: 1.6, color: 'var(--dsw-alias-label-secondary)' }
      const errorStyle = { ...textStyle, color: 'var(--dsw-alias-state-error-primary)' }
      const rowStyle = { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', padding: '7px 0', borderTop: '1px solid var(--dsw-alias-border-l2)' }
      const nameStyle = { flex: 1, fontSize: '13px', minWidth: '140px' }
      const codeStyle = { fontSize: '11px', color: 'var(--dsw-alias-label-tertiary)', marginLeft: '6px' }
      const badgeStyle = (downloadedNow) => ({ fontSize: '11px', padding: '2px 8px', borderRadius: '999px', border: '1px solid var(--dsw-alias-border-l2)', color: downloadedNow ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-tertiary)', whiteSpace: 'nowrap' })
      const buttonStyle = (disabled, danger) => ({ fontSize: '12px', padding: '4px 12px', borderRadius: '6px', border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-bg-base)', color: danger ? 'var(--dsw-alias-state-error-primary)' : 'var(--dsw-alias-label-primary)', cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.45 : 1, whiteSpace: 'nowrap' })
      const locked = activePhase || busy

      const rows = languages.map(([code, label]) => {
        const isDownloaded = downloaded.has(code)
        const isDownloading = prep.phase === 'downloading' && prep.resource === code
        const confirmingThis = confirming === code
        const partners = (SHARED_WITH[code] || []).filter((other) => downloaded.has(other))
        const confirmation = partners.length
          ? format(t('confirmRemoveShared'), { language: label, partners: partners.map((other) => languageLabel(t, other)).join(' / ') })
          : format(t('confirmRemove'), { language: label })
        const children = [
          h('span', { key: 'name', style: nameStyle }, label, h('span', { style: codeStyle }, code)),
          h('span', { key: 'badge', style: badgeStyle(isDownloaded) }, isDownloaded ? t('downloaded') : (isDownloading ? t('downloadingShort') : t('notDownloaded'))),
        ]
        if (confirmingThis) {
          children.push(h('div', { key: 'confirm', style: { flexBasis: '100%', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px', paddingTop: '2px' } },
            h('span', { role: 'status', style: { flex: '1 1 220px', fontSize: '12px', lineHeight: 1.5, color: 'var(--dsw-alias-label-secondary)' } }, confirmation),
            h('button', { key: 'ok', type: 'button', style: buttonStyle(locked, true), disabled: locked, 'aria-label': t('removeConfirm') + ' ' + label, onClick: () => { void startRemove(code) } }, t('removeConfirm')),
            h('button', { key: 'no', type: 'button', style: buttonStyle(false, false), disabled: locked, 'aria-label': t('cancel') + ' ' + label, onClick: () => setConfirming('') }, t('cancel')),
          ))
        } else if (isDownloaded) {
          children.push(h('button', { key: 'rm', type: 'button', style: buttonStyle(locked, true), disabled: locked, 'aria-label': t('remove') + ' ' + label, onClick: () => setConfirming(code) }, t('remove')))
        } else {
          children.push(h('button', { key: 'dl', type: 'button', style: buttonStyle(locked, false), disabled: locked, 'aria-label': t('download') + ' ' + label, onClick: () => { void startDownload(code) } }, isDownloading ? t('downloadingShort') : t('download')))
        }
        return h('div', { key: code, style: rowStyle }, children)
      })

      const providerError = provider ? '' : t('noProvider')
      const failureMessage = actionError || status.error || (prep.phase === 'failed' ? format(t('failed'), { message: prep.message || '' }) : '')

      const sharedGroups = [
        languageLabel(t, 'es') + ' / ' + languageLabel(t, 'pt'),
        languageLabel(t, 'fr') + ' / ' + languageLabel(t, 'de'),
      ]

      return h('section', { style: sectionStyle, 'aria-label': t('title') },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
          h('h3', { style: titleStyle }, t('title')),
          h('span', { style: { flex: 1 } }),
          activePhase && (prep.phase !== 'checking' || removingCode) && h('button', { type: 'button', style: buttonStyle(false, false), 'aria-label': t('cancel'), onClick: () => { void run(() => props.cancel()) } }, t('cancel')),
          h('button', { type: 'button', style: buttonStyle(locked, false), disabled: locked, 'aria-label': t('reload'), onClick: () => { void run(() => props.rescan()) } }, t('reload')),
        ),
        h('p', { style: textStyle }, t('hint')),
        h('p', { style: textStyle }, format(t('sharedHint'), { g1: sharedGroups[0], g2: sharedGroups[1] })),
        h(AutoCacheSetting, { key: 'auto-cache', t, autoCache: props.autoCache }),
        h(PersonalLearningSetting, { key: 'personal-learning', t, personalLearning: props.personalLearning, clearPersonal: clearPersonalAndRefresh, undoPersonal: undoCuratorAndRefresh, curatorStatus: provider ? provider.personalCurator : null, personalLexicon: provider ? provider.personalLexicon : null }),
        error && h('p', { style: errorStyle, role: 'alert' }, format(t('loadFailed'), { message: error })),
        providerError && h('p', { style: errorStyle, role: 'alert' }, providerError),
        provider && h('p', { style: textStyle }, format(t('summary'), { downloaded: downloaded.size, total: languages.length })),
        provider && prep.phase === 'downloading' && h('p', { style: textStyle, 'aria-live': 'polite' }, format(t('downloading'), { language: languageLabel(t, prep.resource) })),
        provider && prep.phase === 'checking' && activePhase && h('p', { style: textStyle, 'aria-live': 'polite' }, removing ? t('removing') : t('loading')),
        busy && !activePhase && h('p', { style: textStyle, 'aria-live': 'polite' }, t('busy')),
        failureMessage && h('p', { style: errorStyle, role: 'alert' }, failureMessage),
        provider && downloaded.size === 0 && !activePhase && h('p', { style: textStyle }, t('noneDownloaded')),
        provider && rows,
        !catalog && !error && h('p', { style: textStyle }, t('loading')),
      )
    }
    function VoiceModelStatus(props) {
      const subject = props.subject
      const relevant = !!(subject && subject.pkg && subject.pkg.name === VOICE_BUNDLE)
      if (!relevant) return null
      return h(VoiceModelStatusBody, props)
    }

    function VoiceModelStatusBody(props) {
      const t = props.t || ((key) => key)
      const { catalog, error, refresh } = useCatalog(props.loadCatalog, props.subscribeCatalog)
      const [actionError, setActionError] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const provider = providerOf(catalog)
      const status = parseStatus(provider)
      const downloaded = new Set(status.languages)
      const offeredCodes = provider && Array.isArray(provider.languages)
        ? LANGUAGES.map(([code]) => code).filter((code) => provider.languages.includes(code))
        : LANGUAGES.map(([code]) => code)
      const languages = offeredCodes.map((code) => [code, languageLabel(t, code)])
      const prep = (provider && provider.preparation) || { phase: 'ready' }
      const activePhase = ['checking', 'loading', 'waking', 'downloading', 'cancelling'].includes(prep.phase)
      const selection = catalog && catalog.selection ? catalog.selection : null
      const selectedProvider = selection && catalog && Array.isArray(catalog.providers)
        ? catalog.providers.find((candidate) => candidate.id === selection.providerId)
        : undefined
      const selectedProviderName = selectedProvider ? selectedProvider.name : (selection ? selection.providerId : '')
      const selectedCode = selection ? selection.language : ''
      const selectedIsTiny = !!selection && selection.providerId === PROVIDER_ID
      const selectedOffered = selectedIsTiny && offeredCodes.includes(selectedCode)
      const providerMismatch = !!selection && !selectedIsTiny
      const selectedMissing = selectedOffered && selectedCode !== 'auto' && !downloaded.has(selectedCode)
      const autoNoModels = selectedIsTiny && selectedCode === 'auto' && downloaded.size === 0
      const selectedLanguageLabel = selectedCode === 'auto'
        ? t('languageAuto')
        : languageLabel(t, selectedCode) + (selectedOffered ? ' · ' + (downloaded.has(selectedCode) ? t('downloaded') : t('notDownloaded')) : '')

      React.useEffect(() => {
        if (!activePhase) return undefined
        const timer = setInterval(() => { void refresh() }, 1000)
        return () => clearInterval(timer)
      }, [activePhase, refresh])

      const rescan = async () => {
        setActionError('')
        setBusy(true)
        try {
          await props.rescan()
          await refresh()
        } catch (failure) {
          setActionError(failure && failure.message ? failure.message : String(failure))
        } finally {
          setBusy(false)
        }
      }
      const clearPersonalAndRefresh = async () => {
        if (typeof props.clearPersonal !== 'function') return
        await props.clearPersonal()
        await refresh()
      }
      const undoCuratorAndRefresh = async () => {
        if (typeof props.undoCurator !== 'function') return
        await props.undoCurator()
        await refresh()
      }
      const sectionStyle = { marginTop: '16px', padding: '12px 14px', border: '1px solid var(--dsw-alias-border-l2)', borderRadius: '10px', color: 'var(--dsw-alias-label-primary)', background: 'var(--dsw-alias-bg-layer-1)' }
      const textStyle = { margin: '4px 0', fontSize: '12px', lineHeight: 1.6, color: 'var(--dsw-alias-label-secondary)' }
      const warningStyle = { ...textStyle, color: 'var(--dsw-alias-state-error-primary)' }
      const badgeStyle = (isDownloaded) => ({ fontSize: '11px', padding: '2px 8px', borderRadius: '999px', border: '1px solid var(--dsw-alias-border-l2)', color: isDownloaded ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-tertiary)', whiteSpace: 'nowrap' })
      const buttonStyle = (disabled) => ({ fontSize: '12px', padding: '4px 12px', borderRadius: '6px', border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)', cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.45 : 1, whiteSpace: 'nowrap' })
      const failureMessage = actionError || status.error
      return h('section', { style: sectionStyle, 'aria-label': t('voiceTitle') },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
          h('h3', { style: { margin: '0 0 6px', fontSize: '14px', fontWeight: 600 } }, t('voiceTitle')),
          h('span', { style: { flex: 1 } }),
          h('button', { type: 'button', style: buttonStyle(busy), disabled: busy, onClick: () => { if (typeof props.openModels === 'function') props.openModels() } }, t('openModels')),
          h('button', { type: 'button', style: buttonStyle(busy), disabled: busy, onClick: () => { void rescan() } }, t('reload')),
        ),
        selection && h('p', { style: textStyle }, format(t('currentService'), { provider: selectedProviderName || '—' })),
        selection && h('p', { style: textStyle }, format(t('currentLanguage'), { language: selectedLanguageLabel })),
        providerMismatch && h('p', { style: warningStyle, role: 'alert' }, t('providerMismatch')),
        selectedMissing && h('p', { style: warningStyle, role: 'alert' }, format(t('languageMismatch'), { language: languageLabel(t, selectedCode) })),
        autoNoModels && h('p', { style: warningStyle, role: 'alert' }, t('autoNoModels')),
        provider === undefined && catalog && h('p', { style: warningStyle, role: 'alert' }, t('noProvider')),
        provider && h('p', { style: textStyle }, format(t('voiceSummary'), { downloaded: downloaded.size, total: languages.length })),
        h(AutoCacheSetting, { key: 'auto-cache', t, autoCache: props.autoCache }),
        h(PersonalLearningSetting, { key: 'personal-learning', t, personalLearning: props.personalLearning, clearPersonal: clearPersonalAndRefresh, undoPersonal: undoCuratorAndRefresh, curatorStatus: provider ? provider.personalCurator : null, personalLexicon: provider ? provider.personalLexicon : null }),
        provider && h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' } },
          languages.map(([code, label]) => h('span', { key: code, style: badgeStyle(downloaded.has(code)) }, label + ' · ' + (downloaded.has(code) ? t('downloaded') : t('notDownloaded')))),
        ),
        failureMessage && h('p', { style: warningStyle, role: 'alert' }, failureMessage),
        h('p', { style: textStyle }, t('voiceHint')),
        !catalog && !error && h('p', { style: textStyle }, t('voiceLoading')),
        error && h('p', { style: warningStyle, role: 'alert' }, format(t('loadFailed'), { message: error })),
      )
    }
    return {
      inject: ['remote', 'remote:speech', 'slots', 'locale', 'configForms'],
      apply(ctx) {
        const dictionaries = {
          zh: withLanguageNames(zh, 'zh'),
          en: withLanguageNames(en, 'en'),
          ja: withLanguageNames(en, 'ja'),
          es: withLanguageNames(en, 'es'),
          fr: withLanguageNames(en, 'fr'),
          de: withLanguageNames(en, 'de'),
          ru: withLanguageNames(en, 'ru'),
          pt: withLanguageNames(en, 'pt'),
        }
        ctx.effect(() => ctx.locale.register(NS, dictionaries))
        const t = ctx.locale.bind(NS)
        let autoCacheForm = null
        try {
          const forms = ctx.configForms || (typeof ctx.get === 'function' ? ctx.get('configForms') : undefined)
          if (forms && typeof forms.get === 'function') autoCacheForm = forms.get(CONFIG_ID)
        } catch {}
        const actions = {
          t,
          autoCache: {
            form: autoCacheForm,
            save: async (count) => {
              if (!autoCacheForm) return false
              try { return await autoCacheForm.set('nativeAutoModels', count) } catch { return false }
            },
          },
          personalLearning: {
            form: autoCacheForm,
            save: async (enabled) => {
              if (!autoCacheForm) return false
              try { return await autoCacheForm.set('personalLearning', enabled) } catch { return false }
            },
            saveCurator: async (enabled) => {
              if (!autoCacheForm) return false
              try { return await autoCacheForm.set('personalCurator', enabled) } catch { return false }
            },
          },
          loadCatalog: async () => {
            const result = await ctx.remote.speech.catalog()
            if (!result.ok) throw result.error
            return result.value
          },
          rescan: async () => {
            const result = await ctx.remote.speech.prepare(PROVIDER_ID, { downloadSource: 'rescan' })
            if (!result.ok) throw result.error
          },
          prepare: async (code) => {
            const result = await ctx.remote.speech.prepare(PROVIDER_ID, { downloadSource: 'lang:' + code })
            if (!result.ok) throw result.error
          },
          clearPersonal: async () => {
            const result = await ctx.remote.speech.prepare(PROVIDER_ID, { downloadSource: PERSONAL_CLEAR_SOURCE })
            if (!result.ok) throw result.error
          },
          undoCurator: async () => {
            const result = await ctx.remote.speech.prepare(PROVIDER_ID, { downloadSource: PERSONAL_UNDO_SOURCE })
            if (!result.ok) throw result.error
          },
          remove: async (code) => {
            const result = await ctx.remote.speech.prepare(PROVIDER_ID, { downloadSource: 'remove:' + code })
            if (!result.ok) throw result.error
          },
          cancel: async () => {
            const result = await ctx.remote.speech.cancelPreparation(PROVIDER_ID)
            if (!result.ok) throw result.error
          },
          subscribeCatalog: (onCatalog, onError) => {
            if (!ctx.remote || typeof ctx.remote.$stream !== 'function') return () => {}
            let disposed = false
            let stream = null
            const fail = (failure) => {
              if (!disposed && typeof onError === 'function') onError(failure)
            }
            try {
              stream = ctx.remote.$stream({
                name: 'TinyASR speech catalog',
                open: (signal) => ctx.remote.speech.follow(signal),
                ended: () => {
                  const error = new Error('TinyASR speech catalog stream ended')
                  error.code = 'gateway/carrier-lost'
                  return error
                },
                carrierFailed: fail,
              })
              void (async () => {
                try {
                  for await (const item of stream) {
                    if (disposed) break
                    if (typeof onCatalog === 'function') onCatalog(item.value)
                    item.accept()
                  }
                } catch (failure) {
                  fail(failure)
                }
              })()
            } catch (failure) {
              fail(failure)
            }
            return () => {
              disposed = true
              try { if (stream && typeof stream.dispose === 'function') void stream.dispose() } catch {}
            }
          },
          openModels: () => {
            try {
              const navigation = ctx.get('pluginNavigation')
              if (navigation && typeof navigation.openBundle === 'function') navigation.openBundle(BUNDLE_ID)
            } catch {}
          },
        }
        ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config',
          key: 'dsh-tinyasr-voice',
          locale: NS,
          inject: () => actions,
        }, ModelManager))
        ctx.slots.inject('plugins.detail.section', () => ctx.slots.register({
          name: 'plugins.detail.section',
          id: 'tinyasr-voice-model-status',
          order: 20,
          locale: NS,
          inject: () => actions,
        }, VoiceModelStatus))
      },
    }
  },
})
