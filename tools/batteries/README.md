# Battery databank

`app/src/data/batteries.json` holds one row per drone battery sold or listed by
Tattu, CNHL and Upgrade Energy. It is generated; edit `build_batteries.py`,
never the JSON.

## Commands

Run from the repository root. Python 3 only, no packages.

```sh
python3 tools/batteries/fetch_batteries.py          # download what is missing
python3 tools/batteries/build_batteries.py          # write the JSON, list unread packs
python3 tools/batteries/build_batteries.py --check  # validate the saved JSON
```

Downloads are kept in `.cache/batteries/` (ignored by git). Delete that folder
to refresh every page.

## Sources

| Brand | Source |
|---|---|
| Tattu | Product pages and series tables on www.grepow.com, the maker |
| CNHL | Public product catalogue of chinahobbyline.com |
| Upgrade Energy | Public product catalogue of www.upgradeenergytech.com |

Left out:

- CNHL hard-case car packs, single cells and LiFe receiver packs.
- Tattu 5.0 packs, whose page prints no voltage.
- The CNHL 6S 6200 mAh Racing pack, whose printed size is too small for its mass.
- MaxAmps, Foxtech, HobbyKing and Ovonic, whose sites refuse automated reading.

## Row fields

| Field | Meaning |
|---|---|
| `id` | Stable ID made from the part number, the shop address or the pack name |
| `chemistry` | `LiPo`, `LiHV`, `Li-ion` or `semi-solid` |
| `model` | Part number or stock number |
| `series`, `parallel` | Cell layout |
| `capacityMah`, `nominalV`, `energyWh` | As printed. Energy is empty when the page does not print it or prints one that contradicts the voltage and capacity |
| `continuousC` | Advertised steady discharge rate |
| `continuousA` | Printed steady current |
| `pulseA`, `pulseS` | Short-time current and how long it is allowed |
| `massG` | Grams for one pack, also when the shop sells several together |
| `sizeMm` | Sides in millimetres, longest first |
| `alternateUrls` | Other pages that list the same pack |
| `notes` | Conflicts between figures and reasons a value is empty |

`null` means the maker does not publish the value or that it contradicts the
others.
