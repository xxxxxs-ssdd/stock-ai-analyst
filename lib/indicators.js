/**
 * Technical indicators used by both halves of the plugin.
 *
 * Every function is pure, takes plain arrays (oldest first, `null` for a
 * missing value), and returns arrays of the same length where the first
 * `period - 1` entries are `null`. The Host imports this module when it builds
 * the AI request and when it answers `/indicators`; the browser imports nothing
 * from here and instead receives the computed series, so the two sides can
 * never disagree about a formula.
 *
 * @module dsh-stock-ai-analyst/lib/indicators
 */

/** @typedef {{ date: string, open: number, high: number, low: number, close: number, volume: number, amount?: number }} Candle */

function round(value, digits = 4) {
  if (!Number.isFinite(value)) return null
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

/** Simple moving average. */
export function sma(values, period) {
  const out = new Array(values.length).fill(null)
  if (period <= 0) return out
  let sum = 0
  let count = 0
  for (let i = 0; i < values.length; i += 1) {
    const value = values[i]
    if (Number.isFinite(value)) {
      sum += value
      count += 1
    }
    if (i >= period) {
      const drop = values[i - period]
      if (Number.isFinite(drop)) {
        sum -= drop
        count -= 1
      }
    }
    if (i >= period - 1 && count === period) out[i] = round(sum / period)
  }
  return out
}

/** Exponential moving average seeded with the first simple average. */
export function ema(values, period) {
  const out = new Array(values.length).fill(null)
  if (period <= 0) return out
  const k = 2 / (period + 1)
  let prev = null
  for (let i = 0; i < values.length; i += 1) {
    const value = values[i]
    if (!Number.isFinite(value)) continue
    if (prev === null) {
      if (i >= period - 1) {
        const seed = sma(values.slice(0, i + 1), period)[i]
        if (seed !== null) {
          prev = seed
          out[i] = round(seed)
        }
      }
      continue
    }
    prev = value * k + prev * (1 - k)
    out[i] = round(prev)
  }
  return out
}

/** Moving average convergence/divergence. */
export function macd(closes, fast = 12, slow = 26, signal = 9) {
  const fastLine = ema(closes, fast)
  const slowLine = ema(closes, slow)
  const dif = closes.map((_, i) => (fastLine[i] === null || slowLine[i] === null ? null : round(fastLine[i] - slowLine[i])))
  const difValues = dif.map(value => (value === null ? 0 : value))
  const deaRaw = ema(difValues, signal)
  const firstDated = dif.findIndex(value => value !== null)
  const dea = deaRaw.map((value, i) => (i < firstDated || value === null ? null : value))
  const histogram = dif.map((value, i) => (value === null || dea[i] === null ? null : round((value - dea[i]) * 2)))
  return { dif, dea, histogram }
}

/** Wilder's relative strength index. */
export function rsi(closes, period = 14) {
  const out = new Array(closes.length).fill(null)
  if (closes.length <= period) return out
  let gain = 0
  let loss = 0
  for (let i = 1; i <= period; i += 1) {
    const change = closes[i] - closes[i - 1]
    if (change >= 0) gain += change
    else loss -= change
  }
  let avgGain = gain / period
  let avgLoss = loss / period
  out[period] = round(avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss), 2)
  for (let i = period + 1; i < closes.length; i += 1) {
    const change = closes[i] - closes[i - 1]
    const up = change > 0 ? change : 0
    const down = change < 0 ? -change : 0
    avgGain = (avgGain * (period - 1) + up) / period
    avgLoss = (avgLoss * (period - 1) + down) / period
    out[i] = round(avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss), 2)
  }
  return out
}

/** Bollinger bands around a simple moving average. */
export function boll(closes, period = 20, multiplier = 2) {
  const middle = sma(closes, period)
  const upper = new Array(closes.length).fill(null)
  const lower = new Array(closes.length).fill(null)
  const width = new Array(closes.length).fill(null)
  for (let i = period - 1; i < closes.length; i += 1) {
    const window = closes.slice(i - period + 1, i + 1)
    const mean = middle[i]
    if (mean === null) continue
    const variance = window.reduce((total, value) => total + (value - mean) ** 2, 0) / period
    const deviation = Math.sqrt(variance)
    upper[i] = round(mean + multiplier * deviation)
    lower[i] = round(mean - multiplier * deviation)
    width[i] = round((upper[i] - lower[i]) / mean, 6)
  }
  return { middle, upper, lower, width }
}

/** Stochastic KDJ. */
export function kdj(highs, lows, closes, period = 9, smoothK = 3, smoothD = 3) {
  const k = new Array(closes.length).fill(null)
  const d = new Array(closes.length).fill(null)
  const j = new Array(closes.length).fill(null)
  let previousK = 50
  let previousD = 50
  for (let i = 0; i < closes.length; i += 1) {
    if (i < period - 1) continue
    let highest = -Infinity
    let lowest = Infinity
    for (let n = i - period + 1; n <= i; n += 1) {
      if (Number.isFinite(highs[n])) highest = Math.max(highest, highs[n])
      if (Number.isFinite(lows[n])) lowest = Math.min(lowest, lows[n])
    }
    const rsv = highest === lowest ? 50 : ((closes[i] - lowest) / (highest - lowest)) * 100
    previousK = (previousK * (smoothK - 1) + rsv) / smoothK
    previousD = (previousD * (smoothD - 1) + previousK) / smoothD
    k[i] = round(previousK, 2)
    d[i] = round(previousD, 2)
    j[i] = round(3 * previousK - 2 * previousD, 2)
  }
  return { k, d, j }
}

/** Average true range, the usual volatility unit for stops. */
export function atr(highs, lows, closes, period = 14) {
  const trueRanges = closes.map((close, i) => {
    if (i === 0) return highs[0] - lows[0]
    return Math.max(highs[i] - lows[i], Math.abs(highs[i] - closes[i - 1]), Math.abs(lows[i] - closes[i - 1]))
  })
  const out = new Array(closes.length).fill(null)
  let prev = null
  for (let i = 0; i < trueRanges.length; i += 1) {
    if (i < period - 1) continue
    if (prev === null) {
      const seed = trueRanges.slice(0, period).reduce((a, b) => a + b, 0) / period
      prev = seed
    } else {
      prev = (prev * (period - 1) + trueRanges[i]) / period
    }
    out[i] = round(prev)
  }
  return out
}

/** Volume-weighted average price over a rolling window. */
export function vwap(candles, period = 20) {
  const out = new Array(candles.length).fill(null)
  for (let i = 0; i < candles.length; i += 1) {
    if (i < period - 1) continue
    let volume = 0
    let notional = 0
    for (let n = i - period + 1; n <= i; n += 1) {
      const candle = candles[n]
      const value = candle.amount ?? ((candle.high + candle.low + candle.close) / 3) * candle.volume
      volume += candle.volume
      notional += value
    }
    out[i] = volume > 0 ? round(notional / volume) : null
  }
  return out
}

/** Percentage change between consecutive closes; `null` at index 0. */
export function returns(closes) {
  return closes.map((close, i) => (i === 0 || !closes[i - 1] ? null : round((close / closes[i - 1] - 1) * 100, 4)))
}

function mean(values) {
  if (values.length === 0) return 0
  return values.reduce((total, value) => total + value, 0) / values.length
}

function stdev(values) {
  if (values.length < 2) return 0
  const avg = mean(values)
  return Math.sqrt(values.reduce((total, value) => total + (value - avg) ** 2, 0) / (values.length - 1))
}

/** On-balance volume: cumulative signed volume, a trend-confirmation line. */
export function obv(candles) {
  const out = new Array(candles.length).fill(null)
  let total = 0
  for (let i = 0; i < candles.length; i += 1) {
    const previous = i > 0 ? candles[i - 1].close : candles[i].close
    if (candles[i].close > previous) total += candles[i].volume
    else if (candles[i].close < previous) total -= candles[i].volume
    out[i] = total
  }
  return out
}

/** Commodity channel index: deviation from the typical price's own average. */
export function cci(highs, lows, closes, period = 20) {
  const out = new Array(closes.length).fill(null)
  const typical = closes.map((close, i) => (highs[i] + lows[i] + close) / 3)
  for (let i = period - 1; i < closes.length; i += 1) {
    const window = typical.slice(i - period + 1, i + 1)
    const average = window.reduce((total, value) => total + value, 0) / period
    const deviation = window.reduce((total, value) => total + Math.abs(value - average), 0) / period
    out[i] = deviation === 0 ? 0 : round((typical[i] - average) / (0.015 * deviation), 2)
  }
  return out
}

/** Williams %R: where the close sits inside the period range, -100 (weak) to 0 (strong). */
export function wr(highs, lows, closes, period = 14) {
  const out = new Array(closes.length).fill(null)
  for (let i = period - 1; i < closes.length; i += 1) {
    let highest = -Infinity
    let lowest = Infinity
    for (let n = i - period + 1; n <= i; n += 1) {
      if (Number.isFinite(highs[n])) highest = Math.max(highest, highs[n])
      if (Number.isFinite(lows[n])) lowest = Math.min(lowest, lows[n])
    }
    out[i] = highest === lowest ? -50 : round(((highest - closes[i]) / (highest - lowest)) * -100, 2)
  }
  return out
}

/** Money flow index: volume-weighted RSI over typical price. */
export function mfi(candles, period = 14) {
  const out = new Array(candles.length).fill(null)
  const typical = candles.map(candle => (candle.high + candle.low + candle.close) / 3)
  for (let i = period; i < candles.length; i += 1) {
    let positive = 0
    let negative = 0
    for (let n = i - period + 1; n <= i; n += 1) {
      const flow = typical[n] * (candles[n].volume || 0)
      if (typical[n] > typical[n - 1]) positive += flow
      else if (typical[n] < typical[n - 1]) negative += flow
    }
    out[i] = negative === 0 ? 100 : round(100 - 100 / (1 + positive / negative), 2)
  }
  return out
}

/** Full indicator pack for one candle series, with the latest values spelled out. */
export function computeIndicators(candles, options = {}) {
  const closes = candles.map(candle => candle.close)
  const highs = candles.map(candle => candle.high)
  const lows = candles.map(candle => candle.low)
  const volumes = candles.map(candle => candle.volume)
  const maPeriods = options.maPeriods ?? [5, 10, 20, 60]
  const ma = {}
  for (const period of maPeriods) ma[`ma${period}`] = sma(closes, period)
  const macdSeries = macd(closes, options.macdFast ?? 12, options.macdSlow ?? 26, options.macdSignal ?? 9)
  const rsiSeries = rsi(closes, options.rsiPeriod ?? 14)
  const bollSeries = boll(closes, options.bollPeriod ?? 20, options.bollMultiplier ?? 2)
  const kdjSeries = kdj(highs, lows, closes)
  const atrSeries = atr(highs, lows, closes, options.atrPeriod ?? 14)
  const obvSeries = obv(candles)
  const cciSeries = cci(highs, lows, closes, options.cciPeriod ?? 20)
  const wrSeries = wr(highs, lows, closes, options.wrPeriod ?? 14)
  const mfiSeries = mfi(candles, options.mfiPeriod ?? 14)
  const volumeMa = sma(volumes, 5)
  const last = candles.length - 1
  const latest = last >= 0 ? {
    date: candles[last].date,
    close: closes[last],
    ma: Object.fromEntries(Object.entries(ma).map(([key, series]) => [key, series[last]])),
    macd: { dif: macdSeries.dif[last], dea: macdSeries.dea[last], histogram: macdSeries.histogram[last] },
    rsi: rsiSeries[last],
    boll: { middle: bollSeries.middle[last], upper: bollSeries.upper[last], lower: bollSeries.lower[last], width: bollSeries.width[last] },
    kdj: { k: kdjSeries.k[last], d: kdjSeries.d[last], j: kdjSeries.j[last] },
    atr: atrSeries[last],
    obv: obvSeries[last],
    cci: cciSeries[last],
    wr: wrSeries[last],
    mfi: mfiSeries[last],
    volume: volumes[last],
    volumeMa5: volumeMa[last],
  } : null
  return {
    ma,
    macd: macdSeries,
    rsi: rsiSeries,
    boll: bollSeries,
    kdj: kdjSeries,
    atr: atrSeries,
    obv: obvSeries,
    cci: cciSeries,
    wr: wrSeries,
    mfi: mfiSeries,
    volumeMa5: volumeMa,
    latest,
  }
}

/**
 * Swing pivots used for support and resistance: a bar whose high (or low) is
 * the extreme of `width` bars on both sides.
 */
export function pivots(candles, width = 3) {
  const highs = []
  const lows = []
  for (let i = width; i < candles.length - width; i += 1) {
    let isHigh = true
    let isLow = true
    for (let n = i - width; n <= i + width; n += 1) {
      if (n === i) continue
      if (candles[n].high >= candles[i].high) isHigh = false
      if (candles[n].low <= candles[i].low) isLow = false
    }
    if (isHigh) highs.push({ index: i, price: candles[i].high })
    if (isLow) lows.push({ index: i, price: candles[i].low })
  }
  return { highs, lows }
}

/**
 * Nearest support and resistance levels: swing pivots first, then round-number
 * fallbacks derived from the recent range when the series has no clean pivot.
 */
export function supportResistance(candles, count = 3) {
  const last = candles.length - 1
  if (last < 2) return { support: [], resistance: [] }
  const price = candles[last].close
  const { highs, lows } = pivots(candles, 2)
  const pick = (list, below) => {
    const prices = [...new Set(list.map(item => round(item.price, 2)))]
      .filter(value => (below ? value < price * 1.001 : value > price * 0.999))
      .sort((a, b) => (below ? b - a : a - b))
    return prices.slice(0, count)
  }
  const support = pick(lows, true)
  const resistance = pick(highs, false)
  const window = candles.slice(Math.max(0, last - 59))
  const highest = Math.max(...window.map(candle => candle.high))
  const lowest = Math.min(...window.map(candle => candle.low))
  if (support.length === 0) support.push(round(lowest, 2))
  if (resistance.length === 0) resistance.push(round(highest, 2))
  return { support, resistance }
}

/**
 * Statistical forecast: drift from the last `lookback` sessions grown over
 * `horizon` sessions, with a one-sigma cone scaled by the observed daily
 * volatility. It is a baseline the AI answer can override, not a promise.
 */
export function forecast(candles, horizon = 20, lookback = 60) {
  const last = candles.length - 1
  if (last < 5) return null
  const window = candles.slice(Math.max(1, last - lookback + 1))
  const logReturns = []
  for (let i = 1; i < window.length; i += 1) logReturns.push(Math.log(window[i].close / window[i - 1].close))
  const drift = mean(logReturns)
  const sigma = stdev(logReturns)
  const start = candles[last].close
  const points = []
  for (let step = 1; step <= horizon; step += 1) {
    const median = start * Math.exp(drift * step)
    const band = sigma * Math.sqrt(step)
    points.push({
      step,
      price: round(median, 2),
      upper: round(median * Math.exp(1.28 * band), 2),
      lower: round(median * Math.exp(-1.28 * band), 2),
    })
  }
  const annualDrift = drift * 250
  return {
    method: 'drift-volatility',
    horizon,
    lookback: window.length,
    dailyDrift: round(drift, 6),
    dailyVolatility: round(sigma, 6),
    annualizedDrift: round(annualDrift, 4),
    annualizedVolatility: round(sigma * Math.sqrt(250), 4),
    points,
  }
}

/** Fibonacci retracement levels between two anchor prices: ratio 0 sits at `from`, 1 at `to`. */
export function fibonacci(from, to) {
  const ratios = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.272, 1.618]
  return ratios.map(ratio => ({ ratio, price: round(from + (to - from) * ratio, 2) }))
}

/** Rolling correlation of two return series (used for index/beta context). */
export function correlation(a, b) {
  const n = Math.min(a.length, b.length)
  if (n < 3) return null
  const x = a.slice(-n)
  const y = b.slice(-n)
  const meanX = mean(x)
  const meanY = mean(y)
  let covariance = 0
  let varianceX = 0
  let varianceY = 0
  for (let i = 0; i < n; i += 1) {
    covariance += (x[i] - meanX) * (y[i] - meanY)
    varianceX += (x[i] - meanX) ** 2
    varianceY += (y[i] - meanY) ** 2
  }
  if (varianceX === 0 || varianceY === 0) return null
  return round(covariance / Math.sqrt(varianceX * varianceY), 4)
}

/** Compact text summary of the latest indicator state, fed to the model. */
export function describeLatest(candles, indicators) {
  const latest = indicators.latest
  if (!latest) return 'no data'
  const last = candles[candles.length - 1]
  const previous = candles[candles.length - 2]
  const change = previous ? ((last.close / previous.close - 1) * 100).toFixed(2) : '0.00'
  const lines = [
    `date ${last.date}`,
    `close ${last.close} (${change}%)`,
    `MA5 ${latest.ma.ma5} MA10 ${latest.ma.ma10} MA20 ${latest.ma.ma20} MA60 ${latest.ma.ma60}`,
    `MACD dif ${latest.macd.dif} dea ${latest.macd.dea} hist ${latest.macd.histogram}`,
    `RSI14 ${latest.rsi}`,
    `BOLL up ${latest.boll.upper} mid ${latest.boll.middle} low ${latest.boll.lower} width ${latest.boll.width}`,
    `KDJ k ${latest.kdj.k} d ${latest.kdj.d} j ${latest.kdj.j}`,
    `ATR14 ${latest.atr}`,
    `CCI20 ${latest.cci} WR14 ${latest.wr} MFI14 ${latest.mfi}`,
    `volume ${latest.volume} vs MA5 ${latest.volumeMa5}`,
  ]
  return lines.join('\n')
}
