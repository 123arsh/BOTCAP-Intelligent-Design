import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { BOTTLE_FINISHES, type BottleFinishId } from '../data/products';
import { BOTTLE_DIMS, createBottleGeometries } from '../three/bottleGeometry';
import { createBottleTextures, detectSoftwareGl } from '../three/proceduralTextures';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Procedural studio reflection map so brushed steel shines without external HDR files. */
function StudioEnvironment({ isSoftwareGl }: { isSoftwareGl: boolean }) {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.035);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
    }

    return () => {
      scene.environment = null;
      envTarget.dispose();
    };
  }, [gl, scene, isSoftwareGl]);

  return null;
}

interface StudioLightsProps {
  isSoftwareGl: boolean;
}

function StudioLights({ isSoftwareGl }: StudioLightsProps) {
  return (
    <>
      <hemisphereLight args={['#eef3ff', '#8d94a0', 0.95]} />
      <directionalLight
        position={[4.5, 6.2, 5.0]}
        intensity={2.45}
        color="#fffbf5"
        castShadow={!isSoftwareGl}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-near={1}
        shadow-camera-far={18}
        shadow-camera-left={-3}
        shadow-camera-right={3}
        shadow-camera-top={3}
        shadow-camera-bottom={-3}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />
      <directionalLight position={[-4.5, 2.5, -3.5]} intensity={1.95} color="#dce6ff" />
      <directionalLight position={[2.2, -2.5, 3.8]} intensity={0.62} color="#d6e0ff" />
      <pointLight position={[0, 1.8, 2.6]} intensity={0.9} distance={8} decay={2} color="#ffffff" />
      {!isSoftwareGl && (
        <>
          <rectAreaLight
            position={[-3.2, 1.4, 2.8]}
            width={1.1}
            height={5.5}
            intensity={4.2}
            color="#f5f8ff"
            onUpdate={(self) => self.lookAt(0, 0, 0)}
          />
          <rectAreaLight
            position={[3.4, 2.2, 2.2]}
            width={0.9}
            height={4.8}
            intensity={3.0}
            color="#fff7ed"
            onUpdate={(self) => self.lookAt(0, 0, 0)}
          />
        </>
      )}
    </>
  );
}

interface BottleRigProps {
  finishId: BottleFinishId;
  scrollProgressRef: React.MutableRefObject<number>;
  pointerRef: React.MutableRefObject<{ x: number; y: number }>;
  prefersReducedMotion: boolean;
  isSoftwareGl: boolean;
  mode?: 'scroll-hero' | 'showcase';
  onSmoothedProgress?: (p: number) => void;
}

const _colorTemp = new THREE.Color();

export function BottleRig({
  finishId,
  scrollProgressRef,
  pointerRef,
  prefersReducedMotion,
  isSoftwareGl,
  mode = 'scroll-hero',
  onSmoothedProgress,
}: BottleRigProps) {
  const { gl } = useThree();
  const rootGroupRef = useRef<THREE.Group>(null);
  const bottleBodyGroupRef = useRef<THREE.Group>(null);
  const capGroupRef = useRef<THREE.Group>(null);
  const sealHaloRef = useRef<THREE.Mesh>(null);
  const shadowMeshRef = useRef<THREE.Mesh>(null);
  const guideLineRef = useRef<THREE.Group>(null);

  const smoothedProgressRef = useRef(0);
  const idleSpinRef = useRef(0.35);
  const lastReportedRef = useRef(-1);

  const geometries = useMemo(() => createBottleGeometries(), []);
  const textures = useMemo(() => {
    const maxAniso = isSoftwareGl ? 1 : gl.capabilities.getMaxAnisotropy();
    return createBottleTextures(maxAniso);
  }, [gl, isSoftwareGl]);

  const finish = BOTTLE_FINISHES[finishId];

  // Clean GPU resource disposal on unmount
  useEffect(() => {
    return () => {
      geometries.dispose();
      textures.dispose();
    };
  }, [geometries, textures]);

  const bodyMaterialRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const capMaterialRef = useRef<THREE.MeshPhysicalMaterial>(null);

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const t = state.clock.getElapsedTime();

    const root = rootGroupRef.current;
    const cap = capGroupRef.current;
    const sealHalo = sealHaloRef.current;
    const shadow = shadowMeshRef.current;
    const guide = guideLineRef.current;
    if (!root || !cap) return;

    // Smoothly damp material colors/properties when user switches finish
    if (bodyMaterialRef.current) {
      _colorTemp.set(finish.bodyHex);
      bodyMaterialRef.current.color.lerp(_colorTemp, 1 - Math.exp(-8 * delta));
      bodyMaterialRef.current.metalness = THREE.MathUtils.damp(
        bodyMaterialRef.current.metalness,
        finish.metalness,
        8,
        delta
      );
      bodyMaterialRef.current.roughness = THREE.MathUtils.damp(
        bodyMaterialRef.current.roughness,
        finish.roughness,
        8,
        delta
      );
      bodyMaterialRef.current.clearcoat = THREE.MathUtils.damp(
        bodyMaterialRef.current.clearcoat,
        finish.clearcoat,
        8,
        delta
      );
    }
    if (capMaterialRef.current) {
      _colorTemp.set(finish.capHex);
      capMaterialRef.current.color.lerp(_colorTemp, 1 - Math.exp(-8 * delta));
      capMaterialRef.current.metalness = THREE.MathUtils.damp(
        capMaterialRef.current.metalness,
        finish.capMetalness,
        8,
        delta
      );
      capMaterialRef.current.roughness = THREE.MathUtils.damp(
        capMaterialRef.current.roughness,
        finish.capRoughness,
        8,
        delta
      );
    }

    if (mode === 'showcase') {
      idleSpinRef.current += delta * (prefersReducedMotion ? 0.08 : 0.38);
      const bob = prefersReducedMotion ? 0 : Math.sin(t * 1.1) * 0.07;
      root.position.set(0, bob - 0.05, 0);
      root.scale.setScalar(1.06);
      root.rotation.x = THREE.MathUtils.damp(
        root.rotation.x,
        0.12 + pointerRef.current.y * 0.08,
        5,
        delta
      );
      root.rotation.y = idleSpinRef.current + pointerRef.current.x * 0.25;
      root.rotation.z = THREE.MathUtils.damp(root.rotation.z, -0.05, 5, delta);
      cap.position.y = 0.08 + Math.sin(t * 0.7) * 0.04;
      cap.rotation.y = Math.sin(t * 0.7) * 0.35;
      return;
    }

    // --- SCROLL-CONTROLLED CHOREOGRAPHY ---
    const targetProgress = THREE.MathUtils.clamp(scrollProgressRef.current, 0, 1);
    const p = prefersReducedMotion
      ? targetProgress
      : THREE.MathUtils.damp(smoothedProgressRef.current, targetProgress, 7.5, delta);
    smoothedProgressRef.current = p;

    if (onSmoothedProgress && Math.abs(p - lastReportedRef.current) > 0.004) {
      lastReportedRef.current = p;
      onSmoothedProgress(p);
    }

    // Phase curves (all strictly monotonic & fully reversible when scrolling up)
    const recedeT = smoothstep(0.1, 0.56, p); // Move back & shrink smoothly
    const tiltT = smoothstep(0.14, 0.58, p); // Tilt forward to reveal bottle opening
    const threadTurnT = smoothstep(0.15, 0.44, p); // Helical counterclockwise unscrewing
    const capLiftT = smoothstep(0.32, 0.66, p); // Dramatic vertical separation
    const exitT = smoothstep(0.84, 1.0, p); // Soft settle exiting the pinned stage

    // Gentle continuous idle spin & float (dampened during precision exploded inspection)
    const floatAmp = prefersReducedMotion ? 0 : THREE.MathUtils.lerp(0.085, 0.032, recedeT);
    const floatY = Math.sin(t * 1.15) * floatAmp;
    const spinSpeed = prefersReducedMotion ? 0 : THREE.MathUtils.lerp(0.38, 0.11, recedeT);
    idleSpinRef.current += delta * spinSpeed;

    // Bottle position & scale choreography
    const targetY =
      THREE.MathUtils.lerp(0.04, -0.34, recedeT) +
      floatY +
      THREE.MathUtils.lerp(0, -0.18, exitT);
    const targetZ =
      THREE.MathUtils.lerp(0.0, -1.75, recedeT) + THREE.MathUtils.lerp(0, -0.55, exitT);
    const targetScale =
      THREE.MathUtils.lerp(1.16, 0.88, recedeT) * THREE.MathUtils.lerp(1.0, 0.9, exitT);

    root.position.set(0, targetY, targetZ);
    root.scale.setScalar(targetScale);

    // Subtle pointer parallax combined with scroll tilt to reveal the bottle mouth & seal
    const pointerTiltX = pointerRef.current.y * 0.07;
    const pointerSpinY = pointerRef.current.x * 0.22;
    root.rotation.x = THREE.MathUtils.damp(
      root.rotation.x,
      THREE.MathUtils.lerp(0.04, 0.36, tiltT) + pointerTiltX,
      7,
      delta
    );
    root.rotation.z = THREE.MathUtils.damp(
      root.rotation.z,
      THREE.MathUtils.lerp(0.02, -0.05, tiltT),
      7,
      delta
    );
    // Keep front BOTCAP mark facing gracefully during scroll reveal while still rotating gently
    root.rotation.y = idleSpinRef.current + pointerSpinY;

    // --- CAP HELICAL UNSCREWING (Counterclockwise + Upward) ---
    // Positive Y rotation turns the front of the cap counterclockwise when viewed from above
    const totalTurns = 3.1;
    const unscrewAngle = threadTurnT * (Math.PI * 2 * totalTurns) + capLiftT * 0.55;
    // First lift strictly matches the helical thread pitch (0.21 units), then separates cleanly upward
    const helicalLiftY = threadTurnT * (BOTTLE_DIMS.threadEndY - BOTTLE_DIMS.threadStartY + 0.09);
    const separationLiftY = capLiftT * 0.92;
    const capFloat = prefersReducedMotion ? 0 : Math.sin(t * 1.65 + 0.8) * 0.028 * capLiftT;

    cap.position.y = helicalLiftY + separationLiftY + capFloat;
    cap.rotation.y = unscrewAngle;

    // Reveal subtle electric blue sealing ring highlight glow once unscrewed
    if (sealHalo) {
      const mat = sealHalo.material as THREE.MeshBasicMaterial;
      mat.opacity = smoothstep(0.28, 0.58, p) * 0.42;
      sealHalo.scale.setScalar(1 + capLiftT * 0.06);
    }

    // Precision CAD axis guide ticks between open neck and floating cap
    if (guide) {
      guide.visible = capLiftT > 0.08;
      guide.children.forEach((child, idx) => {
        const mesh = child as THREE.Mesh;
        const mat = mesh.material as THREE.MeshBasicMaterial;
        mat.opacity = smoothstep(0.18, 0.52, capLiftT) * (idx === 0 ? 0.34 : 0.22);
      });
    }

    // Grounded soft studio contact shadow reacting subtly to bottle float & recession
    if (shadow) {
      const sScale = THREE.MathUtils.lerp(1.72, 1.32, recedeT) * (1 - floatY * 0.4);
      shadow.scale.set(sScale, sScale, 1);
      shadow.position.y = THREE.MathUtils.lerp(-2.12, -2.02, recedeT);
      shadow.position.z = targetZ * 0.85;
      const mat = shadow.material as THREE.MeshBasicMaterial;
      mat.opacity = THREE.MathUtils.lerp(0.32, 0.16, recedeT) * (1 - exitT * 0.5);
    }
  });

  const isLightBody = finishId !== 'graphite';

  return (
    <>
      <group ref={rootGroupRef}>
        {/* SEPARATE OBJECT 1: BOTTLE BODY ASSEMBLY */}
        <group ref={bottleBodyGroupRef} name="botcap_bottle_body">
          {/* 1. Outer Vacuum Shell */}
          <mesh
            geometry={geometries.outerBody}
            castShadow={!isSoftwareGl}
            receiveShadow={!isSoftwareGl}
          >
            <meshPhysicalMaterial
              ref={bodyMaterialRef}
              color={finish.bodyHex}
              metalness={finish.metalness}
              roughness={finish.roughness}
              clearcoat={finish.clearcoat}
              clearcoatRoughness={finish.clearcoatRoughness}
              bumpMap={finishId === 'steel' ? textures.brushedBump : textures.matteBump}
              bumpScale={finishId === 'steel' ? 0.004 : 0.0025}
              roughnessMap={finishId === 'steel' ? textures.brushedRoughness : null}
              envMapIntensity={finishId === 'steel' ? 1.25 : 0.85}
            />
          </mesh>

          {/* 2. Dark Brushed Internal Cavity (visible once cap lifts) */}
          <mesh geometry={geometries.innerCavity}>
            <meshStandardMaterial
              color="#22252a"
              metalness={0.86}
              roughness={0.42}
              side={THREE.DoubleSide}
              envMapIntensity={0.65}
            />
          </mesh>

          {/* 3. Machined Stainless Neck Collar */}
          <mesh geometry={geometries.neckCollar} castShadow={!isSoftwareGl}>
            <meshPhysicalMaterial
              color="#d6dbe0"
              metalness={0.96}
              roughness={0.18}
              bumpMap={textures.brushedBump}
              bumpScale={0.0025}
              envMapIntensity={1.35}
            />
          </mesh>

          {/* 4. Rolled Specular Mouth Lip Rim */}
          <mesh
            geometry={geometries.neckLipRim}
            position={[0, BOTTLE_DIMS.neckTopY - 0.008, 0]}
          >
            <meshStandardMaterial color="#e6eaee" metalness={0.98} roughness={0.12} />
          </mesh>

          {/* 5. CNC-Machined Helical Screw Threads */}
          <mesh geometry={geometries.neckThread}>
            <meshStandardMaterial
              color="#c5cbd2"
              metalness={0.96}
              roughness={0.22}
              envMapIntensity={1.3}
            />
          </mesh>

          {/* 6. Whisper-thin Outer Collar Accent Gasket Ring */}
          <mesh
            geometry={geometries.capOuterAccentSeal}
            position={[0, BOTTLE_DIMS.collarTopY + 0.008, 0]}
          >
            <meshStandardMaterial
              color={finish.sealHex}
              metalness={0.08}
              roughness={0.48}
            />
          </mesh>

          {/* 7. Recessed Matte Silicone Base Stability Ring */}
          <mesh geometry={geometries.baseRing}>
            <meshStandardMaterial color="#181a1e" metalness={0.05} roughness={0.82} />
          </mesh>

          {/* 8. Laser-Etched BOTCAP Wordmark Band */}
          <mesh geometry={geometries.etchBand} position={[0, -0.42, 0]} rotation={[0, 0, 0]}>
            <meshStandardMaterial
              map={isLightBody ? textures.etchDark : textures.etchLight}
              transparent
              opacity={finish.etchOpacity}
              depthWrite={false}
              polygonOffset
              polygonOffsetFactor={-1}
              polygonOffsetUnits={-1}
              roughness={0.5}
              metalness={0.2}
            />
          </mesh>

          {/* Subtle Precision CAD Axis Line visible only when cap separates */}
          <group ref={guideLineRef} visible={false}>
            <mesh position={[0, 1.88, 0]}>
              <cylinderGeometry args={[0.0035, 0.0035, 0.88, 8]} />
              <meshBasicMaterial color="#315cff" transparent opacity={0.32} depthWrite={false} />
            </mesh>
            <mesh position={[0, 1.44, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <ringGeometry args={[0.28, 0.288, 64]} />
              <meshBasicMaterial
                color="#8fa6ff"
                transparent
                opacity={0.22}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
          </group>
        </group>

        {/* SEPARATE OBJECT 2: SCREW-ON CAP ASSEMBLY (Unscrews & lifts independently) */}
        <group ref={capGroupRef} name="botcap_screw_cap">
          {/* 9. Outer Machined Cap Crown */}
          <mesh geometry={geometries.capOuter} castShadow={!isSoftwareGl}>
            <meshPhysicalMaterial
              ref={capMaterialRef}
              color={finish.capHex}
              metalness={finish.capMetalness}
              roughness={finish.capRoughness}
              clearcoat={0.22}
              clearcoatRoughness={0.18}
              bumpMap={textures.brushedBump}
              bumpScale={0.0025}
              envMapIntensity={1.38}
            />
          </mesh>

          {/* 10. Diamond-Knurled Grip Band */}
          <mesh geometry={geometries.capKnurlBand} position={[0, 1.24, 0]}>
            <meshPhysicalMaterial
              color={finish.capHex}
              metalness={0.94}
              roughness={0.34}
              bumpMap={textures.knurlBump}
              bumpScale={0.022}
              envMapIntensity={1.15}
            />
          </mesh>

          {/* 11. Internal Anodized Threaded Cap Bore Liner */}
          <mesh geometry={geometries.capInnerBore}>
            <meshStandardMaterial
              color="#25282e"
              metalness={0.82}
              roughness={0.38}
              side={THREE.DoubleSide}
            />
          </mesh>

          {/* 12. Dual-Lip Electric Blue Silicone Sealing Ring */}
          <mesh
            geometry={geometries.capPrimarySeal}
            position={[0, BOTTLE_DIMS.capBottomY + 0.058, 0]}
          >
            <meshStandardMaterial
              color="#315cff"
              metalness={0.05}
              roughness={0.38}
              emissive="#1a34b8"
              emissiveIntensity={0.22}
            />
          </mesh>

          {/* Soft translucent ring accent emphasizing leak-proof seal on separation */}
          <mesh
            ref={sealHaloRef}
            geometry={geometries.capPrimarySeal}
            position={[0, BOTTLE_DIMS.capBottomY + 0.052, 0]}
          >
            <meshBasicMaterial
              color="#4f75ff"
              transparent
              opacity={0}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>

          {/* 13. Secondary White Compression Gasket Ring */}
          <mesh
            geometry={geometries.capSecondarySeal}
            position={[0, BOTTLE_DIMS.capBottomY + 0.14, 0]}
          >
            <meshStandardMaterial color="#f2f4f7" metalness={0.0} roughness={0.55} />
          </mesh>

          {/* 14. Internal Stainless Thermal Plug Core */}
          <mesh
            geometry={geometries.capThermalPlug}
            position={[0, BOTTLE_DIMS.capBottomY + 0.21, 0]}
          >
            <meshStandardMaterial color="#b4bac2" metalness={0.9} roughness={0.26} />
          </mesh>
        </group>
      </group>

      {/* Soft radial contact shadow beneath bottle */}
      {mode === 'scroll-hero' && (
        <mesh
          ref={shadowMeshRef}
          position={[0, -2.12, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[1.9, 1.9]} />
          <meshBasicMaterial
            map={textures.contactShadow}
            transparent
            opacity={0.32}
            depthWrite={false}
          />
        </mesh>
      )}
    </>
  );
}

interface BotCapSceneProps {
  finishId: BottleFinishId;
  scrollProgressRef: React.MutableRefObject<number>;
  prefersReducedMotion: boolean;
  onSmoothedProgress?: (p: number) => void;
}

export function BotCapHeroScene({
  finishId,
  scrollProgressRef,
  prefersReducedMotion,
  onSmoothedProgress,
}: BotCapSceneProps) {
  const isSoftwareGl = useMemo(() => detectSoftwareGl(), []);
  const pointerRef = useRef({ x: 0, y: 0 });
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;
      pointerRef.current.x = THREE.MathUtils.clamp(nx, -1, 1);
      pointerRef.current.y = THREE.MathUtils.clamp(ny, -1, 1);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, []);

  if (contextLost) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <img
          src="/src/assets/images/bottle_silver_750_1798622405681.jpg"
          alt="BOTCAP brushed stainless steel bottle"
          referrerPolicy="no-referrer"
          className="h-[68vh] w-auto object-contain rounded-lg opacity-90"
        />
      </div>
    );
  }

  return (
    <Canvas
      dpr={isSoftwareGl ? 1 : [1, 2]}
      camera={{ position: [0, 0.12, 6.2], fov: 36, near: 0.1, far: 40 }}
      shadows={!isSoftwareGl}
      gl={{
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.08,
      }}
      onCreated={({ gl }) => {
        gl.outputColorSpace = THREE.SRGBColorSpace;
        const canvas = gl.domElement;
        const handleLost = (e: Event) => {
          e.preventDefault();
          setContextLost(true);
        };
        const handleRestored = () => setContextLost(false);
        canvas.addEventListener('webglcontextlost', handleLost, false);
        canvas.addEventListener('webglcontextrestored', handleRestored, false);
      }}
      className="w-full h-full"
    >
      <StudioEnvironment isSoftwareGl={isSoftwareGl} />
      <StudioLights isSoftwareGl={isSoftwareGl} />
      <BottleRig
        finishId={finishId}
        scrollProgressRef={scrollProgressRef}
        pointerRef={pointerRef}
        prefersReducedMotion={prefersReducedMotion}
        isSoftwareGl={isSoftwareGl}
        mode="scroll-hero"
        onSmoothedProgress={onSmoothedProgress}
      />
    </Canvas>
  );
}
