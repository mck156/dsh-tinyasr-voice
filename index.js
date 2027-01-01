/** DSH Host plugin: register a local tinyasr recognizer with speechToText. */
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const WORKER = join(HERE, 'stt_worker.py')
const MODELS_WORKER = join(HERE, 'models_worker.py')
const PROVIDER_ID = 'tinyasr-local'
const ALL_LANGUAGES = ['zh', 'en', 'yue', 'ja', 'ko', 'es', 'fr', 'de', 'ru', 'pt']
const MAX_UPLOAD_BYTES = 32 * 1024 * 1024
const TIMEOUT_MS = 300_000
const STATUS_TIMEOUT_MS = 120_000
const DOWNLOAD_TIMEOUT_MS = 30 * 60 * 1000
const STATUS_START = '<!-- tinyasr-status:start -->'
const STATUS_END = '<!-- tinyasr-status:end -->'
const LANGUAGE_LABELS = {
  auto: '自动检测', zh: '中文', en: 'English', yue: '粤语', ja: '日本語', ko: '한국어',
  es: 'Español', fr: 'Français', de: 'Deutsch', ru: 'Русский', pt: 'Português',
}

export const name = 'tinyasr-speech'
export const inject = ['speechToText']

function stripStatus(text) {
  const startMarker = '\n' + STATUS_START + '\n'
  const endMarker = '\n' + STATUS_END + '\n'
  const start = text.indexOf(startMarker)
  if (start < 0) return text
  const end = text.indexOf(endMarker, start)
  if (end < 0) return text
  return text.slice(0, start) + text.slice(end + endMarker.length)
}

function readNoteBase(file) {
  try {
    if (!file || !existsSync(file)) return null
    return stripStatus(readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

/** Optional local feature: keep a status block at the top of noteFile while TinyASR is selected. */
function downloadedFromSources(sources) {
  return (Array.isArray(sources) ? sources : [])
    .filter((item) => typeof item === 'string' && item.startsWith('model:'))
    .map((item) => item.slice(6))
}

function updateStatusNote(snapshot, file) {
  if (!file) return
  const base = readNoteBase(file)
  if (base === null) return
  let next = base
  if (snapshot?.selection?.providerId === PROVIDER_ID) {
    const provider = (snapshot.providers || []).find((p) => p.id === PROVIDER_ID)
    const language = LANGUAGE_LABELS[snapshot.selection.language] ?? snapshot.selection.language ?? '自动检测'
    const displayName = provider?.name || 'TinyASR'
    const ready = downloadedFromSources(provider?.downloadSources).map((code) => LANGUAGE_LABELS[code] ?? code).join('、') || '（无，请在插件详情页下载）'
    const body = [
      '> **当前语音识别：' + displayName + '（本地离线）** ｜ 识别语言：' + language,
      '> 已下载语言：' + ready,
      '> 自动识别：按停顿分段判语种，只在已下载的语言之间切换（同一句内混说仍不保证准确）。',
      '>',
      '> 本段由 tinyasr 语音输入插件自动维护：在 Plugins → Voice input 里切换识别服务或语言后会自动更新；切换到其它识别服务或停用本插件时自动移除，恢复原文。',
    ].join('\n')
    const block = '\n' + STATUS_START + '\n' + body + '\n' + STATUS_END + '\n'
    const heading = base.match(/^#[^\n]*\n/)
    next = heading ? heading[0] + block + base.slice(heading[0].length) : block + base
  }
  try {
    if (next !== readFileSync(file, 'utf8')) writeFileSync(file, next)
  } catch {}
}

function clearStatusNote(file) {
  if (!file) return
  const base = readNoteBase(file)
  if (base === null) return
  try {
    if (base !== readFileSync(file, 'utf8')) writeFileSync(file, base)
  } catch {}
}

function runProcess(command, args, env, options = {}) {
  const { signal, timeoutMs = TIMEOUT_MS } = options
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(signal.reason ?? new Error('Aborted')); return }
    const child = spawn(command, args, { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    let stdout = ''
    let stderr = ''
    let settled = false
    const finish = (fn) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      fn()
    }
    const onAbort = () => {
      try { child.kill() } catch {}
      finish(() => reject(signal.reason ?? new Error('Aborted')))
    }
    const timer = setTimeout(() => {
      try { child.kill() } catch {}
      finish(() => reject(new Error('tinyasr helper timed out')))
    }, timeoutMs)
    signal?.addEventListener('abort', onAbort, { once: true })
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => { stdout += chunk })
    child.stderr.on('data', (chunk) => { if (stderr.length < 8192) stderr += chunk })
    child.on('error', (error) => finish(() => reject(error)))
    child.on('close', (code) => finish(() => resolve({ code, stdout, stderr })))
  })
}

function parseModelStatus(stdout, offered) {
  const line = stdout.trim().split(/\r?\n/).filter(Boolean).pop() ?? ''
  const parsed = JSON.parse(line)
  const languages = Array.isArray(parsed.languages) ? parsed.languages.filter((code) => offered.includes(code)) : []
  return { languages, support: Boolean(parsed.support) }
}

export function apply(ctx, config = {}) {
  const python = typeof config.python === 'string' && config.python.trim()
    ? config.python.trim()
    : (process.env.TINYASR_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'))
  const modelDir = typeof config.modelDir === 'string' && config.modelDir.trim()
    ? config.modelDir.trim()
    : (process.env.TINYASR_MODEL_DIR || '')
  const noteFile = typeof config.noteFile === 'string' ? config.noteFile.trim() : ''
  const requested = Array.isArray(config.languages) && config.languages.length ? config.languages : ALL_LANGUAGES
  const offered = [...new Set(requested.filter((code) => typeof code === 'string' && ALL_LANGUAGES.includes(code)))]
  const childEnv = {
    ...process.env,
    ...(modelDir ? { TINYASR_MODEL_DIR: modelDir } : {}),
    PYTHONIOENCODING: 'utf-8',
    PYTHONUTF8: '1',
  }

  let downloaded = []
  let disposed = false
  let unregister = null
  let registrationQueue = Promise.resolve()
  let activeDownload = null
  let lastError = ''
  let prepState = { phase: 'checking', startedAt: Date.now() }
  const prepListeners = new Set()

  function publishPreparation() {
    for (const listener of [...prepListeners]) {
      try { listener() } catch {}
    }
  }
  function setPreparation(state) {
    prepState = state
    publishPreparation()
  }

  // DSH's provider view has no per-language availability field. Keep every offered language in
  // info.languages so the Voice input language menu keeps all categories, and carry the actually
  // downloaded set in info.downloadSources as model:<code> tokens for our own model page. The
  // official voice UI only renders downloadSources as a source picker while a provider can be
  // prepared; our readiness invariant keeps that list empty in those phases.
  function statusSources() {
    const sources = downloaded.map((code) => 'model:' + code)
    if (lastError) sources.push('error:' + lastError.replace(/\s+/g, ' ').slice(0, 300))
    return sources
  }

  function buildProvider() {
    return {
      info: {
        id: PROVIDER_ID,
        name: 'TinyASR',
        location: 'host-local',
        languages: ['auto', ...offered],
        downloadSources: statusSources(),
        setupEstimate: {
          recommendedDiskBytes: 500 * 1024 * 1024,
          expectedMemoryBytes: 256 * 1024 * 1024,
          minimumMinutes: 1,
          maximumMinutes: 30,
        },
      },
      preparation: {
        snapshot: () => ({ ...prepState }),
        subscribe(listener) {
          prepListeners.add(listener)
          return () => prepListeners.delete(listener)
        },
        prepare(options) {
          void startPreparation(options).catch(async (error) => {
            if (!disposed) await failPreparation(error instanceof Error ? error.message : String(error))
          })
        },
        cancel() {
          return cancelPreparation()
        },
      },
      transcribe(input, signal) {
        return new Promise((resolve, reject) => {
          if (signal.aborted) { reject(signal.reason ?? new Error('Aborted')); return }
          if (input.audio.byteLength > MAX_UPLOAD_BYTES) { reject(new Error('Recording is too large for the tinyasr worker')); return }
          if (downloaded.length === 0) {
            reject(new Error('TinyASR 模型还没有下载。请到 插件（Plugins）→ TinyASR 本地语音转写 → 语音识别模型 下载。/ No TinyASR models are downloaded. Open Plugins → TinyASR speech-to-text → Speech recognition models to download.'))
            return
          }
          if (input.language && input.language !== 'auto' && !downloaded.includes(input.language)) {
            const label = LANGUAGE_LABELS[input.language] ?? input.language
            reject(new Error('TinyASR 的 ' + label + ' 模型未下载，请在 插件（Plugins）→ TinyASR 本地语音转写 → 语音识别模型 下载后再用。/ The ' + label + ' model for TinyASR is not downloaded. Download it in Plugins → TinyASR speech-to-text → Speech recognition models.'))
            return
          }
          const started = Date.now()
          const child = spawn(python, [WORKER, input.language], {
            env: { ...childEnv, TINYASR_LANGUAGES: downloaded.join(',') },
            stdio: ['pipe', 'pipe', 'pipe'],
            windowsHide: true,
          })
          let stdout = ''
          let stderr = ''
          let settled = false
          const finish = (fn) => {
            if (settled) return
            settled = true
            clearTimeout(timer)
            signal.removeEventListener('abort', onAbort)
            fn()
          }
          const onAbort = () => {
            try { child.kill() } catch {}
            finish(() => reject(signal.reason ?? new Error('Aborted')))
          }
          const timer = setTimeout(() => {
            try { child.kill() } catch {}
            finish(() => reject(new Error('tinyasr worker timed out')))
          }, TIMEOUT_MS)
          signal.addEventListener('abort', onAbort, { once: true })
          child.stdout.setEncoding('utf8')
          child.stderr.setEncoding('utf8')
          child.stdout.on('data', (chunk) => { stdout += chunk })
          child.stderr.on('data', (chunk) => { if (stderr.length < 8192) stderr += chunk })
          child.on('error', (error) => finish(() => reject(error)))
          child.on('close', (code) => {
            finish(() => {
              if (signal.aborted) { reject(signal.reason ?? new Error('Aborted')); return }
              if (code !== 0) {
                reject(new Error('tinyasr worker exited with code ' + code + ': ' + (stderr.trim().slice(0, 2000) || 'no diagnostics')))
                return
              }
              try {
                const line = stdout.trim().split(/\r?\n/).filter(Boolean).pop() ?? ''
                const parsed = JSON.parse(line)
                const text = typeof parsed.text === 'string' ? parsed.text : ''
                const audioSeconds = Number(parsed.audio_seconds)
                resolve({
                  text,
                  audioSeconds: Number.isFinite(audioSeconds) && audioSeconds > 0 ? audioSeconds : Math.max(0, (input.audio.byteLength - 44) / 32000),
                  inferenceSeconds: (Date.now() - started) / 1000,
                })
              } catch (error) {
                reject(new Error('tinyasr worker returned invalid output (' + error.message + '): ' + stdout.trim().slice(0, 500)))
              }
            })
          })
          child.stdin.on('error', () => {})
          child.stdin.end(Buffer.from(input.audio.buffer, input.audio.byteOffset, input.audio.byteLength))
        })
      },
    }
  }

  function refreshProvider() {
    registrationQueue = registrationQueue.then(async () => {
      if (disposed) return
      const old = unregister
      unregister = null
      if (old) await old()
      if (disposed) return
      unregister = ctx.speechToText.register(buildProvider())
    }).catch((error) => {
      console.warn('[tinyasr-speech] provider refresh failed:', error instanceof Error ? error.message : String(error))
    })
    return registrationQueue
  }

  async function queryModelStatus() {
    const result = await runProcess(python, [MODELS_WORKER, 'status'], childEnv, { timeoutMs: STATUS_TIMEOUT_MS })
    if (result.code !== 0) throw new Error(result.stderr.trim().slice(0, 1000) || ('models_worker exited with code ' + result.code))
    return parseModelStatus(result.stdout, offered)
  }

  async function cancelPreparation() {
    const active = activeDownload
    if (!active) return
    active.controller.abort(new Error('Preparation cancelled'))
    try { await active.promise } catch {}
  }

  async function failPreparation(message) {
    // A failed phase makes the official voice card show downloadSources as source choices. Only use
    // that phase when nothing is downloaded, so the status tokens never leak into the official UI.
    if (downloaded.length > 0) {
      lastError = message
      await refreshProvider()
      setPreparation({ phase: 'ready' })
    } else {
      lastError = ''
      await refreshProvider()
      setPreparation({ phase: 'failed', message })
    }
  }

  async function startPreparation(options) {
    if (disposed || activeDownload) return
    const source = options && typeof options.downloadSource === 'string' ? options.downloadSource : ''
    let targets, removing = false
    const hadError = lastError
    lastError = ''
    if (source === 'rescan') {
      setPreparation({ phase: 'checking', startedAt: Date.now() })
      try {
        downloaded = (await queryModelStatus()).languages
        lastError = ''
        await refreshProvider()
      } catch (error) {
        if (!disposed) await failPreparation(error instanceof Error ? error.message : String(error))
        return
      }
      if (!activeDownload) setPreparation({ phase: downloaded.length ? 'ready' : 'unprepared' })
      return
    }
    if (source.startsWith('remove:')) {
      const code = source.slice(7)
      if (!offered.includes(code)) {
        await failPreparation('Unknown TinyASR language: ' + code)
        return
      }
      if (!downloaded.includes(code)) {
        if (hadError) await refreshProvider()
        setPreparation({ phase: downloaded.length ? 'ready' : 'unprepared' })
        return
      }
      targets = [code]
      removing = true
    } else if (source.startsWith('lang:')) {
      const code = source.slice(5)
      if (!offered.includes(code)) {
        await failPreparation('Unknown TinyASR language: ' + code)
        return
      }
      targets = downloaded.includes(code) ? [] : [code]
    } else {
      // Generic "Download and prepare" (Voice input page): only download the saved language, never everything.
      let language = 'auto'
      try { language = ctx.speechToText.snapshot().selection.language } catch {}
      if (language !== 'auto' && offered.includes(language) && !downloaded.includes(language)) targets = [language]
      else {
        await failPreparation('请在 插件（Plugins）→ TinyASR 本地语音转写 → 语音识别模型 中下载语言模型。/ Open Plugins → TinyASR speech-to-text → Speech recognition models and download a language model.')
        return
      }
    }
    if (targets.length === 0) {
      if (hadError) await refreshProvider()
      setPreparation({ phase: downloaded.length ? 'ready' : 'unprepared' })
      return
    }
    const controller = new AbortController()
    const entry = { controller, language: targets[0], promise: null }
    const task = (async () => {
      let failure = null
      try {
        for (const code of targets) {
          if (controller.signal.aborted) break
          if (removing) setPreparation({ phase: 'checking', startedAt: Date.now() })
          else setPreparation({ phase: 'downloading', resource: code, completedBytes: 0 })
          try {
            const result = await runProcess(python, [MODELS_WORKER, removing ? 'remove' : 'download', code], childEnv, {
              signal: controller.signal,
              timeoutMs: removing ? STATUS_TIMEOUT_MS : DOWNLOAD_TIMEOUT_MS,
            })
            if (result.code !== 0) throw new Error(result.stderr.trim().slice(0, 1000) || ('models_worker exited with code ' + result.code))
            const status = parseModelStatus(result.stdout, offered)
            downloaded = status.languages
            lastError = ''
            await refreshProvider()
          } catch (error) {
            if (controller.signal.aborted) break
            failure = error
            break
          }
        }
      } finally {
        if (activeDownload === entry) activeDownload = null
      }
      if (controller.signal.aborted) {
        lastError = ''
        try {
          // A cancelled download or removal may already have changed the files; pick up the truth.
          downloaded = (await queryModelStatus()).languages
        } catch {}
        await refreshProvider()
        setPreparation({ phase: downloaded.length ? 'ready' : 'unprepared' })
        return
      }
      if (failure) {
        await failPreparation(failure instanceof Error ? failure.message : String(failure))
        return
      }
      await refreshProvider()
      setPreparation({ phase: downloaded.length ? 'ready' : 'unprepared' })
    })()
    entry.promise = task
    activeDownload = entry
    await task
  }
  ctx.effect(() => {
    unregister = ctx.speechToText.register(buildProvider())
    const lifetime = new AbortController()
    if (noteFile) {
      void (async () => {
        try {
          for await (const snapshot of ctx.speechToText.follow(lifetime.signal)) updateStatusNote(snapshot, noteFile)
        } catch (error) {
          if (!lifetime.signal.aborted) console.warn('[tinyasr-speech] status note watcher stopped:', error instanceof Error ? error.message : String(error))
        }
      })()
    }
    void (async () => {
      try {
        const status = await queryModelStatus()
        if (disposed) return
        downloaded = status.languages
        await refreshProvider()
        if (!disposed && !activeDownload) setPreparation(downloaded.length ? { phase: 'ready' } : { phase: 'unprepared' })
      } catch (error) {
        if (!disposed) setPreparation({ phase: 'failed', message: error instanceof Error ? error.message : String(error) })
      }
    })()
    return async () => {
      disposed = true
      lifetime.abort()
      if (activeDownload) {
        try { activeDownload.controller.abort(new Error('Plugin disposed')) } catch {}
      }
      const old = unregister
      unregister = null
      if (old) await old()
      if (noteFile) clearStatusNote(noteFile)
    }
  })
}
