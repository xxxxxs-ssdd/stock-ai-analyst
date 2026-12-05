/**
 * AKShare provider: thin wrappers over the Python bridge.
 *
 * The bridge is expensive to start (importing AKShare takes seconds), so the
 * instance is cached per interpreter/PYTHONPATH pair and reused for every call.
 *
 * @module dsh-stock-ai-analyst/lib/providers/akshare
 */
import { AkShareBridge } from '../bridge.js'

const bridges = new Map()

function keyOf(settings) {
  return `${settings.pythonPath || ''}|${settings.aksharePath || ''}|${settings.requestTimeoutMs}`
}

export function bridgeFor(settings) {
  const key = keyOf(settings)
  let bridge = bridges.get(key)
  if (!bridge) {
    bridge = new AkShareBridge({
      pythonPath: settings.pythonPath,
      aksharePath: settings.aksharePath,
      timeoutMs: settings.requestTimeoutMs,
    })
    bridges.set(key, bridge)
  }
  return bridge
}

export function disposeBridges() {
  for (const bridge of bridges.values()) bridge.dispose()
  bridges.clear()
}

export async function akshareKline(params, settings) {
  const data = await bridgeFor(settings).send('kline', {
    symbol: params.symbol,
    market: params.market ?? 'cn',
    period: params.period ?? 'day',
    count: params.count ?? settings.analysis.bars,
    adjust: params.adjust ?? 'qfq',
  }, { timeoutMs: Math.max(settings.requestTimeoutMs, 60000) })
  return {
    ...data,
    source: data.source ?? 'akshare',
    notes: ['数据来自 AKShare。'],
  }
}

export async function akshareQuote(params, settings) {
  const data = await bridgeFor(settings).send('quote', { symbol: params.symbol, market: params.market ?? 'cn' })
  return { ...data, source: data.source ?? 'akshare' }
}

export async function akshareProfile(params, settings) {
  const data = await bridgeFor(settings).send('profile', { symbol: params.symbol, market: params.market ?? 'cn' })
  return { ...data, source: data.source ?? 'akshare' }
}

export async function akshareFinancials(params, settings) {
  const data = await bridgeFor(settings).send('financials', {
    symbol: params.symbol,
    market: params.market ?? 'cn',
    count: params.count ?? 8,
  }, { timeoutMs: Math.max(settings.requestTimeoutMs, 60000) })
  return { ...data, source: data.source ?? 'akshare' }
}

export async function akshareNews(params, settings) {
  const data = await bridgeFor(settings).send('news', {
    symbol: params.symbol,
    market: params.market ?? 'cn',
    count: params.count ?? 12,
  }, { timeoutMs: Math.max(settings.requestTimeoutMs, 60000) })
  return { ...data, source: data.source ?? 'akshare' }
}

export async function akshareFundflow(params, settings) {
  const data = await bridgeFor(settings).send('fundflow', { symbol: params.symbol, market: params.market ?? 'cn' })
  return { ...data, source: data.source ?? 'akshare' }
}
