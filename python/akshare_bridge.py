#!/usr/bin/env python3
"""AKShare bridge for the stock AI analyst plugin.

The Host starts this script once, keeps it alive, and exchanges one JSON object
per line with it (JSON Lines on stdin/stdout). Every request carries an `id`
that the reply repeats, so replies can be matched out of order. A reply is
either `{"id", "ok": true, "data": ...}` or `{"id", "ok": false, "error": ...}`.

The bridge owns everything AKShare-specific: which function answers which
capability, which column names a version uses, and what a "period" means. The
Host only speaks the normalized shapes documented in `COMMANDS`.

Run it by hand to debug:  python akshare_bridge.py --selftest
"""

from __future__ import annotations

import json
import sys
import traceback
from datetime import datetime, timedelta

# Windows consoles default to a legacy code page; force UTF-8 on both pipes so
# Chinese column names and stock names survive the round trip.
for stream in (sys.stdin, sys.stdout):
    try:
        stream.reconfigure(encoding="utf-8", errors="replace")
    except Exception:  # pragma: no cover - only on exotic streams
        pass

STATE = {"ak": None, "version": None}


def emit(payload) -> None:
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def load_akshare():
    if STATE["ak"] is not None:
        return STATE["ak"]
    import akshare as ak  # noqa: PLC0415 - imported lazily so --selftest can report a clean error

    STATE["ak"] = ak
    STATE["version"] = getattr(ak, "__version__", "unknown")
    return ak


# --------------------------------------------------------------------------- #
# helpers
# --------------------------------------------------------------------------- #

def to_float(value):
    try:
        if value is None:
            return None
        if isinstance(value, str):
            value = value.replace(",", "").replace("%", "").strip()
            if value in ("", "-", "--", "None", "nan"):
                return None
        number = float(value)
        if number != number:  # NaN
            return None
        return number
    except Exception:
        return None


def pick(row, *names):
    """First present, non-null value among `names` (column aliases)."""
    for name in names:
        if name in row:
            value = row[name]
            if value is not None and value == value:
                return value
    return None


def record(row):
    """A pandas row (or a plain mapping) as a plain dict keyed by its columns."""
    keys = getattr(row, "index", None)
    if keys is not None and not isinstance(row, dict):
        return {str(key): row[key] for key in keys}
    return {str(key): value for key, value in dict(row).items()}


def fmt_date(value) -> str:
    if value is None:
        return ""
    if isinstance(value, str):
        return value.strip().replace("/", "-")[:19]
    if isinstance(value, (datetime,)):
        return value.strftime("%Y-%m-%d")
    if hasattr(value, "strftime"):
        return value.strftime("%Y-%m-%d")
    text = str(value).strip()
    if len(text) >= 8 and text[:8].isdigit():
        return f"{text[:4]}-{text[4:6]}-{text[6:8]}"
    return text.replace("/", "-")[:19]


def normalize_candles(rows, date_keys, open_keys, high_keys, low_keys, close_keys, volume_keys, amount_keys):
    candles = []
    for row in rows:
        data = record(row)
        close = to_float(pick(data, *close_keys))
        if close is None:
            continue
        candles.append({
            "date": fmt_date(pick(data, *date_keys)),
            "open": to_float(pick(data, *open_keys)),
            "high": to_float(pick(data, *high_keys)),
            "low": to_float(pick(data, *low_keys)),
            "close": close,
            "volume": to_float(pick(data, *volume_keys)) or 0.0,
            "amount": to_float(pick(data, *amount_keys)),
        })
    candles.sort(key=lambda candle: candle["date"])
    return candles


def resolve_period(period: str):
    """Map the UI period token to (kind, akshare period string)."""
    token = (period or "day").lower()
    if token in ("day", "daily", "d", "1d"):
        return "daily", "daily"
    if token in ("week", "weekly", "w", "1w"):
        return "daily", "weekly"
    if token in ("month", "monthly", "m", "1m"):
        return "daily", "monthly"
    if token in ("60m", "60", "1h", "60min"):
        return "minute", "60"
    if token in ("30m", "30", "30min"):
        return "minute", "30"
    if token in ("15m", "15", "15min"):
        return "minute", "15"
    if token in ("5m", "5", "5min"):
        return "minute", "5"
    return "daily", "daily"


def resolve_fn(*names):
    """First AKShare function that exists under any of `names`.

    AKShare renames its functions between releases (`stock_zh_a_hist` became
    `stock_zh_a_hist_em`), so every capability resolves through an alias list
    instead of one hard-coded name.
    """
    ak = load_akshare()
    for name in names:
        candidate = getattr(ak, name, None)
        if callable(candidate):
            return candidate, name
    raise AttributeError(f"none of these AKShare functions exist: {', '.join(names)}")


def adjust_of(args) -> str:
    adjust = (args.get("adjust") or "qfq").lower()
    return "" if adjust in ("none", "bfq", "") else adjust


def market_prefix(market: str, symbol: str) -> str:
    market = (market or "cn").lower()
    if market == "hk":
        return "hk"
    if market in ("us", "usa"):
        return "us"
    return "cn"


def cn_market_of(symbol: str) -> str:
    """'sh' or 'sz' from a six-digit A-share code."""
    symbol = str(symbol).strip()
    if symbol.startswith(("6", "9", "5")):
        return "sh"
    if symbol.startswith(("0", "3", "1", "2")):
        return "sz"
    if symbol.startswith(("4", "8")):
        return "bj"
    return "sh"


# --------------------------------------------------------------------------- #
# commands
# --------------------------------------------------------------------------- #

def cmd_ping(args):
    ak = load_akshare()
    return {"version": STATE["version"], "akshare": getattr(ak, "__file__", "")}


def cmd_kline(args):
    ak = load_akshare()
    symbol = str(args.get("symbol", "")).strip()
    if not symbol:
        raise ValueError("symbol is required")
    market = market_prefix(args.get("market"), symbol)
    adjust = args.get("adjust") or "qfq"
    limit = int(args.get("count") or 320)
    kind, period = resolve_period(args.get("period"))
    name = ""

    adjust_token = adjust_of(args)
    if market == "cn":
        end = datetime.now()
        start = end - timedelta(days=max(limit * 4, 600) if kind == "daily" else max(limit * 4, 150))
        if kind == "minute":
            hist_minute, _ = resolve_fn("stock_zh_a_hist_min_em")
            frame = hist_minute(
                symbol=symbol, period=period, adjust=adjust_token,
                start_date="1990-01-01 09:30:00", end_date="2050-01-01 15:00:00",
            )
            candles = normalize_candles(
                frame.to_dict("records"),
                ("时间", "日期"), ("开盘",), ("最高",), ("最低",), ("收盘",), ("成交量",), ("成交额",),
            )
        else:
            hist, _ = resolve_fn("stock_zh_a_hist_em", "stock_zh_a_hist", "stock_zh_a_hist_tx", "stock_zh_a_hist_sina")
            frame = hist(
                symbol=symbol, period=period, start_date=start.strftime("%Y%m%d"),
                end_date=end.strftime("%Y%m%d"), adjust=adjust_token,
            )
            candles = normalize_candles(
                frame.to_dict("records"),
                ("日期", "时间"), ("开盘",), ("最高",), ("最低",), ("收盘",), ("成交量",), ("成交额",),
            )
    elif market == "hk":
        hist, _ = resolve_fn("stock_hk_hist_em", "stock_hk_daily", "stock_hk_hist_sina")
        frame = hist(
            symbol=symbol, period=period, start_date="19700101",
            end_date=(datetime.now() + timedelta(days=1)).strftime("%Y%m%d"), adjust=adjust_token,
        )
        candles = normalize_candles(
            frame.to_dict("records"),
            ("日期", "date"), ("开盘", "open"), ("最高", "high"), ("最低", "low"), ("收盘", "close"), ("成交量", "volume"), ("成交额", "amount"),
        )
    else:
        hist, _ = resolve_fn("stock_us_hist_em", "stock_us_daily")
        frame = None
        last_error = None
        candidates = [symbol.upper()] if "." in symbol else [f"105.{symbol.upper()}", f"106.{symbol.upper()}", f"107.{symbol.upper()}"]
        for candidate_symbol in candidates:
            try:
                frame = hist(
                    symbol=candidate_symbol, period=period, start_date="19700101",
                    end_date=(datetime.now() + timedelta(days=1)).strftime("%Y%m%d"), adjust=adjust_token,
                )
                if frame is not None and len(frame) > 0:
                    break
            except Exception as error:  # noqa: BLE001 - try the next exchange prefix
                last_error = error
                frame = None
        if frame is None:
            raise ValueError(f"AKShare returned no US candles for {symbol}: {last_error}")
        candles = normalize_candles(
            frame.to_dict("records"),
            ("日期", "date"), ("开盘", "open"), ("最高", "high"), ("最低", "low"), ("收盘", "close"), ("成交量", "volume"), ("成交额", "amount"),
        )

    if not candles:
        raise ValueError(f"AKShare returned no candles for {symbol} ({market})")
    candles = candles[-limit:]
    try:
        info = cmd_profile({"symbol": symbol, "market": market})
        name = info.get("name") or ""
    except Exception:
        name = ""
    return {
        "symbol": symbol,
        "market": market,
        "period": args.get("period") or "day",
        "adjust": adjust,
        "source": f"akshare {STATE['version']}",
        "name": name,
        "candles": candles,
    }


def cmd_quote(args):
    ak = load_akshare()
    symbol = str(args.get("symbol", "")).strip()
    market = market_prefix(args.get("market"), symbol)
    if market == "cn":
        frame = ak.stock_bid_ask_em(symbol=symbol)
        items = {str(row["item"]): row["value"] for _, row in frame.iterrows()} if hasattr(frame, "iterrows") else {}
        return {
            "symbol": symbol,
            "market": market,
            "price": to_float(items.get("最新")),
            "changePercent": to_float(items.get("涨幅")),
            "open": to_float(items.get("今开")),
            "high": to_float(items.get("最高")),
            "low": to_float(items.get("最低")),
            "previousClose": to_float(items.get("昨收")),
            "volume": to_float(items.get("总手")),
            "amount": to_float(items.get("金额")),
            "source": f"akshare {STATE['version']}",
        }
    frame = ak.stock_hk_spot_em() if market == "hk" else ak.stock_us_spot_em()
    code_column = "代码" if market == "hk" else "代码"
    matched = frame[frame[code_column].astype(str).str.contains(symbol, case=False, na=False)]
    if matched.empty:
        raise ValueError(f"quote not found for {symbol}")
    data = record(matched.iloc[0])
    return {
        "symbol": symbol,
        "market": market,
        "name": pick(data, "名称"),
        "price": to_float(pick(data, "最新价")),
        "changePercent": to_float(pick(data, "涨跌幅")),
        "open": to_float(pick(data, "今开", "开盘价")),
        "high": to_float(pick(data, "最高", "最高价")),
        "low": to_float(pick(data, "最低", "最低价")),
        "previousClose": to_float(pick(data, "昨收")),
        "source": f"akshare {STATE['version']}",
    }


def cmd_profile(args):
    ak = load_akshare()
    symbol = str(args.get("symbol", "")).strip()
    market = market_prefix(args.get("market"), symbol)
    if market != "cn":
        return {"symbol": symbol, "market": market, "name": symbol}
    frame = ak.stock_individual_info_em(symbol=symbol)
    items = {str(row["item"]): row["value"] for _, row in frame.iterrows()}
    return {
        "symbol": symbol,
        "market": market,
        "name": items.get("股票简称") or items.get("简称"),
        "industry": items.get("行业"),
        "listingDate": fmt_date(items.get("上市时间")),
        "totalMarketCap": to_float(items.get("总市值")),
        "floatMarketCap": to_float(items.get("流通市值")),
        "totalShares": to_float(items.get("总股本")),
        "floatShares": to_float(items.get("流通股")),
        "source": f"akshare {STATE['version']}",
    }


FINANCIAL_COLUMNS = [
    "日期",
    "摊薄每股收益(元)",
    "加权每股收益(元)",
    "每股净资产_调整后(元)",
    "每股经营性现金流(元)",
    "净资产收益率(%)",
    "主营业务收入增长率(%)",
    "净利润增长率(%)",
    "资产负债率(%)",
    "销售毛利率(%)",
    "总资产利润率(%)",
]


def financial_row(data, index):
    """Whitelisted columns when present, else the first readable numbers.

    AKShare's indicator table has ~90 columns whose names drift between
    releases, so a hard whitelist alone would silently return an empty report.
    """
    report = {"date": fmt_date(pick(data, "日期", "报告期", "date"))}
    filled = 0
    for column in FINANCIAL_COLUMNS[1:]:
        value = to_float(data.get(column))
        report[column] = value
        if value is not None:
            filled += 1
    if filled == 0:
        for column, raw in data.items():
            if column in ("日期", "报告期", "date"):
                continue
            value = to_float(raw)
            if value is None:
                continue
            report[str(column)] = value
            filled += 1
            if filled >= 14:
                break
    return report


def cmd_financials(args):
    ak = load_akshare()
    symbol = str(args.get("symbol", "")).strip()
    market = market_prefix(args.get("market"), symbol)
    if market != "cn":
        return {"symbol": symbol, "market": market, "reports": [], "note": "financial reports are only available for A-shares"}
    start_year = str(args.get("startYear") or (datetime.now().year - 2))
    indicator, _ = resolve_fn("stock_financial_analysis_indicator", "stock_financial_analysis_indicator_em")
    frame = indicator(symbol=symbol, start_year=start_year)
    reports = [financial_row(record(row), index) for index, row in enumerate(frame.to_dict("records"))]
    reports = [report for report in reports if report.get("date")]
    reports.sort(key=lambda item: item["date"], reverse=True)
    reports = reports[: int(args.get("count") or 8)]
    return {"symbol": symbol, "market": market, "reports": reports, "source": f"akshare {STATE['version']}"}


def cmd_news(args):
    ak = load_akshare()
    symbol = str(args.get("symbol", "")).strip()
    market = market_prefix(args.get("market"), symbol)
    count = int(args.get("count") or 12)
    if market != "cn":
        return {"symbol": symbol, "market": market, "items": [], "note": "news is only fetched for A-shares"}
    news_fn, _ = resolve_fn("stock_news_em")
    frame = news_fn(symbol=symbol)
    items = []
    for row in frame.to_dict("records")[:count]:
        data = record(row)
        items.append({
            "title": pick(data, "新闻标题", "标题"),
            "summary": (pick(data, "新闻内容", "内容") or "")[:400],
            "publishedAt": fmt_date(pick(data, "发布时间", "时间")),
            "source": pick(data, "文章来源", "来源"),
            "url": pick(data, "新闻链接", "链接"),
            "keywords": pick(data, "关键词"),
        })
    items = [item for item in items if item.get("title")]
    return {"symbol": symbol, "market": market, "items": items, "source": f"akshare {STATE['version']}"}


def cmd_fundflow(args):
    ak = load_akshare()
    symbol = str(args.get("symbol", "")).strip()
    market = market_prefix(args.get("market"), symbol)
    if market != "cn":
        return {"symbol": symbol, "market": market, "points": []}
    flow, _ = resolve_fn("stock_fund_flow_individual_hist_em", "stock_individual_fund_flow")
    try:
        frame = flow(stock=symbol, market=cn_market_of(symbol))
    except TypeError:
        frame = flow(symbol=symbol, market=cn_market_of(symbol))
    rows = frame.to_dict("records")[-10:]
    points = []
    for row in rows:
        data = record(row)
        points.append({
            "date": fmt_date(pick(data, "日期")),
            "mainNetInflow": to_float(pick(data, "主力净流入-净额", "主力净流入")),
            "mainNetRatio": to_float(pick(data, "主力净流入-净占比", "主力净流入占比")),
            "close": to_float(pick(data, "收盘价", "收盘")),
            "changePercent": to_float(pick(data, "涨跌幅")),
        })
    return {"symbol": symbol, "market": market, "points": points, "source": f"akshare {STATE['version']}"}


COMMANDS = {
    "ping": cmd_ping,
    "kline": cmd_kline,
    "quote": cmd_quote,
    "profile": cmd_profile,
    "financials": cmd_financials,
    "news": cmd_news,
    "fundflow": cmd_fundflow,
}


def handle(request):
    command = request.get("cmd")
    handler = COMMANDS.get(command)
    if handler is None:
        raise ValueError(f"unknown command: {command}")
    return handler(request.get("args") or {})


def selftest() -> int:
    try:
        ak = load_akshare()
    except Exception as error:  # noqa: BLE001 - a missing dependency is the point of the test
        emit({"selftest": False, "error": f"{type(error).__name__}: {error}"})
        return 1
    emit({"selftest": True, "version": STATE["version"], "module": getattr(ak, "__file__", "")})
    return 0


def main() -> int:
    if "--selftest" in sys.argv:
        return selftest()
    emit({"ready": True, "pid": 0, "version": None})
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        request_id = None
        try:
            request = json.loads(line)
            request_id = request.get("id")
            if request.get("cmd") == "__version__":
                load_akshare()
                emit({"id": request_id, "ok": True, "data": {"version": STATE["version"]}})
                continue
            data = handle(request)
            emit({"id": request_id, "ok": True, "data": data})
        except Exception as error:  # noqa: BLE001 - one bad request must not kill the bridge
            emit({
                "id": request_id,
                "ok": False,
                "error": f"{type(error).__name__}: {error}",
                "trace": traceback.format_exc(limit=4)[-1200:],
            })
    return 0


if __name__ == "__main__":
    sys.exit(main())
