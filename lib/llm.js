/**
 * LLM transport and answer parsing.
 *
 * The plugin never bundles a provider SDK: it speaks the OpenAI-compatible
 * `/chat/completions` shape, which DeepSeek, OpenAI, Moonshot, Qwen, Ollama and
 * most gateways expose. Streaming is used so the page can show the reasoning as
 * it arrives; the final answer is parsed into the drawing-friendly structure
 * declared in `prompt.js`.
 *
 * @module dsh-stock-ai-analyst/lib/llm
 */

const BIAS_ALIASES = new Map([
  ['看多', '看多'], ['多', '看多'], ['bull', '看多'], ['bullish', '看多'], ['上涨', '看多'], ['long', '看多'],
  ['看空', '看空'], ['空', '看空'], ['bear', '看空'], ['bearish', '看空'], ['下跌', '看空'], ['short', '看空'],
  ['中性', '中性'], ['震荡', '中性'], ['neutral', '中性'], ['sideways', '中性'], ['range', '中性'],
])

function chatUrl(baseUrl) {
  const base = String(baseUrl || '').replace(/\/+$/, '')
  return base.endsWith('/chat/completions') ? base : `${base}/chat/completions`
}

function numberOrNull(value) {
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

/**
 * Stream one completion.
 * @param {object} options
 * @param {Array<{role: string, content: string}>} options.messages
 * @param {object} options.settings normalized plugin settings
 * @param {(event: {type: 'reasoning'|'content'|'usage', text?: string, usage?: object}) => void} [options.onEvent]
 * @param {AbortSignal} [options.signal]
 * @returns {Promise<{content: string, reasoning: string, usage: object|null}>}
 */
export async function streamChat({ messages, settings, onEvent, signal }) {
  const llm = settings.llm
  if (!llm.apiKey) throw new Error('尚未设置模型 API Key，请在设置中填写你自己的 Key')
  const body = {
    model: llm.model,
    messages,
    stream: true,
    temperature: llm.temperature,
    max_tokens: llm.maxTokens,
    stream_options: { include_usage: true },
  }
  const response = await fetch(chatUrl(llm.baseUrl), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${llm.apiKey}`,
      Accept: 'text/event-stream',
    },
    body: JSON.stringify(body),
    signal,
  })
  if (!response.ok) {
    let detail = ''
    try {
      detail = (await response.text()).slice(0, 600)
    } catch {}
    const hint = response.status === 401 || response.status === 403 ? '（API Key 无效或没有该模型的权限）' : ''
    throw new Error(`模型接口返回 ${response.status}${hint}：${detail}`)
  }
  if (!response.body) throw new Error('模型接口没有返回流式响应')

  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  let content = ''
  let reasoning = ''
  let usage = null

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let index = buffer.indexOf('\n')
    while (index >= 0) {
      const line = buffer.slice(0, index).trim()
      buffer = buffer.slice(index + 1)
      index = buffer.indexOf('\n')
      if (!line || line.startsWith(':')) continue
      if (!line.startsWith('data:')) continue
      const payload = line.slice(5).trim()
      if (payload === '[DONE]') continue
      let parsed
      try {
        parsed = JSON.parse(payload)
      } catch {
        continue
      }
      const choice = parsed.choices?.[0]
      const delta = choice?.delta ?? {}
      const piece = typeof delta.reasoning_content === 'string'
        ? delta.reasoning_content
        : typeof delta.reasoning === 'string' ? delta.reasoning : ''
      if (piece) {
        reasoning += piece
        onEvent?.({ type: 'reasoning', text: piece })
      }
      if (typeof delta.content === 'string' && delta.content) {
        content += delta.content
        onEvent?.({ type: 'content', text: delta.content })
      }
      if (parsed.usage) {
        usage = parsed.usage
        onEvent?.({ type: 'usage', usage })
      }
    }
  }
  return { content, reasoning, usage }
}

/** Non-streaming completion, used by the agent tools and the connection test. */
export async function completeChat({ messages, settings, signal, maxTokens }) {
  const llm = settings.llm
  if (!llm.apiKey) throw new Error('尚未设置模型 API Key')
  const response = await fetch(chatUrl(llm.baseUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${llm.apiKey}` },
    body: JSON.stringify({
      model: llm.model,
      messages,
      stream: false,
      temperature: llm.temperature,
      max_tokens: maxTokens ?? llm.maxTokens,
    }),
    signal,
  })
  if (!response.ok) {
    let detail = ''
    try {
      detail = (await response.text()).slice(0, 600)
    } catch {}
    throw new Error(`模型接口返回 ${response.status}：${detail}`)
  }
  const payload = await response.json()
  const message = payload.choices?.[0]?.message ?? {}
  return {
    content: message.content ?? '',
    reasoning: message.reasoning_content ?? message.reasoning ?? '',
    usage: payload.usage ?? null,
    model: payload.model ?? llm.model,
  }
}

/** Extract the first JSON object from a model answer, tolerating prose and fences. */
export function extractJson(text) {
  if (!text) return null
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidates = []
  if (fenced) candidates.push(fenced[1])
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start >= 0 && end > start) candidates.push(text.slice(start, end + 1))
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate.trim())
    } catch {}
  }
  return null
}

function normalizePoints(points, horizon, anchor) {
  if (!Array.isArray(points)) return null
  const cleaned = points
    .map((point, index) => ({
      step: Number(point?.step) || index + 1,
      price: numberOrNull(point?.price),
      upper: numberOrNull(point?.upper),
      lower: numberOrNull(point?.lower),
    }))
    .filter(point => point.price !== null && point.price > 0)
    .sort((a, b) => a.step - b.step)
  if (cleaned.length === 0) return null
  // Only structure is fixed here; plausibility is judged once, against the
  // current price, by the caller. Rewriting an outlier to the anchor price
  // would quietly turn a wrong answer into a flat forecast.
  return cleaned.slice(0, horizon).map((point, index) => ({
    step: index + 1,
    price: point.price,
    upper: point.upper !== null && point.upper >= point.price ? point.upper : Number((point.price * 1.02).toFixed(2)),
    lower: point.lower !== null && point.lower <= point.price ? point.lower : Number((point.price * 0.98).toFixed(2)),
  }))
}

/**
 * Turn a model answer into the structure the page draws, filling gaps from the
 * statistical baseline instead of failing the whole analysis.
 * @param {string} text raw model content
 * @param {object} context `{ candles, baseline, levels, horizon }`
 */
export function parseAnalysis(text, context = {}) {
  const horizon = context.horizon ?? 20
  const anchor = context.candles?.at(-1)?.close ?? null
  const raw = extractJson(text)
  const warnings = []
  if (!raw) {
    return {
      ok: false,
      error: '模型没有返回可解析的 JSON',
      analysis: fallbackAnalysis(context, warnings),
      warnings: [...warnings, '已使用本地统计模型生成兜底结论。'],
    }
  }
  const bias = BIAS_ALIASES.get(String(raw.bias ?? '').trim().toLowerCase()) ?? BIAS_ALIASES.get(String(raw.bias ?? '').trim()) ?? '中性'
  const confidenceRaw = numberOrNull(raw.confidence)
  const reasons = Array.isArray(raw.reasons)
    ? raw.reasons.filter(item => item && (item.title || item.detail)).map(item => ({
      category: String(item.category ?? '其他').slice(0, 24),
      title: String(item.title ?? '').slice(0, 80),
      detail: String(item.detail ?? '').slice(0, 600),
      weight: Math.min(5, Math.max(1, Number(item.weight) || 3)),
    }))
    : []
  if (reasons.length === 0) warnings.push('模型没有给出理由列表。')

  const keyLevels = raw.keyLevels ?? {}
  let points = normalizePoints(raw.forecast?.points, horizon, anchor)
  // A path that leaves the plausible range (usually a unit or currency mix-up)
  // is worse than no path: it would rescale the chart and hide the real price.
  if (points && anchor) {
    const implausible = points.filter(point => Math.abs(point.price / anchor - 1) > 0.6)
    if (implausible.length > 0) {
      warnings.push('模型给出的预测价位与当前价偏离超过 60%，已改用本地统计基线。')
      points = null
    }
  }
  if (!points) warnings.push('模型没有给出可绘制的预测路径，已改用本地统计基线。')

  return {
    ok: true,
    warnings,
    analysis: {
      bias,
      confidence: confidenceRaw === null ? 50 : Math.min(100, Math.max(0, Math.round(confidenceRaw))),
      summary: String(raw.summary ?? '').slice(0, 400),
      trend: {
        short: String(raw.trend?.short ?? '').slice(0, 300),
        medium: String(raw.trend?.medium ?? '').slice(0, 300),
        long: String(raw.trend?.long ?? '').slice(0, 300),
      },
      reasons,
      keyLevels: {
        support: (Array.isArray(keyLevels.support) ? keyLevels.support : []).map(numberOrNull).filter(value => value !== null).slice(0, 5),
        resistance: (Array.isArray(keyLevels.resistance) ? keyLevels.resistance : []).map(numberOrNull).filter(value => value !== null).slice(0, 5),
        stop: numberOrNull(keyLevels.stop),
        target: numberOrNull(keyLevels.target),
      },
      forecast: {
        horizon: points?.length ?? horizon,
        scenario: String(raw.forecast?.scenario ?? '').slice(0, 600),
        points: points ?? baselinePoints(context),
        generatedBy: points ? 'model' : 'baseline',
      },
      risks: (Array.isArray(raw.risks) ? raw.risks : []).map(item => String(item).slice(0, 300)).slice(0, 6),
      actions: (Array.isArray(raw.actions) ? raw.actions : []).map(item => String(item).slice(0, 300)).slice(0, 6),
      disclaimer: String(raw.disclaimer ?? '本内容由模型生成，仅供研究参考，不构成投资建议。').slice(0, 400),
    },
  }
}

function baselinePoints(context) {
  const points = context.baseline?.points ?? []
  return points.map(point => ({ step: point.step, price: point.price, upper: point.upper, lower: point.lower }))
}

function fallbackAnalysis(context, warnings) {
  const baseline = context.baseline
  const candles = context.candles ?? []
  const last = candles.at(-1)
  const previous = candles.at(-2)
  const change = last && previous ? (last.close / previous.close - 1) * 100 : 0
  const bias = change > 0.5 ? '看多' : change < -0.5 ? '看空' : '中性'
  return {
    bias,
    confidence: 30,
    summary: `模型输出不可解析，以下为本地统计基线：最近一根 K 线收于 ${last?.close ?? '—'}（${change.toFixed(2)}%）。`,
    trend: { short: '本地统计模型无法判断方向', medium: '本地统计模型无法判断方向', long: '本地统计模型无法判断方向' },
    reasons: [
      { category: '技术指标', title: '统计基线', detail: `近 ${baseline?.lookback ?? 0} 个交易日日均漂移 ${baseline?.dailyDrift ?? 0}，日波动率 ${baseline?.dailyVolatility ?? 0}。`, weight: 2 },
    ],
    keyLevels: {
      support: context.levels?.support ?? [],
      resistance: context.levels?.resistance ?? [],
      stop: null,
      target: null,
    },
    forecast: {
      horizon: baseline?.horizon ?? 20,
      scenario: '模型输出缺失，使用漂移-波动基线。',
      points: baselinePoints(context),
      generatedBy: 'baseline',
    },
    risks: ['本结论来自本地统计模型，未包含新闻与财报判断。'],
    actions: [],
    disclaimer: '本内容不构成投资建议。',
  }
}

/** One cheap request used by the settings page to prove the key works. */
export async function testConnection(settings, signal) {
  const result = await completeChat({
    messages: [
      { role: 'system', content: 'Reply with the single word OK.' },
      { role: 'user', content: 'ping' },
    ],
    settings,
    signal,
    maxTokens: 16,
  })
  return { ok: true, model: result.model, text: (result.content || '').trim().slice(0, 40) }
}
