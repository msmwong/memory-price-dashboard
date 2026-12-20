#!/usr/bin/env python3
"""Hybrid daily updater for the Memory Price Dashboard (GitHub Actions).

Fetches only two public, machine-readable sources and merges them into
data/data.json in its existing shape:

1. TrendForce public DRAM spot table
   https://www.trendforce.com/price/dram/dram_spot
   -> session-average spot observations for the 7 listed chips.
2. Yahoo Finance chart API for MU, 000660.KS, 005930.KS
   -> equities[] price / change / 52-week range.

Everything else (contract levels, QoQ forecasts, NAND/RDIMM/LPDDR/HBM,
cycle signal) is left untouched for the fuller Muse research sync.
No values are invented: a row is written only if it was parsed from a
source response, and each source fails independently and gracefully
(warning + exit 0, no partial/garbage rows) if blocked or changed.

Stdlib only, so the workflow needs no pip installs.
"""
import argparse
import json
import os
import re
import sys
import time
import urllib.request
from datetime import datetime, timezone, timedelta
from html.parser import HTMLParser
from pathlib import Path

TRENDFORCE_URL = "https://www.trendforce.com/price/dram/dram_spot"
YAHOO_URL = "https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?range=5d&interval=1d"
UA = ("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/126.0 Safari/537.36")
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

EQUITY_NAMES = {
    "MU": "Micron Technology, Inc.",
    "000660.KS": "SK Hynix Inc",
    "005930.KS": "Samsung Electronics Co Ltd",
}


def warn(msg):
    print(f"::warning::{msg}" if os.environ.get("GITHUB_ACTIONS") else f"WARNING: {msg}",
          file=sys.stderr)


def fetch(url, timeout=25, retries=2):
    last = None
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA,
                                                        "Accept": "text/html,application/json"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as e:  # blocked, timeout, HTTP error: caller degrades
            last = e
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


def parse_equity(symbol, payload):
    """Yahoo chart JSON -> equities[] entry, or raise ValueError."""
    result = payload["chart"]["result"][0]
    meta = result["meta"]
    price = meta.get("regularMarketPrice")
    if price is None:
        raise ValueError(f"{symbol}: no regularMarketPrice")
    closes = [c for c in result["indicators"]["quote"][0].get("close", []) if c is not None]
    prev = meta.get("previousClose") or meta.get("chartPreviousClose")
    if prev is None and len(closes) >= 2:
        prev = closes[-2]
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
    ap.add_argument("--equity-dir", help="read <symbol>.json Yahoo payloads from dir instead of fetching (tests)")
    args = ap.parse_args()
    root = Path(args.root)
    data_path = root / "data" / "data.json"
    data = json.loads(data_path.read_text(encoding="utf-8"))
    changed = False

    # 1) TrendForce spot table
    try:
        html = (Path(args.trendforce_file).read_text(encoding="utf-8")
                if args.trendforce_file else fetch(TRENDFORCE_URL))
        new_obs = parse_trendforce(html)
        data["observations"], added, updated = merge_observations(data["observations"], new_obs)
        print(f"TrendForce: {len(new_obs)} rows parsed, {added} added, {updated} updated")
        changed = changed or bool(added or updated)
    except Exception as e:
        warn(f"TrendForce spot update skipped: {e}")

    # 2) Equities
    equities = {e["symbol"]: e for e in data.get("equities", [])}
    for symbol in EQUITY_NAMES:
        try:
            if args.equity_dir:
                payload = json.loads((Path(args.equity_dir) / f"{symbol}.json").read_text(encoding="utf-8"))
            else:
                payload = json.loads(fetch(YAHOO_URL.format(symbol=symbol)))
            entry = parse_equity(symbol, payload)
            if equities.get(symbol) != entry:
                equities[symbol] = entry
                changed = True
            print(f"Equity {symbol}: {entry['price']} {entry['currency']} "
                  f"({entry['changePct']}%) as of {entry['asOf']}")
        except Exception as e:
            warn(f"Equity {symbol} update skipped: {e}")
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
