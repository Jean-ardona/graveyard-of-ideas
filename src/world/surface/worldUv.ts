/**
 * Texture coordinates from positions, so a texture has the same scale on every object whatever its
 * size. Pure: no React, Three.js, DOM, store or timers. Positions are a flat list of triangles (three
 * vertices, nine numbers each, not indexed). Each triangle is projected along the axis it faces most, so a
 * wall shows the texture upright and a floor shows it flat.
 * - `box`: the axis among x, y and z that the triangle faces most. On walls `v` is the height.
 * - `roof`: the axis among x and z only, so on a sloped roof `v` runs up the slope and the rows of a
 *   shingle texture run along the eaves.
 */

export type UvMode = 'box' | 'roof';

/** Smallest tile in metres that is taken as given; anything smaller (or bad) counts as 1. */
export const MIN_TILE = 1e-6;

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Two texture coordinates per vertex: `positions.length / 3 * 2` numbers. `tile` is the size in metres of
 * one repeat of the texture; a bad one, or one below `MIN_TILE`, counts as 1. Vertices left over after the last
 * whole triangle are projected from above. Every output is finite for finite positions; a bad position
 * counts as 0.
 */
export function projectUvs(positions: ArrayLike<number>, tile: number, mode: UvMode = 'box'): Float32Array {
  // A tile below a micrometre would make the scale overflow, so it counts as bad too.
  const safeTile = finiteOr(tile, 1);
  const scale = 1 / (safeTile >= MIN_TILE ? safeTile : 1);
  const vertices = Math.floor(positions.length / 3);
  const uvs = new Float32Array(vertices * 2);
  const at = (index: number): number => finiteOr(positions[index] as number, 0);
  const whole = Math.floor(vertices / 3) * 3;
  for (let first = 0; first < vertices; first += 3) {
    let axis: 'x' | 'y' | 'z' = 'y';
    if (first < whole) {
      const ax = at(first * 3);
      const ay = at(first * 3 + 1);
      const az = at(first * 3 + 2);
      const e1x = at(first * 3 + 3) - ax;
      const e1y = at(first * 3 + 4) - ay;
      const e1z = at(first * 3 + 5) - az;
      const e2x = at(first * 3 + 6) - ax;
      const e2y = at(first * 3 + 7) - ay;
      const e2z = at(first * 3 + 8) - az;
      const nx = Math.abs(e1y * e2z - e1z * e2y);
      const ny = Math.abs(e1z * e2x - e1x * e2z);
      const nz = Math.abs(e1x * e2y - e1y * e2x);
      if (mode === 'roof') axis = nx > nz ? 'x' : nx < nz ? 'z' : 'y';
      else axis = nx > ny && nx >= nz ? 'x' : nz > ny && nz > nx ? 'z' : 'y';
    }
    const last = Math.min(vertices, first + 3);
    for (let vertex = first; vertex < last; vertex += 1) {
      const x = at(vertex * 3);
      const y = at(vertex * 3 + 1);
      const z = at(vertex * 3 + 2);
      let u: number;
      let v: number;
      if (mode === 'roof' && axis === 'x') {
        u = z;
        v = x;
      } else if (axis === 'x') {
        u = z;
        v = y;
      } else if (axis === 'z' && mode === 'box') {
        u = x;
        v = y;
      } else {
        u = x;
        v = z;
      }
      uvs[vertex * 2] = u * scale;
      uvs[vertex * 2 + 1] = v * scale;
    }
  }
  return uvs;
}
