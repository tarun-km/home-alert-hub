import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { scene, type SceneTarget } from './scene';

export function SceneCanvas({ still }: { still: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => (ref.current ? scene.mount(ref.current) : undefined), []);
  useEffect(() => scene.setStill(still), [still]);
  return (
    <div className="backdrop" aria-hidden="true">
      <canvas ref={ref} />
    </div>
  );
}

/** Declare what the light should say on this screen. */
export function useScene(target: Partial<SceneTarget>) {
  const key = JSON.stringify(target);
  useEffect(() => {
    scene.set(JSON.parse(key) as Partial<SceneTarget>);
  }, [key]);
}

/** Marks where the lens sits in the layout; the canvas draws it there. */
export function Lens({ size, children, className = '', style }: { size?: string; children?: ReactNode; className?: string; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scene.setAnchor(ref.current);
    return () => scene.setAnchor(null);
  }, []);
  return (
    <div ref={ref} className={`lens ${className}`} style={{ ...style, ...(size ? { width: size } : null) }}>
      {children}
    </div>
  );
}
