#!/usr/bin/env python3
"""BaoStock bridge for the stock AI analyst plugin.

BaoStock is a free, login-based A-share data library. It differs from AKShare in
two ways that matter here:

* everything happens after `bs.login()` and before `bs.logout()`, and the library
  prints "login success!" to stdout — which would corrupt this JSON-lines pipe,
  so every call runs with stdout redirected to stderr;
* result sets are cursors (`while rs.next(): rs.get_row_data()`), and there are
  no news or realtime quotes at all, only end-of-day bars and fundamentals.

The Host speaks the same line-delimited protocol as the AKShare bridge, so the
two are interchangeable behind `lib/providers/*`.
"""

from __future__ import annotations

import contextlib
import json
import sys
import traceback
from datetime import datetime, timedelta

for stream in (sys.stdin, sys.stdout):
    try:
        stream.reconfigure(encoding="utf-8", errors="replace")
    except Exception:  # pragma: no cover
        pass

STATE = {"bs": None, "logged_in": False, "version": None}

# BaoStock asks callers to be gentle. One request never issues more than
# MAX_CALLS data queries, and repeated quarters are served from a cache for the
# life of the process, so analysing the same symbol twice costs nothing extra.
MAX_CALLS = 8
QUERY_CACHE = {}
QUERY_COUNT = {"n": 0}

FREQUENCY = {
    "day": "d",
    "week": "w",
    "month": "m",
    "60m": "60",
    "30m": "30",
    "15m": "15",
    "5m": "5",
}
ADJUST = {"qfq": "2", "hfq": "1", "none": "3", "": "3"}
DAILY_FIELDS = (
    "date,code,open,high,low,close,preclose,volume,amount,turn,tradestatus,pctChg,peTTM,pbMRQ,isST"
)
MINUTE_FIELDS = "date,time,code,open,high,low,close,volume,amount,adjustflag"


def emit(payload) -> None:
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def load_baostock():
    if STATE["bs"] is not None:
        return STATE["bs"]
    import baostock as bs  # noqa: PLC0415 - imported lazily so --selftest can report a clean error

    STATE["bs"] = bs
    STATE["version"] = getattr(bs, "__version__", "unknown")
    return bs


@contextlib.contextmanager
def quiet():
    """BaoStock prints progress on stdout; send it to stderr instead."""
    with contextlib.redirect_stdout(sys.stderr):
        yield


def login():
    bs = load_baostock()
    if STATE["logged_in"]:
        return bs
    with quiet():
        result = bs.login()
    if getattr(result, "error_code", "1") != "0":
        raise RuntimeError(f"BaoStock 登录失败：{getattr(result, 'error_msg', 'unknown')}")
    STATE["logged_in"] = True
    return bs


def logout():
    if STATE["logged_in"] and STATE["bs"] is not None:
        with quiet():
            try:
                STATE["bs"].logout()
            except Exception:
                pass
        STATE["logged_in"] = False


def fetch(cursor):
    """Drain a BaoStock cursor into a list of dicts."""
    if getattr(cursor, "error_code", "1") != "0":
        raise RuntimeError(f"BaoStock 查询失败：{getattr(cursor, 'error_msg', 'unknown')}")
    fields = list(getattr(cursor, "fields", []) or [])
    rows = []
    with quiet():
        while cursor.next():
            rows.append(dict(zip(fields, cursor.get_row_data())))
    return rows


def budget():
    QUERY_COUNT["n"] = 0


def cached(key, producer):
    """Run one BaoStock query, respecting the per-request budget."""
    if key in QUERY_CACHE:
        return QUERY_CACHE[key]
    if QUERY_COUNT["n"] >= MAX_CALLS:
        raise RuntimeError(f"BaoStock 单次请求最多 {MAX_CALLS} 次查询，已停止继续取数")
    QUERY_COUNT["n"] += 1
    value = producer()
    QUERY_CACHE[key] = value
    return value


def code_of(symbol: str, market: str = "cn") -> str:
    """`600519` → `sh.600519`; a code that already carries a prefix is kept."""
    text = str(symbol or "").strip().lower()
    if "." in text:
        return text
    if market == "sh" or text.startswith(("6", "9", "5", "000001")) and text.startswith(("6", "9", "5")):
        return f"sh.{text}"
    if text.startswith(("6", "9", "5")):
        return f"sh.{text}"
    if text.startswith(("0", "3", "1", "2")):
        return f"sz.{text}"
    if text.startswith(("4", "8")):
        return f"bj.{text}"
    return f"sh.{text}"


def number(value):
    try:
        text = str(value).strip()
        if text in ("", "-", "--", "None", "nan"):
            return None
        return float(text)
    except Exception:
        return None


def market_of_code(code: str) -> str:
    if code.startswith("sh."):
        return "sh"
    if code.startswith("sz."):
        return "sz"
    if code.startswith("bj."):
        return "bj"
    return "cn"


# --------------------------------------------------------------------------- #
# commands
# --------------------------------------------------------------------------- #

def cmd_ping(args):
    bs = login()
    return {"version": STATE["version"], "module": getattr(bs, "__file__", ""), "loggedIn": STATE["logged_in"]}


def cmd_kline(args):
    bs = login()
    symbol = str(args.get("symbol", "")).strip()
    if not symbol:
        raise ValueError("symbol is required")
    if (args.get("market") or "cn").lower() in ("hk", "us"):
        raise ValueError("BaoStock 只覆盖 A 股（沪深京）")
    code = code_of(symbol, args.get("market") or "cn")
    period = str(args.get("period") or "day")
    frequency = FREQUENCY.get(period, "d")
    adjust = ADJUST.get(str(args.get("adjust") or "qfq"), "2")
    count = int(args.get("count") or 320)
    is_minute = frequency in ("5", "15", "30", "60")

    end = datetime.now()
    span_days = max(count * 4, 400) if not is_minute else max(count * 3, 60)
    start = end - timedelta(days=span_days)
    fields = MINUTE_FIELDS if is_minute else DAILY_FIELDS
    rows = fetch(bs.query_history_k_data_plus(
        code,
        fields,
        start_date=start.strftime("%Y-%m-%d"),
        end_date=end.strftime("%Y-%m-%d"),
        frequency=frequency,
        adjustflag=adjust,
    ))

    candles = []
    for row in rows:
        close = number(row.get("close"))
        if close is None:
            continue
        if not is_minute and str(row.get("tradestatus", "1")) == "0":
            continue  # suspended
        stamp = row.get("date", "")
        if is_minute and row.get("time"):
            raw = str(row["time"]).zfill(6)
            stamp = f"{stamp} {raw[0:2]}:{raw[2:4]}"
        candles.append({
            "date": stamp,
            "open": number(row.get("open")),
            "high": number(row.get("high")),
            "low": number(row.get("low")),
            "close": close,
            "volume": number(row.get("volume")) or 0.0,
            "amount": number(row.get("amount")),
        })
    candles.sort(key=lambda candle: candle["date"])
    candles = candles[-count:]
    if not candles:
        raise ValueError(f"BaoStock 没有返回 {code} 的 K 线")

    name = ""
    try:
        basic = fetch(bs.query_stock_basic(code=code))
        if basic:
            name = basic[0].get("code_name", "")
    except Exception:
        pass

    return {
        "symbol": symbol,
        "market": market_of_code(code),
        "period": period,
        "adjust": str(args.get("adjust") or "qfq"),
        "source": f"baostock {STATE['version']}",
        "name": name,
        "candles": candles,
        "note": "BaoStock 只有日/周/月/分钟 K 线，没有实时快照",
    }


def cmd_quote(args):
    bs = login()
    symbol = str(args.get("symbol", "")).strip()
    code = code_of(symbol, args.get("market") or "cn")
    end = datetime.now()
    start = end - timedelta(days=20)
    rows = fetch(bs.query_history_k_data_plus(
        code,
        "date,open,high,low,close,preclose,volume,amount,pctChg,turn,peTTM,pbMRQ",
        start_date=start.strftime("%Y-%m-%d"),
        end_date=end.strftime("%Y-%m-%d"),
        frequency="d",
        adjustflag="3",
    ))
    # Sort explicitly: a cursor's order is not part of BaoStock's contract, and
    # a suspended bar (close 0) would otherwise become "the latest price".
    rows = [
        row for row in rows
        if number(row.get("close")) not in (None, 0) and str(row.get("tradestatus", "1")) != "0"
    ]
    rows.sort(key=lambda row: str(row.get("date", "")))
    if not rows:
        raise ValueError(f"BaoStock 没有 {code} 的收盘数据")
    last = rows[-1]
    previous = rows[-2] if len(rows) > 1 else last
    name = ""
    try:
        basic = fetch(bs.query_stock_basic(code=code))
        if basic:
            name = basic[0].get("code_name", "")
    except Exception:
        pass
    return {
        "symbol": symbol,
        "market": market_of_code(code),
        "name": name,
        "price": number(last.get("close")),
        "open": number(last.get("open")),
        "high": number(last.get("high")),
        "low": number(last.get("low")),
        "previousClose": number(last.get("preclose")) or number(previous.get("close")),
        "volume": number(last.get("volume")),
        "amount": number(last.get("amount")),
        "changePercent": number(last.get("pctChg")),
        "turnoverRate": number(last.get("turn")),
        "pe": number(last.get("peTTM")),
        "pb": number(last.get("pbMRQ")),
        "asOf": last.get("date"),
        "source": f"baostock {STATE['version']}",
        "note": "BaoStock 为收盘数据，不是盘中实时价",
    }


def cmd_profile(args):
    bs = login()
    symbol = str(args.get("symbol", "")).strip()
    code = code_of(symbol, args.get("market") or "cn")
    basic = fetch(bs.query_stock_basic(code=code))
    if not basic:
        raise ValueError(f"BaoStock 没有 {code} 的基础信息")
    info = basic[0]
    industry = ""
    try:
        rows = fetch(bs.query_stock_industry(code=code))
        if rows:
            industry = rows[0].get("industry", "") or ""
    except Exception:
        pass
    return {
        "symbol": symbol,
        "market": market_of_code(code),
        "name": info.get("code_name", ""),
        "industry": industry,
        "listingDate": info.get("ipoDate", ""),
        "status": info.get("status", ""),
        "type": info.get("type", ""),
        "source": f"baostock {STATE['version']}",
    }


def _quarters(count: int = 8):
    today = datetime.now()
    year, quarter = today.year, (today.month - 1) // 3 + 1
    out = []
    for _ in range(count + 2):
        out.append((year, quarter))
        quarter -= 1
        if quarter == 0:
            quarter = 4
            year -= 1
    return out


def cmd_financials(args):
    bs = login()
    symbol = str(args.get("symbol", "")).strip()
    if (args.get("market") or "cn").lower() != "cn":
        return {"symbol": symbol, "market": args.get("market"), "reports": [], "note": "BaoStock 只覆盖 A 股"}
    code = code_of(symbol, args.get("market") or "cn")
    # Two queries per quarter, and the balance sheet only for the newest one:
    # the budget matters more than completeness here.
    wanted = max(1, min(int(args.get("count") or 6), 5))
    budget()
    reports = []
    for index, (year, quarter) in enumerate(_quarters(wanted)):
        try:
            profit = cached(
                (code, year, quarter, "profit"),
                lambda: fetch(bs.query_profit_data(code=code, year=year, quarter=quarter)),
            )
        except RuntimeError as error:
            if "最多" in str(error):
                break
            continue
        if not profit:
            continue
        row = profit[0]
        growth = {}
        balance = {}
        operation = {}
        try:
            rows = cached(
                (code, year, quarter, "growth"),
                lambda: fetch(bs.query_growth_data(code=code, year=year, quarter=quarter)),
            )
            if rows:
                growth = rows[0]
        except Exception:
            pass
        if index == 0:
            try:
                rows = cached(
                    (code, year, quarter, "balance"),
                    lambda: fetch(bs.query_balance_data(code=code, year=year, quarter=quarter)),
                )
                if rows:
                    balance = rows[0]
            except Exception:
                pass
            try:
                rows = cached(
                    (code, year, quarter, "operation"),
                    lambda: fetch(bs.query_operation_data(code=code, year=year, quarter=quarter)),
                )
                if rows:
                    operation = rows[0]
            except Exception:
                pass
        reports.append({
            "date": f"{year}-Q{quarter}",
            "净资产收益率(%)": scale(number(row.get("roeAvg"))),
            "每股收益(元)": number(row.get("epsTTM")),
            "净利润(元)": number(row.get("netProfit")),
            "销售毛利率(%)": scale(number(row.get("gpMargin"))),
            "销售净利率(%)": scale(number(row.get("npMargin"))),
            "营收同比(%)": scale(number(growth.get("YOYEquity"))),
            "净利同比(%)": scale(number(growth.get("YOYNI"))),
            "资产负债率(%)": scale(number(balance.get("liabilityToAsset"))),
            "流动比率": number(balance.get("currentRatio")),
            "总资产周转率": number(operation.get("assetTurnRatio")),
        })
        if len(reports) >= wanted:
            break
    return {
        "symbol": symbol,
        "market": "cn",
        "reports": reports,
        "queries": QUERY_COUNT["n"],
        "source": f"baostock {STATE['version']}",
        "note": f"BaoStock 财务数据按季度提供，比率已换算为百分数；本次共 {QUERY_COUNT['n']} 次查询（上限 {MAX_CALLS}）",
    }


def scale(value):
    """BaoStock returns ratios as fractions; the page shows percent."""
    if value is None:
        return None
    return round(value * 100, 4) if abs(value) <= 1.5 else value


def cmd_news(args):
    # BaoStock has no news feed at all: say so instead of pretending.
    return {
        "symbol": str(args.get("symbol", "")),
        "market": str(args.get("market") or "cn"),
        "items": [],
        "source": "baostock",
        "note": "BaoStock 不提供新闻，插件会改用 AKShare 或东方财富的新闻源",
    }


COMMANDS = {
    "ping": cmd_ping,
    "kline": cmd_kline,
    "quote": cmd_quote,
    "profile": cmd_profile,
    "financials": cmd_financials,
    "news": cmd_news,
}


def handle(request):
    handler = COMMANDS.get(request.get("cmd"))
    if handler is None:
        raise ValueError(f"unknown command: {request.get('cmd')}")
    return handler(request.get("args") or {})


def selftest() -> int:
    try:
        info = cmd_ping({})
    except Exception as error:  # noqa: BLE001
        emit({"selftest": False, "error": f"{type(error).__name__}: {error}"})
        return 1
    emit({"selftest": True, **info})
    return 0


def main() -> int:
    if "--selftest" in sys.argv:
        return selftest()
    emit({"ready": True, "provider": "baostock"})
    try:
        for line in sys.stdin:
            line = line.strip()
            if not line:
                continue
            request_id = None
            try:
                request = json.loads(line)
                request_id = request.get("id")
                data = handle(request)
                emit({"id": request_id, "ok": True, "data": data})
            except Exception as error:  # noqa: BLE001 - one bad request must not kill the bridge
                emit({
                    "id": request_id,
                    "ok": False,
                    "error": f"{type(error).__name__}: {error}",
                    "trace": traceback.format_exc(limit=4)[-1200:],
                })
    finally:
        logout()
    return 0


if __name__ == "__main__":
    sys.exit(main())
