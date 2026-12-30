"""Download the pages and shop catalogues that build_batteries.py reads.

Grepow makes the Tattu brand. Downloads go to .cache/batteries (gitignored) and are
never requested twice. Delete a cached file to refresh it.
"""

import json
import re
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".cache" / "batteries" / "grepow"
SITE = "https://www.grepow.com/"
SECTIONS = ("uav-battery/", "semi-solid-state-battery/")
SHOPS = ("chinahobbyline.com", "www.upgradeenergytech.com")
USER_AGENT = "battery-databank/1.0 (automated agent; read-only)"
DELAY_S = 0.5


def get(url):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def download(url):
    file = CACHE / url.removeprefix(SITE).replace("/", "__")
    if not file.exists():
        file.write_bytes(get(url))
        time.sleep(DELAY_S)


def download_catalogue(shop):
    file = CACHE.parent / f"{shop}.json"
    if file.exists():
        return
    products, page = [], []
    while not products or len(page) == 250:
        number = len(products) // 250 + 1
        page = json.loads(get(f"https://{shop}/products.json?limit=250&page={number}"))["products"]
        products += page
        time.sleep(DELAY_S)
    file.write_text(json.dumps(products))


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    links = re.findall(r"<loc>([^<]+)", get(SITE + "sitemap.xml").decode())
    urls = {url for url in links if url.removeprefix(SITE).startswith(SECTIONS)}
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(download, sorted(urls)))
    for shop in SHOPS:
        download_catalogue(shop)
    print(f"{len(urls)} pages and {len(SHOPS)} catalogues in {CACHE.parent}")


if __name__ == "__main__":
    main()
