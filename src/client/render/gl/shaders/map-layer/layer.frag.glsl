#version 300 es
precision highp float;
precision highp usampler2D;

// Layer RGBA texture (PNG with transparency).
uniform sampler2D uLayerTex;

// Raw terrain bytes (R8UI): bit 7 = isLand.
uniform usampler2D uTerrainBytes;

// Per-tile destroyed mask (R8UI): 0 = intact, 1 = destroyed.
// Only sampled when uNukeable > 0.
uniform usampler2D uDestroyedMask;

// 0 = land layer (visible only on land tiles), 1 = water layer.
uniform int uPlacement;

// 0 = permanent, 1 = destroyed in nuke blast radius.
uniform int uNukeable;

// 0.0 = hidden (user toggle), 1.0 = visible.
uniform float uVisible;

// Per-layer alpha multiplier (0–1).  Manifest default × user slider.
uniform float uAlpha;

in vec2 vUV;
out vec4 fragColor;

void main() {
  // User toggle.
  if (uVisible < 0.5) discard;

  // Sample layer texture first; if transparent, discard immediately before
  // reading terrain bytes or destroyed masks. This avoids massive texture
  // memory bandwidth on 10,000x5,000 maps where 70%+ of each layer is transparent.
  vec4 layer = texture(uLayerTex, vUV);
  if (layer.a < 0.01) discard;

  // Neutral gray interface background outside the lens — don't paint it.
  float gradLum = dot(layer.rgb, vec3(0.299, 0.587, 0.114));
  if (abs(layer.r - layer.g) < 0.015 && abs(layer.g - layer.b) < 0.015 &&
      gradLum > 0.2 && gradLum < 0.8) {
    discard;
  }

  ivec2 tc = ivec2(
    int(vUV.x * float(MAP_W)),
    int(vUV.y * float(MAP_H))
  );
  tc = clamp(tc, ivec2(0), ivec2(MAP_W - 1, MAP_H - 1));

  // Native land/water mask: bit 7 of the terrain byte.
  uint terrainByte = texelFetch(uTerrainBytes, tc, 0).r;
  bool isLand = (terrainByte & 0x80u) != 0u;
  // Bit 6 = shoreline (coastal fringe) tile.
  bool isShoreline = (terrainByte & 0x40u) != 0u;

  if (uPlacement == 0 && !isLand) discard;  // land layer on water tile
  if (uPlacement == 1 && isLand) discard;   // water layer on land tile

  // Nukeable: skip destroyed tiles.
  if (uNukeable == 1) {
    uint destroyed = texelFetch(uDestroyedMask, tc, 0).r;
    if (destroyed > 0u) discard;
  }

  // Flat RoWorld-style posterized palette. Land vs water comes from the
  // native terrain byte, not from guessing water by hue. Snow/glacier vs
  // foothills come from the native elevation magnitude (bits 0-4), so only
  // Antarctica, Greenland and true high mountain ranges turn white/gray. The
  // northern subarctic zone (Siberia, Scandinavia, Alaska, mainland Canada)
  // bans snow entirely — its tundra falls back to green/sand.
  float r = layer.r;
  float g = layer.g;
  uint mag = uint(terrainByte) & 0x1fu;
  bool banSnow = uv.y < 0.22 && !(uv.x >= 0.30 && uv.x <= 0.43 && uv.y <= 0.16);

  vec3 col;
  if (!isLand) {
    // Ocean — calm blue, lighter foam along the shoreline.
    col = isShoreline ? vec3(0.55, 0.70, 0.85) : vec3(0.22, 0.39, 0.56);
  } else if (!banSnow && mag >= 24u) {
    col = vec3(0.95, 0.96, 0.97); // white snow / glaciers
  } else if (!banSnow && mag >= 18u) {
    col = vec3(0.87, 0.85, 0.81); // light-gray foothills
  } else if (g >= r * 0.95) {
    col = vec3(0.75, 0.85, 0.66); // forests / plains
  } else {
    col = vec3(0.93, 0.89, 0.78); // deserts / dry steppe
  }

  fragColor = vec4(col, layer.a * uAlpha);
}
