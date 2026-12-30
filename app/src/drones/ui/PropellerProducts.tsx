import { useQuery } from "@tanstack/react-query";
import { getCalculationClient } from "../../api/client";
import {
  matchPropellers,
  MM_PER_INCH,
  propellerTargets,
} from "../model/propellerProducts";
import { toText } from "../model/fields";
import type { Draft } from "../model/study";

export function PropellerProducts({ draft }: { draft: Draft }) {
  const targets = propellerTargets(draft);
  const { data, isError } = useQuery({
    queryKey: ["propeller-catalog"],
    queryFn: () => getCalculationClient().propellers(),
    staleTime: Infinity,
    enabled: targets.length > 0,
  });
  if (!targets.length) return null;
  if (!data)
    return (
      <p className="text-small">
        {isError
          ? "The propeller catalogue could not load."
          : "Loading propellers…"}
      </p>
    );
  return (
    <details className="mt-4 text-small">
      <summary className="cursor-pointer text-ink-muted">
        Propeller recommendations
      </summary>
      {targets.map((target) => {
        const matches = matchPropellers(target, data);
        const item = ({ product: p, documented }: (typeof matches)[number]) => (
          <div key={p.id} className="my-1">
            <a
              href={p.productUrl}
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              {p.name}
            </a>
            <div className="text-ink-muted">
              {[
                documented ? "Listed with this motor" : "Size match",
                p.sku,
                p.material,
                p.weightG != null && p.weightG + " g each",
                p.maxRpm != null && p.maxRpm + " rpm limit",
                p.rotation?.join("/"),
              ]
                .filter(Boolean)
                .join(", ")}
            </div>
          </div>
        );
        return (
          <div key={target.role} className="mt-3">
            <strong>
              {target.role},{" "}
              {target.configuration === "pair"
                ? "CW/CCW pair"
                : target.configuration}
              ,{" "}
              {toText(target.propDiameterMm / MM_PER_INCH, 2)} ×{" "}
              {toText(target.propPitchMm / MM_PER_INCH, 2)}″
            </strong>
            {matches.length ? (
              item(matches[0])
            ) : (
              <p className="my-1">
                No catalogue product matches this size, drive and arrangement.
              </p>
            )}
            {matches.length > 1 && (
              <details>
                <summary className="cursor-pointer">
                  Other matches ({matches.length - 1})
                </summary>
                {matches.slice(1).map(item)}
              </details>
            )}
          </div>
        );
      })}
      <p className="mb-0 text-ink-muted">
        Check hub fit, rotation, clearance and rated speed with the
        manufacturer. Size matches do not establish thrust or change the design
        mass.
      </p>
    </details>
  );
}
