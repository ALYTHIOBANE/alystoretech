// Modèles 3D des produits ALYSTORETECH, construits en code (aucun fichier à charger).
// Module partagé entre le site (server/public/js) et l'application mobile (mobile/src) :
// il reçoit la bibliothèque THREE en paramètre et n'utilise ni le DOM ni de textures,
// pour fonctionner aussi dans expo-gl. Pensez à recopier ce fichier dans mobile/src/models3d.js.

/** Type de modèle selon la catégorie et le produit. */
export function modelKind(product) {
  const cat = product?.category?.slug || product?.categorySlug || product?.category || '';
  const slug = `${product?.slug || ''} ${product?.name || ''}`.toLowerCase();
  if (cat === 'ordinateurs-portables') return 'laptop';
  if (cat === 'ipad') return 'ipad';
  if (cat === 'tablettes') return 'tablet';
  if (cat === 'accessoires') {
    if (/pencil|stylet/.test(slug)) return 'pencil';
    if (/keyboard|clavier/.test(slug)) return 'keyboard';
    if (/souris|mouse/.test(slug)) return 'mouse';
    if (/hub|adaptateur/.test(slug)) return 'hub';
    if (/sacoche|sac |housse/.test(slug)) return 'bag';
    if (/coque|folio|etui|étui/.test(slug)) return 'folio';
    return 'charger';
  }
  return 'laptop';
}

const DEFAULT_COLORS = {
  laptop: '#a7abb3', tablet: '#5b5f66', ipad: '#6d8fc9', pencil: '#f2f2f2', keyboard: '#2b2c30',
  charger: '#f4f4f4', hub: '#6f7379', mouse: '#33363b', bag: '#2d3a4f', folio: '#6d8fc9',
};

/** Plaque aux coins arrondis dans le plan XY, épaisseur t centrée sur Z = 0. */
function panel(THREE, w, h, t, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  r = Math.min(r, w / 2, h / 2);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  const bevel = Math.min(0.02, t / 3);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.001, t - bevel * 2), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel,
    bevelSegments: 3, curveSegments: 10,
  });
  g.translate(0, 0, -(t - bevel * 2) / 2);
  g.computeVertexNormals();
  return g;
}

function materials(THREE, color) {
  const body = new THREE.MeshStandardMaterial({ color, metalness: 0.35, roughness: 0.38 });
  return {
    body,
    dark: new THREE.MeshStandardMaterial({ color: '#15171b', metalness: 0.1, roughness: 0.6 }),
    key: new THREE.MeshStandardMaterial({ color: '#1c1e22', metalness: 0.05, roughness: 0.7 }),
    glass: new THREE.MeshStandardMaterial({ color: '#05070c', metalness: 0.2, roughness: 0.12 }),
    screen: new THREE.MeshBasicMaterial({ color: '#0d1d3d' }),
    amber: new THREE.MeshBasicMaterial({ color: '#f2a900' }),
    blue: new THREE.MeshBasicMaterial({ color: '#3d7bd9' }),
    light: new THREE.MeshBasicMaterial({ color: '#e8eefb' }),
    teal: new THREE.MeshBasicMaterial({ color: '#2bb3a3' }),
    lens: new THREE.MeshStandardMaterial({ color: '#0a0a0a', metalness: 0.8, roughness: 0.2 }),
  };
}

/** Écran allumé : fond, barre, fenêtres et tuiles (géométrie simple, sans texture). */
function screenContent(THREE, m, w, h) {
  const g = new THREE.Group();
  const plane = (pw, ph, mat, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), mat);
    mesh.position.set(x, y, z);
    g.add(mesh);
    return mesh;
  };
  plane(w, h, m.screen, 0, 0, 0);
  plane(w, h * 0.06, m.light, 0, h / 2 - h * 0.03, 0.001).material = m.light;
  plane(w * 0.5, h * 0.42, m.blue, -w * 0.18, h * 0.12, 0.002);
  plane(w * 0.3, h * 0.42, m.amber, w * 0.27, h * 0.12, 0.002);
  const tiles = [m.teal, m.amber, m.blue, m.light];
  for (let i = 0; i < 4; i++) plane(w * 0.16, h * 0.18, tiles[i], -w * 0.36 + i * w * 0.24, -h * 0.3, 0.002);
  return g;
}

function keyboardKeys(THREE, m, w, d) {
  const cols = 13;
  const rows = 5;
  const kw = (w * 0.86) / cols;
  const kd = (d * 0.44) / rows;
  const geo = new THREE.BoxGeometry(kw * 0.82, 0.018, kd * 0.8);
  const keys = new THREE.InstancedMesh(geo, m.key, cols * rows);
  const mat = new THREE.Matrix4();
  let i = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      mat.makeTranslation(-w * 0.43 + kw * (c + 0.5), 0, -d * 0.38 + kd * (r + 0.5));
      keys.setMatrixAt(i++, mat);
    }
  }
  keys.instanceMatrix.needsUpdate = true;
  return keys;
}

function laptop(THREE, m, { w = 3.0, d = 2.1, t = 0.09, lidT = 0.055, screenRatio = 0.94 } = {}) {
  const root = new THREE.Group();
  const base = new THREE.Mesh(panel(THREE, w, d, t, 0.12), m.body);
  base.rotation.x = -Math.PI / 2;
  base.position.y = t / 2;
  root.add(base);
  const keys = keyboardKeys(THREE, m, w, d);
  keys.position.y = t + 0.002;
  root.add(keys);
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.3, d * 0.26), new THREE.MeshStandardMaterial({ color: m.body.color.clone().multiplyScalar(0.85), metalness: 0.3, roughness: 0.3 }));
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(0, t + 0.001, d * 0.28);
  root.add(pad);

  const lid = new THREE.Group();
  lid.position.set(0, t, -d / 2 + 0.02);
  const lidMesh = new THREE.Mesh(panel(THREE, w, d * 0.98, lidT, 0.12), m.body);
  lidMesh.rotation.x = -Math.PI / 2;
  lidMesh.position.set(0, lidT / 2, (d * 0.98) / 2);
  lid.add(lidMesh);
  const bezel = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.97, d * 0.95), m.glass);
  bezel.rotation.x = Math.PI / 2;
  bezel.position.set(0, -0.002, (d * 0.98) / 2);
  lid.add(bezel);
  const scr = screenContent(THREE, m, w * 0.9 * screenRatio, d * 0.82 * screenRatio);
  scr.rotation.x = Math.PI / 2;
  scr.rotation.z = Math.PI;
  scr.position.set(0, -0.004, (d * 0.98) / 2 + 0.02);
  lid.add(scr);
  const logo = new THREE.Mesh(new THREE.CircleGeometry(0.16, 32), m.amber);
  logo.rotation.x = -Math.PI / 2;
  logo.position.set(0, lidT + 0.002, (d * 0.98) / 2);
  lid.add(logo);
  root.add(lid);

  root.userData.lid = lid;
  root.userData.setOpen = (k) => { lid.rotation.x = -k * 1.86; };
  root.userData.setOpen(1);
  root.position.y = -0.75;
  root.position.z = 0.25;
  return root;
}

function slate(THREE, m, { w, h, t = 0.07, r = 0.16, bezel = 0.09, cameraBump = true }) {
  const root = new THREE.Group();
  root.add(new THREE.Mesh(panel(THREE, w, h, t, r), m.body));
  const glass = new THREE.Mesh(panel(THREE, w - 0.02, h - 0.02, 0.004, r - 0.01), m.glass);
  glass.position.z = t / 2;
  root.add(glass);
  const scr = screenContent(THREE, m, w - bezel * 2, h - bezel * 2);
  scr.position.z = t / 2 + 0.004;
  if (w > h) scr.rotation.z = 0;
  root.add(scr);
  if (cameraBump) {
    const cam = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.03, 32), m.dark);
    cam.rotation.x = Math.PI / 2;
    cam.position.set(-w / 2 + 0.22, h / 2 - 0.22, -t / 2 - 0.012);
    root.add(cam);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.05, 24), m.lens);
    lens.position.set(-w / 2 + 0.22, h / 2 - 0.22, -t / 2 - 0.028);
    lens.rotation.y = Math.PI;
    root.add(lens);
  }
  const front = new THREE.Mesh(new THREE.CircleGeometry(0.018, 16), m.lens);
  front.position.set(w > h ? 0 : 0, h / 2 - bezel / 2, t / 2 + 0.005);
  root.add(front);
  return root;
}

function pencil(THREE, m) {
  const root = new THREE.Group();
  const len = 2.8;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, len, 6, 1), m.body);
  root.add(body);
  const flat = new THREE.Mesh(new THREE.BoxGeometry(0.06, len * 0.9, 0.01), new THREE.MeshStandardMaterial({ color: m.body.color.clone().multiplyScalar(0.92), roughness: 0.4 }));
  flat.position.x = 0.065;
  root.add(flat);
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.012, 0.32, 6), m.body);
  cone.position.y = -len / 2 - 0.16;
  root.add(cone);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 12), m.dark);
  tip.position.y = -len / 2 - 0.32;
  root.add(tip);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.077, 0.077, 0.03, 6), m.amber);
  band.position.y = len / 2 - 0.25;
  root.add(band);
  root.rotation.z = Math.PI / 2.6;
  return root;
}

function charger(THREE, m) {
  const root = new THREE.Group();
  const s = 0.9;
  const cube = new THREE.Mesh(panel(THREE, s, s, s * 1.15, 0.16), m.body);
  root.add(cube);
  for (const y of [0.16, -0.16]) {
    const port = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.08), m.dark);
    port.position.set(0, y, (s * 1.15) / 2 + 0.003);
    root.add(port);
  }
  const led = new THREE.Mesh(new THREE.CircleGeometry(0.025, 16), m.teal);
  led.position.set(0.3, 0.33, (s * 1.15) / 2 + 0.003);
  root.add(led);
  for (const x of [-0.16, 0.16]) {
    const prong = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 16), new THREE.MeshStandardMaterial({ color: '#c9ccd2', metalness: 0.9, roughness: 0.25 }));
    prong.rotation.x = Math.PI / 2;
    prong.position.set(x, 0, -(s * 1.15) / 2 - 0.22);
    root.add(prong);
  }
  root.rotation.y = 0.5;
  return root;
}

function hub(THREE, m) {
  const root = new THREE.Group();
  const box = new THREE.Mesh(panel(THREE, 2.0, 0.62, 0.2, 0.12), m.body);
  box.rotation.x = -Math.PI / 2;
  root.add(box);
  const ports = [[-0.62, 0.34, 0.1], [-0.2, 0.28, 0.12], [0.2, 0.28, 0.12], [0.6, 0.2, 0.06]];
  for (const [x, pw, ph] of ports) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), m.dark);
    p.position.set(x, 0, 0.312);
    root.add(p);
  }
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.0, 0, 0), new THREE.Vector3(-1.6, 0, -0.1), new THREE.Vector3(-1.9, 0, -0.7), new THREE.Vector3(-1.5, 0, -1.2),
  ]);
  const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.05, 12, false), m.body);
  root.add(cable);
  const plug = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.4), m.body);
  plug.position.set(-1.35, 0, -1.35);
  plug.rotation.y = -0.6;
  root.add(plug);
  root.position.x = 0.4;
  root.position.z = 0.3;
  return root;
}

function mouse(THREE, m) {
  const root = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), m.body);
  shell.scale.set(0.62, 0.36, 1.0);
  root.add(shell);
  const bottom = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.02, 48), m.dark);
  bottom.scale.set(1, 1, 1.6);
  bottom.position.y = -0.01;
  root.add(bottom);
  shell.position.y = 0;
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.07, 24), new THREE.MeshStandardMaterial({ color: '#9aa0a8', metalness: 0.8, roughness: 0.3 }));
  wheel.rotation.z = Math.PI / 2;
  wheel.position.set(0, 0.34, -0.45);
  root.add(wheel);
  const split = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.02, 0.5), m.dark);
  split.position.set(0, 0.35, -0.68);
  root.add(split);
  const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 16), m.amber);
  thumb.scale.set(0.3, 0.4, 1);
  thumb.position.set(-0.6, 0.05, 0.05);
  root.add(thumb);
  root.position.y = -0.1;
  root.rotation.y = 0.6;
  return root;
}

function bag(THREE, m) {
  const root = new THREE.Group();
  const body = new THREE.Mesh(panel(THREE, 2.8, 2.0, 0.4, 0.2), m.body);
  root.add(body);
  const flap = new THREE.Mesh(panel(THREE, 2.7, 1.0, 0.05, 0.18), new THREE.MeshStandardMaterial({ color: m.body.color.clone().multiplyScalar(0.8), roughness: 0.8 }));
  flap.position.set(0, 0.45, 0.22);
  root.add(flap);
  const clip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.04), m.amber);
  clip.position.set(0, 0.0, 0.26);
  root.add(clip);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.05, 12, 40, Math.PI), m.dark);
  handle.position.set(0, 1.0, 0);
  root.add(handle);
  body.material.roughness = 0.85;
  body.material.metalness = 0;
  return root;
}

function folio(THREE, m) {
  const root = slate(THREE, m, { w: 1.6, h: 2.3, t: 0.06, r: 0.16, cameraBump: false });
  const cover = new THREE.Mesh(panel(THREE, 1.62, 2.32, 0.03, 0.17), new THREE.MeshStandardMaterial({ color: m.body.color, roughness: 0.75, metalness: 0 }));
  cover.position.z = -0.05;
  root.add(cover);
  for (const x of [-0.27, 0.27]) {
    const fold = new THREE.Mesh(new THREE.BoxGeometry(0.012, 2.3, 0.01), m.dark);
    fold.position.set(x, 0, -0.067);
    root.add(fold);
  }
  root.rotation.y = -0.35;
  return root;
}

/**
 * Construit le modèle 3D d'un produit.
 * @param THREE la bibliothèque three
 * @param kind  laptop | tablet | ipad | pencil | keyboard | charger | hub | mouse | bag | folio
 * @param color couleur du boîtier (#rrggbb)
 */
export function buildModel(THREE, kind, color) {
  const m = materials(THREE, color || DEFAULT_COLORS[kind] || '#a7abb3');
  let obj;
  switch (kind) {
    case 'tablet': obj = slate(THREE, m, { w: 2.5, h: 1.65, t: 0.07, r: 0.14, bezel: 0.08 }); break;
    case 'ipad': obj = slate(THREE, m, { w: 1.65, h: 2.35, t: 0.06, r: 0.18, bezel: 0.08 }); break;
    case 'pencil': obj = pencil(THREE, m); break;
    case 'keyboard': obj = laptop(THREE, m, { w: 2.5, d: 1.75, t: 0.07, lidT: 0.06 }); break;
    case 'charger': obj = charger(THREE, m); break;
    case 'hub': obj = hub(THREE, m); break;
    case 'mouse': obj = mouse(THREE, m); break;
    case 'bag': obj = bag(THREE, m); break;
    case 'folio': obj = folio(THREE, m); break;
    default: obj = laptop(THREE, m);
  }
  const wrap = new THREE.Group();
  wrap.add(obj);
  wrap.userData.kind = kind;
  wrap.userData.setOpen = obj.userData.setOpen || null;
  return wrap;
}

/** Éclairage commun : lumière ambiante, principale et contre-jour ambré. */
export function addLights(THREE, scene) {
  scene.add(new THREE.HemisphereLight('#ffffff', '#3a4660', 1.6));
  const key = new THREE.DirectionalLight('#ffffff', 2.2);
  key.position.set(3, 5, 4);
  scene.add(key);
  const rim = new THREE.DirectionalLight('#ffd27a', 1.2);
  rim.position.set(-4, 2, -3);
  scene.add(rim);
  const fill = new THREE.DirectionalLight('#9cc2ff', 0.6);
  fill.position.set(-3, -1, 4);
  scene.add(fill);
}

/** Ombre douce au sol, sans calcul d'ombres (plus léger sur mobile). */
export function addFloor(THREE, scene, y = -0.8, radius = 2.4) {
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 48),
    new THREE.MeshBasicMaterial({ color: '#0b1730', transparent: true, opacity: 0.16, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = y;
  shadow.scale.set(1, 0.55, 1);
  scene.add(shadow);
  return shadow;
}
