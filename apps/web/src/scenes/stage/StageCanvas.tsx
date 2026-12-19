import { Suspense, useEffect, type ReactNode } from 'react';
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
        {children}
        <PostFX />
      </Suspense>
      <QualitySampler />
    </Canvas>
  );
}
