const ADJECTIVES = [
  "Quiet",
  "Neon",
  "Swift",
  "Slate",
  "Hollow",
  "Night",
  "Pale",
  "Drift",
  "Sharp",
  "Cinder",
  "Frost",
  "Amber",
  "Echo",
  "Vesper",
  "Moss",
  "Cobalt",
  "Ashen",
  "Stray",
];

const NOUNS = [
  "Fox",
  "Moth",
  "Crow",
  "Hare",
  "Lynx",
  "Wren",
  "Kite",
  "Wolf",
  "Stag",
  "Vole",
  "Hawk",
  "Owl",
  "Pike",
  "Gale",
  "Rook",
  "Dart",
  "Finch",
  "Shrike",
];

export function randomCallsign(): string {
  const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  return `${adj} ${noun}`;
}
