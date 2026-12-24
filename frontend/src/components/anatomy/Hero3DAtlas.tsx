'use client';

import React, { useEffect, useRef } from 'react';
import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { decodeModelResponse } from './model-download';

/** Written by scripts/build-hero-model.mjs: one simplified, quantised mesh per body system. */
type HeroModel = {
  bytes: number;
  scale: number;
  offset: [number, number, number];
  systems: {
    system: string;
    vertexCount: number;
    indexCount: number;
    positions: number;
    normals: number;
    indices: number;
  }[];
};

const MATERIALS: Record<string, T.MeshStandardMaterialParameters> = {
  muscular: { color: 0xa85b50, roughness: 0.48 },
  cardiac: { color: 0xdc2626, roughness: 0.35 },
  skeletal: { color: 0xd4c5a9, roughness: 0.65 },
  arterial: { color: 0xef4444, roughness: 0.3 }
};

async function loadBody(signal: AbortSignal): Promise<T.Group> {
  const compressed = typeof DecompressionStream !== 'undefined';
  if (!compressed) throw new Error('This browser cannot unpack the hero model.');
  const [model, response] = await Promise.all([
    fetch('/models/hero.json', { signal }).then((res) => {
      if (!res.ok) throw new Error('Could not load hero model metadata.');
      return res.json() as Promise<HeroModel>;
    }),
    fetch('/models/hero.bin.gz', { signal })
  ]);
  const buffer = await decodeModelResponse(response, model.bytes, true);

  const body = new T.Group();
  body.scale.setScalar(model.scale);
  body.position.set(...model.offset);
  for (const part of model.systems) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(new Uint16Array(buffer, part.positions, part.vertexCount * 3), 3));
    geometry.setAttribute('normal', new T.BufferAttribute(new Int8Array(buffer, part.normals, part.vertexCount * 3), 3, true));
    geometry.setIndex(new T.BufferAttribute(new Uint32Array(buffer, part.indices, part.indexCount), 1));
    body.add(new T.Mesh(geometry, new T.MeshStandardMaterial({ metalness: 0.12, side: T.DoubleSide, ...MATERIALS[part.system] })));
  }
  return body;
}

export default function Hero3DAtlas({ onReady }: { onReady?: () => void }) {
  const mountRef = useRef<HTMLDivElement>(null);
  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    let renderer: T.WebGLRenderer;
    try {
      renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      return;
    }

    const isMobile = el.clientWidth < 640;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    el.appendChild(renderer.domElement);

    const scene = new T.Scene();
    // Perspective camera framing full body from pedestal base (Y=-0.04) to skull crown (Y=1.73)
    const camera = new T.PerspectiveCamera(34, el.clientWidth / el.clientHeight, 0.01, 50);
    camera.position.set(0, 0.82, isMobile ? 3.95 : 3.55);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.82, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.rotateSpeed = 0.85;
    controls.enablePan = false;
    controls.enableZoom = false;
    // Lock vertical tilt and allow full 360° horizontal rotation
    controls.minPolarAngle = Math.PI / 2;
    controls.maxPolarAngle = Math.PI / 2;
    controls.update();
    // OrbitControls sets touch-action: none, which would stop a phone from scrolling past the canvas.
    renderer.domElement.style.touchAction = 'pan-y';

    // Lighting
    scene.add(new T.HemisphereLight(0xffffff, 0xb0b8c0, 1.25));
    const keyLight = new T.DirectionalLight(0xfffaf6, 2.6);
    keyLight.position.set(-2, 3.5, 2.5);
    scene.add(keyLight);

    const rimLight = new T.DirectionalLight(0xffe6e6, 2.3);
    rimLight.position.set(2, 2, -2.5);
    scene.add(rimLight);

    // 3D Scanner Platform Base at Y=0
    const platform = new T.Mesh(
      new T.CylinderGeometry(0.65, 0.68, 0.024, 80),
      new T.MeshStandardMaterial({ color: 0x1f242d, roughness: 0.5, metalness: 0.3 })
    );
    platform.position.y = -0.012;
    scene.add(platform);

    const baseRing = new T.Mesh(
      new T.RingGeometry(0.58, 0.59, 96),
      new T.MeshBasicMaterial({ color: 0xe3202b, transparent: true, opacity: 0.7, side: T.DoubleSide })
    );
    baseRing.rotation.x = -Math.PI / 2;
    baseRing.position.y = 0.002;
    scene.add(baseRing);

    // Laser scanning ring that travels up and down the body
    const scanRingGroup = new T.Group();
    const torusMesh = new T.Mesh(
      new T.TorusGeometry(0.52, 0.014, 16, 96),
      new T.MeshStandardMaterial({ color: 0xe3202b, emissive: 0xff1e2b, emissiveIntensity: 2.8, roughness: 0.15, metalness: 0.85 })
    );
    torusMesh.rotation.x = Math.PI / 2;
    scanRingGroup.add(torusMesh);

    const laserDisk = new T.Mesh(
      new T.RingGeometry(0.02, 0.52, 64),
      new T.MeshBasicMaterial({
        color: 0xe3202b,
        transparent: true,
        opacity: 0.18,
        side: T.DoubleSide,
        blending: T.AdditiveBlending,
        depthWrite: false
      })
    );
    laserDisk.rotation.x = Math.PI / 2;
    scanRingGroup.add(laserDisk);
    scanRingGroup.add(new T.PointLight(0xe3202b, 2.2, 1.8));
    scanRingGroup.position.y = 0.08;
    scene.add(scanRingGroup);

    // Render continuously only while the hero is on screen and the scan ring is moving.
    // With reduced motion the ring stays still and frames are drawn on demand.
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let onScreen = false;
    /** False until the shaders are compiled, so the first frame does not freeze the page. */
    let compiled = false;
    let elapsed = 0;
    let lastTime = 0;
    /** The idle scan runs at about 30fps on phones to save battery; dragging is always full speed. */
    const idleInterval = isMobile ? 30 : 0;
    let dragging = false;

    const draw = (time: number) => {
      frame = 0;
      if (!dragging && !reducedMotion.matches && lastTime && time - lastTime < idleInterval) {
        requestDraw();
        return;
      }
      if (reducedMotion.matches) {
        scanRingGroup.position.y = 0.95;
      } else {
        elapsed += lastTime ? Math.min(time - lastTime, 100) * 0.001 : 0;
        // Ankles (0.04) up to head (1.68)
        scanRingGroup.position.y = T.MathUtils.lerp(0.04, 1.68, (Math.sin(elapsed * 0.95) + 1) * 0.5);
      }
      lastTime = time;
      const moved = controls.update();
      renderer.render(scene, camera);
      if (!reducedMotion.matches || moved) requestDraw();
    };
    const requestDraw = () => {
      if (compiled && !frame && onScreen && !document.hidden) frame = requestAnimationFrame(draw);
    };
    const resume = () => {
      lastTime = 0;
      requestDraw();
    };
    controls.addEventListener('change', requestDraw);
    controls.addEventListener('start', () => {
      dragging = true;
      requestDraw();
    });
    controls.addEventListener('end', () => {
      dragging = false;
    });
    document.addEventListener('visibilitychange', resume);
    reducedMotion.addEventListener('change', resume);

    // Fetch the body once the hero has been seen and the page has settled.
    const abort = new AbortController();
    let loadTimer = 0;
    let requested = false;
    const load = () => {
      loadBody(abort.signal)
        .then(async (body) => {
          await renderer.compileAsync(body, camera, scene);
          if (abort.signal.aborted) return;
          scene.add(body);
          requestDraw();
          onReadyRef.current?.();
        })
        .catch(() => {
          // The still image stays in place.
        });
    };

    const visibility = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      if (!onScreen) return;
      resume();
      if (!requested) {
        requested = true;
        loadTimer = window.setTimeout(load, 200);
      }
    });
    visibility.observe(el);

    renderer.compileAsync(scene, camera).then(() => {
      if (abort.signal.aborted) return;
      compiled = true;
      resume();
    });

    const resizeObs = new ResizeObserver(() => {
      if (!el.clientWidth || !el.clientHeight) return;
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
      requestDraw();
    });
    resizeObs.observe(el);

    return () => {
      abort.abort();
      window.clearTimeout(loadTimer);
      cancelAnimationFrame(frame);
      onScreen = false;
      visibility.disconnect();
      resizeObs.disconnect();
      document.removeEventListener('visibilitychange', resume);
      reducedMotion.removeEventListener('change', resume);
      controls.dispose();
      scene.traverse((object) => {
        if (!(object instanceof T.Mesh)) return;
        object.geometry.dispose();
        object.material.dispose();
      });
      renderer.domElement.remove();
      renderer.dispose();
    };
  }, []);

  return (
    <div className="relative w-full h-full flex items-center justify-center">
      {/* 3D WebGL Canvas Container */}
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
    </div>
  );
}
