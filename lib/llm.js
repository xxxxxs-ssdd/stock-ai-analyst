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
  const baseBody = {
    model: llm.model,
    messages,
    stream: true,
    temperature: llm.temperature,
    max_tokens: llm.maxTokens,
    stream_options: { include_usage: true },
  }
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${llm.apiKey}`,
    Accept: 'text/event-stream',
  }
  // Ask for a JSON object when the provider supports it; a gateway that refuses
  // the field answers 400, and the request is retried once without it.
  let response = await fetch(chatUrl(llm.baseUrl), {
    method: 'POST',
    headers,
    body: JSON.stringify({ ...baseBody, response_format: { type: 'json_object' } }),
    signal,
  })
  if (response.status === 400) {
    const detail = await response.text().catch(() => '')
    if (/response_format|json_object/i.test(detail)) {
      response = await fetch(chatUrl(llm.baseUrl), {
        method: 'POST',
        headers,
        body: JSON.stringify(baseBody),
        signal,
      })
    } else {
      throw new Error(`模型接口返回 400：${detail.slice(0, 600)}`)
    }
  }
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

/**
 * Re-ask the model to restate a prose answer as the required JSON object. Used
 * once when the first parse fails, which is the difference between "the model
 * ignores the format" and a wasted analysis.
 */
export async function repairAnswer({ messages, answer, settings, signal }) {
  const result = await completeChat({
    messages: [
      ...messages,
      { role: 'assistant', content: answer.slice(0, 12000) },
      {
        role: 'user',
        content: '把上面这段分析改写成系统提示要求的单个 JSON 对象，只输出 JSON，不要解释、不要代码块之外的文字。必填字段：bias、confidence、summary、trend、reasons、keyLevels、forecast、risks、actions、disclaimer。',
      },
    ],
    settings,
    signal,
    maxTokens: 2600,
  })
  return result.content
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

/** Cheap repairs for the mistakes chat models actually make in JSON. */
function repairJson(text) {
  return text
    .replace(/^[^{\[]*/, '')
    .replace(/,\s*([}\]])/g, '$1')
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u00a0]/g, ' ')
    .replace(/^\s*json\s*/i, '')
}

/**
 * Extract the first parseable JSON object from a model answer.
 *
 * Chat models wrap the object in prose, fence it, add trailing commas, or use
 * curved quotes; a strict `JSON.parse` on the first brace pair then throws and
 * the whole analysis degrades to the local fallback. So: try the fence, try the
 * outermost braces, then scan balanced brace groups from the outside in, and
 * retry each candidate after the repairs above.
 */
export function extractJson(text) {
  if (!text) return null
  const candidates = []
  const fenced = [...text.matchAll(/```(?:json|JSON)?\s*([\s\S]*?)```/g)].map(match => match[1])
  candidates.push(...fenced)
  const first = text.indexOf('{')
  const last = text.lastIndexOf('}')
  if (first >= 0 && last > first) {
    candidates.push(text.slice(first, last + 1))
    // Largest balanced object first: sometimes the outer braces belong to prose.
    let depth = 0
    let start = -1
    const groups = []
    for (let i = first; i <= last; i += 1) {
      if (text[i] === '{') {
        if (depth === 0) start = i
        depth += 1
      } else if (text[i] === '}') {
        depth -= 1
        if (depth === 0 && start >= 0) groups.push(text.slice(start, i + 1))
      }
    }
    groups.sort((a, b) => b.length - a.length)
    candidates.push(...groups.slice(0, 4))
  }
  for (const candidate of candidates) {
    for (const attempt of [candidate, repairJson(candidate)]) {
      try {
        const parsed = JSON.parse(attempt.trim())
        if (parsed && typeof parsed === 'object') return parsed
      } catch {}
    }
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
 * Turn a model answer into the structure the page draws.
 *
 * Two sources of judgement meet here: the model's own reading (bias, reasons,
 * forecast) and the deterministic multi-method ensemble computed from the same
 * data. The fused ensemble decides the headline bias and confidence, so the page
 * never shows a constant number; the model stays visible as one weighted input
 * and supplies the prose. Missing or unparseable JSON degrades to the ensemble
 * instead of a fixed "30%".
 *
 * @param {string} text raw model content
 * @param {object} context `{ candles, baseline, levels, horizon, ensemble }`
 */
export function parseAnalysis(text, context = {}) {
  const horizon = context.horizon ?? 20
  const anchor = context.candles?.at(-1)?.close ?? null
  const raw = extractJson(text)
  const warnings = []
  const ensemble = context.ensemble ?? null
  if (!raw) {
    return {
      ok: false,
      error: '模型没有返回可解析的 JSON',
      analysis: fallbackAnalysis(context),
      warnings: ['模型没有返回可解析的 JSON，结论来自多方法量化综合评分。'],
    }
  }

  const pick = (...keys) => {
    for (const key of keys) {
      if (raw[key] !== undefined && raw[key] !== null && raw[key] !== '') return raw[key]
    }
    return undefined
  }

  const rawBias = String(pick('bias', 'direction', '倾向', '结论', 'stance') ?? '').trim()
  const modelBias = BIAS_ALIASES.get(rawBias.toLowerCase()) ?? BIAS_ALIASES.get(rawBias) ?? '中性'
  const statedConfidence = numberOrNull(pick('confidence', 'confidenceScore', '置信度', 'conviction', 'probability', 'score'))
  const summary = String(pick('summary', 'conclusion', '结论摘要', 'overview') ?? '')

  const rawReasons = pick('reasons', '理由', 'rationale', 'evidence')
  const reasons = Array.isArray(rawReasons)
    ? rawReasons.filter(item => item && (item.title || item.detail || item.reason)).map(item => ({
      category: String(item.category ?? item.type ?? '其他').slice(0, 24),
      title: String(item.title ?? item.reason ?? '').slice(0, 80),
      detail: String(item.detail ?? item.explanation ?? item.reason ?? '').slice(0, 600),
      weight: Math.min(5, Math.max(1, Number(item.weight) || 3)),
    }))
    : []
  if (reasons.length === 0) warnings.push('模型没有给出理由列表。')

  const trend = pick('trend', '趋势') ?? {}
  const rawLevels = pick('keyLevels', 'levels', '关键价位') ?? {}
  const rawForecast = pick('forecast', '预测') ?? {}
  const rawPoints = rawForecast.points ?? rawForecast.path ?? pick('forecast', '预测')

  let points = normalizePoints(Array.isArray(rawPoints) ? rawPoints : null, horizon, anchor)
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

  // ------- fusion -------------------------------------------------------
  const modelView = {
    bias: modelBias,
    confidence: statedConfidence === null ? null : Math.round(Math.min(100, Math.max(0, statedConfidence))),
  }
  const quant = ensemble && ensemble.methods.length > 0 ? ensemble : null
  const fusedBias = quant ? quant.bias : modelBias
  let fusedConfidence
  if (quant) {
    const quantWeight = 0.6
    const modelWeight = modelView.confidence === null ? 0 : 0.4
    const total = quantWeight + modelWeight
    fusedConfidence = Math.round(((quant.confidence * quantWeight) + ((modelView.confidence ?? 0) * modelWeight)) / total)
    if (quant.conflict) {
      fusedConfidence -= 8
      warnings.push('模型判断与量化综合评分方向相反，已提高不确定性。')
    }
    if (modelView.confidence === null) warnings.push('模型没有给出置信度，已只使用量化评分。')
  } else {
    fusedConfidence = modelView.confidence ?? 50
    if (modelView.confidence === null) warnings.push('模型没有给出置信度。')
  }
  fusedConfidence = Math.min(95, Math.max(5, fusedConfidence))

  return {
    ok: true,
    warnings,
    analysis: {
      bias: fusedBias,
      confidence: fusedConfidence,
      summary,
      trend: {
        short: String(trend.short ?? trend.短期 ?? '').slice(0, 300),
        medium: String(trend.medium ?? trend.中期 ?? '').slice(0, 300),
        long: String(trend.long ?? trend.长期 ?? '').slice(0, 300),
      },
      reasons,
      keyLevels: {
        support: (Array.isArray(rawLevels.support) ? rawLevels.support : []).map(numberOrNull).filter(value => value !== null).slice(0, 5),
        resistance: (Array.isArray(rawLevels.resistance) ? rawLevels.resistance : []).map(numberOrNull).filter(value => value !== null).slice(0, 5),
        stop: numberOrNull(rawLevels.stop ?? rawLevels.stopLoss),
        target: numberOrNull(rawLevels.target),
      },
      forecast: {
        horizon: points?.length ?? horizon,
        scenario: String(rawForecast.scenario ?? rawForecast.情景 ?? '').slice(0, 600),
        points: points ?? baselinePoints(context),
        generatedBy: points ? 'model' : 'baseline',
      },
      risks: (Array.isArray(pick('risks', '风险')) ? pick('risks', '风险') : []).map(item => String(item).slice(0, 300)).slice(0, 6),
      actions: (Array.isArray(pick('actions', '建议')) ? pick('actions', '建议') : []).map(item => String(item).slice(0, 300)).slice(0, 6),
      disclaimer: String(pick('disclaimer', '免责声明') ?? '本内容由模型生成，仅供研究参考，不构成投资建议。').slice(0, 400),
      modelView,
      quant,
    },
  }
}

function baselinePoints(context) {
  const points = context.baseline?.points ?? []
  return points.map(point => ({ step: point.step, price: point.price, upper: point.upper, lower: point.lower }))
}

/** No model answer: the quant score is the answer, and it is never a constant. */
function fallbackAnalysis(context) {
  const baseline = context.baseline
  const candles = context.candles ?? []
  const last = candles.at(-1)
  const previous = candles.at(-2)
  const change = last && previous ? (last.close / previous.close - 1) * 100 : 0
  const quant = context.ensemble && context.ensemble.methods.length > 0 ? context.ensemble : null
  const bias = quant ? quant.bias : change > 0.5 ? '看多' : change < -0.5 ? '看空' : '中性'
  return {
    bias,
    confidence: quant ? quant.confidence : 45,
    summary: `模型输出不可解析，以下结论来自多方法量化综合评分：最近一根 K 线收于 ${last?.close ?? '—'}（${change.toFixed(2)}%），综合 ${quant ? `${quant.score.toFixed(2)} 分` : '无量化评分'}。`,
    trend: {
      short: quant ? `量化短期倾向：${quant.bias}` : '量化模型无法判断方向',
      medium: quant ? `方法一致度 ${(quant.agreement * 100).toFixed(0)}%` : '量化模型无法判断方向',
      long: '长期判断需要模型结合基本面给出',
    },
    reasons: quant
      ? quant.methods.filter(method => method.id !== 'model').map(method => ({
        category: '量化方法',
        title: `${method.label}：${method.verdict}`,
        detail: `${method.detail}（权重 ${(method.weight * 100).toFixed(0)}%）`,
        weight: Math.max(1, Math.round(method.weight * 5 + Math.abs(method.score) * 2)),
      }))
      : [{
        category: '技术指标',
        title: '统计基线',
        detail: `近 ${baseline?.lookback ?? 0} 个交易日日均漂移 ${baseline?.dailyDrift ?? 0}，日波动率 ${baseline?.dailyVolatility ?? 0}。`,
        weight: 2,
      }],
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
    risks: ['本结论来自量化评分与统计基线，未包含模型对新闻与财报的主观解读。'],
    actions: [],
    disclaimer: '本内容不构成投资建议。',
    modelView: null,
    quant,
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
