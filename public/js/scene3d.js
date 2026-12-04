// 3D server room for the mission hub (three.js).
// Three racks = three puzzles. Red pulsing = compromised, green = restored.
// The central core turns from red to green when the whole mission is solved.
import * as THREE from 'three';

export function createScene(container, { onPick, labels }) {
  const canvasProbe = document.createElement('canvas');
  if (!(canvasProbe.getContext('webgl2') || canvasProbe.getContext('webgl'))) return null;

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  container.prepend(renderer.domElement);
  renderer.domElement.setAttribute('aria-hidden', 'true');

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0a0c0e, 10, 26);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.set(0, 4.2, 10.5);
  camera.lookAt(0, 1.2, 0);

  scene.add(new THREE.AmbientLight(0x6688aa, 0.35));
  const key = new THREE.DirectionalLight(0xffffff, 0.6);
  key.position.set(4, 8, 6);
  scene.add(key);

  // floor grid
  const grid = new THREE.GridHelper(30, 30, 0x3b4750, 0x1a2126);
  scene.add(grid);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: 0x0a0c0e, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.01;
  scene.add(floor);

  const RED = new THREE.Color(0xd45565);
  const GREEN = new THREE.Color(0x5fae84);
  const GREY = new THREE.Color(0x3b4750);

  // racks
  const racks = [];
  const positions = [-3.6, 0, 3.6];
  positions.forEach((x, i) => {
    const g = new THREE.Group();
    g.position.set(x, 0, i === 1 ? -1.2 : 0);
    g.rotation.y = x === 0 ? 0 : -Math.sign(x) * 0.35;
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.6, 3.2, 1.2), new THREE.MeshStandardMaterial({ color: 0x141a1e, metalness: 0.6, roughness: 0.4 }));
    body.position.y = 1.6;
    g.add(body);
    const leds = [];
    for (let k = 0; k < 9; k++) {
      const m = new THREE.MeshBasicMaterial({ color: GREY.clone() });
      const led = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.02), m);
      led.position.set(0, 0.45 + k * 0.3, 0.61);
      g.add(led); leds.push(led);
    }
    const light = new THREE.PointLight(GREY.getHex(), 2.2, 6);
    light.position.set(0, 2, 1.4);
    g.add(light);
    // label sprite
    const sprite = makeLabel(labels[i]);
    sprite.position.set(0, 3.75, 0);
    g.add(sprite);
    body.userData.index = i;
    scene.add(g);
    racks.push({ group: g, body, leds, light, state: 'locked', phase: Math.random() * 6 });
  });

  // central core
  const coreMat = new THREE.MeshStandardMaterial({ color: 0x220a0e, emissive: RED.clone(), emissiveIntensity: 0.8, flatShading: true, roughness: 0.3 });
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 0), coreMat);
  core.position.set(0, 1.0, 2.2);
  scene.add(core);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.02, 8, 64), new THREE.MeshBasicMaterial({ color: RED.clone() }));
  ring.position.copy(core.position); ring.rotation.x = Math.PI / 2;
  scene.add(ring);
  let coreDone = false;

  // data particles flying from racks to the core once restored
  const pCount = 160;
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(pCount * 3);
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({ color: GREEN, size: 0.06, transparent: true, opacity: 0 });
  const particles = new THREE.Points(pGeo, pMat);
  scene.add(particles);
  const seeds = Array.from({ length: pCount }, () => ({ r: Math.floor(Math.random() * 3), t: Math.random() }));

  // picking
  const ray = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  let hovered = -1;
  const tip = container.querySelector('.scene-label');
  function pick(ev) {
    const r = renderer.domElement.getBoundingClientRect();
    mouse.x = ((ev.clientX - r.left) / r.width) * 2 - 1;
    mouse.y = -((ev.clientY - r.top) / r.height) * 2 + 1;
    ray.setFromCamera(mouse, camera);
    const hit = ray.intersectObjects(racks.map((k) => k.body))[0];
    return hit ? hit.object.userData.index : -1;
  }
  const onMove = (ev) => {
    hovered = pick(ev);
    renderer.domElement.style.cursor = hovered >= 0 && racks[hovered].state !== 'locked' ? 'pointer' : 'default';
    if (tip) {
      if (hovered >= 0) {
        const r = container.getBoundingClientRect();
        tip.style.left = `${ev.clientX - r.left}px`; tip.style.top = `${ev.clientY - r.top - 12}px`;
        tip.textContent = `${labels[hovered]} — ${({ locked: 'verrouillé', open: 'compromis', done: 'restauré' })[racks[hovered].state]}`;
        tip.style.opacity = 1;
      } else tip.style.opacity = 0;
    }
  };
  const onClick = (ev) => { const i = pick(ev); if (i >= 0) onPick(i); };
  renderer.domElement.addEventListener('pointermove', onMove);
  renderer.domElement.addEventListener('click', onClick);

  // resize
  const ro = new ResizeObserver(() => {
    const w = container.clientWidth, hgt = container.clientHeight;
    renderer.setSize(w, hgt, false);
    camera.aspect = w / hgt;
    camera.fov = w < 600 ? 60 : 45;
    camera.updateProjectionMatrix();
  });
  ro.observe(container);

  // loop
  const clock = new THREE.Clock();
  let raf = 0;
  function frame() {
    const t = clock.getElapsedTime();
    racks.forEach((k, i) => {
      const base = k.state === 'done' ? GREEN : k.state === 'open' ? RED : GREY;
      const pulse = k.state === 'open' && !reduce ? 0.55 + 0.45 * Math.sin(t * 3 + k.phase) : 1;
      k.leds.forEach((led, j) => {
        const flicker = k.state === 'done' && !reduce ? (Math.sin(t * 8 + j * 1.7 + i) > -0.3 ? 1 : 0.35) : pulse;
        led.material.color.copy(base).multiplyScalar(flicker);
      });
      k.light.color.copy(base);
      k.light.intensity = (k.state === 'locked' ? 0.8 : 2.4) * pulse * (hovered === i ? 1.6 : 1);
      k.group.position.y = hovered === i && k.state !== 'locked' ? 0.08 : 0;
    });
    if (!reduce) {
      core.rotation.y = t * (coreDone ? 1.2 : 0.4);
      core.rotation.x = t * 0.3;
      ring.rotation.z = t * 0.6;
      ring.scale.setScalar(1 + 0.05 * Math.sin(t * 2));
      camera.position.x = Math.sin(t * 0.15) * 1.2;
      camera.lookAt(0, 1.2, 0);
    }
    coreMat.emissiveIntensity = coreDone ? 1.2 : 0.5 + 0.4 * Math.abs(Math.sin(t * 2));
    if (coreDone) {
      pMat.opacity = Math.min(1, pMat.opacity + 0.02);
      seeds.forEach((s, n) => {
        s.t = (s.t + (reduce ? 0 : 0.006)) % 1;
        const src = racks[s.r].group.position;
        const a = new THREE.Vector3(src.x, 2.2, src.z);
        const p = a.lerp(core.position, s.t);
        p.y += Math.sin(s.t * Math.PI) * 1.2;
        pPos[n * 3] = p.x; pPos[n * 3 + 1] = p.y; pPos[n * 3 + 2] = p.z;
      });
      pGeo.attributes.position.needsUpdate = true;
    }
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  frame();

  return {
    setStates(states) { states.forEach((s, i) => { racks[i].state = s; }); },
    setDone(done) {
      coreDone = done;
      coreMat.emissive.copy(done ? GREEN : RED);
      ring.material.color.copy(done ? GREEN : RED);
    },
    dispose() {
      cancelAnimationFrame(raf); ro.disconnect();
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('click', onClick);
      renderer.dispose(); renderer.domElement.remove();
    },
  };
}

function makeLabel(text) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(15,19,22,0.92)';
  ctx.strokeStyle = '#e6a23c'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(4, 4); ctx.lineTo(492, 4); ctx.lineTo(508, 20); ctx.lineTo(508, 92); ctx.lineTo(20, 92); ctx.lineTo(4, 76); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#e6ebe8';
  ctx.font = '600 40px "JetBrains Mono", monospace';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 50);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(2.2, 0.41, 1);
  return s;
}
