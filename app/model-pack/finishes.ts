/** Base colour as sRGB hex, then metalness and roughness. */
export const FINISHES = {
  aluminium: [0xc9ced3, 0.85, 0.35],
  cast: [0xa9aeb3, 0.6, 0.6],
  steel: [0x8d9399, 0.9, 0.3],
  black: [0x1b1e22, 0.4, 0.5],
  copper: [0xb5662f, 0.8, 0.4],
  carbon: [0x17191c, 0.1, 0.35],
  nylon: [0x3a3d42, 0, 0.6],
  wood: [0xb98a52, 0, 0.5],
  plastic: [0x24272c, 0, 0.55],
  white: [0xe9ebec, 0, 0.6],
  board: [0x14304a, 0, 0.6],
  gold: [0xd9a441, 0.9, 0.35],
  wrap: [0x2f3b46, 0, 0.45],
  label: [0xd7dce0, 0, 0.5],
  red: [0xc3352b, 0, 0.5],
} as const;

export type Finish = keyof typeof FINISHES;
