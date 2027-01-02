/**
 * Local personal vocabulary learned from the user's own sent messages.
 *
 * Only extracted terms, counts, and timestamps are persisted. Raw message text is
 * never stored. The vocabulary is used as TinyASR context bias at recognition
 * time; it is not a model fine-tune and it never changes the language models.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const PERSONAL_LEXICON_VERSION = 2
export const PERSONAL_LEXICON_MAX_TERMS = 1200
export const PERSONAL_LEXICON_MAX_TERM_CHARS = 48
export const PERSONAL_CONTEXT_MAX_TITLE_WORDS = 48
export const PERSONAL_CONTEXT_MAX_DESCRIPTION_WORDS = 64
export const PERSONAL_CONTEXT_MAX_CHARS = 3072
export const PERSONAL_CURATOR_MAX_ADDS = 4
export const PERSONAL_CURATOR_MAX_REPLACES = 4
export const PERSONAL_CURATOR_MAX_REMOVES = 2
export const PERSONAL_CURATOR_MIN_CONFIDENCE = 0.7

const MAX_MESSAGE_CHARS = 20000
const MAX_CONTEXT_WORD_CHARS = 32
const MAX_COUNT = 1_000_000
const MAX_SAVE_DELAY_MS = 700
const MAX_FILE_BYTES = 2 * 1024 * 1024
const MAX_HAN_SEGMENTS = 6
const MAX_HAN_CHARS = 12
const HAN_FUNCTION_CHARS = new Set('的了呢吗吧啊呀哇哦嗯着过们这那哪很就都也还把被给对向从到在与我你他她它及或但而之其不没要有会让使等和来试看做弄搞用')
const HAN_STOPWORDS = new Set([
  '我们', '你们', '他们', '她们', '它们', '咱们', '自己', '大家', '别人',
  '这个', '那个', '这些', '那些', '这样', '那样', '这里', '那里', '哪里',
  '这么', '那么', '什么', '怎么', '怎样', '为什么', '如何', '多少', '几个',
  '一个', '一些', '一下', '一起', '一直', '一种', '一样', '已经', '正在',
  '现在', '目前', '刚才', '后来', '以后', '以前', '之前', '之后', '时候',
  '时间', '今天', '明天', '昨天', '然后', '但是', '可是', '不过', '因为',
  '所以', '如果', '或者', '还是', '虽然', '尽管', '而且', '并且', '以及',
  '另外', '此外', '其实', '确实', '当然', '可能', '应该', '需要', '可以',
  '能够', '必须', '不要', '不会', '不能', '没有', '不是', '就是', '只是',
  '还有', '对于', '关于', '通过', '根据', '按照', '为了', '由于', '作为',
  '成为', '包括', '例如', '比如', '等等', '哪个', '每个', '所有', '任何',
  '其他', '其它', '别的', '东西', '事情', '地方', '方面', '部分', '内容',
  '情况', '问题', '方法', '方式', '结果', '原因', '目的', '作用', '效果',
  '功能', '使用', '进行', '处理', '实现', '支持', '开始', '结束', '继续',
  '完成', '确认', '检查', '测试', '更新', '修改', '创建', '删除', '添加',
  '设置', '配置', '文件', '目录', '路径', '用户', '消息', '文本', '语言',
  '中文', '英文', '英语', '语音', '识别', '模型', '插件', '系统', '程序',
  '数据', '信息', '参数', '选项', '默认', '自动', '手动', '简单', '复杂',
  '重要', '主要', '基本', '一般', '具体', '实际', '直接', '非常', '比较',
  '很多', '更多', '以后', '之前', '之后', '当前', '目前', '个人', '这个',
  '话', '说', '问', '让', '给', '帮', '请', '嗯', '啊', '呢', '吧',
  '来试', '试试', '看看', '请用', '顺便', '帮我', '帮忙', '请问', '麻烦', '你好', '谢谢',
  '能否', '可不可以', '是不是', '有没有', '能不能', '要不要', '会不会', '对不对', '好不好', '行不行', '怎么样',
  '打开', '关闭', '查看', '显示', '发送', '输入', '下载', '上传', '安装', '卸载', '启动', '运行', '执行',
  '调用', '返回', '生成', '写出', '给出', '告诉', '解释', '说明', '总结', '分析', '排查', '修复', '解决',
  '改进', '优化', '重命名', '移动', '复制', '新建', '保存', '读取', '加载', '构建', '编译', '验证', '推出',
  '科技', '公司', '集团', '有限', '网络', '上下文', '提示词',
  '记住', '学习', '记录', '提取', '积累', '维护', '升级', '清理', '清空', '重置', '启用', '禁用',
  '选择', '切换', '介绍一下', '告诉我', '帮我', '了解一下', '看一下', '查一下', '试一下',
])
const GENERIC_FILE_EXTENSIONS = new Set(('tzf onnx tpar bin dll exe wav mp3 png jpg jpeg gif webp zip gz rar 7z pdf docx xlsx pptx yml yaml toml lock log tmp cache pdb lib obj').split(' '))
const EN_STOPWORDS = new Set((
  'a an the and or but if then else for with without from to of in on at by as is are was were be been being am do does did done doing have has had having ' +
  'will would shall should can could may might must not no yes ok okay this that these those there here who whom whose which what when where why how ' +
  'all any both each few more most other some such than too very just only also again once now already still yet ever never always often sometimes ' +
  'about above across after against along among around before behind below beneath beside between beyond during except inside into near off out outside over past per since through throughout till toward under underneath until up upon within ' +
  'i me my mine myself we us our ours ourselves you your yours yourself yourselves he him his himself she her hers herself it its itself they them their theirs themselves ' +
  'let lets please thanks thank hi hello hey oh ah um uh yeah yep nope sorry ' +
  'use uses used using get gets got getting make makes made making need needs needed want wants wanted know knows knew known think thinks thought ' +
  'see sees saw seen look looks looked try tries tried go goes went going come comes came take takes took give gives gave say says said tell tells told ' +
  'ask asks asked work works worked working help helps helped find finds found keep keeps kept put puts set sets show shows showed start starts started ' +
  'run runs ran running call calls called check checks checked read reads write writes wrote written open opens opened close closes closed add adds added ' +
  'remove removes removed change changes changed update updates updated create creates created delete deletes deleted ' +
  'good new old first last next right left long short high low big small large little great best better bad same different full empty closed true false ' +
  'sure able available possible important main basic simple easy hard difficult actual real current recent previous following above below ' +
  'going gonna wanna gotta kinda sorta isn\'t aren\'t wasn\'t weren\'t won\'t wouldn\'t can\'t cannot couldn\'t didn\'t doesn\'t don\'t hasn\'t hadn\'t ' +
  'shouldn\'t mustn\'t needn\'t mightn\'t shan\'t it\'s that\'s there\'s they\'d they\'ll they\'re they\'ve who\'s what\'s where\'s when\'s why\'s how\'s let\'s i\'d i\'ll i\'m i\'ve ' +
  'he\'d he\'ll he\'s she\'d she\'ll she\'s we\'d we\'ll we\'re we\'ve you\'d you\'ll you\'re you\'ve'
).split(/\s+/))

let wordSegmenter = null
if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
  try { wordSegmenter = new Intl.Segmenter('zh', { granularity: 'word' }) } catch {}
}

function codePointLength(value) {
  return [...value].length
}

function hasHan(value) {
  return /\p{Script=Han}/u.test(value)
}

function isPureHan(value) {
  return /^\p{Script=Han}+$/u.test(value)
}

function isStopword(term) {
  const key = term.toLowerCase()
  return EN_STOPWORDS.has(key) || HAN_STOPWORDS.has(term)
}

function upperCount(value) {
  let count = 0
  for (const ch of value) if (/\p{Lu}/u.test(ch)) count++
  return count
}

function kindStrength(kind) {
  return kind === 'technical' ? 3 : kind === 'cjk' ? 2 : 1
}

function classifyTerm(term) {
  if (isPureHan(term)) return 'cjk'
  if (/[_0-9./+#@-]/.test(term)) return 'technical'
  const letters = [...term].filter((ch) => /\p{L}/u.test(ch))
  if (letters.length >= 2 && letters.every((ch) => /\p{Lu}/u.test(ch))) return 'technical'
  if (letters.some((ch, index) => index > 0 && /\p{Lu}/u.test(ch))) return 'technical'
  return 'word'
}

function normalizeTerm(raw) {
  if (typeof raw !== 'string') return ''
  let term = raw.normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!term || codePointLength(term) > PERSONAL_LEXICON_MAX_TERM_CHARS) return ''
  return term
}

function cleanContextWord(raw) {
  if (typeof raw !== 'string') return ''
  const word = raw.trim()
  if (!word) return ''
  const length = codePointLength(word)
  if (length < 3 || length > MAX_CONTEXT_WORD_CHARS) return ''
  if (!/^[\p{L}\p{N}']+$/u.test(word)) return ''
  let letters = 0
  let digits = 0
  for (const ch of word) {
    if (/\p{L}/u.test(ch)) letters++
    else if (/\p{N}/u.test(ch)) digits++
  }
  if (letters < 2 || digits > 2) return ''
  if (isStopword(word)) return ''
  if (GENERIC_FILE_EXTENSIONS.has(word.toLowerCase())) return ''
  return word
}

/** Split a stored term into words TinyASR can bias. A known multi-word phrase stays together. */
export function contextChunks(term) {
  const value = normalizeTerm(term)
  if (!value) return []
  if (/\s/.test(value)) {
    const words = value.split(' ').map(cleanContextWord)
    if (words.length >= 2 && words.length <= 3 && words.every(Boolean)) return [words.join(' ')]
  }
  return value.split(/[^\p{L}\p{N}']+/u).map(cleanContextWord).filter(Boolean)
}

function cleanMessageText(text) {
  if (typeof text !== 'string') return ''
  let value = text.slice(0, MAX_MESSAGE_CHARS)
  value = value.replace(/```[\s\S]*?```/g, ' ')
  value = value.replace(/`([^`\n]{1,200})`/g, ' $1 ')
  value = value.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
  value = value.replace(/\[([^\]]{1,200})\]\([^)]*\)/g, ' $1 ')
  value = value.replace(/https?:\/\/[^\s<>()]+/gi, ' ')
  value = value.replace(/\bwww\.[^\s<>()]+/gi, ' ')
  value = value.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, ' ')
  value = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
  return value
}

function parseLatinTokens(value) {
  const pattern = /(?<![A-Za-z0-9])[A-Za-z][A-Za-z0-9]*(?:[._\-/+@#][A-Za-z0-9]+)*/g
  const out = []
  for (const match of value.matchAll(pattern)) out.push(match[0])
  return out
}

function parsePhrases(value) {
  const pattern = /(?<![A-Za-z0-9])[A-Z][A-Za-z0-9]*(?:[ \t]+[A-Z][A-Za-z0-9]*){1,2}(?![A-Za-z0-9])/g
  const out = []
  for (const match of value.matchAll(pattern)) {
    let words = match[0].split(/[ \t]+/).filter(Boolean)
    while (words.length && isStopword(words[0])) words.shift()
    while (words.length && isStopword(words[words.length - 1])) words.pop()
    if (words.length < 2) continue
    if (words.some(isStopword)) continue
    if (!words.every((word) => cleanContextWord(word) === word)) continue
    const phrase = words.join(' ')
    if (codePointLength(phrase) <= PERSONAL_LEXICON_MAX_TERM_CHARS) out.push(phrase)
  }
  return out
}

function hanSegments(run) {
  if (!wordSegmenter) return [run]
  const segments = []
  for (const item of wordSegmenter.segment(run)) {
    if (item.isWordLike && isPureHan(item.segment)) segments.push(item.segment)
  }
  return segments.length ? segments : [run]
}

function isHanStopSegment(segment) {
  if (HAN_STOPWORDS.has(segment)) return true
  return codePointLength(segment) === 1 && HAN_FUNCTION_CHARS.has(segment)
}

/** Extract the useful terms from one sent message. The raw message is not returned. */
export function extractTermCandidates(text) {
  const cleaned = cleanMessageText(text)
  if (!cleaned.trim()) return []
  const found = new Map()
  function add(raw, forcedKind) {
    const term = normalizeTerm(raw)
    if (!term || isStopword(term)) return
    if (!contextChunks(term).length) return
    const kind = forcedKind || classifyTerm(term)
    const key = term.toLowerCase()
    const previous = found.get(key)
    if (!previous || kindStrength(kind) > kindStrength(previous.kind)) {
      found.set(key, { term, kind })
    } else if (kindStrength(kind) === kindStrength(previous.kind) && upperCount(term) > upperCount(previous.term)) {
      found.set(key, { term, kind })
    }
  }

  for (const term of parseLatinTokens(cleaned)) add(term)
  for (const phrase of parsePhrases(cleaned)) add(phrase, 'technical')

  if (wordSegmenter) {
    for (const item of wordSegmenter.segment(cleaned)) {
      if (!item.isWordLike) continue
      const segment = item.segment
      if (!segment || isPureHan(segment)) continue
      if (/^\p{L}+$/u.test(segment) || /[\p{L}\p{N}'_-]/.test(segment)) add(segment)
    }
  } else {
    for (const match of cleaned.matchAll(/[\p{L}\p{N}'_-]{2,}/gu)) add(match[0])
  }

  const runs = cleaned.match(/\p{Script=Han}+/gu) || []
  for (const run of runs) {
    const segments = hanSegments(run)
    let chunk = []
    const flush = () => {
      if (!chunk.length) return
      const term = chunk.join('')
      const length = codePointLength(term)
      if (length >= 3 && length <= MAX_HAN_CHARS) add(term, 'cjk')
      else if (length > MAX_HAN_CHARS) {
        for (const segment of chunk) {
          if (codePointLength(segment) >= 3) add(segment, 'cjk')
        }
      }
      chunk = []
    }
    for (const segment of segments) {
      if (isHanStopSegment(segment)) { flush(); continue }
      const nextLength = codePointLength(chunk.join('') + segment)
      if (chunk.length && (chunk.length + 1 > MAX_HAN_SEGMENTS || nextLength > MAX_HAN_CHARS)) flush()
      if (codePointLength(segment) > MAX_HAN_CHARS) continue
      chunk.push(segment)
    }
    flush()
  }
  return [...found.values()]
}

function betterDisplay(previous, next) {
  return upperCount(next) > upperCount(previous)
}

/** Add one message to the in-memory lexicon. Timestamps are epoch milliseconds. */
export function learnText(lexicon, text, now = Date.now()) {
  const candidates = extractTermCandidates(text)
  if (!candidates.length) return 0
  const time = Number.isFinite(now) ? now : Date.now()
  const terms = lexicon.terms
  const corrections = lexicon.corrections || {}
  let changed = 0
  for (const candidate of candidates) {
    const key = candidate.term.toLowerCase()
    if (corrections[key]) continue
    const previous = terms[key]
    if (previous) {
      previous.count = Math.min(MAX_COUNT, previous.count + 1)
      previous.lastSeen = time
      if (kindStrength(candidate.kind) > kindStrength(previous.kind)) previous.kind = candidate.kind
      if (betterDisplay(previous.term, candidate.term)) previous.term = candidate.term
    } else {
      terms[key] = { term: candidate.term, kind: candidate.kind, count: 1, firstSeen: time, lastSeen: time }
    }
    changed++
  }
  if (changed > 0) {
    lexicon.updatedAt = time
    pruneLexicon(lexicon, time)
  }
  return changed
}

function termScore(entry, now) {
  const count = Math.max(1, entry.count)
  const kindWeight = entry.kind === 'technical' ? 3 : entry.kind === 'cjk' ? 1.5 : 1
  const ageDays = Math.max(0, (now - entry.lastSeen) / 86400000)
  const recency = 0.25 + 0.75 * Math.pow(0.5, ageDays / 90)
  return (1 + Math.log2(count)) * kindWeight * recency * (entry.confirmed === true ? 1.8 : 1)
}

export function isTermActive(entry) {
  if (entry.confirmed === true) return true
  return entry.kind === 'technical' ? entry.count >= 1 : entry.count >= 2
}

function pruneLexicon(lexicon, now) {
  const entries = Object.entries(lexicon.terms)
  if (entries.length <= PERSONAL_LEXICON_MAX_TERMS) return
  entries.sort((a, b) => termScore(b[1], now) - termScore(a[1], now))
  for (const [key] of entries.slice(PERSONAL_LEXICON_MAX_TERMS)) delete lexicon.terms[key]
}

function hasInternalUppercase(value) {
  const letters = [...value].filter((ch) => /\p{L}/u.test(ch))
  if (letters.length < 2) return false
  const upper = letters.filter((ch) => /\p{Lu}/u.test(ch)).length
  if (upper === 0 || upper === letters.length) return false
  return letters.some((ch, index) => index > 0 && /\p{Lu}/u.test(ch))
}

function isTitleTerm(entry) {
  return entry.kind === 'cjk' || /\s/.test(entry.term) || hasInternalUppercase(entry.term)
}

export function activeTermCount(lexicon, now = Date.now()) {
  let count = 0
  for (const entry of Object.values(lexicon.terms)) {
    if (isTermActive(entry) && contextChunks(entry.term).length) count++
  }
  return count
}

export function emptyLexicon() {
  return { version: PERSONAL_LEXICON_VERSION, updatedAt: 0, terms: {}, corrections: {}, lastCurator: null }
}

/** Build the raw text sources passed to tinyasr_file_set_context. */
export function contextFromLexicon(lexicon, now = Date.now()) {
  const active = Object.values(lexicon.terms)
    .filter((entry) => isTermActive(entry))
    .map((entry) => ({ entry, score: termScore(entry, now) }))
    .sort((a, b) => {
      const aPhrase = /\s/.test(a.entry.term) ? 1 : 0
      const bPhrase = /\s/.test(b.entry.term) ? 1 : 0
      if (aPhrase !== bPhrase) return bPhrase - aPhrase
      return b.score - a.score
    })
  const seen = new Set()
  const title = []
  const description = []
  let titleWords = 0
  let descriptionWords = 0
  let titleChars = 0
  let descriptionChars = 0

  function canUse(words, target) {
    if (words.some((word) => seen.has(word.toLowerCase()))) return false
    if (target === 'title') {
      if (titleWords + words.length > PERSONAL_CONTEXT_MAX_TITLE_WORDS) return false
      return titleChars + words.join(' ').length + (title.length ? 3 : 0) <= PERSONAL_CONTEXT_MAX_CHARS
    }
    if (descriptionWords + words.length > PERSONAL_CONTEXT_MAX_DESCRIPTION_WORDS) return false
    return descriptionChars + words.join(' ').length + (description.length ? 3 : 0) <= PERSONAL_CONTEXT_MAX_CHARS
  }
  function append(chunk, target) {
    const words = chunk.split(' ')
    for (const word of words) seen.add(word.toLowerCase())
    if (target === 'title') {
      if (title.length) titleChars += 3
      title.push(chunk)
      titleChars += chunk.length
      titleWords += words.length
    } else {
      if (description.length) descriptionChars += 3
      description.push(chunk)
      descriptionChars += chunk.length
      descriptionWords += words.length
    }
  }

  function addEntry(entry) {
    const chunks = contextChunks(entry.term)
    if (!chunks.length) return
    const preferred = isTitleTerm(entry) ? 'title' : 'description'
    for (const chunk of chunks) {
      const words = chunk.split(' ')
      let target = ''
      if (canUse(words, preferred)) target = preferred
      else if (preferred === 'title' && canUse(words, 'description')) target = 'description'
      if (!target) continue
      append(chunk, target)
    }
  }

  // Preferred title phrases first so their component words are not consumed by
  // lower-priority single-word entries before the phrase is assembled.
  for (const { entry } of active) if (isTitleTerm(entry)) addEntry(entry)
  for (const { entry } of active) if (!isTitleTerm(entry)) addEntry(entry)
  return { title: title.join(' | '), description: description.join(' | ') }
}

function sanitizeCount(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 1
  return Math.min(MAX_COUNT, Math.max(1, Math.floor(number)))
}

function sanitizeTime(value, fallback) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : fallback
}

function sanitizeTermEntry(raw, now, keyHint) {
  if (!raw || typeof raw !== 'object') return null
  const term = normalizeTerm(typeof raw.term === 'string' ? raw.term : keyHint)
  if (!term || isStopword(term) || !contextChunks(term).length) return null
  const kind = ['technical', 'cjk', 'word'].includes(raw.kind) ? raw.kind : classifyTerm(term)
  const count = sanitizeCount(raw.count)
  const firstSeen = sanitizeTime(raw.firstSeen, sanitizeTime(raw.lastSeen, now))
  const lastSeen = sanitizeTime(raw.lastSeen, firstSeen)
  const entry = { term, kind, count, firstSeen, lastSeen }
  if (raw.confirmed === true) entry.confirmed = true
  return entry
}

function sanitizeCorrection(raw, now, keyHint) {
  if (!raw || typeof raw !== 'object') return null
  const wrong = normalizeTerm(typeof raw.wrong === 'string' ? raw.wrong : keyHint)
  if (!wrong || isStopword(wrong) || !contextChunks(wrong).length) return null
  const rawRight = typeof raw.right === 'string' ? raw.right.trim() : ''
  let right = null
  if (rawRight) {
    const normalized = normalizeTerm(rawRight)
    if (!normalized || isStopword(normalized) || !contextChunks(normalized).length) return null
    if (normalized.toLowerCase() === wrong.toLowerCase()) return null
    right = normalized
  }
  return { wrong, right, at: sanitizeTime(raw.at, now) }
}

function sanitizeCuratorOperations(raw) {
  if (!Array.isArray(raw)) return []
  const out = []
  for (const item of raw.slice(0, 32)) {
    if (!item || typeof item !== 'object') continue
    if (item.op === 'add' || item.op === 'remove') {
      const term = normalizeTerm(item.term)
      if (term) out.push({ op: item.op, term })
    } else if (item.op === 'replace') {
      const from = normalizeTerm(item.from)
      const to = normalizeTerm(item.to)
      if (from && to) out.push({ op: 'replace', from, to })
    }
  }
  return out
}

function sanitizeBeforeTerms(raw, now) {
  if (raw === undefined) return {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const out = {}
  for (const [key, value] of Object.entries(raw)) {
    if (value === null) { out[key.toLowerCase()] = null; continue }
    const entry = sanitizeTermEntry(value, now, key)
    if (!entry) return null
    out[entry.term.toLowerCase()] = entry
  }
  return out
}

function sanitizeBeforeCorrections(raw, now) {
  if (raw === undefined) return {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const out = {}
  for (const [key, value] of Object.entries(raw)) {
    if (value === null) { out[key.toLowerCase()] = null; continue }
    const correction = sanitizeCorrection(value, now, key)
    if (!correction) return null
    out[correction.wrong.toLowerCase()] = correction
  }
  return out
}

function sanitizeLastCurator(raw, now) {
  if (!raw || typeof raw !== 'object') return null
  const operations = sanitizeCuratorOperations(raw.operations)
  if (!operations.length) return null
  const beforeRaw = raw.before && typeof raw.before === 'object' ? raw.before : {}
  const terms = sanitizeBeforeTerms(beforeRaw.terms, now)
  const corrections = sanitizeBeforeCorrections(beforeRaw.corrections, now)
  if (!terms || !corrections) return null
  return {
    at: sanitizeTime(raw.at, now),
    model: typeof raw.model === 'string' && raw.model.trim() ? raw.model.trim().slice(0, 200) : null,
    operations,
    before: { terms, corrections },
  }
}

function curatedTermSummary(lastCurator) {
  if (!lastCurator) return null
  let added = 0
  let replaced = 0
  let removed = 0
  for (const operation of lastCurator.operations) {
    if (operation.op === 'add') added++
    else if (operation.op === 'replace') replaced++
    else if (operation.op === 'remove') removed++
  }
  return { at: lastCurator.at, model: lastCurator.model, added, replaced, removed }
}

export function sanitizeLexicon(value, now = Date.now()) {
  const lexicon = emptyLexicon()
  if (!value || typeof value !== 'object') return lexicon
  if (value.corrections && typeof value.corrections === 'object' && !Array.isArray(value.corrections)) {
    for (const [key, raw] of Object.entries(value.corrections)) {
      const correction = sanitizeCorrection(raw, now, key)
      if (correction) lexicon.corrections[correction.wrong.toLowerCase()] = correction
    }
  }
  const rawTerms = value.terms && typeof value.terms === 'object'
    ? (Array.isArray(value.terms) ? value.terms : Object.values(value.terms))
    : []
  for (const raw of rawTerms) {
    const entry = sanitizeTermEntry(raw, now, raw?.term)
    if (!entry) continue
    const key = entry.term.toLowerCase()
    const previous = lexicon.terms[key]
    if (previous) {
      previous.count = Math.min(MAX_COUNT, previous.count + entry.count)
      previous.firstSeen = Math.min(previous.firstSeen, entry.firstSeen)
      previous.lastSeen = Math.max(previous.lastSeen, entry.lastSeen)
      if (kindStrength(entry.kind) > kindStrength(previous.kind)) previous.kind = entry.kind
      if (betterDisplay(previous.term, entry.term)) previous.term = entry.term
      if (entry.confirmed === true) previous.confirmed = true
    } else {
      lexicon.terms[key] = entry
    }
  }
  for (const key of Object.keys(lexicon.corrections)) delete lexicon.terms[key]
  lexicon.updatedAt = sanitizeTime(value.updatedAt, now)
  lexicon.lastCurator = sanitizeLastCurator(value.lastCurator, now)
  pruneLexicon(lexicon, now)
  return lexicon
}

function cloneLastCurator(lastCurator) {
  if (!lastCurator) return null
  return {
    at: lastCurator.at,
    model: lastCurator.model,
    operations: lastCurator.operations.map((operation) => ({ ...operation })),
    before: {
      terms: Object.fromEntries(Object.entries(lastCurator.before.terms).map(([key, entry]) => [key, entry ? { ...entry } : null])),
      corrections: Object.fromEntries(Object.entries(lastCurator.before.corrections).map(([key, correction]) => [key, correction ? { ...correction } : null])),
    },
  }
}

function cloneLexicon(lexicon) {
  const copy = emptyLexicon()
  copy.updatedAt = lexicon.updatedAt
  for (const [key, entry] of Object.entries(lexicon.terms)) copy.terms[key] = { ...entry }
  for (const [key, correction] of Object.entries(lexicon.corrections || {})) copy.corrections[key] = { ...correction }
  copy.lastCurator = cloneLastCurator(lexicon.lastCurator)
  return copy
}


function confidenceAccepted(value) {
  const number = Number(value)
  return Number.isFinite(number) && number >= PERSONAL_CURATOR_MIN_CONFIDENCE
}

function findTermInText(text, term) {
  const lower = text.toLowerCase()
  const index = lower.indexOf(term.toLowerCase())
  if (index < 0) return null
  return text.slice(index, index + term.length)
}

/** Apply model-proposed vocabulary maintenance with deterministic local validation. */
export function applyCuratorProposal(lexicon, proposal, context = {}) {
  if (!lexicon || !proposal || typeof proposal !== 'object') return null
  if (!lexicon.terms || typeof lexicon.terms !== 'object') lexicon.terms = {}
  if (!lexicon.corrections || typeof lexicon.corrections !== 'object') lexicon.corrections = {}
  const now = Number.isFinite(context.now) ? context.now : Date.now()
  const userText = typeof context.userText === 'string' ? context.userText : ''
  const assistantText = typeof context.assistantText === 'string' ? context.assistantText : ''
  const terms = lexicon.terms
  const corrections = lexicon.corrections
  const touched = new Set()
  const replacements = []
  const removals = []
  const additions = []

  for (const item of Array.isArray(proposal.replace) ? proposal.replace : []) {
    if (replacements.length >= PERSONAL_CURATOR_MAX_REPLACES) break
    if (!item || typeof item !== 'object' || !confidenceAccepted(item.confidence)) continue
    const rawFrom = normalizeTerm(item.from)
    const rawTo = normalizeTerm(item.to)
    if (!rawFrom || !rawTo) continue
    const fromKey = rawFrom.toLowerCase()
    const toKey = rawTo.toLowerCase()
    if (fromKey === toKey || !terms[fromKey] || corrections[fromKey] || corrections[toKey]) continue
    if (isStopword(rawTo) || !contextChunks(rawTo).length) continue
    const toDisplay = findTermInText(assistantText, rawTo)
    if (!toDisplay) continue
    if (touched.has(fromKey) || touched.has(toKey)) continue
    touched.add(fromKey)
    touched.add(toKey)
    replacements.push({ fromKey, fromDisplay: terms[fromKey].term, toKey, toDisplay })
  }

  for (const item of Array.isArray(proposal.remove) ? proposal.remove : []) {
    if (removals.length >= PERSONAL_CURATOR_MAX_REMOVES) break
    if (!item || typeof item !== 'object' || !confidenceAccepted(item.confidence)) continue
    const term = normalizeTerm(item.term)
    if (!term) continue
    const key = term.toLowerCase()
    const entry = terms[key]
    if (!entry || corrections[key]) continue
    // Only weak, unconfirmed candidates are deleted outright. Valid high-confidence
    // terms must be replaced explicitly with a corrected term from the assistant reply.
    if (entry.confirmed === true || entry.count > 2) continue
    if (touched.has(key)) continue
    touched.add(key)
    removals.push({ key, display: entry.term })
  }

  for (const item of Array.isArray(proposal.add) ? proposal.add : []) {
    if (additions.length >= PERSONAL_CURATOR_MAX_ADDS) break
    if (!item || typeof item !== 'object' || !confidenceAccepted(item.confidence)) continue
    const term = normalizeTerm(item.term)
    if (!term || isStopword(term) || !contextChunks(term).length) continue
    const key = term.toLowerCase()
    if (corrections[key]) continue
    const existing = terms[key]
    if (existing && existing.confirmed === true) continue
    const display = findTermInText(userText, term)
    if (!display) continue
    if (touched.has(key)) continue
    touched.add(key)
    additions.push({ key, display: existing && betterDisplay(existing.term, display) ? existing.term : display })
  }

  if (!replacements.length && !removals.length && !additions.length) return null
  const before = { terms: {}, corrections: {} }
  for (const key of touched) {
    before.terms[key] = Object.hasOwn(terms, key) ? { ...terms[key] } : null
    before.corrections[key] = Object.hasOwn(corrections, key) ? { ...corrections[key] } : null
  }
  const operations = []
  for (const operation of replacements) {
    delete terms[operation.fromKey]
    corrections[operation.fromKey] = { wrong: operation.fromDisplay, right: operation.toDisplay, at: now }
    const existing = terms[operation.toKey]
    if (existing) {
      if (betterDisplay(existing.term, operation.toDisplay)) existing.term = operation.toDisplay
      existing.confirmed = true
      existing.lastSeen = Math.max(existing.lastSeen, now)
    } else {
      terms[operation.toKey] = {
        term: operation.toDisplay, kind: classifyTerm(operation.toDisplay), count: 1,
        firstSeen: now, lastSeen: now, confirmed: true,
      }
    }
    operations.push({ op: 'replace', from: operation.fromDisplay, to: operation.toDisplay })
  }
  for (const operation of removals) {
    delete terms[operation.key]
    corrections[operation.key] = { wrong: operation.display, right: null, at: now }
    operations.push({ op: 'remove', term: operation.display })
  }
  for (const operation of additions) {
    const existing = terms[operation.key]
    if (existing) {
      if (betterDisplay(existing.term, operation.display)) existing.term = operation.display
      existing.confirmed = true
      existing.lastSeen = Math.max(existing.lastSeen, now)
    } else {
      terms[operation.key] = {
        term: operation.display, kind: classifyTerm(operation.display), count: 1,
        firstSeen: now, lastSeen: now, confirmed: true,
      }
    }
    operations.push({ op: 'add', term: operation.display })
  }
  lexicon.lastCurator = { at: now, model: typeof context.model === 'string' ? context.model : null, operations, before }
  lexicon.updatedAt = now
  pruneLexicon(lexicon, now)
  return { at: now, model: lexicon.lastCurator.model, operations }
}

/** Restore exactly the entries touched by the latest curator change. */
export function undoLastCurator(lexicon, now = Date.now()) {
  const last = lexicon?.lastCurator
  if (!last || !last.before) return false
  if (!lexicon.terms || typeof lexicon.terms !== 'object') lexicon.terms = {}
  if (!lexicon.corrections || typeof lexicon.corrections !== 'object') lexicon.corrections = {}
  for (const [key, entry] of Object.entries(last.before.terms || {})) {
    if (entry === null) delete lexicon.terms[key]
    else lexicon.terms[key] = { ...entry }
  }
  for (const [key, correction] of Object.entries(last.before.corrections || {})) {
    if (correction === null) delete lexicon.corrections[key]
    else lexicon.corrections[key] = { ...correction }
  }
  for (const key of Object.keys(lexicon.corrections)) delete lexicon.terms[key]
  lexicon.lastCurator = null
  lexicon.updatedAt = Number.isFinite(now) ? now : Date.now()
  pruneLexicon(lexicon, lexicon.updatedAt)
  return true
}

export function defaultPersonalLexiconFile(env = process.env, home = homedir()) {
  const override = typeof env.TINYASR_PERSONAL_FILE === 'string' ? env.TINYASR_PERSONAL_FILE.trim() : ''
  if (override) return override
  const cacheBase = typeof env.XDG_CACHE_HOME === 'string' && env.XDG_CACHE_HOME.trim()
    ? env.XDG_CACHE_HOME.trim()
    : join(home, '.cache')
  return join(cacheBase, 'tinyasr', 'personal-lexicon.json')
}

export function readLexiconFile(file, logger = console, now = Date.now()) {
  try {
    if (!existsSync(file)) return emptyLexicon()
    if (statSync(file).size > MAX_FILE_BYTES) {
      logger.warn('[tinyasr-speech] personal lexicon file is too large; ignoring it')
      return emptyLexicon()
    }
    return sanitizeLexicon(JSON.parse(readFileSync(file, 'utf8')), now)
  } catch (error) {
    logger.warn('[tinyasr-speech] could not read personal lexicon: ' + (error instanceof Error ? error.message : String(error)))
    return emptyLexicon()
  }
}

function writeLexiconFile(file, lexicon, mode) {
  const directory = dirname(file)
  if (!existsSync(directory)) mkdirSync(directory, { recursive: true, mode: 0o700 })
  const temporary = file + '.' + process.pid + '.' + Date.now() + '.tmp'
  try {
    writeFileSync(temporary, JSON.stringify(lexicon, null, 2), { encoding: 'utf8', mode })
    renameSync(temporary, file)
  } catch (error) {
    try { if (existsSync(temporary)) unlinkSync(temporary) } catch {}
    throw error
  }
}

/** Create the debounced, crash-safe store used by the Host plugin. */
export function createPersonalLexicon(options = {}) {
  const file = options.file || defaultPersonalLexiconFile()
  const logger = options.logger || console
  const now = typeof options.now === 'function' ? options.now : () => Date.now()
  const saveDelay = Number.isFinite(options.saveDelayMs)
    ? Math.max(50, Math.min(MAX_SAVE_DELAY_MS, Number(options.saveDelayMs)))
    : MAX_SAVE_DELAY_MS
  let data = readLexiconFile(file, logger, now())
  let dirty = false
  let timer = null

  function cancelTimer() {
    if (timer) { clearTimeout(timer); timer = null }
  }
  function saveNow() {
    if (!dirty) return true
    try {
      writeLexiconFile(file, data, 0o600)
      dirty = false
      return true
    } catch (error) {
      logger.warn('[tinyasr-speech] could not save personal lexicon: ' + (error instanceof Error ? error.message : String(error)))
      return false
    }
  }
  function scheduleSave() {
    dirty = true
    if (timer) return
    timer = setTimeout(() => { timer = null; saveNow() }, saveDelay)
    if (typeof timer.unref === 'function') timer.unref()
  }
  function learn(text) {
    const changed = learnText(data, text, now())
    if (changed > 0) scheduleSave()
    return changed
  }
  function applyCurator(proposal, context = {}) {
    const summary = applyCuratorProposal(data, proposal, { now: now(), ...context })
    if (summary) scheduleSave()
    return summary
  }
  function undoCurator() {
    const changed = undoLastCurator(data, now())
    if (changed) scheduleSave()
    return changed
  }
  function referencesText(text) {
    if (typeof text !== 'string' || !text) return false
    const lower = text.toLowerCase()
    return Object.values(data.terms).some((entry) => lower.includes(entry.term.toLowerCase()))
  }
  function flush() {
    cancelTimer()
    return saveNow()
  }
  function clear() {
    cancelTimer()
    try {
      if (existsSync(file)) unlinkSync(file)
    } catch (error) {
      logger.warn('[tinyasr-speech] could not clear personal lexicon: ' + (error instanceof Error ? error.message : String(error)))
      throw error
    }
    data = emptyLexicon()
    dirty = false
  }
  function dispose() { flush() }
  function snapshot() {
    return {
      count: Object.keys(data.terms).length,
      activeCount: activeTermCount(data, now()),
      lastCurator: curatedTermSummary(data.lastCurator),
    }
  }
  return {
    file,
    learn,
    applyCurator,
    undoCurator,
    referencesText,
    clear,
    flush,
    dispose,
    snapshot,
    count: () => Object.keys(data.terms).length,
    activeCount: () => activeTermCount(data, now()),
    context: () => contextFromLexicon(data, now()),
    exportData: () => cloneLexicon(data),
  }
}
