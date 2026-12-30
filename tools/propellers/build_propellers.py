"""Build app/src/data/propellers.json from the pages fetch_propellers.py saved.

    python3 tools/propellers/build_propellers.py          write the JSON and report
    python3 tools/propellers/build_propellers.py --check  validate the saved JSON

A value that is absent, contradictory or ambiguous on the page stays null, and
the row's notes or weightPublished keep the original wording.
"""

import datetime
import html
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".cache" / "propellers"
CAPTURES = Path(__file__).with_name("mas_captures.json")
OUTPUT = ROOT / "app" / "src" / "data" / "propellers.json"
REPORT = Path(__file__).with_name("COVERAGE.md")
XOAR = "https://www.xoarintl.com/"
SHOP = "https://shop.xoarintl.com/products/"
MM_PER_IN = 25.4

FIELDS = [
    "id", "manufacturer", "series", "name", "productUrl", "sku", "listing",
    "diameterIn", "pitchIn", "weightG", "weightPublished", "material",
    "propulsion", "bladeCount", "configuration", "rotation", "finish",
    "boreMinMm", "boreMaxMm", "hubThicknessMm", "hubDimensionsPublished",
    "maxRpm", "alternateListings", "notes", "sources",
]  # fmt: skip

CITED = [f for f in FIELDS if f not in ("id", "manufacturer", "series", "name", "listing", "alternateListings", "notes", "sources")]  # fmt: skip

MAS_SERIES = {
    "gf-series": ("GF Series", 35, ["electric", "glow"], "electric motors or glow engines"),
    "k-series": ("K Series", 18, ["electric", "glow"], "4 stroke glow engines and electric conversion"),
    "electric-only": ("Electric Only Series", 29, ["electric"], "dedicated exclusively to electric motor"),
    "wood": ("Wood Series", 31, None, None),
}  # fmt: skip

# Main-site pages: path fragment -> series, material, propulsion, blades,
# configuration, and the words on the page or its menu that say so.
XOAR_SERIES = {
    "gas-props__PJA-": ("PJA", "beechwood", ["gas", "glow"], None, None, "Applicable Engines Type: Gas and Glow"),
    "gas-props__PJB-": ("PJB", "beechwood", ["gas"], None, None, "Applicable Engines Type: Gas"),
    "gas-props__PJD-": ("PJD", "laminated wood", ["gas", "glow"], None, None, "Gas/Glow Props"),
    "gas-props__PJE-": ("PJE", "beechwood", ["gas", "glow"], None, None, "Gas/Glow Props"),
    "gas-props__PJG-": ("PJG", "nylon fiber", ["glow"], None, None, "applicable for glow engines"),
    "gas-props__PJH-": ("PJH", "beechwood", ["gas", "glow"], None, None, "Gas/Glow Props"),
    "gas-props__PJI-": ("PJI", "beechwood", ["gas"], 3, None, "Gasoline RC Airplanes"),
    "gas-props__PJM-": ("PJM", "beechwood", ["gas", "glow"], None, None, "Gas/Glow Props"),
    "gas-props__PJT-": ("PJT", "carbon fiber", ["gas", "glow"], None, None, "Gas/Glow Props"),
    "gas-props__PJWWI-Lance": ("PJWWI-LANCE", "beechwood", ["gas", "glow"], None, None, "Gas/Glow Props"),
    "gas-props__PJWWI-Sabre": ("PJWWI-SABRE", "beechwood", ["gas", "glow"], None, None, "Gas/Glow Props"),
    "gas-props__PJWWI-Scimitar": ("PJWWI-SCIMITAR", "beechwood", ["gas", "glow"], None, None, "Gas/Glow Props"),
    "gas-props__PJWWII-R-": ("PJWWII-R", "beechwood", ["gas", "glow"], None, None, "Gas/Glow Props"),
    "gas-props__PJWWII-R3": ("PJWWII-R3", "beechwood", ["gas", "glow"], 3, None, "Gas/Glow Props"),
    "gas-props__PJX-": ("PJX", "beechwood", ["gas", "glow"], None, None, "Gas/Glow Props"),
    "electric-props__PJH-E-": ("PJH-E", "beechwood", ["electric"], None, None, "Electric Props"),
    "electric-props__PJH-ET": ("PJH-ET", "carbon fiber", ["electric"], None, None, "Electric Props"),
    "electric-props__PJI-E": ("PJI-E", "beechwood", ["electric"], 3, None, "Electric Props"),
    "electric-props__PJM-E": ("PJM-E", "beechwood", ["electric"], None, None, "Electric Props"),
    "electric-props__PJN-": ("PJN", "beechwood", ["electric"], None, None, "Electric Props"),
    "precision-pair__PJP-A-": ("PJP-A", "beechwood", ["gas"], None, "pair", "Type A Wood Props for Gasoline Engines"),
    "precision-pair__PJP-N-E": ("PJP-N", "beechwood", ["electric"], None, "pair", "Beecwood Props for Electric Motors"),
    "precision-pair__PJP-N-M": ("PJP-N-M", "beechwood", ["electric"], None, "pair", "Coated Beechwood Props for Electric Motors"),
    "precision-pair__PJP-T-L-": ("PJP-T-L", "carbon fiber", ["electric"], None, "pair", "Carbon Fiber Props for Low Kv Motors"),
    "precision-pair__PJP-T-LF": ("PJP-T-LF", "carbon fiber", ["electric"], 2, "pair", "Carbon Fiber Folding Props for Low Kv Motors"),
    "precision-pair__PJP-T-LU": ("PJP-T-LU", "carbon fiber", ["electric"], None, "pair", "Ultralight Carbon Fiber Props for Low Kv Motors"),
}  # fmt: skip

# These main-site pages each describe one set that the shop also sells.
XOAR_SINGLE = {
    "PJP-N-PH3": "PJP-N9.5X6-PH3",
    "PJP-T-L-1345": "PJP-T-L13X4.5-INS",
    "PJP-T-L-1550": "PJP-T-L15X5-IN2",
}

SHOP_SERIES = [
    (r"PJWWI-AXIAL", "PJWWI-AXIAL"), (r"PJWWI-LANCE", "PJWWI-LANCE"),
    (r"PJWWI-SABRE", "PJWWI-SABRE"), (r"PJWWI-SCIMITAR", "PJWWI-SCIMITAR"),
    (r"PJWWII-R3-P", "PJWWII-R3-P"), (r"PJWWII-R3", "PJWWII-R3"),
    (r"PJWWII-R-P", "PJWWII-R-P"), (r"PJWWII-R", "PJWWII-R"),
    (r"PJU-(\d)-P", r"PJU-\1-P"), (r"PJU-(\d)", r"PJU-\1"),
    (r"PJP-T-LF", "PJP-T-LF"), (r"PJP-T-LU", "PJP-T-LU"), (r"PJP-T-L", "PJP-T-L"),
    (r"PJP-N-M", "PJP-N-M"), (r"PJP-N", "PJP-N"), (r"PJP-A", "PJP-A"),
    (r"PFGN.*-EAR", "Vortex (Gemfan) pusher"), (r"PFGN", "Vortex (Gemfan)"),
    (r"(PJT1-E|PJT1(?=-)|PJT-E|PJT|PJH-ET|PJH-E|PJH|PJI-M-P|PJI-M|PJI-D|PJI-E|PJI-P|PJI|PJM-E|PJM|PJE-D|PJE|PJD|PJG|PJN|PJA-P|PJA)", r"\1"),
]  # fmt: skip

# Facts a shop page states for a whole series: shop page, its words, the facts.
SERIES_FACTS = {
    "PJA": ("xoar-pja-gas-beechwood-props-9-to-18-inch", "The XOAR PJA is a two-blade beechwood tractor propeller", {"bladeCount": 2, "configuration": "tractor"}),
    "PJA-P": ("xoar-pja-p-gas-beechwood-pusher-props-9-to-18-inch", "The XOAR PJA-P is a two-blade beechwood pusher propeller", {"bladeCount": 2, "configuration": "pusher"}),
    "PJG": ("xoar-pjg-glow-nylon-props", "Type: Tractor Propeller", {"configuration": "tractor"}),
    "PJN": ("xoar-pjn-electric-beechwood-props-9-to-18-inch", "PJN Electric Beechwood Tractor", {"configuration": "tractor"}),
    "PJD": ("xoar-pjd-gas-laiminated-props-16-to-36-inch", "PJD Gas Laminated Tractor", {"configuration": "tractor"}),
}  # fmt: skip

# Rows the shop typed without the inch mark that every other row carries.
UNMARKED_ROWS = {
    "xoar-pjwwii-gas-beechwood-warbird-props": ("15 6, 8, 10 53 g 8", 15, [6, 8, 10], 53, 8),
}

NOT_A_PROPELLER = re.compile(
    r"titan-(air-)?t|spinner|clock|adapter|esc|cover|aluminum-hub"
)


def text_of(markup):
    markup = re.sub(r"(?s)<!--.*?-->|<(script|style).*?</\1>", "", markup)
    return " ".join(html.unescape(re.sub("<[^>]+>", " ", markup)).split())


def number(value):
    value = round(float(value), 3)
    return int(value) if value == int(value) else value


def numbers(value):
    return [number(n) for n in re.findall(r"\d+(?:\.\d+)?", value or "")]


def day(path):
    return datetime.date.fromtimestamp(path.stat().st_mtime).isoformat()


def slug(value):
    return re.sub(r"[^a-z0-9.]+", "-", value.lower()).strip("-")


def new_row(**values):
    row = dict.fromkeys(FIELDS)
    row.update(alternateListings=[], notes=[], sources={}, **values)
    return row


def note(row, message):
    if message not in row["notes"]:
        row["notes"].append(message)


def credit(row, source, *fields):
    known = row["sources"].setdefault(source, [])
    known += [f for f in fields if f not in known and row[f] is not None]


class Databank:
    def __init__(self):
        self.sources = {}
        self.rows = {}
        self.no_sizes = []
        self.unread = []
        self.counts = defaultdict(dict)
        self.series_propulsion = {}
        self.apc_shelves = {}
        self.apc_hubs = set()
        self.tmotor_listed = 0

    def source(self, key, url, retrieved, via, note=None):
        self.sources[key] = {"url": url, "date": retrieved, "via": via}
        if note:
            self.sources[key]["note"] = note
        return key


# --- Master Airscrew -------------------------------------------------------


def listing_products(page):
    """Return the prop handles in the product grid and the count it states."""
    count = re.search(r"(\d+) products", page)
    handles = re.findall(r"/products/([a-z0-9-]+)", page[count.start() :])
    own = {h for h in handles if re.match("|".join(MAS_SERIES), h)}
    return own, int(count[1])


def inch_and_mm(value):
    """Return (min, max) in mm, or None when the inch and mm figures disagree."""
    inches, _, metric = value.replace("\" /", "\" / ").partition(" / ")
    exact = []
    for part in inches.split(" - "):
        top, _, bottom = part.strip(' "*').partition("/")
        exact.append(float(top) / float(bottom or 1) * MM_PER_IN)
    printed = numbers(metric.split("*")[0])
    if len(exact) != len(printed):
        return None
    if any(abs(a - b) > 0.1 for a, b in zip(exact, printed)):
        return None
    return printed[0], printed[-1]


def build_master_airscrew(bank):
    captures = json.loads(CAPTURES.read_text())
    members, stated, glow = defaultdict(set), defaultdict(set), set()
    for capture in captures:
        page = (CACHE / "mas" / capture["cacheFile"]).read_text(errors="replace")
        if capture["kind"] == "listing":
            handles, count = listing_products(page)
            series = {next(s for s in MAS_SERIES if h.startswith(s)) for h in handles}
            assert len(series) == 1, capture["url"]
            members[series.copy().pop()] |= handles
            if "filter.p.m.custom.series" in capture["url"]:
                stated[series.pop()].add(count)
        if capture["kind"] == "tag":
            glow = set(re.findall(r"/products/(wood-[a-z0-9-]+)", page))
            glow_key = bank.source(
                "mas-wood-glow", capture["url"], capture["capturedAt"], "common-crawl"
            )
    pages = {
        c["url"].split("?")[0].rsplit("/", 1)[1]: c
        for c in captures
        if c["kind"] == "product"
    }
    for prefix, (series, expected, propulsion, evidence) in MAS_SERIES.items():
        assert stated[prefix] == {expected}, (prefix, stated[prefix])
        assert len(members[prefix]) == expected, prefix
        bank.counts["Master Airscrew " + series]["listed"] = expected
        for handle in sorted(members[prefix]):
            capture = pages[handle]
            page = (CACHE / "mas" / capture["cacheFile"]).read_text(errors="replace")
            source = bank.source(
                "mas-" + handle, capture["url"], capture["capturedAt"], "common-crawl"
            )
            row = mas_row(page, handle, series)
            if evidence:
                row["propulsion"] = propulsion
                assert evidence in text_of(row.pop("_about")), handle
            else:
                row.pop("_about")
                if handle in glow:
                    row["propulsion"] = ["glow"]
                    credit(row, glow_key, "propulsion")
                    note(row, "Propulsion is the glow-engines filter the shop applied in 2019; the product page does not name an engine type.")  # fmt: skip
            credit(row, source, *CITED)
            if glow and handle in glow:
                row["sources"][source].remove("propulsion")
            assert row["id"] not in bank.rows
            bank.rows[row["id"]] = row


def mas_row(page, handle, series):
    block = next(
        b
        for b in re.findall(
            r'(?s)<script type="application/ld\+json"[^>]*>(.*?)</script>', page
        )
        if '"offers"' in b and '"description"' in b
    )

    def field(name):
        raw = re.search(rf'"{name}": ?("(?:[^"\\]|\\.)*")', block)
        return html.unescape(json.loads(raw[1], strict=False))

    lines = [" ".join(x.split()) for x in field("description").split("\n") if x.strip()]
    start = next(i for i, x in enumerate(lines) if x.startswith("Propeller diameter"))
    spec = dict(zip(lines[start::2], lines[start + 1 :: 2]))
    row = new_row(
        manufacturer="Master Airscrew",
        series=series,
        name=re.search(r'"name": ?"((?:GF|K|Electric|Wood)[^"]*)"', block)[1],
        productUrl=re.search(r'"url": ?"([^"]+\?variant=\d+)"', block)[1],
        sku=field("sku"),
        listing="variant",
        diameterIn=numbers(spec["Propeller diameter"])[0],
        pitchIn=numbers(spec["Propeller pitch"])[0],
        weightPublished=spec["Propeller Weight"],
        material=spec["Material"].lower().replace("fiber r comp", "fiber reinforced comp").replace("beech wood", "beechwood"),
        configuration=spec["Direction of rotation"].split("/")[1].strip().lower(),
        finish=spec["Color"],
    )  # fmt: skip
    row["id"] = "mas-" + slug(row["sku"].removeprefix("MA."))
    row["_about"] = " ".join(lines[:start])
    ounces, grams = numbers(spec["Propeller Weight"])
    assert abs(ounces * 28.3495 - grams) < 0.5, handle
    row["weightG"] = grams
    for name, published in (("Shaft diameter", "Bore"), ("Hub thickness", "Hub thickness")):
        size = inch_and_mm(spec[name])
        if size is None:
            note(row, f"{published} left empty: the page gives {spec[name]}, and the two units disagree.")  # fmt: skip
        elif name == "Hub thickness":
            row["hubThicknessMm"] = size[0]
        else:
            row["boreMinMm"], row["boreMaxMm"] = size
    if "adjustable" in spec["Shaft diameter"] or "*" in spec["Shaft diameter"]:
        note(row, "The page marks the shaft diameter as adjustable.")
    title = numbers(row["name"].split(" - ")[1])
    if title[:2] != [row["diameterIn"], row["pitchIn"]]:
        note(row, f"The product title and the specification differ; the specification is used. Title: {row['name']}.")  # fmt: skip
    return row


# --- Xoar main site --------------------------------------------------------


def main_weight(cell):
    """Return (grams or None, published wording or None) for one table cell."""
    published = " | ".join(
        c for c in (x.strip() for x in cell.split("|")) if re.search(r"^\d", c)
    )
    found = re.findall(r"(\d+(?:\.\d+)?) ?(?:± ?[\d.]+)? ?g", published)
    return (number(found[0]) if len(found) == 1 else None), published or None


def main_tables():
    """Read every size table: series -> list of rows, plus page facts."""
    series_pages = {}
    for path in sorted((CACHE / "xoar").glob("*__*.html")):
        page = path.read_text(encoding="utf-8")
        page = re.sub(r"(?s)<!--.*?-->", "", page)
        table = page[page.find('id="spec"') : page.find('id="buy"')]
        rows, skus = [], []
        for markup in re.findall(r"(?s)<tr.*?</tr>", table):
            skus += [
                text_of(s)
                for s in re.findall(r'class="upc"><div class="col1">(.*?)</div>', markup)
            ]
            cells = [text_of(c) for c in re.findall(r"(?s)<td.*?</td>", markup)]
            if cells and re.match(r'\d+(\.\d+)?"', cells[0]) and len(cells) > 2:
                rows.append(cells)
        series_pages[path] = (text_of(page), rows, skus)
    return series_pages


def xoar_url(path):
    return XOAR + path.stem.replace("__", "/") + "/"


def spec_from_cells(series, cells):
    pitches = numbers(cells[1])
    grams, published = main_weight(cells[2])
    spec = {
        "diameter": numbers(cells[0])[0],
        "pitches": pitches,
        "weight": grams,
        "published": published,
        "bore": None,
        "hub": None,
    }
    if series == "PJE":
        spec["pitches"] = [{"A": 8, "B": 10, "C": 12}[x] for x in cells[1].split(" or ")]
    elif series == "PJP-T-LF":
        grams, spec["published"] = main_weight(cells[3])
        spec["weight"] = grams
        spec["hub"] = cells[4] if cells[4][0].isdigit() else None
        spec["bore"] = (numbers(cells[6].split("|")[0]) or [None])[0]
    elif series in ("PJP-T-L", "PJP-T-LU"):
        spec["hub"] = cells[3] if "x" in cells[3] and "|" not in cells[3] else None
        sizes = numbers(cells[4])
        spec["bore"] = sizes[0] if len(sizes) == 1 else None
        spec["boreText"] = cells[4] if len(sizes) > 1 else None
    elif len(cells) > 3:
        spec["bore"] = (numbers(cells[3]) or [None])[0]
    return spec


def build_xoar_main(bank):
    specs = defaultdict(list)
    singles = {}
    for path, (page, table, skus) in main_tables().items():
        single = next((s for f, s in XOAR_SINGLE.items() if f in path.name), None)
        key = bank.source(
            "xoar-" + slug(path.stem.split("__")[-1]),
            xoar_url(path),
            day(path),
            "manufacturer",
        )
        if single:
            singles[single] = (key, table[0])
            continue
        # The longest matching fragment tells PJP-T-L- apart from PJP-T-LU.
        fragment = max((f for f in XOAR_SERIES if f in path.name), key=len)
        series, material, propulsion, blades, configuration, evidence = XOAR_SERIES[fragment]
        assert evidence in page, (series, evidence)
        bank.series_propulsion[series] = (key, propulsion)
        facts = dict(
            material=material,
            propulsion=propulsion,
            bladeCount=blades,
            configuration=configuration,
            rotation=["CW", "CCW"] if configuration == "pair" else None,
        )
        if not table:
            bank.no_sizes.append((series, xoar_url(path)))
        for cells in table:
            spec = spec_from_cells(series, cells)
            specs[series].append((key, spec))
            for pitch in spec["pitches"]:
                add_main_row(bank, series, facts, key, xoar_url(path), spec, pitch)
        if skus:
            add_main_skus(bank, series, facts, key, xoar_url(path), skus, specs[series])
    return specs, singles


def size_id(series, diameter, pitch):
    if series.startswith("PJE"):
        return f"xoar-{slug(series)}{diameter}{ {8: 'a', 10: 'b', 12: 'c'}[pitch] }"
    return f"xoar-{slug(series)}{diameter}x{pitch}"


def add_main_row(bank, series, facts, key, url, spec, pitch):
    row_id = size_id(series, spec["diameter"], pitch)
    if row_id in bank.rows:
        note(bank.rows[row_id], "This size appears twice in the published size table.")
        return bank.rows[row_id]
    row = new_row(
        id=row_id,
        manufacturer="Xoar",
        series=series,
        name=f"Xoar {series} {spec['diameter']}x{pitch}",
        productUrl=url,
        listing="size-table",
        diameterIn=spec["diameter"],
        pitchIn=pitch,
        **facts,
    )
    apply_spec(row, key, spec)
    if series == "PJE":
        letter = {8: "A", 10: "B", 12: "C"}[pitch]
        row["name"] = f"Xoar PJE {spec['diameter']}{letter}"
        note(row, f"Variable pitch from hub to tip; {letter} averages {pitch} in.")
    credit(row, key, *CITED)
    bank.rows[row_id] = row
    return row


def apply_spec(row, key, spec, bore=True):
    """Fill empty weight, bore and hub fields from a published table row."""
    if row["weightG"] is None and spec["published"]:
        ours = row["weightPublished"]
        if ours is None or (spec["weight"] is not None and "per blade" not in ours):
            row["weightG"] = spec["weight"]
            row["weightPublished"] = spec["published"]
            credit(row, key, "weightG", "weightPublished")
            if spec["weight"] is None:
                note(row, "The published weight does not give one figure for this prop, so weightG is empty.")  # fmt: skip
    if not bore:
        return
    if row["boreMinMm"] is None and spec["bore"]:
        row["boreMinMm"] = row["boreMaxMm"] = spec["bore"]
        credit(row, key, "boreMinMm", "boreMaxMm")
    elif spec["bore"] and row["boreMinMm"] != spec["bore"]:
        note(row, f"The manufacturer's size table gives a {spec['bore']} mm bore; the shop figure is used.")  # fmt: skip
    if spec.get("boreText") and row["boreMinMm"] is None:
        note(row, f"Published bore: {spec['boreText']}.")
    if row["hubDimensionsPublished"] is None and spec["hub"]:
        row["hubDimensionsPublished"] = spec["hub"]
        credit(row, key, "hubDimensionsPublished")


def spec_for(specs, diameter, pitch):
    same = [s for s in specs if s[1]["diameter"] == diameter]
    exact = [s for s in same if pitch in s[1]["pitches"]]
    return (exact or same or [None])[0] if len(exact or same) == 1 else None


def add_main_skus(bank, series, facts, key, url, skus, specs):
    for label in skus:
        match = re.match(r"(PJA(-P)?)([\d.]+)[Xx]([\d.]+)(-C10)?(-3)?(?= |$)", label)
        if not match:
            bank.unread.append(f"{url}: the SKU list has an entry reading “{label}” with no SKU.")  # fmt: skip
            continue
        name, pusher, diameter, pitch, bore, pack = match.groups()
        diameter, pitch = number(diameter), number(pitch)
        sku = f"{name}{diameter}X{pitch}{bore or ''}"
        row_id = "xoar-" + slug(sku)
        row = bank.rows.get(row_id)
        if row is None:
            row = new_row(
                id=row_id,
                manufacturer="Xoar",
                series=name,
                name=f"Xoar {name} {diameter}x{pitch}" + (" (10 mm bore)" if bore else ""),
                productUrl=url,
                diameterIn=diameter,
                pitchIn=pitch,
                **facts,
            )  # fmt: skip
            if bore:
                row["boreMinMm"] = row["boreMaxMm"] = 10
            found = spec_for(specs, diameter, pitch)
            if found:
                apply_spec(row, *found, bore=not bore)
                if pitch not in found[1]["pitches"]:
                    note(row, "The published size table lists this diameter but not this pitch; its weight is the average for the diameter.")  # fmt: skip
            bank.rows[row_id] = row
        row["listing"] = "sku-table"
        if pusher:
            row["configuration"] = "pusher"
        if pack:
            row["alternateListings"].append({"sku": sku + "-3", "url": url, "pack": "3 props"})  # fmt: skip
        else:
            row["sku"] = sku
        credit(row, key, *CITED)


# --- Xoar shop -------------------------------------------------------------


def table_specs(handle, text):
    """Read the "Diameter Pitch Average Net Weight" table out of flat text."""
    specs = []

    def add(diameter, pitches, weight, bore):
        published = weight.strip() if weight else None
        single = published and re.fullmatch(r"([\d.]+)(?: ?± ?[\d.]+)? ?g", published)
        specs.append(
            {
                "diameter": number(diameter),
                "pitches": pitches,
                "weight": number(single[1]) if single else None,
                "published": published,
                "bore": bore,
                "hub": None,
            }
        )

    if "Diameter (in) Pitch options (in)" in text:
        pattern = r"(\d+) ((?:[\d.]+, )*[\d.]+) (?:(\d+ g) (\d+) mm|Not specified)"
        body = text[text.index("Pitch options (in)") :]
        for diameter, pitches, weight, bore in re.findall(pattern, body):
            add(diameter, numbers(pitches), weight or None, number(bore) if bore else None)  # fmt: skip
        return specs
    marks = list(re.finditer(r"(?<![\d.])(\d+(?:\.\d+)?)[\"″] \**", text))
    for mark, following in zip(marks, marks[1:] + [None]):
        body = text[mark.end() : following.start() if following else mark.end() + 60]
        if not re.match(r"\s*[\d*]", body):
            continue
        diameter = float(mark[1])
        weight = re.search(r"([\d.]+)(-[\d.]+)?( ?± ?[\d.]+)? ?g\b", body)
        listed = body[: weight.start()] if weight else body.split(" - g")[0]
        if weight and not weight[2]:
            # "12, 13 ± 5 g" ends its pitch list at 13 and gives no weight.
            joined = not listed.strip() or listed.rstrip().endswith(",")
            if joined and float(weight[1]) <= 2.1 * diameter:
                listed, weight = body[: weight.end(1)], None
        elif not weight:
            listed = re.split(r" ?-? ?g\b| ?-?[\d.]* ?mm", listed)[0]
        bore = re.search(r"(?<![\d.])([\d.]+) ?mm", body[weight.end() if weight else 0 :])
        add(mark[1], numbers(listed), weight and weight[0], bore and number(bore[1]))
    if handle in UNMARKED_ROWS:
        verbatim, diameter, pitches, grams, bore = UNMARKED_ROWS[handle]
        assert verbatim in text, handle
        add(diameter, pitches, f"{grams} g", bore)
    return specs


def listed_spec(text):
    """Read the labelled specification list used by single-size products."""
    start = text.find("Specifications ")
    body = text[start:] if start >= 0 else ""

    def find(pattern):
        match = re.search(pattern, body)
        return match[1].strip() if match else None

    weight = find(r"(?:Average Net )?Weight(?: / (?:Prop|Blade))?: ?(.*?)(?= Bore| Per Prop| per prop| Hub| Aluminum)")  # fmt: skip
    per_blade = "Weight / Blade" in body
    rpm = find(r"Max\. RPM: ?(\d{3,5})")
    holes = re.findall(
        r"(Side Holes[^:]*|Pitch Circle Diameter|PCD|Distance Between Centers[^:]*): ?((?:\d+ x )?M?[\d.]+ ?(?:mm)?(?: ?[xX] ?M?\d+)?)",
        body,
    )
    return {
        "weight": weight,
        "perBlade": per_blade,
        "bore": find(r"Bore (?:Size|Diameter): ?([\d.]+) ?mm(?! /)"),
        "boreText": find(r"Bore (?:Size|Diameter): ?([\d.]+ ?mm / [^S]*?ring)"),
        "hub": find(r"Hub Dimensions[^:]*: ?((?:Φ ?)?[\d.]+ ?x ?[\d.]+(?: ?x ?[\d.]+)? ?mm)"),  # fmt: skip
        "rpm": int(rpm) if rpm else None,
        "holes": "; ".join(f"{a.strip()}: {b.strip()}" for a, b in holes) or None,
    }


def shop_series(sku):
    for pattern, series in SHOP_SERIES:
        match = re.match(pattern, sku)
        if match:
            return match.expand(series) if "\\" in series else series
    raise ValueError(sku)


def shop_size(sku, product, variant):
    """Return (diameter, pitch) from the size option, else from the SKU."""
    label = " / ".join(o["label"] for o in variant["options"])
    letter = re.search(r"(\d+)([ABC])$", label)
    if letter:
        return number(letter[1]), {"A": 8, "B": 10, "C": 12}[letter[2]]
    size = r"(\d+(?:\.\d+)?)[\"″]? ?[xX/] ?(\d+(?:\.\d+)?)"
    found = re.search(size, label) or re.search(size, sku)
    return number(found[1]), number(found[2])


def shop_facts(product, text):
    title = product["title"]
    says = " ".join([title, *product.get("tags", [])])
    pair = bool(re.search(r"CW/CCW|CW / CCW|1 x CW; 1 x CCW|Precision Pair|DJI", title + text))  # fmt: skip
    material = next(
        (
            name
            for pattern, name in (
                (r"Glass Fiber Nylon", "glass fiber reinforced nylon"),
                (r"Laminate", "laminated wood"),
                (r"Carbon Fiber|for TA\d", "carbon fiber"),
                (r"(?i)beechwood", "beechwood"),
                (r"Nylon", "nylon fiber"),
            )
            if re.search(pattern, f"{says} {text[:400]} {product['handle']}")
        ),
        None,
    )
    propulsion = [
        kind
        for kind, pattern in (
            ("electric", r"\bElectric\b"),
            ("gas", r"\bGas\b"),
            ("glow", r"\bGlow\b"),
        )
        if re.search(pattern, says)
    ]
    if not propulsion:
        shelves = {c["title"] for c in product.get("collections", [])}
        if "Gas/Glow Props" in shelves:
            propulsion = ["gas", "glow"]
        elif "Electric Props" in shelves:
            propulsion = ["electric"]
    if not propulsion and pair:
        if re.search(r"brushless motor|Kv|KV\d|Titan|Motor", text):
            propulsion = ["electric"]
    blades = re.search(r"\b(Tri|[2-5])-Blade|\b(two)-blade", title + " " + text[:200])
    count = None
    if blades:
        word = (blades[1] or blades[2]).lower()
        count = {"tri": 3, "two": 2}.get(word) or int(word)
    kind = f"{title} {text[:200]}"
    configuration = (
        "pair"
        if pair
        else "pusher"
        if re.search("Pusher", title)
        else "tractor"
        if re.search("Tractor", title) or "Type: Tractor" in text or " tractor " in kind
        else None
    )
    return dict(
        material=material,
        propulsion=propulsion or None,
        bladeCount=count,
        configuration=configuration,
        rotation=["CW", "CCW"] if pair else None,
    )


def shop_finish(product, variant):
    title = re.search(r"\((Matte Black|Black|Red|Silver|White|Wood)\)|(Matte Black)", product["title"])  # fmt: skip
    if title:
        return title[1] or title[2]
    color = next((o["label"] for o in variant["options"] if o["name"] in ("Color", "Material")), None)  # fmt: skip
    return color


def build_xoar_shop(bank, main_specs, singles):
    listing_file = CACHE / "shop" / "_search.json"
    absent = json.loads((CACHE / "shop" / "_absent.json").read_text())
    bank.unread += [f"{SHOP}{h}: listed in the sitemap, but the catalogue did not return it." for h in absent]  # fmt: skip
    products = []
    for product in json.loads(listing_file.read_text()):
        handle = product["handle"]
        if NOT_A_PROPELLER.search(handle):
            continue
        path = CACHE / "shop" / f"{handle}.json"
        if path.exists():
            product = json.loads(path.read_text())
        elif len(product["variants"]) >= 10:
            bank.unread.append(f"{SHOP}{handle}: only the first {len(product['variants'])} variants were read.")  # fmt: skip
        products.append((day(path if path.exists() else listing_file), product))
    # Pages with their own specification come before bundles that repeat a SKU.
    products.sort(
        key=lambda p: (
            "precision-pair-for-ta" in p[1]["handle"],
            "replacement" in p[1]["handle"],
            p[1]["handle"],
        )
    )
    texts = {}
    for retrieved, product in products:
        handle = product["handle"]
        text = " ".join(html.unescape(re.sub("<[^>]+>", " ", product["description"]["html"])).split())  # fmt: skip
        texts[handle] = f"{product['title']} {text}"
        key = bank.source("shop-" + handle, SHOP + handle, retrieved, "manufacturer-shop")  # fmt: skip
        for chosen in product.get("unresolved", []):
            label = " / ".join(v for _, v in chosen)
            bank.unread.append(f"{SHOP}{handle}: size {label} is offered, but its variant was not returned.")  # fmt: skip
        specs = [(key, s) for s in table_specs(handle, text)]
        for variant in product["variants"]:
            add_shop_variant(bank, product, variant, text, key, specs, main_specs, singles)  # fmt: skip
    fold_size_rows(bank)
    for row in bank.rows.values():
        key, stated = bank.series_propulsion.get(row["series"], (None, []))
        have = row["propulsion"] or []
        if set(stated) - set(have):
            row["propulsion"] = [k for k in ("electric", "gas", "glow") if k in have + stated]  # fmt: skip
            credit(row, key, "propulsion")
    for row in bank.rows.values():
        if row["series"] not in SERIES_FACTS or row["manufacturer"] != "Xoar":
            continue
        handle, words, facts = SERIES_FACTS[row["series"]]
        assert words in texts[handle], words
        for field, value in facts.items():
            if row[field] is None:
                row[field] = value
                credit(row, "shop-" + handle, field)


def fold_size_rows(bank):
    """Drop a size-table row when the shop sells that series and size.

    Sets for one DJI airframe have their own bore, so they do not replace it.
    """
    sold = {}
    for row in bank.rows.values():
        if row["listing"] == "variant" and not re.search(r"-(INS|IN2)$", row["sku"]):
            sold.setdefault((row["series"], row["diameterIn"], row["pitchIn"]), []).append(row)  # fmt: skip
    for row in list(bank.rows.values()):
        same = sold.get((row["series"], row["diameterIn"], row["pitchIn"]), [])
        if row["listing"] == "size-table" and same:
            for variant in same:
                variant["alternateListings"].append({"sku": None, "url": row["productUrl"], "pack": None})  # fmt: skip
            del bank.rows[row["id"]]


# This page's weight column repeats the one on the 5 to 10 inch pusher page.
COPIED_WEIGHTS = "xoar-x-gemfan-vortex-electric-glass-fiber-nylon-rc-props-11-to-16-inch-pusher-pack-of-2"  # fmt: skip


def add_shop_variant(bank, product, variant, text, key, specs, main_specs, singles):
    sku = variant["sku"].strip()
    url = f"{SHOP}{product['handle']}?variant={variant['id'].rsplit('/', 1)[1]}"
    base = sku.removesuffix("-1P")
    if base.startswith("PJG"):
        base = base.removesuffix("-3")
    series = shop_series(base)
    diameter, pitch = shop_size(base, product, variant)
    row_id = "xoar-" + slug(base)
    row = bank.rows.get(row_id)
    if row and row["listing"] == "variant":
        listing = {"sku": sku, "url": url, "pack": None}
        if sku != base:
            listing["pack"] = "1 pair"
        row["alternateListings"].append(listing)
        return
    facts = shop_facts(product, text)
    if row:
        row["productUrl"], row["sku"], row["listing"] = url, sku, "variant"
        row["finish"] = shop_finish(product, variant)
        shared = {f for f, v in facts.items() if v is None or v == row[f]}
        shared |= {"propulsion"} if row["propulsion"] else set()
        for field, value in facts.items():
            if value is None:
                continue
            if field == "propulsion" and row[field]:
                value = [k for k in ("electric", "gas", "glow") if k in value + row[field]]  # fmt: skip
            row[field] = value
        # Figures on the variant's own page replace the general size table.
        for field in ("weightG", "weightPublished", "boreMinMm", "boreMaxMm"):
            row["_" + field], row[field] = row[field], None
        for fields in row["sources"].values():
            fields[:] = [f for f in fields if row.get(f) is not None and f not in ("productUrl", "sku", *(set(facts) - shared))]  # fmt: skip
    else:
        row = new_row(
            id=row_id,
            manufacturer="Xoar",
            series=series,
            productUrl=url,
            sku=sku,
            listing="variant",
            diameterIn=diameter,
            pitchIn=pitch,
            finish=shop_finish(product, variant),
            **facts,
        )
        bank.rows[row_id] = row
    row["name"] = f"Xoar {series} {diameter}x{pitch}"
    if series.startswith("PJE"):
        row["name"] = f"Xoar {series} {variant['options'][0]['label']}"
    if row["finish"]:
        row["name"] += f" ({row['finish']})"
    if len(product["variants"]) == 1 and re.search(r"\d ?[xX] ?\d|\b\d{4}\b", product["title"]):
        title = " ".join(product["title"].split())
        row["name"] = "Xoar " + title.removeprefix("XOAR ")
    credit(row, key, *CITED)

    single = singles.get(base)
    listed = listed_spec(text)
    apply_listed(row, key, listed, pitch)
    found = spec_for(specs, diameter, pitch)
    if found and product["handle"] == COPIED_WEIGHTS:
        row["weightPublished"] = found[1]["published"]
        apply_spec(row, key, {**found[1], "published": None})
        credit(row, key, "weightPublished")
        note(row, f"The page prints {found[1]['published']}, but its weight column repeats the 5 to 9 in sizes of the smaller pusher set, so weightG is empty.")  # fmt: skip
    elif found:
        apply_spec(row, *found)
        if pitch not in found[1]["pitches"]:
            note(row, "The published size table lists this diameter but not this pitch; its weight is the average for the diameter.")  # fmt: skip
    own_bore = re.search(r"O (\d+) ?mm", variant["title"])
    if own_bore:
        row["boreMinMm"] = row["boreMaxMm"] = int(own_bore[1])
    general = re.sub(r"-(P|M|M-P)$", "", series) if series in ("PJA-P",) else series
    table = spec_for(main_specs.get(general, []), diameter, pitch)
    suffixed = bool(re.search(r"-(T|TA|T/TA|TMO|15MM)$", base))
    if table and pitch in table[1]["pitches"]:
        apply_spec(row, *table, bore=not suffixed)
        ours, theirs = row["weightG"], table[1]["weight"]
        if ours and theirs and ours != theirs:
            note(row, f"The manufacturer's size table gives {table[1]['published']}; the shop figure is used.")  # fmt: skip
    if single:
        cite, cells = single
        note(row, f"The manufacturer's page for this set gives a net weight of {cells[2]}.")
        row["sources"].setdefault(cite, [])
    if series == "PJG" and row["weightPublished"]:
        row["weightG"] = None
        note(row, "This SKU is a pack of 3 and the page does not say whether its weight is for one prop or the pack, so weightG is empty.")  # fmt: skip
    if series.startswith("PJE"):
        letter = {8: "A", 10: "B", 12: "C"}[pitch]
        note(row, f"Variable pitch from hub to tip; {letter} averages {pitch} in.")
    if product["title"].endswith("(Pack of 2)") or "2 Pairs" in product["title"]:
        note(row, "Sold in packs; the weight is per prop.")
    for field in [f for f in row if f.startswith("_")]:
        del row[field]


def apply_listed(row, key, listed, pitch):
    weight = listed["weight"]
    if weight and re.search(r"\d", weight):
        unit = " per blade" if listed["perBlade"] else ""
        row["weightPublished"] = weight + unit
        single = re.fullmatch(r"~? ?([\d.]+) ?g?(?: ?± ?[\d.]+ ?g)?", weight)
        if weight.startswith("g"):
            row["weightPublished"] = None
        elif "oz" in weight:
            note(row, f"The shop page prints {weight}, which cannot be right for one prop, so it is not converted.")  # fmt: skip
            row["weightPublished"] = None
        elif single and not unit:
            row["weightG"] = number(single[1])
        else:
            note(row, "The published weight does not give one figure for this prop, so weightG is empty.")  # fmt: skip
    if listed["bore"]:
        row["boreMinMm"] = row["boreMaxMm"] = number(listed["bore"])
    elif listed["boreText"]:
        note(row, f"Published bore: {listed['boreText']}.")
    if listed["hub"]:
        row["hubDimensionsPublished"] = listed["hub"]
    if listed["holes"]:
        note(row, f"Mounting holes as published: {listed['holes']}.")
    row["maxRpm"] = listed["rpm"]
    credit(row, key, *CITED)


# --- APC ----------------------------------------------------------------------

APC_FACTS = {
    "rpm-limits": "Maximum RPM=150,000/prop diameter (inches)",
    "faq": "MR Multi-Rotor (electric only)",
    "manufacturing": "primarily a long glass fiber composite",
}

APC_GONE = [
    "https://www.apcprop.com/product/9x7-5c/",
    "https://www.apcprop.com/product/11x12w/",
    "https://www.apcprop.com/product/4-6x3/",
]

APC_LABELS = [
    "Pitch (inches)", "Propeller Diameter (in.)", "Hub Diameter",
    "Hub Thickness", "Shaft Diameter", "Product Weight", "Color",
]  # fmt: skip


def apc_page(page):
    """Return the title, product code, description and labelled values."""
    start = page.find("Product Code")
    text = " ".join(html.unescape(re.sub(r"<[^<>]*>", " ", page[start : start + 12000])).split())  # fmt: skip
    text = re.split(r"RELATED PRODUCTS|Related products", text)[0]
    any_label = "|".join(map(re.escape, APC_LABELS))
    spec = {}
    for label in APC_LABELS:
        found = re.search(rf"{re.escape(label)} (.*?)(?= (?:{any_label}) |$| \S+ quantity)", text)  # fmt: skip
        if found:
            spec[label] = found[1]
    about = re.search(r"\$ [\d.,]+ (?:Out of stock )?(?:Description )?(.*?)(?: Additional information)? Pitch \(inches\)", text)  # fmt: skip
    title = re.search(r"(\S+) \$ [\d.,]+ ", text)
    return title[1], re.match(r"Product Code:? ?(\S+)", text)[1], about and about[1], spec


def apc_length_mm(value):
    """Convert 1/4 in., 0.38 in. or 5 mm to mm; None when it is neither."""
    metric = re.match(r"([\d.]+) ?mm$", value or "")
    if metric:
        return number(metric[1])
    inches = re.match(r"([\d.]+)(?:/([\d.]+))? in\.", value or "")
    if not inches:
        return None
    return number(round(float(inches[1]) / float(inches[2] or 1) * MM_PER_IN, 2))


def apc_series(name, shelves):
    suffix = re.sub(r"^(BD|B|O)?[\d.]+x[\d.]+", "", name)
    for pattern, series in (
        (r"MRF", "Multi-Rotor Folding"),
        (r"MR", "Multi-Rotor"),
        (r"W?SF", "Slow Flyer"),
        (r"FP?$", "Folding Electric"),
        (r"R-[LR]H", "Reversible ESC"),
    ):
        if re.match(pattern, suffix):
            return series
    if "internal-combustion-engines" in shelves and not re.match(r"W?E", suffix):
        return "Internal Combustion"
    if "speed-400-electric-only" in shelves or re.match(r"EC$", suffix):
        return "Speed 400 Electric"
    return "Thin Electric"


def apc_rpm(row, name, about, shelves):
    """Return (limit, note) from the page itself or from APC's list by type."""
    stated = re.search(r"Limited to (\d+) RPM", about)
    if stated:
        return int(stated[1]), None
    carbon = "arbon" in about
    series = row["series"]
    if series == "Thin Electric" and not carbon and shelves & {"thin-electric", "durable-fpv"}:  # fmt: skip
        factor, kind = 150_000, "Thin Electric and Durable FPV"
    elif series == "Speed 400 Electric":
        factor, kind = (225_000, "Electric Carbon") if carbon else (190_000, "Speed 400 Electric")  # fmt: skip
    elif series == "Folding Electric":
        factor, kind = 120_000, series
    elif series in ("Multi-Rotor", "Multi-Rotor Folding"):
        factor, kind = 105_000, series
    elif series == "Slow Flyer":
        factor, kind = 65_000, series
    elif series == "Internal Combustion" and "pylon-racing" in shelves and not shelves & {"sport", "pattern"}:  # fmt: skip
        factor, kind = 225_000, "Racing"
    elif series == "Internal Combustion" and shelves & {"sport", "pattern"} and not carbon and not shelves & {"pylon-racing", "warbird-racing", "giant-scale-racing", "combat"}:  # fmt: skip
        factor, kind = 190_000, "Glow Engine (Sport and Pattern)"
    else:
        return None, "RPM limit left empty: APC lists limits by propeller type, and this one does not match a single type."  # fmt: skip
    return int(factor / row["diameterIn"]), f"RPM limit is APC's suggested {factor:,} ÷ diameter in inches for its {kind} type."  # fmt: skip


def build_apc(bank):
    captures = json.loads(Path(__file__).with_name("apc_captures.json").read_text())
    read = lambda c: (CACHE / "apc" / c["cacheFile"]).read_text(errors="replace")  # noqa: E731
    shelves, totals, found = defaultdict(set), defaultdict(set), defaultdict(set)
    for capture in captures:
        page = read(capture)
        if capture["kind"] == "facts":
            fact = capture["cacheFile"].split("_")[1].split(".")[0]
            words = " ".join(html.unescape(re.sub(r"<[^<>]*>", " ", page)).split())
            assert APC_FACTS[fact] in words, fact
            bank.source("apc-" + fact, capture["url"], capture["capturedAt"], "common-crawl")  # fmt: skip
        if capture["kind"] == "listing":
            path = re.search(r"/product-category/(.*?)/(?:page/|\?|$)", capture["url"])[1].split("/")  # fmt: skip
            handles = set(re.findall(r'href="https://www\.apcprop\.com/product/([^/"]+)/', page))  # fmt: skip
            for handle in handles:
                shelves[handle] |= set(path)
            if len(path) == 1:
                found[path[0]] |= handles
                count = re.search(r"of (\d+) results", page)
                totals[path[0]].add((capture["capturedAt"], int(count[1])))
    # The archived listing pages moved by one place between captures.
    found["electric-motors"].add("12x8e")
    shelves["12x8e"] |= {"electric-motors", "thin-electric"}
    for shelf in ("electric-motors", "internal-combustion-engines", "multi-copters-drones"):  # fmt: skip
        expected = max(totals[shelf])[1]
        assert len(found[shelf]) == expected, (shelf, len(found[shelf]), expected)
        bank.apc_shelves[shelf] = found[shelf]
    bank.unread += [f"{url}: an older page that the current listings leave out, so it has no row." for url in APC_GONE]  # fmt: skip

    bundles, by_name = [], {}
    for capture in captures:
        if capture["kind"] != "product":
            continue
        handle = capture["url"].split("/product/")[1].split("/")[0]
        page = read(capture)
        if "Propeller Diameter" not in page:
            bank.apc_hubs.add(handle)
            continue
        name, code, about, spec = apc_page(page)
        key = bank.source("apc-" + handle, capture["url"], capture["capturedAt"], "common-crawl")  # fmt: skip
        url = f"https://www.apcprop.com/product/{handle}/"
        entry = (name, code, about, spec, key, url, shelves[handle])
        if "four propellers" in about:
            bundles.append(entry)
        else:
            by_name[name.upper()] = apc_row(bank, *entry)
    for entry in bundles:
        name, code, about, spec, key, url, _ = entry
        color = "B" if name.startswith("B") and not name.startswith("BD") else "BD" if name.startswith("BD") else ""  # fmt: skip
        singles = [by_name.get((color + n).upper()) for n in re.search(r"\((\S+) and (\S+)\)", about).groups()]  # fmt: skip
        if all(singles):
            for row in singles:
                assert spec["Product Weight"].rstrip(".") == row["weightPublished"], name  # fmt: skip
                row["alternateListings"].append({"sku": code, "url": url, "pack": "2 standard and 2 reverse rotation"})  # fmt: skip
        else:
            row = apc_row(bank, *entry)
            row["configuration"], row["rotation"] = "pair", ["CW", "CCW"]
            note(row, "Sold only as four props, two of each rotation. The weight is per prop, as in APC's other four-packs.")  # fmt: skip


def apc_row(bank, name, code, about, spec, key, url, shelves):
    row = new_row(
        id="apc-" + slug(code),
        manufacturer="APC",
        name="APC " + name,
        productUrl=url,
        sku=code,
        listing="variant",
        diameterIn=number(spec["Propeller Diameter (in.)"]),
        pitchIn=number(spec["Pitch (inches)"]),
        weightPublished=spec["Product Weight"].rstrip("."),
        finish=spec["Color"].capitalize(),
        hubThicknessMm=apc_length_mm(spec.get("Hub Thickness")),
    )
    row["series"] = apc_series(name, shelves)
    purpose = re.split(r" (?:Use|Includes|Package|Material:?|Designed|Compatible|Note|Hub|Optional|This|For|Fits|The) ", about)[0]  # fmt: skip
    note(row, f"APC describes it as: {purpose}.")
    row["boreMinMm"] = row["boreMaxMm"] = apc_length_mm(spec["Shaft Diameter"].replace("mm", " mm").replace("  ", " ")) if "Shaft Diameter" in spec else None  # fmt: skip
    hub = [f"{label.lower()} {spec[label].rstrip('.')}" for label in ("Hub Diameter", "Hub Thickness") if spec.get(label) and "See" not in spec[label]]  # fmt: skip
    row["hubDimensionsPublished"] = ", ".join(hub) or None

    engines = set()
    if shelves & {"electric-motors", "multi-copters-drones"}:
        engines.add("electric")
    if "internal-combustion-engines" in shelves:
        engines |= {"gas", "glow"}
    row["propulsion"] = [k for k in ("electric", "gas", "glow") if k in engines]
    if "sport" in shelves and "electric" not in engines:
        note(row, "APC says its Sport propellers can also be used with electric motors.")  # fmt: skip

    blades = re.search(r"\b([34]) Blade", about)
    two = re.search(r"Includes Two Blades?", about)
    row["bladeCount"] = int(blades[1]) if blades else 2 if two else None
    reverse = re.search(r"Pusher|Reverse|\bLH\b|Left Hand|\(CCW\)", re.sub(r"Matching Reverse Rotation|Reversible|\(\S+ and \S+\)", "", about))  # fmt: skip
    row["configuration"] = "pusher" if reverse else "tractor"
    row["rotation"] = ["left-hand" if reverse else "right-hand"]

    if name.startswith("BD"):
        row["material"] = "polycarbonate"
    elif "arbon" in about:
        row["material"] = "40% carbon fiber, 60% nylon"
    else:
        row["material"] = "long glass fiber composite"

    grams = round(numbers(spec["Product Weight"])[0] * 28.3495, 1)
    if two or "Hub not included" in about or "Hub - not included" in about:
        note(row, "Blades sold without their hub, so weightG is empty: the published weight is not a whole propeller.")  # fmt: skip
    elif "hex nut" in about:
        note(row, "The published weight includes a hex nut, so weightG is empty.")
    else:
        row["weightG"] = number(grams)
    if re.search(r"2 Pack|Two Pack", about):
        note(row, "Sold in packs of two props of the same rotation.")
    row["maxRpm"], why = apc_rpm(row, name, about, shelves)
    if why:
        note(row, why)
    credit(row, key, *CITED)
    borrowed = {"material": "apc-manufacturing", "rotation": "apc-faq", "configuration": "apc-faq"}  # fmt: skip
    if row["maxRpm"] and why:
        borrowed["maxRpm"] = "apc-rpm-limits"
    if "arbon" in about and "40% Carbon" not in about:
        borrowed["material"] = "apc-faq"
    if "40% Carbon" in about:
        del borrowed["material"]
    if reverse:
        del borrowed["rotation"], borrowed["configuration"]
    for field, source in borrowed.items():
        if field in row["sources"][key]:
            row["sources"][key].remove(field)
        credit(row, source, field)
    assert row["id"] not in bank.rows, row["id"]
    bank.rows[row["id"]] = row
    return row


# --- T-Motor ------------------------------------------------------------------

TMOTOR = "https://store.tmotor.com/"
TMOTOR_SERIES = [
    (r"HEP-L", "HEP-L"), (r"HEP-S", "HEP-S"), (r"AUZ", "AUZ"), (r"VZ", "VZ"),
    (r"NS", "NS"), (r"FA", "FA Folding"), (r"G\d", "G Glossy"), (r"P\d", "P Polished"),
    (r"MF\d+VP", "MF Variable Pitch"), (r"MF", "MF Folding"), (r"MS|T9545", "Polymer Straight"),
    (r"TF", "TF Folding"), (r"T\d", "T Fixed Wing"),
]  # fmt: skip
TMOTOR_CATEGORY_MATERIAL = {
    "glossy-carbon-fiber-propeller": "carbon fiber",
    "polymer-straight-propeller": "polymer",
    "t-series-polymer-straight-propeller": "polymer",
}


def plain(markup):
    return " ".join(html.unescape(re.sub(r"<[^<>]*>", " ", markup)).split())


def tmotor_spec(page):
    """Return the parameter table as {label: value}, spacing removed from labels."""
    start = page.find("basicParameterBox")
    if start < 0:
        return {}
    spec = {}
    for line in re.findall(r"(?s)<tr>(.*?)</tr>", page[start : page.find("mainBox", start)]):  # fmt: skip
        cells = [plain(c) for c in re.findall(r"(?s)<td[^>]*>(.*?)</td>", line)]
        for label, value in zip(cells[::2], cells[1::2]):
            spec.setdefault(re.sub(r"\s", "", label).lower(), value)
    return spec


def tmotor_find(spec, pattern):
    return next((v for k, v in spec.items() if re.match(pattern, k)), None)


def build_tmotor(bank):
    folder = CACHE / "tmotor"
    listed = defaultdict(set)
    for path in sorted(folder.glob("category_*.html")):
        page = path.read_text(encoding="utf8")
        for handle in re.findall(r'<a href="product/([^"]+)\.html" ?>\s*<h\d class="product-name">', page):  # fmt: skip
            listed[handle].add(path.stem.removeprefix("category_"))
    bank.tmotor_listed = len(listed)
    for handle, categories in sorted(listed.items()):
        path = folder / f"product_{handle}.html"
        url = f"{TMOTOR}product/{handle}.html"
        if not path.exists():
            bank.unread.append(f"{url}: the product page could not be read.")
            continue
        key = bank.source("tmotor-" + handle, url, day(path), "manufacturer-shop")
        row = tmotor_row(path.read_text(encoding="utf8"), handle, url, categories)
        credit(row, key, *CITED)
        assert row["id"] not in bank.rows, row["id"]
        bank.rows[row["id"]] = row
    by_sku = defaultdict(list)
    for row in bank.rows.values():
        if row["manufacturer"] == "T-Motor":
            by_sku[row["sku"]].append(row)
    for sku, rows in by_sku.items():
        for row in rows if len(rows) > 1 else []:
            row["sku"] = None
            note(row, f"The store prints item code {sku} on more than one size, so sku is empty.")  # fmt: skip


def tmotor_row(page, handle, url, categories):
    title = plain(re.search(r'(?s)<h1 class="title">(.*?)</h1>', page)[1])
    spec = tmotor_spec(page)
    start = page.find('<h1 class="title">')
    body = plain(page[start : page.find("Top Categories", start)])
    about = " ".join(re.findall(r'<meta name="(?:description|keywords)" content="([^"]*)', page))  # fmt: skip

    model = re.sub(r"(\d)[xX](\d)", r"\1*\2", title)
    size = re.search(r"(\d+(?:\.\d+)?) ?\* ?(\d+(?:\.\d+)?)", model)
    diameter, pitch = tmotor_find(spec, r"diameter"), tmotor_find(spec, r"pitch")
    if diameter and pitch:
        size = numbers(diameter)[0], numbers(pitch)[0]
    elif size:
        size = number(size[1]), number(size[2])
    else:
        code = re.match(r"T(\d\d)(\d\d)\b", title)
        size = int(code[1]) / 10, int(code[2]) / 10
    sku = re.search(r'"sku": ?"([^"]+)"', page)[1]
    row = new_row(
        id="tmotor-" + slug(handle),
        manufacturer="T-Motor",
        series=next(s for p, s in TMOTOR_SERIES if re.match(p, title)),
        name="T-Motor " + re.sub(r" ?-? ?[24]PCS/PAIR", "", title).replace("*", "x"),
        productUrl=url,
        sku=sku,
        listing="variant",
        diameterIn=size[0],
        pitchIn=size[1],
        finish=tmotor_find(spec, r"su(r)?facetreatment"),
    )
    if not (diameter and pitch) and "*" not in model:
        note(row, "The page gives the size only as a model number, read here as diameter and pitch in tenths of an inch.")  # fmt: skip

    printed = re.search(r"\(([\d.]+)(?:mm)?\*([\d.]+) ?mm\)", tmotor_find(spec, r"modelno") or "")  # fmt: skip
    if not printed and diameter:
        printed = re.search(r"[(（]([\d.]+) ?mm", diameter)
    if printed and abs(float(printed[1]) / MM_PER_IN / size[0] - 1) > 0.02:
        note(row, f"The page also prints {printed[1]} mm for the diameter, which does not match the inch size; the inch size is used.")  # fmt: skip

    kind = " ".join(filter(None, (tmotor_find(spec, r"t-motorseries"), tmotor_find(spec, r"type"), title)))  # fmt: skip
    folding = bool(re.search(r"(?i)fold", kind + " ".join(categories)))
    halves = "separated" in kind
    if re.search(r"2 ?blades", kind):
        row["bladeCount"] = 2
    elif "Three-blade" in title:
        row["bladeCount"] = 3
    weight = tmotor_find(spec, r"(averagesingle)?(blade)?weight")
    if weight:
        weight = weight if re.search(r"g$", weight) else weight + " g"
        if tmotor_find(spec, r"weight$"):
            row["weightPublished"] = weight
        else:
            row["weightPublished"] = weight + " (single blade)"
        if folding or halves:
            note(row, "The page gives the weight of a single blade and this propeller has separate blades, so weightG is empty.")  # fmt: skip
        else:
            row["weightG"] = numbers(weight)[0]
            if "single" in row["weightPublished"]:
                note(row, "T-Motor labels the weight “single blade”. This propeller is one piece, so it is read as the weight of one propeller.")  # fmt: skip
    if halves:
        row["name"] += " (separate blades)"
        note(row, "Each propeller comes as two separate blades.")

    material = tmotor_find(spec, r"material")
    if material:
        material = re.sub(r"\s", "", material).lower()
        row["material"] = (
            "carbon fiber and epoxy"
            if material.startswith("cf+")
            else "carbon fiber composite with PMI foam core"
            if "pmi" in material
            else material
        )
    else:
        row["material"] = next(TMOTOR_CATEGORY_MATERIAL[c] for c in sorted(categories) if c in TMOTOR_CATEGORY_MATERIAL)  # fmt: skip
    # The brand name and the recommended-products strip also say "motor".
    own = re.split(r"P80Ⅲ Without Pin|T-motor service center", body)[0]
    own = re.sub(r"(?i)t-?\s?motor", "", f"{own} {about}")
    if re.search(r"(?i)KV ?\d{2,}|\bmotors?\b|\bESC\b|electric", own):
        row["propulsion"] = ["electric"]
    if "PAIR" in title:
        row["configuration"], row["rotation"] = "pair", ["CW", "CCW"]
    if "Push Type" in title:
        note(row, "Push type, as named by T-Motor.")
    if "auz-series-vtol-pusher-propellers" in categories:
        note(row, "T-Motor also lists it as a VTOL pusher propeller.")

    mount = tmotor_find(spec, r"connections")
    row["hubDimensionsPublished"] = mount
    bore = re.search(r"Ø ?([\d.]+) ?mm (?:Center Hole|motor shaft)", mount or "", re.I) or re.search(r"(\d+)mm Hole", title)  # fmt: skip
    if bore:
        row["boreMinMm"] = row["boreMaxMm"] = number(bore[1])

    rpm = tmotor_find(spec, r"recommendedmaxrpm") or (tmotor_find(spec, r"recommendedmaxthrust/rpm") or "").rpartition("/")[2]  # fmt: skip
    if numbers(rpm):
        row["maxRpm"] = numbers(rpm)[0]
    limit, best = tmotor_find(spec, r"limitrpm"), tmotor_find(spec, r"optimumrpm")
    if limit and numbers(limit):
        note(row, f"maxRpm is the recommended maximum; T-Motor's absolute limit is {numbers(limit)[0]} RPM.")  # fmt: skip
    if best:
        note(row, f"No RPM limit is published; the optimum range is {' to '.join(map(str, numbers(best)[:2]))} RPM.")  # fmt: skip
    if not spec:
        note(row, "The page has no specification table.")
    return row


# --- Output ----------------------------------------------------------------


def natural(row):
    return (row["manufacturer"], row["series"], row["diameterIn"], row["pitchIn"], row["id"])  # fmt: skip


def validate(data):
    """Return every problem found in the databank."""
    problems, ids, skus, urls = [], Counter(), Counter(), Counter()
    for row in data["propellers"]:
        where = row.get("id")
        ids[where] += 1
        urls[row["productUrl"]] += row["listing"] == "variant"
        if row["sku"]:
            skus[(row["manufacturer"], row["sku"].upper())] += 1

        def check(ok, message):
            if not ok:
                problems.append(f"{where}: {message}")

        check(list(row) == FIELDS, "fields differ from the schema")
        check(re.fullmatch(r"(apc|mas|tmotor|xoar)-[a-z0-9.-]+", where or ""), "bad id")
        check(re.match(r"https://(www\.masterairscrew|www\.xoarintl|shop\.xoarintl|www\.apcprop|store\.tmotor)\.com/", row["productUrl"]), "bad URL")  # fmt: skip
        check(row["listing"] in ("variant", "sku-table", "size-table"), "bad listing")
        check(row["listing"] == "size-table" or row["sku"] or row["alternateListings"] or any("sku is empty" in n for n in row["notes"]), "SKU missing")  # fmt: skip
        check(row["listing"] != "variant" or row["manufacturer"] in ("APC", "T-Motor") or "?variant=" in row["productUrl"], "variant URL missing")  # fmt: skip
        check(4 <= row["diameterIn"] <= 65, "diameter outside 4 to 65 in")
        check(2 <= row["pitchIn"] <= 30, "pitch outside 2 to 30 in")
        # Published weights run from about 0.05 to 0.75 g per square inch.
        weight = row["weightG"]
        if weight is not None:
            areal = weight / row["diameterIn"] ** 2
            check(0.04 < areal < 1.3, f"weight {weight} g is implausible for the size")
        check(weight is None or row["weightPublished"], "weight without its wording")
        check(row["material"], "material missing")
        check(row["propulsion"] is None or set(row["propulsion"]) <= {"electric", "gas", "glow"}, "bad propulsion")  # fmt: skip
        check(row["bladeCount"] in (None, 2, 3, 4, 5), "bad blade count")
        check(row["configuration"] in (None, "tractor", "pusher", "pair"), "bad configuration")  # fmt: skip
        check((row["rotation"] == ["CW", "CCW"]) == (row["configuration"] == "pair"), "rotation and pair disagree")  # fmt: skip
        check(row["rotation"] in (None, ["CW", "CCW"], ["left-hand"], ["right-hand"]), "bad rotation")  # fmt: skip
        low, high = row["boreMinMm"], row["boreMaxMm"]
        check((low is None) == (high is None), "half a bore range")
        check(low is None or 2 <= low <= high <= 25, "bore outside 2 to 25 mm")
        check(row["maxRpm"] is None or 1000 <= row["maxRpm"] <= 60000, "bad RPM")
        check(row["sources"], "no source")
        check(all(s in data["sources"] for s in row["sources"]), "unknown source")
        cited = {f for fields in row["sources"].values() for f in fields}
        for field in ("diameterIn", "pitchIn", "weightG", "boreMinMm", "maxRpm", "propulsion", "material"):  # fmt: skip
            check(row[field] is None or field in cited, f"{field} has no source")
    problems += [f"{i}: duplicate id" for i, n in ids.items() if n > 1]
    problems += [f"{s}: duplicate SKU" for s, n in skus.items() if n > 1]
    problems += [f"{u}: duplicate variant URL" for u, n in urls.items() if n > 1]
    for name, _, expected in [(v[0], k, v[1]) for k, v in MAS_SERIES.items()]:
        found = sum(r["series"] == name for r in data["propellers"])
        if found != expected:
            problems.append(f"{name}: {found} rows, but the store listed {expected}")
    if data["count"] != len(data["propellers"]):
        problems.append("count does not match the rows")
    return problems


def report(data, bank):
    rows = data["propellers"]
    fields = ("sku", "weightG", "propulsion", "bladeCount", "configuration", "boreMinMm", "maxRpm")  # fmt: skip
    heads = ("SKU", "Weight", "Propulsion", "Blades", "Tractor/pusher", "Bore", "RPM limit")  # fmt: skip
    out = [
        "# Propeller databank coverage",
        "",
        "Written by `build_propellers.py`. The number columns count the rows that are missing each value.",
        "",
        "| Manufacturer | Series | Rows | With variant page | " + " | ".join(heads) + " |",
        "|---|---|" + "---:|" * (2 + len(heads)),
    ]  # fmt: skip
    groups = defaultdict(list)
    for row in rows:
        groups[row["manufacturer"], row["series"]].append(row)
    groups["**Total**", ""] = rows
    for (maker, series), members in groups.items():
        variant = sum(r["listing"] == "variant" for r in members)
        missing = [str(sum(r[f] is None for r in members)) for f in fields]
        out.append(f"| {maker} | {series} | {len(members)} | {variant} | " + " | ".join(missing) + " |")  # fmt: skip
    out += ["", "## Master Airscrew listings", ""]
    out += [f"- {n.removeprefix('Master Airscrew ')}: the filtered store page listed {c['listed']} products, and all have a row." for n, c in bank.counts.items() if "listed" in c]  # fmt: skip
    makers = Counter(r["manufacturer"] for r in rows)
    bundles = {a["sku"] for r in rows if r["manufacturer"] == "APC" for a in r["alternateListings"]}  # fmt: skip
    out += ["", "## APC listings", ""]
    out += [
        f"- Electric Motors filter: {len(bank.apc_shelves['electric-motors'])} products listed.",
        f"- Internal Combustion Engines filter: {len(bank.apc_shelves['internal-combustion-engines'])} products listed.",
        f"- Multi-Copters/Drones menu: {len(bank.apc_shelves['multi-copters-drones'])} products listed, many of them also under Electric Motors.",
        f"- Together these are {len(set().union(*bank.apc_shelves.values()))} products: {makers['APC']} rows, {len(bundles)} four-packs attached to the propeller they contain, and {len(bank.apc_hubs)} hubs without a row.",
        "- Marine propellers and accessories are not included.",
        "",
        "## T-Motor listings",
        "",
        f"- The propeller categories list {bank.tmotor_listed} products, and {makers['T-Motor']} have a row.",
    ]  # fmt: skip
    have = {r["series"] for r in rows}
    out += ["", "## Xoar pages that publish no size table", ""]
    for series, url in bank.no_sizes:
        state = "sizes come from the shop" if series in have else "no sizes published anywhere, so no rows"  # fmt: skip
        out.append(f"- {series}: {state}. {url}")
    out += ["", "## Not read", ""]
    out += [f"- {line}" for line in bank.unread] or ["- None."]
    out += [
        "- https://www.xoarintl.com/uav-propellers/: names suggested sizes per engine without a model, so it adds no rows.",
        "",
    ]  # fmt: skip
    return "\n".join(out)


def build():
    bank = Databank()
    build_master_airscrew(bank)
    build_xoar_shop(bank, *build_xoar_main(bank))
    build_apc(bank)
    build_tmotor(bank)
    rows = sorted(bank.rows.values(), key=natural)
    for row in rows:
        row["sources"] = {k: v for k, v in row["sources"].items() if v or len(row["sources"]) == 1}  # fmt: skip
    used = {s for r in rows for s in r["sources"]}
    data = {
        "schemaVersion": 1,
        "units": {"diameterIn": "in", "pitchIn": "in", "weightG": "g per prop", "boreMinMm": "mm", "boreMaxMm": "mm", "hubThicknessMm": "mm", "maxRpm": "rev/min"},
        "count": len(rows),
        "sources": {k: v for k, v in sorted(bank.sources.items()) if k in used},
        "propellers": rows,
    }  # fmt: skip
    return data, bank


def render(data):
    """One source and one propeller per line, so a change shows as one line."""

    def lines(items):
        return ",\n".join("    " + i for i in items)

    dump = lambda value: json.dumps(value, ensure_ascii=False)  # noqa: E731
    head = [f'  "{k}": {dump(data[k])},' for k in ("schemaVersion", "units", "count")]
    sources = lines(f"{dump(k)}: {dump(v)}" for k, v in data["sources"].items())
    rows = lines(dump(r) for r in data["propellers"])
    return "\n".join(
        ["{", *head, '  "sources": {', sources, "  },", '  "propellers": [', rows, "  ]", "}", ""]  # fmt: skip
    )


def main():
    if "--check" in sys.argv:
        data = json.loads(OUTPUT.read_text())
    else:
        data, bank = build()
    problems = validate(data)
    print("\n".join(problems[:40]))
    if problems:
        sys.exit(f"{len(problems)} problems")
    if "--check" not in sys.argv:
        OUTPUT.write_text(render(data))
        REPORT.write_text(report(data, bank))
    print(f"{data['count']} propellers, no problems found")


if __name__ == "__main__":
    main()
