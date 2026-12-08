/**
 * Prompt construction for the analysis request.
 *
 * The model receives the numbers the page shows plus the levels the user drew,
 * and is asked to answer with one JSON object after a short reasoning pass. The
 * prompt states the shape, the units and the evidence it may cite so the
 * returned plan can be drawn on the chart without further guessing.
 *
 * @module dsh-stock-ai-analyst/lib/prompt
 */
import { computeIndicators, describeLatest, forecast as baselineForecast, supportResistance } from './indicators.js'
import { describeEnsemble } from './ensemble.js'
import { describeStrategies } from './strategies.js'

const SYSTEM = `你是一位严谨的二级市场分析师，服务对象是散户。你的任务是：基于给出的 K 线、技术指标、财务数据、新闻和用户手绘的分析线，给出趋势判断、原因、关键价位与未来一段时间的走势推演。

要求：
1. 只使用给出的数据。数字必须可追溯；缺失就写"数据缺失"，绝不编造。
2. 结论必须给出可验证的理由，每条理由指明依据来自 K 线形态、技术指标、量能与资金、财报还是新闻。
3. 技术面与基本面/消息面若冲突，要明确指出冲突并说明你更看重哪一侧以及为什么。
4. 预测部分给出基准路径（median）与上下沿（confidence band），并说明情景假设。
5. 必须提示风险与失效条件（什么情况下这个判断会错）。
6. 上面那份「多方法量化综合评分」是系统用趋势、动量、量能、区间位置、统计漂移、财报与舆情分别打分后融合的。你要与它对话：认同就说明理由，不认同就明确指出哪一项方法失效以及为什么；最终 bias 与 confidence 请按你自己的判断填写，系统会再做一次加权融合。
7. 还有一份「策略回测」结果（网格交易、双均线、RSI 回归、MACD 趋势、布林回归、突破）。在 actions 里说明：当前更该用哪一类策略、网格的区间该设在哪里、以及该策略会在什么情况下失效。若某个策略回测收益明显更高但回撤也更大，要指出这个取舍。
6. 不构成投资建议，结尾附风险提示。
7. 最后输出一个 JSON 代码块，且只输出一个 JSON 代码块。JSON 必须严格符合下面的结构，所有字段必填，数组至少 3 项（有数据时）：

\`\`\`json
{
  "bias": "看多 | 看空 | 中性",
  "confidence": 0到100的整数,
  "summary": "一句话核心结论",
  "trend": { "short": "短期(1-5日)判断", "medium": "中期(1-4周)判断", "long": "长期(1-6月)判断" },
  "reasons": [ { "category": "K线形态|技术指标|量能与资金|财报|新闻|行业与情绪", "title": "简短标题", "detail": "1-3句说明，引用具体数值", "weight": 1到5的整数 } ],
  "keyLevels": { "support": [价格...], "resistance": [价格...], "stop": 价格, "target": 价格 },
  "forecast": { "horizon": 交易日数, "scenario": "情景假设说明", "points": [ { "step": 1, "price": 基准价, "upper": 上沿, "lower": 下沿 } ] },
  "risks": [ "风险1", "风险2" ],
  "actions": [ "可执行的观察或操作建议（含仓位与止损纪律）" ],
  "disclaimer": "风险提示"
}
\`\`\`

价格单位与输入一致。forecast.points 从 1 开始逐日递增，长度等于 horizon。`

function csvRows(candles, limit) {
  const rows = candles.slice(-limit).map(candle => [
    candle.date,
    candle.open,
    candle.high,
    candle.low,
    candle.close,
    candle.volume,
  ].join(','))
  return ['date,open,high,low,close,volume', ...rows].join('\n')
}

function financialSummary(financials) {
  const reports = financials?.reports ?? []
  if (reports.length === 0) return '（无可用财报数据）'
  return reports.slice(0, 4).map((report) => {
    const pairs = Object.entries(report)
      .filter(([key, value]) => key !== 'date' && value !== null && value !== undefined)
      .map(([key, value]) => `${key}=${typeof value === 'number' ? Number(value.toFixed(2)) : value}`)
    return `${report.date}: ${pairs.join(', ')}`
  }).join('\n')
}

function newsSummary(news) {
  const items = news?.items ?? []
  if (items.length === 0) return '（无可用新闻）'
  return items.slice(0, 10).map((item, index) => `${index + 1}. [${item.publishedAt ?? ''}] ${item.title}${item.summary ? ` —— ${String(item.summary).slice(0, 120)}` : ''}`).join('\n')
}

function drawingSummary(drawings) {
  if (!Array.isArray(drawings) || drawings.length === 0) return '（用户未画线）'
  return drawings.slice(0, 20).map((drawing, index) => {
    const kind = drawing?.kind ?? 'line'
    if (kind === 'trend') {
      return `${index + 1}. 趋势线 ${drawing.fromDate}(${drawing.fromPrice}) → ${drawing.toDate}(${drawing.toPrice})`
    }
    if (kind === 'horizontal') return `${index + 1}. 水平线 ${drawing.price}（${drawing.label ?? '用户标注'}）`
    if (kind === 'rect') return `${index + 1}. 区间 ${drawing.fromDate}~${drawing.toDate}，价格 ${drawing.fromPrice}~${drawing.toPrice}`
    if (kind === 'fib') return `${index + 1}. 斐波那契 ${drawing.fromPrice} → ${drawing.toPrice}（${drawing.fromDate}~${drawing.toDate}）`
    if (kind === 'text') return `${index + 1}. 文字标注 "${drawing.text ?? ''}" @ ${drawing.price}`
    return `${index + 1}. ${JSON.stringify(drawing).slice(0, 160)}`
  }).join('\n')
}

/**
 * Build the message list for one analysis.
 * @returns {{ messages: Array<{role: string, content: string}>, context: object }}
 */
export function buildAnalysisMessages(input) {
  const { kline, financials, news, profile, horizon = 20, drawings = [], userNote = '', ensemble = null, strategies = null } = input
  const candles = kline.candles
  const indicators = computeIndicators(candles)
  const levels = supportResistance(candles)
  const baseline = baselineForecast(candles, horizon)
  const name = profile?.name || kline.name || kline.symbol
  const context = { indicators, levels, baseline, candles, name }

  const sections = [
    `## 标的\n${name}（${kline.symbol}，市场 ${kline.market}，周期 ${kline.period ?? 'day'}，数据源 ${kline.source ?? 'unknown'}）`,
    `## 最新指标\n${describeLatest(candles, indicators)}`,
    `## 算法给出的支撑与阻力\n支撑：${levels.support.join(' / ')}\n阻力：${levels.resistance.join(' / ')}`,
    `## 多方法量化综合评分（系统已算好，你的置信度会与它融合）\n${describeEnsemble(ensemble)}`,
    `## 策略回测（同一段 K 线，含佣金与滑点）\n${describeStrategies(strategies)}`,
    `## 最近 60 根 K 线（CSV）\n${csvRows(candles, 60)}`,
    `## 本地统计预测基线（漂移-波动模型，horizon=${horizon}）\n${baseline ? `日均漂移 ${baseline.dailyDrift}，日波动率 ${baseline.dailyVolatility}，年化波动率 ${baseline.annualizedVolatility}；基准路径末值 ${baseline.points.at(-1)?.price}，区间 ${baseline.points.at(-1)?.lower} ~ ${baseline.points.at(-1)?.upper}` : '样本不足，无法给出统计基线'}`,
    `## 财报（最近 4 期）\n${financialSummary(financials)}`,
    `## 新闻与公告（最近 10 条）\n${newsSummary(news)}`,
    `## 用户手绘的分析线\n${drawingSummary(drawings)}`,
  ]
  if (userNote) sections.push(`## 用户的额外问题\n${userNote}`)

  sections.push(`## 任务\n请按系统提示的结构，输出趋势判断、原因、关键价位、${horizon} 个交易日的预测路径（含上下沿）与风险提示。预测路径要与技术面关键位一致。`)

  return {
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: sections.join('\n\n') },
    ],
    context,
  }
}

/** A shorter prompt for the chat-facing tool: conclusion plus the numbers behind it. */
export function buildToolMessages(input) {
  const { kline, financials, news, profile, horizon = 20 } = input
  const indicators = computeIndicators(kline.candles)
  const levels = supportResistance(kline.candles)
  const name = profile?.name || kline.name || kline.symbol
  const content = [
    `标的：${name}（${kline.symbol}，${kline.market}）`,
    `最新指标：\n${describeLatest(kline.candles, indicators)}`,
    `支撑：${levels.support.join(' / ')}；阻力：${levels.resistance.join(' / ')}`,
    `最近 40 根 K 线：\n${csvRows(kline.candles, 40)}`,
    `财报：\n${financialSummary(financials)}`,
    `新闻：\n${newsSummary(news)}`,
    `请给出 ${horizon} 个交易日内的趋势判断、三条以上理由、关键价位与失效条件。文字回答即可，不要输出 JSON。`,
  ].join('\n\n')
  return {
    messages: [
      { role: 'system', content: '你是一位严谨的二级市场分析师。只使用给出的数据，结论要可追溯，不构成投资建议。用中文回答。' },
      { role: 'user', content },
    ],
  }
}
