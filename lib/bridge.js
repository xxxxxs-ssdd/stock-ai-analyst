/**
 * Node side of the AKShare bridge.
 *
 * One child process is started on demand and reused, because importing
 * AKShare costs seconds. Requests are JSON lines with a numeric id; replies are
 * matched by id, so a slow financial report cannot block a quote. A crashed or
 * timed-out bridge is killed and restarted on the next call.
 *
 * @module dsh-stock-ai-analyst/lib/bridge
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { delimiter, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const PYTHON_DIR = join(here, '..', 'python')

/** Every Python provider speaks the same line-delimited JSON protocol. */
export const BRIDGE_SCRIPTS = {
  akshare: join(PYTHON_DIR, 'akshare_bridge.py'),
  baostock: join(PYTHON_DIR, 'baostock_bridge.py'),
}

const CANDIDATES = ['python', 'python3', 'py']

export class PythonBridge {
  /**
   * @param {object} options
   * @param {string} options.script absolute path of the bridge script
   * @param {string} [options.pythonPath] interpreter; empty means auto-detect
   * @param {string} [options.modulePath] extra PYTHONPATH entry
   * @param {number} [options.timeoutMs]
   * @param {Function} [options.spawn] injectable spawn, for tests
   */
  constructor(options = {}) {
    this.options = options
    this.scriptPath = options.script
    /** Injectable for tests: the real default starts a Python child process. */
    this.spawn = options.spawn ?? spawn
    this.child = null
    this.pending = new Map()
    this.nextId = 1
    this.buffer = ''
    this.stderr = ''
    this.starting = null
    this.disposed = false
  }

  interpreter() {
    return this.options.pythonPath || process.env.STOCK_AI_PYTHON || ''
  }

  environment() {
    const extra = [this.options.modulePath, dirname(this.scriptPath)].filter(Boolean)
    const env = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' }
    if (extra.length > 0) {
      env.PYTHONPATH = [extra.join(delimiter), env.PYTHONPATH].filter(Boolean).join(delimiter)
    }
    return env
  }

  async start() {
    if (this.child) return this.child
    if (this.starting) return this.starting
    if (!this.scriptPath || !existsSync(this.scriptPath)) throw new Error(`bridge script is missing: ${this.scriptPath}`)
    this.starting = (async () => {
      const command = this.interpreter() || (await this.detectInterpreter())
      const child = this.spawn(command, ['-u', this.scriptPath], {
        env: this.environment(),
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      })
      child.stdout.setEncoding('utf8')
      child.stderr.setEncoding('utf8')
      child.stdout.on('data', chunk => this.onData(chunk))
      child.stderr.on('data', chunk => {
        this.stderr = `${this.stderr}${chunk}`.slice(-4000)
      })
      const fatal = (error) => {
        this.child = null
        for (const [id, entry] of this.pending) {
          entry.reject(error)
          this.pending.delete(id)
        }
      }
      child.on('error', (error) => fatal(new Error(`cannot start ${command}: ${error.message}`)))
      child.on('exit', (code) => {
        if (this.child === child) this.child = null
        const tail = this.stderr.trim().split('\n').slice(-3).join(' | ')
        fatal(new Error(`AKShare bridge exited (${code})${tail ? `: ${tail}` : ''}`))
      })
      this.child = child
      await this.send('ping', {}, { timeoutMs: 60000 })
      return child
    })().finally(() => {
      this.starting = null
    })
    return this.starting
  }

  async detectInterpreter() {
    for (const candidate of CANDIDATES) {
      const ok = await new Promise((resolve) => {
        const probe = this.spawn(candidate, ['-c', 'import sys;print(sys.version_info[0])'], { stdio: 'ignore', windowsHide: true })
        probe.on('error', () => resolve(false))
        probe.on('exit', code => resolve(code === 0))
      })
      if (ok) return candidate
    }
    throw new Error('Python was not found on PATH; set the interpreter path in the plugin settings')
  }

  onData(chunk) {
    this.buffer += chunk
    let index = this.buffer.indexOf('\n')
    while (index >= 0) {
      const line = this.buffer.slice(0, index).trim()
      this.buffer = this.buffer.slice(index + 1)
      if (line) this.onLine(line)
      index = this.buffer.indexOf('\n')
    }
  }

  onLine(line) {
    let payload
    try {
      payload = JSON.parse(line)
    } catch {
      return
    }
    if (payload.ready) return
    const entry = payload.id === undefined || payload.id === null ? null : this.pending.get(payload.id)
    if (!entry) return
    this.pending.delete(payload.id)
    clearTimeout(entry.timer)
    if (payload.ok) entry.resolve(payload.data)
    else {
      const error = new Error(payload.error || 'AKShare bridge error')
      error.trace = payload.trace
      entry.reject(error)
    }
  }

  send(cmd, args = {}, options = {}) {
    const timeoutMs = options.timeoutMs ?? this.options.timeoutMs ?? 30000
    return new Promise(async (resolve, reject) => {
      try {
        const child = this.child ?? (await this.start())
        const id = this.nextId++
        const timer = setTimeout(() => {
          this.pending.delete(id)
          reject(new Error(`AKShare bridge timed out after ${timeoutMs} ms (${cmd})`))
        }, timeoutMs)
        this.pending.set(id, { resolve, reject, timer })
        child.stdin.write(`${JSON.stringify({ id, cmd, args })}\n`)
      } catch (error) {
        reject(error)
      }
    })
  }

  dispose() {
    this.disposed = true
    if (this.child) {
      try {
        this.child.stdin.end()
      } catch {}
      const child = this.child
      this.child = null
      setTimeout(() => {
        try {
          child.kill()
        } catch {}
      }, 250).unref?.()
    }
    for (const [id, entry] of this.pending) {
      clearTimeout(entry.timer)
      entry.reject(new Error('AKShare bridge disposed'))
      this.pending.delete(id)
    }
  }
}

/** AKShare provider bridge (the original one). */
export class AkShareBridge extends PythonBridge {
  constructor(options = {}) {
    super({ ...options, script: BRIDGE_SCRIPTS.akshare, modulePath: options.aksharePath ?? options.modulePath })
  }
}

/** BaoStock provider bridge: same protocol, its own script and optional path. */
export class BaostockBridge extends PythonBridge {
  constructor(options = {}) {
    super({
      ...options,
      script: BRIDGE_SCRIPTS.baostock,
      modulePath: options.baostockPath || options.aksharePath || options.modulePath,
    })
  }
}

async function probe(Bridge, settings, timeoutMs = 60000) {
  const bridge = new Bridge({
    pythonPath: settings.pythonPath,
    modulePath: settings.aksharePath,
    timeoutMs,
  })
  try {
    const data = await bridge.send('ping', {})
    return { ok: true, version: data.version, module: data.akshare ?? data.module }
  } catch (error) {
    return { ok: false, error: error.message, trace: error.trace }
  } finally {
    bridge.dispose()
  }
}

/** Self-test result for the settings page: `{ ok, version, error }`. */
export async function probePython(settings) {
  return probe(AkShareBridge, settings)
}

/** Same probe for BaoStock, which logs in to its own service. */
export async function probeBaostock(settings) {
  return probe(BaostockBridge, { ...settings, aksharePath: settings.baostockPath || settings.aksharePath })
}
