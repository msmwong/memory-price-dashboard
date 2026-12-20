# Memory Price Dashboard

Static GitHub snapshot (20 Dec 2026) of the Muse Memory Price Dashboard.

Monitors memory prices by major kind — DDR5, DDR4, server RDIMM, LPDDR, NAND/SSD and HBM — with spot vs contract levels, spot-premium spreads, QoQ contract changes, charts, and dated/sourced observations. Cycle signal at snapshot: late-cycle divergence (spot falling, contract still rising).

Phase 1 change-reporting layer (computed in the browser from `data/data.json`, no extra data): since-last-refresh diff with Copy summary, fixed-basket cards with sparklines (7/14/30-day, actual span and n shown), market breadth and category × horizon heatmap, spot-momentum drivers with leave-one-out, relative-price panel (premium pp change, DDR5-vs-DDR4 and HBM $/GB), freshness/collection status with stale badges, forecast-revision view, Methodology, and CSV export. Tabs: Overview, Spot vs Contract, Charts & QoQ, Quotes, Makers & Methodology.

This GitHub version syncs daily (late morning HKT) from the Muse version, which refreshes daily ~09:31 HKT. **Daily sync note:** update only `data/data.json` and the snapshot date in `index.html`/this README — do not rewrite `index.html`, `assets/app.js` or `assets/styles.css`, which contain the Phase 1 UI and compute everything from `data/data.json` (observations as 14-element arrays: category, item, kind, period, value, unit, change, range lo, range hi, basis, note, source, source date, URL; plus `equities`, `signal`, `snapshotDate`). Paywalled gaps (exact RDIMM/HBM contract levels) are labelled as estimates/gaps, not filled in. China wholesale/CXMT pricing is not included yet. Not investment advice.

Open `index.html` via GitHub Pages or any static server (data loads from `data/data.json`, so serve over HTTP rather than file://).
