/**
 * Browser half of the AI stock analyst bundle.
 *
 * Registers a page in the Web shell's main column and a matching sidebar entry.
 * The page draws its own candlestick chart in SVG (no chart dependency), lets
 * the user draw trend lines, ranges, Fibonacci levels and notes on top of it,
 * streams the model's reasoning next to the chart, and overlays the resulting
 * forecast path so the prediction is visible on the same axis as history.
 *
 * Everything comes from the Host routes under `/plugin/stock-ai/api`: the page
 * holds no provider code, no key, and no market data source of its own.
 */

window.__ModuleLoader__.load({
  id: 'dsh-stock-ai-analyst',
  factory(require) {
    const React = require('react')
    const { useCallback, useEffect, useMemo, useRef, useState } = React
    const h = React.createElement

    const NS = 'stockAI'
    const BASE = '/plugin/stock-ai/api'

    const DICT = {
      zh: {
        panel: 'AI 股票分析器',
        title: 'AI 股票分析器',
        subtitle: 'K 线 · 指标 · 财报 · 新闻 · 手绘分析',
        symbol: '代码',
        symbolPlaceholder: '如 600519 / 00700 / AAPL',
        market: '市场',
        marketCn: '沪深',
        marketHk: '港股',
        marketUs: '美股',
        period: '周期',
        load: '加载',
        analyze: 'AI 分析',
        analyzing: '分析中…',
        stop: '停止',
        settings: '设置',
        refresh: '刷新',
        bias: '趋势判断',
        confidence: '置信度',
        summary: '核心结论',
        trend: '多周期判断',
        trendShort: '短期',
        trendMedium: '中期',
        trendLong: '长期',
        reasons: '原因阐释',
        keyLevels: '关键价位',
        support: '支撑',
        resistance: '阻力',
        stopLoss: '止损',
        target: '目标',
        forecast: '走势预测',
        forecastNote: '基准路径与大致区间，非承诺',
        risks: '风险与失效条件',
        actions: '可执行建议',
        reasoning: '思路过程',
        reasoningEmpty: '点击「AI 分析」后，这里会实时显示模型的推理过程。',
        financials: '财报',
        news: '新闻',
        indicators: '指标',
        dataSource: '数据源',
        reportDate: '报告期',
        noFinancials: '暂无财报数据',
        noNews: '暂无新闻数据',
        latest: '最新',
        change: '涨跌',
        volume: '成交量',
        amount: '成交额',
        open: '开',
        high: '高',
        low: '低',
        close: '收',
        drawTools: '画图',
        toolNone: '选择',
        toolTrend: '趋势线',
        toolHorizontal: '水平线',
        toolRect: '区间',
        toolFib: '斐波那契',
        toolText: '文字',
        undo: '撤销',
        clear: '清空',
        textLabel: '标注文字',
        overlays: '叠加',
        ma: '均线',
        boll: '布林',
        macd: 'MACD',
        volumePane: '成交量',
        settingsTitle: '插件设置',
        settingsHint: '密钥只保存在本机，不会上传，也不会写进配置文件。',
        dataSourceLabel: '默认数据源',
        dataSourceAkshare: 'AKShare（默认）',
        dataSourceHttp: '东方财富直连（无需 Python）',
        dataSourceBaostock: 'BaoStock（A 股日线，免费无需 Key）',
        dataSourceDemo: '示例数据（离线演示）',
        dataSourceCustom: '自定义券商 / 数据源（自备 API 与证书）',
        customTitle: '自定义券商数据源（可选）',
        customHint: '填你自己的行情接口：支持请求地址模板、Token、双向 TLS 客户端证书，以及返回字段的路径映射。只用于 K 线；财报与新闻仍走内置数据源。',
        customName: '名称',
        customUrl: '请求地址模板',
        customUrlHint: '占位符：{symbol} {market} {period} {count}',
        customMethod: '请求方法',
        customHeaders: '附加请求头',
        customHeadersHint: '每行一个，形如 X-Api-Key: abc',
        customToken: 'Token',
        customTokenHint: '留空表示不修改已保存的 Token',
        customTokenHeader: 'Token 请求头',
        customTokenPrefix: 'Token 前缀',
        customCert: '客户端证书（cert）',
        customKey: '客户端私钥（key）',
        customCa: '自定义 CA',
        customInsecure: '允许自签名 / 忽略证书校验（仅限内网）',
        customMapping: '字段映射',
        customListPath: 'K 线数组路径',
        customProbe: '测试自定义源',
        customProbeOk: '取到 K 线',
        customProbeFail: '自定义源测试失败',
        pythonPath: 'Python 解释器路径',
        pythonPathHint: '留空则自动查找 python / python3 / py',
        aksharePath: 'AKShare 所在目录（PYTHONPATH）',
        aksharePathHint: '例如用 pip install --target 安装到某个目录后填这里',
        baostockPath: 'BaoStock 所在目录（可选）',
        baostockPathHint: '留空表示与 AKShare 使用同一个目录',
        baseUrl: '模型接口地址',
        apiKey: 'API Key',
        apiKeyHint: '留空表示不修改已保存的 Key',
        model: '模型名称',
        temperature: '温度',
        maxTokens: '最大输出 tokens',
        horizon: '预测交易日数',
        bars: '加载 K 线根数',
        includeNews: '分析时纳入新闻与财报',
        demoFallback: '实时数据失败时回退示例数据',
        testPython: '测试 Python',
        testLlm: '测试模型',
        save: '保存',
        cancel: '取消',
        saving: '保存中…',
        saved: '已保存',
        close: '关闭',
        testOk: '连接正常',
        testFail: '测试失败',
        sourcePrefix: '数据来源',
        notes: '提示',
        emptyState: '输入股票代码后点击「加载」，或直接点「AI 分析」一步完成。',
        loading: '加载中…',
        errorPrefix: '出错了',
        retry: '重试',
        disclaimer: '本工具输出由模型生成，仅供研究参考，不构成投资建议。',
        noForecast: '暂无预测路径',
        drawingsSaved: '画线已保存到本机',
        example: '示例',
        keyMissing: '尚未设置 API Key，请先在「设置」里填写你自己的模型 Key。',
        keyMissingAction: '去设置',
        periodDay: '日K',
        periodWeek: '周K',
        periodMonth: '月K',
        period60: '60分',
        period30: '30分',
        demoData: '示例数据（实时行情获取失败）',
        demoHint: '行情接口暂时不可用，页面用本地示例数据演示；恢复后会自动取回真实行情。',
        idleHint: '点击右上角「AI 分析」，这里会给出趋势判断、原因与关键价位。',
        reasoningIdle: '开始分析后，模型会边想边写，这里实时滚动显示。',
        forecastAfter: '交易日后',
        forecastMedian: '基准',
        forecastUpper: '上沿',
        forecastLower: '下沿',
        weight: '权重',
        loadingChart: '正在加载行情…',
        loadingFallback: '接口慢或限流时会自动回退',
        drawHint: '在图上按住拖动即可画线；再次点击同一工具可退出画线模式。',
        zoom: '缩放',
        zoomIn: '放大',
        zoomOut: '缩小',
        zoomReset: '全部',
        barsShown: '根',
        zoomHint: '滚轮缩放，拖拽平移，双击复位',
        quantTitle: '多方法综合评分',
        quantAgree: '方法一致度',
        quantScore: '综合得分',
        modelView: '模型观点',
        quantConflict: '模型与量化分歧',
        weightShort: '权重',
        pane: '副图',
        paneNone: '无',
        stTitle: '策略回测',
        stRun: '运行回测',
        stBest: '最优',
        stReturn: '总收益',
        stAnnual: '年化',
        stDrawdown: '最大回撤',
        stWinRate: '胜率',
        stTrades: '成交笔数',
        stSharpe: '夏普',
        stEquity: '资金曲线',
        stOpenPosition: '未平仓',
        stShowGrid: '在图上显示网格线',
        stShowMarks: '显示买卖点',
        stStrategy: '策略',
        stGrid: '网格交易',
        stMaCross: '双均线交叉',
        stRsi: 'RSI 均值回归',
        stMacd: 'MACD 趋势',
        stBoll: '布林带回归',
        stBreakout: '区间突破',
        stLower: '下沿',
        stUpper: '上沿',
        stGrids: '格数',
        stPosition: '仓位比例',
        stFast: '快线',
        stSlow: '慢线',
        stOversold: '超卖线',
        stOverbought: '超买线',
        stLookback: '突破回看',
        stExitLookback: '离场回看',
        stNote: '回测含 0.03% 佣金与 0.05% 滑点，按 A 股 100 股整手成交；历史结果不代表未来。网格与规则参数可直接改后重跑。',
        sigTitle: '策略买卖建议',
        sigLocalNote: '权重只在本机计算，不进入 AI 分析，也不改变 AI 的置信度',
        sigBuy: '买入',
        sigSell: '卖出',
        sigHold: '观望',
        sigScore: '加权分',
        sigWeight: '权重',
        sigContrib: '贡献',
        sigTrigger: '触发价',
        sigReset: '恢复默认',
        sigFoot: '「观望」的策略仍计入分母：没触发的规则会稀释结论，而不是被忽略。权重按你自己的偏好设置。',
        horizonHint: '预测路径覆盖的交易日数，越长越不确定。',
        barsHint: '一次加载多少根 K 线，越多越慢。',
      },
      en: {
        panel: 'Stock AI analyst',
        title: 'AI stock analyst',
        subtitle: 'K-line · indicators · reports · news · manual drawing',
        symbol: 'Symbol',
        symbolPlaceholder: 'e.g. 600519 / 00700 / AAPL',
        market: 'Market',
        marketCn: 'China A',
        marketHk: 'Hong Kong',
        marketUs: 'US',
        period: 'Period',
        load: 'Load',
        analyze: 'AI analysis',
        analyzing: 'Analysing…',
        stop: 'Stop',
        settings: 'Settings',
        refresh: 'Refresh',
        bias: 'Trend call',
        confidence: 'Confidence',
        summary: 'Conclusion',
        trend: 'Horizons',
        trendShort: 'Short',
        trendMedium: 'Medium',
        trendLong: 'Long',
        reasons: 'Reasons',
        keyLevels: 'Key levels',
        support: 'Support',
        resistance: 'Resistance',
        stopLoss: 'Stop',
        target: 'Target',
        forecast: 'Forecast',
        forecastNote: 'A baseline path and a rough band, not a promise',
        risks: 'Risks and invalidation',
        actions: 'What to watch',
        reasoning: 'Reasoning',
        reasoningEmpty: 'Run an analysis and the model’s reasoning streams in here.',
        financials: 'Reports',
        news: 'News',
        indicators: 'Indicators',
        dataSource: 'Source',
        reportDate: 'Period',
        noFinancials: 'No financial reports',
        noNews: 'No news',
        latest: 'Last',
        change: 'Change',
        volume: 'Volume',
        amount: 'Turnover',
        open: 'O',
        high: 'H',
        low: 'L',
        close: 'C',
        drawTools: 'Draw',
        toolNone: 'Select',
        toolTrend: 'Trend line',
        toolHorizontal: 'Horizontal',
        toolRect: 'Range',
        toolFib: 'Fibonacci',
        toolText: 'Text',
        undo: 'Undo',
        clear: 'Clear',
        textLabel: 'Label',
        overlays: 'Overlays',
        ma: 'MA',
        boll: 'BOLL',
        macd: 'MACD',
        volumePane: 'Volume',
        settingsTitle: 'Plugin settings',
        settingsHint: 'The key stays on this machine: it is never uploaded and never written into a profile file.',
        dataSourceLabel: 'Default data source',
        dataSourceAkshare: 'AKShare (default)',
        dataSourceHttp: 'Eastmoney direct (no Python)',
        dataSourceBaostock: 'BaoStock (A-share daily, free, no key)',
        dataSourceDemo: 'Sample data (offline demo)',
        dataSourceCustom: 'Custom broker / vendor (your API and certificate)',
        customTitle: 'Custom broker source (optional)',
        customHint: 'Point the plugin at your own quote endpoint: URL template, token, mutual-TLS client certificate and field paths. Used for candles only; reports and news stay on the built-in sources.',
        customName: 'Name',
        customUrl: 'Request URL template',
        customUrlHint: 'Placeholders: {symbol} {market} {period} {count}',
        customMethod: 'Method',
        customHeaders: 'Extra headers',
        customHeadersHint: 'One per line, e.g. X-Api-Key: abc',
        customToken: 'Token',
        customTokenHint: 'Empty keeps the saved token',
        customTokenHeader: 'Token header',
        customTokenPrefix: 'Token prefix',
        customCert: 'Client certificate (cert)',
        customKey: 'Client private key',
        customCa: 'Custom CA',
        customInsecure: 'Allow self-signed / skip verification (internal networks only)',
        customMapping: 'Field mapping',
        customListPath: 'Candle array path',
        customProbe: 'Test custom source',
        customProbeOk: 'Parsed candles',
        customProbeFail: 'Custom source test failed',
        pythonPath: 'Python interpreter',
        pythonPathHint: 'Empty means look for python / python3 / py',
        aksharePath: 'AKShare directory (PYTHONPATH)',
        aksharePathHint: 'e.g. a directory you installed into with pip install --target',
        baostockPath: 'BaoStock directory (optional)',
        baostockPathHint: 'Empty means reuse the AKShare directory',
        baseUrl: 'Model endpoint',
        apiKey: 'API key',
        apiKeyHint: 'Empty keeps the saved key',
        model: 'Model',
        temperature: 'Temperature',
        maxTokens: 'Max output tokens',
        horizon: 'Forecast horizon (trading days)',
        bars: 'Bars to load',
        includeNews: 'Include news and reports in the analysis',
        demoFallback: 'Fall back to sample data when live data fails',
        testPython: 'Test Python',
        testLlm: 'Test model',
        save: 'Save',
        cancel: 'Cancel',
        saving: 'Saving…',
        saved: 'Saved',
        close: 'Close',
        testOk: 'Connection OK',
        testFail: 'Test failed',
        sourcePrefix: 'Source',
        notes: 'Notes',
        emptyState: 'Enter a symbol and press Load, or press AI analysis to do both at once.',
        loading: 'Loading…',
        errorPrefix: 'Error',
        retry: 'Retry',
        disclaimer: 'Model output, for research only. Not investment advice.',
        noForecast: 'No forecast path',
        drawingsSaved: 'Drawings are stored on this machine',
        example: 'Example',
        keyMissing: 'No API key yet. Add your own key in Settings first.',
        keyMissingAction: 'Open settings',
        periodDay: 'Daily',
        periodWeek: 'Weekly',
        periodMonth: 'Monthly',
        period60: '60m',
        period30: '30m',
        demoData: 'Sample data (live feed failed)',
        demoHint: 'The market feed is unavailable, so the page shows bundled sample data. It returns automatically.',
        idleHint: 'Press "AI analysis" above to get the trend call, its reasons and key levels.',
        reasoningIdle: 'Once an analysis starts, the model\'s reasoning streams in here.',
        forecastAfter: 'sessions later',
        forecastMedian: 'Median',
        forecastUpper: 'Upper',
        forecastLower: 'Lower',
        weight: 'weight',
        loadingChart: 'Loading candles…',
        loadingFallback: 'slow or rate-limited feeds fall back automatically',
        drawHint: 'Drag on the chart to draw. Click the tool again to leave drawing mode.',
        zoom: 'Zoom',
        zoomIn: 'Zoom in',
        zoomOut: 'Zoom out',
        zoomReset: 'All',
        barsShown: 'bars',
        zoomHint: 'Wheel to zoom, drag to pan, double-click to reset',
        quantTitle: 'Multi-method score',
        quantAgree: 'Agreement',
        quantScore: 'Score',
        modelView: 'Model view',
        quantConflict: 'Model disagrees with the quant score',
        weightShort: 'weight',
        pane: 'Pane',
        paneNone: 'None',
        stTitle: 'Strategy backtest',
        stRun: 'Run backtest',
        stBest: 'Best',
        stReturn: 'Return',
        stAnnual: 'Annualised',
        stDrawdown: 'Max drawdown',
        stWinRate: 'Win rate',
        stTrades: 'Fills',
        stSharpe: 'Sharpe',
        stEquity: 'Equity',
        stOpenPosition: 'Open position',
        stShowGrid: 'Draw grid levels',
        stShowMarks: 'Show fills',
        stStrategy: 'Strategy',
        stGrid: 'Grid trading',
        stMaCross: 'MA cross',
        stRsi: 'RSI reversion',
        stMacd: 'MACD trend',
        stBoll: 'Bollinger reversion',
        stBreakout: 'Range breakout',
        stLower: 'Lower',
        stUpper: 'Upper',
        stGrids: 'Grids',
        stPosition: 'Position',
        stFast: 'Fast',
        stSlow: 'Slow',
        stOversold: 'Oversold',
        stOverbought: 'Overbought',
        stLookback: 'Breakout lookback',
        stExitLookback: 'Exit lookback',
        stNote: 'Backtest includes 0.03% commission and 0.05% slippage, traded in 100-share lots. Past results do not predict the future.',
        sigTitle: 'Strategy signals',
        sigLocalNote: 'Weights are computed on this machine only: they never reach the AI or its confidence',
        sigBuy: 'Buy',
        sigSell: 'Sell',
        sigHold: 'Wait',
        sigScore: 'Score',
        sigWeight: 'Weight',
        sigContrib: 'Contribution',
        sigTrigger: 'Trigger',
        sigReset: 'Reset',
        sigFoot: 'A waiting rule still counts in the denominator: an untriggered strategy dilutes the verdict instead of disappearing. Set the weights to your own preference.',
        horizonHint: 'How many sessions the forecast covers; longer is less certain.',
        barsHint: 'How many candles to load at once.',
      },
    }

    const MARKETS = [
      { id: 'cn', key: 'marketCn' },
      { id: 'hk', key: 'marketHk' },
      { id: 'us', key: 'marketUs' },
    ]
    const PERIODS = [
      { id: 'day', key: 'periodDay' },
      { id: 'week', key: 'periodWeek' },
      { id: 'month', key: 'periodMonth' },
      { id: '60m', key: 'period60' },
      { id: '30m', key: 'period30' },
    ]

    // ------------------------------------------------------------------ utils
    const nf = (value, digits = 2) => {
      if (value === null || value === undefined || Number.isNaN(Number(value))) return '—'
      return Number(value).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
    }
    const pctText = (value) => {
      if (value === null || value === undefined || Number.isNaN(Number(value))) return '—'
      const number = Number(value)
      return `${number > 0 ? '+' : ''}${number.toFixed(2)}%`
    }
    const bigText = (value) => {
      if (value === null || value === undefined || Number.isNaN(Number(value))) return '—'
      const number = Number(value)
      if (Math.abs(number) >= 1e8) return `${(number / 1e8).toFixed(2)}亿`
      if (Math.abs(number) >= 1e4) return `${(number / 1e4).toFixed(2)}万`
      return nf(number, 0)
    }
    const clamp = (value, low, high) => Math.min(high, Math.max(low, value))
    const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`

    function shiftBusinessDays(dateText, offset) {
      const date = new Date(`${dateText}T00:00:00`)
      let moved = 0
      while (moved < offset) {
        date.setDate(date.getDate() + 1)
        const day = date.getDay()
        if (day !== 0 && day !== 6) moved += 1
      }
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    }

    async function request(path, options = {}) {
      const response = await fetch(`${BASE}${path}`, {
        method: options.method ?? 'GET',
        headers: options.body ? { 'Content-Type': 'application/json', 'x-stock-ai': '1' } : { 'x-stock-ai': '1' },
        body: options.body ? JSON.stringify(options.body) : undefined,
        signal: options.signal,
      })
      const text = await response.text()
      let payload = null
      try {
        payload = text ? JSON.parse(text) : null
      } catch {
        payload = null
      }
      if (!response.ok) throw new Error(payload?.error ?? `HTTP ${response.status}`)
      return payload
    }

    /** POST /analyze and dispatch its server-sent events. */
    async function streamAnalysis(body, handlers, signal) {
      const response = await fetch(`${BASE}/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-stock-ai': '1' },
        body: JSON.stringify(body),
        signal,
      })
      if (!response.ok) {
        const text = await response.text().catch(() => '')
        let message = `HTTP ${response.status}`
        try {
          message = JSON.parse(text).error ?? message
        } catch {}
        throw new Error(message)
      }
      if (!response.body) throw new Error('no stream body')
      const reader = response.body.getReader()
      const decoder = new TextDecoder('utf-8')
      let buffer = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let boundary = buffer.indexOf('\n\n')
        while (boundary >= 0) {
          const block = buffer.slice(0, boundary)
          buffer = buffer.slice(boundary + 2)
          boundary = buffer.indexOf('\n\n')
          let event = 'message'
          const dataLines = []
          for (const line of block.split('\n')) {
            if (line.startsWith('event:')) event = line.slice(6).trim()
            else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
          }
          if (dataLines.length === 0) continue
          let payload = null
          try {
            payload = JSON.parse(dataLines.join('\n'))
          } catch {
            continue
          }
          handlers(event, payload)
        }
      }
    }

    function usePersistentState(key, initial) {
      const [value, setValue] = useState(() => {
        try {
          const raw = window.localStorage.getItem(key)
          return raw === null ? initial : JSON.parse(raw)
        } catch {
          return initial
        }
      })
      useEffect(() => {
        try {
          window.localStorage.setItem(key, JSON.stringify(value))
        } catch {}
      }, [key, value])
      return [value, setValue]
    }

    function useWidth(ref) {
      const [width, setWidth] = useState(720)
      useEffect(() => {
        const element = ref.current
        if (!element || typeof ResizeObserver === 'undefined') return undefined
        const observer = new ResizeObserver((entries) => {
          const next = Math.round(entries[0]?.contentRect?.width ?? 0)
          if (next > 0) setWidth(next)
        })
        observer.observe(element)
        return () => observer.disconnect()
      }, [ref])
      return width
    }

    // ------------------------------------------------------------------ styles
    const STYLE_TEXT = `
.stockai-root{height:100%;overflow:auto;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#111);font-size:13px;line-height:1.55}
.stockai-root *{box-sizing:border-box}
.stockai-inner{max-width:1400px;margin:0 auto;padding:16px 18px 40px;display:flex;flex-direction:column;gap:12px}
.stockai-head{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px;justify-content:space-between}
.stockai-title{font-size:18px;font-weight:600;letter-spacing:.2px}
.stockai-sub{color:var(--dsw-alias-label-tertiary,#6b7280);font-size:12px;margin-top:2px}
.stockai-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.stockai-field{display:flex;align-items:center;gap:6px}
.stockai-label{color:var(--dsw-alias-label-secondary,#4b5563);font-size:12px}
.stockai-input,.stockai-select{height:30px;padding:0 8px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2,#d1d5db);background:var(--dsw-alias-bg-layer-1,transparent);color:inherit;font-size:13px;min-width:0}
.stockai-input:focus,.stockai-select:focus{outline:none;border-color:var(--dsw-alias-brand-primary,#2563eb)}
.stockai-input-symbol{width:130px;font-variant-numeric:tabular-nums;letter-spacing:.4px}
.stockai-btn{height:30px;padding:0 12px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2,#d1d5db);background:transparent;color:inherit;font-size:13px;cursor:pointer;white-space:nowrap}
.stockai-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.stockai-btn:disabled{opacity:.5;cursor:not-allowed}
.stockai-btn-primary{border-color:transparent;background:var(--dsw-alias-button-primary-fill,#0f1115);color:var(--dsw-alias-label-primary-inverted,#fff)}
.stockai-btn-primary:hover:not(:disabled){filter:brightness(1.05);background:var(--dsw-alias-button-primary-hover,var(--dsw-alias-brand-primary,#2563eb))}
.stockai-btn-ghost{border-color:transparent;background:transparent;color:var(--dsw-alias-label-secondary,#4b5563)}
.stockai-btn-tool[data-active="true"]{border-color:var(--dsw-alias-brand-primary,#2563eb);color:var(--dsw-alias-brand-primary,#2563eb);background:rgba(37,99,235,.08)}
.stockai-card{border:1px solid var(--dsw-alias-border-l1,#e5e7eb);border-radius:12px;background:var(--dsw-alias-bg-layer-1,#fff)}
.stockai-card-pad{padding:12px 14px}
.stockai-card-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;border-bottom:1px solid var(--dsw-alias-border-l1,#e5e7eb)}
.stockai-card-title{font-weight:600;font-size:13px}
.stockai-grid{display:grid;grid-template-columns:minmax(0,1fr) 372px;gap:12px;align-items:start}
@media(max-width:1080px){.stockai-grid{grid-template-columns:minmax(0,1fr)}}
.stockai-chip{display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2,#d1d5db);font-size:11px;color:var(--dsw-alias-label-secondary,#4b5563);white-space:nowrap}
.stockai-badge{display:inline-flex;align-items:center;height:26px;padding:0 12px;border-radius:999px;font-weight:600;font-size:13px}
.stockai-up{color:#e5484d}
.stockai-down{color:#2e9e6b}
.stockai-flat{color:var(--dsw-alias-label-secondary,#4b5563)}
.stockai-mono{font-variant-numeric:tabular-nums;font-feature-settings:"tnum"}
.stockai-toolbar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 12px;border-bottom:1px solid var(--dsw-alias-border-l1,#e5e7eb)}
.stockai-toolgroup{display:flex;align-items:center;gap:6px;padding-right:10px;border-right:1px solid var(--dsw-alias-border-l1,#e5e7eb);min-width:0;flex-wrap:wrap}
.stockai-toolgroup:last-child{border-right:none;padding-right:0}
.stockai-toolgroup-end{margin-left:auto}
.stockai-toolhint{padding:0 12px 8px;font-size:11px;color:var(--dsw-alias-label-tertiary,#6b7280)}
.stockai-notestrip{display:flex;align-items:center;gap:10px;justify-content:space-between}
.stockai-notestrip-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.stockai-chart-wrap{position:relative;width:100%;overflow:hidden;user-select:none;touch-action:none}
.stockai-svg{display:block;width:100%}
.stockai-tip{position:absolute;pointer-events:none;z-index:5;min-width:132px;padding:7px 9px;border-radius:8px;font-size:11px;line-height:1.5;background:var(--dsw-alias-tooltip-bg,rgba(17,24,39,.94));color:var(--dsw-alias-tooltip-label,#f9fafb);box-shadow:0 6px 20px rgba(0,0,0,.18)}
.stockai-tip-row{display:flex;justify-content:space-between;gap:10px}
.stockai-legend{display:flex;gap:14px;flex-wrap:wrap;padding:6px 12px 8px;font-size:11px;color:var(--dsw-alias-label-tertiary,#6b7280)}
.stockai-legend-dot{display:inline-block;width:8px;height:3px;border-radius:2px;margin-right:4px;vertical-align:middle}
.stockai-empty{padding:26px 14px;color:var(--dsw-alias-label-tertiary,#6b7280);font-size:12px;text-align:center}
.stockai-error{margin:0;padding:9px 12px;border-radius:8px;background:rgba(229,72,77,.1);border:1px solid rgba(229,72,77,.35);color:#c62f34;font-size:12px}
.stockai-note{padding:7px 10px;border-radius:8px;background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.03));color:var(--dsw-alias-label-tertiary,#6b7280);font-size:11px}
.stockai-note-clamp{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.stockai-srcbadge{font-weight:600;color:var(--dsw-alias-label-secondary,#4b5563)}
.stockai-reason{padding:9px 0;border-bottom:1px dashed var(--dsw-alias-border-l1,#e5e7eb)}
.stockai-reason:last-child{border-bottom:none}
.stockai-reason-title{font-weight:600;font-size:12.5px;display:flex;gap:6px;align-items:baseline}
.stockai-reason-detail{color:var(--dsw-alias-label-secondary,#4b5563);font-size:12px;margin-top:3px}
.stockai-signal{display:flex;align-items:flex-start;gap:10px;padding:7px 0;border-bottom:1px dashed var(--dsw-alias-border-l1,#e5e7eb)}
.stockai-signal:last-of-type{border-bottom:none}
.stockai-signal-main{flex:1;min-width:0}
.stockai-method{display:grid;grid-template-columns:76px 46px 1fr 36px;gap:8px;align-items:center;padding:3px 0;font-size:11.5px}
.stockai-method-label{color:var(--dsw-alias-label-secondary,#4b5563);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.stockai-method-score{font-variant-numeric:tabular-nums;font-weight:600;text-align:right}
.stockai-method-bar{position:relative;height:6px;border-radius:3px;background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.06));overflow:hidden}
.stockai-method-bar i{position:absolute;top:0;height:100%;border-radius:3px}
.stockai-method-bar i[data-sign="pos"]{left:50%;background:#e5484d}
.stockai-method-bar i[data-sign="neg"]{right:50%;background:#2e9e6b}
.stockai-method-bar::after{content:'';position:absolute;left:50%;top:0;bottom:0;width:1px;background:var(--dsw-alias-border-l2,rgba(0,0,0,.15))}
.stockai-method-weight{text-align:right;color:var(--dsw-alias-label-tertiary,#6b7280);font-variant-numeric:tabular-nums}
.stockai-weight{display:inline-flex;gap:2px;margin-left:auto}
.stockai-weight i{width:4px;height:10px;border-radius:1px;background:var(--dsw-alias-border-l2,#e5e7eb)}
.stockai-weight i[data-on="true"]{background:var(--dsw-alias-brand-primary,#2563eb)}
.stockai-reasoning{max-height:280px;overflow:auto;white-space:pre-wrap;word-break:break-word;font-size:12px;line-height:1.65;color:var(--dsw-alias-label-secondary,#4b5563);padding:10px 12px;border-radius:8px;background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.03));font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.stockai-tabs{display:flex;gap:4px;border-bottom:1px solid var(--dsw-alias-border-l1,#e5e7eb);padding:0 8px}
.stockai-tab{height:34px;padding:0 12px;border:none;background:transparent;color:var(--dsw-alias-label-tertiary,#6b7280);font-size:12.5px;cursor:pointer;border-bottom:2px solid transparent}
.stockai-tab[data-active="true"]{color:var(--dsw-alias-label-primary,#111);border-bottom-color:var(--dsw-alias-brand-primary,#2563eb);font-weight:600}
.stockai-table{width:max-content;min-width:100%;border-collapse:collapse;font-size:12px}
.stockai-table th,.stockai-table td{padding:7px 10px;text-align:right;border-bottom:1px solid var(--dsw-alias-border-l1,#f1f2f4);white-space:nowrap}
.stockai-table th:first-child,.stockai-table td:first-child{text-align:left}
.stockai-table th{color:var(--dsw-alias-label-tertiary,#6b7280);font-weight:500;position:sticky;top:0;background:var(--dsw-alias-bg-layer-1,#fff)}
.stockai-news{display:flex;flex-direction:column}
.stockai-news-item{padding:9px 12px;border-bottom:1px solid var(--dsw-alias-border-l1,#f1f2f4)}
.stockai-news-item:last-child{border-bottom:none}
.stockai-news-title{font-size:12.5px;font-weight:500}
.stockai-news-meta{font-size:11px;color:var(--dsw-alias-label-tertiary,#6b7280);margin-top:3px;display:flex;gap:8px;flex-wrap:wrap}
.stockai-news-summary{font-size:11.5px;color:var(--dsw-alias-label-secondary,#4b5563);margin-top:3px}
.stockai-kv{display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:8px}
.stockai-kv-item{padding:8px 10px;border-radius:8px;background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.03))}
.stockai-kv-key{font-size:11px;color:var(--dsw-alias-label-tertiary,#6b7280)}
.stockai-kv-value{font-size:13px;font-weight:600;margin-top:2px}
.stockai-progress{height:4px;border-radius:2px;background:var(--dsw-alias-border-l1,#e5e7eb);overflow:hidden}
.stockai-progress i{display:block;height:100%;background:var(--dsw-alias-brand-primary,#2563eb);transition:width .3s ease}
.stockai-overlay{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(9,12,20,.45)}
.stockai-dialog{width:min(620px,100%);max-height:86vh;overflow:auto;border-radius:14px;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l2,#d1d5db);box-shadow:0 24px 60px rgba(0,0,0,.28)}
.stockai-dialog-head{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-bottom:1px solid var(--dsw-alias-border-l1,#e5e7eb);position:sticky;top:0;background:inherit}
.stockai-dialog-body{padding:14px 16px;display:flex;flex-direction:column;gap:12px}
.stockai-dialog-foot{display:flex;justify-content:flex-end;gap:8px;padding:12px 16px;border-top:1px solid var(--dsw-alias-border-l1,#e5e7eb);position:sticky;bottom:0;background:inherit}
.stockai-form-row{display:grid;grid-template-columns:150px minmax(0,1fr);gap:10px;align-items:center}
@media(max-width:620px){.stockai-form-row{grid-template-columns:1fr}}
.stockai-form-row .stockai-input,.stockai-form-row .stockai-select{width:100%}
.stockai-hint{grid-column:2;font-size:11px;color:var(--dsw-alias-label-tertiary,#6b7280);margin-top:-6px}
.stockai-details{border-top:1px solid var(--dsw-alias-border-l1,#e5e7eb);padding-top:10px;margin-top:2px}
.stockai-details>summary{cursor:pointer;font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-secondary,#4b5563);list-style:none}
.stockai-details>summary::-webkit-details-marker{display:none}
.stockai-details[open]>summary{margin-bottom:8px}
.stockai-details-body{display:flex;flex-direction:column;gap:10px}
.stockai-textarea{min-height:56px;padding:6px 8px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2,#d1d5db);background:var(--dsw-alias-bg-layer-1,transparent);color:inherit;font-size:12px;font-family:ui-monospace,Menlo,monospace;resize:vertical}
.stockai-switch{display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--dsw-alias-label-secondary,#4b5563)}
.stockai-spinner{width:12px;height:12px;border-radius:50%;border:2px solid var(--dsw-alias-border-l2,#d1d5db);border-top-color:var(--dsw-alias-brand-primary,#2563eb);animation:stockai-spin .8s linear infinite;display:inline-block}
@keyframes stockai-spin{to{transform:rotate(360deg)}}
.stockai-stage{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--dsw-alias-label-secondary,#4b5563)}
.stockai-divider{height:1px;background:var(--dsw-alias-border-l1,#e5e7eb);margin:10px 0}
.stockai-small{font-size:11px;color:var(--dsw-alias-label-tertiary,#6b7280)}
`

    // ------------------------------------------------------------------ chart
    const CHART = {
      up: '#e5484d',
      down: '#2e9e6b',
      ma5: '#f59e0b',
      ma10: '#38bdf8',
      ma20: '#a78bfa',
      ma60: '#22d3ee',
      boll: 'rgba(148,163,184,.55)',
      bollFill: 'rgba(56,189,248,.08)',
      grid: 'rgba(128,140,160,.22)',
      axis: 'rgba(128,140,160,.75)',
      cross: 'rgba(128,140,160,.6)',
      forecast: '#1d4ed8',
      forecastBand: 'rgba(29,78,216,.18)',
      draw: '#f59e0b',
      drawAlt: '#a78bfa',
      text: 'currentColor',
    }

    function seriesPath(series, xOf, yOf, range) {
      let path = ''
      let started = false
      const from = range?.start ?? 0
      const to = range?.end ?? series.length
      for (let i = 0; i < series.length; i += 1) {
        const value = series[i]
        if (i < from || i >= to) {
          started = false
          continue
        }
        if (value === null || value === undefined || !Number.isFinite(value)) {
          started = false
          continue
        }
        const command = started ? 'L' : 'M'
        path += `${command}${xOf(i).toFixed(1)} ${yOf(value).toFixed(1)} `
        started = true
      }
      return path.trim()
    }

    function DrawingMarks({ drawings, indexOf, xOf, yOf, lastIndex, selectedId }) {
      return h('g', null, drawings.map((drawing) => {
        const stroke = selectedId === drawing.id ? CHART.drawAlt : CHART.draw
        const fromIndex = indexOf(drawing.fromDate)
        const toIndex = indexOf(drawing.toDate)
        const common = { stroke, strokeWidth: 1.4, fill: 'none', strokeDasharray: drawing.kind === 'fib' ? '0' : undefined }
        if (drawing.kind === 'trend' && fromIndex !== null && toIndex !== null) {
          return h('g', { key: drawing.id }, [
            h('line', {
              key: 'l',
              x1: xOf(fromIndex), y1: yOf(drawing.fromPrice), x2: xOf(toIndex), y2: yOf(drawing.toPrice),
              ...common,
            }),
            h('circle', { key: 'a', cx: xOf(fromIndex), cy: yOf(drawing.fromPrice), r: 2.6, fill: stroke }),
            h('circle', { key: 'b', cx: xOf(toIndex), cy: yOf(drawing.toPrice), r: 2.6, fill: stroke }),
          ])
        }
        if (drawing.kind === 'horizontal') {
          return h('g', { key: drawing.id }, [
            h('line', { key: 'l', x1: xOf(0), y1: yOf(drawing.price), x2: xOf(Math.max(0, lastIndex)), y2: yOf(drawing.price), ...common }),
            h('text', {
              key: 't', x: xOf(0) + 4, y: yOf(drawing.price) - 3, fontSize: 9.5, fill: stroke,
            }, drawing.label || nf(drawing.price)),
          ])
        }
        if (drawing.kind === 'rect' && fromIndex !== null && toIndex !== null) {
          const left = xOf(Math.min(fromIndex, toIndex))
          const right = xOf(Math.max(fromIndex, toIndex))
          const top = yOf(Math.max(drawing.fromPrice, drawing.toPrice))
          const bottom = yOf(Math.min(drawing.fromPrice, drawing.toPrice))
          return h('rect', {
            key: drawing.id, x: left, y: top, width: Math.max(1, right - left), height: Math.max(1, bottom - top),
            fill: 'rgba(245,158,11,.10)', stroke, strokeWidth: 1.2, strokeDasharray: '4 3',
          })
        }
        if (drawing.kind === 'fib' && fromIndex !== null && toIndex !== null) {
          const ratios = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]
          return h('g', { key: drawing.id }, ratios.map((ratio) => {
            const price = drawing.fromPrice + (drawing.toPrice - drawing.fromPrice) * ratio
            return h('g', { key: `${drawing.id}-${ratio}` }, [
              h('line', {
                x1: xOf(Math.min(fromIndex, toIndex)), y1: yOf(price),
                x2: xOf(Math.max(fromIndex, toIndex)), y2: yOf(price),
                stroke, strokeWidth: 1, strokeDasharray: '3 3', fill: 'none',
              }),
              h('text', {
                x: xOf(Math.max(fromIndex, toIndex)) + 2, y: yOf(price) + 3, fontSize: 8.5, fill: stroke,
              }, `${(ratio * 100).toFixed(1)}% ${nf(price)}`),
            ])
          }))
        }
        if (drawing.kind === 'text' && fromIndex !== null) {
          return h('g', { key: drawing.id }, [
            h('line', {
              x1: xOf(fromIndex), y1: yOf(drawing.price), x2: xOf(fromIndex) + 26, y2: yOf(drawing.price) - 16,
              stroke, strokeWidth: 1, strokeDasharray: '3 3',
            }),
            h('text', {
              x: xOf(fromIndex) + 28, y: yOf(drawing.price) - 18, fontSize: 10, fill: stroke, fontWeight: 600,
            }, drawing.text || '—'),
          ])
        }
        return null
      }))
    }

    const PANES = [
      { id: 'macd', label: 'MACD' },
      { id: 'rsi', label: 'RSI' },
      { id: 'kdj', label: 'KDJ' },
      { id: 'cci', label: 'CCI' },
      { id: 'wr', label: 'WR' },
      { id: 'obv', label: 'OBV' },
    ]

    /** The sub-pane's series, vertical domain and reference lines. */
    function paneSpec(pane, indicators) {
      const seriesOf = values => values
      if (!indicators) return null
      if (pane === 'macd') {
        const m = indicators.macd
        return {
          title: 'MACD',
          kind: 'histogram',
          histogram: m.histogram,
          lines: [
            { values: m.dif, color: CHART.ma5 },
            { values: m.dea, color: CHART.ma20 },
          ],
          guides: [0],
          symmetric: true,
        }
      }
      if (pane === 'rsi') return { title: 'RSI14', kind: 'line', lines: [{ values: indicators.rsi, color: CHART.ma10 }], guides: [30, 50, 70], fixed: [0, 100] }
      if (pane === 'kdj') {
        return {
          title: 'KDJ',
          kind: 'line',
          lines: [
            { values: indicators.kdj.k, color: CHART.ma5 },
            { values: indicators.kdj.d, color: CHART.ma20 },
            { values: indicators.kdj.j, color: CHART.ma60 },
          ],
          guides: [20, 50, 80],
          fixed: [-20, 120],
        }
      }
      if (pane === 'cci') return { title: 'CCI20', kind: 'line', lines: [{ values: indicators.cci, color: CHART.ma5 }], guides: [-100, 0, 100], symmetric: true }
      if (pane === 'wr') return { title: 'WR14', kind: 'line', lines: [{ values: indicators.wr, color: CHART.ma20 }], guides: [-80, -50, -20], fixed: [-100, 0] }
      if (pane === 'obv') return { title: 'OBV', kind: 'line', lines: [{ values: indicators.obv, color: CHART.ma60 }], guides: [] }
      return null
    }

    function Chart({ data, forecast, drawings, tool, textLabel, onCommit, showMa, showBoll, pane, view, onView, gridLevels = null, tradeMarks = null }) {
      const wrapRef = useRef(null)
      const width = useWidth(wrapRef)
      const [pointer, setPointer] = useState(null)
      const [drag, setDrag] = useState(null)
      // The committed geometry lives in a ref as well: a fast drag can deliver
      // pointerup before React re-renders, and the state would still be null.
      const dragRef = useRef(null)

      const candles = data?.candles ?? []
      const points = forecast?.points ?? []
      const n = candles.length
      // `view` is a window over the full series; the forecast only appears when
      // the window reaches the newest bar.
      const range = {
        start: Math.max(0, Math.min(n - 1, view?.start ?? 0)),
        end: Math.max(1, Math.min(n, view?.end ?? n)),
      }
      if (range.end <= range.start) range.end = Math.min(n, range.start + 5)
      const visible = candles.slice(range.start, range.end)
      const showsForecast = points.length > 0 && range.end >= n
      const fh = showsForecast ? points.length : 0
      const total = Math.max(1, visible.length + fh)

      const margin = { left: 8, right: 64, top: 10, bottom: 20 }
      const priceH = 300
      const hasPane = Boolean(pane && pane !== 'none')
      const volH = hasPane ? 44 : 54
      const macdH = hasPane ? 66 : 0
      const gap = 14
      const plotW = Math.max(120, width - margin.left - margin.right)
      const volTop = margin.top + priceH + gap
      const macdTop = volTop + volH + (hasPane ? gap : 0)
      const totalH = margin.top + priceH + gap + volH + (hasPane ? gap + macdH : 0) + margin.bottom
      const step = plotW / total
      const bodyW = clamp(step * 0.62, 1.2, 13)

      const geometry = useMemo(() => {
        if (n === 0 || visible.length === 0) return null
        const lows = visible.map(candle => candle.low)
        const highs = visible.map(candle => candle.high)
        if (showsForecast) {
          for (const point of points) {
            if (Number.isFinite(point.lower)) lows.push(point.lower)
            if (Number.isFinite(point.upper)) highs.push(point.upper)
            if (Number.isFinite(point.price)) {
              lows.push(point.price)
              highs.push(point.price)
            }
          }
        }
        let min = Math.min(...lows)
        let max = Math.max(...highs)
        if (!Number.isFinite(min) || !Number.isFinite(max) || min === max) {
          min = (min || 1) * 0.98
          max = (max || 1) * 1.02
        }
        const pad = (max - min) * 0.07
        const top = max + pad
        const bottom = min - pad
        const xOf = index => margin.left + (index - range.start + 0.5) * step
        const yOf = price => margin.top + ((top - price) / (top - bottom)) * priceH
        const priceAt = y => top - ((y - margin.top) / priceH) * (top - bottom)
        const indexAt = x => range.start + Math.round((x - margin.left) / step - 0.5)
        const volMax = Math.max(1, ...visible.map(candle => candle.volume || 0))
        const yVol = volume => volTop + volH - (volume / volMax) * volH * 0.94
        const spec = paneSpec(pane, data?.indicators)
        let paneMin = 0
        let paneMax = 1
        if (spec) {
          if (Array.isArray(spec.fixed)) {
            [paneMin, paneMax] = spec.fixed
          } else {
            const values = []
            for (const line of spec.lines ?? []) {
              for (const value of line.values ?? []) if (Number.isFinite(value)) values.push(value)
            }
            for (const value of spec.histogram ?? []) if (Number.isFinite(value)) values.push(value)
            for (const guide of spec.guides ?? []) values.push(guide)
            if (spec.symmetric) {
              const limit = Math.max(1, ...values.map(value => Math.abs(value)))
              paneMin = -limit
              paneMax = limit
            } else if (values.length > 0) {
              paneMin = Math.min(...values)
              paneMax = Math.max(...values)
            }
          }
          if (paneMax === paneMin) {
            paneMax += 1
            paneMin -= 1
          }
        }
        const paneRange = paneMax - paneMin || 1
        const yMacd = value => macdTop + macdH - 2 - ((value - paneMin) / paneRange) * (macdH - 4)
        const indexOfDate = new Map(candles.map((candle, index) => [candle.date, index]))
        const indexOf = date => (date === undefined || date === null ? null : (indexOfDate.get(date) ?? null))
        return { xOf, yOf, priceAt, indexAt, yVol, yMacd, indexOf, spec, top, bottom }
      }, [candles, visible, points, fh, showsForecast, step, margin.left, margin.top, priceH, volTop, volH, macdTop, macdH, hasPane, pane, data, range.start, range.end])

      const pointerPoint = useCallback((event) => {
        const element = wrapRef.current
        if (!element || !geometry) return null
        const rect = element.getBoundingClientRect()
        const localX = event.clientX - rect.left
        const localY = event.clientY - rect.top
        if (localY > margin.top + priceH + 4) return null
        const rawIndex = geometry.indexAt(localX)
        const index = clamp(rawIndex, range.start, n - 1)
        const price = geometry.priceAt(clamp(localY, margin.top, margin.top + priceH))
        return { index, price, localX, localY }
      }, [geometry, total, range.start, n])

      const indexToDate = (index) => {
        if (index < n) return candles[index]?.date ?? null
        const lastDate = candles[n - 1]?.date
        if (!lastDate) return null
        return shiftBusinessDays(lastDate.slice(0, 10), index - n + 1)
      }

      const onPointerDown = (event) => {
        if (tool === 'none') return
        const point = pointerPoint(event)
        if (!point) return
        try {
          event.currentTarget.setPointerCapture?.(event.pointerId)
        } catch {
          // Capture is an optimisation for dragging outside the chart; a
          // pointer that already ended must not abort the drawing.
        }
        dragRef.current = { from: point, to: point }
        setDrag(dragRef.current)
      }
      const onPointerMove = (event) => {
        const point = pointerPoint(event)
        setPointer(point)
        if (dragRef.current && point) {
          dragRef.current = { from: dragRef.current.from, to: point }
          setDrag(dragRef.current)
        }
      }
      const onPointerUp = () => {
        const committed = dragRef.current
        dragRef.current = null
        setDrag(null)
        if (!committed) return
        const { from, to } = committed
        if (tool === 'none') return
        const fromDate = indexToDate(from.index)
        const toDate = indexToDate(to.index)
        const price = Number(((from.price + to.price) / 2).toFixed(2))
        if (tool === 'horizontal') {
          onCommit({ id: uid(), kind: 'horizontal', price: Number(from.price.toFixed(2)), label: '' })
        } else if (tool === 'text') {
          onCommit({ id: uid(), kind: 'text', fromDate, price: Number(from.price.toFixed(2)), text: textLabel || '备注' })
        } else if (fromDate && toDate) {
          if (tool === 'trend') {
            onCommit({ id: uid(), kind: 'trend', fromDate, fromPrice: Number(from.price.toFixed(2)), toDate, toPrice: Number(to.price.toFixed(2)) })
          } else if (tool === 'rect') {
            onCommit({ id: uid(), kind: 'rect', fromDate, fromPrice: Number(from.price.toFixed(2)), toDate, toPrice: Number(to.price.toFixed(2)) })
          } else if (tool === 'fib') {
            onCommit({ id: uid(), kind: 'fib', fromDate, fromPrice: Number(from.price.toFixed(2)), toDate, toPrice: Number(to.price.toFixed(2)) })
          }
        }
        void price
      }

      const zoomTo = (nextStart, nextEnd) => {
        if (!onView) return
        const minBars = 20
        let start = Math.round(nextStart)
        let end = Math.round(nextEnd)
        if (end - start < minBars) {
          const centre = (start + end) / 2
          start = Math.round(centre - minBars / 2)
          end = start + minBars
        }
        if (start < 0) {
          end -= start
          start = 0
        }
        if (end > n) {
          start -= end - n
          end = n
        }
        start = Math.max(0, start)
        if (end - start >= n) {
          onView(null)
          return
        }
        onView({ start, end })
      }

      const onWheel = (event) => {
        if (!onView || n < 40) return
        event.preventDefault()
        const element = wrapRef.current
        if (!element || !geometry) return
        const rect = element.getBoundingClientRect()
        const anchor = clamp(geometry.indexAt(event.clientX - rect.left), range.start, range.end - 1)
        const span = range.end - range.start
        const factor = event.deltaY > 0 ? 1.25 : 0.8
        const nextSpan = clamp(Math.round(span * factor), 20, n)
        const ratio = (anchor - range.start) / Math.max(1, span)
        const start = anchor - nextSpan * ratio
        zoomTo(start, start + nextSpan)
      }

      const wheelRef = useRef(null)
      wheelRef.current = onWheel
      useEffect(() => {
        const element = wrapRef.current
        if (!element) return undefined
        const handler = (event) => wheelRef.current?.(event)
        element.addEventListener('wheel', handler, { passive: false })
        return () => element.removeEventListener('wheel', handler)
      }, [])

      const panRef = useRef(null)
      const onPointerDownPan = (event) => {
        if (tool !== 'none' || !onView) return
        panRef.current = { x: event.clientX, start: range.start, end: range.end }
      }
      const onPointerMovePan = (event) => {
        const pan = panRef.current
        if (!pan || tool !== 'none' || !geometry) return
        const element = wrapRef.current
        if (!element) return
        const rect = element.getBoundingClientRect()
        const barWidth = (rect.width - margin.left - margin.right) / Math.max(1, pan.end - pan.start)
        const delta = Math.round((event.clientX - pan.x) / Math.max(1, barWidth))
        if (delta !== 0) zoomTo(pan.start - delta, pan.end - delta)
      }
      const onPointerUpPan = () => {
        panRef.current = null
      }

      const handlePointerDown = (event) => {
        if (tool === 'none') onPointerDownPan(event)
        else onPointerDown(event)
      }
      const handlePointerMove = (event) => {
        onPointerMovePan(event)
        onPointerMove(event)
      }
      const handlePointerUp = () => {
        onPointerUpPan()
        onPointerUp()
      }

      if (n === 0 || !geometry) {
        return h('div', { ref: wrapRef, className: 'stockai-empty' }, '—')
      }

      const { xOf, yOf, yVol, yMacd, indexOf, spec } = geometry
      const maSeries = data?.indicators?.ma ?? {}
      const bollSeries = data?.indicators?.boll
      const macdSeries = data?.indicators?.macd

      const priceLines = []
      const lineCount = 5
      for (let i = 0; i <= lineCount; i += 1) {
        const price = geometry.bottom + ((geometry.top - geometry.bottom) * i) / lineCount
        const y = yOf(price)
        priceLines.push(h('g', { key: `grid-${i}` }, [
          h('line', { x1: margin.left, y1: y, x2: margin.left + plotW, y2: y, stroke: CHART.grid, strokeWidth: 1 }),
          h('text', { x: margin.left + plotW + 6, y: y + 3.5, fontSize: 10, fill: CHART.axis }, nf(price, price > 1000 ? 0 : 2)),
        ]))
      }

      const tickCount = width < 560 ? 4 : 6
      const ticks = []
      for (let i = 0; i < tickCount; i += 1) {
        const index = range.start + Math.round((i * (total - 1)) / (tickCount - 1))
        const date = indexToDate(index)
        if (!date) continue
        ticks.push(h('text', {
          key: `tick-${index}`,
          x: xOf(index),
          y: totalH - 6,
          fontSize: 9.5,
          fill: CHART.axis,
          textAnchor: 'middle',
        }, date.length > 7 ? date.slice(5, 10) : date))
      }

      const bollBand = showBoll && bollSeries
        ? (() => {
          const upper = bollSeries.upper
          const lower = bollSeries.lower
          let forward = ''
          let backward = ''
          for (let i = 0; i < n; i += 1) {
            if (Number.isFinite(upper[i]) && Number.isFinite(lower[i])) forward += `${forward ? 'L' : 'M'}${xOf(i).toFixed(1)} ${yOf(upper[i]).toFixed(1)} `
          }
          for (let i = n - 1; i >= 0; i -= 1) {
            if (Number.isFinite(upper[i]) && Number.isFinite(lower[i])) backward += `L${xOf(i).toFixed(1)} ${yOf(lower[i]).toFixed(1)} `
          }
          return forward && backward ? `${forward}${backward}Z` : ''
        })()
        : ''

      const forecastBand = fh > 0 && n > 0
        ? (() => {
          let forward = `M${xOf(n - 1).toFixed(1)} ${yOf(candles[n - 1].close).toFixed(1)} `
          let backward = ''
          points.forEach((point, offset) => {
            if (Number.isFinite(point.upper)) forward += `L${xOf(n + offset).toFixed(1)} ${yOf(point.upper).toFixed(1)} `
          })
          for (let offset = points.length - 1; offset >= 0; offset -= 1) {
            const value = Number.isFinite(points[offset].lower) ? points[offset].lower : points[offset].price
            if (Number.isFinite(value)) backward += `L${xOf(n + offset).toFixed(1)} ${yOf(value).toFixed(1)} `
          }
          return `${forward}${backward}Z`
        })()
        : ''

      const forecastPath = fh > 0 && n > 0
        ? (() => {
          let path = `M${xOf(n - 1).toFixed(1)} ${yOf(candles[n - 1].close).toFixed(1)} `
          points.forEach((point, offset) => {
            path += `L${xOf(n + offset).toFixed(1)} ${yOf(point.price).toFixed(1)} `
          })
          return path
        })()
        : ''

      const dragPreview = drag && tool !== 'none' ? (() => {
        const a = drag.from
        const b = drag.to
        if (tool === 'horizontal') {
          return h('line', {
            x1: margin.left, y1: yOf(a.price), x2: margin.left + plotW, y2: yOf(a.price),
            stroke: CHART.drawAlt, strokeWidth: 1, strokeDasharray: '4 3',
          })
        }
        if (tool === 'rect') {
          return h('rect', {
            x: xOf(Math.min(a.index, b.index)), y: yOf(Math.max(a.price, b.price)),
            width: Math.max(1, Math.abs(xOf(a.index) - xOf(b.index))),
            height: Math.max(1, Math.abs(yOf(a.price) - yOf(b.price))),
            fill: 'rgba(167,139,250,.12)', stroke: CHART.drawAlt, strokeDasharray: '4 3',
          })
        }
        return h('line', {
          x1: xOf(a.index), y1: yOf(a.price), x2: xOf(b.index), y2: yOf(b.price),
          stroke: CHART.drawAlt, strokeWidth: 1.2, strokeDasharray: '4 3',
        })
      })() : null

      const hoverIndex = pointer ? clamp(pointer.index, range.start, range.end - 1) : null
      const hoverCandle = hoverIndex !== null ? candles[hoverIndex] : null

      return h('div', {
        ref: wrapRef,
        className: 'stockai-chart-wrap',
        style: tool === 'none' ? { cursor: onView ? 'grab' : undefined } : { cursor: 'crosshair' },
      }, [
        h('svg', {
          key: 'svg',
          className: 'stockai-svg',
          viewBox: `0 0 ${width} ${totalH}`,
          height: totalH,
          onPointerDown: handlePointerDown,
          onPointerMove: handlePointerMove,
          onPointerUp: handlePointerUp,
          onPointerLeave: () => { setPointer(null); setDrag(null); panRef.current = null },
          onDoubleClick: () => onView?.(null),
        }, [
          h('g', { key: 'grid' }, priceLines),
          bollBand ? h('path', { key: 'boll-fill', d: bollBand, fill: CHART.bollFill }) : null,
          showBoll && bollSeries ? h('path', {
            key: 'boll-mid', d: seriesPath(bollSeries.middle, xOf, yOf, range),
            fill: 'none', stroke: CHART.boll, strokeWidth: 1, strokeDasharray: '4 3',
          }) : null,
          h('g', { key: 'candles' }, visible.map((candle, offset) => {
            const index = range.start + offset
            const rising = candle.close >= candle.open
            const color = rising ? CHART.up : CHART.down
            const bodyTop = yOf(Math.max(candle.open, candle.close))
            const bodyBottom = yOf(Math.min(candle.open, candle.close))
            return h('g', { key: `c-${index}` }, [
              h('line', {
                x1: xOf(index), y1: yOf(candle.high), x2: xOf(index), y2: yOf(candle.low),
                stroke: color, strokeWidth: 1,
              }),
              h('rect', {
                x: xOf(index) - bodyW / 2,
                y: bodyTop,
                width: bodyW,
                height: Math.max(1, bodyBottom - bodyTop),
                fill: rising ? color : color,
                opacity: rising ? 0.95 : 0.95,
              }),
            ])
          })),
          showMa ? h('g', { key: 'ma' }, [5, 10, 20, 60].map((period) => {
            const series = maSeries[`ma${period}`]
            if (!series) return null
            return h('path', {
              key: `ma-${period}`,
              d: seriesPath(series, xOf, yOf, range),
              fill: 'none',
              stroke: CHART[`ma${period}`],
              strokeWidth: period === 20 ? 1.6 : 1.1,
              opacity: 0.95,
            })
          })) : null,
          h('g', { key: 'vol' }, [
            h('line', { x1: margin.left, y1: volTop + volH, x2: margin.left + plotW, y2: volTop + volH, stroke: CHART.grid, strokeWidth: 1 }),
            ...visible.map((candle, offset) => {
              const index = range.start + offset
              const rising = candle.close >= candle.open
              const y = yVol(candle.volume || 0)
              return h('rect', {
                key: `v-${index}`,
                x: xOf(index) - bodyW / 2,
                y,
                width: bodyW,
                height: Math.max(0.6, volTop + volH - y),
                fill: rising ? CHART.up : CHART.down,
                opacity: 0.55,
              })
            }),
            h('text', { x: margin.left + 2, y: volTop + 9, fontSize: 9, fill: CHART.axis }, 'VOL'),
          ]),
          hasPane && spec ? h('g', { key: 'pane' }, [
            ...(spec.guides ?? []).map(guide => h('line', {
              key: `g-${guide}`,
              x1: margin.left, y1: yMacd(guide), x2: margin.left + plotW, y2: yMacd(guide),
              stroke: CHART.grid, strokeWidth: 1, strokeDasharray: guide === 0 || guide === 50 ? undefined : '3 3',
            })),
            ...(spec.kind === 'histogram'
              ? (spec.histogram ?? []).slice(range.start, range.end).map((value, offset) => {
                const index = range.start + offset
                if (!Number.isFinite(value)) return null
                const y = yMacd(value)
                const zero = yMacd(0)
                return h('rect', {
                  key: `p-${index}`,
                  x: xOf(index) - bodyW / 2,
                  y: Math.min(y, zero),
                  width: bodyW,
                  height: Math.max(0.6, Math.abs(zero - y)),
                  fill: value >= 0 ? CHART.up : CHART.down,
                  opacity: 0.6,
                })
              })
              : []),
            ...(spec.lines ?? []).map((line, lineIndex) => h('path', {
              key: `l-${lineIndex}`,
              d: seriesPath(line.values, xOf, yMacd, range),
              fill: 'none',
              stroke: line.color,
              strokeWidth: 1.1,
            })),
            h('text', { x: margin.left + 2, y: macdTop + 9, fontSize: 9, fill: CHART.axis }, spec.title),
            ...(spec.guides ?? []).map(guide => h('text', {
              key: `gt-${guide}`,
              x: margin.left + plotW + 6,
              y: yMacd(guide) + 3.5,
              fontSize: 8.5,
              fill: CHART.axis,
            }, String(guide))),
          ]) : null,
          gridLevels && gridLevels.length > 0 ? h('g', { key: 'grid-levels' }, gridLevels.map((level, index) => h('g', { key: `gl-${index}` }, [
            h('line', {
              x1: margin.left, y1: yOf(level), x2: margin.left + plotW, y2: yOf(level),
              stroke: 'rgba(56,189,248,.45)', strokeWidth: 1, strokeDasharray: '2 4',
            }),
            h('text', {
              x: margin.left + plotW - 4, y: yOf(level) - 2, fontSize: 8.5,
              fill: 'rgba(56,189,248,.95)', textAnchor: 'end',
            }, nf(level, 2)),
          ]))) : null,
          tradeMarks && tradeMarks.length > 0 ? h('g', { key: 'trade-marks' }, tradeMarks.map((mark, index) => {
            const markIndex = geometry.indexOf(mark.date)
            if (markIndex === null || markIndex < range.start || markIndex >= range.end) return null
            const x = xOf(markIndex)
            const y = yOf(mark.price)
            const buy = mark.side === 'buy'
            return h('path', {
              key: `tm-${index}`,
              d: buy
                ? `M${x - 4} ${y + 9} L${x + 4} ${y + 9} L${x} ${y + 2} Z`
                : `M${x - 4} ${y - 9} L${x + 4} ${y - 9} L${x} ${y - 2} Z`,
              fill: buy ? CHART.up : CHART.down,
              opacity: 0.9,
            })
          })) : null,
          fh > 0 && showsForecast ? h('g', { key: 'forecast' }, [
            h('line', {
              x1: xOf(n - 1) + step / 2, y1: margin.top, x2: xOf(n - 1) + step / 2, y2: volTop + volH,
              stroke: CHART.forecast, strokeWidth: 1, strokeDasharray: '3 4', opacity: 0.55,
            }),
            h('text', {
              x: Math.max(margin.left + 4, xOf(n - 1) - 62), y: margin.top + 11, fontSize: 9,
              fill: CHART.forecast, opacity: 0.9,
            }, 'AI forecast'),
            h('path', { d: forecastBand, fill: CHART.forecastBand }),
            h('path', {
              d: forecastPath, fill: 'none', stroke: CHART.forecast, strokeWidth: 1.8, strokeDasharray: '6 4',
            }),
            ...points.map((point, offset) => h('circle', {
              key: `f-${offset}`, cx: xOf(n + offset), cy: yOf(point.price), r: 1.8, fill: CHART.forecast,
            })),
          ]) : null,
          h('g', { key: 'drawings' }, h(DrawingMarks, { drawings, indexOf, xOf, yOf, lastIndex: Math.max(0, n - 1) })),
          dragPreview,
          pointer && hoverCandle ? h('g', { key: 'cross' }, [
            h('line', {
              x1: xOf(hoverIndex), y1: margin.top, x2: xOf(hoverIndex), y2: volTop + volH,
              stroke: CHART.cross, strokeWidth: 1, strokeDasharray: '3 3',
            }),
            h('line', {
              x1: margin.left, y1: yOf(pointer.price), x2: margin.left + plotW, y2: yOf(pointer.price),
              stroke: CHART.cross, strokeWidth: 1, strokeDasharray: '3 3',
            }),
            h('text', {
              x: margin.left + plotW + 6, y: yOf(pointer.price) + 3.5, fontSize: 10,
              fill: CHART.axis, fontWeight: 600,
            }, nf(pointer.price, 2)),
          ]) : null,
          h('g', { key: 'ticks' }, ticks),
        ]),
        pointer && hoverCandle ? h('div', {
          className: 'stockai-tip',
          style: {
            left: clamp(pointer.localX + 14, 8, Math.max(8, width - 168)),
            top: clamp(pointer.localY - 10, 8, Math.max(8, totalH - 110)),
          },
        }, [
          h('div', { key: 'd', className: 'stockai-tip-row' }, [h('b', null, hoverCandle.date)]),
          h('div', { key: 'o', className: 'stockai-tip-row' }, [h('span', null, '开'), h('span', null, nf(hoverCandle.open))]),
          h('div', { key: 'h', className: 'stockai-tip-row' }, [h('span', null, '高'), h('span', null, nf(hoverCandle.high))]),
          h('div', { key: 'l', className: 'stockai-tip-row' }, [h('span', null, '低'), h('span', null, nf(hoverCandle.low))]),
          h('div', { key: 'c', className: 'stockai-tip-row' }, [
            h('span', null, '收'),
            h('span', { className: hoverCandle.close >= hoverCandle.open ? 'stockai-up' : 'stockai-down' }, nf(hoverCandle.close)),
          ]),
          h('div', { key: 'v', className: 'stockai-tip-row' }, [h('span', null, '量'), h('span', null, bigText(hoverCandle.volume))]),
        ]) : null,
      ])
    }

    // ------------------------------------------------------------------ panels
    /** Small forecast chart: recent closes, the predicted path and its band. */
    function ForecastSpark({ candles = [], forecast, width = 300, height = 96 }) {
      const points = forecast?.points ?? []
      const recent = candles.slice(-40)
      if (points.length === 0) return null
      const values = [
        ...recent.map(candle => candle.close),
        ...points.map(point => point.price),
        ...points.map(point => point.upper),
        ...points.map(point => point.lower),
      ].filter(value => Number.isFinite(value))
      if (values.length === 0) return null
      const min = Math.min(...values)
      const max = Math.max(...values)
      const span = max - min || 1
      const total = recent.length + points.length
      const x = index => 4 + (index / Math.max(1, total - 1)) * (width - 8)
      const y = value => height - 10 - ((value - min) / span) * (height - 20)
      const historyPath = recent.map((candle, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)} ${y(candle.close).toFixed(1)}`).join(' ')
      const offset = Math.max(0, recent.length - 1)
      const medianPath = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${x(offset + index).toFixed(1)} ${y(point.price).toFixed(1)}`).join(' ')
      const upper = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${x(offset + index).toFixed(1)} ${y(point.upper).toFixed(1)}`).join(' ')
      const lower = [...points].reverse().map((point, index) => `L${x(offset + points.length - 1 - index).toFixed(1)} ${y(point.lower).toFixed(1)}`).join(' ')
      const band = `${upper} ${lower} Z`
      return h('svg', {
        width: '100%', viewBox: `0 0 ${width} ${height}`, style: { display: 'block', marginTop: 6 },
        role: 'img', 'aria-label': 'forecast path',
      }, [
        h('line', {
          key: 'ref', x1: 4, y1: y(recent.at(-1)?.close ?? points[0].price), x2: width - 4,
          y2: y(recent.at(-1)?.close ?? points[0].price), stroke: CHART.grid, strokeDasharray: '3 3',
        }),
        h('line', {
          key: 'div', x1: x(offset), y1: 4, x2: x(offset), y2: height - 4, stroke: CHART.forecast, opacity: 0.35,
        }),
        h('path', { key: 'band', d: band, fill: CHART.forecastBand }),
        h('path', { key: 'hist', d: historyPath, fill: 'none', stroke: 'var(--dsw-alias-label-secondary,#9ca3af)', strokeWidth: 1.2 }),
        h('path', { key: 'median', d: medianPath, fill: 'none', stroke: CHART.forecast, strokeWidth: 1.6, strokeDasharray: '5 3' }),
        h('text', { key: 'max', x: width - 2, y: 10, fontSize: 8, textAnchor: 'end', fill: 'var(--dsw-alias-label-tertiary,#9ca3af)' }, Number(max.toFixed(2))),
        h('text', { key: 'min', x: width - 2, y: height - 2, fontSize: 8, textAnchor: 'end', fill: 'var(--dsw-alias-label-tertiary,#9ca3af)' }, Number(min.toFixed(2))),
        h('circle', { key: 'end', cx: x(total - 1), cy: y(points.at(-1).price), r: 2.4, fill: CHART.forecast }),
      ])
    }

    function BiasBadge({ analysis }) {
      const bias = analysis?.bias ?? '中性'
      const color = bias === '看多' ? '#e5484d' : bias === '看空' ? '#2e9e6b' : null
      return h('span', {
        className: 'stockai-badge',
        style: color
          ? { color, background: `${color}1a`, border: `1px solid ${color}55` }
          : { color: 'var(--dsw-alias-label-secondary,#4b5563)', background: 'var(--dsw-alias-bg-layer-2,rgba(0,0,0,.04))' },
      }, bias)
    }

    function WeightBar({ value }) {
      return h('span', { className: 'stockai-weight', title: `weight ${value}/5` }, [1, 2, 3, 4, 5].map(index => h('i', {
        key: index, 'data-on': index <= value ? 'true' : 'false',
      })))
    }

    function InsightPanel({ analysis, state, forecast, candles = [], onOpenSettings, t }) {
      if (state.status === 'idle') {
        return h('div', { className: 'stockai-empty' }, t('idleHint'))
      }
      if (state.status === 'error') {
        return h('div', { className: 'stockai-card-pad' }, [
          h('div', { key: 'e', className: 'stockai-error' }, `${t('errorPrefix')}：${state.error}`),
          state.error && /API Key|Key/.test(state.error)
            ? h('button', { key: 'b', className: 'stockai-btn', style: { marginTop: 8 }, onClick: onOpenSettings }, t('keyMissingAction'))
            : null,
        ])
      }
      if (!analysis) {
        return h('div', { className: 'stockai-card-pad' }, h('div', { className: 'stockai-stage' }, [
          h('span', { key: 's', className: 'stockai-spinner' }),
          h('span', { key: 'm' }, state.stage || t('analyzing')),
        ]))
      }
      const last = forecast?.points?.at(-1)
      const anchorClose = candles.at(-1)?.close ?? null
      const deltaTo = (value) => {
        if (!anchorClose || !Number.isFinite(value)) return ''
        const change = (value / anchorClose - 1) * 100
        return `${change > 0 ? '+' : ''}${change.toFixed(1)}%`
      }
      return h('div', null, [
        h('div', { key: 'head', className: 'stockai-card-pad', style: { display: 'flex', gap: 12, alignItems: 'center' } }, [
          h(BiasBadge, { key: 'b', analysis }),
          h('div', { key: 'conf', style: { flex: 1, minWidth: 0 } }, [
            h('div', { key: 'l', className: 'stockai-small', style: { display: 'flex', justifyContent: 'space-between' } }, [
              h('span', { key: 'a' }, t('confidence')),
              h('span', { key: 'b' }, `${analysis.confidence}%`),
            ]),
            h('div', { key: 'p', className: 'stockai-progress', style: { marginTop: 4 } }, h('i', { style: { width: `${analysis.confidence}%` } })),
          ]),
        ]),
        analysis.quant && analysis.quant.methods?.length
          ? h('div', { key: 'quant', className: 'stockai-card-pad', style: { paddingTop: 0 } }, [
            h('div', { key: 'h', className: 'stockai-card-title' }, t('quantTitle')),
            h('div', { key: 'meta', className: 'stockai-small', style: { marginBottom: 6 } }, [
              `${t('quantScore')} ${analysis.quant.score > 0 ? '+' : ''}${analysis.quant.score.toFixed(2)}`,
              `　${t('quantAgree')} ${Math.round((analysis.quant.agreement ?? 0) * 100)}%`,
              analysis.quant.conflict ? `　⚠ ${t('quantConflict')}` : '',
            ].join('')),
            ...analysis.quant.methods.map(method => h('div', { key: method.id, className: 'stockai-method' }, [
              h('span', { key: 'l', className: 'stockai-method-label', title: method.detail }, method.label),
              h('span', {
                key: 's',
                className: `stockai-method-score ${method.score > 0.15 ? 'stockai-up' : method.score < -0.15 ? 'stockai-down' : 'stockai-flat'}`,
              }, method.score.toFixed(2)),
              h('span', { key: 'b', className: 'stockai-method-bar' }, h('i', {
                'data-sign': method.score >= 0 ? 'pos' : 'neg',
                style: { width: `${Math.min(50, Math.abs(method.score) * 50)}%` },
              })),
              h('span', { key: 'w', className: 'stockai-method-weight', title: `${t('weightShort')} ${Math.round(method.weight * 100)}%` }, `${Math.round(method.weight * 100)}%`),
            ])),
            analysis.modelView
              ? h('div', { key: 'mv', className: 'stockai-small', style: { marginTop: 4 } },
                `${t('modelView')}：${analysis.modelView.bias}${analysis.modelView.confidence === null ? '' : ` · ${analysis.modelView.confidence}%`}（作为其中一项输入，权重 ${Math.round((analysis.quant.methods.find(m => m.id === 'model')?.weight ?? 0) * 100)}%）`)
              : null,
          ])
          : null,
        analysis.summary ? h('div', { key: 'sum', className: 'stockai-card-pad', style: { paddingTop: 0 } }, [
          h('div', { key: 't', className: 'stockai-card-title' }, t('summary')),
          h('div', { key: 'c', style: { marginTop: 4, fontSize: 12.5 } }, analysis.summary),
          h('div', { key: 'd', className: 'stockai-small', style: { marginTop: 6 } }, analysis.disclaimer || t('disclaimer')),
        ]) : null,
        h('div', { key: 'div1', className: 'stockai-divider' }),
        h('div', { key: 'trend', className: 'stockai-card-pad', style: { paddingTop: 0 } }, [
          h('div', { key: 't', className: 'stockai-card-title', style: { marginBottom: 6 } }, t('trend')),
          h('div', { key: 'g', style: { display: 'flex', flexDirection: 'column', gap: 6 } }, [
            [t('trendShort'), analysis.trend?.short],
            [t('trendMedium'), analysis.trend?.medium],
            [t('trendLong'), analysis.trend?.long],
          ].map(([label, text]) => h('div', { key: label, style: { display: 'flex', gap: 8, fontSize: 12 } }, [
            h('span', { key: 'l', className: 'stockai-chip' }, label),
            h('span', { key: 'v', style: { color: 'var(--dsw-alias-label-secondary,#4b5563)' } }, text || '—'),
          ]))),
        ]),
        analysis.reasons?.length ? h('div', { key: 'div2', className: 'stockai-divider' }) : null,
        analysis.reasons?.length ? h('div', { key: 'reasons', className: 'stockai-card-pad', style: { paddingTop: 0 } }, [
          h('div', { key: 't', className: 'stockai-card-title', style: { marginBottom: 2 } }, t('reasons')),
          ...analysis.reasons.map((reason, index) => h('div', { key: `r-${index}`, className: 'stockai-reason' }, [
            h('div', { key: 'h', className: 'stockai-reason-title' }, [
              h('span', { key: 'c', className: 'stockai-chip', style: { height: 18, fontSize: 10 } }, reason.category),
              h('span', { key: 't' }, reason.title),
              h(WeightBar, { key: 'w', value: reason.weight }),
            ]),
            h('div', { key: 'd', className: 'stockai-reason-detail' }, reason.detail),
          ])),
        ]) : null,
        h('div', { key: 'div3', className: 'stockai-divider' }),
        h('div', { key: 'levels', className: 'stockai-card-pad', style: { paddingTop: 0 } }, [
          h('div', { key: 't', className: 'stockai-card-title', style: { marginBottom: 6 } }, t('keyLevels')),
          h('div', { key: 'g', className: 'stockai-kv' }, [
            h('div', { key: 's', className: 'stockai-kv-item' }, [
              h('div', { key: 'k', className: 'stockai-kv-key' }, `↓ ${t('support')}`),
              h('div', { key: 'v', className: 'stockai-kv-value' }, (analysis.keyLevels?.support ?? []).join(' / ') || '—'),
            ]),
            h('div', { key: 'r', className: 'stockai-kv-item' }, [
              h('div', { key: 'k', className: 'stockai-kv-key' }, `↑ ${t('resistance')}`),
              h('div', { key: 'v', className: 'stockai-kv-value' }, (analysis.keyLevels?.resistance ?? []).join(' / ') || '—'),
            ]),
            h('div', { key: 'st', className: 'stockai-kv-item' }, [
              h('div', { key: 'k', className: 'stockai-kv-key' }, t('stopLoss')),
              h('div', { key: 'v', className: 'stockai-kv-value' }, nf(analysis.keyLevels?.stop)),
            ]),
            h('div', { key: 'tg', className: 'stockai-kv-item' }, [
              h('div', { key: 'k', className: 'stockai-kv-key' }, t('target')),
              h('div', { key: 'v', className: 'stockai-kv-value' }, nf(analysis.keyLevels?.target)),
            ]),
          ]),
        ]),
        h('div', { key: 'div4', className: 'stockai-divider' }),
        h('div', { key: 'forecast', className: 'stockai-card-pad', style: { paddingTop: 0 } }, [
          h('div', { key: 't', className: 'stockai-card-title' }, t('forecast')),
          h('div', { key: 'n', className: 'stockai-small', style: { marginBottom: 6 } }, t('forecastNote')),
          last
            ? h('div', { key: 'g' }, [
              h('div', { key: 'when', className: 'stockai-small', style: { marginBottom: 5 } }, `${forecast.points.length} ${t('forecastAfter')}`),
              h('div', { key: 'tiles', className: 'stockai-kv' }, [
                ['forecastMedian', last.price, null],
                ['forecastUpper', last.upper, 'stockai-up'],
                ['forecastLower', last.lower, 'stockai-down'],
              ].map(([label, value, cls]) => h('div', { key: label, className: 'stockai-kv-item' }, [
                h('div', { key: 'k', className: 'stockai-kv-key' }, t(label)),
                h('div', { key: 'v', className: `stockai-kv-value ${cls ?? ''}` }, nf(value)),
                h('div', { key: 'd', className: 'stockai-small' }, deltaTo(value)),
              ]))),
            ])
            : h('div', { key: 'e', className: 'stockai-small' }, t('noForecast')),
          h(ForecastSpark, { key: 'spark', candles, forecast }),
          analysis.forecast?.scenario ? h('div', { key: 's', className: 'stockai-small', style: { marginTop: 6 } }, analysis.forecast.scenario) : null,
        ]),
        analysis.risks?.length ? h('div', { key: 'div5', className: 'stockai-divider' }) : null,
        analysis.risks?.length ? h('div', { key: 'risks', className: 'stockai-card-pad', style: { paddingTop: 0 } }, [
          h('div', { key: 't', className: 'stockai-card-title', style: { marginBottom: 4 } }, t('risks')),
          ...analysis.risks.map((risk, index) => h('div', {
            key: `k-${index}`, style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary,#4b5563)', marginTop: 3 },
          }, `· ${risk}`)),
        ]) : null,
        analysis.actions?.length ? h('div', { key: 'actions', className: 'stockai-card-pad', style: { paddingTop: 0 } }, [
          h('div', { key: 't', className: 'stockai-card-title', style: { marginBottom: 4 } }, t('actions')),
          ...analysis.actions.map((action, index) => h('div', {
            key: `a-${index}`, style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary,#4b5563)', marginTop: 3 },
          }, `${index + 1}. ${action}`)),
        ]) : null,
        h('div', { key: 'disc', className: 'stockai-note', style: { margin: '0 12px 12px' } }, analysis.disclaimer || t('disclaimer')),
      ])
    }

    function ReasoningPanel({ state, hint }) {
      const ref = useRef(null)
      useEffect(() => {
        const element = ref.current
        if (!element) return
        element.scrollTop = element.scrollHeight
      }, [state.reasoning])
      if (!state.reasoning) {
        return h('div', { className: 'stockai-empty' }, state.status === 'running' ? (state.stage || '…') : (hint || '—'))
      }
      return h('div', { ref, className: 'stockai-reasoning' }, state.reasoning)
    }

    function FinancialsTable({ financials }) {
      const reports = financials?.reports ?? []
      if (reports.length === 0) return h('div', { className: 'stockai-empty' }, '—')
      const columns = Array.from(new Set(reports.flatMap(report => Object.keys(report).filter(key => key !== 'date')))).slice(0, 8)
      return h('div', { style: { overflow: 'auto', maxHeight: 320 } }, h('table', { className: 'stockai-table' }, [
        h('thead', { key: 'h' }, h('tr', null, [
          h('th', { key: 'date' }, '报告期'),
          ...columns.map(column => h('th', { key: column }, column)),
        ])),
        h('tbody', { key: 'b' }, reports.map((report, index) => h('tr', { key: index }, [
          h('td', { key: 'd' }, report.date),
          ...columns.map(column => h('td', { key: column, className: 'stockai-mono' }, report[column] === null || report[column] === undefined ? '—' : nf(report[column], 2))),
        ]))),
      ]))
    }

    function NewsList({ news }) {
      const items = news?.items ?? []
      if (items.length === 0) return h('div', { className: 'stockai-empty' }, news?.notes?.[0] ?? '—')
      return h('div', { className: 'stockai-news' }, items.map((item, index) => h('div', { key: index, className: 'stockai-news-item' }, [
        h('div', { key: 't', className: 'stockai-news-title' }, item.url
          ? h('a', { href: item.url, target: '_blank', rel: 'noreferrer', style: { color: 'inherit', textDecoration: 'none' } }, item.title)
          : item.title),
        h('div', { key: 'm', className: 'stockai-news-meta' }, [
          h('span', { key: 'd' }, item.publishedAt || ''),
          h('span', { key: 's' }, item.source || ''),
        ]),
        item.summary ? h('div', { key: 'x', className: 'stockai-news-summary' }, item.summary) : null,
      ])))
    }

    function IndicatorsPanel({ indicators, levels }) {
      const latest = indicators?.latest
      if (!latest) return h('div', { className: 'stockai-empty' }, '—')
      const rows = [
        ['MA5', nf(latest.ma.ma5)], ['MA10', nf(latest.ma.ma10)], ['MA20', nf(latest.ma.ma20)], ['MA60', nf(latest.ma.ma60)],
        ['MACD dif', nf(latest.macd.dif, 3)], ['MACD dea', nf(latest.macd.dea, 3)], ['MACD hist', nf(latest.macd.histogram, 3)],
        ['RSI14', nf(latest.rsi)], ['BOLL up', nf(latest.boll.upper)], ['BOLL mid', nf(latest.boll.middle)], ['BOLL low', nf(latest.boll.lower)],
        ['KDJ K', nf(latest.kdj.k)], ['KDJ D', nf(latest.kdj.d)], ['KDJ J', nf(latest.kdj.j)],
        ['ATR14', nf(latest.atr)], ['VOL', bigText(latest.volume)], ['VOL MA5', bigText(latest.volumeMa5)],
      ]
      return h('div', { style: { padding: 12, display: 'flex', flexDirection: 'column', gap: 10 } }, [
        h('div', { key: 'g', className: 'stockai-kv' }, rows.map(([key, value]) => h('div', { key, className: 'stockai-kv-item' }, [
          h('div', { key: 'k', className: 'stockai-kv-key' }, key),
          h('div', { key: 'v', className: 'stockai-kv-value stockai-mono' }, value),
        ]))),
        h('div', { key: 'l', className: 'stockai-note' }, `支撑 ${levels?.support?.join(' / ') || '—'}　阻力 ${levels?.resistance?.join(' / ') || '—'}`),
      ])
    }

    // ------------------------------------------------------------------ settings
    function SettingsDialog({ initial, onClose, onSaved, t }) {
      const [form, setForm] = useState(() => ({
        dataSource: initial?.dataSource ?? 'akshare',
        pythonPath: initial?.pythonPath ?? '',
        aksharePath: initial?.aksharePath ?? '',
        baostockPath: initial?.baostockPath ?? '',
        demoFallback: initial?.demoFallback !== false,
        baseUrl: initial?.llm?.baseUrl ?? '',
        model: initial?.llm?.model ?? '',
        temperature: initial?.llm?.temperature ?? 0.3,
        maxTokens: initial?.llm?.maxTokens ?? 2600,
        horizon: initial?.analysis?.horizon ?? 20,
        bars: initial?.analysis?.bars ?? 240,
        includeNews: initial?.analysis?.includeNews !== false,
        apiKey: '',
        custom: {
          name: initial?.custom?.name ?? '',
          url: initial?.custom?.url ?? '',
          method: initial?.custom?.method ?? 'GET',
          headers: initial?.custom?.headers ?? '',
          token: '',
          tokenHeader: initial?.custom?.tokenHeader ?? 'Authorization',
          tokenPrefix: initial?.custom?.tokenPrefix ?? 'Bearer ',
          timeoutMs: initial?.custom?.timeoutMs ?? 15000,
          tls: {
            certFile: initial?.custom?.tls?.certFile ?? '',
            keyFile: initial?.custom?.tls?.keyFile ?? '',
            caFile: initial?.custom?.tls?.caFile ?? '',
            rejectUnauthorized: initial?.custom?.tls?.rejectUnauthorized !== false,
          },
          mapping: {
            listPath: initial?.custom?.mapping?.listPath ?? 'data',
            date: initial?.custom?.mapping?.date ?? 'date',
            open: initial?.custom?.mapping?.open ?? 'open',
            high: initial?.custom?.mapping?.high ?? 'high',
            low: initial?.custom?.mapping?.low ?? 'low',
            close: initial?.custom?.mapping?.close ?? 'close',
            volume: initial?.custom?.mapping?.volume ?? 'volume',
          },
        },
      }))
      const [status, setStatus] = useState({ busy: false, message: '', error: '', kind: '' })
      const update = (key, value) => setForm(current => ({ ...current, [key]: value }))
      const updateCustom = (key, value) => setForm(current => ({
        ...current,
        custom: { ...current.custom, [key]: value },
      }))
      const updateTls = (key, value) => setForm(current => ({
        ...current,
        custom: { ...current.custom, tls: { ...current.custom.tls, [key]: value } },
      }))
      const updateMapping = (key, value) => setForm(current => ({
        ...current,
        custom: { ...current.custom, mapping: { ...current.custom.mapping, [key]: value } },
      }))

      const save = async () => {
        setStatus({ busy: true, message: t('saving'), error: '', kind: 'save' })
        try {
          const patch = {
            dataSource: form.dataSource,
            pythonPath: form.pythonPath,
            aksharePath: form.aksharePath,
            baostockPath: form.baostockPath,
            demoFallback: form.demoFallback,
            llm: {
              baseUrl: form.baseUrl,
              model: form.model,
              temperature: Number(form.temperature),
              maxTokens: Number(form.maxTokens),
            },
            analysis: {
              horizon: Number(form.horizon),
              bars: Number(form.bars),
              includeNews: form.includeNews,
            },
            custom: {
              ...form.custom,
              timeoutMs: Number(form.custom.timeoutMs) || 15000,
              tls: { ...form.custom.tls },
              mapping: { ...form.custom.mapping },
            },
          }
          if (form.apiKey.trim()) patch.llm.apiKey = form.apiKey.trim()
          if (form.custom.token.trim()) patch.custom.token = form.custom.token.trim()
          else delete patch.custom.token
          const result = await request('/settings', { method: 'POST', body: patch })
          onSaved(result.settings)
          setStatus({ busy: false, message: t('saved'), error: '', kind: 'save' })
          setTimeout(() => onClose(), 400)
        } catch (error) {
          setStatus({ busy: false, message: '', error: error.message, kind: 'save' })
        }
      }

      const test = async (target) => {
        setStatus({ busy: true, message: '', error: '', kind: target })
        try {
          if (form.apiKey.trim()) {
            await request('/settings', { method: 'POST', body: { llm: { apiKey: form.apiKey.trim() } } })
          }
          const result = await request('/settings/test', { method: 'POST', body: { target } })
          if (result.ok) {
            const label = target === 'python'
              ? `AKShare ${result.python?.ok ? result.python.version ?? '' : '未就绪'} / BaoStock ${result.baostock?.ok ? result.baostock.version ?? '' : '未就绪'}`
              : target === 'custom'
                ? `${t('customProbeOk')} ${result.custom?.count ?? 0} 根（${result.custom?.first?.date ?? '—'} ~ ${result.custom?.last?.date ?? '—'}）`
                : `${result.llm?.model ?? ''} ${result.llm?.text ?? ''}`
            setStatus({ busy: false, message: `${t('testOk')}：${label}`, error: '', kind: target })
          } else {
            const reason = target === 'custom'
              ? result.custom?.error ?? result.error ?? ''
              : result.python?.error ?? result.error ?? ''
            const title = target === 'custom' ? t('customProbeFail') : t('testFail')
            setStatus({ busy: false, message: '', error: `${title}：${reason}`, kind: target })
          }
        } catch (error) {
          setStatus({ busy: false, message: '', error: `${t('testFail')}：${error.message}`, kind: target })
        }
      }

      const fieldRow = (label, control, hint) => h('div', { key: label, className: 'stockai-form-row' }, [
        h('span', { key: 'l', className: 'stockai-label' }, label),
        control,
        hint ? h('span', { key: 'h', className: 'stockai-hint' }, hint) : null,
      ])

      return h('div', { className: 'stockai-overlay', onPointerDown: (event) => { if (event.target === event.currentTarget) onClose() } }, h('div', {
        className: 'stockai-dialog', role: 'dialog', 'aria-modal': 'true',
      }, [
        h('div', { key: 'h', className: 'stockai-dialog-head' }, [
          h('div', { key: 't' }, [
            h('div', { key: 'a', style: { fontWeight: 600 } }, t('settingsTitle')),
            h('div', { key: 'b', className: 'stockai-small' }, t('settingsHint')),
          ]),
          h('button', { key: 'x', className: 'stockai-btn stockai-btn-ghost', onClick: onClose }, '✕'),
        ]),
        h('div', { key: 'b', className: 'stockai-dialog-body' }, [
          fieldRow(t('dataSourceLabel'), h('select', {
            key: 'ds', className: 'stockai-select', value: form.dataSource,
            onChange: event => update('dataSource', event.target.value),
          }, [
            h('option', { key: 'a', value: 'akshare' }, t('dataSourceAkshare')),
            h('option', { key: 'h', value: 'http' }, t('dataSourceHttp')),
            h('option', { key: 'b', value: 'baostock' }, t('dataSourceBaostock')),
            h('option', { key: 'd', value: 'demo' }, t('dataSourceDemo')),
            h('option', { key: 'c', value: 'custom' }, t('dataSourceCustom')),
          ])),
          fieldRow(t('pythonPath'), h('input', {
            key: 'py', className: 'stockai-input', value: form.pythonPath, placeholder: 'D:\\Python312\\python.exe', title: form.pythonPath,
            onChange: event => update('pythonPath', event.target.value),
          }), t('pythonPathHint')),
          fieldRow(t('aksharePath'), h('input', {
            key: 'ak', className: 'stockai-input', value: form.aksharePath, placeholder: 'D:\\pylibs', title: form.aksharePath,
            onChange: event => update('aksharePath', event.target.value),
          }), t('aksharePathHint')),
          fieldRow(t('baostockPath'), h('input', {
            key: 'bk', className: 'stockai-input', value: form.baostockPath, placeholder: t('baostockPathHint'), title: form.baostockPath,
            onChange: event => update('baostockPath', event.target.value),
          }), t('baostockPathHint')),
          fieldRow(t('baseUrl'), h('input', {
            key: 'bu', className: 'stockai-input', value: form.baseUrl, placeholder: 'https://api.deepseek.com',
            onChange: event => update('baseUrl', event.target.value),
          })),
          fieldRow(t('apiKey'), h('input', {
            key: 'key', className: 'stockai-input', type: 'password', value: form.apiKey,
            placeholder: initial?.credentials?.hasKey ? initial.credentials.masked : 'sk-…',
            onChange: event => update('apiKey', event.target.value),
          }), t('apiKeyHint')),
          fieldRow(t('model'), h('input', {
            key: 'm', className: 'stockai-input', value: form.model, placeholder: 'deepseek-chat',
            onChange: event => update('model', event.target.value),
          })),
          fieldRow(t('temperature'), h('input', {
            key: 't', className: 'stockai-input', type: 'number', step: '0.1', min: '0', max: '2',
            value: form.temperature, onChange: event => update('temperature', event.target.value),
          })),
          fieldRow(t('maxTokens'), h('input', {
            key: 'm', className: 'stockai-input', type: 'number', step: '100', min: '256',
            value: form.maxTokens, onChange: event => update('maxTokens', event.target.value),
          })),
          fieldRow(t('horizon'), h('input', {
            key: 'h', className: 'stockai-input', type: 'number', step: '1', min: '3', max: '120',
            value: form.horizon, onChange: event => update('horizon', event.target.value),
          }), t('horizonHint')),
          fieldRow(t('bars'), h('input', {
            key: 'b', className: 'stockai-input', type: 'number', step: '10', min: '60', max: '1000',
            value: form.bars, onChange: event => update('bars', event.target.value),
          }), t('barsHint')),
          h('label', { key: 'sw1', className: 'stockai-switch' }, [
            h('input', { key: 'i', type: 'checkbox', checked: form.includeNews, onChange: event => update('includeNews', event.target.checked) }),
            h('span', { key: 's' }, t('includeNews')),
          ]),
          h('label', { key: 'sw2', className: 'stockai-switch' }, [
            h('input', { key: 'i', type: 'checkbox', checked: form.demoFallback, onChange: event => update('demoFallback', event.target.checked) }),
            h('span', { key: 's' }, t('demoFallback')),
          ]),
          h('details', { key: 'custom', className: 'stockai-details' }, [
            h('summary', { key: 's' }, t('customTitle')),
            h('div', { key: 'body', className: 'stockai-details-body' }, [
              h('div', { key: 'hint', className: 'stockai-small' }, t('customHint')),
              fieldRow(t('customName'), h('input', {
                key: 'n', className: 'stockai-input', value: form.custom.name, placeholder: '某某证券 L1 行情',
                onChange: event => updateCustom('name', event.target.value),
              })),
              fieldRow(t('customUrl'), h('input', {
                key: 'u', className: 'stockai-input', value: form.custom.url,
                placeholder: 'https://api.example.com/kline?code={symbol}&period={period}&limit={count}',
                onChange: event => updateCustom('url', event.target.value),
              }), t('customUrlHint')),
              fieldRow(t('customMethod'), h('select', {
                key: 'm', className: 'stockai-select', value: form.custom.method,
                onChange: event => updateCustom('method', event.target.value),
              }, ['GET', 'POST'].map(method => h('option', { key: method, value: method }, method)))),
              fieldRow(t('customHeaders'), h('textarea', {
                key: 'hd', className: 'stockai-textarea', value: form.custom.headers,
                placeholder: 'X-Api-Key: abc\nX-Channel: l1',
                onChange: event => updateCustom('headers', event.target.value),
              }), t('customHeadersHint')),
              fieldRow(t('customToken'), h('input', {
                key: 'tk', className: 'stockai-input', type: 'password', value: form.custom.token,
                placeholder: initial?.custom?.credentials?.hasToken ? initial.custom.credentials.masked : '（可选）',
                onChange: event => updateCustom('token', event.target.value),
              }), t('customTokenHint')),
              fieldRow(t('customTokenHeader'), h('input', {
                key: 'th', className: 'stockai-input', value: form.custom.tokenHeader,
                onChange: event => updateCustom('tokenHeader', event.target.value),
              })),
              fieldRow(t('customTokenPrefix'), h('input', {
                key: 'tp', className: 'stockai-input', value: form.custom.tokenPrefix,
                onChange: event => updateCustom('tokenPrefix', event.target.value),
              })),
              fieldRow(t('customCert'), h('input', {
                key: 'c', className: 'stockai-input', value: form.custom.tls.certFile,
                placeholder: 'D:\\certs\\client.crt', title: form.custom.tls.certFile,
                onChange: event => updateTls('certFile', event.target.value),
              })),
              fieldRow(t('customKey'), h('input', {
                key: 'k', className: 'stockai-input', value: form.custom.tls.keyFile,
                placeholder: 'D:\\certs\\client.key', title: form.custom.tls.keyFile,
                onChange: event => updateTls('keyFile', event.target.value),
              })),
              fieldRow(t('customCa'), h('input', {
                key: 'ca', className: 'stockai-input', value: form.custom.tls.caFile,
                placeholder: 'D:\\certs\\ca.pem', title: form.custom.tls.caFile,
                onChange: event => updateTls('caFile', event.target.value),
              })),
              h('label', { key: 'insecure', className: 'stockai-switch' }, [
                h('input', {
                  key: 'i', type: 'checkbox', checked: form.custom.tls.rejectUnauthorized === false,
                  onChange: event => updateTls('rejectUnauthorized', !event.target.checked),
                }),
                h('span', { key: 's' }, t('customInsecure')),
              ]),
              h('div', { key: 'map', className: 'stockai-small', style: { fontWeight: 600 } }, t('customMapping')),
              fieldRow(t('customListPath'), h('input', {
                key: 'lp', className: 'stockai-input', value: form.custom.mapping.listPath,
                placeholder: 'data.klines',
                onChange: event => updateMapping('listPath', event.target.value),
              })),
              h('div', { key: 'fields', className: 'stockai-row', style: { gap: 8 } }, [
                ['date', t('reportDate')], ['open', t('open')], ['high', t('high')], ['low', t('low')], ['close', t('close')], ['volume', t('volume')],
              ].map(([key, label]) => h('label', { key, className: 'stockai-field', style: { flex: '1 1 84px' } }, [
                h('span', { key: 'l', className: 'stockai-label' }, label),
                h('input', {
                  key: 'i', className: 'stockai-input', style: { width: '100%' }, value: form.custom.mapping[key],
                  onChange: event => updateMapping(key, event.target.value),
                }),
              ]))),
              h('button', {
                key: 'probe', className: 'stockai-btn', disabled: status.busy,
                onClick: () => test('custom'),
              }, status.busy && status.kind === 'custom' ? h('span', { className: 'stockai-spinner' }) : t('customProbe')),
            ]),
          ]),
          h('div', { key: 'tests', className: 'stockai-row' }, [
            h('button', {
              key: 'p', className: 'stockai-btn', disabled: status.busy, onClick: () => test('python'),
            }, status.busy && status.kind === 'python' ? h('span', { className: 'stockai-spinner' }) : t('testPython')),
            h('button', {
              key: 'l', className: 'stockai-btn', disabled: status.busy, onClick: () => test('llm'),
            }, status.busy && status.kind === 'llm' ? h('span', { className: 'stockai-spinner' }) : t('testLlm')),
          ]),
          status.message ? h('div', { key: 'ok', className: 'stockai-note', style: { color: 'var(--dsw-alias-state-success-primary,#2e9e6b)' } }, status.message) : null,
          status.error ? h('div', { key: 'err', className: 'stockai-error' }, status.error) : null,
        ]),
        h('div', { key: 'f', className: 'stockai-dialog-foot' }, [
          h('button', { key: 'c', className: 'stockai-btn', onClick: onClose }, t('cancel')),
          h('button', { key: 's', className: 'stockai-btn stockai-btn-primary', disabled: status.busy && status.kind === 'save', onClick: save }, t('save')),
        ]),
      ]))
    }

    // ------------------------------------------------------------------ strategies
    const pct = (value) => (value === null || value === undefined || Number.isNaN(Number(value)) ? '—' : `${(Number(value) * 100).toFixed(1)}%`)
    const signed = (value) => (value === null || value === undefined ? '—' : `${value > 0 ? '+' : ''}${pct(value)}`)

    /** Equity curve of one backtest, normalised to the starting capital. */
    function EquitySpark({ curve, width = 300, height = 72 }) {
      if (!curve || curve.length < 2) return null
      const values = curve.map(point => point.equity)
      const min = Math.min(...values)
      const max = Math.max(...values)
      const span = max - min || 1
      const x = index => 2 + (index / (curve.length - 1)) * (width - 4)
      const y = value => height - 6 - ((value - min) / span) * (height - 12)
      const path = curve.map((point, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)} ${y(point.equity).toFixed(1)}`).join(' ')
      const start = values[0]
      const up = values.at(-1) >= start
      return h('svg', { width: '100%', viewBox: `0 0 ${width} ${height}`, style: { display: 'block' }, role: 'img', 'aria-label': 'equity curve' }, [
        h('line', { key: 'base', x1: 2, y1: y(start), x2: width - 2, y2: y(start), stroke: 'var(--dsw-alias-border-l2,#d1d5db)', strokeDasharray: '3 3' }),
        h('path', { key: 'curve', d: path, fill: 'none', stroke: up ? CHART.up : CHART.down, strokeWidth: 1.6 }),
      ])
    }

    function StrategyPanel(props) {
      const {
        backtest, running, strategyId, params, onStrategy, onParam, onRun, t,
        showGrid, showMarks, onToggleGrid, onToggleMarks, gridRange,
      } = props
      const results = backtest?.run?.results ?? []
      const selected = backtest?.selected ?? results.find(result => result.id === strategyId) ?? null
      const strategies = [
        ['grid', t('stGrid')], ['maCross', t('stMaCross')], ['rsiReversion', t('stRsi')],
        ['macdTrend', t('stMacd')], ['bollReversion', t('stBoll')], ['breakout', t('stBreakout')],
      ]

      const numberInput = (key, label, extra = {}) => h('label', { key, className: 'stockai-field', style: { gap: 4 } }, [
        h('span', { key: 'l', className: 'stockai-label' }, label),
        h('input', {
          key: 'i', className: 'stockai-input', type: 'number', style: { width: 84 },
          value: params[key] ?? '', onChange: event => onParam(key, event.target.value), ...extra,
        }),
      ])

      const paramRow = strategyId === 'grid'
        ? [
          numberInput('lower', t('stLower'), { step: '0.01', placeholder: String(gridRange?.lower ?? '') }),
          numberInput('upper', t('stUpper'), { step: '0.01', placeholder: String(gridRange?.upper ?? '') }),
          numberInput('grids', t('stGrids'), { step: '1', min: '3', max: '40' }),
          numberInput('position', t('stPosition'), { step: '0.1', min: '0.1', max: '1' }),
        ]
        : strategyId === 'maCross'
          ? [numberInput('fast', t('stFast'), { step: '1', min: '2' }), numberInput('slow', t('stSlow'), { step: '1', min: '3' })]
          : strategyId === 'rsiReversion'
            ? [numberInput('oversold', t('stOversold'), { step: '1', min: '5', max: '45' }), numberInput('overbought', t('stOverbought'), { step: '1', min: '55', max: '95' })]
            : strategyId === 'breakout'
              ? [numberInput('lookback', t('stLookback'), { step: '1', min: '5' }), numberInput('exitLookback', t('stExitLookback'), { step: '1', min: '2' })]
              : []

      const metrics = selected?.metrics
      return h('div', { className: 'stockai-card' }, [
        h('div', { key: 'head', className: 'stockai-card-head' }, [
          h('span', { key: 't', className: 'stockai-card-title' }, t('stTitle')),
          h('div', { key: 'a', className: 'stockai-row', style: { gap: 8 } }, [
            backtest?.run?.regime
              ? h('span', { key: 'r', className: 'stockai-chip', title: backtest.run.regime.detail }, `${backtest.run.regime.label}`)
              : null,
            backtest?.run?.best ? h('span', { key: 'b', className: 'stockai-chip' }, `${t('stBest')}：${strategies.find(item => item[0] === backtest.run.best)?.[1] ?? backtest.run.best}`) : null,
            h('button', {
              key: 'run', className: 'stockai-btn', disabled: running, onClick: onRun,
            }, running ? h('span', { key: 's', className: 'stockai-spinner' }) : t('stRun')),
          ]),
        ]),
        h('div', { key: 'body', className: 'stockai-card-pad', style: { display: 'flex', flexDirection: 'column', gap: 10 } }, [
          h('div', { key: 'controls', className: 'stockai-row', style: { gap: 8 } }, [
            h('select', {
              key: 'sel', className: 'stockai-select', value: strategyId,
              onChange: event => onStrategy(event.target.value),
            }, strategies.map(([id, label]) => h('option', { key: id, value: id }, label))),
            ...paramRow,
          ]),
          selected?.error ? h('div', { key: 'err', className: 'stockai-error' }, selected.error) : null,
          metrics ? h('div', { key: 'metrics', className: 'stockai-kv' }, [
            [t('stReturn'), signed(metrics.totalReturn), metrics.totalReturn >= 0 ? 'stockai-up' : 'stockai-down'],
            [t('stAnnual'), signed(metrics.annualizedReturn), metrics.annualizedReturn >= 0 ? 'stockai-up' : 'stockai-down'],
            [t('stDrawdown'), pct(metrics.maxDrawdown), 'stockai-down'],
            [t('stWinRate'), metrics.winRate === null ? '—' : pct(metrics.winRate), ''],
            [t('stTrades'), String(metrics.trades), ''],
            [t('stSharpe'), metrics.sharpe === null ? '—' : String(metrics.sharpe), ''],
          ].map(([label, value, cls]) => h('div', { key: label, className: 'stockai-kv-item' }, [
            h('div', { key: 'k', className: 'stockai-kv-key' }, label),
            h('div', { key: 'v', className: `stockai-kv-value ${cls}` }, value),
          ]))) : null,
          selected?.equityCurve?.length ? h('div', { key: 'eq' }, [
            h('div', { key: 'l', className: 'stockai-small' }, t('stEquity')),
            h(EquitySpark, { key: 's', curve: selected.equityCurve }),
          ]) : null,
          selected?.id === 'grid' && selected.openPosition
            ? h('div', { key: 'open', className: 'stockai-small' }, `${t('stOpenPosition')}：${selected.openPosition.shares} 股`)
            : null,
          h('div', { key: 'toggles', className: 'stockai-row', style: { gap: 12 } }, [
            h('label', { key: 'g', className: 'stockai-switch' }, [
              h('input', { key: 'i', type: 'checkbox', checked: showGrid, onChange: onToggleGrid }),
              h('span', { key: 's' }, t('stShowGrid')),
            ]),
            h('label', { key: 'm', className: 'stockai-switch' }, [
              h('input', { key: 'i', type: 'checkbox', checked: showMarks, onChange: onToggleMarks }),
              h('span', { key: 's' }, t('stShowMarks')),
            ]),
          ]),
          results.length > 0 ? h('div', { key: 'table', style: { overflowX: 'auto' } }, h('table', { className: 'stockai-table' }, [
            h('thead', { key: 'h' }, h('tr', null, [
              h('th', { key: 'n' }, t('stStrategy')),
              h('th', { key: 'r' }, t('stReturn')),
              h('th', { key: 'd' }, t('stDrawdown')),
              h('th', { key: 'w' }, t('stWinRate')),
              h('th', { key: 't' }, t('stTrades')),
            ])),
            h('tbody', { key: 'b' }, results.map(result => h('tr', {
              key: result.id,
              style: result.id === strategyId ? { background: 'var(--dsw-alias-bg-layer-2,rgba(0,0,0,.04))' } : undefined,
            }, [
              h('td', { key: 'n' }, result.label),
              h('td', { key: 'r', className: `stockai-mono ${(result.metrics?.totalReturn ?? 0) >= 0 ? 'stockai-up' : 'stockai-down'}` }, result.metrics ? signed(result.metrics.totalReturn) : (result.error ?? '—')),
              h('td', { key: 'd', className: 'stockai-mono' }, result.metrics ? pct(result.metrics.maxDrawdown) : '—'),
              h('td', { key: 'w', className: 'stockai-mono' }, result.metrics?.winRate === null || result.metrics?.winRate === undefined ? '—' : pct(result.metrics.winRate)),
              h('td', { key: 't', className: 'stockai-mono' }, result.metrics ? String(result.metrics.trades) : '—'),
            ]))),
          ])) : null,
          h('div', { key: 'note', className: 'stockai-small' }, t('stNote')),
        ]),
      ])
    }

    // ------------------------------------------------------------------ signals
    /**
     * Weighted aggregate of the per-strategy signals.
     *
     * Deliberately computed in the browser: these weights are the user's own
     * preference layer and never travel to the Host, so they cannot reach the
     * model prompt or change the AI's fused confidence.
     */
    function aggregateSignalsLocal(signals, weights) {
      const list = Array.isArray(signals) ? signals : []
      const weightOf = signal => clamp(Number(weights?.[signal.id] ?? 0) || 0, 0, 100)
      const total = list.reduce((sum, signal) => sum + weightOf(signal), 0)
      const score = total > 0
        ? list.reduce((sum, signal) => sum + weightOf(signal) * signal.direction * signal.strength, 0) / total
        : 0
      return {
        score,
        total,
        side: score >= 0.25 ? 'buy' : score <= -0.25 ? 'sell' : 'hold',
        buyCount: list.filter(signal => signal.side === 'buy').length,
        sellCount: list.filter(signal => signal.side === 'sell').length,
        holdCount: list.filter(signal => signal.side === 'hold').length,
      }
    }

    function SignalBadge({ side, t, small = false }) {
      const label = side === 'buy' ? t('sigBuy') : side === 'sell' ? t('sigSell') : t('sigHold')
      const tone = side === 'buy'
        ? { color: '#e5484d', background: 'rgba(229,72,77,.12)', border: '1px solid rgba(229,72,77,.4)' }
        : side === 'sell'
          ? { color: '#2e9e6b', background: 'rgba(46,158,107,.12)', border: '1px solid rgba(46,158,107,.4)' }
          : { color: 'var(--dsw-alias-label-secondary,#4b5563)', background: 'var(--dsw-alias-bg-layer-2,rgba(0,0,0,.04))', border: '1px solid var(--dsw-alias-border-l2,#d1d5db)' }
      return h('span', {
        className: 'stockai-badge',
        style: { ...tone, height: small ? 20 : 26, fontSize: small ? 11 : 13, padding: small ? '0 8px' : '0 12px' },
      }, label)
    }

    function SignalPanel({ signals, weights, onWeight, onReset, t }) {
      if (!Array.isArray(signals) || signals.length === 0) return null
      const aggregate = aggregateSignalsLocal(signals, weights)
      return h('div', { className: 'stockai-card' }, [
        h('div', { key: 'head', className: 'stockai-card-head' }, [
          h('div', { key: 'l' }, [
            h('span', { key: 't', className: 'stockai-card-title' }, t('sigTitle')),
            h('div', { key: 'n', className: 'stockai-small' }, t('sigLocalNote')),
          ]),
          h('div', { key: 'r', className: 'stockai-row', style: { gap: 8 } }, [
            h(SignalBadge, { key: 'b', side: aggregate.side, t }),
            h('span', { key: 's', className: 'stockai-small stockai-mono' }, `${t('sigScore')} ${aggregate.score > 0 ? '+' : ''}${aggregate.score.toFixed(2)}`),
            h('button', { key: 'reset', className: 'stockai-btn stockai-btn-ghost', onClick: onReset }, t('sigReset')),
          ]),
        ]),
        h('div', { key: 'body', className: 'stockai-card-pad', style: { display: 'flex', flexDirection: 'column', gap: 6 } }, [
          h('div', { key: 'counts', className: 'stockai-small' },
            `${t('sigBuy')} ${aggregate.buyCount} · ${t('sigSell')} ${aggregate.sellCount} · ${t('sigHold')} ${aggregate.holdCount}`),
          ...signals.map(signal => {
            const weight = Number(weights?.[signal.id] ?? 0) || 0
            const contribution = aggregate.total > 0 ? (weight * signal.direction * signal.strength) / aggregate.total : 0
            return h('div', { key: signal.id, className: 'stockai-signal' }, [
              h('div', { key: 'l', className: 'stockai-signal-main' }, [
                h('div', { key: 'top', className: 'stockai-row', style: { gap: 8 } }, [
                  h('span', { key: 'n', style: { fontWeight: 600, fontSize: 12.5 } }, signal.label),
                  h(SignalBadge, { key: 'b', side: signal.side, t, small: true }),
                  signal.trigger !== null && signal.trigger !== undefined
                    ? h('span', { key: 'p', className: 'stockai-chip' }, `${t('sigTrigger')} ${nf(signal.trigger)}`)
                    : null,
                  h('span', { key: 'c', className: 'stockai-small stockai-mono' }, `${t('sigContrib')} ${contribution >= 0 ? '+' : ''}${contribution.toFixed(2)}`),
                ]),
                h('div', { key: 'd', className: 'stockai-small', style: { marginTop: 2 } }, signal.detail),
              ]),
              h('label', { key: 'w', className: 'stockai-field', style: { gap: 4, flex: '0 0 96px', justifyContent: 'flex-end' } }, [
                h('span', { key: 'l', className: 'stockai-label' }, t('sigWeight')),
                h('input', {
                  key: 'i', className: 'stockai-input', type: 'number', min: '0', max: '100', step: '5',
                  style: { width: 58 }, value: weight,
                  onChange: event => onWeight(signal.id, event.target.value),
                }),
              ]),
            ])
          }),
          h('div', { key: 'foot', className: 'stockai-small' }, t('sigFoot')),
        ]),
      ])
    }

    // ------------------------------------------------------------------ page
    function StockPage(props) {
      const t = useCallback((key) => {
        const fromHost = typeof props.t === 'function' ? props.t(key) : undefined
        if (fromHost && fromHost !== key) return fromHost
        return DICT.zh[key] ?? key
      }, [props.t])

      const [market, setMarket] = usePersistentState('stockAI.market', 'cn')
      const [period, setPeriod] = usePersistentState('stockAI.period', 'day')
      const [symbolInput, setSymbolInput] = usePersistentState('stockAI.symbol', '600519')
      const [activeSymbol, setActiveSymbol] = useState(symbolInput)
      const [settings, setSettings] = useState(null)
      const [settingsOpen, setSettingsOpen] = useState(false)
      const [bundle, setBundle] = useState(null)
      const [loading, setLoading] = useState(false)
      const [error, setError] = useState('')
      const [tab, setTab] = useState('financials')
      const [tool, setTool] = useState('none')
      const [textLabel, setTextLabel] = useState('')
      const [showMa, setShowMa] = usePersistentState('stockAI.showMa', true)
      const [showBoll, setShowBoll] = usePersistentState('stockAI.showBoll', true)
      const [showMacd, setShowMacd] = usePersistentState('stockAI.showMacd', true)
      const [ai, setAi] = useState({ status: 'idle', stage: '', reasoning: '', content: '', analysis: null, warnings: [], error: '' })
      const [view, setView] = useState(null)
      const [pane, setPane] = usePersistentState('stockAI.pane', 'macd')
      const [strategyId, setStrategyId] = usePersistentState('stockAI.strategy', 'grid')
      const [strategyParams, setStrategyParams] = useState({})
      const [backtest, setBacktest] = useState(null)
      const [btRunning, setBtRunning] = useState(false)
      const [showGrid, setShowGrid] = usePersistentState('stockAI.showGrid', true)
      const [showMarks, setShowMarks] = usePersistentState('stockAI.showMarks', true)
      const [signalWeights, setSignalWeights] = usePersistentState('stockAI.signalWeights', {})
      const [drawings, setDrawings] = useState([])
      const abortRef = useRef(null)

      const drawingKey = `stockAI.drawings.${market}.${activeSymbol}`
      useEffect(() => {
        try {
          const raw = window.localStorage.getItem(drawingKey)
          setDrawings(raw ? JSON.parse(raw) : [])
        } catch {
          setDrawings([])
        }
      }, [drawingKey])
      const persistDrawings = useCallback((next) => {
        setDrawings(next)
        try {
          window.localStorage.setItem(drawingKey, JSON.stringify(next))
        } catch {}
      }, [drawingKey])

      useEffect(() => {
        request('/settings').then(setSettings).catch(() => setSettings(null))
      }, [])

      const load = useCallback(async (symbol = activeSymbol, options = {}) => {
        const target = String(symbol ?? '').trim()
        if (!target) return
        setLoading(true)
        setError('')
        try {
          const query = `?symbol=${encodeURIComponent(target)}&market=${market}&period=${period}`
          const data = await request(`/bundle${query}`)
          setBundle(data)
          setView(null)
          setActiveSymbol(target)
          if (options.resetAi !== false) {
            setAi(current => (current.status === 'running' ? current : { status: 'idle', stage: '', reasoning: '', content: '', analysis: null, warnings: [], error: '' }))
          }
        } catch (failure) {
          setError(failure.message)
        } finally {
          setLoading(false)
        }
      }, [activeSymbol, market, period])

      const requestBacktest = useCallback(async (symbol, strategy, params) => {
        const target = String(symbol ?? '').trim()
        if (!target) return
        setBtRunning(true)
        try {
          const result = await request('/backtest', {
            method: 'POST',
            body: {
              symbol: target,
              market,
              period,
              bars: settings?.analysis?.bars ?? 240,
              strategy,
              params,
            },
          })
          setBacktest(result)
          // Show the effective parameters, not empty boxes: the host fills the
          // grid bounds from the recent range when the page does not supply them.
          if (result?.selected?.params) {
            setStrategyParams(current => (Object.keys(current).length > 0 ? current : { ...result.selected.params }))
          }
          return result
        } catch (failure) {
          setBacktest({ error: failure.message })
        } finally {
          setBtRunning(false)
        }
      }, [market, period, settings])

      useEffect(() => {
        void load(activeSymbol, { resetAi: true }).then(() => requestBacktest(activeSymbol, strategyId, strategyParams))
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [market, period])

      const forecast = useMemo(() => {
        const fromAi = ai.analysis?.forecast
        if (fromAi?.points?.length) return { points: fromAi.points, source: fromAi.generatedBy ?? 'model' }
        const baseline = bundle?.baseline
        if (baseline?.points?.length) return { points: baseline.points, source: 'baseline' }
        return null
      }, [ai.analysis, bundle])

      const runAnalysis = useCallback(async () => {
        if (!activeSymbol) return
        if (settings && settings.credentials && !settings.credentials.hasKey) {
          setAi({ status: 'error', stage: '', reasoning: '', content: '', analysis: null, warnings: [], error: t('keyMissing') })
          setSettingsOpen(true)
          return
        }
        abortRef.current?.abort()
        const controller = new AbortController()
        abortRef.current = controller
        setAi({ status: 'running', stage: t('loading'), reasoning: '', content: '', analysis: null, warnings: [], error: '' })
        try {
          await streamAnalysis({
            symbol: activeSymbol,
            market,
            period,
            horizon: settings?.analysis?.horizon ?? 20,
            bars: settings?.analysis?.bars ?? 240,
            drawings: drawings.map(drawing => ({
              kind: drawing.kind,
              fromDate: drawing.fromDate,
              fromPrice: drawing.fromPrice,
              toDate: drawing.toDate,
              toPrice: drawing.toPrice,
              price: drawing.price,
              text: drawing.text,
            })),
          }, (event, payload) => {
            if (event === 'stage') {
              setAi(current => ({ ...current, stage: payload.message || current.stage }))
            } else if (event === 'meta') {
              setAi(current => ({ ...current, meta: payload, stage: t('analyzing') }))
            } else if (event === 'reasoning') {
              setAi(current => ({ ...current, reasoning: (current.reasoning + payload.text).slice(-200000) }))
            } else if (event === 'content') {
              setAi(current => ({ ...current, content: (current.content + payload.text).slice(-200000) }))
            } else if (event === 'result') {
              setAi(current => ({
                ...current,
                status: 'done',
                stage: '',
                analysis: payload.analysis,
                warnings: payload.warnings ?? [],
              }))
            } else if (event === 'error') {
              setAi(current => ({ ...current, status: 'error', stage: '', error: payload.message }))
            }
          }, controller.signal)
          setAi(current => (current.status === 'running' ? { ...current, status: 'done', stage: '' } : current))
        } catch (failure) {
          if (failure.name === 'AbortError') {
            setAi(current => ({ ...current, status: 'idle', stage: '' }))
          } else {
            setAi(current => ({ ...current, status: 'error', stage: '', error: failure.message }))
          }
        }
      }, [activeSymbol, market, period, drawings, settings, t])

      const stopAnalysis = () => {
        abortRef.current?.abort()
        abortRef.current = null
        setAi(current => ({ ...current, status: 'idle', stage: '' }))
      }

      const kline = bundle?.kline
      const candles = kline?.candles ?? []
      const last = candles.at(-1)
      const previous = candles.at(-2)
      const changePercent = last && previous ? (last.close / previous.close - 1) * 100 : null
      const chartData = useMemo(() => (kline ? { candles, indicators: bundle?.indicators } : null), [kline, candles, bundle])

      const commitDrawing = (drawing) => persistDrawings([...drawings, drawing])

      const zoomBy = (factor) => {
        const total = candles.length
        if (total < 40) return
        const current = view ?? { start: 0, end: total }
        const span = current.end - current.start
        const next = clamp(Math.round(span * factor), 20, total)
        const start = Math.max(0, current.end - next)
        setView(start <= 0 && next >= total ? null : { start, end: current.end })
      }

      const toggleTool = (next) => setTool(current => (current === next ? 'none' : next))

      const effectiveWeights = { ...(backtest?.defaultWeights ?? {}), ...signalWeights }
      const setWeight = (id, value) => {
        const numeric = Math.max(0, Math.min(100, Number(value) || 0))
        setSignalWeights({ ...signalWeights, [id]: numeric })
      }
      const resetWeights = () => setSignalWeights({})

      const changeStrategy = (next) => {
        setStrategyId(next)
        setStrategyParams({})
        void requestBacktest(activeSymbol, next, {})
      }
      const changeStrategyParam = (key, value) => {
        const next = { ...strategyParams, [key]: value === '' ? undefined : Number(value) }
        setStrategyParams(next)
        if (next[key] === undefined) delete next[key]
      }
      const rerunBacktest = () => {
        void requestBacktest(activeSymbol, strategyId, strategyParams)
      }

      const toolButton = (id, label) => h('button', {
        key: id,
        className: 'stockai-btn stockai-btn-tool',
        'data-active': tool === id,
        'aria-pressed': tool === id,
        onClick: () => toggleTool(id),
      }, label)

      const toolbar = h('div', { className: 'stockai-toolbar' }, [
        h('div', { key: 'indicators', className: 'stockai-toolgroup' }, [
          h('span', { key: 'label', className: 'stockai-label' }, t('overlays')),
          h('button', { key: 'ma', className: 'stockai-btn stockai-btn-tool', 'data-active': showMa, 'aria-pressed': showMa, onClick: () => setShowMa(!showMa) }, t('ma')),
          h('button', { key: 'boll', className: 'stockai-btn stockai-btn-tool', 'data-active': showBoll, 'aria-pressed': showBoll, onClick: () => setShowBoll(!showBoll) }, t('boll')),
          h('label', { key: 'pane', className: 'stockai-field', style: { gap: 4 } }, [
            h('span', { key: 'l', className: 'stockai-label' }, t('pane')),
            h('select', {
              key: 's', className: 'stockai-select', style: { height: 28 }, value: pane,
              onChange: event => setPane(event.target.value),
            }, [{ id: 'none', label: t('paneNone') }, ...PANES].map(item => h('option', { key: item.id, value: item.id }, item.label))),
          ]),
        ]),
        h('div', { key: 'draw', className: 'stockai-toolgroup' }, [
          h('span', { key: 'label', className: 'stockai-label' }, t('drawTools')),
          toolButton('trend', t('toolTrend')),
          toolButton('horizontal', t('toolHorizontal')),
          toolButton('rect', t('toolRect')),
          toolButton('fib', t('toolFib')),
          toolButton('text', t('toolText')),
          tool === 'text' ? h('input', {
            key: 'textlabel', className: 'stockai-input', style: { width: 104, height: 26 }, placeholder: t('textLabel'),
            value: textLabel, onChange: event => setTextLabel(event.target.value),
          }) : null,
        ]),
        h('div', { key: 'zoom', className: 'stockai-toolgroup' }, [
          h('span', { key: 'label', className: 'stockai-label' }, t('zoom')),
          h('button', { key: 'out', className: 'stockai-btn', onClick: () => zoomBy(1.35), title: t('zoomOut') }, '−'),
          h('button', { key: 'in', className: 'stockai-btn', onClick: () => zoomBy(0.7), title: t('zoomIn') }, '+'),
          h('button', {
            key: 'reset', className: 'stockai-btn stockai-btn-ghost', onClick: () => setView(null), title: t('zoomHint'),
          }, t('zoomReset')),
          h('span', { key: 'count', className: 'stockai-small' }, `${view ? view.end - view.start : candles.length} ${t('barsShown')}`),
        ]),
        h('div', { key: 'manage', className: 'stockai-toolgroup stockai-toolgroup-end' }, [
          h('button', {
            key: 'undo', className: 'stockai-btn stockai-btn-ghost', disabled: drawings.length === 0,
            onClick: () => persistDrawings(drawings.slice(0, -1)),
          }, t('undo')),
          h('button', {
            key: 'clear', className: 'stockai-btn stockai-btn-ghost', disabled: drawings.length === 0,
            onClick: () => persistDrawings([]),
          }, t('clear')),
        ]),
      ])

      const toolHint = tool === 'none'
        ? null
        : h('div', { key: 'toolhint', className: 'stockai-toolhint' }, t('drawHint'))

      const notes = [
        ...(bundle?.kline?.notes ?? []),
        ...(bundle?.financials?.notes ?? []),
        ...(bundle?.news?.notes ?? []),
      ].filter(Boolean).slice(0, 3).map(note => (String(note).length > 180 ? `${String(note).slice(0, 180)}…` : String(note)))
      const isDemo = kline?.source === 'demo'
      const sourceLabel = (source) => {
        if (source === 'akshare') return 'AKShare'
        if (source === 'eastmoney' || source === 'http') return '东方财富'
        if (source === 'demo') return '示例数据'
        return source ?? '—'
      }

      return h('div', { className: 'stockai-root' }, [
        h('style', { key: 'style', dangerouslySetInnerHTML: { __html: STYLE_TEXT } }),
        h('div', { key: 'inner', className: 'stockai-inner' }, [
          h('div', { key: 'head', className: 'stockai-head' }, [
            h('div', { key: 'title' }, [
              h('div', { key: 'a', className: 'stockai-title' }, t('title')),
              h('div', { key: 'b', className: 'stockai-sub' }, t('subtitle')),
            ]),
            h('div', { key: 'controls', className: 'stockai-row' }, [
              h('div', { key: 'sym', className: 'stockai-field' }, [
                h('span', { key: 'l', className: 'stockai-label' }, t('symbol')),
                h('input', {
                  key: 'i', className: 'stockai-input stockai-input-symbol', value: symbolInput,
                  placeholder: t('symbolPlaceholder'),
                  onChange: event => setSymbolInput(event.target.value),
                  onKeyDown: (event) => { if (event.key === 'Enter') void load(symbolInput) },
                }),
              ]),
              h('select', {
                key: 'market', className: 'stockai-select', value: market,
                onChange: event => setMarket(event.target.value), title: t('market'),
              }, MARKETS.map(item => h('option', { key: item.id, value: item.id }, t(item.key)))),
              h('select', {
                key: 'period', className: 'stockai-select', value: period,
                onChange: event => setPeriod(event.target.value), title: t('period'),
              }, PERIODS.map(item => h('option', { key: item.id, value: item.id }, t(item.key)))),
              h('button', {
                key: 'load', className: 'stockai-btn', disabled: loading, onClick: () => void load(symbolInput),
              }, loading ? h('span', { key: 's', className: 'stockai-spinner' }) : t('load')),
            ]),
            h('div', { key: 'actions', className: 'stockai-row' }, [
              h('button', {
                key: 'analyze',
                className: 'stockai-btn stockai-btn-primary',
                disabled: ai.status === 'running' || !activeSymbol,
                onClick: () => (ai.status === 'running' ? stopAnalysis() : void runAnalysis()),
              }, ai.status === 'running' ? t('stop') : t('analyze')),
              h('button', { key: 'set', className: 'stockai-btn', onClick: () => setSettingsOpen(true) }, t('settings')),
            ]),
          ]),

          error ? h('div', { key: 'err', className: 'stockai-error' }, `${t('errorPrefix')}：${error}`) : null,
          !settings?.credentials?.hasKey
            ? h('div', { key: 'key', className: 'stockai-note', onClick: () => setSettingsOpen(true), style: { cursor: 'pointer' } }, `${t('keyMissing')}　${t('settings')} →`)
            : null,

          h('div', { key: 'quote', className: 'stockai-card stockai-card-pad' }, [
            h('div', { key: 'row', className: 'stockai-row', style: { justifyContent: 'space-between' } }, [
              h('div', { key: 'l', className: 'stockai-row' }, [
                h('span', { key: 'n', style: { fontWeight: 600, fontSize: 15 } }, bundle?.profile?.name || kline?.name || activeSymbol || '—'),
                h('span', { key: 'c', className: 'stockai-chip' }, `${activeSymbol} · ${market.toUpperCase()} · ${period}`),
                h('span', {
                  key: 'src',
                  className: 'stockai-chip',
                  style: isDemo ? { borderColor: 'rgba(245,158,11,.55)', color: '#b45309' } : undefined,
                }, `${t('sourcePrefix')}：${sourceLabel(kline?.source)}`),
              ]),
              h('div', { key: 'r', className: 'stockai-row', style: { gap: 14 } }, [
                h('span', { key: 'p', className: 'stockai-mono', style: { fontSize: 20, fontWeight: 600 } }, nf(last?.close)),
                h('span', {
                  key: 'chg',
                  className: `stockai-mono ${changePercent === null ? 'stockai-flat' : changePercent >= 0 ? 'stockai-up' : 'stockai-down'}`,
                  style: { fontSize: 13 },
                }, pctText(changePercent)),
                h('span', { key: 'd', className: 'stockai-small' }, last?.date ?? ''),
              ]),
            ]),
          ]),

          h('div', { key: 'grid', className: 'stockai-grid' }, [
            h('div', { key: 'left', style: { display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 } }, [
              h('div', { key: 'chart', className: 'stockai-card' }, [
                toolbar,
                toolHint,
                loading && !kline
                  ? h('div', { key: 'loading', className: 'stockai-empty' }, `${t('loadingChart')}（${t('loadingFallback')}）`)
                  : null,
                h(Chart, {
                  key: 'canvas',
                  data: chartData,
                  forecast,
                  drawings,
                  tool,
                  textLabel,
                  onCommit: commitDrawing,
                  showMa,
                  showBoll,
                  pane,
                  view,
                  onView: setView,
                  gridLevels: showGrid && backtest?.selected?.id === 'grid' ? backtest.selected.levels : null,
                  tradeMarks: showMarks ? (backtest?.selected?.trades ?? null) : null,
                }),
                h('div', { key: 'legend', className: 'stockai-legend' }, [
                  h('span', { key: 'up' }, h('i', { className: 'stockai-legend-dot', style: { background: CHART.up } }), '涨'),
                  h('span', { key: 'dn' }, h('i', { className: 'stockai-legend-dot', style: { background: CHART.down } }), '跌'),
                  showMa ? h('span', { key: 'ma5' }, h('i', { className: 'stockai-legend-dot', style: { background: CHART.ma5 } }), 'MA5') : null,
                  showMa ? h('span', { key: 'ma10' }, h('i', { className: 'stockai-legend-dot', style: { background: CHART.ma10 } }), 'MA10') : null,
                  showMa ? h('span', { key: 'ma20' }, h('i', { className: 'stockai-legend-dot', style: { background: CHART.ma20 } }), 'MA20') : null,
                  showMa ? h('span', { key: 'ma60' }, h('i', { className: 'stockai-legend-dot', style: { background: CHART.ma60 } }), 'MA60') : null,
                  forecast ? h('span', { key: 'fc' }, h('i', { className: 'stockai-legend-dot', style: { background: CHART.forecast } }), `${t('forecast')}（${forecast.source === 'model' ? 'AI' : 'baseline'}）`) : null,
                  drawings.length > 0 ? h('span', { key: 'dm' }, `${drawings.length} 条画线 · ${t('drawingsSaved')}`) : null,
                ]),
              ]),
              isDemo
                ? h('div', { key: 'notes', className: 'stockai-note stockai-notestrip', title: notes.join('\n') }, [
                  h('span', { key: 't', className: 'stockai-notestrip-text' }, `${t('demoData')} · ${t('demoHint')}`),
                  h('button', {
                    key: 'r', className: 'stockai-btn stockai-btn-ghost', onClick: () => void load(activeSymbol),
                  }, t('retry')),
                ])
                : notes.length > 0
                  ? h('div', { key: 'notes', className: 'stockai-note stockai-note-clamp', title: notes.join('\n') }, notes.join('　|　'))
                  : null,
              h(StrategyPanel, {
                key: 'strategies',
                backtest,
                running: btRunning,
                strategyId,
                params: strategyParams,
                onStrategy: changeStrategy,
                onParam: changeStrategyParam,
                onRun: rerunBacktest,
                t,
                showGrid,
                showMarks,
                onToggleGrid: () => setShowGrid(!showGrid),
                onToggleMarks: () => setShowMarks(!showMarks),
                gridRange: backtest?.gridRange,
              }),
              h(SignalPanel, {
                key: 'signals',
                signals: backtest?.signals,
                weights: effectiveWeights,
                onWeight: setWeight,
                onReset: resetWeights,
                t,
              }),
              h('div', { key: 'data', className: 'stockai-card' }, [
                h('div', { key: 'tabs', className: 'stockai-tabs' }, [
                  ['financials', t('financials')], ['news', t('news')], ['indicators', t('indicators')],
                ].map(([id, label]) => h('button', {
                  key: id, className: 'stockai-tab', 'data-active': tab === id, onClick: () => setTab(id),
                }, label))),
                tab === 'financials' ? h(FinancialsTable, { key: 'f', financials: bundle?.financials }) : null,
                tab === 'news' ? h(NewsList, { key: 'n', news: bundle?.news }) : null,
                tab === 'indicators' ? h(IndicatorsPanel, { key: 'i', indicators: bundle?.indicators, levels: bundle?.levels }) : null,
              ]),
            ]),
            h('div', { key: 'right', style: { display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 } }, [
              h('div', { key: 'insight', className: 'stockai-card' }, [
                h('div', { key: 'h', className: 'stockai-card-head' }, [
                  h('span', { key: 't', className: 'stockai-card-title' }, ai.analysis ? `${t('bias')} · ${t('reasons')}` : t('analyze')),
                  ai.warnings?.length ? h('span', { key: 'w', className: 'stockai-chip' }, `${ai.warnings.length} 条提示`) : null,
                ]),
                h(InsightPanel, {
                  key: 'body',
                  analysis: ai.analysis,
                  state: ai,
                  forecast,
                  candles,
                  onOpenSettings: () => setSettingsOpen(true),
                  t,
                }),
              ]),
              h('div', { key: 'reasoning', className: 'stockai-card' }, [
                h('div', { key: 'h', className: 'stockai-card-head' }, [
                  h('span', { key: 't', className: 'stockai-card-title' }, t('reasoning')),
                  ai.status === 'running' ? h('span', { key: 's', className: 'stockai-spinner' }) : null,
                ]),
                h(ReasoningPanel, { key: 'body', state: ai, hint: t('reasoningIdle') }),
                ai.analysis?.disclaimer ? h('div', { key: 'd', className: 'stockai-note', style: { margin: '0 12px 12px' } }, ai.analysis.disclaimer) : null,
              ]),
            ]),
          ]),
        ]),
        settingsOpen ? h(SettingsDialog, {
          key: 'settings',
          initial: settings,
          onClose: () => setSettingsOpen(false),
          onSaved: (next) => setSettings(next),
          t,
        }) : null,
      ])
    }

    // ------------------------------------------------------------------ wiring
    /** The sidebar row's mark; a small inline chart so no image request is needed. */
    function StockPanelIcon() {
      return h('svg', {
        width: 16, height: 16, viewBox: '0 0 16 16', 'aria-hidden': true, style: { display: 'block' },
      }, [
        h('path', { key: 'a', d: 'M2 11 L5 7 L8 9 L11 4 L14 6', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        h('rect', { key: 'b', x: '5', y: '2.5', width: '1.6', height: '3', fill: 'currentColor', opacity: 0.75 }),
        h('rect', { key: 'c', x: '10.5', y: '9.5', width: '1.6', height: '3.5', fill: 'currentColor', opacity: 0.45 }),
      ])
    }

    return {
      inject: ['slots', 'locale'],
      /**
       * The components are exposed for the plugin's own tests, which render
       * them with `react-dom/server` because the delivery environment has no
       * browser. The loader only reads `inject` and `apply`.
       */
      __internals: {
        StockPage, Chart, InsightPanel, ReasoningPanel, FinancialsTable, NewsList, IndicatorsPanel, SettingsDialog, StrategyPanel, SignalPanel, aggregateSignalsLocal,
        DICT, shiftBusinessDays,
      },
      apply(ctx) {
        const register = () => {
          const disposers = []
          try {
            disposers.push(ctx.locale.register(NS, DICT))
          } catch {}
          const t = ctx.locale.bind(NS)
          const translate = (key) => {
            try {
              const value = t(key)
              return value && value !== key ? value : (DICT.zh[key] ?? key)
            } catch {
              return DICT.zh[key] ?? key
            }
          }
          disposers.push(ctx.slots.inject('main', () => ctx.slots.register({
            name: 'main',
            key: 'stock-ai',
            inject: () => ({ t: translate }),
          }, StockPage)))
          disposers.push(ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
            name: 'sidebar.panellist',
            id: 'stock-ai',
            order: 30,
            label: () => translate('panel'),
          }, StockPanelIcon)))
          return () => {
            for (const dispose of disposers) {
              try {
                dispose()
              } catch {}
            }
          }
        }
        return ctx.effect(register, 'stock-ai-analyst: page and sidebar entry')
      },
    }
  },
})
