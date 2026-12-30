import { tile, type Tile } from "../model/tile";

const SIZE = { width: 860, height: 340 };

export interface Share {
  label: string;
  value: number;
  /** The kind of part it is, which sets its colour. */
  kind: string;
}

const percent = (share: number) =>
  share < 0.01 ? "Under 1%" : `${Math.round(share * 100)}%`;

/** Whether a name fits under the percentage, in the units of the tiles. */
function fits(label: string, width: number, height: number): boolean {
  const perLine = (width - 24) / 7.5;
  const longest = Math.max(...label.split(" ").map((word) => word.length));
  const lines = Math.ceil(label.length / perLine);
  return longest <= perLine && height >= 40 + lines * 18;
}

function TileText({ label, share, width, height }: Share & Tile & { share: number }) {
  if (width < 46 || height < 26) return null;
  const named = fits(label, width, height);
  return (
    <span className="block px-3 py-2.5 leading-[1.2] text-white">
      <span
        className={`block font-semibold ${
          named && share >= 0.15 ? "text-[32px] tracking-[-0.02em]" : "text-copy"
        }`}
      >
        {percent(share)}
      </span>
      {named ? <span className="mt-1 block text-copy">{label}</span> : null}
    </span>
  );
}

/**
 * Parts of a whole, each a tile whose area is its share, largest first. Tiles
 * too small for their name still give it on hover, and in the list beside it.
 */
export function ShareMap({
  label,
  shares,
  kinds,
}: {
  /** What the figure shows, as a sentence that states the result. */
  label: string;
  shares: Share[];
  /** Background class of each kind, in the order of the key. */
  kinds: Record<string, string>;
}) {
  const sorted = shares
    .filter(({ value }) => value > 0)
    .sort((a, b) => b.value - a.value);
  const total = sorted.reduce((sum, { value }) => sum + value, 0);
  const tiles = tile(
    sorted.map(({ value }) => value),
    SIZE.width,
    SIZE.height
  );
  const used = Object.entries(kinds).filter(([kind]) =>
    sorted.some((share) => share.kind === kind)
  );
  return (
    <div className="max-w-[860px]">
      <div
        role="img"
        aria-label={label}
        className="relative w-full overflow-hidden rounded-lg max-sm:!aspect-square"
        style={{ aspectRatio: `${SIZE.width} / ${SIZE.height}` }}
      >
        {sorted.map((share, i) => {
          const { x, y, width, height } = tiles[i];
          return (
            <div
              key={share.label}
              title={`${share.label}, ${percent(share.value / total)}`}
              className="absolute p-px"
              style={{
                left: `${(100 * x) / SIZE.width}%`,
                top: `${(100 * y) / SIZE.height}%`,
                width: `${(100 * width) / SIZE.width}%`,
                height: `${(100 * height) / SIZE.height}%`,
              }}
            >
              <div
                className={`h-full overflow-hidden rounded-sm hover:brightness-110 ${kinds[share.kind]}`}
              >
                <TileText {...share} {...tiles[i]} share={share.value / total} />
              </div>
            </div>
          );
        })}
      </div>
      <ul className="m-0 mt-3 flex list-none flex-wrap gap-x-5 gap-y-1.5 p-0 text-small text-ink-body">
        {used.map(([kind, fill]) => (
          <li key={kind} className="flex items-center gap-2">
            <span aria-hidden="true" className={`h-3 w-3 rounded-sm ${fill}`} />
            {kind}
          </li>
        ))}
      </ul>
    </div>
  );
}
