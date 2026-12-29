// Deterministic RNG so the map looks identical every load / every capture
export function makeRng(seed = 20261229) {
  let s = seed >>> 0;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  rnd.range = (a, b) => a + (b - a) * rnd();
  rnd.int = (a, b) => Math.floor(a + (b - a + 1) * rnd());
  rnd.pick = (arr) => arr[Math.floor(rnd() * arr.length) % arr.length];
  rnd.reseed = (seed2) => { s = seed2 >>> 0; };
  return rnd;
}
