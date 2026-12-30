import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { useThree } from '@react-three/fiber';
import { type BottleFinishId } from '../data/products';
import { detectSoftwareGl } from '../three/proceduralTextures';
import { BottleRig } from './BotCapScene';

function DarkStudioEnv({ isSoftwareGl }: { isSoftwareGl: boolean }) {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const envTarget = pmrem.fromScene(room, 0.04);
    scene.environment = envTarget.texture;
    room.dispose();
    pmrem.dispose();
    if (!isSoftwareGl) RectAreaLightUniformsLib.init();
    return () => {
      scene.environment = null;
      envTarget.dispose();
    };
  }, [gl, scene, isSoftwareGl]);
  return null;
}

interface FinalCtaBottle3DProps {
  finishId: BottleFinishId;
  prefersReducedMotion: boolean;
}

export function FinalCtaBottle3D({ finishId, prefersReducedMotion }: FinalCtaBottle3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  const scrollDummyRef = useRef(0);
  const pointerRef = useRef({ x: 0, y: 0 });
  const isSoftwareGl = useMemo(() => detectSoftwareGl(), []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        setInView(entries.some((entry) => entry.isIntersecting));
      },
      { rootMargin: '250px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[420px] sm:h-[500px] lg:h-[560px]"
      onPointerMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        pointerRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerRef.current.y = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      }}
      onPointerLeave={() => {
        pointerRef.current.x = 0;
        pointerRef.current.y = 0;
      }}
    >
      {inView ? (
        <Canvas
          dpr={isSoftwareGl ? 1 : [1, 2]}
          camera={{ position: [0, 0.25, 5.75], fov: 35, near: 0.1, far: 30 }}
          gl={{
            antialias: !isSoftwareGl,
            alpha: true,
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.12,
          }}
          onCreated={({ gl }) => {
            gl.outputColorSpace = THREE.SRGBColorSpace;
          }}
          className="w-full h-full"
        >
          <DarkStudioEnv isSoftwareGl={isSoftwareGl} />
          <hemisphereLight args={['#dce6ff', '#2a2e35', 0.65]} />
          <directionalLight position={[4.5, 5, 4.5]} intensity={2.4} color="#fffbf5" />
          <directionalLight position={[-4.5, 2.2, -3.5]} intensity={2.6} color="#b8cbff" />
          <pointLight position={[0, 1.5, 3]} intensity={1.1} distance={9} decay={2} color="#ffffff" />
          <BottleRig
            finishId={finishId}
            scrollProgressRef={scrollDummyRef}
            pointerRef={pointerRef}
            prefersReducedMotion={prefersReducedMotion}
            isSoftwareGl={isSoftwareGl}
            mode="showcase"
          />
        </Canvas>
      ) : (
        <div className="w-full h-full flex items-center justify-center">
          <div className="w-32 h-72 rounded-full bg-gradient-to-b from-white/10 via-white/5 to-transparent" />
        </div>
      )}
    </div>
  );
}
