# Propeller databank

`app/src/data/propellers.json` holds one row per propeller sold or listed by
Xoar, Master Airscrew (GF, K, Electric Only and Wood series), APC (electric,
combustion and multirotor) and T-Motor (multirotor, fixed-wing and VTOL). It is
generated; edit `build_propellers.py`, never the JSON.

## Commands

Run from the repository root. Python 3 only, no packages.

```sh
python3 tools/propellers/fetch_propellers.py          # download pages (all steps)
python3 tools/propellers/fetch_propellers.py shop     # one step: xoar, shop, mas, apc or tmotor
python3 tools/propellers/build_propellers.py          # write the JSON and COVERAGE.md
python3 tools/propellers/build_propellers.py --check  # validate the saved JSON
```

Downloads are kept in `.cache/propellers/` (ignored by git), so a repeated
download only asks for what is missing. Delete that folder to refresh every page.

## Sources

| Key `via` | What it is |
|---|---|
| `manufacturer` | Page on www.xoarintl.com or store.tmotor.com |
| `manufacturer-shop` | Product in the shop.xoarintl.com catalogue, read through its public catalogue service |
| `common-crawl` | Archived copy of a www.masterairscrew.com or www.apcprop.com page, from the Common Crawl public dataset |

Master Airscrew and APC refuse automated visits, so their pages come from the
archive. `mas_captures.json` and `apc_captures.json` pin each capture. The Xoar
shop limits requests; the downloader waits 2.5 s between calls to Xoar and
T-Motor and obeys any wait time a site returns.

## Row fields

| Field | Meaning |
|---|---|
| `id` | Stable ID made from the maker and SKU, or from the series and size |
| `listing` | `variant`: has its own shop page. `sku-table`: SKU printed in a table only. `size-table`: size printed in a table, no SKU found |
| `productUrl`, `sku` | Page for this exact variant when there is one |
| `diameterIn`, `pitchIn` | Inches |
| `weightG` | Grams for one propeller. Converted from ounces when needed. Empty when the page gives a range, a weight per blade, a weight with other parts or an unclear figure |
| `weightPublished` | The weight as printed. T-Motor prints “single blade” for one-piece propellers, where it means the whole propeller; for folding propellers `weightG` stays empty |
| `material`, `finish` | Finish is the colour or surface, when variants differ by it |
| `propulsion` | Any of `electric`, `gas` (petrol piston), `glow`. APC lists one combustion group for both, so those rows carry `gas` and `glow` |
| `bladeCount` | Only when the maker states it |
| `configuration` | `tractor`, `pusher` or `pair` (one CW and one CCW). For APC, `pusher` also covers its reverse-rotation electric props |
| `rotation` | `["CW", "CCW"]` for pairs; `["right-hand"]` (standard) or `["left-hand"]` (reverse) for APC; otherwise empty |
| `boreMinMm`, `boreMaxMm` | Shaft hole; the two differ when the maker supplies reducers or an adjustable hub |
| `hubThicknessMm`, `hubDimensionsPublished` | Hub size |
| `maxRpm` | Published limit. For APC it is worked out from the suggested limit for the propeller type and rounded down |
| `alternateListings` | Other pages or packs that sell the same propeller |
| `notes` | Conflicts between pages and reasons a value is empty |
| `sources` | For each source key, the fields it supplied. URLs and dates are in the top-level `sources` |

`null` means the maker does not publish the value. Shipping weights are never
used. `COVERAGE.md` counts the missing values by series and lists pages that
were not read.
