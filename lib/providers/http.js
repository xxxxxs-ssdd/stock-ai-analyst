/**
 * Direct HTTP provider: Eastmoney's public quote endpoints.
 *
 * This is the no-Python fallback. It uses the same public JSON endpoints the
 * market websites call, keeps no key, and returns the same normalized shapes as
 * the AKShare provider so the rest of the plugin cannot tell them apart.
 *
 * @module dsh-stock-ai-analyst/lib/providers/http
 */

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122 Safari/537.36'

async function getJson(url, timeoutMs = 15000) {
  const response = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json,text/plain,*/*', Referer: 'https://quote.eastmoney.com/' },
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).host}`)
  const text = await response.text()
  // Some endpoints answer as JSONP.
  const trimmed = text.trim().replace(/^[A-Za-z_$][\w$.]*\(/, '').replace(/\);?$/, '')
  try {
    return JSON.parse(trimmed)
  } catch {
    throw new Error(`${new URL(url).host} returned a non-JSON body`)
  }
}

function marketOf(market) {
  return String(market || 'cn').toLowerCase()
}

/** Eastmoney `secid` for a symbol; US codes are tried against the three exchanges. */
function secidCandidates(symbol, market) {
  const code = String(symbol).trim()
  if (marketOf(market) === 'hk') return [`116.${code.padStart(5, '0')}`]
  if (marketOf(market) === 'us') return [`105.${code.toUpperCase()}`, `106.${code.toUpperCase()}`, `107.${code.toUpperCase()}`]
  if (/^(6|9|5)/.test(code)) return [`1.${code}`]
  if (/^(4|8)/.test(code)) return [`0.${code}`]
  return [`0.${code}`]
}

const KLT = { day: '101', week: '102', month: '103', '60m': '60', '30m': '30', '15m': '15', '5m': '5' }
const FQT = { qfq: '1', none: '0', hfq: '2' }

export async function httpKline({ symbol, market = 'cn', period = 'day', count = 240, adjust = 'qfq', timeoutMs = 15000 }) {
  const code = String(symbol).trim()
  let lastError = null
  for (const secid of secidCandidates(code, market)) {
    try {
      const klt = KLT[period] ?? KLT.day
      const url = `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${secid}`
        + '&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58'
        + `&klt=${klt}&fqt=${FQT[adjust] ?? FQT.qfq}&end=20500101&lmt=${Math.min(1000, Math.max(30, count))}`
      const body = await getJson(url, timeoutMs)
      const data = body?.data
      if (!data?.klines?.length) {
        lastError = new Error(`no data for ${code}`)
        continue
      }
      const candles = data.klines.map((line) => {
        const [date, open, close, high, low, volume, amount] = String(line).split(',')
        return {
          date: period.endsWith('m') ? date.slice(0, 16) : date,
          open: Number(open),
          high: Number(high),
          low: Number(low),
          close: Number(close),
          volume: Number(volume),
          amount: Number(amount),
        }
      })
      return {
        symbol: data.code ?? code,
        market: marketOf(market),
        name: data.name ?? '',
        period,
        adjust,
        candles,
        source: 'eastmoney',
        notes: ['数据来自东方财富公开行情接口；如需 AKShare 全量数据请在设置中切换数据源。'],
      }
    } catch (error) {
      lastError = error
    }
  }
  throw lastError ?? new Error(`no data for ${code}`)
}

export async function httpQuote({ symbol, market = 'cn', timeoutMs = 15000 }) {
  const code = String(symbol).trim()
  let lastError = null
  for (const secid of secidCandidates(code, market)) {
    try {
      const url = `https://push2.eastmoney.com/api/qt/stock/get?secid=${secid}`
        + '&fields=f43,f44,f45,f46,f47,f48,f57,f58,f59,f60,f116,f117,f162,f167,f168,f170'
      const body = await getJson(url, timeoutMs)
      const data = body?.data
      if (!data) {
        lastError = new Error(`no quote for ${code}`)
        continue
      }
      const scale = 10 ** (Number(data.f59) || 2)
      const value = raw => (typeof raw === 'number' ? Number((raw / scale).toFixed(4)) : null)
      return {
        symbol: data.f57 ?? code,
        market: marketOf(market),
        name: data.f58 ?? '',
        price: value(data.f43),
        high: value(data.f44),
        low: value(data.f45),
        open: value(data.f46),
        previousClose: value(data.f60),
        volume: data.f47 ?? null,
        amount: data.f48 ?? null,
        changePercent: typeof data.f170 === 'number' ? Number((data.f170 / 100).toFixed(2)) : null,
        turnoverRate: typeof data.f168 === 'number' ? Number((data.f168 / 100).toFixed(2)) : null,
        pe: typeof data.f162 === 'number' ? Number((data.f162 / 100).toFixed(2)) : null,
        pb: typeof data.f167 === 'number' ? Number((data.f167 / 100).toFixed(2)) : null,
        marketCap: data.f116 ?? null,
        floatMarketCap: data.f117 ?? null,
        source: 'eastmoney',
      }
    } catch (error) {
      lastError = error
    }
  }
  throw lastError ?? new Error(`no quote for ${code}`)
}

export async function httpProfile({ symbol, market = 'cn', timeoutMs = 15000 }) {
  const quote = await httpQuote({ symbol, market, timeoutMs })
  return {
    symbol: quote.symbol,
    market: quote.market,
    name: quote.name,
    industry: '',
    totalMarketCap: quote.marketCap ?? null,
    floatMarketCap: quote.floatMarketCap ?? null,
    pe: quote.pe ?? null,
    pb: quote.pb ?? null,
    source: 'eastmoney',
  }
}

export async function httpFinancials({ symbol, market = 'cn', count = 8, timeoutMs = 15000 }) {
  if (marketOf(market) !== 'cn') {
    return { symbol, market, reports: [], source: 'eastmoney', notes: ['财务数据目前只覆盖 A 股。'] }
  }
  const filter = encodeURIComponent(`(SECURITY_CODE="${String(symbol).trim()}")`)
  const url = 'https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_LICO_FN_CPD'
    + '&columns=SECURITY_CODE,SECURITY_NAME_ABBR,REPORTDATE,TOTAL_OPERATE_INCOME,PARENT_NETPROFIT,BASIC_EPS,WEIGHTAVG_ROE,YSTZ,SJLTZ,XSMLL,ZCFZL'
    + `&filter=${filter}&pageNumber=1&pageSize=${Math.max(1, count)}&sortColumns=REPORTDATE&sortTypes=-1&source=WEB&client=WEB`
  const body = await getJson(url, timeoutMs)
  const rows = body?.result?.data ?? []
  const reports = rows.map((row) => ({
    date: String(row.REPORTDATE ?? '').slice(0, 10),
    '营业总收入': row.TOTAL_OPERATE_INCOME ?? null,
    '归母净利润': row.PARENT_NETPROFIT ?? null,
    '摊薄每股收益(元)': row.BASIC_EPS ?? null,
    '净资产收益率(%)': row.WEIGHTAVG_ROE ?? null,
    '主营业务收入增长率(%)': row.YSTZ ?? null,
    '净利润增长率(%)': row.SJLTZ ?? null,
    '销售毛利率(%)': row.XSMLL ?? null,
    '资产负债率(%)': row.ZCFZL ?? null,
  }))
  return {
    symbol,
    market: marketOf(market),
    name: rows[0]?.SECURITY_NAME_ABBR ?? '',
    reports,
    source: 'eastmoney',
    notes: ['财务数据来自东方财富数据中心，按报告期倒序。'],
  }
}

/** Announcements, the most stable symbol-scoped text feed Eastmoney exposes. */
async function announcements(symbol, count, timeoutMs) {
  const url = 'https://np-anotice-stock.eastmoney.com/api/security/ann'
    + `?sr=-1&page_size=${count}&page_index=1&ann_type=A&client_source=web&stock_list=${encodeURIComponent(symbol)}`
  const body = await getJson(url, timeoutMs)
  const rows = body?.data?.list ?? []
  return rows.map(row => ({
    title: row.title ?? '',
    summary: (row.columns ?? []).map(column => column.column_name).filter(Boolean).join(' · '),
    publishedAt: String(row.notice_date ?? '').slice(0, 10),
    source: '公告',
    url: row.art_code ? `https://data.eastmoney.com/notices/detail/${symbol}/${row.art_code}.html` : '',
  }))
}

/** Keyword search over Eastmoney's news index. Best-effort: the endpoint is JSONP. */
async function searchNews(keyword, count, timeoutMs) {
  const param = {
    uid: '',
    keyword,
    type: ['cmsArticleWebOld'],
    client: 'web',
    clientType: 'web',
    clientVersion: 'curr',
    param: { cmsArticleWebOld: { searchScope: 'default', sort: 'time', pageIndex: 1, pageSize: count, preTag: '', postTag: '' } },
  }
  const url = `https://search-api-web.eastmoney.com/search/jsonp?cb=stockai&param=${encodeURIComponent(JSON.stringify(param))}`
  const body = await getJson(url, timeoutMs)
  const rows = body?.result?.cmsArticleWebOld ?? []
  return rows.map(row => ({
    title: String(row.title ?? '').replace(/<[^>]+>/g, ''),
    summary: String(row.content ?? '').replace(/<[^>]+>/g, '').slice(0, 400),
    publishedAt: String(row.date ?? '').slice(0, 10),
    source: row.mediaName ?? '东方财富',
    url: row.url ?? '',
  }))
}

export async function httpNews({ symbol, market = 'cn', name = '', count = 10, timeoutMs = 15000 }) {
  if (marketOf(market) !== 'cn') {
    return { symbol, market, items: [], source: 'eastmoney', notes: ['新闻目前只覆盖 A 股。'] }
  }
  const items = []
  const notes = []
  const [announcementResult, searchResult] = await Promise.allSettled([
    announcements(String(symbol).trim(), count, timeoutMs),
    searchNews(name || String(symbol).trim(), count, timeoutMs),
  ])
  if (announcementResult.status === 'fulfilled') items.push(...announcementResult.value)
  else notes.push(`公告接口失败：${announcementResult.reason?.message ?? 'unknown'}`)
  if (searchResult.status === 'fulfilled') items.push(...searchResult.value)
  else notes.push(`新闻搜索失败：${searchResult.reason?.message ?? 'unknown'}`)
  const seen = new Set()
  const unique = items.filter((item) => {
    const key = `${item.title}|${item.publishedAt}`
    if (!item.title || seen.has(key)) return false
    seen.add(key)
    return true
  }).sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt))).slice(0, count)
  return { symbol, market: marketOf(market), items: unique, source: 'eastmoney', notes }
}
