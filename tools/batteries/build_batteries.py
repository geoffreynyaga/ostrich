"""Build app/src/data/batteries.json from what fetch_batteries.py saved.

Run with --check to validate the saved JSON instead.
"""

import datetime
import html
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".cache" / "batteries" / "grepow"
SHOPS = {"chinahobbyline.com": "CNHL", "www.upgradeenergytech.com": "Upgrade Energy"}
OUTPUT = ROOT / "app" / "src" / "data" / "batteries.json"
SITE = "https://www.grepow.com/"

NUMBER = r"(\d+(?:\.\d+)?)"
SIZE = re.compile(
    rf"{NUMBER}(?:±[\d.]+)?\s*(?:mm)?[^\d×x*X]*[×x*X]\s*{NUMBER}(?:±[\d.]+)?"
    rf"\s*(?:mm)?[^\d×x*X]*[×x*X]\s*{NUMBER}"
)
FAMILIES = [
    ("Neo Compact", r"neo compact"),
    ("Neo", r"\bneo\b"),
    ("Pro Max", r"pro max"),
    ("Pro", r"tattu pro\b"),
    ("Plus Compact", r"plus 1\.0 compact"),
    ("Plus", r"tattu plus"),
    ("5.0", r"tattu ?5\.0"),
    ("4.0", r"tattu ?4\.0"),
    ("3.5", r"tattu ?3\.5"),
    ("3.0", r"tattu ?3\.0"),
]
# Packs denser than this are heavier than their cells can be, so the printed
# mass or size is wrong. The heaviest consistent pack is near 2.4 g/cm³.
MAX_DENSITY = 2.5


class Tables(HTMLParser):
    """Every table as rows of cell text, with spans repeated."""

    def __init__(self):
        super().__init__()
        self.tables = []
        self.cell = None

    def handle_starttag(self, tag, attrs):
        if tag == "table":
            self.tables.append([])
        elif tag == "tr" and self.tables:
            self.tables[-1].append([])
        elif tag in ("td", "th") and self.tables and self.tables[-1]:
            self.cell = []
            self.span = int(dict(attrs).get("colspan") or 1)
        elif tag == "br" and self.cell is not None:
            self.cell.append(" ")

    def handle_data(self, data):
        if self.cell is not None:
            self.cell.append(data)

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self.cell is not None:
            text = " ".join("".join(self.cell).split())
            self.tables[-1][-1].extend([text] * self.span)
            self.cell = None


def number(pattern, text):
    match = re.search(pattern, text or "", re.I)
    return float(match[1].replace(",", "")) if match else None


def tidy(value):
    return int(value) if value is not None and value == int(value) else value


def capacity(text):
    mah = number(r"([\d,]+(?:\.\d+)?)\s*mAh", text)
    ah = number(rf"{NUMBER}\s*A?h\b", text)
    return mah or (ah and round(ah * 1000))


def size(text):
    match = SIZE.search(text or "")
    return sorted((float(match[i]) for i in (1, 2, 3)), reverse=True) if match else None


def family(text):
    return next((name for name, p in FAMILIES if re.search(p, text, re.I)), None)


def record(page, title, **found):
    """One pack as printed. `title` is where its name and series are read."""
    volts, cells = found.get("volts"), found.get("cells")
    return {
        "page": page,
        "model": found.get("model"),
        "family": family(title),
        "series": cells and int(cells),
        "parallel": found.get("parallel") and int(found["parallel"]),
        "capacityMah": found.get("mah"),
        "nominalV": volts,
        "energyWh": found.get("wh"),
        "continuousC": found.get("c"),
        "continuousA": found.get("amps"),
        "pulseA": found.get("pulse"),
        "pulseS": found.get("seconds"),
        "massG": found.get("grams"),
        "sizeMm": found.get("size"),
        "notes": [],
    }


def column(header, pattern):
    return next((i for i, name in enumerate(header) if re.search(pattern, name, re.I)), None)


def grams(text):
    kilos = number(rf"{NUMBER}\s*kg", text)
    return kilos * 1000 if kilos else number(NUMBER, text)


def from_table(page, table, context):
    header = table[0]
    if re.match(r"model|specification", header[0], re.I) and column(header, "weight") is None:
        table = [list(row) for row in zip(*(r for r in table if len(r) == len(header)))]
        header = table[0]
    mass, dimension = column(header, "weight"), column(header, "dimension|size")
    if mass is None or dimension is None:
        return
    for row in table[1:]:
        cells = dict(enumerate(row))
        text = " ".join(row)

        def at(pattern):
            return cells.get(column(header, pattern))

        name = row[0]
        volts = at("(?:nominal|rated) voltage") or name
        # Vertical tables print the same voltage per cell in brackets.
        volts = re.sub(r"\(.*?\)", "", volts)
        layout = re.search(r"\b(\d+)S(?:(\d+)P)?\b", text)
        peak = at("peak|pulse") or ""
        limit = re.search(r"≤\s*(\d+)\s*S", peak + (at_header(header, "peak|pulse")), re.I)
        rate = at("discharge rate") or name
        # A rate with a time limit in its heading is a pulse, not a steady rate.
        if "≤" in at_header(header, "discharge rate"):
            rate = ""
        yield record(
            page,
            name if family(name) else context + " " + name if "neo" in page else name,
            model=name if re.fullmatch(r"TA[A-Z0-9]{8,}", name) else None,
            cells=layout and layout[1],
            parallel=layout and layout[2],
            volts=number(rf"{NUMBER}\s*V", volts),
            mah=capacity(at("capacity") or name),
            wh=number(rf"{NUMBER}\s*Wh", at("energy") or text),
            c=number(rf"\b{NUMBER}C\b", rate),
            amps=number(rf"{NUMBER}\s*A", at("constant discharge|continuous discharge current")),
            pulse=number(rf"{NUMBER}\s*A", peak),
            seconds=limit and int(limit[1]),
            grams=grams(cells[mass]),
            size=size(cells[dimension]),
        )


def at_header(header, pattern):
    index = column(header, pattern)
    return "" if index is None else header[index]


def page_text(source):
    source = re.sub(r"(?s)<(script|style).*?</\1>", "", source)
    text = html.unescape(re.sub(r"<[^>]+>", " ", source)).replace("\xa0", " ")
    text = " ".join(text.split())
    start = text.rfind("Contact us", 0, text.find("General Process"))
    return text[start:].split("General Process")[0]


def from_specification(page, title, text):
    """The labelled list on a page about one pack."""
    # The title fixes the pack, since related products follow the list.
    amps = r"Continuous (?:Discharge )?Current\s*:\s*(?:\d+C\s*/\s*)?"
    pulse = re.search(
        rf"(?:Peak Discharge Current|Burst Discharge Rate)\s*:\s*(?:\d+C\s*/\s*)?{NUMBER}\s*A\b"
        r"\s*(?:\(?\s*≤\s*(\d+)\s*S)?",
        text,
        re.I,
    )
    sides = re.search(r"(?:Dimensions?|Size)[^:：]{0,12}[:：](.{0,90})", text)
    named = [
        number(rf"(?<!Wire ){side}\s*(?:\([^)]*\))?\s*:\s*{NUMBER}", text)
        for side in ("Length", "Width", "Height")
    ]
    sized = sides and size(re.sub(r"(?<=\b\d) (?=\d)", "", sides[1]))
    layout = re.search(r"\b(\d+)S(?:\s*(\d)P)?\b", title + " " + text)
    # A sentence can end with a voltage per cell, so take the labelled one.
    label = r"(?:Configuration|Nominal Voltage|Norminal Voltage|Voltage)[^:]{0,6}:[^:]{0,24}?"
    return record(
        page,
        title,
        model=(re.search(r"Model NO\.\s*:\s*(TA\w+)", text) or [None, None])[1],
        cells=layout and layout[1],
        parallel=layout and layout[2],
        volts=number(rf"{label}{NUMBER}\s*V", text) or number(rf"{NUMBER}\s*V", title),
        mah=capacity(re.sub(r"(?<=\d) (?=\d)", "", (re.search(r"Capacity[^:]{0,6}:(.{0,30})", text) or ["", ""])[1]))
        or number(rf"Capacity\(mAh\):\s*{NUMBER}", text)
        or capacity(title),
        wh=number(rf"(?:Energy|Power)\s*:\s*{NUMBER}\s*Wh", text),
        c=number(rf"(?<!Burst )(?:Discharge(?: C)? Rate|Continuous Discharge)\s*:\s*{NUMBER}\s*C", text)
        or number(rf"\b{NUMBER}C\b", title),
        amps=number(rf"{amps}{NUMBER}\s*A\b", text),
        pulse=pulse and float(pulse[1]),
        seconds=pulse and pulse[2] and int(pulse[2]),
        grams=number(rf"Weight\s*(?:[(（][^)）]*[)）])?\s*[:：]\s*{NUMBER}", text),
        size=sized or (sorted(named, reverse=True) if all(named) else None),
    )


def settle_capacity(pack):
    """Use the energy's capacity when the part number agrees with it.

    Some tables print 11 Ah for a TARBG38105 pack whose energy gives 10.5 Ah.
    """
    if not pack["energyWh"] or not pack["model"]:
        return
    exact = pack["energyWh"] / pack["nominalV"] * 1000
    rounded = round(exact, -2)
    digits = f"{rounded / 100:.0f}{pack['series']:02d}S"
    if rounded != pack["capacityMah"] and abs(exact - rounded) < 1 and digits in pack["model"]:
        pack["notes"].append(
            f"The page prints {pack['capacityMah'] / 1000:g} Ah; the energy and part number give {rounded / 1000:g} Ah."
        )
        pack["capacityMah"] = rounded


def drop_copied_masses(packs):
    """Empty a mass repeated from a pack of the same cells with fewer in series."""
    seen = {}
    for pack in sorted(packs, key=lambda p: p["series"]):
        cell = (pack["page"], pack["capacityMah"], pack["continuousA"], pack["massG"])
        if pack["massG"] and seen.setdefault(cell, pack["series"]) != pack["series"]:
            pack["notes"].append(
                f"The page prints {pack['massG']:g} g, the same as the {seen[cell]}S pack."
            )
            pack["massG"] = None


def same_pack(a, b):
    def near(x, y, share):
        return x is None or y is None or abs(x - y) <= share * max(x, y)

    if a["model"] and b["model"]:
        return a["model"] == b["model"]
    return (
        all(a[k] == b[k] for k in ("family", "series", "capacityMah", "nominalV"))
        and near(a["parallel"], b["parallel"], 0)
        and near(a["continuousC"], b["continuousC"], 0)
        and near(a["massG"], b["massG"], 0.04)
        and all(abs(x - y) <= 8 for x, y in zip(a["sizeMm"], b["sizeMm"]))
    )


def density(pack):
    """Mass over the box around the pack, in g/cm³."""
    length, width, height = pack["sizeMm"]
    return pack["massG"] / (length * width * height / 1000)


def check(pack):
    """Empty the figures that contradict the others, and say so."""
    expected = pack["nominalV"] * pack["capacityMah"] / 1000
    if pack["energyWh"] and abs(pack["energyWh"] / expected - 1) > 0.03:
        pack["notes"].append(
            f"The page prints {pack['energyWh']:g} Wh, but the voltage and capacity give {expected:.0f} Wh."
        )
        pack["energyWh"] = None
    if not pack["massG"]:
        return
    if density(pack) > MAX_DENSITY:
        pack["notes"].append(
            f"The page prints {pack['massG']:g} g, which is too heavy for the printed size."
        )
        pack["massG"] = None


def describe(pack):
    layout = f"{pack['series']}S" + (f"{pack['parallel']}P" if pack["parallel"] else "")
    words = ["Tattu", pack["family"], f"{pack['capacityMah']:g} mAh", layout]
    if pack["continuousC"]:
        words.append(f"{pack['continuousC']:g}C")
    return " ".join(filter(None, words))


def shop_chemistry(brand, title):
    if brand == "Upgrade Energy" or "Li-ion" in title:
        return "Li-ion"
    return "LiHV" if "LiHV" in title else "LiPo"


def shop_rows():
    """Packs from the shop catalogues, where every product has a labelled list."""
    for site, brand in SHOPS.items():
        for product in json.loads((CACHE.parent / f"{site}.json").read_text()):
            title = " ".join(product["title"].split())
            layout = re.search(r"\b(\d+)S(?:(\d+)P)?\b", title)
            # Hard cases are for cars, and LiFe packs only power receivers.
            if not layout or not capacity(title) or re.search(r"hard ?case|LiFe\b", title, re.I):
                continue
            text = html.unescape(re.sub(r"<[^>]+>", " ", product["body_html"] or ""))
            text = " ".join(text.split())
            text = text[text.rfind("Specifications Configuration") if brand != "CNHL" else max(0, text.find("Specifications")) :]
            dimensions = re.search(r"(?:Dimensions|Max Size)(.{0,70})", text)
            sides = size(dimensions[1]) if dimensions else None
            if sides and re.search(r"[\d.]+ cm", dimensions[1]):
                sides = [round(side * 10, 1) for side in sides]
            mass = re.search(rf"[Ww]eight\s*(?:\([^)]*\))?\s*(?:Approx\.?)?\s*:?\s*{NUMBER}\s*g\b", text)
            stock = re.search(r"(?:Stock Number|SKU)(?: / SKU| \(SKU\))?\s+([A-Z0-9]{6,})", text)
            printed = re.search(r"Configuration (\d+)S(\d+)P", text) or re.search(r"/ (\d+)S(\d+)P /", text)
            volts = re.search(rf"(?:Nominal [Vv]oltage|Voltage)[^\d]{{0,20}}{NUMBER}\s*V", text)
            pack = {
                "page": f"https://{site}/products/{product['handle']}",
                "series": int(layout[1]),
                "parallel": int(layout[2]) if layout[2] else printed and int(printed[2]),
                "capacityMah": capacity(title),
                "nominalV": volts and float(volts[1]),
                "energyWh": number(rf"Energy(?: \([^)]*\))?\s+{NUMBER}\s*Wh\b", text),
                "continuousC": number(rf"\b{NUMBER}C\b", title),
                "continuousA": number(rf"Continuous (?:discharge )?current {NUMBER}\s*A", text),
                "pulseA": None,
                "pulseS": None,
                "massG": mass and float(mass[1]),
                "sizeMm": sides,
                "notes": [],
                "id": f"{brand.lower().replace(' ', '-')}-{product['handle'].removeprefix('cnhl-')}",
                "manufacturer": brand,
                "name": f"{'' if title.startswith('CNHL') or 'CNHL' in title else brand + ' '}{re.sub(r'^[0-9]+ Packs ', '', title)}",
                "chemistry": shop_chemistry(brand, title),
                "model": stock[1] if stock else product["variants"][0]["sku"] if brand != "CNHL" else None,
                "pages": set(),
            }
            if "Estimated pack weight" in text:
                pack["notes"].append("The maker gives the mass as an estimate.")
            yield pack


def chemistry(pack):
    if "semi-solid" in pack["page"] or (pack["model"] or "").startswith(("TARBG", "TARBU")):
        return "semi-solid" if "16000mah-45-6v" not in pack["page"] else "LiHV"
    return "LiHV" if pack["nominalV"] / pack["series"] > 3.75 else "LiPo"


def build():
    found, unread = [], []
    needed = ("series", "capacityMah", "nominalV", "massG", "sizeMm")
    for file in sorted(CACHE.glob("*.html")):
        source = file.read_text(errors="ignore")
        page = SITE + file.name.replace("__", "/")
        title = html.unescape(re.search(r"<h1[^>]*>(.*?)</h1>|<title>(.*?)</title>", source, re.S)[0])
        title = " ".join(re.sub(r"<[^>]+>", " ", title).split())
        if not family(title):
            named = family(file.stem.replace("-", " "))
            title = f"Tattu {named} {title}" if named else title
        parser = Tables()
        parser.feed(source)
        packs = [p for t in parser.tables if len(t) > 1 for p in from_table(page, t, title)]
        if not packs:
            packs = [from_specification(page, title, page_text(source))]
        for pack in packs:
            missing = [key for key in needed if not pack[key]]
            if missing:
                unread.append(f"{file.name}: {describe(pack) if pack['capacityMah'] and pack['series'] else title} has no {', '.join(missing)}")
            else:
                settle_capacity(pack)
                found.append(pack)

    # A page about one pack is fuller than a table row, so it is kept.
    found.sort(key=lambda p: (p["model"] is None, "series" in p["page"]))
    merged = []
    for pack in found:
        twins = [m for m in merged if same_pack(m, pack)]
        if twins:
            best = min(twins, key=lambda m: (
                abs(m["massG"] - pack["massG"]),
                sum(abs(x - y) for x, y in zip(m["sizeMm"], pack["sizeMm"])),
            ))
            if best["massG"] != pack["massG"]:
                best["notes"].append(f"Another page prints {pack['massG']:g} g.")
            for key in ("model", "parallel", "energyWh", "continuousC", "continuousA", "pulseA", "pulseS"):
                best[key] = best[key] if best[key] is not None else pack[key]
            best["pages"].add(pack["page"])
        else:
            pack["pages"] = {pack["page"]}
            merged.append(pack)

    drop_copied_masses(merged)
    for pack in merged:
        slug = re.sub(r"[^a-z0-9]+", "-", (pack["model"] or describe(pack)).lower())
        pack["id"] = slug if slug.startswith("tattu") else "tattu-" + slug
        pack["manufacturer"] = "Tattu"
        pack["name"] = describe(pack)
        pack["chemistry"] = chemistry(pack)
    for pack in shop_rows():
        missing = [key for key in needed if not pack[key]]
        if missing:
            unread.append(f"{pack['page']} has no {', '.join(missing)}")
        elif density(pack) > MAX_DENSITY:
            unread.append(f"{pack['page']} prints a size too small for its mass")
        else:
            merged.append(pack)

    rows = []
    for pack in merged:
        check(pack)
        rows.append(
            {
                "id": pack["id"],
                "manufacturer": pack["manufacturer"],
                "name": pack["name"],
                "chemistry": pack["chemistry"],
                "productUrl": pack["page"],
                "model": pack["model"],
                **{key: tidy(pack[key]) for key in (
                    "series", "parallel", "capacityMah", "nominalV", "energyWh",
                    "continuousC", "continuousA", "pulseA", "pulseS", "massG",
                )},
                "sizeMm": [tidy(side) for side in pack["sizeMm"]],
                "alternateUrls": sorted(pack["pages"] - {pack["page"]}),
                "notes": sorted(set(pack["notes"])),
            }
        )
    counts = {}
    for row in rows:
        counts[row["id"]] = counts.get(row["id"], 0) + 1
    for row in rows:
        if counts[row["id"]] > 1:
            row["id"] += f"-{row['nominalV']:g}v-{'x'.join(f'{s:g}' for s in row['sizeMm'])}".replace(".", "-")
    rows.sort(key=lambda r: (r["manufacturer"], r["series"], r["capacityMah"], r["id"]))
    return rows, unread


def problems(rows):
    ids = [row["id"] for row in rows]
    yield from (f"duplicate id {i}" for i in set(ids) if ids.count(i) > 1)
    for row in rows:
        volts = row["nominalV"] / row["series"]
        # Silicon-anode cells are rated near 3.4 V, high-voltage ones near 3.98 V.
        if not 3.3 <= volts <= 4:
            yield f"{row['id']}: {volts:.2f} V per cell"
        if row["massG"]:
            specific = row["nominalV"] * row["capacityMah"] / row["massG"]
            if not 90 <= specific <= 500:
                yield f"{row['id']}: {specific:.0f} Wh/kg"
        if row["continuousA"] and row["pulseA"] and row["pulseA"] < row["continuousA"]:
            yield f"{row['id']}: pulse current below continuous"
        if not all(5 < side < 500 for side in row["sizeMm"]):
            yield f"{row['id']}: size {row['sizeMm']}"


def main():
    if "--check" in sys.argv:
        rows = json.loads(OUTPUT.read_text())["batteries"]
    else:
        rows, unread = build()
        newest = max(file.stat().st_mtime for file in CACHE.parent.rglob("*.*"))
        data = {
            "schemaVersion": 1,
            "readAt": datetime.date.fromtimestamp(newest).isoformat(),
            "batteries": rows,
        }
        OUTPUT.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
        print("\n".join(unread))
    found = list(problems(rows))
    print("\n".join(found))
    print(f"{len(rows)} batteries, {len(found)} problems")
    sys.exit(bool(found))


if __name__ == "__main__":
    main()
