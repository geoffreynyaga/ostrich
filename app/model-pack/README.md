# Model pack

Generators for the optional 3D equipment models. The app never loads anything
from this folder. A person builds the pack, or is given one, and imports it with
**Detailed models** on the Design or Equipment screen.

```sh
cd app
bun model-pack/build.ts
```

This writes `dist/ostrich-models.zip` and `coverage.md`. The propeller databank
is read from `src/data/propellers.json` when that file exists. Use
`--propellers <file>` for another copy, and `--out <file>` for another place.
Without a databank the pack has the propellers that the app can choose.

## Contents of a pack

- `manifest.json`: one entry per product, checked by
  `src/drones/library/manifest.ts`.
- One binary glTF file per shape, in metres, with Y up and Z forward. Propellers
  of the same outline, size and blade count share a file.

An ID never changes. Raise `revision` when the model of a product changes shape.

## Moving parts

| Node | Turns about |
| --- | --- |
| `turning` in an engine or motor | Z, the shaft |
| `horn` in a servo | X, the output shaft |

A propeller has the back of its hub at the origin. Other models have the middle
of their published box there. Servo tabs and horn reach past the case, and an
engine's propeller washer sits ahead of its propeller face.

## Catalogue

`catalogue/*.json` holds the published figures and their sources. A figure that
the source does not give is `null`. A product with an overall dimension missing
has no model and is listed at the end of `coverage.md`. The `notes` of each entry
say what is scaled off a drawing, borrowed, or drawn to look right.
Engine shapes come from `src/drones/model/engineShape.ts`, which the app's simple
drawing also uses.
