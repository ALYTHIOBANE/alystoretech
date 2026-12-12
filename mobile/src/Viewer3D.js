// Visionneuse 3D de l'application (expo-gl + three.js).
// Le modèle tourne seul ; on le fait pivoter au doigt. Les modèles viennent de models3d.js (partagé avec le site).
import { useEffect, useRef, useState } from 'react';
import { PanResponder, Pressable, Text, View } from 'react-native';
import { GLView } from 'expo-gl';
import * as THREE from 'three';
import { buildModel, modelKind, addLights, addFloor } from './models3d';
import { C } from './ui';

function makeRenderer(gl) {
  const w = gl.drawingBufferWidth;
  const h = gl.drawingBufferHeight;
  // three.js attend un <canvas> : on lui fournit un objet minimal adossé au contexte expo-gl.
  const canvas = gl.canvas && gl.canvas.addEventListener ? gl.canvas : {
    width: w, height: h, clientWidth: w, clientHeight: h, style: {},
    addEventListener: () => {}, removeEventListener: () => {}, getContext: () => gl,
  };
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true, alpha: true });
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0x000000, 0);
  return renderer;
}

/**
 * kind : produit (pour choisir le modèle) ou { hero: true } pour la scène d'accueil.
 */
export function Viewer3D({ product, hero = false, height = 280, style }) {
  const state = useRef({ yaw: 0, pitch: 0.15, auto: true, open: 1, openTarget: 1, dist: 6 });
  const [auto, setAuto] = useState(true);
  const [canOpen, setCanOpen] = useState(false);
  const [opened, setOpened] = useState(true);
  const raf = useRef(0);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) + Math.abs(g.dy) > 4,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      state.current.auto = false;
      state.current.start = { yaw: state.current.yaw, pitch: state.current.pitch };
      setAuto(false);
    },
    onPanResponderMove: (_e, g) => {
      const s = state.current;
      s.yaw = s.start.yaw + g.dx * 0.012;
      s.pitch = Math.max(-0.6, Math.min(1.2, s.start.pitch + g.dy * 0.008));
    },
  })).current;

  const onContextCreate = (gl) => {
    const renderer = makeRenderer(gl);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, gl.drawingBufferWidth / gl.drawingBufferHeight, 0.1, 100);
    addLights(THREE, scene);
    const s = state.current;
    const root = new THREE.Group();
    scene.add(root);

    let model = null;
    const items = [];
    if (hero) {
      const place = (k, color, pos, rot, scale) => {
        const m = buildModel(THREE, k, color);
        m.position.set(...pos);
        m.rotation.set(...rot);
        m.scale.setScalar(scale);
        m.userData.base = pos[1];
        root.add(m);
        items.push(m);
      };
      place('laptop', '#c9ccd2', [0, -0.3, 0], [0.12, -0.35, 0], 1);
      place('ipad', '#6d8fc9', [2.2, 0.6, 0.6], [0.05, -0.55, 0.06], 0.7);
      place('tablet', '#3a3b3f', [-2.3, 0.45, 0.3], [0.08, 0.55, -0.05], 0.62);
      addFloor(THREE, scene, -1.6, 3.6);
      s.dist = 9;
      s.pitch = 0.12;
    } else {
      const kind = modelKind(product);
      model = buildModel(THREE, kind, product?.modelColor);
      root.add(model);
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      model.position.sub(box.getCenter(new THREE.Vector3()));
      addFloor(THREE, scene, -size.y / 2 - 0.03, Math.max(size.x, size.z) * 0.62);
      s.dist = (size.length() / 2 / Math.sin(THREE.MathUtils.degToRad(17.5))) * 1.15;
      s.pitch = kind === 'laptop' || kind === 'keyboard' ? 0.45 : 0.18;
      s.yaw = 0.5;
      if (model.userData.setOpen) {
        s.open = 0;
        model.userData.setOpen(0);
        setCanOpen(true);
      }
    }

    const t0 = Date.now();
    const frame = () => {
      raf.current = requestAnimationFrame(frame);
      const t = (Date.now() - t0) / 1000;
      if (s.auto) s.yaw += hero ? 0.003 : 0.008;
      if (model?.userData.setOpen && s.open !== s.openTarget) {
        s.open += Math.sign(s.openTarget - s.open) * 0.03;
        if (Math.abs(s.open - s.openTarget) < 0.03) s.open = s.openTarget;
        model.userData.setOpen(s.open);
      }
      if (hero) {
        items.forEach((m, i) => { m.position.y = m.userData.base + Math.sin(t * 1.1 + i * 1.3) * 0.08; });
        root.rotation.y = Math.sin(s.yaw) * 0.35;
        camera.position.set(0, 1.3, s.dist);
        camera.lookAt(0, 0.1, 0);
      } else {
        camera.position.set(
          Math.sin(s.yaw) * Math.cos(s.pitch) * s.dist,
          Math.sin(s.pitch) * s.dist,
          Math.cos(s.yaw) * Math.cos(s.pitch) * s.dist,
        );
        camera.lookAt(0, 0, 0);
      }
      renderer.render(scene, camera);
      if (gl.endFrameEXP) gl.endFrameEXP();
    };
    frame();
  };

  return (
    <View style={[{ height, borderRadius: 14, overflow: 'hidden', backgroundColor: hero ? 'transparent' : '#e9edf5' }, style]}>
      <View style={{ flex: 1 }} {...(hero ? {} : pan.panHandlers)}>
        <GLView style={{ flex: 1 }} onContextCreate={onContextCreate} />
      </View>
      {!hero && (
        <>
          <View style={{ position: 'absolute', left: 10, top: 10, flexDirection: 'row', gap: 6 }}>
            <Chip label={auto ? '⟳ Rotation auto' : '⟳ Rotation coupée'} onPress={() => { state.current.auto = !auto; setAuto(!auto); }} />
            {canOpen && (
              <Chip
                label={opened ? 'Fermer l’écran' : 'Ouvrir l’écran'}
                onPress={() => { state.current.openTarget = opened ? 0 : 1; setOpened(!opened); }}
              />
            )}
          </View>
          <Text style={{ position: 'absolute', bottom: 6, left: 0, right: 0, textAlign: 'center', fontSize: 11, color: C.muted }}>
            Faites glisser pour tourner l’appareil
          </Text>
        </>
      )}
    </View>
  );
}

function Chip({ label, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5,
        transform: [{ translateY: pressed ? 1 : 0 }],
        shadowColor: C.navy, shadowOpacity: 0.2, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 3,
      })}
    >
      <Text style={{ color: C.navy, fontWeight: '700', fontSize: 12 }}>{label}</Text>
    </Pressable>
  );
}
