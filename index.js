/** DSH Host plugin: register a local tinyasr recognizer with speechToText. */
import { spawn } from 'node:child_process'
import z from '@deepseek-ai/schemastery'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createPersonalLexicon } from './personal_lexicon.js'
import { buildCuratorRequest, parseCuratorProposal, requestCuratorProposal } from './personal_curator.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const MODELS_WORKER = join(HERE, 'models_worker.py')
const NATIVE_WORKER = join(HERE, 'native', 'win32-x64', 'tinyasr-worker.exe')
const NATIVE_AUTO_WORKER = join(HERE, 'native', 'win32-x64', 'tinyasr-worker-auto.exe')
const NATIVE_PLATFORM = process.platform === 'win32' && process.arch === 'x64'
const PROVIDER_ID = 'tinyasr-local'
const ALL_LANGUAGES = ['zh', 'en', 'yue', 'ja', 'ko', 'es', 'fr', 'de', 'ru', 'pt']
const MAX_UPLOAD_BYTES = 32 * 1024 * 1024
const PERSONAL_CLEAR_SOURCE = 'personal-clear'
const PERSONAL_UNDO_SOURCE = 'personal-undo-curator'
const VOCABULARY_TASK = {
  id: 'tinyasr-vocabulary',
  label: {
    en: 'TinyASR personal vocabulary',
    zh: 'TinyASR 个人词库',
    ja: 'TinyASR パーソナル語彙',
    de: 'TinyASR persönliches Vokabular',
    es: 'Vocabulario personal de TinyASR',
    fr: 'Vocabulaire personnel TinyASR',
    pt: 'Vocabulário pessoal do TinyASR',
    ru: 'Личный словарь TinyASR',
  },
  defaultModel: 'auxiliary',
  defaultEffort: 'lowest',
  notice: 'sessionLog',
}
const CURATOR_TIMEOUT_MS = 45_000
const CURATOR_MAX_BACKLOG = 8
const TIMEOUT_MS = 300_000
const STATUS_TIMEOUT_MS = 120_000
const DOWNLOAD_TIMEOUT_MS = 30 * 60 * 1000
const STATUS_START = '<!-- tinyasr-status:start -->'
const STATUS_END = '<!-- tinyasr-status:end -->'
const LANGUAGE_LABELS = {
  auto: '自动识别', zh: '中文', en: '英语', yue: '粤语', ja: '日语', ko: '韩语',
  es: '西班牙语', fr: '法语', de: '德语', ru: '俄语', pt: '葡萄牙语',
}
const LANGUAGE_LABELS_EN = {
  auto: 'detect automatically', zh: 'Chinese', en: 'English', yue: 'Cantonese', ja: 'Japanese', ko: 'Korean',
  es: 'Spanish', fr: 'French', de: 'German', ru: 'Russian', pt: 'Portuguese',
}

function autoModelCount(value, fallback = 1) {
  const parsed = Number.parseInt(String(value ?? ''), 10)
  return Number.isFinite(parsed) ? Math.min(4, Math.max(1, parsed)) : fallback
}
function envAutoModelCount() {
  return autoModelCount(process.env.TINYASR_NATIVE_AUTO_MODELS, 1)
}
const DEFAULT_NATIVE_AUTO_MODELS = envAutoModelCount()

export const name = 'tinyasr-speech'
export const inject = ['speechToText']
export const Config = z.object({
  python: z.string().default(''),
  modelDir: z.string().default(''),
  languages: z.array(z.string()).default([]),
  noteFile: z.string().default(''),
  nativeAutoModels: z.natural().min(1).max(4).default(DEFAULT_NATIVE_AUTO_MODELS).volatile(),
  personalLearning: z.boolean().default(true).volatile(),
  personalCurator: z.boolean().default(false).volatile(),
})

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
function downloadedFromProvider(provider) {
  // info.languages is ordered as [downloaded languages, auto, remaining languages] by this provider.
  const languages = Array.isArray(provider?.languages) ? provider.languages : []
  const marker = languages.indexOf('auto')
  return marker > 0 ? languages.slice(0, marker) : []
}

function updateStatusNote(snapshot, file) {
  if (!file) return
  const base = readNoteBase(file)
  if (base === null) return
  let next = base
  if (snapshot?.selection?.providerId === PROVIDER_ID) {
    const provider = (snapshot.providers || []).find((p) => p.id === PROVIDER_ID)
    const language = LANGUAGE_LABELS[snapshot.selection.language] ?? snapshot.selection.language ?? '自动识别'
    const displayName = provider?.name || 'TinyASR'
    const ready = downloadedFromProvider(provider).map((code) => LANGUAGE_LABELS[code] ?? code).join('、') || '（无，请在插件详情页下载）'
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
  const nativeRaw = parsed.native && typeof parsed.native === 'object' ? parsed.native : null
  const nativeModels = {}
  if (nativeRaw?.models && typeof nativeRaw.models === 'object') {
    for (const code of offered) {
      const model = nativeRaw.models[code]
      if (model && typeof model.language === 'string' && model.language && typeof model.model === 'string' && model.model) {
        nativeModels[code] = { language: model.language, model: model.model }
      }
    }
  }
  const native = nativeRaw ? {
    dll: typeof nativeRaw.dll === 'string' ? nativeRaw.dll : '',
    vad: typeof nativeRaw.vad === 'string' ? nativeRaw.vad : '',
    languageId: typeof nativeRaw.languageId === 'string' ? nativeRaw.languageId : '',
    paragraph: typeof nativeRaw.paragraph === 'string' ? nativeRaw.paragraph : '',
    models: nativeModels,
  } : null
  return { languages, support: Boolean(parsed.support), native }
}

function parseTranscription(stdout, audioLength) {
  const line = stdout.trim().split(/\r?\n/).filter(Boolean).pop() ?? ''
  try {
    const parsed = JSON.parse(line)
    const text = typeof parsed.text === 'string' ? parsed.text : ''
    const audioSeconds = Number(parsed.audio_seconds)
    return {
      text,
      audioSeconds: Number.isFinite(audioSeconds) && audioSeconds > 0 ? audioSeconds : Math.max(0, (audioLength - 44) / 32000),
    }
  } catch (error) {
    throw new Error('tinyasr worker returned invalid output (' + error.message + '): ' + stdout.trim().slice(0, 500))
  }
}

function runTranscription(command, args, env, audio, signal) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(signal.reason ?? new Error('Aborted')); return }
    const child = spawn(command, args, { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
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
      const error = new Error('tinyasr worker timed out')
      error.tinyasrTimeout = true
      finish(() => reject(error))
    }, TIMEOUT_MS)
    signal.addEventListener('abort', onAbort, { once: true })
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => { stdout += chunk })
    child.stderr.on('data', (chunk) => { if (stderr.length < 8192) stderr += chunk })
    child.on('error', (error) => finish(() => reject(error)))
    child.on('close', (code) => finish(() => {
      if (signal.aborted) { reject(signal.reason ?? new Error('Aborted')); return }
      if (code !== 0) {
        reject(new Error('tinyasr worker exited with code ' + code + ': ' + (stderr.trim().slice(0, 2000) || 'no diagnostics')))
        return
      }
      try { resolve(parseTranscription(stdout, audio.length)) } catch (error) { reject(error) }
    }))
    child.stdin.on('error', () => {})
    child.stdin.end(audio)
  })
}

export function apply(ctx, config = {}) {
  const python = typeof config.python === 'string' && config.python.trim()
    ? config.python.trim()
    : (process.env.TINYASR_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'))
  const modelDir = typeof config.modelDir === 'string' && config.modelDir.trim()
    ? config.modelDir.trim()
    : (process.env.TINYASR_MODEL_DIR || '')
  const nativeDefaultThreads = String(Math.min(4, Math.max(1, cpus().length || 1)))
  const noteFile = typeof config.noteFile === 'string' ? config.noteFile.trim() : ''
  const requested = Array.isArray(config.languages) && config.languages.length ? config.languages : ALL_LANGUAGES
  const offered = [...new Set(requested.filter((code) => typeof code === 'string' && ALL_LANGUAGES.includes(code)))]
  const hostEnv = { ...process.env }
  // Context is owned by the Host so disabling the vocabulary cannot leak inherited values.
  delete hostEnv.TINYASR_CONTEXT_TITLE
  delete hostEnv.TINYASR_CONTEXT_DESCRIPTION
  const childEnv = {
    ...hostEnv,
    ...(modelDir ? { TINYASR_MODEL_DIR: modelDir } : {}),
    PYTHONIOENCODING: 'utf-8',
    PYTHONUTF8: '1',
  }
  const personal = createPersonalLexicon()
  let registeredInfo = null
  let curatorSupport = 'pending'
  let curatorEpoch = 0
  let curatorBacklog = 0
  let curatorQueue = Promise.resolve()
  const curatorStates = new Map()
  const curatorLifetime = new AbortController()
  let vocabularySlotPromise = null

  let downloaded = []
  let nativeInfo = null
  let disposed = false
  let unregister = null
  let registrationQueue = Promise.resolve()
  let activeDownload = null
  let latestSelection = null
  let selectionKey = ''
  let initialStatusLoaded = false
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

  function personalLearningEnabled() {
    const value = config.personalLearning
    if (value && typeof value.get === 'function') return value.get() !== false
    return value !== false
  }

  function personalCuratorEnabled() {
    const value = config.personalCurator
    if (value && typeof value.get === 'function') return value.get() === true
    return value === true
  }

  function serviceOf(name) {
    try { return typeof ctx.get === 'function' ? ctx.get(name) : undefined } catch { return undefined }
  }

  function personalStatus() {
    return personal.snapshot()
  }

  function personalCuratorStatus() {
    return { available: curatorSupport === 'ready', state: curatorSupport }
  }

  // Publishing the unchanged preparation state is enough to make the official
  // speech catalog re-read provider.info (which carries the vocabulary counts).
  function publishPersonalStatus() {
    if (!registeredInfo) return
    registeredInfo.personalLexicon = personalStatus()
    registeredInfo.personalCurator = personalCuratorStatus()
    publishPreparation()
  }

  function extractTextContent(content) {
    return (Array.isArray(content) ? content : [])
      .filter((block) => block && block.type === 'text' && typeof block.text === 'string')
      .map((block) => block.text)
      .join('\n')
  }

  function directUserText(data) {
    if (!data || !data.source || data.source.kind !== 'user') return ''
    // A browser prompt echoes its prompt RPC identity. Automated goal/attachment
    // follow-ups use source.kind 'user' without that identity, so they are skipped.
    if (typeof data.source.rpcId !== 'string' || !data.source.rpcId) return ''
    return extractTextContent(data.content)
  }

  function curatorState(sessionId) {
    let state = curatorStates.get(sessionId)
    if (!state) {
      state = { route: null, turn: null }
      curatorStates.set(sessionId, state)
    }
    return state
  }

  function startVocabularySlot() {
    if (vocabularySlotPromise) return vocabularySlotPromise
    const service = serviceOf('auxiliaryModel')
    if (!service) {
      if (curatorSupport !== 'unavailable') {
        curatorSupport = 'unavailable'
        if (!disposed) publishPersonalStatus()
      }
      // Do not cache this miss: the auxiliary-model service can start after this plugin.
      return Promise.resolve(null)
    }
    vocabularySlotPromise = (async () => {
      try {
        let AuxiliaryModel = null
        try {
          const module = await import('@deepseek-ai/dsh-auxiliary-model')
          AuxiliaryModel = module?.AuxiliaryModel
        } catch {}
        if (disposed) return null
        const owner = AuxiliaryModel || service.constructor
        if (!owner || typeof owner.bindSlot !== 'function') {
          curatorSupport = 'unavailable'
          if (!disposed) publishPersonalStatus()
          return null
        }
        const slot = owner.bindSlot(ctx, VOCABULARY_TASK, 'bundle')
        if (!slot || typeof slot.resolve !== 'function') {
          curatorSupport = 'unavailable'
          if (!disposed) publishPersonalStatus()
          return null
        }
        curatorSupport = 'ready'
        if (!disposed) publishPersonalStatus()
        return slot
      } catch (error) {
        curatorSupport = 'unavailable'
        if (!disposed) {
          console.warn('[tinyasr-speech] vocabulary curator model setup failed:', error instanceof Error ? error.message : String(error))
          publishPersonalStatus()
        }
        return null
      }
    })()
    return vocabularySlotPromise
  }

  function enqueueCuratorJob(job) {
    if (disposed || !personalCuratorEnabled() || !personalLearningEnabled()) return
    if (curatorBacklog >= CURATOR_MAX_BACKLOG) {
      console.warn('[tinyasr-speech] vocabulary curator is busy; skipping a completed turn')
      return
    }
    curatorBacklog += 1
    curatorQueue = curatorQueue.then(async () => {
      try {
        if (disposed || job.epoch !== curatorEpoch || !personalCuratorEnabled() || !personalLearningEnabled()) return
        if (!personal.referencesText(job.userText)) return
        await runCuratorJob(job, job.epoch)
      } catch (error) {
        if (!disposed) console.warn('[tinyasr-speech] vocabulary curator failed:', error instanceof Error ? error.message : String(error))
      } finally {
        curatorBacklog -= 1
      }
    })
  }

  async function runCuratorJob(job, epoch) {
    const slot = await startVocabularySlot()
    if (!slot) return
    const llm = serviceOf('llm')
    if (!llm) return
    if (disposed || epoch !== curatorEpoch || !personalCuratorEnabled() || !personalLearningEnabled()) return
    if (!personal.referencesText(job.userText)) return
    const request = buildCuratorRequest({
      userText: job.userText, assistantText: job.assistantText, lexicon: personal.exportData(),
    })
    const signal = AbortSignal.any([curatorLifetime.signal, AbortSignal.timeout(CURATOR_TIMEOUT_MS)])
    let response
    try {
      response = await requestCuratorProposal({
        llm, slot, primary: job.route, system: request.system, prompt: request.prompt, signal,
      })
    } catch (error) {
      if (signal.aborted && signal.reason && signal.reason.name === 'TimeoutError') {
        if (!disposed) console.warn('[tinyasr-speech] vocabulary curator timed out')
        return
      }
      throw error
    }
    if (disposed || epoch !== curatorEpoch || !personalCuratorEnabled() || !personalLearningEnabled()) return
    const proposal = parseCuratorProposal(response.text)
    if (!proposal) {
      if (!disposed) console.warn('[tinyasr-speech] vocabulary curator returned invalid JSON; vocabulary left unchanged')
      return
    }
    const route = response.route
    const model = route && route.provider && route.model ? route.provider + '/' + route.model : null
    const summary = personal.applyCurator(proposal, {
      userText: job.userText, assistantText: job.assistantText, now: Date.now(), model,
    })
    if (summary) publishPersonalStatus()
  }

  function observeCuratorEvent(session, event) {
    if (!session || typeof session.id !== 'string' || !event) return
    if (event.type === 'turn/start') {
      const state = curatorState(session.id)
      state.turn = { userTexts: [], assistantTexts: [], route: state.route }
      return
    }
    if (event.type === 'request/header') {
      const header = event.data && event.data.header && event.data.header.config
      if (header && typeof header.provider === 'string' && typeof header.model === 'string') {
        const state = curatorState(session.id)
        state.route = { provider: header.provider, model: header.model }
        if (state.turn) state.turn.route = state.route
      }
      return
    }
    if (event.type === 'user/message') {
      const text = directUserText(event.data)
      if (!text.trim()) return
      const state = curatorState(session.id)
      if (!state.turn) state.turn = { userTexts: [], assistantTexts: [], route: state.route }
      state.turn.userTexts.push(text)
      return
    }
    if (event.type === 'assistant/message') {
      const state = curatorStates.get(session.id)
      if (!state || !state.turn || event.data?.interrupted || event.data?.message?.interrupted) return
      const text = extractTextContent(event.data?.message?.content)
      if (text.trim()) state.turn.assistantTexts.push(text)
      return
    }
    if (event.type !== 'turn/end') return
    const state = curatorStates.get(session.id)
    if (!state) return
    const turn = state.turn
    state.turn = null
    if (!turn || event.data?.reason?.kind !== 'completed') return
    const userText = turn.userTexts.join('\n').trim()
    const assistantText = turn.assistantTexts.join('\n\n').trim()
    if (!userText || !assistantText) return
    if (!personalCuratorEnabled() || !personalLearningEnabled()) return
    if (!personal.referencesText(userText)) return
    enqueueCuratorJob({ userText, assistantText, route: turn.route || state.route || null, epoch: curatorEpoch })
  }

  function handleSessionEvent(session, event) {
    if (disposed || !event) return
    if (session && session.header && session.header.origin === 'subagent') return
    try { observeCuratorEvent(session, event) } catch (error) {
      if (!disposed) console.warn('[tinyasr-speech] vocabulary curator event handling failed:', error instanceof Error ? error.message : String(error))
    }
    if (event.type !== 'user/message') return
    const text = directUserText(event.data)
    if (!text.trim()) return
    if (!personalLearningEnabled()) return
    if (personal.learn(text) > 0) publishPersonalStatus()
  }

  // DSH's provider view has no per-language availability field. The official Voice input language
  // menu ignores provider language order (it renders a fixed preferred order), so this provider
  // encodes its downloaded set as [downloaded..., 'auto', remaining...] in info.languages. Our own
  // client and status note split at 'auto' to recover the set. This keeps all language categories
  // in the official menu without putting internal markers in downloadSources.
  function encodeLanguages() {
    const ready = offered.filter((code) => downloaded.includes(code))
    const rest = offered.filter((code) => !downloaded.includes(code))
    return [...ready, 'auto', ...rest]
  }

  function phaseForSelection(selection) {
    if (!selection || selection.providerId !== PROVIDER_ID) return downloaded.length > 0 ? 'ready' : 'unprepared'
    const language = selection.language
    if (!language || language === 'auto' || !offered.includes(language)) return downloaded.length > 0 ? 'ready' : 'unprepared'
    return downloaded.includes(language) ? 'ready' : 'unprepared'
  }

  function currentSelection() {
    try { return ctx.speechToText.snapshot().selection } catch { return latestSelection }
  }

  function applyReadyPhase() {
    setPreparation({ phase: phaseForSelection(currentSelection()) })
  }

  function applyModelStatus(status) {
    downloaded = status.languages
    nativeInfo = status.native
    initialStatusLoaded = true
  }

  // Recognition is native C only. Model scanning, downloads, and removals use the
  // plugin's bundled Python helper, model manifest, and tinyasr.dll.
  function nativeUnavailable(detail) {
    throw new Error('TinyASR 原生识别组件不可用（' + detail + '）。请确认插件文件完整，并确认内置的 tinyasr.dll 与模型文件存在。/ TinyASR native recognition is unavailable (' + detail + '). Check the plugin files and the bundled tinyasr.dll and model files exist.')
  }

  function nativeInvocation(language) {
    if (!NATIVE_PLATFORM) nativeUnavailable('requires Windows x64')
    if (!nativeInfo) nativeUnavailable('model status is not ready')
    const model = nativeInfo.models?.[language]
    if (!model || !nativeInfo.dll || !nativeInfo.vad) nativeUnavailable('missing model paths')
    if (!existsSync(NATIVE_WORKER)) nativeUnavailable('missing tinyasr-worker.exe')
    if (!existsSync(nativeInfo.dll)) nativeUnavailable('missing tinyasr.dll')
    if (!existsSync(nativeInfo.vad)) nativeUnavailable('missing VAD model')
    if (!existsSync(model.model)) nativeUnavailable('missing language model')
    const args = [
      model.language,
      model.model,
      nativeInfo.vad,
      nativeInfo.paragraph && existsSync(nativeInfo.paragraph) ? nativeInfo.paragraph : '-',
    ]
    const threads = nativeThreads()
    if (threads) args.push(threads)
    return { executable: NATIVE_WORKER, args, env: { TINYASR_DLL: nativeInfo.dll } }
  }

  function nativeAutoInvocation() {
    if (!NATIVE_PLATFORM) nativeUnavailable('requires Windows x64')
    if (!nativeInfo) nativeUnavailable('model status is not ready')
    if (!nativeInfo.dll || !nativeInfo.vad || !nativeInfo.languageId) nativeUnavailable('missing model paths')
    if (!existsSync(NATIVE_AUTO_WORKER)) nativeUnavailable('missing tinyasr-worker-auto.exe')
    if (!existsSync(nativeInfo.dll)) nativeUnavailable('missing tinyasr.dll')
    if (!existsSync(nativeInfo.vad)) nativeUnavailable('missing VAD model')
    if (!existsSync(nativeInfo.languageId)) nativeUnavailable('missing tinylid model')
    const parts = []
    for (const code of ALL_LANGUAGES) {
      if (!downloaded.includes(code)) continue
      const model = nativeInfo.models?.[code]
      if (!model) nativeUnavailable('no native model for ' + code)
      if (!existsSync(model.model)) nativeUnavailable('missing language model')
      parts.push(model.language, model.model)
    }
    if (parts.length === 0) nativeUnavailable('no downloaded language models')
    const threads = nativeThreads() || nativeDefaultThreads
    const paragraph = nativeInfo.paragraph && existsSync(nativeInfo.paragraph) ? nativeInfo.paragraph : '-'
    return {
      executable: NATIVE_AUTO_WORKER,
      args: [nativeInfo.vad, nativeInfo.languageId, paragraph, threads, ...parts],
      env: { TINYASR_DLL: nativeInfo.dll, TINYASR_MAX_MODELS: String(nativeAutoModels()) },
    }
  }

  function nativeThreads() {
    const value = String(process.env.TINYASR_THREADS ?? '').trim()
    return /^[1-9]\d*$/.test(value) ? value : ''
  }

  function nativeAutoModels() {
    const raw = config.nativeAutoModels
    const value = raw && typeof raw.get === 'function' ? raw.get() : raw
    return autoModelCount(value, envAutoModelCount())
  }

  function busyPhase() {
    return ['checking', 'loading', 'waking', 'downloading', 'cancelling'].includes(prepState.phase)
  }

  function observeSelection(snapshot) {
    const selection = snapshot?.selection
    if (selection) latestSelection = selection
    const key = selection ? JSON.stringify([selection.providerId, selection.language]) : ''
    if (key === selectionKey) return
    selectionKey = key
    if (!initialStatusLoaded || activeDownload || busyPhase()) return
    setPreparation({ phase: phaseForSelection(selection) })
  }

  function buildProvider() {
    const info = {
      id: PROVIDER_ID,
      name: 'TinyASR',
      location: 'host-local',
      languages: encodeLanguages(),
      personalLexicon: personalStatus(),
      personalCurator: personalCuratorStatus(),
      setupEstimate: {
        // The official Voice input UI always formats this as GB. Round decimal byte values
        // keep its display to 0.5 GB / 0.25 GB instead of long binary-derived decimals.
        recommendedDiskBytes: 500_000_000,
        expectedMemoryBytes: 250_000_000,
        minimumMinutes: 1,
        maximumMinutes: 30,
      },
    }
    registeredInfo = info
    return {
      info,
      preparation: {
        snapshot: () => ({ ...prepState }),
        subscribe(listener) {
          prepListeners.add(listener)
          return () => prepListeners.delete(listener)
        },
        prepare(options) {
          if (options && options.downloadSource === PERSONAL_UNDO_SOURCE) {
            try {
              if (personal.undoCurator()) publishPersonalStatus()
            } catch (error) {
              console.warn('[tinyasr-speech] personal vocabulary undo failed:', error instanceof Error ? error.message : String(error))
            }
            return
          }
          if (options && options.downloadSource === PERSONAL_CLEAR_SOURCE) {
            curatorEpoch += 1
            try {
              personal.clear()
              publishPersonalStatus()
            } catch (error) {
              console.warn('[tinyasr-speech] personal lexicon clear failed:', error instanceof Error ? error.message : String(error))
            }
            return
          }
          void startPreparation(options).catch(async (error) => {
            if (!disposed) await failPreparation(error instanceof Error ? error.message : String(error))
          })
        },
        cancel() {
          return cancelPreparation()
        },
      },
      async transcribe(input, signal) {
        if (signal.aborted) throw signal.reason ?? new Error('Aborted')
        if (input.audio.byteLength > MAX_UPLOAD_BYTES) throw new Error('Recording is too large for the tinyasr worker')
        if (downloaded.length === 0) {
          throw new Error('TinyASR 模型还没有下载。请到 插件（Plugins）→ TinyASR 本地语音转写 → 语音识别模型 下载。/ No TinyASR models are downloaded. Open Plugins → TinyASR speech-to-text → Speech recognition models to download.')
        }
        if (input.language && input.language !== 'auto' && !downloaded.includes(input.language)) {
          const labelZh = LANGUAGE_LABELS[input.language] ?? input.language
          const labelEn = LANGUAGE_LABELS_EN[input.language] ?? input.language
          throw new Error('TinyASR 的 ' + labelZh + ' 模型未下载，请在 插件（Plugins）→ TinyASR 本地语音转写 → 语音识别模型 下载后再用。/ The ' + labelEn + ' model for TinyASR is not downloaded. Download it in Plugins → TinyASR speech-to-text → Speech recognition models.')
        }
        const started = Date.now()
        const audio = Buffer.from(input.audio.buffer, input.audio.byteOffset, input.audio.byteLength)
        const native = input.language === 'auto' ? nativeAutoInvocation() : nativeInvocation(input.language)
        const personalContext = personalLearningEnabled() ? personal.context() : { title: '', description: '' }
        const contextEnv = {}
        if (personalContext.title) contextEnv.TINYASR_CONTEXT_TITLE = personalContext.title
        if (personalContext.description) contextEnv.TINYASR_CONTEXT_DESCRIPTION = personalContext.description
        const result = await runTranscription(native.executable, native.args, { ...childEnv, ...native.env, ...contextEnv }, audio, signal)
        return { ...result, inferenceSeconds: (Date.now() - started) / 1000 }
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
    // A failed phase shows the error on the official preparation card. No download source
    // choices appear because this provider deliberately exposes no downloadSources.
    setPreparation({ phase: 'failed', message })
  }

  async function startPreparation(options) {
    if (disposed || activeDownload) return
    const source = options && typeof options.downloadSource === 'string' ? options.downloadSource : ''
    let targets, removing = false
    if (source === 'rescan') {
      setPreparation({ phase: 'checking', startedAt: Date.now() })
      try {
        applyModelStatus(await queryModelStatus())
        await refreshProvider()
      } catch (error) {
        if (!disposed) await failPreparation(error instanceof Error ? error.message : String(error))
        return
      }
      if (!disposed && !activeDownload) applyReadyPhase()
      return
    }
    if (source.startsWith('remove:')) {
      const code = source.slice(7)
      if (!offered.includes(code)) {
        await failPreparation('Unknown TinyASR language: ' + code)
        return
      }
      if (!downloaded.includes(code)) {
        applyReadyPhase()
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
      // Generic "Download and prepare" (Voice input page): download only the saved explicit
      // language. In auto mode the provider can only recover if at least one model is downloaded.
      const selection = currentSelection()
      const language = selection?.language ?? 'auto'
      if (language !== 'auto' && offered.includes(language) && !downloaded.includes(language)) {
        targets = [language]
      } else if (phaseForSelection(selection) === 'ready') {
        applyReadyPhase()
        return
      } else {
        await failPreparation('请在 插件（Plugins）→ TinyASR 本地语音转写 → 语音识别模型 中下载语言模型。/ Open Plugins → TinyASR speech-to-text → Speech recognition models and download a language model.')
        return
      }
    }
    if (targets.length === 0) {
      applyReadyPhase()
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
            applyModelStatus(parseModelStatus(result.stdout, offered))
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
        try {
          // A cancelled download or removal may already have changed the files; pick up the truth.
          applyModelStatus(await queryModelStatus())
        } catch (error) {
          if (!disposed) await failPreparation(error instanceof Error ? error.message : String(error))
          return
        }
        await refreshProvider()
        if (!disposed) applyReadyPhase()
        return
      }
      if (failure) {
        await failPreparation(failure instanceof Error ? failure.message : String(failure))
        return
      }
      await refreshProvider()
      if (!disposed) applyReadyPhase()
    })()
    entry.promise = task
    activeDownload = entry
    await task
  }
  ctx.effect(() => {
    const offSession = typeof ctx.on === 'function' ? ctx.on('session/event', handleSessionEvent) : () => {}
    const offDisposed = typeof ctx.on === 'function'
      ? ctx.on('session/disposed', (session) => { if (session && typeof session.id === 'string') curatorStates.delete(session.id) })
      : () => {}
    unregister = ctx.speechToText.register(buildProvider())
    void startVocabularySlot()
    const lifetime = new AbortController()
    void (async () => {
      try {
        for await (const snapshot of ctx.speechToText.follow(lifetime.signal)) {
          observeSelection(snapshot)
          updateStatusNote(snapshot, noteFile)
        }
      } catch (error) {
        if (!lifetime.signal.aborted) console.warn('[tinyasr-speech] speech selection watcher stopped:', error instanceof Error ? error.message : String(error))
      }
    })()
    void (async () => {
      try {
        const status = await queryModelStatus()
        if (disposed) return
        applyModelStatus(status)
        await refreshProvider()
        if (!disposed && !activeDownload) applyReadyPhase()
      } catch (error) {
        if (!disposed && !activeDownload) await failPreparation(error instanceof Error ? error.message : String(error))
      }
    })()
    return async () => {
      disposed = true
      if (typeof offSession === 'function') offSession()
      if (typeof offDisposed === 'function') offDisposed()
      curatorLifetime.abort(new Error('Plugin disposed'))
      curatorStates.clear()
      personal.dispose()
      lifetime.abort()
      if (activeDownload) {
        try { activeDownload.controller.abort(new Error('Plugin disposed')) } catch {}
      }
      const old = unregister
      unregister = null
      if (old) await old()
      if (noteFile) clearStatusNote(noteFile)
      registeredInfo = null
    }
  })
}
