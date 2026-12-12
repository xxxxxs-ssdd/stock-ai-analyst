# AI 股票分析器 · dsh-stock-ai-analyst

一个 **DeepSeek Harness 插件**，在 Web GUI 里加一个独立的股票分析页面：K 线、技术指标、财报、新闻、手绘分析线、AI 趋势判断与原因阐释，以及能直接画在图表上的预测路径。

- **数据**：默认走 **AKShare**，也可切到 **BaoStock**（A 股日线，免费无需 Key）、东方财富直连（不需要 Python）、自定义券商接口，或离线示例数据。
- **模型**：用**你自己的** OpenAI 兼容 API（DeepSeek、OpenAI、Moonshot、通义、Ollama、各类网关均可），Key 只存在本机。
- **界面**：自带页面与侧栏入口，不是聊天里的装饰；图表是插件自己用 SVG 画的，没有图表库依赖。
- **画图**：趋势线、水平线、区间、斐波那契、文字标注，画完会随分析一起交给模型，也会保存在本机。
- **预测**：AI 给出基准路径 + 上下沿，直接叠加在历史 K 线的同一坐标轴上；模型没给时退回本地「漂移-波动」统计基线。

> 本插件输出的是模型生成的研究内容，**不构成投资建议**。

## 目录

- [界面与功能](#界面与功能)
- [安装](#安装)
- [配置](#配置)
  - [1. AKShare（默认数据源）](#1-akshare默认数据源)
  - [2. 模型 API Key](#2-模型-api-key)
- [使用](#使用)
- [数据与隐私](#数据与隐私)
- [工作原理](#工作原理)
- [从源码测试](#从源码测试)
- [已知限制](#已知限制)
- [许可证](#许可证)

## 界面与功能

页面分三块：顶部标的与操作、左侧图表与数据面板、右侧 AI 结论与思路过程。

| 区域 | 内容 |
| --- | --- |
| 顶部 | 代码 / 市场（沪深·港股·美股）/ 周期（日·周·月·60m·30m）/ 加载 / AI 分析 / 设置 |
| 图表 | 蜡烛图、MA5/10/20/60、BOLL、成交量；**副图可选 MACD / RSI / KDJ / CCI / WR / OBV**；十字光标与浮层数值；滚轮缩放、拖拽平移、双击复位，也可用工具栏 `+ / − / 全部` |
| 画图工具 | 趋势线、水平线、区间、斐波那契回撤、文字标注；可撤销、一键清空；按「市场+代码」本机保存 |
| 预测 | 模型返回的预测路径（虚线）与上下沿（阴影带），和历史 K 线共用坐标轴；虚线右侧是未来交易日 |
| 右侧 | 趋势判断（看多/看空/中性）、置信度、**多方法综合评分表**、核心结论、短/中/长判断、原因列表（按权重）、关键价位、风险与失效条件、可执行建议 |
| 思路过程 | 模型 `reasoning_content` 流式显示，边分析边出字 |
| 策略回测 | 网格交易 + 双均线 / RSI 回归 / MACD 趋势 / 布林回归 / 区间突破；含佣金与滑点、整手成交、资金曲线、胜率、最大回撤、夏普；网格线与买卖点可直接画到 K 线上 |
| 策略买卖建议 | 每个策略给出**当下**买/卖/观望、触发价与理由；再用**你自己设的权重**合成一个"加权建议"，权重只在本机计算，不进入 AI 分析 |
| 数据面板 | 财报（最近若干期）、新闻与公告、指标明细（MA/MACD/RSI/BOLL/KDJ/ATR/CCI/WR/MFI/OBV/VOL） |

颜色遵循 A 股习惯：**红涨绿跌**。

## 策略回测

图表下方是回测卡片，加载标的时会自动跑一遍，也可以改参数后点「运行回测」。

| 策略 | 规则 | 适合 |
| --- | --- | --- |
| 网格交易 | 区间等分 N 格，跌一格买一份、涨一格卖一份 | 震荡（单边会留仓） |
| 双均线交叉 | MA 快线上穿慢线买、下穿卖 | 趋势 |
| RSI 均值回归 | RSI 上穿超卖线买、下穿超买线卖 | 震荡 |
| MACD 趋势 | 柱体由负转正买、由正转负卖 | 趋势 |
| 布林带回归 | 跌破下轨买、升破上轨卖 | 超跌反弹 |
| 区间突破 | 突破前 N 根高点买、跌破前 M 根低点卖 | 单边启动 |

- 统一口径：初始资金 10 万，**0.03% 佣金 + 0.05% 滑点**，A 股 100 股整手；信号在收盘产生、按下一根开盘价成交，避免未来函数。
- 指标：总收益、年化、最大回撤、胜率、成交笔数、夏普、持仓占比，外加一张资金曲线。
- 卡片顶部给出市场状态（趋势 / 震荡）与"最优"策略；表格按收益排序列出全部策略。
- 勾选「在图上显示网格线 / 显示买卖点」可把网格价位与成交点叠加到 K 线。
- 回测结果也会进入 AI 提示词，模型会在建议里说明"现在该用哪类策略、网格区间设在哪、什么情况下失效"。

## 策略买卖建议（本地权重，不参与 AI）

策略回测下面还有一张「策略买卖建议」卡片：它回答的是"**现在**这个策略会怎么做"，而不是"过去赚了多少"。

| 策略 | 给出的建议 |
| --- | --- |
| 网格交易 | 下一档买入价 / 上一档卖出价；价格触档时直接给买或卖 |
| 双均线交叉 | 快慢线上下关系 + 转多/转空的价格 |
| RSI 均值回归 | 超卖区给买、超买区给卖，标注 RSI 数值 |
| MACD 趋势 | 柱体方向 + 离场条件 |
| 布林带回归 | 跌破下轨买、升破上轨卖，区间内给带内位置 |
| 区间突破 | 突破位与止损位，以及还差多少 |

每条右侧都有一个**权重**输入（0–100，默认 25/20/15/15/10/15，合计 100）。页面据此算一个加权分：

- 加权分 = Σ(权重 × 方向 × 强度) ÷ Σ权重；`+1` 全多、`-1` 全空，超过 ±0.25 才给"买入/卖出"，否则"观望"。
- **"观望"仍计入分母**：没触发的规则会稀释结论，而不是被忽略。
- **这组权重只在浏览器里计算**：不发给 Host、不写进提示词、不影响 AI 的 bias 与置信度。页面上也写明了这一点。想要"AI 归 AI、你自己的偏好归你自己"，这就是那一层。

## 判断是怎么来的

页面的结论不是"模型说了算"，而是**七个量化方法与模型观点加权融合**：

| 方法 | 权重 | 看什么 |
| --- | --- | --- |
| 趋势结构 | 约 22% | 收盘与 MA5/MA20/MA60 的位置、MA20 斜率 |
| 动量指标 | 约 18% | MACD 金叉/死叉与柱体斜率、RSI 区间、KDJ J 值 |
| 量能配合 | 约 12% | 成交量/5 日均量、近 20 日价格斜率 |
| 区间位置 | 约 10% | 60 日区间百分位、是否突破前高/跌破前低 |
| 统计漂移 | 约 8% | 漂移-波动模型的漂移噪声比 |
| 财报质量 | 约 12% | ROE、营收/净利增速、资产负债率、毛利率 |
| 新闻舆情 | 约 8% | 标题与摘要里的正面/负面关键词 |
| 模型观点 | 约 25% | 模型自己的 bias，作为**其中一项输入** |

- 每项先各自打 −1…+1 的分，再按权重合成；权重在缺数据时自动重新归一。
- **置信度** = 综合得分的强度 × 方法一致度，再与模型自评置信度按 6:4 融合；模型与量化方向相反时再降 8 个百分点。所以它随行情变化，不会是一个常数。
- 卡片里逐条列出每个方法的得分、权重与判断，点标签可看依据文字；模型观点单独一行。
- 模型如果没按格式返回 JSON，插件会**追一次"把上面的分析改写成 JSON"**再解析；仍失败时，结论退回纯量化评分（不会出现固定的 30%）。

颜色遵循 A 股习惯：**红涨绿跌**。

## 安装

### 方式一：本地目录（开发/自用）

1. 打开 DSH Web GUI → **插件（Plugins）** → **添加插件（Add plugin）**。
2. 选择本目录（含 `package.json` 的 `stock-ai-analyst` 目录）。
3. 在插件列表里确认它是启用状态，然后刷新页面。
4. 左侧栏出现 **AI 股票分析**，点开就是页面。

### 方式二：命令行

```bash
dsh plugin --profile web add /绝对路径/stock-ai-analyst
```

然后在 profile 的用户层 `cordis.patch.yml` 中加入：

```yaml
- insert:
    - id: stock-ai-analyst
      name: dsh-stock-ai-analyst
      config: {}
```

重启（或等 HMR 生效）后刷新页面。

### 依赖

插件本身**零依赖**。唯一可选的外部依赖是 Python 侧的 AKShare：

```bash
pip install akshare
```

不需要 AKShare 时，把数据源切成「东方财富直连」即可，功能完全可用。

## 配置

页面右上角 **设置** 打开配置面板，所有项都只保存在本机：

```
$DSH_HOME/stock-ai-analyst/settings.json      # 默认位置（Windows 通常是 %USERPROFILE%\.dsh\...）
$STOCK_AI_HOME/stock-ai-analyst/settings.json # 设置了 STOCK_AI_HOME 时
```

### 1. AKShare / BaoStock（默认数据源）

插件通过一个常驻的 Python 子进程调用 AKShare，协议是逐行 JSON（`python/akshare_bridge.py`）。

| 设置项 | 说明 |
| --- | --- |
| 默认数据源 | `AKShare（默认）` / `BaoStock` / `东方财富直连（无需 Python）` / `示例数据（离线演示）` / `自定义券商数据源` |
| Python 解释器路径 | 留空自动找 `python` / `python3` / `py`；也可以填绝对路径，如 `D:\Python312\python.exe` |
| AKShare 所在目录 | 用 `pip install --target` 安装到非默认位置时，把那个目录填在这里（会加到 `PYTHONPATH`） |

### 1b. 自定义券商 / 数据源（自备 API 与证书）

设置里展开「自定义券商数据源」，把你自己行情接口的描述填进去即可，插件会用它取 K 线（财报与新闻仍走内置源）：

| 字段 | 说明 |
| --- | --- |
| 请求地址模板 | 支持占位符 `{symbol}` `{market}` `{period}` `{count}`，如 `https://api.broker.com/kline?code={symbol}&period={period}&limit={count}` |
| 请求方法 / 附加请求头 | `GET` 或 `POST`；请求头每行一个 `Name: value` |
| Token / Token 头 / 前缀 | 例如 `X-Auth` + 空前缀，或 `Authorization` + `Bearer ` |
| 客户端证书 / 私钥 / 自定义 CA | 双向 TLS 用的 PEM 路径；私钥需无口令 |
| 允许自签名 | 内网自签证书时勾选（会关闭证书校验，谨慎） |
| K 线数组路径 | 返回 JSON 里数组的位置，支持 `data.klines`、`result[0].bars` 这种写法 |
| 字段映射 | 日期/开/高/低/收/量的字段名（支持点路径） |

「测试自定义源」会真发一次请求并回报解析到的 K 线区间。Token 只写在本机设置文件里，接口返回时永远是掩码。

**BaoStock** 是另一条 A 股数据通路，免费、无需 Key：

```bash
pip install baostock
```

- 覆盖沪深京 A 股的日/周/月/分钟 K 线与季度财务（ROE、EPS、毛利率、资产负债率、同比等），**没有新闻、也没有盘中实时价**（只有收盘）。
- 选它时新闻会自动改用 AKShare / 东方财富；港美股不支持，会继续走其他数据源。
- **调用有预算**：一次请求最多 8 次查询，重复季度走进程内缓存，避免把免费额度烧穿。
- 「BaoStock 所在目录」留空表示与 AKShare 共用同一个目录。

「测试 Python」按钮会启动子进程并**同时回报 AKShare 与 BaoStock 的版本**，用来确认路径配对。AKShare 的函数名在版本间会变（例如 `stock_zh_a_hist` → `stock_zh_a_hist_em`），桥接脚本对每个能力都维护了别名列表。

也可以先用命令行验证：

```bash
python /绝对路径/stock-ai-analyst/python/akshare_bridge.py --selftest
```

### 2. 模型 API Key

| 设置项 | 说明 |
| --- | --- |
| 模型接口地址 | OpenAI 兼容的 base URL，如 `https://api.deepseek.com`、`https://api.openai.com/v1`、`http://127.0.0.1:11434/v1` |
| API Key | 你自己的 Key；留空表示保持已保存的值不变 |
| 模型名称 | 如 `deepseek-chat`、`deepseek-reasoner`、`gpt-4o-mini`、`qwen-plus` |
| 温度 / 最大 tokens | 采样温度与输出上限 |
| 预测交易日数 | 预测路径长度（3–120） |
| 加载 K 线根数 | 一次取多少根 K 线（60–1000） |
| 分析时纳入新闻与财报 | 关掉可显著省 token |
| 实时数据失败时回退示例数据 | 断网时页面仍能演示 |

**思路过程**依赖模型返回 `reasoning_content`（DeepSeek 推理模型）或 `reasoning` 字段；普通对话模型不会返回该字段，页面会直接显示结论部分。

「测试模型」按钮会发一次 `max_tokens=16` 的请求验证 Key 与地址。

环境变量可以覆盖文件中的值（适合临时注入，不落盘）：

```bash
STOCK_AI_API_KEY=sk-...
STOCK_AI_BASE_URL=https://api.deepseek.com
STOCK_AI_MODEL=deepseek-chat
STOCK_AI_PYTHON=D:\Python312\python.exe
STOCK_AI_HOME=D:\some\dir
```

## 使用

1. 输入代码（A 股 6 位、港股 5 位、美股字母），选市场和周期，点 **加载** 看图。
2. 需要的话画几条线：选工具后在图上拖拽；`文字` 工具先在输入框写内容再点图。
3. 点 **AI 分析**：插件先取行情+财报+新闻，再把它们和你画的线一起交给模型；右侧实时显示思考过程，结束后出现结论、原因、关键价位和预测。
4. 右侧的 **思路过程** 可以回看；预测路径同时画在图上，虚线右侧即未来。
5. 数据源状态会一直显示在页面顶部：正常时是 `数据来源：AKShare`，取数失败并回退时变成琥珀色的「示例数据」提示，右侧的 **重试** 可以立刻重取。
5. 换个标的再分析：画线按标的分开保存。

此外，当 profile 里装了工具注册表（web 模板自带）时，插件还会注册两个聊天工具，你可以直接在对话里问「分析一下 600519」：

- `stock_quote`：读取最新价、K 线统计与全套指标
- `stock_analyze`：跑一遍完整分析并返回文字结论

没有工具注册表的 profile 会自动跳过这两个工具，页面部分不受影响。

## 数据与隐私

- 行情、财报、新闻来自公开数据接口（AKShare 上游 / 东方财富）。插件会把**你请求的标的代码**发给这些站点。
- 分析时，插件把**K 线片段、指标、财报摘要、新闻标题和你画的线**发给**你自己配置的模型接口**。不发往任何第三方。
- API Key 只写在上面那个 `settings.json` 里（或环境变量），不会出现在日志、页面响应或 profile 配置文件里；`GET /api/settings` 只返回掩码后的形式。
- 所有 HTTP 接口都挂在 Harness 自己的 Web 服务器上，默认只监听回环地址；修改设置的接口还要求同源的自定义请求头，避免被跨站表单调用。

## 工作原理

```
浏览器（client.js，React + SVG）
   │  GET /plugin/stock-ai/api/{bundle,kline,quote,financials,news}
   │  POST /plugin/stock-ai/api/analyze   ← SSE：stage / meta / reasoning / content / result / error
   ▼
Harness Host（index.js）
   ├─ lib/routes.js     路由 + SSE
   ├─ lib/market.js     数据源选择、短缓存、回退链
   ├─ lib/ensemble.js   七方法量化融合（权重、一致度、置信度）
  ├─ lib/strategies.js 网格与五种规则策略的回测引擎（含费用、整手、指标计算）
  ├─ lib/signals.js    每个策略的即时买卖建议与加权汇总（权重只在浏览器生效）
  ├─ lib/providers/*   akshare / baostock（两个 Python 桥）/ http（东财）/ custom（自备接口+证书）/ demo（示例）
   ├─ lib/indicators.js 纯函数指标库（两端共用同一套公式）
   ├─ lib/prompt.js     组装提示词（K 线 CSV + 指标 + 财报 + 新闻 + 手绘线）
   └─ lib/llm.js        OpenAI 兼容流式调用 + JSON 解析 + 兜底
```

- 页面不直接访问行情或模型接口，因此没有跨域问题，Key 也不会进入浏览器。
- 指标只在 Host 算一次，前端拿到的是数组；画线坐标用「日期 + 价格」保存，换周期不会错位。
- 预测点在 `forecast.points`，包含 `step/price/upper/lower`；模型缺失时用 `sqrt(t)` 形式的波动区间兜底。

## 测试

插件的测试脚本不在 npm 包内，而是放在交付目录的 `测试区/`。需要 Node 18+，全部离线可跑：

```bash
bash run-all-tests.sh             # 14 组、155 个用例
node tests/indicators.test.mjs    # 指标公式
node tests/bridge.test.mjs        # Node ↔ Python 桥协议（注入假子进程）
node tests/baostock.test.mjs      # BaoStock 供数包装层
node tests/ensemble.test.mjs      # 多方法融合评分
node tests/strategies.test.mjs    # 网格与规则策略回测
node tests/signals.test.mjs       # 策略买卖建议与加权汇总
node tests/client.test.mjs        # 用 react-dom/server 渲染页面各面板
node tests/custom.test.mjs        # 自定义券商数据源（本地假接口）
node tests/llm.test.mjs           # 提示词与结果解析
node tests/routes.test.mjs        # 路由 + SSE + 设置（内置假模型服务）
node tests/tools.test.mjs         # 两个聊天工具的定义与数据读取
node tests/package.test.mjs       # 清单、locale、图标、详情图
bash tests/run-python-bridge.sh   # 真实 Python 桥 + 桩 akshare（无需联网）
bash tests/run-baostock-bridge.sh # 真实 Python 进程 + 桩 baostock（不消耗查询额度）
```

此外还有一套无头浏览器验证（`测试区/tests/browser-check.mjs` 等），会真的打开页面、跑一次分析、画线、开设置并截图。

## 已知限制

- **只做研究辅助**：模型会犯错；预测是概率推演，不是价格承诺。
- AKShare 是第三方库，上游接口变动可能导致某个能力失败；此时插件会降级到东财直连或示例数据，并在界面上说明数据来源与降级原因。
- 新闻与公告目前覆盖 A 股；港美股只有行情与 K 线。
- 手绘线保存在浏览器 `localStorage`（按 `市场+代码`），换浏览器或清缓存会丢。
- 思路过程是否出现取决于模型是否返回推理字段。
- 分钟级 K 线的可得区间由数据源决定；页面不做分时逐笔。

## 许可证

MIT，见 [LICENSE](LICENSE)。

## English summary

`dsh-stock-ai-analyst` is a DeepSeek Harness plugin that adds a standalone stock analysis page: hand-drawn candlestick charts with MA/BOLL/MACD, AKShare (or Eastmoney / sample) market data, financial reports and news, and an AI trend report with reasons plus a forecast path drawn on the same axis — powered by your own OpenAI-compatible model key. The key stays in `$DSH_HOME/stock-ai-analyst/settings.json`; the browser never sees it. Not investment advice. MIT licensed.
