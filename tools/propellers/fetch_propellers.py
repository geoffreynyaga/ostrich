"""Download the manufacturer pages that build_propellers.py reads.

Pages go to .cache/propellers (gitignored) and are never requested twice.
Delete a cached file to refresh it.
"""

import gzip
import hashlib
import json
import re
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from http.client import IncompleteRead
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".cache" / "propellers"
USER_AGENT = "propeller-databank/1.0 (automated agent; read-only)"
DELAY_S = 2.5

XOAR = "https://www.xoarintl.com/"
SHOP = "https://shop.xoarintl.com/"
SHOP_CATALOG = SHOP + "api/ucp/mcp"
# Shopify publishes this profile for agents that do not host their own.
AGENT_PROFILE = (
    "https://shopify.dev/ucp/agent-profiles/2026-08-25/valid-with-capabilities.json"
)
COMMON_CRAWL = "https://data.commoncrawl.org/"
TMOTOR = "https://store.tmotor.com/"
# The linked category, then the store's other two propeller categories.
TMOTOR_CATEGORIES = [
    "uav-propeller",
    "fixed-wing-uav-propellers",
    "vtol-fixed-wing-propeller",
]

NOT_A_PROPELLER = re.compile(
    r"titan-(air-)?t|spinner|clock|adapter|esc|cover|aluminum-hub"
)
TMOTOR_PRODUCT = re.compile(
    r'<a href="product/([^"]+)\.html" ?>\s*<h\d class="product-name">'
)


def request(url, body=None, headers=None):
    """Return the response bytes, waiting as long as a 429 asks.

    A dropped connection is tried again after a pause.
    """
    headers = {"User-Agent": USER_AGENT, **(headers or {})}
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, body, headers)
            with urllib.request.urlopen(req, timeout=30) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            if error.code not in (429, 502, 503, 520) or attempt == 3:
                raise
            wait = int(error.headers.get("Retry-After") or 15)
            print(f"{error.code}: waiting {wait} s", flush=True)
            time.sleep(wait)
        except (urllib.error.URLError, TimeoutError, ConnectionError, IncompleteRead):
            if attempt == 3:
                raise
            time.sleep(5 * (attempt + 1))
    raise RuntimeError(url)


def fetch_xoar_site():
    out = CACHE / "xoar"
    out.mkdir(parents=True, exist_ok=True)
    sitemap = request(XOAR + "sitemap.xml").decode()
    for url in re.findall(r"<loc>([^<]*propellers/[^<]*)</loc>", sitemap):
        name = url.removeprefix(XOAR).strip("/").replace("/", "__") + ".html"
        if (out / name).exists():
            continue
        (out / name).write_bytes(request(url))
        time.sleep(DELAY_S)


def catalog(tool, arguments):
    """Call one read-only tool of the shop's public catalogue interface."""
    key = hashlib.sha256(json.dumps([tool, arguments]).encode()).hexdigest()[:24]
    saved = CACHE / "shop" / "calls" / f"{key}.json"
    if saved.exists():
        return json.loads(saved.read_text())
    body = {
        "jsonrpc": "2.0",
        "id": 1,
        "method": "tools/call",
        "params": {
            "name": tool,
            "arguments": {
                "meta": {"ucp-agent": {"profile": AGENT_PROFILE}},
                "catalog": arguments,
            },
        },
    }
    raw = request(
        SHOP_CATALOG,
        json.dumps(body).encode(),
        {
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
        },
    )
    time.sleep(DELAY_S)
    reply = json.loads(raw)
    if "result" not in reply:
        raise RuntimeError(reply)
    result = reply["result"]
    result = result.get("structuredContent") or json.loads(result["content"][0]["text"])
    saved.parent.mkdir(parents=True, exist_ok=True)
    saved.write_text(json.dumps(result))
    return result


def search(query, available):
    """Return every matching product.

    "available: false" finds products with a variant out of stock and leaves
    out those fully in stock, so a full listing needs both searches.
    """
    products, cursor = [], None
    while True:
        page = {"limit": 50, **({"cursor": cursor} if cursor else {})}
        reply = catalog(
            "search_catalog",
            {"query": query, "filters": {"available": available}, "pagination": page},
        )
        products += reply["products"]
        if not reply["pagination"].get("has_next_page"):
            return products
        cursor = reply["pagination"]["cursor"]


def select(product_id, chosen):
    reply = catalog(
        "get_product",
        {
            "id": product_id,
            "selected": [{"name": n, "label": v} for n, v in chosen],
            "filters": {"available": False},
        },
    )
    return reply["product"]


def matches(variant, chosen):
    options = {o["name"]: o["label"] for o in variant["options"]}
    return all(options.get(name) == label for name, label in chosen)


def all_variants(product):
    """Fill in the variants a search result leaves out after its first ten."""
    found = {v["id"]: v for v in product["variants"]}
    options = product.get("options") or []
    missing = []

    def visit(chosen, rest, exists):
        if not exists:
            return
        if not rest:
            if any(matches(v, chosen) for v in found.values()):
                return
            for variant in select(product["id"], chosen)["variants"]:
                if matches(variant, chosen):
                    found[variant["id"]] = variant
            if not any(matches(v, chosen) for v in found.values()):
                missing.append(chosen)
            return
        name = rest[0]["name"]
        for value in rest[0]["values"]:
            step = chosen + [(name, value["label"])]
            if len(rest) == 1:
                visit(step, [], value.get("exists", True))
                continue
            reply = select(product["id"], step)
            for variant in reply["variants"]:
                found[variant["id"]] = variant
            narrowed = [
                next(o for o in reply["options"] if o["name"] == r["name"])
                for r in rest[1:]
            ]
            visit(step, narrowed, True)

    visit([], options, True)
    return {**product, "variants": list(found.values()), "unresolved": missing}


def fetch_shop():
    out = CACHE / "shop"
    out.mkdir(parents=True, exist_ok=True)
    listing, sitemap = out / "_search.json", out / "_sitemap.xml"
    if not sitemap.exists():
        index = request(SHOP + "sitemap.xml").decode()
        url = re.search(r"<loc>([^<]*sitemap_products[^<]*)</loc>", index)[1]
        sitemap.write_bytes(request(url.replace("&amp;", "&")))
    products = {}
    if listing.exists():
        products = {p["handle"]: p for p in json.loads(listing.read_text())}
    listed = set(re.findall(r"<loc>[^<]*/products/([^<]+)</loc>", sitemap.read_text()))
    for available in (False, True):
        if {h for h in listed - products.keys() if not NOT_A_PROPELLER.search(h)}:
            for product in search("propeller", available):
                products.setdefault(product["handle"], product)
    listing.write_text(json.dumps(list(products.values())))
    absent = {h for h in listed - products.keys() if not NOT_A_PROPELLER.search(h)}
    (out / "_absent.json").write_text(json.dumps(sorted(absent)))
    for handle, product in products.items():
        path = out / f"{handle}.json"
        if NOT_A_PROPELLER.search(handle) or path.exists():
            continue
        path.write_text(json.dumps(all_variants(product)))
        print(handle, flush=True)


def fetch_capture(folder, capture):
    """Read one page of the Common Crawl archive by its byte range."""
    path = CACHE / folder / capture["cacheFile"]
    if path.exists():
        return
    start = capture["offset"]
    end = start + capture["length"] - 1
    record = gzip.decompress(
        request(
            COMMON_CRAWL + capture["warc"], headers={"Range": f"bytes={start}-{end}"}
        )
    )
    page = record.split(b"\r\n\r\n", 2)[2]
    path.write_bytes(gzip.decompress(page) if page[:2] == b"\x1f\x8b" else page)


def fetch_captures(folder):
    (CACHE / folder).mkdir(parents=True, exist_ok=True)
    captures = Path(__file__).with_name(f"{folder}_captures.json")
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(partial(fetch_capture, folder), json.loads(captures.read_text())))


def fetch_tmotor():
    out = CACHE / "tmotor"
    out.mkdir(parents=True, exist_ok=True)

    def page(url, name):
        path = out / name
        if not path.exists():
            path.write_bytes(request(url))
            time.sleep(DELAY_S)
        return path.read_text(encoding="utf8")

    products = {}
    categories = list(TMOTOR_CATEGORIES)
    for category in categories:
        listing = page(f"{TMOTOR}categorys/{category}", f"category_{category}.html")
        # A parent page shows a few products of each series, then "View More".
        for child in re.findall(r'href="categorys/([^"]+)"\s+title=" View More"', listing):
            if child not in categories:
                categories.append(child)
        for handle in TMOTOR_PRODUCT.findall(listing):
            products.setdefault(handle)
    for handle in products:
        page(f"{TMOTOR}product/{handle}.html", f"product_{handle}.html")


STEPS = {
    "xoar": fetch_xoar_site,
    "shop": fetch_shop,
    "mas": partial(fetch_captures, "mas"),
    "apc": partial(fetch_captures, "apc"),
    "tmotor": fetch_tmotor,
}

if __name__ == "__main__":
    for step in sys.argv[1:] or STEPS:
        STEPS[step]()
