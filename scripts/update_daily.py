#!/usr/bin/env python3
"""Hybrid daily updater for the Memory Price Dashboard (GitHub Actions).

Fetches public, machine-readable sources and merges them into data/data.json
in its existing shape:

1. TrendForce public DRAM spot table
   https://www.trendforce.com/price/dram/dram_spot
   -> session-average spot observations for the 7 listed chips.
2. DRAMeXchange public DRAM & NAND Flash contract JSON feeds
   https://www.dramexchange.com/Home/HomePrice?Source=NationalDramContract
   https://www.dramexchange.com/Home/HomePrice?Source=NationalFlashContract
   -> monthly contract averages whenever DRAMeXchange rolls them over.
3. Equity quotes for MU, 000660.KS, 005930.KS
   -> Yahoo Finance chart API (cookie/crumb + query2/query1), with automatic
      fallback to Naver Stock API if Yahoo rate-limits (HTTP 429) or fails.

QoQ forecasts, HBM, RDIMM/LPDDR contract gaps, and the cycle signal remain
untouched for the fuller research sync. No values are invented: a row is
written only if it was parsed from a source response, and each source fails
independently and gracefully (warning + exit 0, no partial/garbage rows).

Stdlib only, so the workflow needs no pip installs.
"""
import argparse
import http.cookiejar
import json
import math
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone, timedelta
from html.parser import HTMLParser
from pathlib import Path

TRENDFORCE_URL = "https://www.trendforce.com/price/dram/dram_spot"
DRAMEXCHANGE_DRAM_CONTRACT_URL = (
    "https://www.dramexchange.com/Home/HomePrice?Source=NationalDramContract"
)
DRAMEXCHANGE_FLASH_CONTRACT_URL = (
    "https://www.dramexchange.com/Home/HomePrice?Source=NationalFlashContract"
)
DRAMEXCHANGE_DRAM_REF_URL = "https://www.dramexchange.com/Price/NationalContractDramDetail"
DRAMEXCHANGE_FLASH_REF_URL = "https://www.dramexchange.com/Price/NationalContractFlashDetail"

YAHOO_HOSTS = ("query2.finance.yahoo.com", "query1.finance.yahoo.com")
YAHOO_URL = "https://{host}/v8/finance/chart/{symbol}?range=5d&interval=1d"
YAHOO_COOKIE_URL = "https://fc.yahoo.com"
YAHOO_CRUMB_URL = "https://query2.finance.yahoo.com/v1/test/getcrumb"

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
HKT = timezone(timedelta(hours=8))

# TrendForce item label -> (category, item name as already used in data.json, note)
ITEM_MAP = {
    "DDR5 16Gb (2Gx8) 4800/5600": ("DDR5 DRAM", "DDR5 16Gb (2Gx8) 4800/5600 chip", "Session average, 18:10 GMT+8"),
    "DDR5 16Gb (2Gx8) eTT": ("DDR5 DRAM", "DDR5 16Gb eTT chip", "Session average"),
    "DDR4 16Gb (2Gx8) 3200": ("DDR4 DRAM", "DDR4 16Gb (2Gx8) 3200 chip", "Session average"),
    "DDR4 16Gb (2Gx8) eTT": ("DDR4 DRAM", "DDR4 16Gb eTT chip", "Session average"),
    "DDR4 8Gb (1Gx8) 3200": ("DDR4 DRAM", "DDR4 8Gb (1Gx8) 3200 chip", "Session average"),
    "DDR4 8Gb (1Gx8) eTT": ("DDR4 DRAM", "DDR4 8Gb eTT chip", "Session average"),
    "DDR3 4Gb 512Mx8 1600/1866": ("Conventional DRAM (all)", "DDR3 4Gb chip", "512Mx8 1600/1866 session average"),
}

# DRAMeXchange normalized show_name -> (category, item name in data.json, unit)
DRAM_CONTRACT_MAP = {
    "DDR5 8GB SO-DIMM": ("DDR5 DRAM", "8GB DDR5 SO-DIMM", "USD/module"),
    "DDR4 16GB SO-DIMM": ("DDR4 DRAM", "16GB DDR4 SO-DIMM", "USD/module"),
    "DDR4 16Gb 2Gx8": ("DDR4 DRAM", "DDR4 16Gb (2Gx8) 3200 chip", "USD/chip"),
    "DDR4 8Gb 1Gx8": ("DDR4 DRAM", "DDR4 8Gb (1Gx8) 3200 chip", "USD/chip"),
}

FLASH_CONTRACT_MAP = {
    "NAND 128Gb 16Gx8 MLC": ("NAND flash / SSD", "128Gb MLC NAND chip", "USD/chip"),
}

APPTYPE_MAP = {"M": "MLC", "S": "SLC", "T": "TLC"}

EQUITY_NAMES = {
    "MU": "Micron Technology, Inc.",
    "000660.KS": "SK Hynix Inc",
    "005930.KS": "Samsung Electronics Co Ltd",
}

NAVER_MAP = {
    "MU": ("world", "MU.O", "USD"),
    "000660.KS": ("krx", "000660", "KRW"),
    "005930.KS": ("krx", "005930", "KRW"),
}


def warn(msg):
    print(f"::warning::{msg}" if os.environ.get("GITHUB_ACTIONS") else f"WARNING: {msg}",
          file=sys.stderr)


def _fetch_curl(url, headers, timeout=25):
    cmd = ["curl", "-4", "-fsSL", "--max-time", str(timeout)]
    for k, v in headers.items():
        cmd.extend(["-H", f"{k}: {v}"])
    cmd.append(url)
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout + 5)
    if res.returncode != 0:
        detail = res.stderr.strip() or f"curl exited {res.returncode}"
        raise RuntimeError(detail)
    return res.stdout


def fetch(url, headers=None, timeout=25, retries=2, opener=None, curl_fallback=False):
    req_headers = {
        "User-Agent": UA,
        "Accept": "text/html,application/json,*/*",
        "Accept-Language": "en-US,en;q=0.9",
    }
    if headers:
        req_headers.update(headers)
    open_fn = opener.open if opener is not None else urllib.request.urlopen
    last = None
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers=req_headers)
            with open_fn(req, timeout=timeout) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as e:  # blocked, timeout, HTTP error: caller degrades
            last = e
            is_conn_err = not isinstance(e, urllib.error.HTTPError)
            if curl_fallback and is_conn_err and shutil.which("curl"):
                try:
                    return _fetch_curl(url, req_headers, timeout=timeout)
                except Exception as ce:
                    last = ce
            if isinstance(e, urllib.error.HTTPError) and e.code in (401, 403, 404, 429):
                break
            if attempt < retries:
                time.sleep(3 * (attempt + 1))
    raise last


class TableParser(HTMLParser):
    """Collect table rows as lists of cell text."""
    def __init__(self):
        super().__init__()
        self.rows, self._row, self._cell = [], None, None

    def handle_starttag(self, tag, attrs):
        if tag == "tr":
            self._row = []
        elif tag in ("td", "th") and self._row is not None:
            self._cell = []

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self._cell is not None:
            self._row.append(re.sub(r"\s+", " ", "".join(self._cell)).strip())
            self._cell = None
        elif tag == "tr" and self._row:
            self.rows.append(self._row)
            self._row = None

    def handle_data(self, data):
        if self._cell is not None:
            self._cell.append(data)


def fmt_date(dt):
    return dt.strftime("%d %b %Y").lstrip("0")


def _parse_num(val):
    if val is None or isinstance(val, bool):
        return None
    if isinstance(val, (int, float)):
        return float(val) if math.isfinite(val) else None
    s = re.sub(r"[,$\s%]", "", str(val))
    if not s:
        return None
    try:
        n = float(s)
        return n if math.isfinite(n) else None
    except ValueError:
        return None


def parse_trendforce(html):
    """Return list of 14-element observations, or raise ValueError."""
    m = re.search(r"Last Update\s+(\d{4})-(\d{2})-(\d{2})", html)
    if not m:
        raise ValueError("TrendForce 'Last Update' date not found (page changed/blocked?)")
    day = datetime(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    period = fmt_date(day)
    parser = TableParser()
    parser.feed(html)
    obs = []
    for row in parser.rows:
        if len(row) < 7 or row[0] not in ITEM_MAP:
            continue
        # Item | Daily High | Daily Low | Session High | Session Low | Session Average | Session Change
        try:
            value = float(row[5].replace(",", ""))
        except ValueError:
            continue
        chg_m = re.search(r"([+-]?\d+(?:\.\d+)?)\s*%", row[6])
        change = float(chg_m.group(1)) if chg_m else None
        if "▼" in row[6] and change is not None and change > 0:
            change = -change
        cat, item, note = ITEM_MAP[row[0]]
        obs.append([cat, item, "spot", period, value, "USD/chip", change,
                    None, None, "reported", note, "TrendForce", period, TRENDFORCE_URL])
    if not obs:
        raise ValueError("TrendForce table parsed but no known items found")
    return obs


def parse_dramexchange_contract(payload, item_map, ref_url, kind_label):
    """Parse DRAMeXchange HomePrice JSON list into 14-element contract observations."""
    if not isinstance(payload, list):
        raise ValueError(f"DRAMeXchange {kind_label}: expected JSON list")
    decimals = 2 if "dram" in kind_label.lower() else 3
    obs = []
    for row in payload:
        if not isinstance(row, dict):
            continue
        raw_name = str(row.get("show_name") or "")
        apptype = str(row.get("Apptype") or "").strip().upper()
        if "Speedns" in raw_name and apptype in APPTYPE_MAP:
            raw_name = raw_name.replace("Speedns", APPTYPE_MAP[apptype])
        name = re.sub(r"\s+", " ", raw_name).strip()
        if name not in item_map:
            continue
        day_m = re.match(r"(\d{4})-(\d{2})-(\d{2})", str(row.get("show_day") or ""))
        if not day_m:
            continue
        day = datetime(int(day_m.group(1)), int(day_m.group(2)), int(day_m.group(3)))
        period = day.strftime("%b %Y")
        source_date = fmt_date(day)
        avg = _parse_num(row.get("show_avg"))
        if avg is None or avg <= 0:
            continue
        value = round(avg, decimals)
        chg_raw = _parse_num(row.get("show_avg_change"))
        change = round(chg_raw, 2) if chg_raw is not None else None
        lo = _parse_num(row.get("show_lo"))
        hi = _parse_num(row.get("show_hi"))
        dur = row.get("show_duration")
        prefix = f"{dur}H monthly contract average" if dur in (1, 2) else "Monthly contract average"
        if lo is not None and hi is not None and lo > 0 and hi > 0:
            note = f"{prefix} (range ${lo:.2f}–${hi:.2f})"
        else:
            note = prefix
        cat, item, unit = item_map[name]
        obs.append([cat, item, "contract", period, value, unit, change,
                    None, None, "reported", note, "DRAMeXchange", source_date, ref_url])
    if not obs:
        raise ValueError(f"DRAMeXchange {kind_label}: parsed JSON but no mapped items found")
    return obs


def init_yahoo_session():
    """Prime a cookie jar and fetch a Yahoo Finance crumb (best effort)."""
    jar = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    try:
        fetch(YAHOO_COOKIE_URL, timeout=10, retries=0, opener=opener)
    except Exception:
        # fc.yahoo.com normally returns 404 while setting session cookies.
        pass
    crumb = ""
    try:
        raw = fetch(
            YAHOO_CRUMB_URL,
            headers={"Referer": "https://finance.yahoo.com/", "Accept": "text/plain,*/*"},
            timeout=10,
            retries=0,
            opener=opener,
        ).strip()
        if raw and "{" not in raw and "<" not in raw:
            crumb = raw
    except Exception:
        pass
    return opener, crumb


def fetch_yahoo_equity(symbol, opener=None, crumb=""):
    """Fetch Yahoo v8 chart JSON trying query2 then query1."""
    last = None
    for host in YAHOO_HOSTS:
        url = YAHOO_URL.format(host=host, symbol=urllib.parse.quote(symbol))
        if crumb:
            url += f"&crumb={urllib.parse.quote(crumb)}"
        try:
            body = fetch(
                url,
                headers={"Referer": "https://finance.yahoo.com/", "Accept": "application/json"},
                timeout=15,
                retries=0,
                opener=opener,
            )
            return json.loads(body)
        except Exception as e:
            last = e
    raise last


def parse_equity(symbol, payload):
    """Yahoo chart JSON -> equities[] entry, or raise ValueError."""
    result = payload["chart"]["result"][0]
    meta = result["meta"]
    price = meta.get("regularMarketPrice")
    if price is None:
        raise ValueError(f"{symbol}: no regularMarketPrice")
    closes = [c for c in result["indicators"]["quote"][0].get("close", []) if c is not None]
    prev = meta.get("previousClose")
    if prev is None and len(closes) >= 2:
        prev = closes[-2]
    if prev is None:
        prev = meta.get("chartPreviousClose")
    change_pct = round((price / prev - 1) * 100, 4) if prev else None
    ts = meta.get("regularMarketTime")
    as_of = (datetime.fromtimestamp(ts, tz=HKT).strftime("%Y-%m-%d")
             if ts else datetime.now(HKT).strftime("%Y-%m-%d"))
    return {
        "asOf": as_of,
        "changePct": change_pct,
        "currency": meta.get("currency"),
        "name": EQUITY_NAMES.get(symbol, symbol),
        "price": price,
        "symbol": symbol,
        "week52High": meta.get("fiftyTwoWeekHigh"),
        "week52Low": meta.get("fiftyTwoWeekLow"),
    }


def _extract_naver_52w(infos):
    hi = lo = None
    for item in infos or []:
        if not isinstance(item, dict):
            continue
        code = item.get("code")
        if code == "highPriceOf52Weeks":
            hi = _parse_num(item.get("value"))
        elif code == "lowPriceOf52Weeks":
            lo = _parse_num(item.get("value"))
    return hi, lo


def parse_naver_equity(symbol, basic_payload, integration_payload=None, existing_entry=None):
    """Naver Stock API JSON -> equities[] entry, or raise ValueError."""
    if symbol not in NAVER_MAP:
        raise ValueError(f"{symbol}: unsupported Naver symbol")
    market, _, currency = NAVER_MAP[symbol]
    if market == "world":
        price = _parse_num(basic_payload.get("closePriceRaw"))
        if price is None:
            price = _parse_num(basic_payload.get("closePrice"))
        change_pct = _parse_num(basic_payload.get("fluctuationsRatioRaw"))
        if change_pct is None:
            change_pct = _parse_num(basic_payload.get("fluctuationsRatio"))
        infos = basic_payload.get("stockItemTotalInfos") or []
    else:
        price = _parse_num(basic_payload.get("closePrice"))
        change_pct = _parse_num(basic_payload.get("fluctuationsRatio"))
        infos = (integration_payload or {}).get("totalInfos") or basic_payload.get("totalInfos") or []

    if price is None or price <= 0:
        raise ValueError(f"{symbol}: invalid Naver price")
    if change_pct is None:
        raise ValueError(f"{symbol}: invalid Naver changePct")

    traded = str(basic_payload.get("localTradedAt") or "")
    date_m = re.match(r"(\d{4}-\d{2}-\d{2})", traded)
    as_of = date_m.group(1) if date_m else datetime.now(HKT).strftime("%Y-%m-%d")

    w52_high, w52_low = _extract_naver_52w(infos)
    existing = existing_entry or {}
    if w52_high is None and existing.get("week52High") is not None:
        w52_high = max(float(existing["week52High"]), price)
    if w52_low is None and existing.get("week52Low") is not None:
        w52_low = min(float(existing["week52Low"]), price)

    return {
        "asOf": as_of,
        "changePct": round(change_pct, 4),
        "currency": currency,
        "name": EQUITY_NAMES.get(symbol, symbol),
        "price": price,
        "symbol": symbol,
        "week52High": w52_high,
        "week52Low": w52_low,
    }


def fetch_naver_equity(symbol, existing_entry=None):
    """Fetch quote from Naver Stock API (fallback for Yahoo HTTP 429)."""
    if symbol not in NAVER_MAP:
        raise ValueError(f"{symbol}: no Naver fallback mapping")
    market, code, _ = NAVER_MAP[symbol]
    hdrs = {"Referer": "https://m.stock.naver.com/", "Accept": "application/json"}
    if market == "world":
        basic = json.loads(fetch(f"https://api.stock.naver.com/stock/{code}/basic", headers=hdrs, timeout=15, retries=1))
        return parse_naver_equity(symbol, basic, None, existing_entry)
    basic = json.loads(fetch(f"https://m.stock.naver.com/api/stock/{code}/basic", headers=hdrs, timeout=15, retries=1))
    integration = None
    try:
        integration = json.loads(
            fetch(f"https://m.stock.naver.com/api/stock/{code}/integration", headers=hdrs, timeout=15, retries=1)
        )
    except Exception:
        pass
    return parse_naver_equity(symbol, basic, integration, existing_entry)


def merge_observations(existing, new_obs):
    """Replace same (category,item,kind,period) rows, append the rest.
    Returns (merged, added, updated)."""
    index = {(o[0], o[1], o[2], o[3]): i for i, o in enumerate(existing)}
    merged = list(existing)
    added = updated = 0
    for o in new_obs:
        key = (o[0], o[1], o[2], o[3])
        if key in index:
            if merged[index[key]] != o:
                merged[index[key]] = o
                updated += 1
        else:
            index[key] = len(merged)
            merged.append(o)
            added += 1
    return merged, added, updated


def update_snapshot_text(root, snapshot):
    """Update only the snapshot-date text in index.html/README (Phase 1 UI untouched)."""
    for rel, pattern in [
        ("index.html", r"(Static GitHub snapshot · )[^·<]+?( ·)"),
        ("README.md", r"(Static GitHub snapshot \()[^)]+?(\))"),
    ]:
        p = root / rel
        if not p.exists():
            continue
        text = p.read_text(encoding="utf-8")
        new = re.sub(pattern, rf"\g<1>{snapshot}\g<2>", text, count=1)
        if new != text:
            p.write_text(new, encoding="utf-8")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--root", default=str(Path(__file__).resolve().parent.parent))
    ap.add_argument("--dry-run", action="store_true", help="fetch/parse and report, write nothing")
    ap.add_argument("--trendforce-file", help="read TrendForce HTML from file instead of fetching (tests)")
    ap.add_argument("--dram-contract-file", help="read DRAMeXchange DRAM contract JSON from file (tests)")
    ap.add_argument("--flash-contract-file", help="read DRAMeXchange Flash contract JSON from file (tests)")
    ap.add_argument("--equity-dir", help="read <symbol>.json Yahoo payloads from dir instead of fetching (tests)")
    ap.add_argument("--naver-dir", help="read <symbol>.json Naver payloads from dir instead of fetching (tests)")
    args = ap.parse_args()
    root = Path(args.root)
    data_path = root / "data" / "data.json"
    data = json.loads(data_path.read_text(encoding="utf-8"))
    changed = False

    # 1) TrendForce spot table
    try:
        html = (Path(args.trendforce_file).read_text(encoding="utf-8")
                if args.trendforce_file else fetch(TRENDFORCE_URL, curl_fallback=True))
        new_obs = parse_trendforce(html)
        data["observations"], added, updated = merge_observations(data["observations"], new_obs)
        print(f"TrendForce: {len(new_obs)} rows parsed, {added} added, {updated} updated")
        changed = changed or bool(added or updated)
    except Exception as e:
        warn(f"TrendForce spot update skipped: {e}")

    # 2) DRAMeXchange public DRAM & NAND Flash contract JSON feeds
    dx_headers = {
        "Referer": "https://www.dramexchange.com/",
        "X-Requested-With": "XMLHttpRequest",
        "Accept": "application/json,*/*",
    }
    dx_sources = [
        ("DRAM contract", args.dram_contract_file, DRAMEXCHANGE_DRAM_CONTRACT_URL,
         DRAM_CONTRACT_MAP, DRAMEXCHANGE_DRAM_REF_URL),
        ("Flash contract", args.flash_contract_file, DRAMEXCHANGE_FLASH_CONTRACT_URL,
         FLASH_CONTRACT_MAP, DRAMEXCHANGE_FLASH_REF_URL),
    ]
    for idx, (label, file_arg, url, item_map, ref_url) in enumerate(dx_sources):
        try:
            if file_arg:
                payload = json.loads(Path(file_arg).read_text(encoding="utf-8"))
            else:
                if idx > 0:
                    time.sleep(1.0)
                payload = json.loads(fetch(url, headers=dx_headers, timeout=25, retries=1, curl_fallback=True))
            new_obs = parse_dramexchange_contract(payload, item_map, ref_url, label)
            data["observations"], added, updated = merge_observations(data["observations"], new_obs)
            print(f"DRAMeXchange {label}: {len(new_obs)} rows parsed, {added} added, {updated} updated")
            changed = changed or bool(added or updated)
        except Exception as e:
            warn(f"DRAMeXchange {label} update skipped: {e}")

    # 3) Equities (Yahoo cookie/crumb -> Naver fallback)
    equities = {e["symbol"]: e for e in data.get("equities", [])}
    yahoo_opener = None
    yahoo_crumb = ""
    if not args.equity_dir and not args.naver_dir:
        yahoo_opener, yahoo_crumb = init_yahoo_session()

    for idx, symbol in enumerate(EQUITY_NAMES):
        existing_entry = equities.get(symbol)
        entry = None
        source_used = None
        yahoo_err = None
        try:
            if args.naver_dir and not args.equity_dir:
                raise RuntimeError("skipped Yahoo (--naver-dir only)")
            if args.equity_dir:
                payload = json.loads((Path(args.equity_dir) / f"{symbol}.json").read_text(encoding="utf-8"))
            else:
                if idx > 0:
                    time.sleep(1.0)
                payload = fetch_yahoo_equity(symbol, opener=yahoo_opener, crumb=yahoo_crumb)
            entry = parse_equity(symbol, payload)
            source_used = "Yahoo"
        except Exception as e:
            yahoo_err = e

        if entry is None:
            try:
                if args.naver_dir:
                    n_dir = Path(args.naver_dir)
                    basic = json.loads((n_dir / f"{symbol}.json").read_text(encoding="utf-8"))
                    integ_path = n_dir / f"{symbol}_integration.json"
                    integ = json.loads(integ_path.read_text(encoding="utf-8")) if integ_path.exists() else None
                    entry = parse_naver_equity(symbol, basic, integ, existing_entry)
                elif not args.equity_dir:
                    entry = fetch_naver_equity(symbol, existing_entry)
                else:
                    raise yahoo_err
                source_used = "Naver"
            except Exception as ne:
                if args.naver_dir and not args.equity_dir:
                    warn(f"Equity {symbol} update skipped: {ne}")
                else:
                    warn(f"Equity {symbol} update skipped (Yahoo: {yahoo_err}; Naver: {ne})")
                continue

        if existing_entry != entry:
            equities[symbol] = entry
            changed = True
        print(f"Equity {symbol} [{source_used}]: {entry['price']} {entry['currency']} "
              f"({entry['changePct']}%) as of {entry['asOf']}")

    # Preserve existing equity order, append any new symbols at the end.
    order = [e["symbol"] for e in data.get("equities", [])]
    data["equities"] = [equities[s] for s in order if s in equities] + \
                       [equities[s] for s in equities if s not in order]

    if not changed:
        print("No changes; data.json left untouched.")
        return 0

    data["snapshotDate"] = fmt_date(datetime.now(HKT))
    if args.dry_run:
        print(f"Dry run: would write {len(data['observations'])} observations, "
              f"snapshot {data['snapshotDate']}")
        return 0
    tmp = data_path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n",
                   encoding="utf-8")
    tmp.replace(data_path)
    update_snapshot_text(root, data["snapshotDate"])
    print(f"Wrote {data_path}: {len(data['observations'])} observations, "
          f"snapshot {data['snapshotDate']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
