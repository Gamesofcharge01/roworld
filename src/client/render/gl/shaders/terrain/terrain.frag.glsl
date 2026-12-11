#version 300 es
precision highp float;
precision highp usampler2D;

uniform sampler2D uTerrain;
uniform usampler2D uTerrainBytes; // R8UI — terrain byte per tile (bit 7 = isLand)

in vec2 vUV;
out vec4 fragColor;

// MAP_W / MAP_H are injected by shaderSrc() in TerrainPass.
// Flat RoWorld-style posterized palette: calm blue water with a light-blue
// coastal rim, white mountains/ice, light-gray foothills, green plains,
// sandy-cream deserts. Land vs water comes from the native per-tile terrain
// byte, and snow/glacier vs foothills come from the native elevation
// magnitude (bits 0-4), not from luminance. White/snow is banned in the
// northern subarctic zone (Siberia, Scandinavia, Alaska, mainland Canada) so
// tundra never reads as ice; only Greenland and the southern mountain ranges
// (Himalayas, Andes, Alps, Caucasus, US Rockies) plus Antarctica keep it.

// Pixels outside the lens are transparent or a neutral-gray interface
// background. Leave them untouched so no land fringe shows at screen edges.
bool isOutsideLens(vec4 c) {
  if (c.a < 0.1) return true;
  float lum = dot(c.rgb, vec3(0.299, 0.587, 0.114));
  return abs(c.r - c.g) < 0.015 &&
         abs(c.g - c.b) < 0.015 &&
         lum > 0.2 && lum < 0.8;
}

// White/snow is only allowed south of the subarctic line and inside the
// Greenland rectangle; the rest of the northern zone must fall back to the
// green/sand shading so its tundra/boreal plains never read as snow.
const float NORTH_POLAR_LIMIT = 0.22;  // uv.y = 0 is north (map top)
const vec2 GREENLAND_MIN = vec2(0.30, 0.00);
const vec2 GREENLAND_MAX = vec2(0.43, 0.16);

bool inGreenland(vec2 uv) {
  return uv.x >= GREENLAND_MIN.x && uv.x <= GREENLAND_MAX.x &&
         uv.y >= GREENLAND_MIN.y && uv.y <= GREENLAND_MAX.y;
}

bool suppressNorthernSnow(vec2 uv) {
  return uv.y < NORTH_POLAR_LIMIT && !inGreenland(uv);
}

vec3 roWorldPalette(vec4 c, bool isLand, uint mag, bool banSnow) {
  if (!isLand) {
    return vec3(0.22, 0.39, 0.56); // calm ocean blue
  }
  // White snow / glaciers: read the native elevation magnitude directly, not
  // luminance. Only the highest peaks and polar ice sheets (Greenland,
  // Antarctica, Himalayas, Andes, Rockies, Alps, Caucasus) reach mag >= 24.
  // In the forbidden northern zone these tiers are disabled so tundra plains
  // keep their green/sand tones.
  if (!banSnow && mag >= 24u) {
    return vec3(0.95, 0.96, 0.97);
  }
  // Light-gray foothills: transitional mountain zones.
  if (!banSnow && mag >= 18u) {
    return vec3(0.87, 0.85, 0.81);
  }
  // Forests / plains: green channel dominates red.
  if (c.g >= c.r * 0.95) {
    return vec3(0.75, 0.85, 0.66);
  }
  // Deserts / dry steppe.
  return vec3(0.93, 0.89, 0.78);
}

void main() {
  vec4 tex = texture(uTerrain, vUV);
  if (isOutsideLens(tex)) {
    discard;
  }

  ivec2 tc = ivec2(
    int(vUV.x * float(MAP_W)),
    int(vUV.y * float(MAP_H))
  );
  tc = clamp(tc, ivec2(0), ivec2(MAP_W - 1, MAP_H - 1));

  uint tb = texelFetch(uTerrainBytes, tc, 0).r;
  bool isLand = (tb & 0x80u) != 0u;

  // Impassable area outside the lens (bit 0-4 = 31) — render as the clear
  // background, don't paint land colors over the corners.
  if (isLand && (tb & 0x1fu) == 31u) {
    discard;
  }

  uint mag = tb & 0x1fu;
  bool banSnow = suppressNorthernSnow(vUV);
  vec3 col = roWorldPalette(tex, isLand, mag, banSnow);

  // Light-blue coastal rim: a water texel next to land is tinted toward foam.
  if (!isLand) {
    bool nearLand = false;
    for (int dx = -1; dx <= 1; dx++) {
      for (int dy = -1; dy <= 1; dy++) {
        if (dx == 0 && dy == 0) continue;
        ivec2 nc = ivec2(tc.x + dx, tc.y + dy);
        nc = clamp(nc, ivec2(0), ivec2(MAP_W - 1, MAP_H - 1));
        uint nb = texelFetch(uTerrainBytes, nc, 0).r;
        if ((nb & 0x80u) != 0u) {
          nearLand = true;
        }
      }
    }
    if (nearLand) {
      col = mix(col, vec3(0.55, 0.70, 0.85), 0.7);
    }
  }

  fragColor = vec4(col, 1.0);
}
