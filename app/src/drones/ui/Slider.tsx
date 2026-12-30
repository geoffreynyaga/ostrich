import type { CSSProperties, InputHTMLAttributes } from "react";

/** A range input with the track filled up to its value. */
export function Slider({
  min,
  max,
  value,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "className"> & {
  min: number;
  max: number;
  value: number;
}) {
  const share = max > min ? (value - min) / (max - min) : 0;
  const part = Math.min(1, Math.max(0, share));
  const style = {
    "--share": `${part * 100}%`,
    "--part": part,
  } as CSSProperties;
  return (
    <input
      type="range"
      min={min}
      max={max}
      value={value}
      className="studio-slider"
      style={style}
      {...rest}
    />
  );
}
