// Sprite ghost shader — vertex stage (voyage-and-characters task 4.1, 2.5D reinterpretation).
// No skinning chunks: puppets are planes on a 2D bone hierarchy. The "vertex drift" is a slow
// sinusoidal wobble of the (subdivided) plane in its own plane.
#include <common>
#include <fog_pars_vertex>

uniform float u_time;
uniform float u_driftFrequency;  // 0.3–0.7 Hz, CharacterTraits.vertexDriftFrequency
uniform float u_driftAmplitude;  // world units; 0 under reduced motion

varying vec2 v_uv;
varying vec2 v_local;

void main() {
  v_uv = uv;
  v_local = position.xy;
  vec4 world = modelMatrix * vec4(position, 1.0);
  float phase = 2.0 * PI * u_driftFrequency * u_time;
  vec3 p = position;
  p.x += u_driftAmplitude * sin(phase + world.y * 6.0);
  p.y += u_driftAmplitude * 0.5 * sin(phase * 0.7 + world.x * 5.0);
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
