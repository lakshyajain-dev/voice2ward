import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Mic, Square, Loader2, Volume2 } from 'lucide-react';
import type { AppTheme } from '../types';

export type OrbMode = 'idle' | 'listening' | 'processing' | 'speaking';

interface VoiceOrb3DProps {
  mode: OrbMode;
  amplitude: number; // 0..1
  theme: AppTheme;
  label: string;
  onPress: () => void;
}

// Reusable scratch math objects (zero GC allocations inside render loop)
const _dummy = new THREE.Object3D();
const _baseColor = new THREE.Color();
const _targetColor = new THREE.Color();
const _emissiveTarget = new THREE.Color();

function createCeramicBumpTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    // Subtle warm clay stoneware micro-grain
    for (let y = 0; y < size; y += 2) {
      for (let x = 0; x < size; x += 2) {
        const wave = Math.sin(x * 0.18) * Math.cos(y * 0.18) * 14;
        const grain = ((x * 37 + y * 17) % 23) - 11;
        const v = Math.max(85, Math.min(175, Math.round(128 + wave + grain)));
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

export function VoiceOrb3D({ mode, amplitude, theme, label, onPress }: VoiceOrb3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  // Store reactive React props in refs so WebGL scene mounts ONCE and never resets
  const modeRef = useRef<OrbMode>(mode);
  const ampRef = useRef<number>(amplitude);
  const themeRef = useRef<AppTheme>(theme);
  modeRef.current = mode;
  ampRef.current = amplitude;
  themeRef.current = theme;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect software WebGL (SwiftShader / llvmpipe) to pace loop safely
    let isSoftwareGl = false;
    try {
      const probeCanvas = document.createElement('canvas');
      const probeGl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
      if (!probeGl) {
        setWebglFailed(true);
        return;
      }
      const ext = probeGl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probeGl.RENDERER;
      const gpu = String(probeGl.getParameter(param) || '');
      probeGl.getExtension('WEBGL_lose_context')?.loseContext();
      isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      setWebglFailed(true);
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = container.clientWidth || 240;
    const height = container.clientHeight || 240;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = false;

    container.innerHTML = '';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 40);
    camera.position.set(0, 0.15, 5.1);

    // Procedural Studio Environment Map for warm metallic brass & ceramic specular depth
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    // 3-Point Warm/Cool Balanced Studio Lighting
    const hemiLight = new THREE.HemisphereLight(0xfff5e4, 0x3b2619, 1.05);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffdfba, 2.2);
    keyLight.position.set(3.2, 3.8, 3.6);
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(0xd99b26, 2.6, 12);
    rimLight.position.set(-2.6, -1.6, 2.2);
    scene.add(rimLight);

    // Composite 5-Part Sculptural Acoustic Orb Group
    const orbGroup = new THREE.Group();
    scene.add(orbGroup);

    // Part 1: Primary Matte Terracotta-Ceramic Undulating Sphere
    const coreGeo = new THREE.IcosahedronGeometry(1.05, isSoftwareGl ? 3 : 4);
    const basePositions = new Float32Array(coreGeo.attributes.position.array);
    const bumpTex = createCeramicBumpTexture();
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#B8432E'),
      emissive: new THREE.Color('#6E2312'),
      emissiveIntensity: 0.22,
      roughness: 0.56,
      metalness: 0.12,
      clearcoat: 0.25,
      clearcoatRoughness: 0.45,
      bumpMap: bumpTex,
      bumpScale: 0.035,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    orbGroup.add(coreMesh);

    // Part 2: Warm Ochre Inner Acoustic Resonance Shell (subtle wireframe harmonic lattice)
    const latticeGeo = new THREE.IcosahedronGeometry(1.22, 2);
    const latticeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#D99B26'),
      emissive: new THREE.Color('#D99B26'),
      emissiveIntensity: 0.35,
      roughness: 0.3,
      metalness: 0.85,
      wireframe: true,
      transparent: true,
      opacity: 0.24,
    });
    const latticeMesh = new THREE.Mesh(latticeGeo, latticeMat);
    orbGroup.add(latticeMesh);

    // Part 3: Primary Tilted Brushed-Gold Acoustic Ring
    const ring1Geo = new THREE.TorusGeometry(1.48, 0.026, 12, 64);
    const ring1Mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#E3A835'),
      emissive: new THREE.Color('#8A5B0D'),
      emissiveIntensity: 0.25,
      roughness: 0.24,
      metalness: 0.88,
    });
    const ring1Mesh = new THREE.Mesh(ring1Geo, ring1Mat);
    ring1Mesh.rotation.x = Math.PI * 0.38;
    ring1Mesh.rotation.y = Math.PI * 0.16;
    orbGroup.add(ring1Mesh);

    // Part 4: Counter-Rotating Espresso-Bronze Outer Meridian Ring
    const ring2Geo = new THREE.TorusGeometry(1.72, 0.018, 10, 64);
    const ring2Mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#7A5643'),
      emissive: new THREE.Color('#4A2C1D'),
      emissiveIntensity: 0.18,
      roughness: 0.34,
      metalness: 0.72,
      transparent: true,
      opacity: 0.82,
    });
    const ring2Mesh = new THREE.Mesh(ring2Geo, ring2Mat);
    ring2Mesh.rotation.x = -Math.PI * 0.28;
    ring2Mesh.rotation.z = Math.PI * 0.24;
    orbGroup.add(ring2Mesh);

    // Part 5: Orbiting Warm Ochre Dust Motes (InstancedMesh, 36 particles)
    const particleCount = 36;
    const moteGeo = new THREE.OctahedronGeometry(0.036, 0);
    const moteMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color('#D99B26'),
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.7,
    });
    const motes = new THREE.InstancedMesh(moteGeo, moteMat, particleCount);
    motes.frustumCulled = false;

    const moteOrbits = Array.from({ length: particleCount }, (_, i) => {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / particleCount);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const radius = 1.55 + (i % 5) * 0.14;
      const speed = 0.25 + (i % 4) * 0.11;
      const scale = 0.65 + (i % 5) * 0.16;
      const tint = i % 3 === 0 ? '#F0B43C' : i % 3 === 1 ? '#DF5A42' : '#E8D5BE';
      motes.setColorAt(i, new THREE.Color(tint));
      return { phi, theta, radius, speed, scale };
    });
    if (motes.instanceColor) motes.instanceColor.needsUpdate = true;
    orbGroup.add(motes);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 240;
      const h = container.clientHeight || 240;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    // Software-WebGL GPU completion pacing via afterDraw()
    let frameId = 0;
    let disposed = false;
    let smoothAmp = 0;
    const clock = new THREE.Clock();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 8);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 85);
          }
        };
        frameId = window.setTimeout(poll, 8);
      } else {
        frameId = window.setTimeout(cb, 95);
      }
    }

    function tick() {
      if (disposed) return;

      const delta = Math.min(clock.getDelta(), 0.08);
      const elapsed = clock.getElapsedTime();
      const currentMode = modeRef.current;
      const isDark = themeRef.current === 'dark';

      // Target acoustic energy smoothly damped
      const rawAmp =
        currentMode === 'listening'
          ? Math.max(0.28, ampRef.current)
          : currentMode === 'speaking'
            ? Math.max(0.32, ampRef.current)
            : currentMode === 'processing'
              ? 0.45
              : 0.08;
      smoothAmp = THREE.MathUtils.damp(smoothAmp, rawAmp, 7.5, delta);

      // Update palette subtly by mode and theme
      if (currentMode === 'listening') {
        _targetColor.set(isDark ? '#E8694D' : '#C94B33');
        _emissiveTarget.set('#D99B26');
      } else if (currentMode === 'speaking') {
        _targetColor.set(isDark ? '#F0B43C' : '#D99B26');
        _emissiveTarget.set('#E39A2B');
      } else if (currentMode === 'processing') {
        _targetColor.set('#D99B26');
        _emissiveTarget.set('#B8432E');
      } else {
        _targetColor.set(isDark ? '#D2563E' : '#B8432E');
        _emissiveTarget.set(isDark ? '#5C2214' : '#632012');
      }

      coreMat.color.lerp(_targetColor, 1 - Math.exp(-5 * delta));
      coreMat.emissive.lerp(_emissiveTarget, 1 - Math.exp(-5 * delta));
      coreMat.emissiveIntensity = THREE.MathUtils.damp(
        coreMat.emissiveIntensity,
        currentMode === 'idle'
          ? 0.22
          : currentMode === 'speaking'
            ? 0.52 + smoothAmp * 0.32
            : 0.48 + smoothAmp * 0.25,
        6,
        delta,
      );

      // Organic 3D wave vertex deformation on the core sphere
      const posAttr = coreGeo.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const waveFreq =
        currentMode === 'listening'
          ? 3.2
          : currentMode === 'speaking'
            ? 2.7
            : currentMode === 'processing'
              ? 4.4
              : 2.1;
      const waveAmp =
        currentMode === 'idle'
          ? 0.045
          : currentMode === 'speaking'
            ? 0.065 + smoothAmp * 0.14
            : 0.075 + smoothAmp * 0.16;
      const speedMult =
        currentMode === 'processing'
          ? 3.6
          : currentMode === 'listening'
            ? 2.4
            : currentMode === 'speaking'
              ? 2.0
              : 1.1;

      for (let i = 0; i < arr.length; i += 3) {
        const bx = basePositions[i];
        const by = basePositions[i + 1];
        const bz = basePositions[i + 2];
        const n =
          Math.sin(bx * waveFreq + elapsed * speedMult) *
          Math.cos(by * waveFreq - elapsed * (speedMult * 0.85)) *
          Math.sin(bz * waveFreq + elapsed * 0.9);
        const disp = 1 + n * waveAmp;
        arr[i] = bx * disp;
        arr[i + 1] = by * disp;
        arr[i + 2] = bz * disp;
      }
      posAttr.needsUpdate = true;
      coreGeo.computeVertexNormals();

      // Ring gyroscopic motion & acoustic expansion
      const ringScale = 1 + smoothAmp * (currentMode === 'speaking' ? 0.28 : 0.22);
      ring1Mesh.scale.setScalar(THREE.MathUtils.damp(ring1Mesh.scale.x, ringScale, 7, delta));
      ring2Mesh.scale.setScalar(
        THREE.MathUtils.damp(
          ring2Mesh.scale.x,
          1 + smoothAmp * (currentMode === 'speaking' ? 0.36 : 0.3),
          6,
          delta,
        ),
      );

      const spinRate =
        currentMode === 'processing'
          ? 2.1
          : currentMode === 'speaking'
            ? 0.9
            : currentMode === 'listening'
              ? 1.1
              : 0.35;
      ring1Mesh.rotation.z += delta * spinRate;
      ring1Mesh.rotation.y += delta * (spinRate * 0.5);
      ring2Mesh.rotation.z -= delta * (spinRate * 0.8);
      ring2Mesh.rotation.x += delta * (spinRate * 0.4);
      latticeMesh.rotation.y += delta * (spinRate * 0.65);
      latticeMesh.rotation.x -= delta * (spinRate * 0.35);
      latticeMat.opacity = currentMode === 'idle' ? 0.2 : currentMode === 'speaking' ? 0.42 : 0.38;

      // Update orbiting ochre dust motes
      for (let i = 0; i < particleCount; i++) {
        const o = moteOrbits[i];
        const angle = o.theta + elapsed * o.speed * (currentMode === 'processing' ? 2.4 : 1.0);
        const r = o.radius + smoothAmp * 0.32 + Math.sin(elapsed * 2 + i) * 0.05;
        _dummy.position.set(
          r * Math.sin(o.phi) * Math.cos(angle),
          r * Math.cos(o.phi) + Math.sin(elapsed * 1.4 + i) * 0.08,
          r * Math.sin(o.phi) * Math.sin(angle),
        );
        _dummy.rotation.set(elapsed + i, elapsed * 0.7, 0);
        _dummy.scale.setScalar(o.scale * (1 + smoothAmp * 0.4));
        _dummy.updateMatrix();
        motes.setMatrixAt(i, _dummy.matrix);
      }
      motes.instanceMatrix.needsUpdate = true;

      // Gentle vertical breathing of the whole orb assembly
      orbGroup.position.y = Math.sin(elapsed * 1.6) * 0.06;
      orbGroup.rotation.y = Math.sin(elapsed * 0.4) * 0.25;

      // Subtle rim light color sync
      _baseColor.set(isDark ? '#F0B43C' : '#D99B26');
      rimLight.color.copy(_baseColor);

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      coreGeo.dispose();
      coreMat.dispose();
      bumpTex.dispose();
      latticeGeo.dispose();
      latticeMat.dispose();
      ring1Geo.dispose();
      ring1Mat.dispose();
      ring2Geo.dispose();
      ring2Mat.dispose();
      moteGeo.dispose();
      moteMat.dispose();
      envTarget.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div className="flex flex-col items-center">
      <button
        type="button"
        onClick={onPress}
        aria-label={label}
        data-testid="voice-orb-button"
        data-orb-mode={mode}
        className="group relative flex h-56 w-56 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#B8432E] active:scale-[0.97] transition-transform"
      >
        {/* Soft warm halo backdrop behind the 3D sphere */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-4 rounded-full transition-opacity duration-300 ${
            mode === 'speaking'
              ? 'opacity-95 bg-[radial-gradient(circle,rgba(240,180,60,0.4)_0%,rgba(217,155,38,0.18)_52%,transparent_76%)]'
              : mode === 'listening'
                ? 'opacity-90 bg-[radial-gradient(circle,rgba(217,155,38,0.32)_0%,rgba(184,67,46,0.16)_52%,transparent_76%)]'
                : mode === 'processing'
                  ? 'opacity-85 bg-[radial-gradient(circle,rgba(217,155,38,0.28)_0%,rgba(184,67,46,0.12)_55%,transparent_76%)]'
                  : 'opacity-55 bg-[radial-gradient(circle,rgba(184,67,46,0.18)_0%,rgba(217,155,38,0.08)_55%,transparent_76%)]'
          }`}
        />

        {/* Subtle acoustic ripple ring when assistant is speaking */}
        {mode === 'speaking' && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-3 rounded-full border-2 border-[#F0B43C]/60 animate-ping"
            style={{ animationDuration: '1.8s' }}
          />
        )}

        {/* Isolated WebGL canvas container (zero sibling React HUD overlays inside) */}
        {!webglFailed ? (
          <div
            ref={mountRef}
            data-testid="voice-orb-canvas"
            className="h-56 w-56 pointer-events-none"
          />
        ) : (
          /* Graceful Layered CSS 3D Rotating Sphere Fallback */
          <div
            data-testid="voice-orb-css-fallback"
            className="v2w-perspective relative flex h-44 w-44 items-center justify-center"
          >
            <div
              className="v2w-orb-fallback h-36 w-36 rounded-full shadow-2xl"
              style={{
                background:
                  mode === 'speaking'
                    ? 'radial-gradient(circle at 32% 28%, #FFE29A 0%, #D99B26 52%, #7A4B0A 100%)'
                    : 'radial-gradient(circle at 32% 28%, #F0B43C 0%, #B8432E 52%, #4A1C12 100%)',
              }}
            />
            <div className="v2w-ring-spin pointer-events-none absolute h-44 w-44 rounded-full border-2 border-[#D99B26]/70" />
          </div>
        )}

        {/* Center Tactile Icon Emblem (solid warm surface, no backdrop-filter over WebGL) */}
        <span
          className={`pointer-events-none absolute flex h-14 w-14 items-center justify-center rounded-full shadow-lg transition-transform duration-200 group-hover:scale-105 ${
            mode === 'speaking'
              ? 'bg-[#D99B26] text-[#2B1D14] dark:bg-[#F0B43C] dark:text-[#1C1510]'
              : mode === 'listening'
                ? 'bg-[#2B1D14] text-[#F0B43C] dark:bg-[#F7F0E6] dark:text-[#B8432E]'
                : 'bg-[#FAF6F0]/95 text-[#B8432E] dark:bg-[#231A14]/95 dark:text-[#F0B43C]'
          }`}
        >
          {mode === 'processing' ? (
            <Loader2 className="h-6 w-6 animate-spin" />
          ) : mode === 'speaking' ? (
            <Volume2 className="h-6 w-6" />
          ) : mode === 'listening' ? (
            <Square className="h-5 w-5 fill-current" />
          ) : (
            <Mic className="h-6 w-6" />
          )}
        </span>
      </button>

      <span className="mt-2 text-center text-sm font-semibold tracking-tight text-[var(--v2w-text)]">
        {label}
      </span>
    </div>
  );
}
