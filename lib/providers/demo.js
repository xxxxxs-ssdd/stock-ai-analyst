/**
 * Deterministic sample market data.
 *
 * The sample exists so the page, the indicators and the drawn overlays can be
 * exercised without a network, and so an offline user still sees what the
 * plugin does. It is clearly labelled as sample data everywhere it appears: it
 * is generated from a fixed seed, never fetched, and never presented as a real
 * quote.
 *
 * @module dsh-stock-ai-analyst/lib/providers/demo
 */

function hash(text) {
  let value = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    value ^= text.charCodeAt(i)
    value = Math.imul(value, 16777619)
  }
  return value >>> 0
}

function mulberry32(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function gaussian(random) {
  let u = 0
  let v = 0
  while (u === 0) u = random()
  while (v === 0) v = random()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

function businessDays(count) {
  const dates = []
  const cursor = new Date()
  cursor.setHours(0, 0, 0, 0)
  while (dates.length < count) {
    const day = cursor.getDay()
    if (day !== 0 && day !== 6) {
      dates.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`)
    }
    cursor.setDate(cursor.getDate() - 1)
  }
  return dates.reverse()
}

/**
 * A reproducible candle series: two regimes, a pullback, volume that reacts to
 * the size of the move, and a gap or two so the chart is not a straight line.
 */
export function demoCandles(symbol = 'DEMO', count = 240) {
  const random = mulberry32(hash(`demo:${symbol}`))
  const dates = businessDays(count)
  const candles = []
  let price = 18 + random() * 22
  for (let i = 0; i < count; i += 1) {
    const progress = i / count
    const drift = progress < 0.45 ? -0.0011 : progress < 0.7 ? 0.0032 : 0.0014
    const shock = i === Math.floor(count * 0.62) ? 0.045 : i === Math.floor(count * 0.28) ? -0.04 : 0
    const change = drift + gaussian(random) * 0.016 + shock
    const open = price
    const close = Math.max(1, open * (1 + change))
    const spread = Math.abs(change) + 0.004 + random() * 0.006
    const high = Math.max(open, close) * (1 + spread * random())
    const low = Math.min(open, close) * (1 - spread * random())
    const volume = Math.round((800000 + random() * 900000) * (1 + Math.abs(change) * 18))
    candles.push({
      date: dates[i],
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(close.toFixed(2)),
      volume,
      amount: Math.round(volume * ((open + close + high + low) / 4)),
    })
    price = close
  }
  return candles
}

export function demoKline({ symbol = '600519', market = 'cn', period = 'day', count = 240 } = {}) {
  const candles = demoCandles(symbol, Math.max(60, Math.min(500, count)))
  return {
    symbol,
    market,
    period,
    name: '示例数据 DEMO',
    adjust: 'none',
    source: 'demo',
    notes: ['示例数据：由固定随机种子生成，仅用于演示界面与指标，不代表任何真实标的。'],
    candles,
  }
}

export function demoProfile({ symbol = '600519', market = 'cn' } = {}) {
  return {
    symbol,
    market,
    name: '示例数据 DEMO',
    industry: '示例行业',
    listingDate: '2001-08-27',
    totalMarketCap: 1.89e12,
    floatMarketCap: 1.89e12,
    source: 'demo',
    notes: ['示例数据。'],
  }
}

export function demoQuote({ symbol = '600519', market = 'cn' } = {}) {
  const candles = demoCandles(symbol, 90)
  const last = candles[candles.length - 1]
  const previous = candles[candles.length - 2]
  return {
    symbol,
    market,
    name: '示例数据 DEMO',
    price: last.close,
    changePercent: Number((((last.close - previous.close) / previous.close) * 100).toFixed(2)),
    open: last.open,
    high: last.high,
    low: last.low,
    previousClose: previous.close,
    volume: last.volume,
    amount: last.amount,
    source: 'demo',
    notes: ['示例数据。'],
  }
}

export function demoFinancials({ symbol = '600519', market = 'cn', count = 8 } = {}) {
  const reports = []
  const random = mulberry32(hash(`fin:${symbol}`))
  const now = new Date()
  for (let i = 0; i < count; i += 1) {
    const quarter = now.getMonth() - i * 3
    const year = now.getFullYear() + Math.floor(quarter / 12)
    const month = ((quarter % 12) + 12) % 12
    const day = month === 2 ? 31 : 30
    reports.push({
      date: `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      '摊薄每股收益(元)': Number((1.2 + random()).toFixed(2)),
      '每股净资产_调整后(元)': Number((9 + random() * 4).toFixed(2)),
      '净资产收益率(%)': Number((6 + random() * 5).toFixed(2)),
      '主营业务收入增长率(%)': Number((random() * 18 - 3).toFixed(2)),
      '净利润增长率(%)': Number((random() * 22 - 6).toFixed(2)),
      '资产负债率(%)': Number((30 + random() * 18).toFixed(2)),
      '销售毛利率(%)': Number((45 + random() * 12).toFixed(2)),
    })
  }
  return {
    symbol,
    market,
    reports,
    source: 'demo',
    notes: ['示例数据：由固定随机种子生成，仅用于演示。'],
  }
}

export function demoNews({ symbol = '600519', market = 'cn', count = 8 } = {}) {
  const titles = [
    '示例：公司发布年度业绩预告，营收同比小幅增长',
    '示例：行业景气度回升，机构上调板块评级',
    '示例：公司公告回购股份进展',
    '示例：北向资金连续三日净买入该板块',
    '示例：公司新产品进入试产阶段',
    '示例：监管发布行业新规，短期扰动情绪',
    '示例：券商研报提示估值修复机会',
    '示例：公司高管增持计划实施完毕',
  ]
  const today = new Date()
  const items = titles.slice(0, Math.max(1, Math.min(titles.length, count))).map((title, index) => {
    const date = new Date(today)
    date.setDate(today.getDate() - index)
    return {
      title,
      summary: '这是一条示例新闻，用于演示舆情列表与 AI 舆情摘要；不代表任何真实事件。',
      publishedAt: date.toISOString().slice(0, 10),
      source: '示例数据',
      url: '',
    }
  })
  return { symbol, market, items, source: 'demo', notes: ['示例数据。'] }
}
