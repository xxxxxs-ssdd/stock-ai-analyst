/**
 * Host half of the AI stock analyst bundle.
 *
 * It mounts the plugin's HTTP surface on the Host web server (the browser page
 * and the optional agent tools both use it), owns the AKShare child process,
 * and registers two tools so the chat agent can answer a stock question with
 * the same data the page shows.
 *
 * The tools are built as plain tool definitions (the documented
 * `ToolDefinition` shape) rather than through `@deepseek-ai/dsh-tools`:
 * a profile-installed bundle cannot resolve that package, and a definition only
 * needs name, description, JSON-Schema parameters, an output schema and an
 * execute body.
 *
 * @module dsh-stock-ai-analyst
 */
import { clearCache } from './lib/market.js'
import { computeIndicators, supportResistance } from './lib/indicators.js'
import { disposeBridges } from './lib/providers/akshare.js'
import { disposeBaostockBridges } from './lib/providers/baostock.js'
import { getKline } from './lib/market.js'
import { analyzeForTool, registerHttp } from './lib/routes.js'
import { load } from './lib/settings.js'

export const name = 'stock-ai-analyst'
export const inject = ['webServer']

const textOutput = {
  schema: { type: 'string' },
  render: (_args, value) => [{ type: 'text', text: String(value ?? '') }],
}

/** The quote/indicator tool definition, exported so the test area can inspect it. */
export function stockQuoteTool() {
  return {
    name: 'stock_quote',
    description: 'Read the latest quote, recent daily K-line statistics and the computed technical indicators (MA, MACD, RSI, BOLL, KDJ, ATR) for one stock symbol.',
    parameters: {
      type: 'object',
      properties: {
        symbol: { type: 'string', description: 'Ticker, such as 600519 for an A-share, 00700 for Hong Kong or AAPL for the US.' },
        market: { type: 'string', description: 'cn (default), hk or us.' },
        period: { type: 'string', description: 'day (default), week, month, 60m, 30m, 15m or 5m.' },
      },
      required: ['symbol'],
      additionalProperties: false,
    },
    output: textOutput,
    async execute(args) {
      const settings = load()
      const kline = await getKline({ symbol: args.symbol, market: args.market ?? 'cn', period: args.period ?? 'day' }, settings)
      const indicators = computeIndicators(kline.candles)
      const levels = supportResistance(kline.candles)
      const last = kline.candles.at(-1)
      const latest = indicators.latest
      return [
        `${kline.name || kline.symbol}（${kline.symbol}，${kline.market}，${kline.period}，数据源 ${kline.source}）`,
        `最新 ${last?.date} 收盘 ${last?.close}，最高 ${last?.high}，最低 ${last?.low}，成交量 ${last?.volume}`,
        latest ? `MA5/10/20/60：${latest.ma.ma5}/${latest.ma.ma10}/${latest.ma.ma20}/${latest.ma.ma60}` : '',
        latest ? `MACD：dif ${latest.macd.dif} dea ${latest.macd.dea} hist ${latest.macd.histogram}` : '',
        latest ? `RSI14 ${latest.rsi}；KDJ ${latest.kdj.k}/${latest.kdj.d}/${latest.kdj.j}；BOLL ${latest.boll.lower}/${latest.boll.middle}/${latest.boll.upper}；ATR14 ${latest.atr}` : '',
        `支撑：${levels.support.join(' / ')}`,
        `阻力：${levels.resistance.join(' / ')}`,
        kline.notes?.length ? `备注：${kline.notes.join('；')}` : '',
      ].filter(Boolean).join('\n')
    },
  }
}

/** The full-analysis tool definition, exported for the same reason. */
export function stockAnalyzeTool() {
  return {
    name: 'stock_analyze',
    description: 'Run a full AI trend analysis for one stock: K-line, indicators, financial reports and news are gathered, then the configured model explains the trend, its reasons, key levels and a forecast. Requires the user\'s model API key in the plugin settings.',
    parameters: {
      type: 'object',
      properties: {
        symbol: { type: 'string', description: 'Ticker, such as 600519, 00700 or AAPL.' },
        market: { type: 'string', description: 'cn (default), hk or us.' },
        period: { type: 'string', description: 'day (default), week, month, 60m, 30m, 15m or 5m.' },
        horizon: { type: 'number', description: 'Forecast horizon in trading days, 3 to 120. Defaults to the plugin setting.' },
        note: { type: 'string', description: 'An extra question to put to the analyst.' },
      },
      required: ['symbol'],
      additionalProperties: false,
    },
    output: textOutput,
    async execute(args) {
      const settings = load()
      const result = await analyzeForTool(args, settings)
      return result.text
    },
  }
}

/**
 * Register the agent tools when the profile provides a tools registry.
 *
 * `ctx.tools` may only be read after declaring it in `inject`, which would
 * disable the whole plugin in profiles without a registry, so the optional
 * service is read through the reflection API instead.
 */
export function registerTools(ctx, log = () => {}) {
  let tools
  try {
    tools = ctx.reflect?.get?.('tools', false)
  } catch {
    tools = undefined
  }
  if (!tools?.register) {
    log('no tools registry in this profile; agent tools stay off')
    return false
  }
  try {
    ctx.effect(() => tools.register(stockQuoteTool()), 'stock-ai-analyst: stock_quote tool')
    ctx.effect(() => tools.register(stockAnalyzeTool()), 'stock-ai-analyst: stock_analyze tool')
    log('agent tools registered: stock_quote, stock_analyze')
    return true
  } catch (error) {
    log(`agent tools could not be registered: ${error.message}`)
    return false
  }
}

/**
 * Mount the plugin.
 * @param {import('@deepseek-ai/cordis').Context} ctx Host context.
 */
export function apply(ctx) {
  const log = (message) => {
    try {
      ctx.logger?.info?.(message)
    } catch {}
  }
  ctx.effect(() => {
    const disposeRoutes = registerHttp(ctx.webServer, { log })
    log('stock AI analyst routes mounted')
    return () => {
      disposeRoutes()
      disposeBridges()
      disposeBaostockBridges()
      clearCache()
    }
  }, 'stock-ai-analyst: http routes')
  registerTools(ctx, log)
}
