// Equirectangular (plate carrée) projection in the viewBox units of
// resources/images/AtlasMap.svg, which scripts/genAtlasMap.ts draws with d3's
// geoEquirectangular at this scale. X is linear in longitude and Y in latitude,
// so the world renders as a plain rectangle — no globe/pillow curvature at the
// poles.
export const ATLAS_MAP_WIDTH = 1000;
export const ATLAS_MAP_SCALE = ATLAS_MAP_WIDTH / (2 * Math.PI);
export const ATLAS_MAP_HEIGHT = Math.ceil(
  2 * ATLAS_MAP_SCALE * (Math.PI / 2),
);

export function projectToAtlas(lat: number, lon: number): [number, number] {
  const lambda = ((lon * Math.PI) / 180) * ATLAS_MAP_SCALE;
  const phi = ((lat * Math.PI) / 180) * ATLAS_MAP_SCALE;
  return [
    ATLAS_MAP_WIDTH / 2 + lambda,
    ATLAS_MAP_HEIGHT / 2 - phi,
  ];
}
