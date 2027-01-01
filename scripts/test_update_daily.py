#!/usr/bin/env python3
"""Offline unit tests for scripts/update_daily.py (stdlib only)."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import update_daily as ud


class TestUpdateDaily(unittest.TestCase):
    def test_parse_trendforce(self):
        html = """
        <p>Last Update 2026-12-31 18:10 (GMT+8)</p>
        <table>
          <tr><td>DDR5 16Gb (2Gx8) 4800/5600</td><td>60.00</td><td>33.50</td><td>60.00</td><td>33.50</td><td>47.729</td><td>▼ -1.38 %</td></tr>
          <tr><td>DDR4 8Gb (1Gx8) 3200</td><td>58.00</td><td>23.40</td><td>58.00</td><td>23.40</td><td>37.400</td><td>▼ 0.53 %</td></tr>
          <tr><td>Unknown Chip</td><td>1</td><td>1</td><td>1</td><td>1</td><td>1.0</td><td>0.00 %</td></tr>
        </table>
        """
        obs = ud.parse_trendforce(html)
        self.assertEqual(len(obs), 2)
        self.assertEqual(obs[0][1], "DDR5 16Gb (2Gx8) 4800/5600 chip")
        self.assertEqual(obs[0][3], "31 Dec 2026")
        self.assertEqual(obs[0][4], 47.729)
        self.assertEqual(obs[0][6], -1.38)
        self.assertEqual(obs[1][6], -0.53)

    def test_parse_dramexchange_contract_dram_and_flash(self):
        dram_payload = [
            {
                "show_name": "DDR4 16Gb 2Gx8",
                "show_day": "2026-11-30T15:00:00",
                "show_avg": 55.0,
                "show_avg_change": 1.85,
                "show_lo": 52.0,
                "show_hi": 63.0,
                "show_duration": 2,
            },
            {
                "show_name": "DDR4 8Gb 1Gx8",
                "show_day": "2026-11-30T15:00:00",
                "show_avg": 28.0,
                "show_avg_change": 1.82,
                "show_lo": 25.5,
                "show_hi": 36.5,
                "show_duration": 2,
            },
            {
                "show_name": "DDR4 4Gb 256Mx16",
                "show_day": "2026-11-30T14:00:00",
                "show_avg": 16.0,
                "show_avg_change": 0.0,
                "show_duration": 2,
            },
        ]
        dram_obs = ud.parse_dramexchange_contract(
            dram_payload, ud.DRAM_CONTRACT_MAP, ud.DRAMEXCHANGE_DRAM_REF_URL, "DRAM contract"
        )
        self.assertEqual(len(dram_obs), 2)
        self.assertEqual(dram_obs[0][1], "DDR4 16Gb (2Gx8) 3200 chip")
        self.assertEqual(dram_obs[0][2], "contract")
        self.assertEqual(dram_obs[0][3], "Nov 2026")
        self.assertEqual(dram_obs[0][4], 55.0)
        self.assertEqual(dram_obs[0][6], 1.85)
        self.assertIn("$52.00–$63.00", dram_obs[0][10])
        self.assertEqual(dram_obs[0][12], "30 Nov 2026")

        flash_payload = [
            {
                "show_name": "NAND 128Gb 16Gx8 Speedns",
                "Apptype": "M",
                "show_day": "2026-11-30T17:00:00",
                "show_avg": 28.17,
                "show_avg_change": -7.97,
                "show_lo": 27.5,
                "show_hi": 28.5,
                "show_duration": 2,
            },
            {
                "show_name": "NAND 64Gb  8Gx8 Speedns",
                "Apptype": "M",
                "show_day": "2026-11-30T17:00:00",
                "show_avg": 21.95,
                "show_avg_change": -6.71,
                "show_duration": 2,
            },
        ]
        flash_obs = ud.parse_dramexchange_contract(
            flash_payload, ud.FLASH_CONTRACT_MAP, ud.DRAMEXCHANGE_FLASH_REF_URL, "Flash contract"
        )
        self.assertEqual(len(flash_obs), 1)
        self.assertEqual(flash_obs[0][1], "128Gb MLC NAND chip")
        self.assertEqual(flash_obs[0][4], 28.17)
        self.assertEqual(flash_obs[0][6], -7.97)
        self.assertEqual(flash_obs[0][11], "DRAMeXchange")

    def test_parse_equity_prior_close_priority(self):
        payload = {
            "chart": {
                "result": [
                    {
                        "meta": {
                            "currency": "KRW",
                            "regularMarketPrice": 176100.0,
                            "previousClose": None,
                            "chartPreviousClose": 178900.0,
                            "regularMarketTime": 1798612215,
                            "fiftyTwoWeekHigh": 374500.0,
                            "fiftyTwoWeekLow": 120200.0,
                        },
                        "indicators": {
                            "quote": [{"close": [180800.0, 183700.0, 178700.0, 181100.0, 176100.0]}]
                        },
                    }
                ]
            }
        }
        entry = ud.parse_equity("005930.KS", payload)
        expected = round((176100.0 / 181100.0 - 1) * 100, 4)
        self.assertEqual(entry["changePct"], expected)
        self.assertEqual(entry["price"], 176100.0)
        self.assertEqual(entry["currency"], "KRW")

    def test_parse_naver_equity_krx_and_us(self):
        krx_basic = {
            "closePrice": "1,129,000",
            "fluctuationsRatio": "-2.42",
            "localTradedAt": "2026-12-30T20:20:25+09:00",
        }
        krx_integ = {
            "totalInfos": [
                {"code": "highPriceOf52Weeks", "value": "3,002,000"},
                {"code": "lowPriceOf52Weeks", "value": "647,000"},
            ]
        }
        krx = ud.parse_naver_equity("000660.KS", krx_basic, krx_integ)
        self.assertEqual(krx["price"], 1129000.0)
        self.assertEqual(krx["changePct"], -2.42)
        self.assertEqual(krx["asOf"], "2026-12-30")
        self.assertEqual(krx["currency"], "KRW")
        self.assertEqual(krx["week52High"], 3002000.0)
        self.assertEqual(krx["week52Low"], 647000.0)

        us_basic = {
            "closePriceRaw": "680.03",
            "closePrice": "680.03",
            "fluctuationsRatioRaw": "-2.61",
            "localTradedAt": "2026-12-31T16:00:00-05:00",
            "stockItemTotalInfos": [
                {"code": "highPriceOf52Weeks", "value": "1,255.00"},
                {"code": "lowPriceOf52Weeks", "value": "284.18"},
            ],
        }
        us = ud.parse_naver_equity("MU", us_basic)
        self.assertEqual(us["price"], 680.03)
        self.assertEqual(us["changePct"], -2.61)
        self.assertEqual(us["asOf"], "2026-12-31")
        self.assertEqual(us["currency"], "USD")
        self.assertEqual(us["week52High"], 1255.0)
        self.assertEqual(us["week52Low"], 284.18)

    def test_merge_preserves_dec_contracts_and_forecast_vintages(self):
        existing = [
            ["DDR4 DRAM", "DDR4 8Gb (1Gx8) 3200 chip", "contract", "Nov 2026", 28, "USD/chip", 1.8, None, None, "reported", "old", "VLSI", "Dec 2026", "https://example.com"],
            ["DDR4 DRAM", "DDR4 8Gb (1Gx8) 3200 chip", "contract", "Dec 2026", 28, "USD/chip", 0, None, None, "reported", "dec", "DRAMeXchange via FN", "31 Dec 2026", "https://example.com/dec"],
            ["NAND flash / SSD", "NAND flash contract", "forecast_qoq", "1Q27", None, "% QoQ", None, -5, 0, "forecast", "old", "TF", "19 Nov 2026", "https://example.com/old"],
            ["NAND flash / SSD", "NAND flash contract", "forecast_qoq", "1Q27", None, "% QoQ", None, -8, -3, "forecast", "new", "TF", "29 Dec 2026", "https://example.com/new"],
        ]
        incoming = [
            ["DDR4 DRAM", "DDR4 8Gb (1Gx8) 3200 chip", "contract", "Nov 2026", 28.0, "USD/chip", 1.82, None, None, "reported", "2H monthly contract average", "DRAMeXchange", "30 Nov 2026", ud.DRAMEXCHANGE_DRAM_REF_URL],
        ]
        merged, added, updated = ud.merge_observations(existing, incoming)
        self.assertEqual((added, updated), (0, 1))
        self.assertEqual(len(merged), 4)
        self.assertEqual(merged[0][11], "DRAMeXchange")
        self.assertEqual(merged[1][3], "Dec 2026")
        self.assertEqual(merged[2][7], -5)
        self.assertEqual(merged[3][7], -8)


if __name__ == "__main__":
    unittest.main()
