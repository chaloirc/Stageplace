import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';

// ---------- Basis ----------
const stage = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x030407);
scene.fog = new THREE.Fog(0x030407, 25, 60);

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
camera.position.set(10, 9, 14);

const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(0, 1, 0);
orbit.maxPolarAngle = Math.PI * 0.495;
orbit.enableDamping = true;
// Linkermuisknop is voor selecteren en slepen, rechts draait de camera
orbit.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
orbit.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

const transform = new TransformControls(camera, renderer.domElement);
transform.setTranslationSnap(0.1);
transform.setSize(window.innerWidth <= 700 ? 0.9 : 1);
transform.addEventListener('dragging-changed', e => { orbit.enabled = !e.value; });
transform.addEventListener('objectChange', () => {
  if (selected) keepOnStage(selected);
  if (selected && selected.userData.kind === 'lamp') {
    const h = document.getElementById('pH');
    if (h) { h.value = selected.position.y; document.getElementById('vH').textContent = selected.position.y.toFixed(1) + ' m'; }
  }
});
scene.add(transform);

// Zaallicht: standaard uit, zodat alleen de lampen werken
const ambient = new THREE.AmbientLight(0xffffff, 0.0);
scene.add(ambient);
let houseOn = false;

// ---------- Vloer en zaal ----------
let floorW = 12, floorD = 10;
const roomGroup = new THREE.Group();
scene.add(roomGroup);

function buildRoom() {
  while (roomGroup.children.length) {
    const c = roomGroup.children.pop();
    if (c.geometry) c.geometry.dispose();
  }
  // Danskleed: zwart en licht reflecterend, zoals een echte dansvloer
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.55, metalness: 0.05 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(floorW, floorD), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  roomGroup.add(floor);

  // Raster van 1 meter
  const size = Math.max(floorW, floorD);
  const grid = new THREE.GridHelper(size, size, 0x2a3142, 0x1c2230);
  grid.position.y = 0.005;
  grid.material.transparent = true;
  grid.material.opacity = 0.5;
  roomGroup.add(grid);

  // Achterwand en zijwanden (zwart doek)
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x0a0b0f, roughness: 0.95 });
  const h = 6;
  const back = new THREE.Mesh(new THREE.PlaneGeometry(floorW, h), wallMat);
  back.position.set(0, h / 2, -floorD / 2);
  back.receiveShadow = true;
  roomGroup.add(back);
  const left = new THREE.Mesh(new THREE.PlaneGeometry(floorD, h), wallMat);
  left.rotation.y = Math.PI / 2;
  left.position.set(-floorW / 2, h / 2, 0);
  left.receiveShadow = true;
  roomGroup.add(left);
  const right = new THREE.Mesh(new THREE.PlaneGeometry(floorD, h), wallMat);
  right.rotation.y = -Math.PI / 2;
  right.position.set(floorW / 2, h / 2, 0);
  right.receiveShadow = true;
  roomGroup.add(right);

  // Voorrand van het speelvlak
  const edge = new THREE.Mesh(
    new THREE.BoxGeometry(floorW, 0.02, 0.06),
    new THREE.MeshBasicMaterial({ color: 0xffb347 })
  );
  edge.position.set(0, 0.01, floorD / 2);
  roomGroup.add(edge);
}
buildRoom();

// ---------- Items ----------
const items = [];
const cues = [];
let selected = null;
let idCounter = 1;
let nextCueId = 1;
let cuePlaybackToken = 0;
let isPlayingCues = false;
const MAX_LAMPS = 10; // elke lamp met schaduw kost een textuur op de videokaart

function makeDancer() {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xc9a58a, roughness: 0.7 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0x222633, roughness: 0.8 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.7, 6, 14), cloth);
  body.position.y = 1.1;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 20, 16), skin);
  head.position.y = 1.78;
  const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.75, 4, 10), cloth);
  legL.position.set(-0.1, 0.45, 0);
  const legR = legL.clone(); legR.position.x = 0.1;
  const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.6, 4, 10), skin);
  armL.position.set(-0.3, 1.2, 0); armL.rotation.z = 0.12;
  const armR = armL.clone(); armR.position.x = 0.3; armR.rotation.z = -0.12;
  [body, head, legL, legR, armL, armR].forEach(m => { m.castShadow = true; m.receiveShadow = true; g.add(m); });
  g.userData = { kind: 'dancer', label: 'Danser' };
  return g;
}

function simpleItem(geo, color, y, kind, label, extra = {}) {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra });
  const m = new THREE.Mesh(geo, mat);
  m.position.y = y; m.castShadow = true; m.receiveShadow = true;
  const g = new THREE.Group(); g.add(m);
  g.userData = { kind, label };
  return g;
}
const makeBox = () => simpleItem(new THREE.BoxGeometry(1, 1, 1), 0x8a8f9c, 0.5, 'box', 'Kubus');
const makePlatform = () => simpleItem(new THREE.BoxGeometry(2, 0.4, 2), 0x20242e, 0.2, 'platform', 'Podium');
const makeScreen = () => simpleItem(new THREE.PlaneGeometry(3, 2), 0xf2f2f2, 1.5, 'screen', 'Scherm', { side: THREE.DoubleSide, roughness: 0.9 });
const makeCylinder = () => simpleItem(new THREE.CylinderGeometry(0.3, 0.3, 2.2, 32), 0x9aa0ad, 1.1, 'cylinder', 'Zuil', { roughness: 0.4, metalness: 0.2 });

function keepOnStage(g) {
  if (g.userData.kind === 'lamp') return;
  g.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(g);
  if (bounds.min.y < 0) g.position.y -= bounds.min.y;
  if (bounds.max.z > floorD / 2) g.position.z -= bounds.max.z - floorD / 2;
}

function setItemOpacity(g, opacity) {
  const value = THREE.MathUtils.clamp(opacity, 0, 1);
  g.userData.cueOpacity = value;
  g.visible = value > 0.001;
  const applyTo = root => root.traverse(object => {
    if (!object.isMesh) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach(material => {
      if (!material) return;
      if (material.userData.cueBaseOpacity === undefined) {
        material.userData.cueBaseOpacity = material.opacity;
        material.userData.cueBaseTransparent = material.transparent;
        material.userData.cueBaseDepthWrite = material.depthWrite;
      }
      material.opacity = material.userData.cueBaseOpacity * value;
      material.transparent = material.userData.cueBaseTransparent || value < 0.999;
      material.depthWrite = value < 0.999 ? false : material.userData.cueBaseDepthWrite;
    });
  });
  applyTo(g);
  if (g.userData.stand) {
    g.userData.stand.visible = value > 0.001;
    applyTo(g.userData.stand);
  }
  if (g.userData.kind === 'lamp') applyLamp(g);
}

// ---------- Lampen ----------
// Elk lamptype heeft eigen standaardwaarden die kloppen met de praktijk:
// profielspot = scherpe rand en smalle bundel, wash = brede, zachte bundel.
const LAMP_TYPES = {
  profile:    { label: 'Profielspot', angle: 19, penumbra: 0.08, intensity: 200, color: '#ffffff', mount: 'bar',   hard: true },
  fresnel:    { label: 'Fresnel',     angle: 35, penumbra: 0.65, intensity: 150, color: '#ffe2b8', mount: 'bar',   hard: false },
  par:        { label: 'PAR',         angle: 24, penumbra: 0.30, intensity: 160, color: '#ffd9a0', mount: 'bar',   hard: false },
  wash:       { label: 'Wash',        angle: 60, penumbra: 1.00, intensity: 110, color: '#b8d4ff', mount: 'bar',   hard: false },
  sidetower:  { label: 'Zijlicht',    angle: 28, penumbra: 0.35, intensity: 170, color: '#ffffff', mount: 'tower', hard: false },
  floorlight: { label: 'Vloerlamp',   angle: 40, penumbra: 0.50, intensity: 100, color: '#ffffff', mount: 'floor', hard: false }
};

function makeStand() {
  const mat = new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.4, metalness: 0.6 });
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1, 10), mat);
  pole.castShadow = true;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.05, 20), mat);
  base.position.y = 0.025;
  g.add(pole, base);
  g.userData.pole = pole;
  return g;
}

function makeLamp(type) {
  const t = LAMP_TYPES[type];
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.4, metalness: 0.6 });

  const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 0.35, 16), bodyMat);
  housing.rotation.x = Math.PI / 2;
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.13, 20),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(t.color) }));
  lens.position.z = 0.18; // de lamp kijkt langs zijn +z as
  g.add(housing, lens);

  if (t.mount === 'floor') {
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 20), bodyMat);
    foot.position.y = -0.12;
    g.add(foot);
  }

  // Het echte licht: SpotLight met fysisch kloppende afname met afstand
  const spot = new THREE.SpotLight(new THREE.Color(t.color), t.intensity, 40,
    THREE.MathUtils.degToRad(t.angle), t.penumbra, 2);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.bias = -0.0004;
  spot.shadow.radius = t.hard ? 1 : 6;
  spot.shadow.camera.near = 0.5;
  spot.shadow.camera.far = 40;
  g.add(spot);
  g.add(spot.target);
  spot.target.position.set(0, 0, 5);

  const cone = makeCone(spot);
  g.add(cone);

  g.userData = {
    kind: 'lamp', lampType: type, label: t.label, lens, spot, cone,
    params: { intensity: t.intensity, angle: t.angle, penumbra: t.penumbra, color: t.color, on: true }
  };
  if (t.mount === 'tower') g.userData.stand = makeStand();
  return g;
}

function makeCone(spot) {
  const geo = new THREE.ConeGeometry(1, 1, 32, 1, true);
  geo.translate(0, -0.5, 0);
  geo.rotateX(-Math.PI / 2); // punt bij de lamp, opening naar +z
  const mat = new THREE.MeshBasicMaterial({
    color: spot.color, transparent: true, opacity: 0.045,
    depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending
  });
  const cone = new THREE.Mesh(geo, mat);
  cone.userData.isCone = true;
  return cone;
}

function updateCone(g) {
  const u = g.userData;
  const len = Math.min(u.spot.target.position.length(), 14);
  const radius = Math.tan(u.spot.angle) * len;
  u.cone.scale.set(radius, radius, len);
  u.cone.material.color.copy(u.spot.color);
  u.cone.material.opacity = 0.045 * (u.cueOpacity ?? 1);
  u.cone.visible = u.params.on && (u.cueOpacity ?? 1) > 0.001;
}

function updateStand(g) {
  const s = g.userData.stand;
  if (!s) return;
  const h = Math.max(g.position.y - 0.05, 0.1);
  s.position.set(g.position.x, 0, g.position.z);
  s.userData.pole.scale.y = h;
  s.userData.pole.position.y = h / 2;
}

function lampCount() { return items.filter(g => g.visible && g.userData.kind === 'lamp').length; }

function notify(msg) {
  const b = document.getElementById('propsBody');
  b.className = 'hint';
  b.textContent = msg;
}

// ---------- Toevoegen, selecteren, verwijderen ----------
function addItem(kind, pos, options = {}) {
  let g;
  if (kind === 'dancer') g = makeDancer();
  else if (kind === 'box') g = makeBox();
  else if (kind === 'platform') g = makePlatform();
  else if (kind === 'screen') g = makeScreen();
  else if (kind === 'cylinder') g = makeCylinder();
  else if (LAMP_TYPES[kind]) {
    if (lampCount() >= MAX_LAMPS && !options.allowOverLimit) { notify('Maximaal ' + MAX_LAMPS + ' lampen. Verwijder eerst een lamp.'); return null; }
    g = makeLamp(kind);
  } else return null;

  g.userData.id = idCounter++;
  const isLamp = g.userData.kind === 'lamp';
  if (pos) g.position.copy(pos);
  else if (isLamp) {
    const t = LAMP_TYPES[kind];
    if (t.mount === 'tower') g.position.set(-floorW / 2 - 0.5, 3.2, 0);
    else if (t.mount === 'floor') g.position.set(0, 0.15, floorD / 2 - 1);
    else g.position.set((Math.random() - 0.5) * 4, 5, -1 + (Math.random() - 0.5) * 2);
    aimLamp(g, new THREE.Vector3(0, 0.9, 0));
  } else {
    g.position.set((Math.random() - 0.5) * 3, 0, (Math.random() - 0.5) * 3);
  }
  scene.add(g);
  if (g.userData.stand) scene.add(g.userData.stand);
  items.push(g);
  keepOnStage(g);
  if (isLamp) applyLamp(g);
  if (!options.quiet) select(g);
  return g;
}

function aimLamp(g, point) {
  g.lookAt(point); // een groep kijkt met +z naar het punt
  g.userData.spot.target.position.set(0, 0, Math.max(point.distanceTo(g.position), 1));
}

function select(g) {
  selected = g;
  if (g) transform.attach(g); else transform.detach();
  if (g && window.innerWidth <= 700) {
    leftPanel?.classList.remove('mobile-open');
  }
  renderProps();
}

function disposeItem(g) {
  scene.remove(g);
  if (g.userData.stand) scene.remove(g.userData.stand);
  if (g.userData.spot) g.userData.spot.dispose();
}

function removeSelected() {
  if (!selected || isPlayingCues) return;
  const g = selected;
  select(null);
  disposeItem(g);
  items.splice(items.indexOf(g), 1);
}

function duplicateSelected() {
  if (!selected || isPlayingCues) return;
  const u = selected.userData;
  const key = u.kind === 'lamp' ? u.lampType : u.kind;
  const p = selected.position.clone().add(new THREE.Vector3(0.8, 0, 0.8));
  const src = selected;
  const copy = addItem(key, p);
  if (!copy) return;
  copy.rotation.copy(src.rotation);
  copy.scale.copy(src.scale);
  keepOnStage(copy);
  if (u.kind === 'lamp') {
    Object.assign(copy.userData.params, u.params);
    copy.userData.spot.target.position.copy(u.spot.target.position);
    applyLamp(copy);
  }
}

function itemKey(g) {
  return g.userData.kind === 'lamp' ? g.userData.lampType : g.userData.kind;
}

function serializeItem(g, includeOpacity = true) {
  const state = {
    id: g.userData.id,
    key: itemKey(g),
    pos: g.position.toArray(),
    rot: [g.rotation.x, g.rotation.y, g.rotation.z],
    scale: g.scale.x,
    params: g.userData.params ? { ...g.userData.params } : null,
    dist: g.userData.spot ? g.userData.spot.target.position.z : null
  };
  if (includeOpacity) state.opacity = g.userData.cueOpacity ?? 1;
  return state;
}

function restoreItemState(g, state) {
  if (state.id !== undefined) {
    g.userData.id = Number(state.id);
    idCounter = Math.max(idCounter, g.userData.id + 1);
  }
  if (state.pos) g.position.fromArray(state.pos);
  if (state.rot) g.rotation.set(...state.rot);
  if (state.scale !== undefined) g.scale.setScalar(state.scale);
  if (state.params && g.userData.params) Object.assign(g.userData.params, state.params);
  if (state.dist !== null && state.dist !== undefined && g.userData.spot) {
    g.userData.spot.target.position.set(0, 0, state.dist);
  }
  keepOnStage(g);
  if (g.userData.kind === 'lamp') applyLamp(g);
  if (state.opacity !== undefined) setItemOpacity(g, state.opacity);
}

function captureCueItems() {
  return items
    .filter(g => (g.userData.cueOpacity ?? 1) > 0.001)
    .map(g => serializeItem(g, false));
}

function persistProjectForCues() {
  try {
    localStorage.setItem('lichtplan', serialize());
    return true;
  } catch (err) {
    notify('Cue aangepast, maar browseropslag is niet beschikbaar. Gebruik Opslaan om een bestand te bewaren.');
    return false;
  }
}

function renderCueList() {
  const list = document.getElementById('cueList');
  list.replaceChildren();
  if (!cues.length) {
    const empty = document.createElement('li');
    empty.className = 'hint';
    empty.textContent = 'Nog geen cues. Stel de scène in en voeg deze toe.';
    list.appendChild(empty);
    return;
  }

  cues.forEach((cue, index) => {
    const row = document.createElement('li');
    row.className = 'cue-item';
    row.dataset.cueId = cue.id;

    const name = document.createElement('input');
    name.type = 'text';
    name.maxLength = 60;
    name.value = cue.name;
    name.setAttribute('aria-label', `Naam cue ${index + 1}`);
    name.disabled = isPlayingCues;
    name.addEventListener('change', () => {
      cue.name = name.value.trim() || `Cue ${index + 1}`;
      name.value = cue.name;
      persistProjectForCues();
    });

    const duration = document.createElement('input');
    duration.type = 'number';
    duration.min = '0.1';
    duration.max = '120';
    duration.step = '0.1';
    duration.value = cue.duration;
    duration.title = 'Overgangsduur in seconden';
    duration.setAttribute('aria-label', `Overgangsduur cue ${index + 1} in seconden`);
    duration.disabled = isPlayingCues;
    duration.addEventListener('change', () => {
      const value = Number(duration.value);
      if (!Number.isFinite(value) || value < 0.1 || value > 120) {
        duration.value = cue.duration;
        notify('De overgangsduur moet tussen 0,1 en 120 seconden liggen.');
        return;
      }
      cue.duration = value;
      persistProjectForCues();
    });

    const controls = document.createElement('div');
    controls.className = 'cue-reorder';
    [
      { text: '↑', label: 'Cue omhoog', action: () => moveCue(index, -1), disabled: index === 0 || isPlayingCues },
      { text: '↓', label: 'Cue omlaag', action: () => moveCue(index, 1), disabled: index === cues.length - 1 || isPlayingCues },
      { text: 'Verwijder', label: 'Cue verwijderen', action: () => deleteCue(cue.id), disabled: isPlayingCues, className: 'cue-delete' }
    ].forEach(control => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = control.text;
      button.setAttribute('aria-label', control.label);
      button.disabled = control.disabled;
      if (control.className) button.classList.add(control.className);
      button.addEventListener('click', control.action);
      controls.appendChild(button);
    });

    row.append(name, duration, controls);
    list.appendChild(row);
  });
}

function moveCue(index, direction) {
  const target = index + direction;
  if (target < 0 || target >= cues.length || isPlayingCues) return;
  [cues[index], cues[target]] = [cues[target], cues[index]];
  renderCueList();
  persistProjectForCues();
}

function deleteCue(id) {
  if (isPlayingCues) return;
  const index = cues.findIndex(cue => cue.id === id);
  if (index < 0) return;
  cues.splice(index, 1);
  renderCueList();
  persistProjectForCues();
}

function addCue() {
  const duration = Number(document.getElementById('cueDuration').value);
  if (!Number.isFinite(duration) || duration < 0.1 || duration > 120) {
    notify('De overgangsduur moet tussen 0,1 en 120 seconden liggen.');
    return;
  }
  const nameInput = document.getElementById('cueName');
  const name = nameInput.value.trim() || `Cue ${cues.length + 1}`;
  cues.push({
    id: nextCueId++,
    name,
    duration,
    items: captureCueItems()
  });
  nameInput.value = '';
  renderCueList();
  persistProjectForCues();
}

function setCuePlaybackState(playing) {
  isPlayingCues = playing;
  document.getElementById('btnPlayCues').disabled = playing;
  document.getElementById('btnStopCues').disabled = !playing;
  document.getElementById('btnAddCue').disabled = playing;
  document.getElementById('cueName').disabled = playing;
  document.getElementById('cueDuration').disabled = playing;
  document.querySelectorAll('.toolbar button, .toolbar select')
    .forEach(control => { control.disabled = playing; });
  document.querySelectorAll('.panel.left .add, #btnDelete, #btnDuplicate, .panel.right input, .panel.right button')
    .forEach(control => { control.disabled = playing; });
  transform.enabled = !playing;
  if (playing) transform.detach();
  else if (selected) transform.attach(selected);
  renderCueList();
}

function ensureCueItemsExist() {
  const knownIds = new Set(items.map(g => g.userData.id));
  const firstStateById = new Map();
  cues.forEach(cue => cue.items.forEach(state => {
    if (!firstStateById.has(state.id)) firstStateById.set(state.id, state);
  }));
  firstStateById.forEach(state => {
    if (knownIds.has(state.id)) return;
    const g = addItem(state.key, new THREE.Vector3(...state.pos), { quiet: true, allowOverLimit: true });
    if (!g) throw new Error(`Cue-object kon niet worden aangemaakt: ${state.key}`);
    restoreItemState(g, state);
    setItemOpacity(g, 0);
    knownIds.add(state.id);
  });
}

function transitionToCue(cue, token) {
  const targets = new Map(cue.items.map(state => [state.id, state]));
  const starts = items.map(g => {
    const target = targets.get(g.userData.id);
    const endRotation = target?.rot
      ? new THREE.Quaternion().setFromEuler(new THREE.Euler(...target.rot))
      : g.quaternion.clone();
    const params = g.userData.params ? { ...g.userData.params } : null;
    const targetParams = target?.params ? { ...target.params } : params;
    const startColor = params ? new THREE.Color(params.color) : null;
    const endColor = targetParams ? new THREE.Color(targetParams.color) : null;
    return {
      g,
      target,
      position: g.position.clone(),
      rotation: g.quaternion.clone(),
      endRotation,
      scale: g.scale.x,
      opacity: g.userData.cueOpacity ?? 1,
      endOpacity: target ? 1 : 0,
      params,
      targetParams,
      startIntensity: params ? (params.on ? params.intensity : 0) : 0,
      endIntensity: targetParams ? (targetParams.on ? targetParams.intensity : 0) : 0,
      startColor,
      endColor,
      startDist: g.userData.spot ? g.userData.spot.target.position.z : 0,
      endDist: target?.dist ?? (g.userData.spot ? g.userData.spot.target.position.z : 0)
    };
  });
  const duration = cue.duration * 1000;

  return new Promise(resolve => {
    const startedAt = performance.now();
    const frame = now => {
      if (token !== cuePlaybackToken) {
        resolve();
        return;
      }
      const progress = duration === 0 ? 1 : Math.min((now - startedAt) / duration, 1);
      const eased = progress * progress * (3 - 2 * progress);
      starts.forEach(start => {
        const { g, target } = start;
        if (target?.pos) g.position.lerpVectors(start.position, new THREE.Vector3(...target.pos), eased);
        if (target?.rot) g.quaternion.slerpQuaternions(start.rotation, start.endRotation, eased);
        if (target?.scale !== undefined) g.scale.setScalar(THREE.MathUtils.lerp(start.scale, target.scale, eased));
        if (start.params && start.targetParams) {
          const p = g.userData.params;
          p.on = true;
          p.intensity = THREE.MathUtils.lerp(start.startIntensity, start.endIntensity, eased);
          p.angle = THREE.MathUtils.lerp(start.params.angle, start.targetParams.angle, eased);
          p.penumbra = THREE.MathUtils.lerp(start.params.penumbra, start.targetParams.penumbra, eased);
          p.color = `#${start.startColor.clone().lerp(start.endColor, eased).getHexString()}`;
          if (g.userData.spot) g.userData.spot.target.position.z = THREE.MathUtils.lerp(start.startDist, start.endDist, eased);
          applyLamp(g);
        }
        setItemOpacity(g, THREE.MathUtils.lerp(start.opacity, start.endOpacity, eased));
        keepOnStage(g);
      });
      if (progress < 1) {
        requestAnimationFrame(frame);
        return;
      }
      starts.forEach(start => {
        if (start.target?.params && start.g.userData.params) {
          Object.assign(start.g.userData.params, start.target.params);
          applyLamp(start.g);
        }
        setItemOpacity(start.g, start.endOpacity);
        if (start.target) keepOnStage(start.g);
      });
      resolve();
    };
    requestAnimationFrame(frame);
  });
}

async function playCueSequence() {
  if (isPlayingCues) return;
  if (!cues.length) {
    notify('Voeg eerst minstens één cue toe.');
    return;
  }
  const token = ++cuePlaybackToken;
  try {
    ensureCueItemsExist();
    setCuePlaybackState(true);
    for (let index = 0; index < cues.length; index++) {
      if (token !== cuePlaybackToken) break;
      document.getElementById('cueStatus').textContent = `Cue ${index + 1}/${cues.length}: ${cues[index].name}`;
      await transitionToCue(cues[index], token);
    }
    if (token === cuePlaybackToken) {
      setCuePlaybackState(false);
      document.getElementById('cueStatus').textContent = 'Afspeellijst voltooid.';
    }
  } catch (err) {
    if (token === cuePlaybackToken) setCuePlaybackState(false);
    notify(`Cue afspelen mislukt: ${err.message}`);
  }
}

function stopCueSequence() {
  if (!isPlayingCues) return;
  cuePlaybackToken++;
  setCuePlaybackState(false);
  document.getElementById('cueStatus').textContent = 'Afspelen gestopt.';
}

// ---------- Eigenschappen ----------
const SWATCHES = [
  ['Warm wit', '#ffe2b8'], ['Neutraal wit', '#ffffff'], ['Koud wit', '#cfe3ff'],
  ['Amber', '#ff9a3c'], ['Rood', '#ff2d3d'], ['Magenta', '#ff3fb4'],
  ['Blauw', '#2d5bff'], ['Cyaan', '#27d9ff'], ['Groen', '#2dff7a'], ['Lavendel', '#9b7bff']
];

function applyLamp(g) {
  const u = g.userData, p = u.params;
  const opacity = u.cueOpacity ?? 1;
  u.spot.intensity = p.on ? p.intensity * opacity : 0;
  u.spot.angle = THREE.MathUtils.degToRad(p.angle);
  u.spot.penumbra = p.penumbra;
  u.spot.color.set(p.color);
  u.lens.material.opacity = opacity;
  u.lens.material.color.set(p.color).multiplyScalar(p.on ? 1 : 0.15);
  updateCone(g);
}

function renderProps() {
  const body = document.getElementById('propsBody');
  if (!selected) {
    body.className = 'hint';
    body.textContent = 'Klik een lamp, danser of object om het aan te passen.';
    return;
  }
  body.className = '';
  const u = selected.userData;
  let html = `<div class="row"><strong>${u.label}</strong></div>`;
  if (u.kind === 'lamp') {
    const p = u.params;
    html += `
      <div class="row"><label>Aan <input type="checkbox" id="pOn" ${p.on ? 'checked' : ''}></label></div>
      <div class="row"><label>Sterkte <span id="vInt">${p.intensity}</span></label>
        <input type="range" id="pInt" min="0" max="500" step="5" value="${p.intensity}"></div>
      <div class="row"><label>Bundelhoek <span id="vAng">${p.angle}°</span></label>
        <input type="range" id="pAng" min="5" max="75" step="1" value="${p.angle}"></div>
      <div class="row"><label>Zachtheid rand <span id="vPen">${Math.round(p.penumbra * 100)}%</span></label>
        <input type="range" id="pPen" min="0" max="1" step="0.01" value="${p.penumbra}"></div>
      <div class="row"><label>Kleur</label>
        <input type="color" id="pCol" value="${p.color}">
        <div class="swatches">${SWATCHES.map(s => `<div class="swatch" title="${s[0]}" data-c="${s[1]}" style="background:${s[1]}"></div>`).join('')}</div></div>
      <div class="row"><label>Hoogte <span id="vH">${selected.position.y.toFixed(1)} m</span></label>
        <input type="range" id="pH" min="0.1" max="7" step="0.1" value="${selected.position.y}"></div>
      <div class="row"><button id="btnAim">Richt op midden van de vloer</button></div>`;
  } else {
    const deg = Math.round(THREE.MathUtils.radToDeg(selected.rotation.y));
    html += `
      <div class="row"><label>Draaiing <span id="vRot">${deg}°</span></label>
        <input type="range" id="pRot" min="-180" max="180" step="5" value="${deg}"></div>
      <div class="row"><label>Schaal <span id="vSc">${selected.scale.x.toFixed(1)}x</span></label>
        <input type="range" id="pSc" min="0.5" max="3" step="0.1" value="${selected.scale.x}"></div>`;
  }
  body.innerHTML = html;
  bindProps();
}

function bindProps() {
  const u = selected.userData;
  const $ = id => document.getElementById(id);
  if (u.kind === 'lamp') {
    const p = u.params;
    $('pOn').onchange = e => { p.on = e.target.checked; applyLamp(selected); };
    $('pInt').oninput = e => { p.intensity = +e.target.value; $('vInt').textContent = p.intensity; applyLamp(selected); };
    $('pAng').oninput = e => { p.angle = +e.target.value; $('vAng').textContent = p.angle + '°'; applyLamp(selected); };
    $('pPen').oninput = e => { p.penumbra = +e.target.value; $('vPen').textContent = Math.round(p.penumbra * 100) + '%'; applyLamp(selected); };
    $('pCol').oninput = e => { p.color = e.target.value; applyLamp(selected); };
    document.querySelectorAll('.swatch').forEach(s => s.onclick = () => { p.color = s.dataset.c; $('pCol').value = p.color; applyLamp(selected); });
    $('pH').oninput = e => { selected.position.y = +e.target.value; $('vH').textContent = (+e.target.value).toFixed(1) + ' m'; };
    $('btnAim').onclick = () => { aimLamp(selected, new THREE.Vector3(0, 0.9, 0)); applyLamp(selected); };
  } else {
    $('pRot').oninput = e => { selected.rotation.y = THREE.MathUtils.degToRad(+e.target.value); keepOnStage(selected); $('vRot').textContent = e.target.value + '°'; };
    $('pSc').oninput = e => { selected.scale.setScalar(+e.target.value); keepOnStage(selected); $('vSc').textContent = (+e.target.value).toFixed(1) + 'x'; };
  }
}

// ---------- Selecteren met de muis ----------
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
let downPos = null;
renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());
renderer.domElement.addEventListener('pointerdown', e => {
  downPos = [e.clientX, e.clientY];
  renderer.domElement.setPointerCapture?.(e.pointerId);
});
renderer.domElement.addEventListener('pointercancel', () => { downPos = null; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!downPos) return;
  if (Math.hypot(e.clientX - downPos[0], e.clientY - downPos[1]) > 4) return;
  if (transform.dragging || transform.axis) return; // klik op de pijlen telt niet als selecteren
  const r = renderer.domElement.getBoundingClientRect();
  mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(mouse, camera);
  const meshes = [];
  items.forEach(g => {
    if (!g.visible) return;
    g.traverse(o => { if (o.isMesh && !o.userData.isCone) { o.userData.root = g; meshes.push(o); } });
  });
  const hit = raycaster.intersectObjects(meshes, false)[0];
  select(hit ? hit.object.userData.root : null);
});

// ---------- Knoppen ----------
document.querySelectorAll('.add').forEach(b => b.onclick = () => addItem(b.dataset.add));
document.getElementById('btnDelete').onclick = removeSelected;
document.getElementById('btnDuplicate').onclick = duplicateSelected;
document.getElementById('btnAddCue').onclick = addCue;
document.getElementById('btnPlayCues').onclick = playCueSequence;
document.getElementById('btnStopCues').onclick = stopCueSequence;
renderCueList();

const mobileMenu = document.getElementById('mobileMenu');
const topbar = document.querySelector('.topbar');
const leftPanel = document.querySelector('.panel.left');
const rightPanel = document.querySelector('.panel.right');

mobileMenu.onclick = () => topbar.classList.toggle('menu-open');
document.getElementById('mobileAdd').onclick = () => {
  leftPanel.classList.toggle('mobile-open');
  rightPanel.classList.remove('mobile-open');
};
document.getElementById('mobileCues').onclick = () => {
  leftPanel.classList.add('mobile-open');
  rightPanel.classList.remove('mobile-open');
  document.querySelector('.cue-group').scrollIntoView({ behavior: 'smooth', block: 'start' });
};
document.getElementById('mobileProps').onclick = () => {
  rightPanel.classList.toggle('mobile-open');
  leftPanel.classList.remove('mobile-open');
};
document.getElementById('mobileMove').onclick = () => {
  transform.setMode('translate');
  document.getElementById('mobileMove').classList.add('active');
  document.getElementById('mobileRotate').classList.remove('active');
};
document.getElementById('mobileRotate').onclick = () => {
  transform.setMode('rotate');
  document.getElementById('mobileRotate').classList.add('active');
  document.getElementById('mobileMove').classList.remove('active');
};

window.addEventListener('keydown', e => {
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (e.key === 'Delete' || e.key === 'Backspace') removeSelected();
  if (e.key === 'r' || e.key === 'R') transform.setMode(transform.mode === 'translate' ? 'rotate' : 'translate');
  if (e.key === 'Escape') select(null);
});

// ---------- Camera ----------
const viewBtns = { free: 'viewFree', top: 'viewTop', aud: 'viewAudience' };
function setView(v) {
  Object.values(viewBtns).forEach(id => document.getElementById(id).classList.remove('active'));
  document.getElementById(viewBtns[v]).classList.add('active');
  if (v === 'top') camera.position.set(0.01, Math.max(floorW, floorD) * 1.5, 0.01);
  if (v === 'aud') camera.position.set(0, 2.2, floorD / 2 + 7);
  if (v === 'free') camera.position.set(floorW * 0.8, floorW * 0.7, floorD * 1.2);
  orbit.target.set(0, v === 'aud' ? 1.2 : 0.5, 0);
  orbit.update();
}
document.getElementById('viewFree').onclick = () => setView('free');
document.getElementById('viewTop').onclick = () => setView('top');
document.getElementById('viewAudience').onclick = () => setView('aud');
document.querySelectorAll('.toolbar button').forEach(button => {
  button.addEventListener('click', () => topbar.classList.remove('menu-open'));
});

document.getElementById('btnHouse').onclick = e => {
  houseOn = !houseOn;
  ambient.intensity = houseOn ? 0.9 : 0;
  scene.background.set(houseOn ? 0x1a1d26 : 0x030407);
  e.target.classList.toggle('active', houseOn);
};

document.getElementById('floorSize').onchange = e => {
  const [w, d] = e.target.value.split('x').map(Number);
  floorW = w; floorD = d; buildRoom(); setView('free');
  items.forEach(keepOnStage);
};

// ---------- Opslaan en laden ----------
function serialize() {
  return JSON.stringify({
    floor: document.getElementById('floorSize').value,
    items: items.map(g => serializeItem(g)),
    cues: cues.map(cue => ({ ...cue, items: cue.items.map(state => ({ ...state })) }))
  });
}

document.getElementById('btnSave').onclick = () => {
  const json = serialize();
  try { localStorage.setItem('lichtplan', json); } catch (err) { /* opslaan in browser mislukt, het bestand blijft */ }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  a.download = 'lichtplan.json';
  a.click();
};

document.getElementById('btnLoad').onclick = () => {
  stopCueSequence();
  let raw = null;
  try { raw = localStorage.getItem('lichtplan'); } catch (err) { /* geen toegang */ }
  if (!raw) { notify('Geen opgeslagen lichtplan gevonden in deze browser.'); return; }
  const data = JSON.parse(raw);
  select(null);
  items.slice().forEach(disposeItem);
  items.length = 0;
  idCounter = 1;
  document.getElementById('floorSize').value = data.floor;
  const [w, d] = data.floor.split('x').map(Number);
  floorW = w; floorD = d; buildRoom();
  data.items.forEach(s => {
    const g = addItem(s.key, new THREE.Vector3(...s.pos));
    if (!g) return;
    restoreItemState(g, s);
  });
  cues.length = 0;
  nextCueId = 1;
  (Array.isArray(data.cues) ? data.cues : []).forEach(cue => {
    if (!Array.isArray(cue.items)) return;
    const id = Number(cue.id) || nextCueId;
    const duration = Number(cue.duration);
    cues.push({
      id,
      name: String(cue.name || `Cue ${cues.length + 1}`).slice(0, 60),
      duration: Number.isFinite(duration) ? THREE.MathUtils.clamp(duration, 0.1, 120) : 3,
      items: cue.items
    });
    nextCueId = Math.max(nextCueId, id + 1);
  });
  renderCueList();
  select(null);
};

// ---------- Startopstelling ----------
function startScene() {
  addItem('dancer', new THREE.Vector3(-1.2, 0, 0.5));
  addItem('dancer', new THREE.Vector3(1.0, 0, -0.5));
  addItem('platform', new THREE.Vector3(0, 0, -3));

  const spot = addItem('profile');
  spot.position.set(-2, 5.5, 2);
  aimLamp(spot, new THREE.Vector3(-1.2, 1, 0.5));
  applyLamp(spot);

  const wash = addItem('wash');
  wash.position.set(2, 5.5, 2);
  aimLamp(wash, new THREE.Vector3(1, 0.5, -0.5));
  applyLamp(wash);

  const tl = addItem('sidetower');
  tl.position.set(-floorW / 2 - 0.5, 3.2, 0.5);
  aimLamp(tl, new THREE.Vector3(0, 1.2, 0));
  tl.userData.params.color = '#2d5bff';
  applyLamp(tl);

  const tr = addItem('sidetower');
  tr.position.set(floorW / 2 + 0.5, 3.2, 0.5);
  aimLamp(tr, new THREE.Vector3(0, 1.2, 0));
  tr.userData.params.color = '#ff9a3c';
  applyLamp(tr);

  select(null);
}
startScene();

// ---------- Render ----------
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  transform.setSize(window.innerWidth <= 700 ? 0.9 : 1);
}
window.addEventListener('resize', resize);
resize();

function loop() {
  requestAnimationFrame(loop);
  orbit.update();
  items.forEach(g => {
    if (g.userData.kind === 'lamp') { updateCone(g); updateStand(g); }
  });
  renderer.render(scene, camera);
}
loop();
