/**
 * BaoStock provider: thin wrappers over the Python bridge.
 *
 * BaoStock is A-share only and end-of-day only: it has no realtime quote and no
 * news, which the wrappers state explicitly instead of pretending otherwise.
 * The `bridge` parameter exists so tests can inject a fake transport.
 *
 * @module dsh-stock-ai-analyst/lib/providers/baostock
 */
import { BaostockBridge } from '../bridge.js'

const bridges = new Map()

function keyOf(settings) {
  return `${settings.pythonPath || ''}|${settings.baostockPath || settings.aksharePath || ''}|${settings.requestTimeoutMs}`
}

export function bridgeFor(settings) {
  const key = keyOf(settings)
  let bridge = bridges.get(key)
  if (!bridge) {
    bridge = new BaostockBridge({
      pythonPath: settings.pythonPath,
      baostockPath: settings.baostockPath,
      aksharePath: settings.aksharePath,
      timeoutMs: settings.requestTimeoutMs,
    })
    bridges.set(key, bridge)
  }
  return bridge
}

export function disposeBaostockBridges() {
  for (const bridge of bridges.values()) bridge.dispose()
  bridges.clear()
}

/** Map the UI period token to the script's expected value. */
function periodOf(period) {
  const token = String(period || 'day').toLowerCase()
  return ['day', 'week', 'month', '60m', '30m', '15m', '5m'].includes(token) ? token : 'day'
}

export async function baostockKline(params, settings, bridge = null) {
  const transport = bridge ?? bridgeFor(settings)
  const data = await transport.send('kline', {
    symbol: params.symbol,
    market: params.market ?? 'cn',
    period: periodOf(params.period),
    count: params.count ?? settings.analysis.bars,
    adjust: params.adjust ?? 'qfq',
  }, { timeoutMs: Math.max(settings.requestTimeoutMs, 30000) })
  return {
    ...data,
    source: data.source ?? 'baostock',
    notes: [data.note ?? '数据来自 BaoStock。'],
  }
}

export async function baostockQuote(params, settings, bridge = null) {
  const transport = bridge ?? bridgeFor(settings)
  const data = await transport.send('quote', { symbol: params.symbol, market: params.market ?? 'cn' })
  return { ...data, source: data.source ?? 'baostock', notes: [data.note ?? 'BaoStock 收盘价。'] }
}

export async function baostockProfile(params, settings, bridge = null) {
  const transport = bridge ?? bridgeFor(settings)
  const data = await transport.send('profile', { symbol: params.symbol, market: params.market ?? 'cn' })
  return { ...data, source: data.source ?? 'baostock' }
}

export async function baostockFinancials(params, settings, bridge = null) {
  const transport = bridge ?? bridgeFor(settings)
  const data = await transport.send('financials', {
    symbol: params.symbol,
    market: params.market ?? 'cn',
    count: params.count ?? 4,
  }, { timeoutMs: Math.max(settings.requestTimeoutMs, 60000) })
  return { ...data, source: data.source ?? 'baostock', notes: [data.note ?? 'BaoStock 季度财务数据。'] }
}

/** BaoStock has no news feed: the market layer falls through to other sources. */
export async function baostockNews(params) {
  return {
    symbol: params.symbol,
    market: params.market ?? 'cn',
    items: [],
    source: 'baostock',
    notes: ['BaoStock 不提供新闻，已改用其他新闻源。'],
  }
}
