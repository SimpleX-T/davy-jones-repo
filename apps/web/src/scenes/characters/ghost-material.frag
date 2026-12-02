// Sprite ghost shader — fragment stage (voyage-and-characters task 4.2, 2.5D reinterpretation).
// The Fresnel rim becomes an alpha-edge rim: sample alpha at UV offsets and glow where it falls
// off. Placeholder shapes (no texture) get an equivalent rim from their normalised local radius.
#include <common>
#include <fog_pars_fragment>

uniform sampler2D u_map;
uniform float u_hasMap;
uniform vec3 u_color;          // base colour (placeholder fill, or texture multiplier)
uniform vec2 u_halfSize;       // placeholder half extents, for the procedural rim
uniform float u_opacity;       // 0.65 for voyagers
uniform vec3 u_rimColor;       // mix(#4dffd2, #00bfff)
uniform float u_rimIntensity;  // 0.3 emissive on the rim
uniform vec3 u_tintColor;      // desaturated cold blue-green
uniform float u_tintStrength;  // how far outfit colours are pulled to the tint
uniform float u_darken;        // crew silhouettes: 1 = flat dark cut-out
uniform float u_rimWidth;      // UV offset for the alpha-edge samples
uniform float u_partOpacity;   // per-layer opacity

varying vec2 v_uv;
varying vec2 v_local;

void main() {
  vec4 base;
  float rim;
  if (u_hasMap > 0.5) {
    base = texture2D(u_map, v_uv) * vec4(u_color, 1.0);
    if (base.a < 0.02) discard;
    float w = u_rimWidth;
    float aMin = min(
      min(texture2D(u_map, v_uv + vec2(w, 0.0)).a, texture2D(u_map, v_uv - vec2(w, 0.0)).a),
      min(texture2D(u_map, v_uv + vec2(0.0, w)).a, texture2D(u_map, v_uv - vec2(0.0, w)).a)
    );
    rim = clamp(base.a - aMin, 0.0, 1.0);
  } else {
    base = vec4(u_color, 1.0);
    vec2 q = v_local / max(u_halfSize, vec2(1e-4));
    rim = smoothstep(0.55, 1.0, length(q));
  }
  rim = pow(rim, 0.8);

  vec3 lum = vec3(dot(base.rgb, vec3(0.299, 0.587, 0.114)));
  vec3 tinted = mix(base.rgb, lum * u_tintColor * 1.6, u_tintStrength);
  tinted = mix(tinted, vec3(0.02, 0.05, 0.06), u_darken);
  vec3 colour = tinted + u_rimColor * rim * (u_rimIntensity * 4.0);
  float alpha = base.a * u_opacity * u_partOpacity * mix(1.0, 0.85 + 0.15 * rim, 1.0 - u_darken);

  gl_FragColor = vec4(colour, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
