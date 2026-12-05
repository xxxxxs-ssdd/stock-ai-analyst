/**
 * User-supplied market data source.
 *
 * Brokers and data vendors each expose their own HTTP API, usually behind a
 * token and sometimes behind mutual TLS with a client certificate. Rather than
 * packaging one integration per broker, this provider lets the user describe
 * the endpoint: a URL template, headers/token, optional client certificate and
 * CA, and the field paths of the returned series. Nothing here is broker
 * specific, and nothing is sent anywhere except the endpoint the user typed.
 *
 * @module dsh-stock-ai-analyst/lib/providers/custom
 */
import { readFileSync } from 'node:fs'
import { request as httpsRequest } from 'node:https'
import { request as httpRequest } from 'node:http'

/** Walk a dotted path (`data.klines`, `result[0].bars`) through JSON. */
export function resolvePath(value, path) {
  if (!path) return value
  const parts = String(path)
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean)
  let current = value
  for (const part of parts) {
    if (current === null || current === undefined) return undefined
    current = current[part]
  }
  return current
}

/** Numbers as vendors send them: 1,234.50 / "1938.5" / "3.2%" / null. */
export function toNumber(value) {
  if (value === null || value === undefined) return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  const cleaned = String(value).replace(/[,%\s]/g, '')
  if (cleaned === '' || cleaned === '-' || cleaned === '--') return null
  const number = Number(cleaned)
  return Number.isFinite(number) ? number : null
}

function buildUrl(template, params) {
  return template
    .replaceAll('{symbol}', encodeURIComponent(params.symbol ?? ''))
    .replaceAll('{market}', encodeURIComponent(params.market ?? 'cn'))
    .replaceAll('{period}', encodeURIComponent(params.period ?? 'day'))
    .replaceAll('{count}', encodeURIComponent(String(params.count ?? 240)))
}

function parseHeaders(text) {
  const headers = {}
  for (const line of String(text ?? '').split('\n')) {
    const index = line.indexOf(':')
    if (index <= 0) continue
    const name = line.slice(0, index).trim()
    const value = line.slice(index + 1).trim()
    if (name) headers[name] = value
  }
  return headers
}

/** One HTTP(S) request, with an optional client certificate and private CA. */
function requestJson(url, options, timeoutMs) {
  return new Promise((resolve, reject) => {
    let parsed
    try {
      parsed = new URL(url)
    } catch {
      reject(new Error(`请求地址不是合法 URL：${url}`))
      return
    }
    const tls = options.tls ?? {}
    const useTls = parsed.protocol === 'https:'
    const requestOptions = {
      method: options.method || 'GET',
      headers: options.headers ?? {},
      timeout: timeoutMs,
    }
    if (useTls) {
      try {
        if (tls.certFile) requestOptions.cert = readFileSync(tls.certFile)
        if (tls.keyFile) requestOptions.key = readFileSync(tls.keyFile)
        if (tls.caFile) requestOptions.ca = readFileSync(tls.caFile)
      } catch (error) {
        reject(new Error(`读取证书失败：${error.message}`))
        return
      }
      requestOptions.rejectUnauthorized = tls.rejectUnauthorized !== false
    } else {
      requestOptions.rejectUnauthorized = false
    }
    const send = useTls ? httpsRequest : httpRequest
    const req = send(parsed, requestOptions, (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8')
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject(new Error(`自定义数据源返回 ${res.statusCode}：${text.slice(0, 200)}`))
          return
        }
        try {
          resolve(JSON.parse(text))
        } catch {
          reject(new Error(`自定义数据源返回的不是 JSON：${text.slice(0, 120)}`))
        }
      })
    })
    req.on('timeout', () => {
      req.destroy(new Error(`自定义数据源超时（${timeoutMs} ms）`))
    })
    req.on('error', (error) => reject(new Error(`自定义数据源请求失败：${error.message}`)))
    if (options.method === 'POST' && options.body) req.write(options.body)
    req.end()
  })
}

function headersFor(custom) {
  const headers = { Accept: 'application/json', ...parseHeaders(custom.headers) }
  const token = custom.token
  if (token) {
    const name = custom.tokenHeader || 'Authorization'
    const prefix = custom.tokenPrefix ?? 'Bearer '
    headers[name] = `${prefix}${token}`
  }
  return headers
}

function itemPath(mapping, key, fallback) {
  return mapping?.[key] || fallback
}

/** Normalize one vendor row into the plugin's candle shape. */
export function mapCandle(item, mapping) {
  const read = (key, fallback) => toNumber(resolvePath(item, itemPath(mapping, key, fallback)))
  const close = read('close', 'close')
  if (close === null) return null
  const date = resolvePath(item, itemPath(mapping, 'date', 'date'))
  return {
    date: String(date ?? '').slice(0, 19),
    open: read('open', 'open') ?? close,
    high: read('high', 'high') ?? close,
    low: read('low', 'low') ?? close,
    close,
    volume: read('volume', 'volume') ?? 0,
    amount: read('amount', 'amount'),
  }
}

export async function customKline(params, settings) {
  const custom = settings.custom ?? {}
  if (!custom.url) throw new Error('自定义数据源还没有配置请求地址')
  const url = buildUrl(custom.url, params)
  const payload = await requestJson(url, {
    method: custom.method || 'GET',
    headers: headersFor(custom),
    tls: custom.tls,
    body: custom.body,
  }, custom.timeoutMs || settings.requestTimeoutMs)
  const mapping = custom.mapping ?? {}
  const list = resolvePath(payload, itemPath(mapping, 'listPath', 'data'))
  if (!Array.isArray(list)) {
    throw new Error(`自定义数据源没有在「${itemPath(mapping, 'listPath', 'data')}」找到数组，实际返回：${JSON.stringify(payload).slice(0, 160)}`)
  }
  const candles = list
    .map(item => mapCandle(item, mapping))
    .filter(Boolean)
    .filter(candle => candle.date)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-(params.count ?? 240))
  if (candles.length === 0) throw new Error('自定义数据源返回了数组，但没有任何可用 K 线（检查字段映射）')
  return {
    symbol: params.symbol,
    market: params.market ?? 'cn',
    period: params.period ?? 'day',
    adjust: params.adjust ?? 'none',
    name: custom.name || params.symbol,
    candles,
    source: 'custom',
    notes: [`数据来自自定义数据源「${custom.name || '未命名'}」。`],
  }
}

/** Settings-page probe: one request, returns the first rows it parsed. */
export async function probeCustom(settings) {
  const kline = await customKline({ symbol: settings.custom?.probeSymbol || '600519', market: 'cn', period: 'day', count: 5 }, settings)
  return {
    ok: true,
    count: kline.candles.length,
    first: kline.candles[0],
    last: kline.candles.at(-1),
    source: kline.source,
  }
}
