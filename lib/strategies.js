/**
 * Strategy backtests over the loaded candles.
 *
 * Two families live here:
 *
 *  - **网格交易 (grid)**: a range is divided into equal price steps; every step
 *    down buys one lot, every step up sells one lot. It earns in sideways
 *    markets and loses when price leaves the range with inventory.
 *  - **Directional rules**: 双均线, RSI 均值回归, MACD 趋势, 布林回归, 突破.
 *    Each produces buy/sell signals at a close, executed at the next open.
 *
 * Every simulation charges commission and slippage per side, keeps A-share
 * 100-share lots, and reports the same metric set so the page can rank them.
 * Results are deterministic: the same candles and parameters always produce the
 * same numbers, which is what makes them testable.
 *
 * @module dsh-stock-ai-analyst/lib/strategies
 */

const COMMISSION = 0.0003
const SLIPPAGE = 0.0005
const LOT_SIZE = 100

const clamp = (value, low, high) => Math.min(high, Math.max(low, value))

function round2(value) {
  return Number.isFinite(value) ? Number(value.toFixed(2)) : null
}

function lastListed(series, index) {
  const value = series?.[index]
  return Number.isFinite(value) ? value : null
}

function crossUp(series, index, level) {
  const now = series?.[index]
  const before = series?.[index - 1]
  return Number.isFinite(now) && Number.isFinite(before) && before <= level && now > level
}

function crossDown(series, index, level) {
  const now = series?.[index]
  const before = series?.[index - 1]
  return Number.isFinite(now) && Number.isFinite(before) && before >= level && now < level
}

function seriesCrossUp(a, b, index) {
  const nowA = a?.[index]
  const nowB = b?.[index]
  const prevA = a?.[index - 1]
  const prevB = b?.[index - 1]
  if (![nowA, nowB, prevA, prevB].every(Number.isFinite)) return false
  return prevA <= prevB && nowA > nowB
}

function seriesCrossDown(a, b, index) {
  const nowA = a?.[index]
  const nowB = b?.[index]
  const prevA = a?.[index - 1]
  const prevB = b?.[index - 1]
  if (![nowA, nowB, prevA, prevB].every(Number.isFinite)) return false
  return prevA >= prevB && nowA < nowB
}

// ---------------------------------------------------------------- metrics

function metricsOf(equityCurve, trades, bars) {
  if (equityCurve.length === 0) {
    return { totalReturn: 0, annualizedReturn: 0, maxDrawdown: 0, winRate: null, trades: 0, sharpe: null, exposure: 0 }
  }
  const initial = equityCurve[0].equity
  const final = equityCurve.at(-1).equity
  const totalReturn = final / initial - 1
  const annualizedReturn = bars > 0 ? (1 + totalReturn) ** (250 / bars) - 1 : 0

  let peak = initial
  let maxDrawdown = 0
  const dailyReturns = []
  for (let i = 0; i < equityCurve.length; i += 1) {
    const equity = equityCurve[i].equity
    peak = Math.max(peak, equity)
    maxDrawdown = Math.min(maxDrawdown, equity / peak - 1)
    if (i > 0) {
      const previous = equityCurve[i - 1].equity
      if (previous > 0) dailyReturns.push(equity / previous - 1)
    }
  }
  const mean = dailyReturns.length > 0 ? dailyReturns.reduce((a, b) => a + b, 0) / dailyReturns.length : 0
  const variance = dailyReturns.length > 1
    ? dailyReturns.reduce((total, value) => total + (value - mean) ** 2, 0) / (dailyReturns.length - 1)
    : 0
  const sharpe = variance > 0 ? (mean / Math.sqrt(variance)) * Math.sqrt(250) : null

  const closed = trades.filter(trade => trade.profit !== undefined && trade.profit !== null)
  const wins = closed.filter(trade => trade.profit > 0).length
  return {
    totalReturn: Number(totalReturn.toFixed(4)),
    annualizedReturn: Number(annualizedReturn.toFixed(4)),
    maxDrawdown: Number(maxDrawdown.toFixed(4)),
    winRate: closed.length > 0 ? Number((wins / closed.length).toFixed(3)) : null,
    trades: trades.length,
    roundTrips: closed.length,
    sharpe: sharpe === null ? null : Number(sharpe.toFixed(2)),
    exposure: Number((equityCurve.filter(point => point.inPosition).length / equityCurve.length).toFixed(3)),
    finalEquity: round2(final),
  }
}

function buyCost(price, shares) {
  return shares * price * (1 + COMMISSION + SLIPPAGE)
}

function sellProceeds(price, shares) {
  return shares * price * (1 - COMMISSION - SLIPPAGE)
}

// ---------------------------------------------------------------- helpers

/** Signals for the directional rules, one entry per bar: 'buy' | 'sell' | null. */
function signalsFor(strategy, candles, indicators, params) {
  const signals = new Array(candles.length).fill(null)
  switch (strategy) {
    case 'maCross': {
      const fast = indicators.ma[`ma${params.fast}`] ?? []
      const slow = indicators.ma[`ma${params.slow}`] ?? []
      let seeded = false
      for (let i = 1; i < candles.length; i += 1) {
        // The first bar where both averages exist has no "cross" yet, so enter
        // when the fast line is already above the slow one — otherwise a sample
        // that starts mid-trend would never trade at all.
        if (!seeded && Number.isFinite(fast[i]) && Number.isFinite(slow[i])) {
          seeded = true
          if (fast[i] > slow[i]) signals[i] = 'buy'
          continue
        }
        if (seriesCrossUp(fast, slow, i)) signals[i] = 'buy'
        else if (seriesCrossDown(fast, slow, i)) signals[i] = 'sell'
      }
      return signals
    }
    case 'rsiReversion': {
      for (let i = 1; i < candles.length; i += 1) {
        if (crossUp(indicators.rsi, i, params.oversold)) signals[i] = 'buy'
        else if (crossDown(indicators.rsi, i, params.overbought)) signals[i] = 'sell'
      }
      return signals
    }
    case 'macdTrend': {
      const histogram = indicators.macd.histogram
      let seeded = false
      for (let i = 1; i < candles.length; i += 1) {
        if (!seeded && Number.isFinite(histogram[i])) {
          seeded = true
          if (histogram[i] > 0) signals[i] = 'buy'
          continue
        }
        if (crossUp(histogram, i, 0)) signals[i] = 'buy'
        else if (crossDown(histogram, i, 0)) signals[i] = 'sell'
      }
      return signals
    }
    case 'bollReversion': {
      for (let i = 1; i < candles.length; i += 1) {
        const close = candles[i].close
        const lower = lastListed(indicators.boll.lower, i)
        const upper = lastListed(indicators.boll.upper, i)
        if (lower !== null && close < lower) signals[i] = 'buy'
        else if (upper !== null && close > upper) signals[i] = 'sell'
      }
      return signals
    }
    case 'breakout': {
      const lookback = params.lookback
      const exitLookback = params.exitLookback
      for (let i = lookback + 1; i < candles.length; i += 1) {
        const priorHigh = Math.max(...candles.slice(i - lookback, i).map(candle => candle.high))
        const priorLow = Math.min(...candles.slice(i - exitLookback, i).map(candle => candle.low))
        if (candles[i].close > priorHigh) signals[i] = 'buy'
        else if (candles[i].close < priorLow) signals[i] = 'sell'
      }
      return signals
    }
    default:
      return signals
  }
}

/** Long-only, all-in engine: a signal at bar i executes at the open of bar i+1. */
function runDirectional({ candles, signals, initialCash }) {
  let cash = initialCash
  let shares = 0
  let entry = null
  const trades = []
  const equityCurve = []

  for (let i = 0; i < candles.length; i += 1) {
    const pending = i > 0 ? signals[i - 1] : null
    if (pending === 'buy' && shares === 0) {
      const price = candles[i].open
      const budget = cash * 0.98
      const quantity = Math.floor(budget / (price * (1 + COMMISSION + SLIPPAGE)) / LOT_SIZE) * LOT_SIZE
      if (quantity > 0) {
        cash -= buyCost(price, quantity)
        shares += quantity
        entry = { date: candles[i].date, price, shares: quantity, cash }
        // Every fill is a trade: the count in the metrics is fills, while the
        // win rate only looks at closed round trips (sells with a profit).
        trades.push({ date: candles[i].date, side: 'buy', price, shares: quantity })
      }
    } else if (pending === 'sell' && shares > 0) {
      const price = candles[i].open
      cash += sellProceeds(price, shares)
      const profit = entry ? (price * (1 - COMMISSION - SLIPPAGE)) / (entry.price * (1 + COMMISSION + SLIPPAGE)) - 1 : 0
      trades.push({ date: candles[i].date, side: 'sell', price, shares, profit, entryDate: entry?.date })
      shares = 0
      entry = null
    }
    equityCurve.push({ date: candles[i].date, equity: cash + shares * candles[i].close, inPosition: shares > 0 })
  }
  return { trades, equityCurve, openPosition: shares > 0 ? { shares, entry } : null, cash }
}

/**
 * Grid engine.
 *
 * The grid is a ladder of prices between `lower` and `upper`. Buying happens
 * when a close crosses down through a level, selling when it crosses up through
 * the level it previously bought at — so inventory accumulates in a falling
 * market and unwinds on the way back up.
 */
function runGrid({ candles, params, initialCash }) {
  const lower = params.lower
  const upper = params.upper
  const grids = Math.max(2, Math.min(60, Math.round(params.grids)))
  const step = (upper - lower) / grids
  const levels = Array.from({ length: grids + 1 }, (_, index) => Number((lower + step * index).toFixed(4)))
  const perGridCash = (initialCash * clamp(params.position ?? 0.6, 0.05, 1)) / grids
  let cash = initialCash
  let shares = 0
  const lots = [] // FIFO of bought lots {price, shares}
  const trades = []
  const equityCurve = []
  let outOfRange = 0

  const levelOf = price => clamp(Math.floor((price - lower) / step), 0, grids)

  let lastClose = null
  let previousLevel = null
  for (let i = 0; i < candles.length; i += 1) {
    const candle = candles[i]
    const close = candle.close
    if (close < lower || close > upper) outOfRange += 1
    const level = levelOf(close)

    if (lastClose !== null && level !== previousLevel) {
      const price = candle.open
      if (level < previousLevel && cash >= perGridCash) {
        // Crossed down: buy one lot at the level that was crossed.
        const target = levels[level + 1] ?? close
        const quantity = Math.floor(perGridCash / (target * (1 + COMMISSION + SLIPPAGE)) / LOT_SIZE) * LOT_SIZE
        if (quantity > 0 && cash >= buyCost(price, quantity)) {
          cash -= buyCost(price, quantity)
          shares += quantity
          lots.push({ price, shares: quantity, date: candle.date })
          trades.push({ date: candle.date, side: 'buy', price, shares: quantity, level: target })
        }
      } else if (level > previousLevel && shares > 0) {
        // Crossed up: sell the oldest lot at the level that was crossed.
        const lot = lots.shift()
        if (lot) {
          const quantity = Math.min(lot.shares, shares)
          cash += sellProceeds(price, quantity)
          shares -= quantity
          const profit = (price * (1 - COMMISSION - SLIPPAGE)) / (lot.price * (1 + COMMISSION + SLIPPAGE)) - 1
          trades.push({ date: candle.date, side: 'sell', price, shares: quantity, profit, entryDate: lot.date, level: levels[level] })
          if (quantity < lot.shares) lots.unshift({ ...lot, shares: lot.shares - quantity })
        }
      }
    }
    lastClose = close
    previousLevel = level
    equityCurve.push({ date: candle.date, equity: cash + shares * close, inPosition: shares > 0 })
  }

  return {
    trades,
    equityCurve,
    levels,
    step: Number(step.toFixed(4)),
    outOfRange,
    openPosition: shares > 0 ? { shares, lots } : null,
    cash,
  }
}

// ---------------------------------------------------------------- catalog

export const STRATEGIES = [
  {
    id: 'grid',
    label: '网格交易',
    kind: 'grid',
    description: '在价格区间内等分网格，跌一格买一份、涨一格卖一份；适合震荡，单边行情会留下持仓。',
    params: { lower: null, upper: null, grids: 10, position: 0.6 },
    ranges: { grids: [3, 40] },
  },
  {
    id: 'maCross',
    label: '双均线交叉',
    kind: 'directional',
    description: 'MA 快线上穿慢线买入，下穿卖出；趋势行情有效，震荡中容易被反复止损。',
    params: { fast: 5, slow: 20 },
  },
  {
    id: 'rsiReversion',
    label: 'RSI 均值回归',
    kind: 'directional',
    description: 'RSI 上穿超卖线买入、下穿超买线卖出；适合震荡，趋势中可能过早离场。',
    params: { oversold: 30, overbought: 70 },
  },
  {
    id: 'macdTrend',
    label: 'MACD 趋势',
    kind: 'directional',
    description: 'MACD 柱由负转正买入、由正转负卖出；跟趋势，信号偏慢。',
    params: {},
  },
  {
    id: 'bollReversion',
    label: '布林带回归',
    kind: 'directional',
    description: '跌破下轨买入、升破上轨卖出；博取超跌反弹。',
    params: {},
  },
  {
    id: 'breakout',
    label: '区间突破',
    kind: 'directional',
    description: '收盘突破前 N 根高点买入、跌破前 M 根低点卖出；抓单边启动。',
    params: { lookback: 20, exitLookback: 10 },
  },
]

export function strategyById(id) {
  return STRATEGIES.find(strategy => strategy.id === id) ?? STRATEGIES[0]
}

/** Default grid bounds: the recent range, padded a little. */
export function defaultGridRange(candles, lookback = 60) {
  const window = candles.slice(-lookback)
  if (window.length === 0) return { lower: 0, upper: 0 }
  const highest = Math.max(...window.map(candle => candle.high))
  const lowest = Math.min(...window.map(candle => candle.low))
  const pad = (highest - lowest) * 0.05
  return { lower: Number((lowest - pad).toFixed(2)), upper: Number((highest + pad).toFixed(2)) }
}

/**
 * Run one strategy.
 * @param {string} id strategy id
 * @param {Array} candles OHLCV, oldest first
 * @param {object} indicators output of computeIndicators
 * @param {object} [params] overrides merged over the strategy defaults
 * @param {{initialCash?: number}} [options]
 */
export function runStrategy(id, candles, indicators, params = {}, options = {}) {
  const definition = strategyById(id)
  const merged = { ...definition.params, ...params }
  const initialCash = options.initialCash ?? 100000
  if (candles.length < 30) {
    return {
      id: definition.id,
      label: definition.label,
      params: merged,
      error: '样本不足 30 根，无法回测',
      metrics: null,
      equityCurve: [],
      trades: [],
    }
  }

  if (definition.kind === 'grid') {
    const range = defaultGridRange(candles)
    const lower = Number(merged.lower ?? range.lower)
    const upper = Number(merged.upper ?? range.upper)
    if (!(upper > lower)) {
      return { id: definition.id, label: definition.label, params: merged, error: '区间上沿必须高于下沿', metrics: null, equityCurve: [], trades: [] }
    }
    const result = runGrid({ candles, params: { ...merged, lower, upper }, initialCash })
    const metrics = metricsOf(result.equityCurve, result.trades, candles.length)
    return {
      id: definition.id,
      label: definition.label,
      params: { ...merged, lower, upper },
      levels: result.levels,
      step: result.step,
      outOfRange: result.outOfRange,
      openPosition: result.openPosition,
      metrics,
      equityCurve: result.equityCurve,
      trades: result.trades,
    }
  }

  const signals = signalsFor(definition.id, candles, indicators, merged)
  const result = runDirectional({ candles, signals, initialCash })
  const metrics = metricsOf(result.equityCurve, result.trades, candles.length)
  return {
    id: definition.id,
    label: definition.label,
    params: merged,
    openPosition: result.openPosition,
    metrics,
    equityCurve: result.equityCurve,
    trades: result.trades,
  }
}

/**
 * Run every strategy on one symbol and rank them.
 * @returns {{ results: Array, best: string, regime: { label: string, detail: string } }}
 */
export function runAllStrategies(candles, indicators, options = {}) {
  const results = STRATEGIES.map(definition => {
    const params = options.params?.[definition.id] ?? {}
    try {
      return runStrategy(definition.id, candles, indicators, params, options)
    } catch (error) {
      return {
        id: definition.id,
        label: definition.label,
        params: { ...definition.params, ...params },
        error: error.message,
        metrics: null,
        equityCurve: [],
        trades: [],
      }
    }
  })
  const ranked = [...results]
    .filter(result => result.metrics && !result.error)
    .sort((a, b) => b.metrics.totalReturn - a.metrics.totalReturn)

  // A coarse regime read, used to explain *why* the winner won.
  const window = candles.slice(-60)
  const highest = Math.max(...window.map(candle => candle.high))
  const lowest = Math.min(...window.map(candle => candle.low))
  const range = lowest > 0 ? (highest - lowest) / lowest : 0
  const closes = candles.map(candle => candle.close)
  const netChange = closes.at(-1) / closes[Math.max(0, closes.length - 60)] - 1
  const trending = Math.abs(netChange) > 0.12 && range > 0.18
  return {
    results,
    best: ranked[0]?.id ?? null,
    regime: {
      label: trending ? '趋势' : '震荡',
      detail: `近 60 根振幅 ${(range * 100).toFixed(1)}%，区间净变化 ${(netChange * 100).toFixed(1)}%`,
    },
  }
}

/** Compact prompt/UI summary of the backtests. */
export function describeStrategies(run) {
  if (!run || !run.results?.length) return 'no strategy backtest'
  const lines = [`市场状态判断：${run.regime.label}（${run.regime.detail}）；参数已含 0.03% 佣金 + 0.05% 滑点`]
  for (const result of run.results) {
    if (!result.metrics) {
      lines.push(`- ${result.label}：${result.error ?? '无法回测'}`)
      continue
    }
    const m = result.metrics
    const extra = result.id === 'grid' && result.params?.lower !== undefined
      ? `（区间 ${result.params.lower}~${result.params.upper}，${result.params.grids} 格，未平仓 ${result.openPosition ? `${result.openPosition.shares} 股` : '无'}）`
      : ''
    lines.push(
      `- ${result.label}${extra}：总收益 ${(m.totalReturn * 100).toFixed(2)}%，年化 ${(m.annualizedReturn * 100).toFixed(1)}%，`
      + `最大回撤 ${(m.maxDrawdown * 100).toFixed(2)}%，成交 ${m.trades} 笔，`
      + `胜率 ${m.winRate === null ? '—' : `${(m.winRate * 100).toFixed(0)}%`}，夏普 ${m.sharpe ?? '—'}`,
    )
  }
  return lines.join('\n')
}
