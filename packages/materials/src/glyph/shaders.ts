// The GLSL ES 3.00 sources of Glyphfield's original materials (PLAN wave 3.1 and 3.2; the HTML
// slides design 3.3): one prelude with the eleven controls and three palette colours as uniforms,
// and one body per program. Copied from Kevin Liu's Glyphfield (`src/lib/originalMaterialShaders.ts`
// and `src/lib/liveMaterialPolar.ts`, MIT, THIRD_PARTY_NOTICES.md), with the program ids renamed to
// Turboslide's catalog slugs. The hash without sine is Dave Hoskins' (MIT). Holo cloth is the
// plain GLSL textile on u_time, so any moment can be drawn; the pointer the foil and the cloth read
// is fixed at the centre by the engine. Palette colours arrive in linear light (u_color_*) and
// OKLab (u_lab_*); writeColor applies brightness, a highlight shoulder, grain, sRGB encoding and a
// one-step dither. Patterns are sized in a 900 px tall reference frame, the sheet's height.
// Strings only, no DOM: the hosted capture reads them in Node.

const GLYPH_PROGRAM_IDS = [
  'mesh-gradient',
  'grain-gradient',
  'dither-gradient',
  'liquid-glass',
  'caustics',
  'iridescent-foil',
  'nebula',
  'silk-ribbons',
  'spectral-bloom',
  'architectural-chrome',
  'radiant-void',
  'galactic-rings',
  'chrome-glares',
  'relief-gradient',
  'orbit-gradient',
  'soft-register',
  'holo-cloth',
  'carved-writing',
  'doubled-flow',
  'metal-diamond',
  'parted-smoke',
] as const;

export type GlyphProgramId = (typeof GLYPH_PROGRAM_IDS)[number];

export const GLYPH_VERTEX_SOURCE = `#version 300 es
in vec2 a_position;

void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

/** The 8 by 8 screen the two-colour programs print through. */
const BAYER = `
// A dot of the screen, in canvas pixels.
uniform float u_cell;
// The 8 by 8 Bayer threshold of a cell, 0 to 63.
float bayer(ivec2 c) {
  int value = 0;
  for (int bit = 0; bit < 3; bit++) {
    int x = (c.x >> bit) & 1;
    int y = (c.y >> bit) & 1;
    value += (((x ^ y) << 1) | y) << (2 * (2 - bit));
  }
  return float(value);
}
`;

const SHEET_UNIT = `// Pixels per sheet unit, for a sheet 1600 by 900 that covers the box.
float sheetUnit() {
  return max(u_resolution.x / 1600.0, u_resolution.y / 900.0);
}
`;

/** The dots of a two-colour program on a sheet 1600 by 900 that covers the box, 800 across. */
const DOTS = `
uniform vec3 u_srgb_a;
uniform vec3 u_srgb_c;
${BAYER}
vec2 dotAt() {
  return floor(vec2(gl_FragCoord.x, u_resolution.y - gl_FragCoord.y) / u_cell);
}

${SHEET_UNIT}
vec2 sheetAt() {
  return ((dotAt() + 0.5) * u_cell - u_resolution * 0.5) / sheetUnit() + vec2(800.0, 450.0);
}

void printTone(float tone) {
  bool on = tone > (bayer(ivec2(mod(dotAt(), 8.0))) + 0.5) / 64.0;
  fragColor = vec4(on ? mix(u_srgb_a, u_srgb_c, 0.92) : u_srgb_a, 1.0);
}
`;

/** Reads a carving's map (glyph/carved.ts) and lights its cut; a pool without falloff is no carving. */
const CARVED = `
uniform sampler2D u_map;
uniform vec3 u_pool;

const float DEPTH = 0.055;

float carved(vec2 uv, vec2 sheet, vec3 light, vec3 pool, float dark, float lod) {
  vec4 map = textureLod(u_map, uv, lod);
  vec2 tilt = map.rg * 2.0 - 1.0;
  vec3 normal = vec3(tilt, sqrt(max(0.0, 1.0 - dot(tilt, tilt))));
  float depth = map.b;
  vec2 at = (uv - 0.5) * sheet;
  vec3 toLight = normalize(light - vec3(at, -depth * DEPTH));
  // March from the surface towards the light and stop at a wall that stands above the ray.
  float lit = 1.0;
  vec2 slope = toLight.xy / max(toLight.z, 0.05);
  for (int i = 1; i <= 18; i++) {
    float rise = float(i) * 0.0032;
    float wall = -textureLod(u_map, uv + slope * rise / sheet, lod).b * DEPTH;
    if (wall > -depth * DEPTH + rise + 0.0016) lit = 0.0;
  }
  float flatLight = max(light.z / length(light - vec3(at, 0.0)), 0.001);
  float relative = max(dot(normal, toLight), 0.0) * mix(0.1, 1.0, lit) / flatLight;
  vec2 offset = (at - pool.xy) / vec2(1.25, 1.0);
  float glow = exp(-dot(offset, offset) * pool.z);
  float cut = smoothstep(0.045, 0.1, depth);
  if (dark > 0.5) return clamp(cut * mix(0.2, 0.98, smoothstep(0.15, 1.7, relative)) * (0.62 + 0.38 * glow), 0.0, 0.985);
  return clamp(1.0 - cut * max((1.0 - smoothstep(0.02, 0.72, relative)) * (0.72 + 0.28 * glow), 0.2), 0.0, 1.0);
}

// Where the slow light stands at a time in seconds.
vec2 spotAt(float seconds) {
  return vec2(sin(seconds * 0.42 - 0.8) * 0.86, -0.46 + cos(seconds * 0.31) * 0.16);
}

// The map level whose texels are as large as a dot of a box this many dots across.
float dotLod(float across) {
  return log2(max(1.0, float(textureSize(u_map, 0).x) / across));
}
`;

/** A carved word on a sheet 1600 by 900, for a program that runs behind it. */
const WORD = `
${CARVED}
float cutAt(vec2 p) {
  return u_pool.z > 0.0 ? smoothstep(0.045, 0.1, textureLod(u_map, p / vec2(1600.0, 900.0), 0.0).b) : 0.0;
}

float wordAt(vec2 p, float seconds, float dark) {
  vec2 spot = spotAt(seconds);
  return carved(p / vec2(1600.0, 900.0), vec2(16.0 / 9.0, 1.0), vec3(normalize(spot) * 2.2, 1.15), vec3(u_pool.xy + spot * 0.18, u_pool.z), dark, dotLod(800.0));
}
`;

const PRELUDE = `#version 300 es
precision highp float;
precision highp int;

uniform vec2 u_resolution;
uniform vec2 u_pointer;
uniform float u_time;
uniform vec3 u_color_a;
uniform vec3 u_color_b;
uniform vec3 u_color_c;
uniform vec3 u_lab_a;
uniform vec3 u_lab_b;
uniform vec3 u_lab_c;
uniform float u_strength;
uniform float u_detail;
uniform float u_frequency;
uniform float u_grain;
uniform float u_amplitude;
uniform float u_density;
uniform float u_brightness;
uniform float u_rotation;
uniform float u_scale;

out vec4 fragColor;

const float PI = 3.14159265359;
const float TAU = 6.28318530718;
// Patterns are sized in a 900px-tall reference frame so previews and large exports match.
const float REFERENCE_HEIGHT = 900.0;
const mat2 OCTAVE = mat2(1.6, 1.2, -1.2, 1.6);

float seamlessAngularWave(float angle, float frequency, float phase, float minimumCycles) {
  float cycles = max(minimumCycles, floor(abs(frequency) + 0.5));
  return sin(angle * cycles + phase);
}

float seamlessAngularWarp(float angle, float phase) {
  return sin(angle + phase) * 0.34 + sin(angle * 2.0 - phase * 0.625) * 0.08;
}

// Hash without sine (Dave Hoskins, MIT): stable across GPUs, unlike fract(sin()).
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.103, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.103, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}

// Quintic gradient noise, roughly -1..1.
float gnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(hash22(i) * 2.0 - 1.0, f);
  float b = dot(hash22(i + vec2(1.0, 0.0)) * 2.0 - 1.0, f - vec2(1.0, 0.0));
  float c = dot(hash22(i + vec2(0.0, 1.0)) * 2.0 - 1.0, f - vec2(0.0, 1.0));
  float d = dot(hash22(i + vec2(1.0)) * 2.0 - 1.0, f - vec2(1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.6;
}

float gnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float n000 = dot(hash33(i) * 2.0 - 1.0, f);
  float n100 = dot(hash33(i + vec3(1.0, 0.0, 0.0)) * 2.0 - 1.0, f - vec3(1.0, 0.0, 0.0));
  float n010 = dot(hash33(i + vec3(0.0, 1.0, 0.0)) * 2.0 - 1.0, f - vec3(0.0, 1.0, 0.0));
  float n110 = dot(hash33(i + vec3(1.0, 1.0, 0.0)) * 2.0 - 1.0, f - vec3(1.0, 1.0, 0.0));
  float n001 = dot(hash33(i + vec3(0.0, 0.0, 1.0)) * 2.0 - 1.0, f - vec3(0.0, 0.0, 1.0));
  float n101 = dot(hash33(i + vec3(1.0, 0.0, 1.0)) * 2.0 - 1.0, f - vec3(1.0, 0.0, 1.0));
  float n011 = dot(hash33(i + vec3(0.0, 1.0, 1.0)) * 2.0 - 1.0, f - vec3(0.0, 1.0, 1.0));
  float n111 = dot(hash33(i + vec3(1.0)) * 2.0 - 1.0, f - vec3(1.0));
  return mix(
    mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
    mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y),
    u.z
  ) * 1.5;
}

float fbm(vec2 p, int octaves) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int index = 0; index < 6; index++) {
    if (index >= octaves) break;
    value += amplitude * gnoise(p);
    p = OCTAVE * p + 11.7;
    amplitude *= 0.5;
  }
  return value;
}

// Time is a third noise axis, so fields evolve instead of sliding.
float fbm(vec3 p, int octaves) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int index = 0; index < 6; index++) {
    if (index >= octaves) break;
    value += amplitude * gnoise(p);
    p = vec3(OCTAVE * p.xy, p.z * 1.7) + 7.3;
    amplitude *= 0.5;
  }
  return value;
}

vec2 warp(vec2 p, float time, float amount, int octaves) {
  return p + vec2(fbm(vec3(p, time), octaves), fbm(vec3(p + vec2(5.2, 1.3), time), octaves)) * amount;
}

vec2 studioUvAt(vec2 fragCoord) {
  vec2 p = fragCoord / u_resolution.xy * 2.0 - 1.0;
  p.x *= u_resolution.x / u_resolution.y;
  p /= max(0.1, u_scale);
  float angle = radians(u_rotation);
  return mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * p;
}

vec2 studioUv() {
  return studioUvAt(gl_FragCoord.xy);
}

vec2 referenceCoord() {
  return gl_FragCoord.xy * (REFERENCE_HEIGHT / u_resolution.y);
}

vec2 referenceToFrag(vec2 reference) {
  return reference * (u_resolution.y / REFERENCE_HEIGHT);
}

vec3 oklabToLinear(vec3 lab) {
  float l = lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z;
  float m = lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z;
  float s = lab.x - 0.0894841775 * lab.y - 1.291485548 * lab.z;
  l = l * l * l;
  m = m * m * m;
  s = s * s * s;
  return max(vec3(0.0), vec3(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
  ));
}

vec3 paletteLab(float t) {
  t = clamp(t, 0.0, 1.0);
  return t < 0.5 ? mix(u_lab_a, u_lab_b, t * 2.0) : mix(u_lab_b, u_lab_c, t * 2.0 - 1.0);
}

// Perceptual three-stop ramp: no muddy midpoints between palette colors.
vec3 ramp(float t) {
  return oklabToLinear(paletteLab(t));
}

vec3 mixLab(vec3 from, vec3 to, float t) {
  return oklabToLinear(mix(from, to, t));
}

float luma(vec3 color) {
  return dot(color, vec3(0.2126, 0.7152, 0.0722));
}

vec3 spectrum(float phase) {
  vec3 display = 0.5 + 0.5 * cos(TAU * (phase + vec3(0.0, 0.33, 0.67)));
  return display * display;
}

float aastep(float edge, float value) {
  float width = max(fwidth(value), 1e-5) * 0.75;
  return smoothstep(edge - width, edge + width, value);
}

// Coverage of |offset| < halfWidth with a one-pixel soft edge.
float aaband(float offset, float halfWidth) {
  float width = max(fwidth(offset), 1e-5);
  return 1.0 - smoothstep(halfWidth - width, halfWidth + width, abs(offset));
}

int bayerIndex(ivec2 cell) {
  int x = cell.x & 7;
  int y = cell.y & 7;
  int z = x ^ y;
  return ((z & 1) << 5) | ((y & 1) << 4) | ((z & 2) << 2) | ((y & 2) << 1) | ((z & 4) >> 1) | ((y & 4) >> 2);
}

float bayer8(vec2 cell) {
  return (float(bayerIndex(ivec2(floor(cell)))) + 0.5) / 64.0;
}

vec3 linearToSrgb(vec3 color) {
  color = max(color, vec3(0.0));
  return mix(color * 12.92, 1.055 * pow(color, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), color));
}

// Untouched below 0.82; brighter values roll off toward white instead of clipping.
vec3 highlightShoulder(vec3 color) {
  float peak = max(max(color.r, color.g), color.b);
  if (peak <= 0.82) return color;
  float mapped = 0.82 + 0.18 * (1.0 - exp(-(peak - 0.82) / 0.18));
  return mix(color * (mapped / peak), vec3(mapped), clamp((peak - 1.0) * 0.3, 0.0, 0.55));
}

void writeColorWithGrain(vec3 color, float grainAmount) {
  // Brightness keeps its display-space meaning from earlier versions.
  color = highlightShoulder(max(color, vec3(0.0)) * pow(max(u_brightness, 0.0), 2.2));
  vec3 display = linearToSrgb(color);
  float grainCell = max(1.0, u_resolution.y / 1100.0);
  vec2 grainCoord = floor(gl_FragCoord.xy / grainCell);
  float frame = mod(floor(u_time * 24.0), 61.0);
  float grain = hash12(grainCoord + frame * vec2(17.0, 59.0)) + hash12(grainCoord.yx + frame * vec2(41.0, 23.0)) - 1.0;
  float tone = luma(display);
  display += grain * (grainAmount / 100.0) * 0.2 * (0.55 + 1.8 * tone * (1.0 - tone));
  // Triangular one-step dither removes 8-bit banding from smooth gradients.
  display += (hash12(gl_FragCoord.xy + 0.37) + hash12(gl_FragCoord.xy * 1.31 + 19.19) - 1.0) / 255.0;
  fragColor = vec4(clamp(display, 0.0, 1.0), 1.0);
}

void writeColor(vec3 color) {
  writeColorWithGrain(color, u_grain);
}
`;

const BODIES: Readonly<Record<GlyphProgramId, string>> = {
  'mesh-gradient': `
void main() {
  vec2 p = studioUv();
  float time = u_time * 0.22;
  vec2 q = warp(p * 0.55, time * 0.6, 0.45 + u_strength * 1.0, 3) / 0.55;
  vec3 labs[6] = vec3[6](
    u_lab_a,
    u_lab_b,
    u_lab_c,
    mix(u_lab_a, u_lab_b, 0.6),
    u_lab_a,
    mix(u_lab_b, u_lab_c, 0.45)
  );
  // Soft-max of moving color bodies: distinct regions, smooth seams.
  float radius = 0.4 + u_amplitude * 0.05;
  float sharpness = 0.45 + u_frequency * 0.06;
  vec3 lab = vec3(0.0);
  float total = 0.0;
  for (int index = 0; index < 6; index++) {
    float seed = float(index);
    vec2 center = vec2(
      cos(time * (0.7 + seed * 0.13) + seed * 2.1),
      sin(time * (0.6 + seed * 0.11) + seed * 1.3)
    ) * vec2(1.2, 0.85);
    vec2 delta = q - center;
    float weight = exp(-dot(delta, delta) / (radius * radius) * sharpness);
    lab += labs[index] * weight;
    total += weight;
  }
  lab /= max(total, 1e-4);
  // Slight chroma lift keeps blended regions vivid instead of grey.
  lab.yz *= 1.18;
  writeColor(oklabToLinear(lab));
}`,
  'grain-gradient': `
void main() {
  vec2 p = studioUv();
  float time = u_time * 0.2;
  vec2 q = warp(p * (0.4 + u_detail * 0.05), time, 0.6 + u_strength * 1.2, 4);
  float field = fbm(vec3(q * 0.8, time * 0.7), 4) * 1.9 + 0.5;
  field += sin((p.x * 0.6 + p.y) * (0.5 + u_frequency * 0.1) + time * 1.4) * 0.22;
  // Grain dithers the gradient position itself, giving speckled, tactile transitions.
  vec2 cell = floor(gl_FragCoord.xy / max(1.0, u_resolution.y / 1000.0));
  float jitter = (hash12(cell) + hash12(cell + 71.3) - 1.0) * (0.05 + u_grain / 100.0 * 0.34);
  vec3 color = ramp(smoothstep(0.04, 0.96, field + jitter));
  writeColorWithGrain(color, u_grain * 0.45);
}`,
  'dither-gradient': `
void main() {
  float cellSize = mix(2.0, 9.0, clamp(u_grain / 100.0, 0.0, 1.0));
  vec2 cell = floor(referenceCoord() / cellSize);
  vec2 p = studioUvAt(referenceToFrag((cell + 0.5) * cellSize));
  float time = u_time * 0.3;
  vec2 q = warp(p * max(0.45, u_detail * 0.2), time, 0.4 + u_strength * 1.1, 3);
  float flow = 0.5 + 0.5 * sin((q.x + q.y * 0.38) * (0.6 + u_frequency * 0.22) + time);
  flow = mix(flow, fbm(vec3(q * 1.2, time * 0.5), 4) * 1.8 + 0.5, 0.4);
  float level = clamp(smoothstep(0.18, 0.95, flow), 0.0, 0.999) * 2.0;
  float index = floor(level) + step(bayer8(cell), fract(level));
  vec3 color = index < 0.5 ? u_color_a : index < 1.5 ? u_color_b : u_color_c;
  writeColorWithGrain(color, 0.0);
}`,
  'liquid-glass': `
float smoothUnion(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float glassField(vec2 p, float time) {
  float field = 10.0;
  for (int index = 0; index < 5; index++) {
    float seed = float(index);
    vec2 center = vec2(
      sin(time * (0.31 + seed * 0.07) + seed * 1.9) * (0.75 + seed * 0.12),
      cos(time * (0.27 + seed * 0.05) + seed * 2.7) * (0.45 + seed * 0.06)
    );
    float radius = 0.26 + 0.1 * sin(seed * 3.1) + u_amplitude * 0.02;
    field = smoothUnion(field, length(p - center) - radius, 0.32 + u_strength * 0.3);
  }
  return field;
}

vec3 backdrop(vec2 p) {
  float diagonal = 0.5 + 0.5 * sin(dot(p, vec2(0.55, 0.85)) * (0.9 + u_frequency * 0.1));
  vec3 color = ramp(diagonal * 0.8 + 0.1);
  vec2 grid = abs(fract(p * (2.5 + u_density)) - 0.5);
  float lines = 1.0 - smoothstep(0.0, 0.02, min(grid.x, grid.y));
  return color + lines * u_color_c * 0.18;
}

void main() {
  vec2 p = studioUv();
  float time = u_time * 0.35;
  float distance0 = glassField(p, time);
  float epsilon = 0.004;
  vec2 gradient = vec2(glassField(p + vec2(epsilon, 0.0), time) - distance0, glassField(p + vec2(0.0, epsilon), time) - distance0) / epsilon;
  float inside = 1.0 - aastep(0.0, distance0);
  float depth = clamp(-distance0 * 3.0, 0.0, 1.0);
  vec3 normal = normalize(vec3(-gradient * (1.0 - depth * 0.85), 0.35 + depth));
  // Refraction bends the backdrop through the glass; each channel bends a little differently.
  vec2 bend = normal.xy * (0.18 + u_strength * 0.12);
  vec3 refracted = vec3(backdrop(p + bend * 1.06).r, backdrop(p + bend).g, backdrop(p + bend * 0.94).b);
  float fresnel = pow(1.0 - normal.z, 3.0);
  vec3 light = normalize(vec3(-0.5, 0.7, 0.6));
  float specular = pow(max(dot(reflect(-light, normal), vec3(0.0, 0.0, 1.0)), 0.0), 60.0);
  vec3 glass = refracted * 1.05 + fresnel * mix(vec3(1.0), u_color_c, 0.3) * 0.55 + specular * 1.6;
  float shadow = exp(-max(glassField(p + vec2(0.05, 0.07), time), 0.0) * 9.0) * (1.0 - inside) * 0.35;
  vec3 color = mix(backdrop(p) * (1.0 - shadow), glass, inside);
  writeColor(color);
}`,
  caustics: `
float causticLayer(vec2 p, float time) {
  vec2 q = warp(p, time, 0.55 + u_strength * 0.5, 3);
  float n = gnoise(vec3(q * 1.6, time * 0.6));
  return pow(1.0 - abs(n), 7.0 + u_density * 3.0);
}

void main() {
  vec2 p = studioUv() * (0.9 + u_detail * 0.08);
  float time = u_time * 0.35;
  float spread = 0.012 + u_amplitude * 0.002;
  vec3 caustic = vec3(
    causticLayer(p + vec2(spread, 0.0), time),
    causticLayer(p, time),
    causticLayer(p - vec2(spread, 0.0), time)
  );
  caustic += vec3(causticLayer(p * 1.9 + 7.0, time * 1.3)) * 0.45;
  float depth = 0.5 + 0.5 * sin(dot(p, vec2(0.3, 0.9)) * 0.8 + fbm(vec3(p * 0.4, time * 0.3), 3) * 1.6);
  vec3 water = mixLab(u_lab_a, u_lab_b, 0.25 + depth * 0.55);
  vec3 color = water + caustic * mix(u_color_c, vec3(1.0), 0.35) * (0.9 + u_strength * 0.6);
  writeColor(color);
}`,
  'iridescent-foil': `
float creases(vec2 p, float time) {
  float height = 0.0;
  float amplitude = 0.6;
  for (int index = 0; index < 3; index++) {
    height += amplitude * (1.0 - abs(gnoise(vec3(p, time * 0.15 + float(index) * 3.1))));
    p = OCTAVE * p * 1.05 + 4.7;
    amplitude *= 0.45;
  }
  return height;
}

void main() {
  vec2 p = studioUv() * (0.42 + u_detail * 0.04);
  float time = u_time * 0.4;
  float epsilon = 0.003;
  float height = creases(p, time);
  vec2 slope = vec2(creases(p + vec2(epsilon, 0.0), time) - height, creases(p + vec2(0.0, epsilon), time) - height) / epsilon;
  vec3 normal = normalize(vec3(-slope * (0.16 + u_amplitude * 0.025), 1.0));
  vec2 pointer = (u_pointer * 2.0 - 1.0) * vec2(u_resolution.x / u_resolution.y, 1.0);
  vec3 light = normalize(vec3(pointer * 0.6 + vec2(-0.3, 0.4), 1.0));
  float facing = max(normal.z, 0.0);
  // Thin-film interference: hue follows viewing angle and local film thickness.
  float thickness = height * (0.6 + u_strength * 0.8) + (1.0 - facing) * (1.6 + u_frequency * 0.12);
  vec3 film = mix(ramp(fract(thickness * 0.8)), spectrum(thickness * 1.5 + time * 0.04), 0.28 + u_strength * 0.25);
  float diffuse = max(dot(normal, light), 0.0);
  float specular = pow(max(dot(reflect(-light, normal), vec3(0.0, 0.0, 1.0)), 0.0), 48.0);
  vec3 color = film * (0.06 + diffuse * diffuse * 1.15) + specular * mix(vec3(1.0), u_color_c, 0.2) * 1.8;
  writeColor(color);
}`,
  nebula: `
void main() {
  vec2 p = studioUv();
  float time = u_time * 0.08;
  vec2 q = warp(p * 0.45, time, 1.0 + u_strength * 0.9, 5);
  float gas = fbm(vec3(q * 1.1, time * 0.5), 5) * 1.7 + 0.5;
  float cloud = smoothstep(0.42, 1.05, gas);
  float filaments = pow(1.0 - abs(fbm(vec3(q * 2.6 + 3.0, time * 0.7), 4)), 9.0);
  float dust = smoothstep(0.42, 0.8, fbm(vec3(q * 1.9 - 5.0, time * 0.4), 4) * 1.7 + 0.5);
  vec3 emission = ramp(clamp(0.2 + gas * 0.75, 0.0, 1.0)) * cloud * cloud * (1.1 + u_density * 0.6);
  emission += mix(u_color_c, vec3(1.0), 0.3) * filaments * cloud * (0.8 + u_strength * 0.8);
  emission *= 1.0 - dust * 0.85;
  vec3 color = u_color_a * 0.25 + emission;
  vec2 star = floor(referenceCoord() / 1.6);
  float brightness = hash12(star);
  float twinkle = 0.65 + 0.35 * sin(u_time * 2.0 + brightness * 40.0);
  color += step(0.9975, brightness) * twinkle * mix(vec3(1.0), u_color_c, 0.3) * (1.0 - dust * 0.8);
  writeColor(color);
}`,
  'silk-ribbons': `
void main() {
  vec2 p = studioUv();
  float time = u_time * 0.25;
  vec3 color = u_color_a * 0.55;
  for (int index = 0; index < 4; index++) {
    float seed = float(index);
    float phase = p.x * (0.7 + seed * 0.14 + u_frequency * 0.04) + time * (0.6 + seed * 0.15) + seed * 1.7;
    float center = sin(phase) * (0.32 + u_amplitude * 0.04) + (seed - 1.5) * 0.38 + sin(phase * 0.47 + seed) * 0.22;
    float width = 0.22 + 0.08 * sin(phase * 0.8 + seed * 2.0) + u_density * 0.06;
    float across = (p.y - center) / width;
    float coverage = 1.0 - aastep(1.0, abs(across));
    // Satin: a broad soft fold plus a narrow sheen that slides as the ribbon twists.
    float twist = sin(phase * 1.3 + seed * 2.3);
    float fold = 0.55 + 0.45 * cos((across - twist * 0.4) * 1.6);
    float sheen = exp(-pow((across - twist * 0.6) * (3.5 - u_strength), 2.0));
    vec3 fabric = ramp(0.3 + seed * 0.17);
    vec3 ribbon = fabric * (0.3 + fold * 0.7) + mix(u_color_c, vec3(1.0), 0.35) * sheen * (0.35 + u_strength * 0.6);
    float shadow = exp(-max(0.0, abs(across) - 1.0) * 4.0) * 0.4;
    color *= 1.0 - shadow * (1.0 - coverage);
    color = mix(color, ribbon, coverage * 0.94);
  }
  writeColor(color);
}`,
  'spectral-bloom': `
float currents(vec2 p, float time) {
  vec2 q = p;
  for (int index = 0; index < 3; index++) {
    float seed = float(index);
    q += vec2(
      sin(q.y * (1.1 + seed * 0.35) + time * (0.5 + seed * 0.15) + seed),
      cos(q.x * (1.3 + seed * 0.3) - time * (0.4 + seed * 0.1) + seed * 2.0)
    ) * (0.22 + u_strength * 0.18) / (1.0 + seed);
  }
  float drift = fbm(vec3(q * (0.55 + u_detail * 0.07), time * 0.25), 4);
  return sin((q.x * 0.8 + q.y) * (0.9 + u_frequency * 0.12) + drift * 2.6);
}

void main() {
  vec2 p = studioUv();
  float time = u_time * 0.5;
  float dispersion = 0.016 + u_amplitude * 0.004;
  vec3 ribbons = vec3(currents(p + vec2(dispersion, 0.0), time), currents(p, time), currents(p - vec2(dispersion, 0.0), time));
  float width = 5.0 + u_density * 7.0;
  vec3 channelCore = exp(-ribbons * ribbons * width);
  float core = channelCore.g;
  float body = exp(-abs(ribbons.g) * 2.1);

  vec3 color = u_color_a * (0.55 + 0.45 * exp(-dot(p, p) * 0.18));
  color += u_color_b * (body * 0.5 + core * 0.85) * (0.75 + u_strength * 0.5);
  color += u_color_c * core * core * core * 1.8;
  // Channel-separated cores leave spectral fringes on either side of each current.
  color += (channelCore - vec3(core)) * mix(u_color_c, vec3(1.0), 0.5) * 1.1;
  color *= 1.0 - smoothstep(0.9, 2.1, length(p)) * 0.55;
  writeColor(color);
}`,
  'architectural-chrome': `
vec3 studioEnvironment(vec3 direction, vec2 p) {
  float y = direction.y + p.y * 0.28;
  float x = direction.x + p.x * 0.12;
  vec3 floorTone = mix(vec3(0.003), u_color_a, 0.3);
  vec3 skyTone = mix(vec3(0.42), u_color_b, 0.3);
  vec3 environment = mix(floorTone, skyTone, smoothstep(-0.45, 0.85, y));
  float card = exp(-pow((y + 0.04) / 0.16, 2.0));
  environment *= 1.0 - card * 0.92;
  float stripA = exp(-pow((y - 0.24 + x * 0.12) / 0.03, 2.0));
  float stripB = exp(-pow((y + 0.46 - x * 0.08) / 0.018, 2.0));
  float stripC = exp(-pow((x - 0.62) / 0.05, 2.0)) * smoothstep(-0.7, 0.3, y);
  environment += (stripA * 3.6 + stripB * 2.2 + stripC * 2.4) * mix(vec3(1.0), u_color_c, 0.12);
  return environment;
}

float chromeSurface(vec2 p, float time) {
  vec2 q = warp(p * (0.32 + u_detail * 0.03), time, 0.3 + u_strength * 0.6, 2);
  return fbm(vec3(q * 0.75, time * 0.6), 3) * (0.3 + u_amplitude * 0.035);
}

void main() {
  vec2 p = studioUv();
  float time = u_time * 0.12;
  float epsilon = 0.008;
  float height = chromeSurface(p, time);
  vec2 slope = vec2(chromeSurface(p + vec2(epsilon, 0.0), time) - height, chromeSurface(p + vec2(0.0, epsilon), time) - height) / epsilon;
  vec3 normal = normalize(vec3(-slope * 1.1, 1.0));
  vec3 reflected = reflect(vec3(0.0, 0.0, -1.0), normal);
  float fresnel = 0.6 + 0.4 * pow(1.0 - max(normal.z, 0.0), 5.0);
  vec3 color = studioEnvironment(reflected, p) * fresnel * mix(vec3(1.0), u_color_b, 0.18);
  // Fine brushed grain in reference units.
  vec2 reference = referenceCoord();
  color *= 1.0 + (hash12(vec2(floor(reference.y * 0.9), floor(reference.x * 0.02))) - 0.5) * 0.05;
  writeColor(color);
}`,
  'radiant-void': `
void main() {
  vec2 p = studioUv();
  float time = u_time * 0.2;
  float radius = length(p);
  vec2 direction = p / max(radius, 1e-4);
  float rim = 0.5 + u_amplitude * 0.018;
  // Sampling noise on the unit circle keeps the corona seamless around the angle.
  float streaks = fbm(vec3(direction * (1.4 + u_frequency * 0.22), time * 0.5), 4) * 0.9 + 0.5;
  float fine = gnoise(vec3(direction * 9.0, time * 0.3 - radius * 0.6)) * 0.5 + 0.5;
  float rays = clamp(streaks * 0.75 + fine * 0.35, 0.0, 1.4);
  float outside = max(radius - rim, 0.0);
  float corona = exp(-outside * (3.4 - u_strength * 1.3) / (0.35 + rays * 0.9)) * smoothstep(rim - 0.015, rim + 0.01, radius);
  float ring = exp(-pow((radius - rim) / (0.012 + rays * 0.012), 2.0));
  float aperture = 1.0 - smoothstep(rim - 0.08, rim, radius);
  vec3 color = u_color_a * (0.55 + 0.45 * exp(-outside * 1.6)) * (1.0 - aperture * 0.92);
  color += u_color_b * corona * (0.45 + rays * 0.9);
  color += u_color_c * ring * (1.6 + rays * 1.4);
  // Spectral grain: per-channel speckle in the glowing region only.
  vec2 reference = floor(referenceCoord());
  vec3 speckle = hash33(vec3(reference, mod(floor(u_time * 24.0), 61.0))) - 0.5;
  color += speckle * corona * (u_grain / 100.0) * 0.18;
  writeColor(color);
}`,
  'galactic-rings': `
void main() {
  vec2 p = studioUv();
  float time = u_time * 0.2;
  vec2 q = warp(p * 0.7, time, 0.18 + u_strength * 0.35, 4) / 0.7;
  float radius = length(q);
  float angle = atan(q.y, q.x);
  float frequency = 3.0 + u_frequency * 0.5;
  float swirl = seamlessAngularWarp(angle, time * 0.5) * 0.08;
  vec3 radii = radius + swirl + vec3(-1.0, 0.0, 1.0) * (0.01 + u_amplitude * 0.0025);
  vec3 rings = 0.5 + 0.5 * cos(radii * frequency * PI - time * 2.0);
  vec3 crest = pow(rings, vec3(9.0));
  vec3 color = ramp(0.1 + rings.g * 0.65) * (0.45 + 0.4 * rings.g);
  color += crest * mix(vec3(1.0), u_color_c, 0.45) * 1.1;
  color += u_color_b * exp(-radius * 2.4) * 0.25;
  color *= 1.0 - smoothstep(1.0, 1.95, radius) * 0.6;
  vec2 star = floor(referenceCoord() / 1.5);
  float twinkle = 0.6 + 0.4 * sin(u_time * 3.0 + hash12(star) * TAU);
  color += step(0.9984, hash12(star)) * twinkle * mix(vec3(1.0), u_color_c, 0.3) * 0.9;
  writeColor(color);
}`,
  'chrome-glares': `
vec3 glareEnvironment(vec3 direction, vec2 p, float time) {
  float y = direction.y + p.y * 0.22;
  float x = direction.x;
  vec3 environment = mix(mix(vec3(0.002), u_color_a, 0.3), mix(vec3(0.22), u_color_b, 0.35), smoothstep(-0.7, 0.8, y));
  float sweep = sin(time * 0.6) * 0.35;
  float cardA = exp(-pow((y - 0.32 - sweep) / 0.06, 2.0));
  float cardB = exp(-pow((y + 0.2 - sweep * 0.6) / 0.035, 2.0));
  float cardC = exp(-pow((y + 0.55 + sweep * 0.4) / 0.08, 2.0)) * 0.6;
  float glare = exp(-pow((x + y * 0.4 - 0.3 + sweep) / 0.08, 2.0));
  float dark = exp(-pow((y - 0.05) / 0.1, 2.0));
  environment *= 1.0 - dark * 0.85;
  float cardD = exp(-pow((x * 0.8 - y * 0.3 + 0.45 - sweep * 0.5) / 0.03, 2.0));
  environment += (cardA * 3.0 + cardB * 2.6 + cardC + cardD * 2.2) * mix(vec3(1.0), u_color_c, 0.18);
  environment += glare * mix(vec3(1.0), u_color_b, 0.35) * 2.2;
  return environment;
}

float ribbons(vec2 p, float time) {
  float folds = sin(p.x * (0.7 + u_frequency * 0.08) + sin(p.y * 0.6 + time) * 0.9 + time * 0.5) * 0.5;
  folds += sin(p.y * 1.1 - p.x * 0.35 - time * 0.4) * 0.3;
  folds += fbm(vec3(p * (0.35 + u_detail * 0.03), time * 0.5), 2) * (0.25 + u_strength * 0.35);
  return folds * (0.16 + u_amplitude * 0.02);
}

void main() {
  vec2 p = studioUv();
  float time = u_time * 0.12;
  float epsilon = 0.008;
  float height = ribbons(p, time);
  vec2 slope = vec2(ribbons(p + vec2(epsilon, 0.0), time) - height, ribbons(p + vec2(0.0, epsilon), time) - height) / epsilon;
  vec3 normal = normalize(vec3(-slope * 1.6, 1.0));
  vec3 reflected = reflect(vec3(0.0, 0.0, -1.0), normal);
  float fresnel = 0.62 + 0.38 * pow(1.0 - max(normal.z, 0.0), 5.0);
  vec3 color = glareEnvironment(reflected, p, u_time * 0.12) * fresnel * mix(vec3(1.0), u_color_b, 0.15);
  writeColor(color);
}`,
  'relief-gradient': `
float relief(vec2 p, float time) {
  vec2 q = warp(p * (0.4 + u_detail * 0.04), time, 0.35 + u_strength * 0.6, 2);
  float phase = (q.x * 0.7 + q.y * 0.42) * (1.4 + u_frequency * 0.28) + fbm(vec3(q, time * 0.7), 3) * 2.4;
  // Rounded ridges with soft valleys, like pressed paper.
  return 1.0 - pow(abs(sin(phase)), 0.7);
}

void main() {
  vec2 p = studioUv();
  float time = u_time * 0.18;
  float epsilon = 0.003;
  float height = relief(p, time);
  vec2 slope = vec2(relief(p + vec2(epsilon, 0.0), time) - height, relief(p + vec2(0.0, epsilon), time) - height) / epsilon;
  vec3 normal = normalize(vec3(-slope * (0.05 + u_amplitude * 0.012), 1.0));
  vec3 light = normalize(vec3(-0.65, 0.7, 0.42));
  float diffuse = max(dot(normal, light), 0.0);
  float specular = pow(max(dot(reflect(-light, normal), vec3(0.0, 0.0, 1.0)), 0.0), 28.0);
  float tint = fbm(vec3(p * 0.35, time * 0.4), 3) * 1.6 + 0.5;
  vec3 albedo = ramp(clamp(tint * 0.7 + height * 0.3, 0.0, 1.0));
  float occlusion = 0.55 + 0.45 * height;
  vec3 color = albedo * (0.1 + 1.15 * diffuse) * occlusion;
  color += specular * mix(vec3(1.0), u_color_c, 0.5) * 0.4 * height;
  writeColor(color);
}`,
  'orbit-gradient': `
void main() {
  vec2 p = studioUv();
  float time = u_time * 0.25;
  vec2 q = warp(p * 0.7, time * 0.5, 0.22 + u_strength * 0.35, 3) / 0.7;
  float orbit = 0.42 + u_amplitude * 0.04;
  vec3 labs[4] = vec3[4](u_lab_b, u_lab_c, mix(u_lab_b, u_lab_c, 0.5), mix(u_lab_a, u_lab_b, 0.7));
  float softness = 0.07 + u_density * 0.05;
  vec3 color = u_color_a * 0.8;
  for (int index = 0; index < 4; index++) {
    float seed = float(index);
    float angle = time * (0.9 - seed * 0.17) * (mod(seed, 2.0) < 1.0 ? 1.0 : -1.0) + seed * 1.7;
    vec2 center = vec2(cos(angle), sin(angle * 0.9)) * orbit * (0.75 + seed * 0.25);
    vec2 delta = q - center;
    float body = exp(-dot(delta, delta) / softness);
    // Bodies composite like light passing through tinted glass: blend, then add a soft core.
    color = mix(color, oklabToLinear(labs[index]), body * 0.85);
    color += oklabToLinear(labs[index]) * body * body * (0.1 + u_strength * 0.25);
  }
  writeColor(color);
}`,
  'soft-register': `
float screenDots(vec2 reference, float angle, float spacing, float tone) {
  vec2 rotated = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * reference / spacing;
  float dotDistance = length(fract(rotated) - 0.5);
  float radius = sqrt(clamp(tone, 0.0, 1.0)) * 0.66;
  float width = max(fwidth(rotated.x), 1e-4);
  float dots = 1.0 - smoothstep(radius - width, radius + width, dotDistance);
  return mix(dots, tone * 0.8, smoothstep(0.25, 0.5, width));
}

void main() {
  vec2 p = studioUv();
  float time = u_time * 0.2;
  vec2 q = warp(p * 0.6 * max(0.7, u_detail * 0.32), time, 0.6 + u_strength * 1.4, 4) / 0.6;
  float flow = 0.5 + 0.5 * sin((q.x + q.y * 0.42) * (0.7 + u_frequency * 0.22) + time);
  float counter = 0.5 + 0.5 * sin((q.y - q.x * 0.3) * (0.6 + u_frequency * 0.18) - time * 0.8 + 1.3);

  // Risograph print: two halftone inks multiplied onto light paper, softly misregistered.
  vec2 reference = referenceCoord();
  float spacing = mix(26.0, 12.0, clamp(u_density / 1.5, 0.0, 1.0));
  vec2 registration = vec2(1.6, -1.1) * (0.8 + u_amplitude * 0.15);
  float inkB = screenDots(reference + registration, 0.26, spacing, smoothstep(0.1, 0.95, flow));
  float inkA = screenDots(reference, 1.31, spacing, smoothstep(0.25, 1.0, counter) * 0.85);
  vec3 paper = mixLab(u_lab_c, vec3(0.98, 0.0, 0.0), 0.5);
  vec3 color = paper;
  color *= mix(vec3(1.0), oklabToLinear(u_lab_b) / max(paper, vec3(0.02)), inkB * 0.92);
  color *= mix(vec3(1.0), oklabToLinear(mix(u_lab_a, u_lab_b, 0.25)) / max(paper, vec3(0.02)), inkA * 0.88);
  // Soft underlying wash keeps the tone continuous between dots.
  color = mix(color, ramp(0.3 + flow * 0.6), 0.12 + clamp(u_grain / 100.0, 0.0, 1.0) * 0.1);
  writeColorWithGrain(color, u_grain * 0.35);
}`,
  'holo-cloth': `
float clothFolds(vec2 p, float time) {
  float drift = fbm(vec3(p * 0.4, time * 0.1), 3);
  vec2 q = p + vec2(drift, drift * 0.4) * (0.7 + u_strength * 1.1);
  float frequency = 1.0 + u_frequency * 0.16;
  float height = sin(q.x * frequency + sin(q.y * 0.8 + time * 0.2) * 1.5 + time * 0.15);
  height += 0.5 * sin(q.x * frequency * 2.1 - q.y * 0.7 - time * 0.11 + 1.7);
  height += 0.18 * sin((q.x + q.y) * frequency * 3.6 + time * 0.09);
  return height * (0.16 + u_amplitude * 0.03);
}

void main() {
  vec2 p = studioUv();
  float time = u_time * 0.8;
  float epsilon = 0.005;
  float height = clothFolds(p, time);
  vec2 slope = vec2(clothFolds(p + vec2(epsilon, 0.0), time) - height, clothFolds(p + vec2(0.0, epsilon), time) - height) / epsilon;

  // Plain weave: warp and weft alternate over and under, faded out before it can alias.
  vec2 weave = referenceCoord() * (0.16 + u_density * 0.08);
  vec2 cell = floor(weave);
  vec2 local = fract(weave);
  bool warpOnTop = mod(cell.x + cell.y, 2.0) < 1.0;
  float across = warpOnTop ? local.x : local.y;
  float thread = sin(across * PI);
  float weaveVisible = 1.0 - smoothstep(0.35, 0.75, max(fwidth(weave.x), fwidth(weave.y)));
  vec2 threadTilt = (warpOnTop ? vec2(cos(across * PI), 0.0) : vec2(0.0, cos(across * PI))) * 0.3 * weaveVisible;

  vec3 normal = normalize(vec3(-slope + threadTilt, 1.0));
  vec2 pointer = (u_pointer * 2.0 - 1.0) * vec2(u_resolution.x / u_resolution.y, 1.0);
  vec3 light = normalize(vec3(pointer - p * 0.5 + vec2(-0.3, 0.45), 1.0));
  vec3 halfway = normalize(light + vec3(0.0, 0.0, 1.0));
  float diffuse = max(dot(normal, light), 0.0);
  float cavity = smoothstep(-0.9, 0.7, height / (0.16 + u_amplitude * 0.03));

  // Kajiya-Kay sheen along the visible thread direction.
  vec3 tangent = normalize(warpOnTop ? vec3(0.0, 1.0, slope.y) : vec3(1.0, 0.0, slope.x));
  float alongHalf = dot(tangent, halfway);
  float sheen = pow(sqrt(max(0.0, 1.0 - alongHalf * alongHalf)), 64.0);
  float fresnel = pow(1.0 - max(normal.z, 0.0), 1.5);

  float phase = (1.0 - normal.z) * (4.0 + u_strength * 3.0) + height * 2.4 + p.x * 0.25 + u_time * 0.03;
  vec3 foil = spectrum(phase);
  vec3 base = ramp(diffuse * diffuse * 0.85 + cavity * 0.15);
  vec3 color = base * (0.18 + diffuse * 0.9) * (0.45 + cavity * 0.55);
  color *= mix(1.0, 0.84 + thread * 0.26, weaveVisible);
  color = mix(color, foil * (0.25 + diffuse * 0.9), (0.18 + u_strength * 0.35) * (0.3 + fresnel * 1.6));
  color += sheen * mix(u_color_c, foil, 0.6) * (0.35 + u_strength * 0.5) * cavity;
  writeColor(color);
}`,
  'carved-writing': `
uniform vec4 u_clear;
uniform float u_clay;
uniform vec3 u_srgb_a;
uniform vec3 u_srgb_c;

${BAYER}
${CARVED}
float clay(vec2 uv, vec2 sheet, vec3 light, float dark, float lod) {
  vec2 texel = 1.6 / vec2(textureSize(u_map, 0));
  float left = textureLod(u_map, uv - vec2(texel.x, 0.0), lod).r;
  float right = textureLod(u_map, uv + vec2(texel.x, 0.0), lod).r;
  float top = textureLod(u_map, uv - vec2(0.0, texel.y), lod).r;
  float bottom = textureLod(u_map, uv + vec2(0.0, texel.y), lod).r;
  vec3 normal = normalize(vec3(left - right, top - bottom, 0.42));
  vec3 toLight = light - vec3((uv - 0.5) * sheet, 0.0);
  float away = length(toLight);
  float wash = clamp(0.34 + 1.25 / (1.0 + away * away * 1.5), 0.0, 1.15);
  vec4 map = textureLod(u_map, uv, lod);
  float tone = clamp(map.r * wash * mix(0.55, 1.5, max(dot(normal, toLight / away), 0.0)), 0.0, 1.0);
  if (dark > 0.5) return tone;
  return mix(0.0, 1.0 - clamp(tone * 1.25, 0.0, 1.0), smoothstep(0.4, 0.6, map.b));
}

void main() {
  vec2 cells = max(vec2(1.0), floor(u_resolution / u_cell));
  vec2 at = floor(vec2(gl_FragCoord.x, u_resolution.y - gl_FragCoord.y) / u_cell);
  vec2 size = vec2(textureSize(u_map, 0));
  vec2 box = size * max(cells.x / size.x, cells.y / size.y);
  vec2 uv = (at + 0.5 - (cells - box) * 0.5) / box;
  vec2 sheet = vec2(size.x / size.y, 1.0);
  float dark = step(dot(u_srgb_a, vec3(0.299, 0.587, 0.114)), 0.5);
  vec2 spot = spotAt(u_time);
  float lod = dotLod(box.x);
  float paperScreen = (1.0 - u_clay) * (1.0 - dark);
  float tone = u_clay > 0.5
    ? clay(uv, sheet, vec3(spot, 0.5), dark, lod)
    : carved(uv, sheet, vec3(normalize(spot) * 2.2, 1.15), vec3(u_pool.xy + spot * 0.18, u_pool.z), dark, lod);
  vec2 cleared = smoothstep(u_clear.xy, u_clear.zw, uv);
  float open = u_clear.z > 0.0 ? clamp(max(cleared.x, 1.0 - cleared.y), 0.0, 1.0) : 1.0;
  tone = paperScreen > 0.5 ? 1.0 - (1.0 - tone) * open : tone * open;
  float threshold = (bayer(ivec2(mod(at, 8.0))) + 0.5) / 64.0;
  bool on = paperScreen > 0.5 ? tone <= threshold : tone > threshold && tone >= 0.012;
  float alpha = u_clay > 0.5 ? mix(0.85, 0.8, dark) : 0.92;
  fragColor = vec4(on ? mix(u_srgb_a, u_srgb_c, alpha) : u_srgb_a, 1.0);
}`,
  'doubled-flow': `
${DOTS}
${WORD}
// The opening's x, y, width and height on the sheet; a width of 0 has none.
uniform vec4 u_open;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 345.45));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 q = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), q.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), q.x), q.y);
}

float drift(vec2 p) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int i = 0; i < 4; i++) {
    value += amplitude * valueNoise(p);
    p = p * 2.03 + vec2(11.7, 5.1);
    amplitude *= 0.5;
  }
  return value;
}

const float LINE_GAP = 92.0;

vec2 along(vec2 p) {
  return mat2(cos(0.29), sin(0.29), -sin(0.29), cos(0.29)) * p / LINE_GAP;
}

float opened(vec2 p) {
  if (u_open.z <= 0.0) return 1e6;
  vec2 v = (p - u_open.xy - u_open.zw * 0.5) / (u_open.zw * vec2(0.7, 0.74));
  return dot(v, v);
}

// The stream function of a current past an ellipse: its levels are the lines, so they part around the opening.
float stream(vec2 p) {
  float r2 = opened(p);
  vec2 q = along(p);
  float wander = (drift(q / vec2(6.5, 3.6) - vec2(u_time * 0.16, 0.0)) - 0.5) * 0.3
    + (drift(q / vec2(14.0, 8.0) - vec2(u_time * 0.09, 0.0) + vec2(7.31, 2.17)) - 0.5) * 3.2;
  return dot(p - u_open.xy - u_open.zw * 0.5, normalize(vec2(0.3, 1.0))) * (1.0 - 1.0 / max(r2, 0.32)) / LINE_GAP
    + wander * smoothstep(1.0, 2.4, r2);
}

// The distance to the carved word, up to 170.
float wordDistance(vec2 p) {
  const float FAR = 170.0;
  float near = FAR;
  for (int i = 0; i < 90; i++) {
    float turn = float(i) * 2.39996;
    float r = FAR * sqrt(float(i) / 90.0);
    if (cutAt(p + vec2(cos(turn), sin(turn)) * r) > 0.5) near = min(near, r);
  }
  return near;
}

void main() {
  const float GAUGE = 7.0;
  const float APART = 13.0;
  vec2 p = sheetAt();
  float psi = stream(p);
  float slope = max(length(vec2(stream(p + vec2(1.0, 0.0)), stream(p + vec2(0.0, 1.0))) - psi), 1e-6);
  float away = abs(fract(psi) - 0.5) / slope;
  float line = 1.0 - smoothstep(GAUGE * 0.5 - 0.6, GAUGE * 0.5 + 0.9, abs(away - APART * 0.5 - GAUGE * 0.25));
  line *= smoothstep(22.0, 34.0, 1.0 / slope) * step(1.1, opened(p));
  float shade = drift(along(p) / vec2(9.0, 5.0) - vec2(u_time * 0.12, 0.0) + vec2(3.7, 9.2));
  line *= mix(0.5, 1.1, smoothstep(0.3, 0.62, shade));
  if (u_pool.z > 0.0) line *= smoothstep(92.0, 170.0, wordDistance(p));
  float dark = step(dot(u_srgb_a, vec3(0.299, 0.587, 0.114)), 0.5);
  if (cutAt(p) > 0.0) {
    float word = wordAt(p, u_time, dark);
    line = dark > 0.5 ? word : 1.0 - word;
  }
  printTone(line * step(0.12, line));
}`,
  'metal-diamond': `
${DOTS}
// The diamond's centre and its width on the sheet.
uniform vec3 u_place;

vec3 permute(vec3 x) {
  return mod(((x * 34.0) + 1.0) * x, 289.0);
}

float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = x0.x > x0.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m *= m;
  m *= m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 a0 = x - floor(x + 0.5);
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  return 130.0 * dot(m, vec3(a0.x * x0.x + h.x * x0.y, a0.yz * x12.xz + h.yz * x12.yw));
}

float rimOf(vec2 uv) {
  vec2 s = mat2(0.70710678, 0.70710678, -0.70710678, 0.70710678) * (uv - 0.5) * 1.42 + 0.5;
  vec2 mask = pow(smoothstep(0.0, 0.15, min(s, 1.0 - s)), vec2(0.25));
  return clamp(1.0 - mask.x * mask.y, 0.0, 1.0);
}

// Where the bands sit at a point (x), and the widths of the two thin ones (y, z) with the bulge (w).
vec4 bands(vec2 uv) {
  const float CYCLE = 3.0;
  const float CONTOUR = 0.6;
  float t = 0.3 * (u_time + 2.8);
  float edge = 1.8 * pow(rimOf(uv), 1.5);
  float up = uv.x - uv.y;
  float deep = smoothstep(0.5, 1.0, CONTOUR);
  vec2 g = uv - 0.5;
  float turn = (0.25 - 0.2 * up) * PI;
  float bump = (1.0 - pow(1.8 * length(g + vec2(0.0, 0.2 * up)), 1.2)) * pow(uv.y, 0.3);
  float noise = snoise(uv - t);
  float w0 = 0.12 * (1.0 - 0.4 * bump);
  float w1 = 0.07 * (1.0 + 0.4 * bump);
  edge += (1.0 - edge) * 0.07 * noise;
  float rim = smoothstep(0.0, 1.0, edge);
  float way = (mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * g).x + up;
  way -= 2.0 * noise * up * rim * (1.0 - rim);
  way = way * mix(1.0, 1.0 - edge, deep) - 1.7 * edge * deep + 0.2 * pow(CONTOUR, 4.0) * (1.0 - rim);
  bump *= clamp(pow(uv.y, 0.1), 0.3, 1.0);
  way *= (0.1 + (1.1 - edge) * bump) * (0.4 + 0.6 * (1.0 - smoothstep(0.5, 1.0, edge)));
  float under = 1.0 - uv.y;
  way += 0.18 * smoothstep(0.1, 0.2, uv.y) * (1.0 - smoothstep(0.2, 0.4, uv.y));
  way += 0.03 * smoothstep(0.1, 0.2, under) * (1.0 - smoothstep(0.2, 0.4, under));
  way = way * (0.5 + 0.5 * uv.y * uv.y) * CYCLE - t;
  return vec4(way, w0, w1 - 0.02 * smoothstep(0.0, 1.0, edge + bump), bump);
}

void main() {
  const float LOW = 0.1;
  const float HIGH = 0.98;
  vec2 uv = (sheetAt() - u_place.xy) / u_place.z + 0.5;
  if (rimOf(uv) >= 0.9) {
    printTone(0.0);
    return;
  }
  vec4 band = bands(uv);
  float step_ = 2.0 / u_place.z;
  float blur = 0.0033 + abs(bands(uv + vec2(step_, 0.0)).x - band.x) + abs(bands(uv + vec2(0.0, step_)).x - band.x);
  float f = fract(band.x);
  float both = band.y + band.z;
  float wide = 1.0 - (0.19 - 0.02 * band.w) / 3.0;
  float inner = band.y + 0.4 * (1.0 - band.w) * band.z;
  float middle = band.y + 0.5 * (1.0 - band.w) * band.z;
  float tone = mix(LOW, HIGH, smoothstep(0.0, 2.0 * blur, f));
  tone = mix(tone, LOW, smoothstep(band.y, band.y + 2.0 * blur, f));
  tone = mix(tone, HIGH, smoothstep(inner, inner + 2.0 * blur, f));
  tone = mix(tone, LOW, smoothstep(middle, middle + 2.0 * blur, f));
  tone = mix(tone, HIGH, smoothstep(both, both + 2.0 * blur, f));
  tone = mix(tone, mix(HIGH, LOW, smoothstep(0.0, 1.0, (f - both) / wide)), smoothstep(both, both + 0.5 * blur, f));
  printTone(clamp((tone - 0.06) / 0.92, 0.0, 1.0));
}`,
  'parted-smoke': `
uniform vec3 u_srgb_a;
uniform vec3 u_srgb_b;
uniform vec3 u_srgb_c;
// The opening's x, y, width and height on the sheet; a width of 0 has none.
uniform vec4 u_open;
// The glass shape's centre and its width on the sheet.
uniform vec3 u_place;
// How far the smoke bends inside and outside the shape, and how bright it is there.
uniform vec4 u_smoke;
uniform float u_layers;
${SHEET_UNIT}
${BAYER}
${WORD}
float openness(vec2 p) {
  if (u_open.z <= 0.0) return 1.0;
  vec2 q = abs(p - u_open.xy - u_open.zw * 0.5) - u_open.zw * 0.5;
  float away = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  return mix(0.1, 1.0, smoothstep(-20.0, 230.0, away));
}

float sag(vec2 v) {
  return 0.6 - smoothstep(0.0, 1.0, length(0.4 * v));
}

vec2 swirl(vec2 v, float amount) {
  for (int i = 1; i < 5; i++) {
    float f = float(i);
    float stretch = max(length(dFdx(v)), length(dFdy(v))) * sheetUnit();
    float k = amount / (1.0 + stretch * 8.0) / f;
    v.x += k * cos(u_time + f * 2.9 * v.y);
    v.y += k * cos(u_time + f * 1.5 * v.x);
  }
  return v;
}

void main() {
  vec2 p = (vec2(gl_FragCoord.x, u_resolution.y - gl_FragCoord.y) - u_resolution * 0.5) / sheetUnit() + vec2(800.0, 450.0);
  vec2 uv = (p - u_place.xy) / u_place.z;
  float edge = 0.0;
  for (int i = 0; i < 5; i++) {
    float f = float(i);
    float pace = 1.5 + 2.0 / 3.0 * sin(f * 12.345);
    float a = -f * 1.5;
    vec2 path = vec2(cos(a), sin(a)) * sin(u_time * pace + f * 1.23)
      + vec2(cos(a + 1.57), sin(a + 1.0)) * cos(u_time * pace * 0.7 + f * 2.17);
    edge += pow(1.0 - clamp(length(uv * 1.3 + 0.4 * path), 0.0, 1.0), 4.0);
  }
  edge = pow(1.0 - smoothstep(0.65, 0.9, edge), 4.0);
  float inside = 1.0 - smoothstep(0.9 - 2.0 * fwidth(edge), 0.9, edge);
  vec2 field = uv * vec2(1.6, -1.6);
  vec2 inner = swirl(field + vec2(0.0, u_smoke.x * sag(field)), u_smoke.x * (1.0 - edge));
  vec2 outer = swirl(field + vec2(0.0, u_smoke.y * sag(field)), u_smoke.y);
  float body = exp(-1.5 * dot(inner, inner)) * (0.01 + 0.99 * u_smoke.z) * inside
    + exp(-1.5 * dot(outer, outer)) * u_smoke.w * u_smoke.w * (1.0 - inside);
  float m = body * u_layers * openness(p);
  vec3 smoke = mix(mix(u_srgb_b, u_srgb_c, smoothstep(0.0, 1.0, m - 1.0)), vec3(1.0), smoothstep(0.0, 1.0, m - 2.0));
  vec3 color = mix(u_srgb_a, smoke, smoothstep(0.0, 1.0, m));
  color = mix(color, u_srgb_a * 0.3, cutAt(p));
  if (u_pool.z > 0.0) {
    vec2 at = floor(vec2(gl_FragCoord.x, u_resolution.y - gl_FragCoord.y) / u_cell);
    float word = wordAt(((at + 0.5) * u_cell - u_resolution * 0.5) / sheetUnit() + vec2(800.0, 450.0), u_time / 0.3, 1.0);
    if (word > (bayer(ivec2(mod(at, 8.0))) + 0.5) / 64.0) color = mix(color, vec3(1.0), 0.92);
  }
  fragColor = vec4(color + (hash12(gl_FragCoord.xy) - 0.5) / 256.0, 1.0);
}`,
};

/** The full fragment source of a program: the prelude, then its body. */
export function glyphFragmentSource(id: GlyphProgramId): string {
  return `${PRELUDE}${BODIES[id]}`;
}
