/**
 * Per-strategy buy/sell advice and a user-weighted local aggregate.
 *
 * Two rules shape this module:
 *
 *  1. Every strategy states what it would do *now*, at a concrete price, not a
 *     vague "bullish". A grid says which level to buy and which to sell; a
 *     breakout says how far price is from the trigger.
 *  2. The weighting layer belongs to the user and stays local. The weights are
 *     applied in the browser (see `client.js`); this module only provides the
 *     arithmetic so both sides agree, and nothing here is added to the model
 *     prompt — the AI never sees these weights or the aggregate.
 *
 * @module dsh-stock-ai-analyst/lib/signals
 */

const clamp = (value, low, high) => Math.min(high, Math.max(low, value))

function round2(value) {
  return Number.isFinite(value) ? Number(value.toFixed(2)) : null
}

/** Default weights, roughly by how often each rule is actionable per day. */
export const DEFAULT_WEIGHTS = {
  grid: 25,
  maCross: 20,
  rsi: 15,
  macd: 15,
  boll: 10,
  breakout: 15,
}

export const SIGNAL_SIDES = ['buy', 'sell', 'hold']

function sideOf(direction) {
  if (direction > 0) return 'buy'
  if (direction < 0) return 'sell'
  return 'hold'
}

function band(value, low, high) {
  if (!Number.isFinite(value)) return 0
  return clamp((value - low) / (high - low), 0, 1)
}

/**
 * Signals for one symbol.
 * @param {object} input `{ candles, indicators, grid }`
 *   `grid` is `{ levels, params }` from the backtest, when available.
 * @returns {Array<{ id: string, label: string, side: string, direction: number,
 *   strength: number, trigger: number|null, stop: number|null, detail: string }>}
 */
export function strategySignals({ candles, indicators, grid }) {
  if (!candles?.length || !indicators?.latest) return []
  const last = candles.at(-1)
  const close = last.close
  const latest = indicators.latest
  const atr = latest.atr || close * 0.02
  const out = []

  // ---- 网格：下一档买 / 上一档卖 -----------------------------------------
  if (grid?.levels?.length) {
    const levels = [...grid.levels].sort((a, b) => a - b)
    const below = [...levels].reverse().find(level => level < close)
    const above = levels.find(level => level > close)
    const nearBelow = below !== undefined && Math.abs(close - below) / close <= 0.0035
    const nearAbove = above !== undefined && Math.abs(above - close) / close <= 0.0035
    let direction = 0
    let strength = 0
    let detail
    if (nearBelow) {
      direction = 1
      strength = 0.8
      detail = `价格 ${round2(close)} 触到网格 ${round2(below)}，按格买入一份`
    } else if (nearAbove) {
      direction = -1
      strength = 0.8
      detail = `价格 ${round2(close)} 触到网格 ${round2(above)}，按格卖出一份`
    } else {
      detail = `价格位于 ${round2(below ?? levels[0])} ~ ${round2(above ?? levels.at(-1))} 之间，挂单等触价`
    }
    out.push({
      id: 'grid',
      label: '网格交易',
      side: sideOf(direction),
      direction,
      strength,
      trigger: nearAbove ? round2(above) : round2(below ?? null),
      stop: null,
      detail,
      buyAt: round2(below ?? null),
      sellAt: round2(above ?? null),
    })
  }

  // ---- 双均线 -------------------------------------------------------------
  const fast = indicators.ma?.['ma5']?.at(-1)
  const slow = indicators.ma?.['ma20']?.at(-1)
  if (Number.isFinite(fast) && Number.isFinite(slow)) {
    const spread = (fast - slow) / slow
    const direction = spread > 0 ? 1 : spread < 0 ? -1 : 0
    out.push({
      id: 'maCross',
      label: '双均线交叉',
      side: sideOf(direction),
      direction,
      strength: clamp(Math.abs(spread) / 0.03, 0.2, 1),
      trigger: round2(direction > 0 ? slow : slow),
      stop: round2(close - 2 * atr),
      detail: direction > 0
        ? `MA5 ${round2(fast)} 在 MA20 ${round2(slow)} 上方，趋势偏多；跌破 ${round2(slow)} 转空`
        : `MA5 ${round2(fast)} 在 MA20 ${round2(slow)} 下方，趋势偏空；站上 ${round2(slow)} 转多`,
    })
  }

  // ---- RSI ---------------------------------------------------------------
  const rsiValue = latest.rsi
  if (Number.isFinite(rsiValue)) {
    let direction = 0
    let strength = 0
    let detail
    if (rsiValue <= 30) {
      direction = 1
      strength = clamp((30 - rsiValue) / 30 + 0.3, 0.3, 1)
      detail = `RSI ${rsiValue} 进入超卖区，均值回归策略买入`
    } else if (rsiValue >= 70) {
      direction = -1
      strength = clamp((rsiValue - 70) / 30 + 0.3, 0.3, 1)
      detail = `RSI ${rsiValue} 进入超买区，均值回归策略卖出`
    } else {
      detail = `RSI ${rsiValue} 位于中性区，等跌破 30 买、升破 70 卖`
    }
    out.push({
      id: 'rsi',
      label: 'RSI 均值回归',
      side: sideOf(direction),
      direction,
      strength,
      trigger: direction > 0 ? round2(close * 0.99) : direction < 0 ? round2(close * 1.01) : null,
      stop: direction > 0 ? round2(close - 1.5 * atr) : null,
      detail,
    })
  }

  // ---- MACD --------------------------------------------------------------
  const histogram = indicators.macd?.histogram?.at(-1)
  if (Number.isFinite(histogram)) {
    const direction = histogram > 0 ? 1 : histogram < 0 ? -1 : 0
    out.push({
      id: 'macd',
      label: 'MACD 趋势',
      side: sideOf(direction),
      direction,
      strength: clamp(Math.abs(histogram) / (atr * 0.5), 0.2, 1),
      trigger: null,
      stop: round2(close - 2 * atr),
      detail: direction > 0
        ? `MACD 柱 ${round2(histogram)} 为正，趋势策略持仓；柱体转负离场`
        : `MACD 柱 ${round2(histogram)} 为负，趋势策略空仓等柱体转正`,
    })
  }

  // ---- 布林带 -------------------------------------------------------------
  const upper = latest.boll?.upper
  const lower = latest.boll?.lower
  if (Number.isFinite(upper) && Number.isFinite(lower) && upper > lower) {
    const position = band(close, lower, upper) // 0 at the lower band, 1 at the upper
    let direction = 0
    let strength = 0
    let detail
    if (close <= lower) {
      direction = 1
      strength = clamp(0.5 + (lower - close) / (lower * 0.02 || 1) * 0.3, 0.4, 1)
      detail = `收盘 ${round2(close)} 跌破下轨 ${round2(lower)}，布林回归策略买入`
    } else if (close >= upper) {
      direction = -1
      strength = clamp(0.5 + (close - upper) / (upper * 0.02 || 1) * 0.3, 0.4, 1)
      detail = `收盘 ${round2(close)} 升破上轨 ${round2(upper)}，布林回归策略卖出`
    } else {
      detail = `价格位于布林带 ${(position * 100).toFixed(0)}% 位置（下轨 ${round2(lower)} / 上轨 ${round2(upper)}），区间内观望`
    }
    out.push({
      id: 'boll',
      label: '布林带回归',
      side: sideOf(direction),
      direction,
      strength,
      trigger: direction > 0 ? round2(lower) : direction < 0 ? round2(upper) : null,
      stop: direction > 0 ? round2(lower - 0.5 * atr) : null,
      detail,
    })
  }

  // ---- 区间突破 -----------------------------------------------------------
  if (candles.length > 25) {
    const lookback = 20
    const priorHigh = Math.max(...candles.slice(-lookback - 1, -1).map(candle => candle.high))
    const priorLow = Math.min(...candles.slice(-11, -1).map(candle => candle.low))
    let direction = 0
    let strength = 0
    let detail
    if (close > priorHigh) {
      direction = 1
      strength = clamp(0.6 + (close / priorHigh - 1) / 0.02 * 0.3, 0.5, 1)
      detail = `收盘 ${round2(close)} 突破近 20 根高点 ${round2(priorHigh)}，突破策略入场`
    } else if (close < priorLow) {
      direction = -1
      strength = clamp(0.6 + (1 - close / priorLow) / 0.02 * 0.3, 0.5, 1)
      detail = `收盘 ${round2(close)} 跌破近 10 根低点 ${round2(priorLow)}，突破策略离场`
    } else {
      detail = `上方突破位 ${round2(priorHigh)}（差 ${((priorHigh / close - 1) * 100).toFixed(1)}%），下方止损位 ${round2(priorLow)}`
    }
    out.push({
      id: 'breakout',
      label: '区间突破',
      side: sideOf(direction),
      direction,
      strength,
      trigger: round2(priorHigh),
      stop: round2(priorLow),
      detail,
    })
  }

  return out
}

/**
 * Weighted aggregate of the signals.
 *
 * A "hold" strategy still counts in the denominator: a rule that is only
 * waiting should dampen the aggregate rather than silently disappear.
 *
 * @param {Array} signals output of `strategySignals`
 * @param {Record<string, number>} weights 0-100 per strategy id
 */
export function aggregateSignals(signals, weights = DEFAULT_WEIGHTS) {
  const list = Array.isArray(signals) ? signals : []
  const effective = list.map(signal => ({
    id: signal.id,
    label: signal.label,
    weight: clamp(Number(weights?.[signal.id] ?? 0) || 0, 0, 100),
    direction: signal.direction,
    strength: signal.strength,
  }))
  const totalWeight = effective.reduce((sum, item) => sum + item.weight, 0)
  const score = totalWeight > 0
    ? effective.reduce((sum, item) => sum + item.weight * item.direction * item.strength, 0) / totalWeight
    : 0
  const side = score >= 0.25 ? 'buy' : score <= -0.25 ? 'sell' : 'hold'
  return {
    score: Number(score.toFixed(4)),
    side,
    totalWeight,
    buyCount: list.filter(signal => signal.side === 'buy').length,
    sellCount: list.filter(signal => signal.side === 'sell').length,
    holdCount: list.filter(signal => signal.side === 'hold').length,
    contributions: effective.map(item => ({
      id: item.id,
      label: item.label,
      weight: item.weight,
      contribution: Number((totalWeight > 0 ? (item.weight * item.direction * item.strength) / totalWeight : 0).toFixed(4)),
    })),
  }
}
