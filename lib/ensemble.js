/**
 * Multi-method quantitative ensemble.
 *
 * A single model answer is one opinion, and its stated confidence is often a
 * constant. This module fuses the evidence the plugin already computes — trend,
 * momentum, volume, position, statistics, financials and news sentiment — into a
 * deterministic score, then blends that with the model's own reading. Every
 * contribution is reported so the page can show *why* the final number is what
 * it is, and so the confidence varies with the data instead of being a constant.
 *
 * Scores are in [-1, 1]; weights sum to 1 unless a method has no data, in which
 * case the remaining weights are renormalised.
 *
 * @module dsh-stock-ai-analyst/lib/ensemble
 */

const clamp = (value, low, high) => Math.min(high, Math.max(low, value))

function last(series) {
  if (!Array.isArray(series)) return null
  for (let i = series.length - 1; i >= 0; i -= 1) {
    if (Number.isFinite(series[i])) return series[i]
  }
  return null
}

function lastN(series, count) {
  return (series ?? []).filter(value => Number.isFinite(value)).slice(-count)
}

function mean(values) {
  if (values.length === 0) return 0
  return values.reduce((total, value) => total + value, 0) / values.length
}

/** Linear slope of the last `count` points, normalised by the mean level. */
function slope(series, count = 10) {
  const values = lastN(series, count)
  if (values.length < 3) return 0
  const n = values.length
  const meanX = (n - 1) / 2
  const meanY = mean(values)
  let numerator = 0
  let denominator = 0
  for (let i = 0; i < n; i += 1) {
    numerator += (i - meanX) * (values[i] - meanY)
    denominator += (i - meanX) ** 2
  }
  if (denominator === 0) return 0
  const perBar = numerator / denominator
  return meanY === 0 ? 0 : clamp((perBar / Math.abs(meanY)) * 100, -1, 1)
}

/** Squash an unbounded signal into [-1, 1] without a hard cut. */
function tanhScore(value, scale = 1) {
  return clamp(Math.tanh(value / scale), -1, 1)
}

// ---------------------------------------------------------------- methods

function trendMethod(candles, indicators) {
  const close = candles.at(-1)?.close
  const ma = indicators.ma
  const ma5 = last(ma.ma5)
  const ma20 = last(ma.ma20)
  const ma60 = last(ma.ma60)
  if (!Number.isFinite(close) || !Number.isFinite(ma20)) return null
  let score = 0
  const notes = []
  if (Number.isFinite(ma5)) {
    const stance = close > ma5 ? 1 : -1
    score += stance * 0.3
    notes.push(`收盘${close > ma5 ? '高于' : '低于'}MA5`)
  }
  const spread = (close - ma20) / ma20
  score += tanhScore(spread, 0.03) * 0.3
  notes.push(`距MA20 ${(spread * 100).toFixed(1)}%`)
  if (Number.isFinite(ma60)) {
    score += (close > ma60 ? 1 : -1) * 0.15
    notes.push(`位于MA60${close > ma60 ? '上方' : '下方'}`)
  }
  const ma20Slope = slope(ma.ma20, 20)
  score += ma20Slope * 0.25
  notes.push(`MA20斜率${ma20Slope > 0.02 ? '向上' : ma20Slope < -0.02 ? '向下' : '走平'}`)
  return { score: clamp(score, -1, 1), detail: notes.join('，') }
}

function momentumMethod(indicators) {
  const dif = last(indicators.macd.dif)
  const dea = last(indicators.macd.dea)
  const histogram = last(indicators.macd.histogram)
  const rsi = last(indicators.rsi)
  const j = last(indicators.kdj.j)
  if (!Number.isFinite(histogram) && !Number.isFinite(rsi)) return null
  let score = 0
  const notes = []
  if (Number.isFinite(dif) && Number.isFinite(dea)) {
    score += (dif > dea ? 1 : -1) * 0.25
    notes.push(`MACD ${dif > dea ? '金叉状态' : '死叉状态'}`)
  }
  const histSlope = slope(indicators.macd.histogram, 6)
  score += histSlope * 0.2
  notes.push(`柱体斜率${histSlope > 0.02 ? '放大' : histSlope < -0.02 ? '收敛' : '平缓'}`)
  if (Number.isFinite(rsi)) {
    // RSI is read as a zone, not as a linear signal: 50 above/below is momentum,
    // but extreme values mean the move is stretched.
    if (rsi >= 70) score -= 0.15
    else if (rsi <= 30) score += 0.15
    score += tanhScore((rsi - 50) / 50, 0.55) * 0.3
    notes.push(`RSI ${rsi}（${rsi >= 70 ? '超买' : rsi <= 30 ? '超卖' : '中性区'}）`)
  }
  if (Number.isFinite(j)) {
    score += (j > 80 ? -1 : j < 20 ? 1 : 0) * 0.15
    notes.push(`KDJ J值 ${j}`)
  }
  return { score: clamp(score, -1, 1), detail: notes.join('，') }
}

function volumeMethod(candles, indicators) {
  const volumes = lastN(indicators.volumeMa5, 1)
  const volumeMa5 = volumes[0]
  const volume = candles.at(-1)?.volume
  if (!Number.isFinite(volume) || !Number.isFinite(volumeMa5) || volumeMa5 === 0) return null
  const ratio = volume / volumeMa5
  const priceChange = candles.length > 1 ? candles.at(-1).close / candles.at(-2).close - 1 : 0
  // Volume is confirmation: it amplifies the direction of the last move, and a
  // large ratio against a flat price is treated as unresolved.
  let score = Math.abs(priceChange) < 0.002 ? 0 : tanhScore(ratio - 1, 0.6) * (priceChange > 0 ? 1 : -1) * 0.7
  const closeSlope = slope(candles.map(candle => candle.close), 20)
  score += closeSlope * 0.3
  return {
    score: clamp(score, -1, 1),
    detail: `成交量/5日均量 ${ratio.toFixed(2)}，近 20 日价格斜率 ${closeSlope.toFixed(2)}`,
  }
}

function positionMethod(candles) {
  if (candles.length < 25) return null
  const window = candles.slice(-60)
  const highest = Math.max(...window.map(candle => candle.high))
  const lowest = Math.min(...window.map(candle => candle.low))
  const close = candles.at(-1).close
  if (!(highest > lowest)) return null
  const position = (close - lowest) / (highest - lowest)
  const priorHigh = Math.max(...window.slice(0, -1).map(candle => candle.high))
  const priorLow = Math.min(...window.slice(0, -1).map(candle => candle.low))
  let score = (position - 0.5) * 0.8
  const notes = [`60日区间位置 ${(position * 100).toFixed(0)}%`]
  if (close >= priorHigh) {
    score += 0.4
    notes.push('突破近 60 日高点')
  } else if (close <= priorLow) {
    score -= 0.4
    notes.push('跌破近 60 日低点')
  }
  return { score: clamp(score, -1, 1), detail: notes.join('，') }
}

function statisticsMethod(candles, baseline) {
  if (!baseline || !baseline.points?.length) return null
  const drift = baseline.dailyDrift ?? 0
  const volatility = baseline.dailyVolatility || 1e-6
  // Signal-to-noise of the drift over the forecast window.
  const horizon = baseline.points.length
  const tStat = (drift / volatility) * Math.sqrt(horizon)
  const score = tanhScore(tStat, 1.5)
  return {
    score,
    detail: `日均漂移 ${(drift * 100).toFixed(3)}%，日波动 ${(volatility * 100).toFixed(2)}%，漂移噪声比 ${tStat.toFixed(2)}`,
  }
}

function financialMethod(financials) {
  const reports = financials?.reports ?? []
  if (reports.length === 0) return null
  const pick = (report, ...needles) => {
    for (const [key, value] of Object.entries(report)) {
      if (value === null || value === undefined || Number.isNaN(Number(value))) continue
      if (needles.some(needle => key.includes(needle))) return Number(value)
    }
    return null
  }
  const scoreOf = (value, low, high) => {
    if (!Number.isFinite(value)) return 0
    if (value >= high) return 0.5
    if (value <= low) return -0.5
    return ((value - low) / (high - low) - 0.5) * 0.8
  }
  const latest = reports[0]
  const roe = pick(latest, '净资产收益率', 'ROE')
  const revenueGrowth = pick(latest, '主营业务收入增长率', '营收同比', 'YSTZ', '营业收入增长')
  const profitGrowth = pick(latest, '净利润增长率', 'SJLTZ', '净利润增长')
  const debt = pick(latest, '资产负债率')
  const grossMargin = pick(latest, '销售毛利率', '毛利率')
  const parts = []
  let score = 0
  let weight = 0
  if (Number.isFinite(roe)) { score += scoreOf(roe, 5, 20) * 0.35; weight += 0.35; parts.push(`ROE ${roe}%`) }
  if (Number.isFinite(revenueGrowth)) { score += tanhScore(revenueGrowth, 12) * 0.2; weight += 0.2; parts.push(`营收同比 ${revenueGrowth}%`) }
  if (Number.isFinite(profitGrowth)) { score += tanhScore(profitGrowth, 18) * 0.25; weight += 0.25; parts.push(`净利同比 ${profitGrowth}%`) }
  if (Number.isFinite(debt)) { score += scoreOf(debt, 30, 75) * -0.1; weight += 0.1; parts.push(`资产负债率 ${debt}%`) }
  if (Number.isFinite(grossMargin)) { score += scoreOf(grossMargin, 15, 45) * 0.1; weight += 0.1; parts.push(`毛利率 ${grossMargin}%`) }
  if (weight === 0) return null
  return { score: clamp(score / weight, -1, 1), detail: parts.join('，') }
}

const POSITIVE = ['增持', '回购', '中标', '签约', '增长', '超预期', '上调', '净流入', '利好', '分红', '新高的', '扭亏', '扩产', '提价']
const NEGATIVE = ['减持', '亏损', '下调', '处罚', '立案', '退市', '违约', '净流出', '利空', '商誉', '质押', '诉讼', '下调评级', '问询']

function newsMethod(news) {
  const items = news?.items ?? []
  if (items.length === 0) return null
  let positive = 0
  let negative = 0
  for (const item of items) {
    const text = `${item.title ?? ''} ${item.summary ?? ''}`
    for (const word of POSITIVE) if (text.includes(word)) positive += 1
    for (const word of NEGATIVE) if (text.includes(word)) negative += 1
  }
  const total = positive + negative
  const score = total === 0 ? 0 : (positive - negative) / Math.max(3, total)
  return {
    score: clamp(score, -1, 1),
    detail: `近 ${items.length} 条新闻/公告中，正面关键词 ${positive} 个，负面 ${negative} 个`,
  }
}

// ---------------------------------------------------------------- fusion

const METHODS = [
  { id: 'trend', label: '趋势结构', weight: 0.22, run: (input) => trendMethod(input.candles, input.indicators) },
  { id: 'momentum', label: '动量指标', weight: 0.18, run: (input) => momentumMethod(input.indicators) },
  { id: 'volume', label: '量能配合', weight: 0.12, run: (input) => volumeMethod(input.candles, input.indicators) },
  { id: 'position', label: '区间位置', weight: 0.1, run: (input) => positionMethod(input.candles) },
  { id: 'statistics', label: '统计漂移', weight: 0.08, run: (input) => statisticsMethod(input.candles, input.baseline) },
  { id: 'financial', label: '财报质量', weight: 0.12, run: (input) => financialMethod(input.financials) },
  { id: 'news', label: '新闻舆情', weight: 0.08, run: (input) => newsMethod(input.news) },
]

const MODEL_WEIGHT = 0.3

function biasOf(score) {
  if (score >= 0.28) return '看多'
  if (score <= -0.28) return '看空'
  return '中性'
}

/**
 * Fuse the quantitative methods (and optionally the model's own reading).
 * @param {object} input `{ candles, indicators, baseline, financials, news, model? }`
 *   where `model` is `{ bias, confidence }` from a parsed answer.
 * @returns {{
 *   score: number, bias: string, confidence: number, agreement: number,
 *   methods: Array<{ id: string, label: string, score: number, weight: number, verdict: string, detail: string }>,
 *   modelIncluded: boolean, conflict: boolean,
 * }}
 */
export function analyzeEnsemble(input) {
  const methods = []
  for (const method of METHODS) {
    let result = null
    try {
      result = method.run(input)
    } catch {
      result = null
    }
    if (!result) continue
    methods.push({
      id: method.id,
      label: method.label,
      score: clamp(result.score, -1, 1),
      weight: method.weight,
      detail: result.detail,
      verdict: biasOf(result.score),
    })
  }

  const modelBias = input.model?.bias
  const modelIncluded = Boolean(modelBias) && methods.length > 0
  if (modelIncluded) {
    const score = modelBias === '看多' ? 1 : modelBias === '看空' ? -1 : 0
    const stated = Number(input.model?.confidence)
    methods.push({
      id: 'model',
      label: '模型观点',
      score,
      weight: MODEL_WEIGHT,
      detail: `模型给出「${modelBias}」，自评置信度 ${Number.isFinite(stated) ? stated : '—'}%`,
      verdict: modelBias,
    })
  }

  if (methods.length === 0) {
    return {
      score: 0,
      bias: '中性',
      confidence: 50,
      agreement: 0,
      methods: [],
      modelIncluded: false,
      conflict: false,
    }
  }

  const totalWeight = methods.reduce((total, method) => total + method.weight, 0)
  const score = methods.reduce((total, method) => total + method.score * method.weight, 0) / totalWeight
  const bias = biasOf(score)

  const directional = methods.filter(method => Math.abs(method.score) > 0.15)
  const agreeing = directional.filter(method => Math.sign(method.score) === Math.sign(score || 1))
  const agreement = directional.length === 0 ? 0.5 : agreeing.length / directional.length
  const strength = Math.abs(score)
  // Confidence rises with both the size of the composite score and how many
  // methods vote the same way; it can never be a constant.
  const confidence = Math.round(clamp(38 + strength * 42 + (agreement - 0.5) * 26, 5, 95))

  const modelMethod = methods.find(method => method.id === 'model')
  const conflict = Boolean(modelMethod) && Math.abs(modelMethod.score - score) > 1

  return {
    score: Number(score.toFixed(4)),
    bias,
    confidence,
    agreement: Number(agreement.toFixed(3)),
    methods: methods.map(method => ({
      ...method,
      score: Number(method.score.toFixed(4)),
      weight: Number((method.weight / totalWeight).toFixed(3)),
    })),
    modelIncluded,
    conflict,
  }
}

/** Compact text block for the prompt, so the model argues with the numbers. */
export function describeEnsemble(ensemble) {
  if (!ensemble || ensemble.methods.length === 0) return 'no quantitative score'
  const lines = [
    `综合评分 ${ensemble.score.toFixed(2)}（-1 极度看空，+1 极度看多）→ ${ensemble.bias}，量化置信度 ${ensemble.confidence}%（方法一致度 ${(ensemble.agreement * 100).toFixed(0)}%）`,
    ...ensemble.methods.filter(method => method.id !== 'model').map(method => `- ${method.label}：${method.score.toFixed(2)}（权重 ${(method.weight * 100).toFixed(0)}%）${method.detail}`),
  ]
  return lines.join('\n')
}
