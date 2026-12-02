import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Color, ShaderMaterial, UniformsLib, UniformsUtils, Vector3, type Mesh } from 'three';

// One subdivided plane with summed Gerstner-style waves, moon glitter and scene fog.
// The voyage-and-characters § Sea parameters (steepness 0.1–0.3, wavelength 8–40) apply here.

const vertexShader = /* glsl */ `
  #include <common>
  #include <fog_pars_vertex>
  uniform float uTime;
  uniform float uAmp;
  varying vec3 vWorld;
  varying vec3 vNormal;

  // dir.xy, steepness, wavelength
  const vec4 W0 = vec4( 1.0,  0.2, 0.22, 22.0);
  const vec4 W1 = vec4( 0.6, -0.8, 0.16, 13.0);
  const vec4 W2 = vec4(-0.3,  1.0, 0.12,  8.0);
  const vec4 W3 = vec4( 0.9,  0.5, 0.10, 34.0);

  vec3 gerstner(vec4 w, vec3 p, inout vec3 tangent, inout vec3 binormal) {
    float k = 2.0 * PI / w.w;
    float c = sqrt(9.8 / k);
    vec2 d = normalize(w.xy);
    float f = k * (dot(d, p.xz) - c * uTime * 0.35);
    float a = (w.z * uAmp) / k;
    tangent += vec3(-d.x * d.x * (w.z * uAmp * sin(f)), d.x * (w.z * uAmp * cos(f)), -d.x * d.y * (w.z * uAmp * sin(f)));
    binormal += vec3(-d.x * d.y * (w.z * uAmp * sin(f)), d.y * (w.z * uAmp * cos(f)), -d.y * d.y * (w.z * uAmp * sin(f)));
    return vec3(d.x * a * cos(f), a * sin(f), d.y * a * cos(f));
  }

  void main() {
    vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
    vec3 tangent = vec3(1.0, 0.0, 0.0);
    vec3 binormal = vec3(0.0, 0.0, 1.0);
    vec3 offset = gerstner(W0, p, tangent, binormal)
                + gerstner(W1, p, tangent, binormal)
                + gerstner(W2, p, tangent, binormal)
                + gerstner(W3, p, tangent, binormal);
    p += offset;
    vWorld = p;
    vNormal = normalize(cross(binormal, tangent));
    vec4 mvPosition = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const fragmentShader = /* glsl */ `
  #include <common>
  #include <fog_pars_fragment>
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uMoonColor;
  uniform vec3 uMoonDir;
  varying vec3 vWorld;
  varying vec3 vNormal;

  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(cameraPosition - vWorld);
    float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
    vec3 col = mix(uDeep, uShallow, clamp(fres + n.y * 0.1 - 0.05, 0.0, 1.0));
    vec3 r = reflect(-normalize(uMoonDir), n);
    float glitter = pow(max(dot(r, v), 0.0), 320.0);
    col += uMoonColor * glitter * 0.8;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

export interface WaterPlaneProps {
  y?: number;
  size?: number;
  segments?: number;
  reducedMotion?: boolean;
}

export function WaterPlane({
  y = 0,
  size = 260,
  segments = 200,
  reducedMotion = false,
}: WaterPlaneProps) {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        fog: true,
        uniforms: UniformsUtils.merge([
          UniformsLib.fog,
          {
            uTime: { value: 0 },
            uAmp: { value: 0.3 },
            uDeep: { value: new Color('#04080f') },
            uShallow: { value: new Color('#1b3550') },
            uMoonColor: { value: new Color('#c8d8f0') },
            uMoonDir: { value: new Vector3(0, 0.2, -1) },
          },
        ]),
      }),
    [],
  );

  const mesh = useRef<Mesh>(null);
  useFrame((_, delta) => {
    const u = (mesh.current?.material as ShaderMaterial | undefined)?.uniforms;
    if (u?.uTime && u.uAmp) {
      u.uTime.value += delta;
      u.uAmp.value = reducedMotion ? 0.08 : 0.3;
    }
  });

  return (
    <mesh
      ref={mesh}
      rotation-x={-Math.PI / 2}
      position={[0, y, 0]}
      material={material}
      renderOrder={-20}
    >
      <planeGeometry args={[size, size, segments, segments]} />
    </mesh>
  );
}
