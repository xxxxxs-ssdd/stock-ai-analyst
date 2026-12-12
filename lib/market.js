/**
 * Market data orchestration: one call per capability, source selection, a short
 * cache, and the labelled fallback chain.
 *
 * Order is `settings.dataSource` first, the other live source second, and the
 * bundled sample last when `demoFallback` is on. Every answer carries `source`
 * and `notes`, so the page can always say where a number came from.
 *
 * @module dsh-stock-ai-analyst/lib/market
 */
import { customKline } from './providers/custom.js'
import { demoFinancials, demoKline, demoNews, demoProfile, demoQuote } from './providers/demo.js'
import { akshareFinancials, akshareKline, akshareNews, akshareProfile, akshareQuote } from './providers/akshare.js'
import { baostockFinancials, baostockKline, baostockNews, baostockProfile, baostockQuote } from './providers/baostock.js'
import { httpFinancials, httpKline, httpNews, httpProfile, httpQuote } from './providers/http.js'

const cache = new Map()

const TTL = {
  kline: 90_000,
  quote: 15_000,
  profile: 6 * 60 * 60_000,
  financials: 6 * 60 * 60_000,
  news: 10 * 60_000,
}

function cacheKey(kind, params) {
  return [kind, params.symbol, params.market ?? 'cn', params.period ?? '', params.count ?? ''].join('|')
}

async function cached(kind, params, producer) {
  const key = cacheKey(kind, params)
  const hit = cache.get(key)
  if (hit && hit.expires > Date.now()) return hit.value
  const value = await producer()
  // A sample-data fallback only fills the gap until the live source recovers,
  // so it is cached for seconds instead of the normal window.
  const ttl = value?.source === 'demo' ? 10_000 : (TTL[kind] ?? 60_000)
  cache.set(key, { value, expires: Date.now() + ttl })
  return value
}

export function clearCache() {
  cache.clear()
}

function order(settings) {
  const primary = ['http', 'demo', 'custom', 'baostock'].includes(settings.dataSource) ? settings.dataSource : 'akshare'
  if (primary === 'demo') return ['demo']
  // BaoStock covers A-share bars and fundamentals; news and non-A markets fall
  // through to the other live sources (see `run`).
  if (primary === 'baostock') return ['baostock', 'akshare', 'http']
  // A user-supplied endpoint is used alone: falling through to AKShare would
  // silently answer with different data than the user configured.
  if (primary === 'custom') return ['custom']
  return primary === 'http' ? ['http', 'akshare'] : ['akshare', 'http']
}

const LIVE = {
  kline: { akshare: akshareKline, http: httpKline, demo: demoKline, custom: customKline, baostock: baostockKline },
  quote: { akshare: akshareQuote, http: httpQuote, demo: demoQuote, baostock: baostockQuote },
  profile: { akshare: akshareProfile, http: httpProfile, demo: demoProfile, baostock: baostockProfile },
  financials: { akshare: akshareFinancials, http: httpFinancials, demo: demoFinancials, baostock: baostockFinancials },
  news: { akshare: akshareNews, http: httpNews, demo: demoNews, baostock: baostockNews },
}

const LABEL = { akshare: 'AKShare', http: '东方财富', demo: '示例数据', custom: '自定义数据源', baostock: 'BaoStock' }

async function run(kind, params, settings) {
  const errors = []
  let sources = order(settings)
  if (sources[0] === 'baostock' && kind === 'news') {
    // BaoStock has no news at all; asking it first would only add latency.
    sources = sources.filter(source => source !== 'baostock')
  }
  if (sources[0] === 'custom' && kind !== 'kline') {
    // Quotes, reports and news have no user-supplied equivalent: use AKShare,
    // then Eastmoney, and let the labelled fallback cover the rest.
    sources.splice(0, 1, 'akshare', 'http')
  }
  for (const source of sources) {
    try {
      const value = await LIVE[kind][source](params, settings)
      if (source !== 'demo' && errors.length > 0) {
        return { ...value, notes: [...errors, ...(value.notes ?? [])] }
      }
      return value
    } catch (error) {
      errors.push(`${LABEL[source]}失败：${error.message}`)
      if (source === settings.dataSource) {
        // Keep trying the next source, but remember why the preferred one failed.
        continue
      }
    }
  }
  if (settings.demoFallback) {
    const value = await LIVE[kind].demo(params)
    return { ...value, notes: [...errors, '实时数据不可用，已切换到示例数据（非真实行情）。'] }
  }
  throw new Error(errors.join(' / ') || 'no data source available')
}

export function getKline(params, settings) {
  const query = {
    symbol: String(params.symbol ?? '').trim(),
    market: params.market ?? 'cn',
    period: params.period ?? 'day',
    count: Number(params.count) || settings.analysis.bars,
    adjust: params.adjust ?? 'qfq',
  }
  if (!query.symbol) throw new Error('symbol is required')
  if (!/^[A-Za-z0-9.\-]{1,16}$/.test(query.symbol)) throw new Error('symbol must be letters, digits, dot or dash')
  return cached('kline', query, () => run('kline', query, settings))
}

export function getQuote(params, settings) {
  return cached('quote', params, () => run('quote', params, settings))
}

export function getProfile(params, settings) {
  return cached('profile', params, () => run('profile', params, settings))
}

export function getFinancials(params, settings) {
  return cached('financials', params, () => run('financials', params, settings))
}

export function getNews(params, settings) {
  return cached('news', params, () => run('news', params, settings))
}

/** Everything the analysis prompt needs, fetched in parallel and never fatal. */
export async function getBundle(params, settings) {
  const [kline, financials, news, profile] = await Promise.allSettled([
    getKline(params, settings),
    settings.analysis.includeNews === false
      ? Promise.resolve({ reports: [], source: 'skipped' })
      : getFinancials(params, settings),
    settings.analysis.includeNews === false
      ? Promise.resolve({ items: [], source: 'skipped' })
      : getNews({ ...params, count: settings.analysis.newsCount }, settings),
    getProfile(params, settings),
  ])
  if (kline.status === 'rejected') throw kline.reason
  return {
    kline: kline.value,
    financials: financials.status === 'fulfilled' ? financials.value : { reports: [], notes: [financials.reason?.message] },
    news: news.status === 'fulfilled' ? news.value : { items: [], notes: [news.reason?.message] },
    profile: profile.status === 'fulfilled' ? profile.value : { notes: [profile.reason?.message] },
  }
}
