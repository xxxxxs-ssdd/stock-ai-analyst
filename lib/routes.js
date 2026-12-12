/**
 * HTTP surface of the plugin.
 *
 * The browser half and the agent tool both go through these handlers, so a
 * setting saved in the page is the same setting a tool call reads. Everything
 * is mounted under one prefix route; the method and subpath decide the action.
 *
 * @module dsh-stock-ai-analyst/lib/routes
 */
import { buildAnalysisMessages } from './prompt.js'
import { completeChat, parseAnalysis, repairAnswer, streamChat, testConnection } from './llm.js'
import { analyzeEnsemble } from './ensemble.js'
import { defaultGridRange, describeStrategies, runAllStrategies, runStrategy, strategyById } from './strategies.js'
import { DEFAULT_WEIGHTS, strategySignals } from './signals.js'
import { computeIndicators, forecast as baselineForecast, supportResistance } from './indicators.js'
import { getBundle, getFinancials, getKline, getNews, getProfile, getQuote, clearCache } from './market.js'
import { load, publicView, save } from './settings.js'
import { probeBaostock, probePython } from './bridge.js'
import { probeCustom } from './providers/custom.js'

export const PREFIX = '/plugin/stock-ai'

const JSON_LIMIT = 512 * 1024

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload)
  response.statusCode = status
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('Content-Length', Buffer.byteLength(body))
  response.end(body)
}

async function readJson(request) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > JSON_LIMIT) throw new Error('request body is too large')
    chunks.push(chunk)
  }
  if (size === 0) return {}
  const text = Buffer.concat(chunks).toString('utf8')
  try {
    return JSON.parse(text)
  } catch {
    throw new Error('request body must be JSON')
  }
}

function queryOf(url) {
  const query = {}
  for (const [key, value] of url.searchParams) query[key] = value
  return query
}

function paramsOf(query) {
  return {
    symbol: String(query.symbol ?? '').trim(),
    market: (query.market ?? 'cn').toLowerCase(),
    period: query.period ?? 'day',
    count: query.count ? Number(query.count) : undefined,
  }
}

function analyzerInput(bundle, settings, extra) {
  const candles = bundle.kline.candles
  const indicators = computeIndicators(candles)
  const levels = supportResistance(candles)
  const horizon = Math.min(120, Math.max(3, Number(extra.horizon) || settings.analysis.horizon))
  const baseline = baselineForecast(candles, horizon)
  return { ...extra, horizon, indicators, levels, baseline }
}

/** Trim an equity curve for transport: at most `points` evenly spaced samples. */
function sampleCurve(curve, points = 90) {
  if (curve.length <= points) return curve.map(point => ({ date: point.date, equity: Number(point.equity.toFixed(2)) }))
  const step = (curve.length - 1) / (points - 1)
  const out = []
  for (let i = 0; i < points; i += 1) {
    const point = curve[Math.round(i * step)]
    out.push({ date: point.date, equity: Number(point.equity.toFixed(2)) })
  }
  return out
}

/** The browser-facing shape of a backtest run. */
function compactRun(run) {
  return {
    best: run.best,
    regime: run.regime,
    results: run.results.map(result => ({
      id: result.id,
      label: result.label,
      error: result.error,
      params: result.params,
      levels: result.levels,
      step: result.step,
      outOfRange: result.outOfRange,
      openPosition: result.openPosition ? { shares: result.openPosition.shares } : null,
      metrics: result.metrics,
      equityCurve: sampleCurve(result.equityCurve),
      trades: result.trades.slice(-80).map(trade => ({
        date: trade.date,
        side: trade.side,
        price: Number(trade.price.toFixed(3)),
        shares: trade.shares,
        profit: trade.profit === undefined ? undefined : Number(trade.profit.toFixed(4)),
      })),
    })),
  }
}

/** Quant score for the analysis request; the model sees it and is fused with it. */
function ensembleFor(bundle, input, modelView) {
  return analyzeEnsemble({
    candles: bundle.kline.candles,
    indicators: input.indicators,
    baseline: input.baseline,
    financials: bundle.financials,
    news: bundle.news,
    model: modelView,
  })
}

/**
 * Register the route table.
 * @param {{ register: (route: object) => () => void }} webServer the Host web server service
 * @param {{ log?: (message: string) => void }} [options]
 * @returns {() => void} disposer for every route registered here
 */
export function registerHttp(webServer, options = {}) {
  const log = options.log ?? (() => {})

  async function handleAnalyze(request, response, query, settings) {
    const body = await readJson(request)
    const params = {
      symbol: String(body.symbol ?? query.symbol ?? '').trim(),
      market: String(body.market ?? query.market ?? 'cn').toLowerCase(),
      period: String(body.period ?? query.period ?? 'day'),
      count: Number(body.bars) || settings.analysis.bars,
    }
    if (!params.symbol) {
      sendJson(response, 400, { error: 'symbol is required' })
      return
    }
    const abort = new AbortController()
    const onClose = () => abort.abort()
    request.on('close', onClose)

    response.statusCode = 200
    response.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
    response.setHeader('Cache-Control', 'no-cache, no-transform')
    response.setHeader('Connection', 'keep-alive')
    response.setHeader('X-Accel-Buffering', 'no')
    response.flushHeaders?.()

    const emit = (event, payload) => {
      if (response.writableEnded || response.destroyed) return
      response.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`)
    }

    const guard = setTimeout(() => {
      emit('error', { message: '分析超时（180 秒），已中止本次请求。' })
      abort.abort()
    }, 180_000)

    try {
      emit('stage', { stage: 'fetching', message: '正在获取行情、财报与新闻…' })
      const bundle = await getBundle(params, settings)
      const input = analyzerInput(bundle, settings, { horizon: body.horizon, drawings: body.drawings, userNote: body.note })
      const strategyRun = body.includeStrategies === false ? null : runAllStrategies(bundle.kline.candles, input.indicators)
      emit('meta', {
        symbol: bundle.kline.symbol,
        name: input.bundleName ?? bundle.profile?.name ?? bundle.kline.name ?? '',
        market: bundle.kline.market,
        period: bundle.kline.period,
        source: bundle.kline.source,
        notes: [...(bundle.kline.notes ?? []), ...(bundle.financials?.notes ?? []), ...(bundle.news?.notes ?? [])]
          .slice(0, 6)
          .map(note => (String(note).length > 160 ? `${String(note).slice(0, 160)}…` : String(note))),
        indicators: input.indicators.latest,
        levels: input.levels,
        baseline: input.baseline,
        quant: ensembleFor(bundle, input, null),
        strategies: strategyRun ? { best: strategyRun.best, regime: strategyRun.regime, results: strategyRun.results.map(result => ({ id: result.id, label: result.label, metrics: result.metrics, error: result.error })) } : null,
        financials: bundle.financials?.reports?.slice(0, 4) ?? [],
        news: bundle.news?.items?.slice(0, 8) ?? [],
      })
      emit('stage', { stage: 'thinking', message: '模型正在分析…' })
      const quantMeta = ensembleFor(bundle, input, null)
      const { messages } = buildAnalysisMessages({
        kline: bundle.kline,
        financials: bundle.financials,
        news: bundle.news,
        profile: bundle.profile,
        horizon: input.horizon,
        drawings: body.drawings ?? [],
        userNote: body.note ?? '',
        ensemble: quantMeta,
        strategies: strategyRun,
      })
      const streamed = await streamChat({
        messages,
        settings,
        signal: abort.signal,
        onEvent: (event) => {
          if (event.type === 'reasoning') emit('reasoning', { text: event.text })
          else if (event.type === 'content') emit('content', { text: event.text })
        },
      })
      let parsed = parseAnalysis(streamed.content, {
        candles: bundle.kline.candles,
        baseline: input.baseline,
        levels: input.levels,
        horizon: input.horizon,
        ensemble: quantMeta,
      })
      if (!parsed.ok) {
        // The model answered in prose: ask once for the JSON form before
        // falling back to the pure quantitative verdict.
        emit('stage', { stage: 'repairing', message: '模型没有按格式回答，正在要求它转成结构化结论…' })
        try {
          const repaired = await repairAnswer({ messages, answer: streamed.content, settings, signal: abort.signal })
          const second = parseAnalysis(repaired, {
            candles: bundle.kline.candles,
            baseline: input.baseline,
            levels: input.levels,
            horizon: input.horizon,
            ensemble: quantMeta,
          })
          if (second.ok) {
            parsed = second
            emit('repair', { ok: true })
          }
        } catch (error) {
          log(`repair pass failed: ${error.message}`)
        }
      }
      // Fuse the model's reading into the quant score a second time, now that a
      // model view exists, and keep the ensemble breakdown for the page.
      if (parsed.analysis?.modelView) {
        // Refuse the model into the score and re-derive the headline from it, so
        // the badge, the confidence bar and the method table always agree.
        parsed.analysis.quant = ensembleFor(bundle, input, parsed.analysis.modelView)
        const quant = parsed.analysis.quant
        const modelConfidence = parsed.analysis.modelView.confidence
        parsed.analysis.bias = quant.bias
        const blended = (quant.confidence * 0.6) + ((modelConfidence ?? quant.confidence) * 0.4)
        parsed.analysis.confidence = Math.round(Math.min(95, Math.max(5, blended - (quant.conflict ? 8 : 0))))
      }
      emit('result', {
        analysis: parsed.analysis,
        warnings: parsed.warnings ?? [],
        usage: streamed.usage,
        reasoningLength: streamed.reasoning.length,
      })
      log(`analysis finished for ${params.symbol}`)
    } catch (error) {
      emit('error', { message: error.message })
    } finally {
      clearTimeout(guard)
      request.off?.('close', onClose)
      if (!response.writableEnded) response.end()
    }
  }

  async function route(request, response) {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    const path = url.pathname.slice(PREFIX.length) || '/'
    const query = queryOf(url)
    const method = request.method ?? 'GET'
    const settings = load()
    try {
      if (method === 'GET' && path === '/api/settings') {
        sendJson(response, 200, publicView(settings))
        return
      }
      if (method === 'GET' && path === '/api/health') {
        sendJson(response, 200, { ok: true, version: '0.1.0', dataSource: settings.dataSource })
        return
      }
      if (method === 'POST' && path === '/api/settings') {
        if (request.headers['x-stock-ai'] !== '1') {
          sendJson(response, 403, { error: 'missing client header' })
          return
        }
        const body = await readJson(request)
        const saved = save(body)
        clearCache()
        sendJson(response, 200, { ok: true, settings: publicView(saved) })
        return
      }
      if (method === 'POST' && path === '/api/settings/test') {
        if (request.headers['x-stock-ai'] !== '1') {
          sendJson(response, 403, { error: 'missing client header' })
          return
        }
        const body = await readJson(request)
        const target = ['python', 'baostock', 'custom'].includes(body.target) ? body.target : 'llm'
        if (target === 'python') {
          // One button reports both Python backends: AKShare and BaoStock are
          // separate installs and either one can be missing.
          const [python, baostock] = await Promise.all([probePython(settings), probeBaostock(settings)])
          sendJson(response, 200, { ok: python.ok, python, baostock })
        } else if (target === 'baostock') {
          const result = await probeBaostock(settings)
          sendJson(response, 200, { ok: result.ok, baostock: result })
        } else if (target === 'custom') {
          try {
            const result = await probeCustom(settings)
            sendJson(response, 200, { ok: true, custom: result })
          } catch (error) {
            sendJson(response, 200, { ok: false, custom: { error: error.message } })
          }
        } else {
          const result = await testConnection(settings)
          sendJson(response, 200, { ok: true, llm: result })
        }
        return
      }
      if (method === 'GET' && path === '/api/kline') {
        sendJson(response, 200, await getKline(paramsOf(query), settings))
        return
      }
      if (method === 'GET' && path === '/api/quote') {
        sendJson(response, 200, await getQuote(paramsOf(query), settings))
        return
      }
      if (method === 'GET' && path === '/api/profile') {
        sendJson(response, 200, await getProfile(paramsOf(query), settings))
        return
      }
      if (method === 'GET' && path === '/api/financials') {
        sendJson(response, 200, await getFinancials(paramsOf(query), settings))
        return
      }
      if (method === 'GET' && path === '/api/news') {
        sendJson(response, 200, await getNews({ ...paramsOf(query), name: query.name ?? '' }, settings))
        return
      }
      if (method === 'GET' && path === '/api/bundle') {
        const params = paramsOf(query)
        const bundle = await getBundle(params, settings)
        const input = analyzerInput(bundle, settings, {})
        sendJson(response, 200, {
          kline: bundle.kline,
          profile: bundle.profile,
          financials: bundle.financials,
          news: bundle.news,
          indicators: input.indicators,
          levels: input.levels,
          baseline: input.baseline,
          source: bundle.kline.source,
        })
        return
      }
      if (method === 'POST' && path === '/api/backtest') {
        if (request.headers['x-stock-ai'] !== '1') {
          sendJson(response, 403, { error: 'missing client header' })
          return
        }
        const body = await readJson(request)
        const params = {
          symbol: String(body.symbol ?? '').trim(),
          market: String(body.market ?? 'cn').toLowerCase(),
          period: String(body.period ?? 'day'),
          count: Number(body.bars) || settings.analysis.bars,
        }
        if (!params.symbol) {
          sendJson(response, 400, { error: 'symbol is required' })
          return
        }
        const kline = await getKline(params, settings)
        const indicators = computeIndicators(kline.candles)
        const range = defaultGridRange(kline.candles)
        const overrides = body.params && typeof body.params === 'object' ? body.params : {}
        if (body.strategy === 'grid' && overrides.lower === undefined) {
          // Seed the grid with the visible range so the page's inputs start sane.
          overrides.lower = range.lower
          overrides.upper = range.upper
        }
        const run = runAllStrategies(kline.candles, indicators, { params: { [body.strategy ?? 'grid']: overrides } })
        const selectedId = strategyById(body.strategy ?? 'grid').id
        const selected = run.results.find(result => result.id === selectedId) ?? run.results[0]
        // Per-strategy entry/exit advice. The *weights* that combine these are a
        // browser-side setting and are never sent here, nor into any prompt.
        const signals = strategySignals({
          candles: kline.candles,
          indicators,
          grid: selected?.levels ? { levels: selected.levels, params: selected.params } : null,
        })
        sendJson(response, 200, {
          symbol: kline.symbol,
          name: kline.name || '',
          source: kline.source,
          bars: kline.candles.length,
          gridRange: range,
          strategy: selectedId,
          run: compactRun(run),
          selected: compactRun({ best: run.best, regime: run.regime, results: [selected] }).results[0],
          signals,
          defaultWeights: DEFAULT_WEIGHTS,
        })
        return
      }
      if (method === 'POST' && path === '/api/analyze') {
        await handleAnalyze(request, response, query, settings)
        return
      }
      sendJson(response, 404, { error: `unknown endpoint ${method} ${path}` })
    } catch (error) {
      if (response.headersSent) {
        if (!response.writableEnded) response.end()
        return
      }
      sendJson(response, 500, { error: error.message })
    }
  }

  const dispose = webServer.register({ kind: 'prefix', path: PREFIX, handler: route })
  log(`routes registered under ${PREFIX}`)
  return dispose
}

/** The same analysis available to the agent, returning text instead of a stream. */
export async function analyzeForTool({ symbol, market = 'cn', period = 'day', horizon, note }, settings) {
  const bundle = await getBundle({ symbol, market, period, count: settings.analysis.bars }, settings)
  const input = analyzerInput(bundle, settings, { horizon })
  const { buildToolMessages } = await import('./prompt.js')
  const { messages } = buildToolMessages({
    kline: bundle.kline,
    financials: bundle.financials,
    news: bundle.news,
    profile: bundle.profile,
    horizon: input.horizon,
  })
  if (note) messages.push({ role: 'user', content: `补充问题：${note}` })
  const answer = await completeChat({ messages, settings })
  const latest = input.indicators.latest
  const lines = [
    `标的：${bundle.profile?.name || bundle.kline.name || bundle.kline.symbol}（${bundle.kline.symbol}）`,
    `数据源：${bundle.kline.source}；最新 ${bundle.kline.candles.at(-1)?.date} 收盘 ${bundle.kline.candles.at(-1)?.close}`,
    latest ? `MA20 ${latest.ma.ma20} / RSI14 ${latest.rsi} / MACD hist ${latest.macd.histogram}` : '',
    `支撑 ${input.levels.support.join('/')}；阻力 ${input.levels.resistance.join('/')}`,
    '',
    answer.content.trim(),
    '',
    '（以上为模型生成的研究内容，不构成投资建议。）',
  ].filter(Boolean)
  return { text: lines.join('\n'), reasoning: answer.reasoning, source: bundle.kline.source }
}
