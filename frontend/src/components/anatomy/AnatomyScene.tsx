'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createExplosionLayout } from './explosion-layout';
import { decodeModelResponse } from './model-download';
import { PointerTap } from './pointer-tap';
import { SYSTEMS, resolvePartVisibility, type Atlas, type SceneState } from './anatomy';

interface Props {
  atlas: Atlas;
  state: SceneState;
  onSelect: (id: string) => void;
  onProgress: (n: number) => void;
  onError: (s: string) => void;
  zoomCommand?: { dir: -1 | 1; seq: number } | null;
}

export default function AnatomyScene({ atlas, state, onSelect, onProgress, onError, zoomCommand }: Props) {
  const host = useRef<HTMLDivElement>(null);
  // Progress belongs to one atlas, so switching atlas starts again at 0.
  const [progress, setProgress] = useState({ atlas, pct: 0 });
  const chunkPct = progress.atlas === atlas ? progress.pct : 0;
  const latest = useRef(state);
  const callbacks = useRef({ onSelect, onProgress, onError });
  const zoomHelperRef = useRef<((dir: -1 | 1) => void) | null>(null);

  // Kept in refs so that a parent re-render never rebuilds the 3D scene.
  useLayoutEffect(() => {
    latest.current = state;
    callbacks.current = { onSelect, onProgress, onError };
  });

  useEffect(() => {
    if (zoomCommand && zoomHelperRef.current) {
      zoomHelperRef.current(zoomCommand.dir);
    }
  }, [zoomCommand]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const isNativeFemaleAtlas = atlas.sex === 'female';

    let disposed = false;
    let frame = 0;
    let dirty = true;
    let ready = false;
    let lastView = '';
    let lastReset = -1;
    let lastIsolate = '';
    let layoutKey = '';
    let amount = 0;
    let lastState: SceneState | null = null;
    const abort = new AbortController();

    let renderer: T.WebGLRenderer;
    try {
      renderer = new T.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance'
      });
    } catch {
      callbacks.current.onError('This browser could not initialize the 3D WebGL session. Please try a browser with WebGL enabled.');
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth < 768 ? 1.5 : 2));
    renderer.setClearColor(0x000000, 0); // transparent background to let AETHRIZ glassmorphism shine
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.24;
    el.appendChild(renderer.domElement);
    renderer.domElement.setAttribute('aria-label', 'Interactive 3D human anatomy. Drag to orbit, scroll to zoom, click structures to inspect.');

    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(34, 1, 0.005, 100);
    const controls = new OrbitControls(camera, renderer.domElement);
    camera.position.set(0, 0.94, 3.15);
    controls.target.set(0, 0.92, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.085;
    controls.enableZoom = false; // Allow page scrolling over canvas; use +/- buttons or Ctrl+Scroll/pinch to zoom
    controls.minDistance = 0.5;
    controls.maxDistance = 8;
    controls.maxPolarAngle = Math.PI * 0.96;
    controls.update();
    // OrbitControls sets touch-action: none, which would stop a phone from scrolling past the canvas.
    renderer.domElement.style.touchAction = 'pan-y';
    controls.addEventListener('change', () => {
      dirty = true;
    });

    const applyZoomFactor = (factor: number) => {
      const offset = camera.position.clone().sub(controls.target);
      const nextLen = T.MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance);
      offset.setLength(nextLen);
      camera.position.copy(controls.target).add(offset);
      controls.update();
      dirty = true;
    };
    zoomHelperRef.current = (dir: -1 | 1) => applyZoomFactor(dir > 0 ? 0.82 : 1.22);

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      applyZoomFactor(e.deltaY > 0 ? 1.12 : 0.89);
    };
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    const pmrem = new T.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const env = pmrem.fromScene(room, 0.04);
    scene.environment = env.texture;
    room.dispose();
    pmrem.dispose();

    scene.add(new T.HemisphereLight(0xffffff, 0xa7acb2, 1.1));
    const key = new T.DirectionalLight(0xfffaf4, 2.4);
    key.position.set(-2, 4, 3);
    scene.add(key);

    const rim = new T.DirectionalLight(0xfef2f2, 1.9); // Bio-crimson clinical rim lighting
    rim.position.set(2, 2, -3);
    scene.add(rim);

    const fill = new T.DirectionalLight(0xf8fafc, 0.75);
    fill.position.set(2.5, 1.4, 2.5);
    scene.add(fill);

    const bodyRoot = new T.Group();
    scene.add(bodyRoot);

    // Refined clinical telemetry ring platform (subtle visual footprint)
    const platform = new T.Mesh(
      new T.CylinderGeometry(0.54, 0.56, 0.016, 100),
      new T.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.18, roughness: 0.65, transparent: true, opacity: 0.72 })
    );
    platform.position.y = -0.01;
    scene.add(platform);

    const ring = new T.Mesh(
      new T.RingGeometry(0.51, 0.516, 128),
      new T.MeshBasicMaterial({ color: 0xdc2626, transparent: true, opacity: 0.5, side: T.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.001;
    scene.add(ring);

    const innerRing = new T.Mesh(
      new T.RingGeometry(0.44, 0.443, 128),
      new T.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.22, side: T.DoubleSide })
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.001;
    scene.add(innerRing);

    const width = T.MathUtils.ceilPowerOfTwo(atlas.parts.length);
    const data = new Float32Array(width * 4);
    const partTexture = new T.DataTexture(data, width, 1, T.RGBAFormat, T.FloatType);
    partTexture.needsUpdate = true;

    const selectedData = new Uint8Array(width * 4);
    const selectionTexture = new T.DataTexture(selectedData, width, 1);
    selectionTexture.needsUpdate = true;

    const materials: T.Material[] = [];
    const geometries: T.BufferGeometry[] = [];
    const pickers: (T.Mesh | undefined)[] = [];
    const centers = atlas.parts.map(p =>
      new T.Vector3().fromArray(p.bounds[0]).add(new T.Vector3().fromArray(p.bounds[1])).multiplyScalar(0.5)
    );
    const offsets: T.Vector3[] = [];
    const bounds = atlas.parts.map(
      p => new T.Box3(new T.Vector3().fromArray(p.bounds[0]), new T.Vector3().fromArray(p.bounds[1]))
    );

    let packingWidth = 1;
    let packingHeight = 1;

    const markerPositions = new Float32Array(atlas.parts.length * 3);
    const markerGeometry = new T.BufferGeometry();
    markerGeometry.setAttribute('position', new T.BufferAttribute(markerPositions, 3));
    const markerMaterial = new T.PointsMaterial({
      color: 0xdc2626,
      size: 5,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.75,
      depthTest: false
    });
    markerMaterial.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\nif (distance(gl_PointCoord, vec2(0.5)) > 0.5) discard;'
      );
    };
    const markers = new T.Points(markerGeometry, markerMaterial);
    markers.frustumCulled = false;
    markers.renderOrder = 10;
    markers.visible = false;
    scene.add(markers);

    const hover = document.createElement('div');
    hover.className =
      'absolute pointer-events-none z-40 px-3 py-1.5 rounded-xl bg-gray-950/90 text-white font-mono text-xs border border-red-500/30 shadow-2xl backdrop-blur-md transition-all duration-75 uppercase tracking-wide';
    hover.setAttribute('role', 'tooltip');
    hover.hidden = true;
    el.appendChild(hover);

    type Target = { index: number; x: number; y: number; left: number; right: number; top: number; bottom: number };
    let targets: Target[] = [];
    const projected = new T.Vector3();

    const findTarget = (x: number, y: number, radius: number) => {
      let best = -1;
      let score = Infinity;
      for (const t of targets) {
        const dx = Math.max(t.left - x, 0, x - t.right);
        const dy = Math.max(t.top - y, 0, y - t.bottom);
        const distance = Math.hypot(dx, dy);
        if (distance > radius) continue;
        const candidate = distance + Math.hypot(t.x - x, t.y - y) * 0.025;
        if (candidate < score) {
          score = candidate;
          best = t.index;
        }
      }
      return best;
    };

    const morphUniforms = {
      uSexFemale: { value: latest.current.sex === 'female' ? 1 : 0 },
      uAgeChild: { value: latest.current.ageGroup === 'child' ? 1 : 0 },
      uAgeAdult: { value: latest.current.ageGroup === 'adult' ? 1 : 0 },
      uAgeSenior: { value: latest.current.ageGroup === 'senior' ? 1 : 0 },
    };

    const materialFor = (system: string) => {
      const color = SYSTEMS.find(s => s.id === system)?.color ?? '#aebbb8';
      const isSurfaceOrMuscle = system === 'integumentary' || system === 'muscular' ? 1.0 : 0.0;
      const isBone = system === 'skeletal' ? 1.0 : 0.0;
      const m = new T.MeshStandardMaterial({
        color,
        metalness: system === 'integumentary' ? 0.06 : 0.12,
        roughness: system === 'integumentary' ? 0.38 : 0.45,
        side: T.DoubleSide,
        transparent: system === 'integumentary',
        opacity: system === 'integumentary' ? 0.45 : 1,
        depthWrite: system !== 'integumentary'
      });
      m.onBeforeCompile = shader => {
        shader.uniforms.partState = { value: partTexture };
        shader.uniforms.selectionState = { value: selectionTexture };
        shader.uniforms.stateWidth = { value: width };
        shader.uniforms.uSexFemale = morphUniforms.uSexFemale;
        shader.uniforms.uAgeChild = morphUniforms.uAgeChild;
        shader.uniforms.uAgeAdult = morphUniforms.uAgeAdult;
        shader.uniforms.uAgeSenior = morphUniforms.uAgeSenior;
        shader.uniforms.uIsSurfaceOrMuscle = { value: isSurfaceOrMuscle };
        shader.uniforms.uIsBone = { value: isBone };
        shader.vertexShader =
          'attribute float partIndex; uniform sampler2D partState; uniform sampler2D selectionState; uniform float stateWidth; uniform float uSexFemale; uniform float uAgeChild; uniform float uAgeAdult; uniform float uAgeSenior; uniform float uIsSurfaceOrMuscle; varying float partVisible; varying float partSelected;\n' +
          shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
vec2 stateUv = vec2((partIndex + 0.5) / stateWidth, 0.5);
vec4 state = texture2D(partState, stateUv);
vec3 mp = transformed;
float f = uSexFemale * (1.0 - 0.55 * uAgeChild);
float isTorso = 1.0 - smoothstep(0.145, 0.188, abs(mp.x));
float wShoulder = smoothstep(1.16, 1.36, mp.y) * (1.0 - smoothstep(1.44, 1.54, mp.y));
float isArm = smoothstep(0.16, 0.21, abs(mp.x)) * smoothstep(0.66, 0.80, mp.y) * (1.0 - smoothstep(1.44, 1.52, mp.y));
float dWaist = (mp.y - 1.05) / 0.095;
float wWaist = exp(-(dWaist * dWaist)) * isTorso;
float dHip = (mp.y - 0.87) / 0.105;
float wHip = exp(-(dHip * dHip)) * (1.0 - smoothstep(0.175, 0.225, abs(mp.x)));
float chestDx = (abs(mp.x) - 0.068) / 0.056;
float chestDy = (mp.y - 1.245) / 0.060;
float chestMask = exp(-(chestDx * chestDx + chestDy * chestDy)) * smoothstep(0.02, 0.075, mp.z) * isTorso;
float dGroin = (mp.y - 0.815) / 0.045;
float groinMask = exp(-(dGroin * dGroin)) * (1.0 - smoothstep(0.03, 0.065, abs(mp.x))) * smoothstep(0.025, 0.075, mp.z);
float dRib = (mp.y - 1.26) / 0.11;
float wRib = exp(-(dRib * dRib)) * isTorso;
float dThigh = (mp.y - 0.74) / 0.09;
float wThigh = exp(-(dThigh * dThigh)) * (1.0 - smoothstep(0.16, 0.21, abs(mp.x)));
float wCalf = smoothstep(0.55, 0.12, mp.y);
float dNeck = (mp.y - 1.49) / 0.045;
float wNeck = exp(-(dNeck * dNeck));
float dJaw = (mp.y - 1.57) / 0.04;
float wJaw = exp(-(dJaw * dJaw));

// Female anatomical proportions (narrower shoulders/ribcage, tapered waist, wider pelvis/hips, anterior chest contour)
mp.x *= (1.0 - 0.15 * f * wShoulder * isTorso);
mp.x -= sign(mp.x) * 0.026 * f * isArm;
mp.x *= (1.0 - 0.20 * f * wWaist);
mp.z *= (1.0 - 0.12 * f * wWaist);
mp.x *= (1.0 + 0.19 * f * wHip);
mp.z -= 0.026 * f * wHip * smoothstep(0.0, -0.05, mp.z);
mp.z += 0.050 * f * uIsSurfaceOrMuscle * chestMask;
mp.y -= 0.009 * f * uIsSurfaceOrMuscle * chestMask;
mp.z -= 0.034 * f * uIsSurfaceOrMuscle * groinMask;
mp.z *= (1.0 - 0.06 * f * wRib * (1.0 - chestMask));
mp.x *= (1.0 + 0.06 * f * wThigh);
mp.x *= (1.0 - 0.07 * f * wCalf);
mp.z *= (1.0 - 0.06 * f * wCalf);
mp.x *= (1.0 - 0.10 * f * wNeck);
mp.z *= (1.0 - 0.08 * f * wNeck);
mp.x *= (1.0 - 0.09 * f * wJaw);
mp.y *= (1.0 - 0.055 * f);

// Child proportions (shorter stature, slender frame, larger cranial-to-body ratio)
float wHead = smoothstep(1.46, 1.56, transformed.y);
mp = mix(mp, vec3(0.0, 1.50, 0.0) + (mp - vec3(0.0, 1.50, 0.0)) * (1.0 + 0.16 * uAgeChild), wHead * uAgeChild);
mp.y *= (1.0 - 0.20 * uAgeChild);
mp.x *= (1.0 - 0.16 * uAgeChild);
mp.z *= (1.0 - 0.15 * uAgeChild);

// Adult (35-54) mature midsection
float dMid = (transformed.y - 1.03) / 0.12;
float wMid = exp(-(dMid * dMid)) * isTorso;
mp.x *= (1.0 + 0.055 * uAgeAdult * wMid);
mp.z *= (1.0 + 0.07 * uAgeAdult * wMid);
mp.y *= (1.0 - 0.01 * uAgeAdult);

// Senior (55+) thoracic kyphosis posture & narrower shoulders
float kyphosis = smoothstep(1.12, 1.62, transformed.y);
mp.z += 0.032 * uAgeSenior * kyphosis;
mp.y -= 0.015 * uAgeSenior * kyphosis;
mp.x *= (1.0 - 0.06 * uAgeSenior * wShoulder * isTorso);
mp.y *= (1.0 - 0.045 * uAgeSenior);

transformed = mp + state.xyz;
partVisible = state.w;
partSelected = texture2D(selectionState, stateUv).r;`
        );
        shader.fragmentShader =
          'uniform float uSexFemale; uniform float uAgeSenior; uniform float uIsBone; varying float partVisible; varying float partSelected;\n' +
          shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <clipping_planes_fragment>',
          '#include <clipping_planes_fragment>\nif (partVisible < 0.5) discard;'
        );
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <color_fragment>',
          // Subtle sex/age tone + highlight selected structures in radiant AETHRIZ crimson
          `#include <color_fragment>
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.93, 0.89), uIsBone * uSexFemale * 0.12);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.82, 0.74), uIsBone * uAgeSenior * 0.28);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.12, 0.18), partSelected * 0.9);`
        );
      };
      materials.push(m);
      return m;
    };

    const mats = new Map(SYSTEMS.map(s => [s.id, materialFor(s.id)]));
    let loaded = 0;

    const loadChunk = async (ci: number) => {
      const chunk = atlas.chunks[ci];
      const compressed = !!chunk.gzip && typeof DecompressionStream !== 'undefined';
      const response = await fetch(compressed ? chunk.gzip! : chunk.url, { signal: abort.signal });
      const buffer = await decodeModelResponse(response, chunk.bytes, compressed);
      if (disposed) return;

      const groups = new Map<string, T.BufferGeometry[]>();
      atlas.parts.forEach((p, i) => {
        if (p.chunk !== ci) return;
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.BufferAttribute(new Float32Array(buffer, p.positions, p.vertexCount * 3), 3));
        g.setAttribute('normal', new T.BufferAttribute(new Int16Array(buffer, p.normals, p.vertexCount * 3), 3, true));
        g.setIndex(new T.BufferAttribute(new Uint32Array(buffer, p.indices, p.indexCount), 1));
        g.boundingBox = bounds[i].clone();
        g.computeBoundingSphere();
        const pick = new T.Mesh(g);
        pick.matrixAutoUpdate = false;
        pickers[i] = pick;
        geometries.push(g);
        g.setAttribute('partIndex', new T.BufferAttribute(new Float32Array(p.vertexCount).fill(i), 1));
        const list = groups.get(p.system) ?? [];
        list.push(g);
        groups.set(p.system, list);
      });

      groups.forEach((gs, system) => {
        const geometry = mergeGeometries(gs, false);
        if (!geometry) throw new Error('Could not assemble anatomy geometry.');
        geometries.push(geometry);
        const mesh = new T.Mesh(geometry, mats.get(system as never));
        mesh.frustumCulled = false;
        bodyRoot.add(mesh);
      });

      lastState = null;
      loaded++;
      const pct = Math.round((loaded / atlas.chunks.length) * 100);
      setProgress({ atlas, pct });
      callbacks.current.onProgress(pct);
      dirty = true;
    };

    (async () => {
      try {
        const priority = (ci: number) => {
          const sys = new Set(atlas.parts.filter(p => p.chunk === ci).map(p => p.system));
          if (sys.has('integumentary')) return 0;
          if (sys.has('skeletal')) return 1;
          if (sys.has('cardiac') || sys.has('reproductive') || sys.has('muscular')) return 2;
          return 3;
        };
        const chunkOrder = atlas.chunks.map((_, i) => i).sort((a, b) => priority(a) - priority(b));
        let cursor = 0;
        await Promise.all(
          Array.from({ length: 3 }, async () => {
            while (cursor < chunkOrder.length) {
              const i = chunkOrder[cursor++];
              await loadChunk(i);
            }
          })
        );
        if (!disposed) {
          ready = true;
          dirty = true;
        }
      } catch (e) {
        if (!disposed) callbacks.current.onError(e instanceof Error ? e.message : 'Could not load anatomy geometry.');
      }
    })();

    const fit = (view: string, extent = 0) => {
      const mobile = el.clientWidth < 768;
      const normalDistance = mobile ? 3.45 : 3.15;
      const reservedHeight = mobile ? 80 : 40;
      const availableAspect = Math.max(0.35, el.clientWidth / Math.max(160, el.clientHeight - reservedHeight));
      const atlasDistance =
        (Math.max(packingHeight, packingWidth / availableAspect) / (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)))) *
        1.05;

      const distance = T.MathUtils.lerp(normalDistance, Math.max(0.2, atlasDistance), extent);
      if (extent > 0.8) view = 'front';
      const direction =
        view === 'front'
          ? new T.Vector3(0, 0.02, 1)
          : view === 'back'
          ? new T.Vector3(0, 0.02, -1)
          : view === 'left'
          ? new T.Vector3(-1, 0.02, 0)
          : view === 'side' || view === 'right'
          ? new T.Vector3(1, 0.02, 0)
          : new T.Vector3(0.35, 0.06, 1).normalize();

      controls.target.set(0, 0.92, 0);
      camera.position.copy(controls.target).addScaledVector(direction, distance);
      controls.update();
      dirty = true;
    };

    const resize = () => {
      layoutKey = '';
      lastState = null;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, el.clientWidth < 768 || el.clientHeight < 600 ? 1.5 : 2));
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
      fit(latest.current.view, amount);
    };

    const observer = new ResizeObserver(resize);
    observer.observe(el);

    const raycaster = new T.Raycaster();
    const pointer = new T.Vector2();
    const tap = new PointerTap();
    const worldBox = new T.Box3();
    const hitPoint = new T.Vector3();

    const down = (e: PointerEvent) => {
      hover.hidden = true;
      tap.down(e.pointerId, e.clientX, e.clientY, e.pointerType === 'touch' ? 12 : 5);
    };

    const move = (e: PointerEvent) => {
      tap.move(e.pointerId, e.clientX, e.clientY);
      if (e.buttons || amount < 0.5 || e.pointerType === 'touch') {
        hover.hidden = true;
        return;
      }
      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const index = findTarget(x, y, 12);
      hover.hidden = index < 0;
      renderer.domElement.style.cursor = index < 0 ? 'grab' : 'pointer';
      if (index >= 0) {
        hover.textContent = atlas.parts[index].name;
        hover.style.left = `${Math.max(8, Math.min(x + 14, el.clientWidth - 260))}px`;
        hover.style.top = `${Math.max(8, Math.min(y + 18, el.clientHeight - 55))}px`;
      }
    };

    const cancel = (e: PointerEvent) => tap.cancel(e.pointerId);

    const up = (e: PointerEvent) => {
      const validTap = tap.up(e.pointerId, e.clientX, e.clientY);
      if (!validTap || !ready) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      let nearest = Infinity;
      let found = -1;
      const hasSolid = atlas.parts.some((p, i) => p.system !== 'integumentary' && data[i * 4 + 3] > 0.5);
      pickers.forEach((mesh, i) => {
        if (!mesh || data[i * 4 + 3] < 0.5 || (hasSolid && atlas.parts[i].system === 'integumentary')) return;
        worldBox.copy(bounds[i]).translate(mesh.position);
        if (!raycaster.ray.intersectBox(worldBox, hitPoint)) return;
        const hits = raycaster.intersectObject(mesh, false);
        if (hits[0] && hits[0].distance < nearest) {
          nearest = hits[0].distance;
          found = i;
        }
      });
      if (found < 0 && amount > 0.45) found = findTarget(e.clientX - rect.left, e.clientY - rect.top, e.pointerType === 'touch' ? 24 : 16);
      if (found >= 0) {
        hover.hidden = true;
        callbacks.current.onSelect(atlas.parts[found].id);
      }
    };

    renderer.domElement.addEventListener('pointerdown', down);
    renderer.domElement.addEventListener('pointermove', move);
    renderer.domElement.addEventListener('pointerup', up);
    renderer.domElement.addEventListener('pointercancel', cancel);

    const clock = new T.Clock();
    let lastExtent = -1;

    const animate = () => {
      if (disposed) return;
      frame = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const s = latest.current;

      const changed = lastState?.visible !== s.visible || lastState?.selected !== s.selected || lastState?.isolate !== s.isolate;
      const moving = Math.abs(amount - s.explode) > 0.0001;
      if (moving) {
        amount = T.MathUtils.damp(amount, s.explode, 8, dt);
        dirty = true;
      }
      if (changed || moving || lastExtent < 0) {
        const selection = new Set(s.selected);
        const visibleParts = atlas.parts.filter(p => resolvePartVisibility(p, s));
        const nextLayoutKey = visibleParts.map(p => p.id).join(',') + ':' + camera.aspect.toFixed(3);
        if (nextLayoutKey !== layoutKey) {
          const layout = createExplosionLayout(visibleParts, camera.aspect);
          packingWidth = layout.width;
          packingHeight = layout.height;
          atlas.parts.forEach((p, i) => {
            const cell = layout.cells.get(p.id);
            offsets[i] = cell ? new T.Vector3(cell.x, cell.y + 0.85, 0) : centers[i].clone();
          });
          layoutKey = nextLayoutKey;
          if (amount > 0.05 && !s.isolate) fit(s.view, Math.max(0, (amount - 0.3) / 0.7));
        }

        atlas.parts.forEach((p, i) => {
          const c = centers[i];
          const destination = offsets[i];
          let dx = 0;
          let dy = 0;
          let dz = 0;
          if (amount <= 0.45) {
            const t = amount / 0.45;
            const group = SYSTEMS.findIndex(sys => sys.id === p.system);
            const angle = (group / SYSTEMS.length) * Math.PI * 2;
            dx = Math.sin(angle) * t * 0.48;
            dy = (c.y - 0.85) * t * 0.28;
            dz = Math.cos(angle) * t * 0.48;
          } else {
            const t = (amount - 0.45) / 0.55;
            const group = SYSTEMS.findIndex(sys => sys.id === p.system);
            const angle = (group / SYSTEMS.length) * Math.PI * 2;
            dx = T.MathUtils.lerp(Math.sin(angle) * 0.48, destination.x - c.x, t);
            dy = T.MathUtils.lerp((c.y - 0.85) * 0.28, destination.y - c.y, t);
            dz = T.MathUtils.lerp(Math.cos(angle) * 0.48, -c.z, t);
          }
          const isSelected = selection.has(p.id);
          const isVisible = resolvePartVisibility(p, s);
          data.set([dx, dy, dz, isVisible ? 1 : 0], i * 4);
          selectedData[i * 4] = isSelected ? 255 : 0;
          markerPositions.set(data[i * 4 + 3] > 0.5 ? [c.x + dx, c.y + dy, c.z + dz] : [10000, 10000, 10000], i * 3);
          const mesh = pickers[i];
          if (mesh) {
            mesh.position.set(dx, dy, dz);
            mesh.updateMatrix();
            mesh.updateMatrixWorld(true);
          }
        });
        partTexture.needsUpdate = true;
        selectionTexture.needsUpdate = true;
        markerGeometry.attributes.position.needsUpdate = true;
        lastState = s;
        lastExtent = amount;
        dirty = true;
      }

      if (s.view !== lastView || s.reset !== lastReset) {
        fit(s.view, amount);
        lastView = s.view;
        lastReset = s.reset;
      }
      if (moving && !s.isolate) fit(amount > 0.5 ? 'front' : s.view, Math.max(0, (amount - 0.3) / 0.7));

      const isolateKey = s.isolate ? s.selected.join(',') + ':' + s.reset + ':' + s.inspectorOpen + ':' + camera.aspect : '';
      if (isolateKey !== lastIsolate || (s.isolate && moving)) {
        if (s.isolate) {
          const box = new T.Box3();
          atlas.parts.forEach((p, i) => {
            if (s.selected.includes(p.id)) {
              box.union(bounds[i].clone().translate(new T.Vector3(data[i * 4], data[i * 4 + 1], data[i * 4 + 2])));
            }
          });
          if (!box.isEmpty()) {
            const center = box.getCenter(new T.Vector3());
            const size = box.getSize(new T.Vector3());
            const distance = Math.max(0.07, Math.max(size.y, size.x / camera.aspect, size.z) / (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2))) * 1.35);
            controls.maxDistance = Math.max(40, distance * 2);
            controls.target.copy(center);
            camera.position.copy(center).add(new T.Vector3(0.2, 0.1, 1).normalize().multiplyScalar(distance));
            controls.update();
            dirty = true;
          }
        } else if (lastIsolate) {
          fit(s.view, amount);
        }
        lastIsolate = isolateKey;
      }

      controls.enableRotate = amount < 0.8;
      controls.mouseButtons.LEFT = amount < 0.8 ? T.MOUSE.ROTATE : T.MOUSE.PAN;
      controls.touches.ONE = amount < 0.8 ? T.TOUCH.ROTATE : T.TOUCH.PAN;
      platform.visible = ring.visible = innerRing.visible = amount < 0.5 && !s.isolate;
      markers.visible = amount > 0.75;
      controls.autoRotate = s.rotate && !s.isolate && amount < 0.4;
      controls.autoRotateSpeed = 0.65;

      // Live Skin / X-Ray opacity & mode-specific material contrast
      const skinMat = mats.get('integumentary');
      const targetSkinOpacity = Math.min(0.95, Math.max(0.08, s.skinOpacity ?? 0.42));
      if (skinMat && Math.abs(skinMat.opacity - targetSkinOpacity) > 0.01) {
        skinMat.opacity = targetSkinOpacity;
        skinMat.depthWrite = targetSkinOpacity > 0.72;
        skinMat.needsUpdate = true;
        dirty = true;
      }
      const boneMat = mats.get('skeletal');
      const isSkeletalFocus = s.visible.length === 1 && s.visible[0] === 'skeletal';
      if (boneMat) {
        boneMat.color.setHex(isSkeletalFocus ? 0xe6dec8 : 0xd4c5a9);
        boneMat.roughness = isSkeletalFocus ? 0.36 : 0.45;
      }
      const muscleMat = mats.get('muscular');
      const isMuscleFocus = s.visible.includes('muscular') && !s.visible.includes('digestive');
      if (muscleMat) {
        muscleMat.color.setHex(isMuscleFocus ? 0xa62626 : 0x991b1b);
        muscleMat.roughness = isMuscleFocus ? 0.4 : 0.45;
      }

      // Smoothly morph 3D anatomical vertex proportions (only morph sex if using male base atlas; always morph age)
      const targetFemale = !isNativeFemaleAtlas && s.sex === 'female' ? 1 : 0;
      const targetChild = s.ageGroup === 'child' ? 1 : 0;
      const targetAdult = s.ageGroup === 'adult' ? 1 : 0;
      const targetSenior = s.ageGroup === 'senior' ? 1 : 0;
      if (
        Math.abs(morphUniforms.uSexFemale.value - targetFemale) > 0.002 ||
        Math.abs(morphUniforms.uAgeChild.value - targetChild) > 0.002 ||
        Math.abs(morphUniforms.uAgeAdult.value - targetAdult) > 0.002 ||
        Math.abs(morphUniforms.uAgeSenior.value - targetSenior) > 0.002
      ) {
        morphUniforms.uSexFemale.value = T.MathUtils.lerp(morphUniforms.uSexFemale.value, targetFemale, 0.16);
        morphUniforms.uAgeChild.value = T.MathUtils.lerp(morphUniforms.uAgeChild.value, targetChild, 0.16);
        morphUniforms.uAgeAdult.value = T.MathUtils.lerp(morphUniforms.uAgeAdult.value, targetAdult, 0.16);
        morphUniforms.uAgeSenior.value = T.MathUtils.lerp(morphUniforms.uAgeSenior.value, targetSenior, 0.16);
        dirty = true;
      }

      controls.update();
      if (controls.autoRotate) dirty = true;

      if (dirty) {
        renderer.render(scene, camera);
        targets = [];
        if (amount > 0.45) {
          const hasSolid = atlas.parts.some((p, i) => p.system !== 'integumentary' && data[i * 4 + 3] > 0.5);
          atlas.parts.forEach((p, i) => {
            if (data[i * 4 + 3] < 0.5 || (hasSolid && p.system === 'integumentary')) return;
            let left = Infinity;
            let right = -Infinity;
            let top = Infinity;
            let bottom = -Infinity;
            for (let corner = 0; corner < 8; corner++) {
              projected.set(
                p.bounds[corner & 1 ? 1 : 0][0] + data[i * 4],
                p.bounds[corner & 2 ? 1 : 0][1] + data[i * 4 + 1],
                p.bounds[corner & 4 ? 1 : 0][2] + data[i * 4 + 2]
              ).project(camera);
              const x = ((projected.x + 1) * el.clientWidth) / 2;
              const y = ((1 - projected.y) * el.clientHeight) / 2;
              left = Math.min(left, x);
              right = Math.max(right, x);
              top = Math.min(top, y);
              bottom = Math.max(bottom, y);
            }
            projected.copy(centers[i]).add(new T.Vector3(data[i * 4], data[i * 4 + 1], data[i * 4 + 2])).project(camera);
            if (projected.z < -1 || projected.z > 1) return;
            targets.push({
              index: i,
              x: ((projected.x + 1) * el.clientWidth) / 2,
              y: ((1 - projected.y) * el.clientHeight) / 2,
              left,
              right,
              top,
              bottom
            });
          });
        }
        dirty = false;
      }
    };
    animate();

    return () => {
      disposed = true;
      zoomHelperRef.current = null;
      renderer.domElement.removeEventListener('wheel', onWheel);
      abort.abort();
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      geometries.forEach(g => g.dispose());
      materials.forEach(m => m.dispose());
      scene.traverse(o => {
        if (o instanceof T.Mesh && !geometries.includes(o.geometry)) {
          o.geometry.dispose();
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          ms.forEach(m => m.dispose());
        }
      });
      env.dispose();
      partTexture.dispose();
      selectionTexture.dispose();
      markerGeometry.dispose();
      markerMaterial.dispose();
      hover.remove();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [atlas]);

  return (
    <div className="w-full h-full relative" ref={host}>
      {chunkPct < 100 && (
        <div className="absolute top-16 left-2 md:top-3 md:left-3 z-20 flex items-center gap-2 bg-white/90 backdrop-blur-md px-3 py-1.5 rounded-full border border-slate-200 shadow-xs pointer-events-none">
          <div className="w-3 h-3 rounded-full border-2 border-[#E3202B]/30 border-t-[#E3202B] animate-spin" />
          <span className="text-[11px] font-semibold text-[#1D1F22]">
            Streaming {atlas.sex === 'female' ? 'Female' : 'Male'} Atlas ({chunkPct}%)
          </span>
        </div>
      )}
    </div>
  );
}
