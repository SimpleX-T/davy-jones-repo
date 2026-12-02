import { Canvas } from '@react-three/fiber';
import { HarborPlaceholder } from '@/acts/harbor/HarborPlaceholder';
import { useApiHealth } from '@/hooks/useApiHealth';
import { useJourney } from '@/state/journey';

// Skeleton: one canvas, one placeholder 2.5D scene, API connectivity readout.
// Act routing arrives with voyage-and-characters task 8 (Journey_Store state machine).
export function App() {
  const current = useJourney((s) => s.current);
  const health = useApiHealth();

  return (
    <>
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [0, 1.5, 7.5], fov: 45 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <HarborPlaceholder />
      </Canvas>
      <div className="hud" role="status">
        Davy Jones&apos; Repo
        <small>
          act: {current} · api: {health}
        </small>
      </div>
    </>
  );
}
