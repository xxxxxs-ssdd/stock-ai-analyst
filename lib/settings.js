/**
 * Settings for the stock AI analyst plugin.
 *
 * The file lives outside the profile patch on purpose: the model key and the
 * Python path are machine-local facts, and a patch file is often shared or
 * committed. `$STOCK_AI_HOME` overrides the directory, otherwise it sits under
 * `$DSH_HOME`.
 *
 * @module dsh-stock-ai-analyst/lib/settings
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const DEFAULTS = {
  /** `akshare` (default), `baostock`, `http` (Eastmoney), `custom` or `demo`. */
  dataSource: 'akshare',
  /** Python interpreter; empty means auto-detect python/python3/py on PATH. */
  pythonPath: '',
  /** Extra `PYTHONPATH` entry that holds an AKShare installation (`pip install --target`). */
  aksharePath: '',
  /** PYTHONPATH for BaoStock; empty means reuse `aksharePath`. */
  baostockPath: '',
  /** Fall back to the bundled sample when the live source fails, so the page still works offline. */
  demoFallback: true,
  /**
   * A user-supplied broker/vendor endpoint: URL template, credentials, optional
   * mutual-TLS material and the field paths of the returned series.
   */
  custom: {
    name: '',
    url: '',
    method: 'GET',
    body: '',
    headers: '',
    token: '',
    tokenHeader: 'Authorization',
    tokenPrefix: 'Bearer ',
    timeoutMs: 15000,
    tls: { certFile: '', keyFile: '', caFile: '', rejectUnauthorized: true },
    mapping: {
      listPath: 'data',
      date: 'date',
      open: 'open',
      high: 'high',
      low: 'low',
      close: 'close',
      volume: 'volume',
      amount: 'amount',
    },
    probeSymbol: '600519',
  },
  requestTimeoutMs: 30000,
  llm: {
    baseUrl: 'https://api.deepseek.com',
    apiKey: '',
    model: 'deepseek-chat',
    temperature: 0.3,
    maxTokens: 2600,
    includeReasoning: true,
  },
  analysis: {
    horizon: 20,
    bars: 240,
    includeNews: true,
    newsCount: 10,
  },
}

const PATH_FIELDS = new Set(['baseUrl', 'pythonPath', 'aksharePath'])

export function homeDir() {
  if (process.env.STOCK_AI_HOME) return process.env.STOCK_AI_HOME
  const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh')
  return join(dshHome, 'stock-ai-analyst')
}

export function settingsPath() {
  return join(homeDir(), 'settings.json')
}

function merge(base, override) {
  if (!override || typeof override !== 'object' || Array.isArray(override)) return base
  const out = { ...base }
  for (const [key, value] of Object.entries(override)) {
    if (value === undefined) continue
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      out[key] = merge(base?.[key] ?? {}, value)
    } else {
      out[key] = value
    }
  }
  return out
}

export function normalize(settings) {
  const merged = merge(DEFAULTS, settings ?? {})
  // Environment variables win over the file so a shell can inject a key
  // without ever writing it to disk.
  if (process.env.STOCK_AI_API_KEY) merged.llm.apiKey = process.env.STOCK_AI_API_KEY
  if (process.env.STOCK_AI_BASE_URL) merged.llm.baseUrl = process.env.STOCK_AI_BASE_URL
  if (process.env.STOCK_AI_MODEL) merged.llm.model = process.env.STOCK_AI_MODEL
  if (process.env.STOCK_AI_PYTHON) merged.pythonPath = process.env.STOCK_AI_PYTHON
  merged.llm.baseUrl = String(merged.llm.baseUrl || DEFAULTS.llm.baseUrl).replace(/\/+$/, '')
  merged.llm.temperature = Number.isFinite(Number(merged.llm.temperature)) ? Number(merged.llm.temperature) : 0.3
  merged.llm.maxTokens = Number(merged.llm.maxTokens) || DEFAULTS.llm.maxTokens
  merged.analysis.bars = Math.min(1000, Math.max(60, Number(merged.analysis.bars) || 240))
  merged.analysis.horizon = Math.min(120, Math.max(3, Number(merged.analysis.horizon) || 20))
  merged.requestTimeoutMs = Math.min(120000, Math.max(3000, Number(merged.requestTimeoutMs) || 30000))
  return merged
}

export function load() {
  try {
    const file = settingsPath()
    if (!existsSync(file)) return normalize({})
    return normalize(JSON.parse(readFileSync(file, 'utf8')))
  } catch {
    return normalize({})
  }
}

/** Persist a patch. Returns the normalized settings that are now on disk. */
export function save(patch) {
  const current = load()
  const next = normalize(merge(current, patch ?? {}))
  const dir = homeDir()
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  const file = settingsPath()
  const temporary = `${file}.${process.pid}.tmp`
  const body = `${JSON.stringify(next, null, 2)}\n`
  writeFileSync(temporary, body, 'utf8')
  try {
    renameSync(temporary, file)
  } catch {
    // A locked or ACL-protected target still gets the content.
    writeFileSync(file, body, 'utf8')
  }
  return next
}

/** The shape the browser may see: the key is never included. */
export function publicView(settings = load()) {
  const key = settings.llm.apiKey ?? ''
  const token = settings.custom?.token ?? ''
  return {
    dataSource: settings.dataSource,
    pythonPath: settings.pythonPath,
    aksharePath: settings.aksharePath,
    baostockPath: settings.baostockPath,
    demoFallback: settings.demoFallback,
    requestTimeoutMs: settings.requestTimeoutMs,
    llm: {
      baseUrl: settings.llm.baseUrl,
      model: settings.llm.model,
      temperature: settings.llm.temperature,
      maxTokens: settings.llm.maxTokens,
      includeReasoning: settings.llm.includeReasoning,
    },
    analysis: { ...settings.analysis },
    custom: {
      ...settings.custom,
      token: '',
      credentials: {
        hasToken: Boolean(token),
        masked: token ? `${token.slice(0, 3)}…${token.slice(-3)}` : '',
      },
    },
    credentials: {
      hasKey: Boolean(key),
      masked: key ? `${key.slice(0, 4)}…${key.slice(-4)}` : '',
      fromEnvironment: Boolean(process.env.STOCK_AI_API_KEY),
    },
    home: homeDir(),
    settingsFile: settingsPath(),
  }
}

export function isPathField(name) {
  return PATH_FIELDS.has(name)
}
