window.__ModuleLoader__.load({
  id: 'dsh-tinyasr-speech',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'tinyasrSpeech'
    const PROVIDER_ID = 'tinyasr-local'
    const LANGUAGES = [
      ['zh', '中文'], ['en', 'English'], ['yue', '粤语'], ['ja', '日本語'], ['ko', '한국어'],
      ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['ru', 'Русский'], ['pt', 'Português'],
    ]
    const LABELS = Object.fromEntries(LANGUAGES)
    const zh = {
      title: '语音识别模型',
      hint: '模型只在点击“下载”后获取，不会在识别时自动下载。未下载的语言不会出现在 Voice input 的识别语言列表里；自动检测也只在已下载的语言之间判断。首次下载任意语言会一并下载共用的 VAD、语种识别和分段模型。',
      summary: '已下载 {downloaded} / {total} 个语言模型',
      downloaded: '已下载',
      notDownloaded: '未下载',
      download: '下载',
      downloadingShort: '下载中…',
      downloading: '正在下载：{language}',
      cancel: '取消',
      reload: '刷新',
      failed: '下载失败：{message}',
      noProvider: '找不到 TinyASR provider（请确认官方 Voice input 插件已启用）。',
      loadFailed: '读取模型状态失败：{message}',
      noneDownloaded: '还没有下载任何语言模型。下载一个语言后即可在语音输入里选择它。',
      loading: '正在读取模型状态…',
    }
    const en = {
      title: 'Speech recognition models',
      hint: 'Models are downloaded only when you click Download; recognition never downloads them automatically. Languages without a model are not offered in Voice input, and auto-detection only chooses among downloaded languages. Downloading any language also fetches the shared VAD, language-ID and paragraph models.',
      summary: '{downloaded} / {total} language models downloaded',
      downloaded: 'Downloaded',
      notDownloaded: 'Not downloaded',
      download: 'Download',
      downloadingShort: 'Downloading…',
      downloading: 'Downloading: {language}',
      cancel: 'Cancel',
      reload: 'Refresh',
      failed: 'Download failed: {message}',
      noProvider: 'TinyASR provider not found (is the official Voice input plugin enabled?).',
      loadFailed: 'Could not read model status: {message}',
      noneDownloaded: 'No language models downloaded yet. Download one to choose it in Voice input.',
      loading: 'Reading model status…',
    }
    const noop = () => {}

    function format(template, values) {
      return String(template).replace(/\{(\w+)\}/g, (_, key) => (key in values ? String(values[key]) : '{' + key + '}'))
    }

    function ModelManager(props) {
      const t = props.t || ((key) => key)
      const [catalog, setCatalog] = React.useState(null)
      const [error, setError] = React.useState('')
      const [actionError, setActionError] = React.useState('')
      const [busy, setBusy] = React.useState(false)

      const refresh = React.useCallback(async () => {
        try {
          const next = await props.loadCatalog()
          setCatalog(next)
          setError('')
        } catch (failure) {
          setError(failure && failure.message ? failure.message : String(failure))
        }
      }, [props.loadCatalog])

      React.useEffect(() => { void refresh() }, [refresh])

      const provider = catalog && Array.isArray(catalog.providers)
        ? catalog.providers.find((candidate) => candidate.id === PROVIDER_ID)
        : undefined
      const downloaded = new Set(((provider && provider.languages) || []).filter((code) => code !== 'auto'))
      const prep = (provider && provider.preparation) || { phase: 'ready' }
      const activePhase = ['checking', 'loading', 'waking', 'downloading', 'cancelling'].includes(prep.phase)

      React.useEffect(() => {
        if (!activePhase) return undefined
        const timer = setInterval(() => { void refresh() }, 1000)
        return () => clearInterval(timer)
      }, [activePhase, refresh])

      const startDownload = async (code) => {
        setActionError('')
        setBusy(true)
        try {
          await props.prepare(code)
          await refresh()
        } catch (failure) {
          setActionError(failure && failure.message ? failure.message : String(failure))
        } finally {
          setBusy(false)
        }
      }
      const cancelDownload = async () => {
        setActionError('')
        try {
          await props.cancel()
          await refresh()
        } catch (failure) {
          setActionError(failure && failure.message ? failure.message : String(failure))
        }
      }

      const sectionStyle = { marginTop: '16px', padding: '12px 14px', border: '1px solid var(--dsw-alias-border-primary, rgba(127,127,127,0.25))', borderRadius: '10px', color: 'var(--dsw-alias-label-primary, inherit)', background: 'var(--dsw-alias-bg-secondary, transparent)' }
      const titleStyle = { margin: '0 0 6px', fontSize: '14px', fontWeight: 600 }
      const textStyle = { margin: '4px 0', fontSize: '12px', lineHeight: 1.6, opacity: 0.85 }
      const rowStyle = { display: 'flex', alignItems: 'center', gap: '10px', padding: '7px 0', borderTop: '1px solid var(--dsw-alias-border-primary, rgba(127,127,127,0.18))' }
      const nameStyle = { flex: 1, fontSize: '13px' }
      const codeStyle = { fontSize: '11px', opacity: 0.55, marginLeft: '6px' }
      const badgeStyle = (downloadedNow) => ({ fontSize: '11px', padding: '2px 8px', borderRadius: '999px', border: '1px solid var(--dsw-alias-border-primary, rgba(127,127,127,0.3))', opacity: downloadedNow ? 0.9 : 0.7 })
      const buttonStyle = (disabled) => ({ fontSize: '12px', padding: '4px 12px', borderRadius: '6px', border: '1px solid var(--dsw-alias-border-primary, rgba(127,127,127,0.4))', background: 'var(--dsw-alias-bg-primary, transparent)', color: 'inherit', cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.45 : 1 })

      const rows = LANGUAGES.map(([code, label]) => {
        const isDownloaded = downloaded.has(code)
        const isActive = prep.phase === 'downloading' && prep.resource === code
        const canDownload = !isDownloaded && !activePhase && !busy
        return h('div', { key: code, style: rowStyle },
          h('span', { style: nameStyle }, label, h('span', { style: codeStyle }, code)),
          h('span', { style: badgeStyle(isDownloaded) }, isDownloaded ? t('downloaded') : (isActive ? t('downloadingShort') : t('notDownloaded'))),
          !isDownloaded && h('button', {
            type: 'button',
            style: buttonStyle(!canDownload),
            disabled: !canDownload,
            onClick: () => { if (canDownload) void startDownload(code) },
          }, isActive ? t('downloadingShort') : t('download')),
        )
      })

      const providerError = provider ? '' : t('noProvider')
      const failureMessage = actionError || (prep.phase === 'failed' ? format(t('failed'), { message: prep.message || '' }) : '')

      return h('section', { style: sectionStyle, 'aria-label': t('title') },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
          h('h3', { style: titleStyle }, t('title')),
          h('span', { style: { flex: 1 } }),
          activePhase && h('button', { type: 'button', style: buttonStyle(false), onClick: () => { void cancelDownload() } }, t('cancel')),
          h('button', { type: 'button', style: buttonStyle(false), onClick: () => { void refresh() } }, t('reload')),
        ),
        h('p', { style: textStyle }, t('hint')),
        error && h('p', { style: { ...textStyle, color: 'var(--dsw-alias-label-danger, #c0392b)' }, role: 'alert' }, format(t('loadFailed'), { message: error })),
        providerError && h('p', { style: { ...textStyle, opacity: 0.9 }, role: 'alert' }, providerError),
        provider && h('p', { style: textStyle }, format(t('summary'), { downloaded: downloaded.size, total: LANGUAGES.length })),
        provider && prep.phase === 'downloading' && h('p', { style: textStyle, 'aria-live': 'polite' }, format(t('downloading'), { language: LABELS[prep.resource] || prep.resource })),
        failureMessage && h('p', { style: { ...textStyle, color: 'var(--dsw-alias-label-danger, #c0392b)' }, role: 'alert' }, failureMessage),
        provider && downloaded.size === 0 && !activePhase && h('p', { style: textStyle }, t('noneDownloaded')),
        provider && rows,
        !catalog && !error && h('p', { style: textStyle }, t('loading')),
      )
    }

    return {
      inject: ['remote', 'remote:speech', 'slots', 'locale'],
      apply(ctx) {
        const dictionaries = { zh, en, ja: en, es: en, fr: en, de: en, ru: en, pt: en }
        ctx.effect(() => ctx.locale.register(NS, dictionaries))
        const t = ctx.locale.bind(NS)
        const actions = {
          t,
          loadCatalog: async () => {
            const result = await ctx.remote.speech.catalog()
            if (!result.ok) throw result.error
            return result.value
          },
          prepare: async (code) => {
            const result = await ctx.remote.speech.prepare(PROVIDER_ID, { downloadSource: 'lang:' + code })
            if (!result.ok) throw result.error
          },
          cancel: async () => {
            const result = await ctx.remote.speech.cancelPreparation(PROVIDER_ID)
            if (!result.ok) throw result.error
          },
        }
        ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config',
          key: 'dsh-tinyasr-speech',
          locale: NS,
          inject: () => actions,
        }, ModelManager))
      },
    }
  },
})