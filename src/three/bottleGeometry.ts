import * as THREE from 'three';

export const BOTTLE_DIMS = {
  baseY: -1.78,
  bodyRadius: 0.56,
  shoulderStartY: 0.64,
  collarY: 1.0,
  collarTopY: 1.08,
  neckRadius: 0.315,
  neckTopY: 1.4,
  innerBoreRadius: 0.272,
  threadStartY: 1.135,
  threadEndY: 1.345,
  threadTurns: 3.1,
  capBottomY: 1.085,
  capTopY: 1.56,
  capRadius: 0.365,
};

class HelicalThreadCurve extends THREE.Curve<THREE.Vector3> {
  private radius: number;
  private startY: number;
  private endY: number;
  private turns: number;

  constructor(radius: number, startY: number, endY: number, turns: number) {
    super();
    this.radius = radius;
    this.startY = startY;
    this.endY = endY;
    this.turns = turns;
  }

  getPoint(t: number, optionalTarget = new THREE.Vector3()): THREE.Vector3 {
    const angle = t * Math.PI * 2 * this.turns;
    const y = this.startY + t * (this.endY - this.startY);
    // Taper gently at both ends of the thread lead-in/lead-out
    const leadTaper = Math.min(1, t * 14, (1 - t) * 14);
    const r = this.radius - (1 - leadTaper) * 0.014;
    return optionalTarget.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
  }
}

export interface BottleGeometrySet {
  outerBody: THREE.LatheGeometry;
  innerCavity: THREE.LatheGeometry;
  neckCollar: THREE.LatheGeometry;
  neckThread: THREE.TubeGeometry;
  baseRing: THREE.LatheGeometry;
  etchBand: THREE.CylinderGeometry;
  capOuter: THREE.LatheGeometry;
  capKnurlBand: THREE.CylinderGeometry;
  capInnerBore: THREE.LatheGeometry;
  capPrimarySeal: THREE.TorusGeometry;
  capSecondarySeal: THREE.TorusGeometry;
  capOuterAccentSeal: THREE.TorusGeometry;
  capThermalPlug: THREE.CylinderGeometry;
  neckLipRim: THREE.TorusGeometry;
  dispose: () => void;
}

export function createBottleGeometries(): BottleGeometrySet {
  const { bodyRadius, collarTopY, neckRadius, neckTopY, innerBoreRadius, baseY } = BOTTLE_DIMS;

  // 1. Outer Vacuum Shell (bottom bevel -> architectural cylinder -> smooth shoulder)
  const outerPts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, baseY + 0.03),
    new THREE.Vector2(0.32, baseY + 0.03),
    new THREE.Vector2(0.39, baseY),
    new THREE.Vector2(0.45, baseY + 0.018),
    new THREE.Vector2(0.51, baseY + 0.09),
    new THREE.Vector2(0.545, baseY + 0.16),
    new THREE.Vector2(bodyRadius, baseY + 0.24),
    new THREE.Vector2(bodyRadius, 0.58),
  ];

  // Smooth cosine shoulder transition from R=0.56 (y=0.58) to R=0.35 (y=1.00)
  const shoulderSteps = 18;
  for (let i = 1; i <= shoulderSteps; i++) {
    const t = i / shoulderSteps;
    const ease = 0.5 - 0.5 * Math.cos(t * Math.PI);
    const y = 0.58 + t * 0.42;
    const r = bodyRadius - ease * (bodyRadius - 0.35);
    outerPts.push(new THREE.Vector2(r, y));
  }
  const outerBody = new THREE.LatheGeometry(outerPts, 72);
  outerBody.computeVertexNormals();

  // 2. Machined Stainless Neck Collar + Threaded Neck Cylinder + Rolled Lip
  const collarPts: THREE.Vector2[] = [
    new THREE.Vector2(0.338, 0.992),
    new THREE.Vector2(0.356, 1.008),
    new THREE.Vector2(0.356, collarTopY - 0.008),
    new THREE.Vector2(0.344, collarTopY + 0.008),
    new THREE.Vector2(neckRadius, collarTopY + 0.015),
    new THREE.Vector2(neckRadius, neckTopY - 0.025),
    new THREE.Vector2(neckRadius - 0.008, neckTopY - 0.005),
    new THREE.Vector2(neckRadius - 0.022, neckTopY),
    new THREE.Vector2(innerBoreRadius + 0.012, neckTopY),
    new THREE.Vector2(innerBoreRadius, neckTopY - 0.015),
  ];
  const neckCollar = new THREE.LatheGeometry(collarPts, 72);
  neckCollar.computeVertexNormals();

  // 3. Dark Brushed Inner Cavity (visible when cap unscrews)
  const innerPts: THREE.Vector2[] = [
    new THREE.Vector2(innerBoreRadius, neckTopY - 0.015),
    new THREE.Vector2(innerBoreRadius, 0.98),
    new THREE.Vector2(0.35, 0.85),
    new THREE.Vector2(0.46, 0.65),
    new THREE.Vector2(0.46, -1.6),
    new THREE.Vector2(0.0, -1.6),
  ];
  const innerCavity = new THREE.LatheGeometry(innerPts, 56);
  innerCavity.computeVertexNormals();

  // 4. Precision Helical External Threads (3.1 turns around neck)
  const threadCurve = new HelicalThreadCurve(
    neckRadius + 0.006,
    BOTTLE_DIMS.threadStartY,
    BOTTLE_DIMS.threadEndY,
    BOTTLE_DIMS.threadTurns
  );
  const neckThread = new THREE.TubeGeometry(threadCurve, 180, 0.014, 10, false);

  // 5. Recessed Matte Silicone Base Stability Ring
  const basePts: THREE.Vector2[] = [
    new THREE.Vector2(0.36, baseY + 0.018),
    new THREE.Vector2(0.425, baseY - 0.01),
    new THREE.Vector2(0.465, baseY + 0.01),
    new THREE.Vector2(0.445, baseY + 0.032),
  ];
  const baseRing = new THREE.LatheGeometry(basePts, 64);
  baseRing.computeVertexNormals();

  // 6. Subtle Curved Laser-Etched Wordmark Decal Band
  const etchBand = new THREE.CylinderGeometry(
    bodyRadius + 0.0018,
    bodyRadius + 0.0018,
    1.15,
    64,
    1,
    true,
    -Math.PI * 0.35,
    Math.PI * 0.7
  );

  // 7. Rolled Inner Mouth Lip Rim (subtle specular ring when open)
  const neckLipRim = new THREE.TorusGeometry(
    (neckRadius - 0.018 + innerBoreRadius + 0.008) / 2,
    0.014,
    16,
    64
  );
  neckLipRim.rotateX(Math.PI / 2);

  // --- SEPARATE SCREW-ON CAP ASSEMBLY ---
  const { capBottomY, capTopY, capRadius } = BOTTLE_DIMS;

  // 8. Outer Machined Cap Crown
  const capPts: THREE.Vector2[] = [
    new THREE.Vector2(0.33, capBottomY),
    new THREE.Vector2(capRadius - 0.01, capBottomY),
    new THREE.Vector2(capRadius, capBottomY + 0.016),
    new THREE.Vector2(capRadius, capTopY - 0.055),
    new THREE.Vector2(capRadius - 0.012, capTopY - 0.028),
    new THREE.Vector2(capRadius - 0.038, capTopY - 0.008),
    new THREE.Vector2(capRadius - 0.068, capTopY),
    new THREE.Vector2(0.0, capTopY),
  ];
  const capOuter = new THREE.LatheGeometry(capPts, 72);
  capOuter.computeVertexNormals();

  // 9. Diamond-Knurled Tactile Grip Band (sits cleanly around middle skirt of cap)
  const capKnurlBand = new THREE.CylinderGeometry(
    capRadius + 0.004,
    capRadius + 0.004,
    0.16,
    72,
    1,
    true
  );

  // 10. Cap Internal Anodized Threaded Bore Liner (visible from beneath when unscrewed)
  const capInnerPts: THREE.Vector2[] = [
    new THREE.Vector2(0.33, capBottomY),
    new THREE.Vector2(0.33, capBottomY + 0.34),
    new THREE.Vector2(0.285, capBottomY + 0.36),
    new THREE.Vector2(0.0, capBottomY + 0.36),
  ];
  const capInnerBore = new THREE.LatheGeometry(capInnerPts, 56);
  capInnerBore.computeVertexNormals();

  // 11. Signature Dual-Lip Electric Blue Silicone Sealing Ring (inside underside of cap)
  const capPrimarySeal = new THREE.TorusGeometry(0.295, 0.026, 20, 64);
  capPrimarySeal.rotateX(Math.PI / 2);

  // 12. Secondary Upper Compression Gasket Ring (translucent light silicone)
  const capSecondarySeal = new THREE.TorusGeometry(0.258, 0.018, 16, 56);
  capSecondarySeal.rotateX(Math.PI / 2);

  // 13. Whisper-Thin Electric Blue Accent Collar Seam (peeks subtly at base of cap)
  const capOuterAccentSeal = new THREE.TorusGeometry(0.348, 0.011, 14, 64);
  capOuterAccentSeal.rotateX(Math.PI / 2);

  // 14. Internal Stainless Thermal Plug Core
  const capThermalPlug = new THREE.CylinderGeometry(0.255, 0.24, 0.11, 48);

  return {
    outerBody,
    innerCavity,
    neckCollar,
    neckThread,
    baseRing,
    etchBand,
    capOuter,
    capKnurlBand,
    capInnerBore,
    capPrimarySeal,
    capSecondarySeal,
    capOuterAccentSeal,
    capThermalPlug,
    neckLipRim,
    dispose: () => {
      outerBody.dispose();
      innerCavity.dispose();
      neckCollar.dispose();
      neckThread.dispose();
      baseRing.dispose();
      etchBand.dispose();
      capOuter.dispose();
      capKnurlBand.dispose();
      capInnerBore.dispose();
      capPrimarySeal.dispose();
      capSecondarySeal.dispose();
      capOuterAccentSeal.dispose();
      capThermalPlug.dispose();
      neckLipRim.dispose();
    },
  };
}
