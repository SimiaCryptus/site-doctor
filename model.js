/**
 * 3D Workbench Model — Site Doctor
 * A diagnostic website observatory: machined dark-slate pedestal with brass
 * bezel, a glowing central website sphere surrounded by a sweeping scanner ring,
 * and five orbiting observer probes representing Search, Social, AI, Privacy,
 * and Visitor perspectives.
 */
export default function createModel(THREE, opts = {}) {
  const accent = opts.accent ?? 0x38bdf8;
  const group = new THREE.Group();
  group.name = "SiteDoctorModel";

  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.62,
    roughness: 0.34,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.8,
    roughness: 0.24,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xdca84e,
    metalness: 0.85,
    roughness: 0.22,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: accent,
    emissive: accent,
    emissiveIntensity: 0.55,
    metalness: 0.3,
    roughness: 0.2,
  });
  const pulseMat = new THREE.MeshStandardMaterial({
    color: 0x34d399,
    emissive: 0x34d399,
    emissiveIntensity: 0.85,
    metalness: 0.25,
    roughness: 0.2,
  });

  // Diagnostic pedestal base
  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.54, 0.6, 0.1, 24),
    baseMat,
  );
  plinth.position.set(0, 0.05, 0);
  group.add(plinth);

  // Brass outer bezel ring on base
  const bezel = new THREE.Mesh(
    new THREE.TorusGeometry(0.5, 0.022, 12, 36),
    brassMat,
  );
  bezel.rotation.x = Math.PI / 2;
  bezel.position.set(0, 0.105, 0);
  group.add(bezel);

  // Central support stem
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.07, 0.26, 16),
    steelMat,
  );
  stem.position.set(0, 0.22, 0);
  group.add(stem);

  // Central website globe
  const globeGroup = new THREE.Group();
  globeGroup.position.set(0, 0.54, 0);
  group.add(globeGroup);

  const globe = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 2), coreMat);
  globeGroup.add(globe);

  // Medical/diagnostic cross reticle embossed on front/back of core
  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.16, 0.43), pulseMat);
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.036, 0.43), pulseMat);
  globeGroup.add(crossV, crossH);

  // Outer sweeping diagnostic gimbal ring
  const gimbal = new THREE.Group();
  gimbal.position.set(0, 0.54, 0);
  group.add(gimbal);

  const outerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.35, 0.016, 12, 48),
    brassMat,
  );
  gimbal.add(outerRing);

  const innerScanRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.28, 0.01, 10, 40),
    new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x22d3ee,
      emissiveIntensity: 0.9,
      transparent: true,
      opacity: 0.8,
    }),
  );
  innerScanRing.rotation.x = Math.PI / 2.4;
  gimbal.add(innerScanRing);

  // Five orbiting observer probes (Search, Social, AI, Privacy, Visitor)
  const observerColors = [0x38bdf8, 0xf472b6, 0xa78bfa, 0xfbbf24, 0x34d399];
  const orbitGroup = new THREE.Group();
  orbitGroup.position.set(0, 0.54, 0);
  group.add(orbitGroup);

  const probes = observerColors.map((color, idx) => {
    const angle = (idx / observerColors.length) * Math.PI * 2;
    const radius = 0.44;
    const mat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.78,
      metalness: 0.2,
      roughness: 0.2,
    });
    const probe = new THREE.Mesh(new THREE.SphereGeometry(0.044, 14, 14), mat);
    probe.position.set(
      Math.cos(angle) * radius,
      Math.sin(angle * 2) * 0.11,
      Math.sin(angle) * radius,
    );
    orbitGroup.add(probe);
    return { probe, baseAngle: angle, radius };
  });

  // Status indicator pips along the pedestal rim
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const pip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 0.025, 10),
      i === 0 ? pulseMat : steelMat,
    );
    pip.position.set(Math.cos(a) * 0.42, 0.11, Math.sin(a) * 0.42);
    group.add(pip);
  }

  return {
    group,
    animate(t, _dt, state = {}) {
      const speed = state.hovered || state.selected ? 1.8 : 0.75;
      globeGroup.rotation.y = t * 0.45 * speed;
      gimbal.rotation.y = -t * 0.6 * speed;
      gimbal.rotation.z = Math.sin(t * 0.7 * speed) * 0.35;
      innerScanRing.rotation.z = t * 1.1 * speed;

      for (let i = 0; i < probes.length; i++) {
        const { probe, baseAngle, radius } = probes[i];
        const a = baseAngle + t * 0.85 * speed;
        probe.position.set(
          Math.cos(a) * radius,
          Math.sin(a * 2 + i) * 0.12,
          Math.sin(a) * radius,
        );
        const s = 1 + 0.14 * Math.sin(t * 3.0 + i * 1.3);
        probe.scale.setScalar(s);
      }
    },
  };
}
