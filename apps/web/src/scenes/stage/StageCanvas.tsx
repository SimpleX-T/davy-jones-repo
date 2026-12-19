import { Suspense, useEffect, type ReactNode } from 'react';
import { Environment, Lightformer } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { ACESFilmicToneMapping, SRGBColorSpace } from 'three';
import { maybeLoadStudio } from '@/lib/theatre';
import { useQuality } from '@/state/settings';
import { PostFX } from './PostFX';
import { QualitySampler } from './QualitySampler';

export interface StageCanvasProps {
  children: ReactNode;
  /** Fired once the first frame is drawn (loading screens gate on this). */
  onReady?: () => void;
  label: string;
}

/** One act's canvas: tiered DPR, tone mapping, the post stack and the FPS sampler. */
export function StageCanvas({ children, onReady, label }: StageCanvasProps) {
  const tier = useQuality();
  useEffect(() => {
    void maybeLoadStudio();
  }, []);
  const dpr: [number, number] = tier === 'high' ? [1, 2] : tier === 'medium' ? [1, 1.5] : [0.75, 1];
  return (
    <Canvas
      className="stage"
      aria-label={label}
      role="img"
      dpr={dpr}
      camera={{ position: [0, 2, 9], fov: 40, near: 0.1, far: 400 }}
      gl={{ antialias: tier !== 'low', powerPreference: 'high-performance', stencil: false }}
      onCreated={({ gl, scene }) => {
        // Dev/e2e hook: lets Playwright inspect the scene graph.
        if (import.meta.env.DEV) (window as unknown as { __djrScene?: unknown }).__djrScene = scene;
        gl.toneMapping = ACESFilmicToneMapping;
        gl.outputColorSpace = SRGBColorSpace;
        gl.domElement.addEventListener(
          'webglcontextlost',
          (e) => {
            e.preventDefault();
            console.warn('[djr] WebGL context lost; awaiting restoration');
          },
          false,
        );
        onReady?.();
      }}
    >
      <Suspense fallback={null}>
        {/* Offline procedural studio IBL so PBR GLB skin, fabric, eyes, and brass look crisp */}
        <Environment resolution={256} frames={1}>
          <Lightformer
            form="ring"
            intensity={1.6}
            color="#c8dcff"
            position={[0, 6, 4]}
            scale={[10, 10, 1]}
            target={[0, 1, 0]}
          />
          <Lightformer
            form="rect"
            intensity={1.4}
            color="#ffe0b0"
            position={[6, 3, 5]}
            scale={[6, 6, 1]}
            target={[0, 1, 0]}
          />
          <Lightformer
            form="rect"
            intensity={1.3}
            color="#48c4ff"
            position={[-6, 2, -4]}
            scale={[8, 6, 1]}
            target={[0, 1, 0]}
          />
        </Environment>
        <hemisphereLight args={['#a8c4e8', '#141a28', 0.65]} />
        {children}
        <PostFX />
      </Suspense>
      <QualitySampler />
    </Canvas>
  );
}
