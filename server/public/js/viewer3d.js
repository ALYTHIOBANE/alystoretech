// Visionneuse 3D du site : fiche produit (rotation, zoom) et scène d'accueil.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildModel, modelKind, addLights, addFloor } from './models3d.js';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const active = new Set();

export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Arrête toutes les scènes 3D (appelé à chaque changement de page). */
export function disposeAll() {
  for (const d of [...active]) d();
}

function setup(container, { fov = 35 } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.domElement.className = 'gl';
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 100);
  addLights(THREE, scene);

  const resize = () => {
    const w = container.clientWidth || 300;
    const h = container.clientHeight || 300;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(container);

  let visible = true;
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
  io.observe(container);

  let raf = 0;
  const loop = (tick) => {
    const run = (t) => {
      raf = requestAnimationFrame(run);
      if (!visible || document.hidden) return;
      tick(t / 1000);
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(run);
  };

  const dispose = () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    io.disconnect();
    scene.traverse((o) => {
      o.geometry?.dispose();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      mats.forEach((mat) => mat.dispose());
    });
    renderer.dispose();
    renderer.domElement.remove();
    active.delete(dispose);
  };
  active.add(dispose);
  return { renderer, scene, camera, loop, dispose };
}

const easeOut = (x) => 1 - Math.pow(1 - x, 3);

/**
 * Visionneuse d'un produit. Renvoie des commandes : rotation auto, ouverture, vue initiale.
 */
export function mountProductViewer(container, product) {
  if (!webglAvailable()) return null;
  const kind = modelKind(product);
  const { renderer, scene, camera, loop, dispose } = setup(container);
  const model = buildModel(THREE, kind, product.modelColor);
  scene.add(model);

  // Cadrage automatique : modèle centré, caméra à la bonne distance, ombre à sa taille.
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  model.position.sub(box.getCenter(new THREE.Vector3()));
  const radius = size.length() / 2;
  const dist = (radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))) * 0.95;
  addFloor(THREE, scene, -size.y / 2 - 0.03, Math.max(size.x, size.z) * 0.62);

  const dir = new THREE.Vector3(...(kind === 'laptop' || kind === 'keyboard' ? [0.5, 0.42, 0.85] : [0.4, 0.18, 1])).normalize();
  const home = dir.multiplyScalar(dist);
  camera.position.copy(home);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = false;
  // OrbitControls bloque tous les gestes tactiles (touch-action: none) : sur téléphone, un glissement
  // vertical doit faire défiler la page ; le glissement horizontal fait toujours tourner l'appareil.
  renderer.domElement.style.touchAction = 'pan-y';
  // La molette seule fait défiler la page (sinon le visiteur reste « coincé » sur la 3D) ;
  // Ctrl + molette (ou pincement sur pavé tactile) zoome. Écouteur en capture sur le parent : il passe avant OrbitControls.
  container.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) e.stopPropagation(); }, { capture: true });
  controls.minDistance = dist * 0.45;
  controls.maxDistance = dist * 2;
  controls.autoRotate = !reducedMotion;
  controls.autoRotateSpeed = 1.6;
  controls.target.set(0, 0, 0);
  controls.addEventListener('start', () => { controls.autoRotate = false; container.classList.add('grabbing'); });
  controls.addEventListener('end', () => container.classList.remove('grabbing'));

  // Ouverture animée de l'écran pour les portables
  let open = model.userData.setOpen ? 0 : 1;
  let openTarget = 1;
  let t0 = null;
  loop((t) => {
    if (model.userData.setOpen && open !== openTarget) {
      if (t0 === null) t0 = t;
      const k = Math.min(1, (t - t0) / 1.2);
      const from = openTarget ? 0 : 1;
      open = from + (openTarget - from) * easeOut(k);
      if (k >= 1) { open = openTarget; t0 = null; }
      model.userData.setOpen(open);
    }
    controls.update();
  });
  if (reducedMotion && model.userData.setOpen) model.userData.setOpen(1);

  return {
    kind,
    canOpen: !!model.userData.setOpen,
    toggleOpen() { openTarget = openTarget ? 0 : 1; t0 = null; return openTarget === 1; },
    toggleRotate() { controls.autoRotate = !controls.autoRotate; return controls.autoRotate; },
    reset() { camera.position.copy(home); controls.target.set(0, 0, 0); controls.update(); },
    dispose,
  };
}

/** Scène d'accueil : portable, tablette, iPad et accessoires en lévitation, qui suivent la souris. */
export function mountHeroScene(container) {
  if (!webglAvailable()) return null;
  const { scene, camera, loop } = setup(container, { fov: 32 });
  camera.position.set(0, 1.4, 9.5);
  camera.lookAt(0, 0.2, 0);

  const group = new THREE.Group();
  scene.add(group);
  const place = (kind, color, pos, rot, scale = 1) => {
    const m = buildModel(THREE, kind, color);
    m.position.set(...pos);
    m.rotation.set(...rot);
    m.scale.setScalar(scale);
    m.userData.base = pos[1];
    group.add(m);
    return m;
  };
  const items = [
    place('laptop', '#c9ccd2', [0, -0.2, 0], [0.12, -0.35, 0], 1.05),
    place('ipad', '#6d8fc9', [2.45, 0.75, 0.6], [0.05, -0.55, 0.06], 0.75),
    place('tablet', '#3a3b3f', [-2.6, 0.55, 0.3], [0.08, 0.55, -0.05], 0.68),
    place('pencil', '#f2f2f2', [1.7, -1.2, 1.4], [0.3, 0.4, 0.2], 0.55),
    place('mouse', '#33363b', [-1.9, -1.35, 1.5], [0.25, 0.9, 0], 0.5),
  ];
  addFloor(THREE, scene, -1.75, 4.2);

  let mx = 0;
  let my = 0;
  const onMove = (e) => {
    const r = container.getBoundingClientRect();
    mx = ((e.clientX - r.left) / r.width - 0.5) * 2;
    my = ((e.clientY - r.top) / r.height - 0.5) * 2;
  };
  window.addEventListener('pointermove', onMove);
  const off = () => { window.removeEventListener('pointermove', onMove); active.delete(off); };
  active.add(off);

  loop((t) => {
    const s = reducedMotion ? 0 : 1;
    group.rotation.y += ((mx * 0.35) - group.rotation.y) * 0.05;
    group.rotation.x += ((my * 0.12) - group.rotation.x) * 0.05;
    items.forEach((m, i) => {
      m.position.y = m.userData.base + Math.sin(t * 1.1 + i * 1.3) * 0.09 * s;
      if (i > 0) m.rotation.y += 0.002 * s * (i % 2 ? 1 : -1);
    });
  });
  return true;
}
