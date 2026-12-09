import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { JellyPop } from './jelly.js';

// ---------- escena básica ----------
const TACTIL = matchMedia('(pointer: coarse)').matches; // celu o tablet: sin hover, se toca
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); // en Retina, 2× cuesta casi el doble y casi no se nota
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // las sombras se recalculan solo cuando algo se mueve
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0c0d12);

const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.01, 50);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.49;
controls.minDistance = 0.15;
controls.maxDistance = 6;

// ---------- utilidades ----------
const texLoader = new THREE.TextureLoader();
function textura(url) {
  const t = texLoader.load(url, () => pedirRender());
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const texPantalla = textura('./texturas/pantalla_puzzle.png');
const texPop = textura('./texturas/pop_puzzle.png');

// Coordenadas: la escena de SolidCraft está en mm con Z arriba.
// En three: x = X/1000, y = Z/1000, z = -Y/1000 (metros, Y arriba).
const mm = v => v / 1000;

// ---------- habitación del sótano (medidas de la escena original) ----------
const SALA = { x0: mm(-365), x1: mm(595), alto: mm(560), paredZ: mm(-80), fondo: mm(400) };
const ANCHO_SALA = SALA.x1 - SALA.x0, CENTRO_X = (SALA.x0 + SALA.x1) / 2;
const TUBO_Z = mm(200); // el tubo del techo, a mitad de camino entre la pared y el frente

function caja(w, h, d, color, x, y, z, extra = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra }));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  scene.add(m);
  return m;
}

let lamparaTubo = null; // el tubo fluorescente del techo (para el parpadeo)
function armarSala() {
  // Piso de baldosas (48 mm por baldosa, la textura trae 2×2)
  const texPiso = textura('./texturas/baldosa.png');
  texPiso.wrapS = texPiso.wrapT = THREE.RepeatWrapping;
  const fondoPiso = SALA.fondo - SALA.paredZ;
  // El piso sigue más allá del frente de la sala (y de los costados) para que, al mover la cámara,
  // no se vea dónde termina. Las baldosas conservan su tamaño.
  const PISO_EXTRA_FRENTE = 2.6, PISO_EXTRA_LADO = 1.2; // m
  const anchoPiso = ANCHO_SALA + 2 * PISO_EXTRA_LADO, largoPiso = fondoPiso + PISO_EXTRA_FRENTE;
  texPiso.repeat.set(anchoPiso / mm(96), largoPiso / mm(96));
  const piso = new THREE.Mesh(new THREE.PlaneGeometry(anchoPiso, largoPiso), new THREE.MeshStandardMaterial({ map: texPiso, roughness: 0.55 }));
  piso.rotation.x = -Math.PI / 2;
  piso.position.set(CENTRO_X, 0, SALA.paredZ + largoPiso / 2);
  piso.receiveShadow = true;
  scene.add(piso);

  // Pared del fondo con el hueco de la ventana (300 × 55 mm, X −250..50, Z 470..525)
  const colorPared = 0xefe9df;
  const forma = new THREE.Shape();
  forma.moveTo(SALA.x0, 0); forma.lineTo(SALA.x1, 0); forma.lineTo(SALA.x1, SALA.alto); forma.lineTo(SALA.x0, SALA.alto); forma.closePath();
  const hueco = new THREE.Path();
  hueco.moveTo(mm(-250), mm(470)); hueco.lineTo(mm(50), mm(470)); hueco.lineTo(mm(50), mm(525)); hueco.lineTo(mm(-250), mm(525)); hueco.closePath();
  forma.holes.push(hueco);
  const pared = new THREE.Mesh(new THREE.ExtrudeGeometry(forma, { depth: mm(8), bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: colorPared, roughness: 0.95 }));
  pared.position.z = SALA.paredZ - mm(8);
  pared.receiveShadow = true;
  scene.add(pared);

  // Paredes laterales: cierran el rincón
  for (const x of [SALA.x0, SALA.x1]) {
    const lado = new THREE.Mesh(new THREE.PlaneGeometry(fondoPiso, SALA.alto), new THREE.MeshStandardMaterial({ color: 0xe6dfd3, roughness: 0.95, side: THREE.DoubleSide }));
    lado.rotation.y = Math.PI / 2;
    lado.position.set(x, SALA.alto / 2, (SALA.paredZ + SALA.fondo) / 2);
    lado.receiveShadow = true;
    scene.add(lado);
  }

  // Zócalo
  caja(ANCHO_SALA, mm(14), mm(3), 0x7a5c44, CENTRO_X, mm(7), SALA.paredZ + mm(1.5));

  // Ventana: marco de aluminio con dos parantes, vidrio y alféizar
  const vx = mm(-100), vy = mm(497.5), vz = SALA.paredZ - mm(4);
  const alu = 0xc8ccd0, metal = { metalness: 0.7, roughness: 0.35 };
  caja(mm(300), mm(4), mm(4), alu, vx, mm(523), vz, metal);
  caja(mm(300), mm(4), mm(4), alu, vx, mm(472), vz, metal);
  for (const dx of [-148, 148, -49.1, 49.1]) caja(mm(dx === -148 || dx === 148 ? 4 : 3), mm(55), mm(4), alu, vx + mm(dx), vy, vz, metal);
  caja(mm(292), mm(47), mm(0.6), 0xbfe6ff, vx, vy, vz, { transparent: true, opacity: 0.25, roughness: 0.05 });
  caja(mm(306), mm(2), mm(6), 0xf4f2ee, vx, mm(469), SALA.paredZ + mm(3));
  // Afuera: cielo de noche detrás del vidrio
  const exterior = new THREE.Mesh(new THREE.PlaneGeometry(mm(360), mm(90)), new THREE.MeshBasicMaterial({ color: 0x0b1630 }));
  exterior.position.set(vx, vy, SALA.paredZ - mm(60));
  scene.add(exterior);

  // Techo con un tubo fluorescente
  const techo = new THREE.Mesh(new THREE.PlaneGeometry(ANCHO_SALA, fondoPiso), new THREE.MeshStandardMaterial({ color: 0xf3f1ec, roughness: 1 }));
  techo.rotation.x = Math.PI / 2;
  techo.position.set(CENTRO_X, SALA.alto, (SALA.paredZ + SALA.fondo) / 2);
  scene.add(techo);
  const tuboLuz = caja(mm(300), mm(6), mm(14), 0xffffff, CENTRO_X, SALA.alto - mm(3), TUBO_Z, { emissive: 0xf2f6ff, emissiveIntensity: 2.5 });
  tuboLuz.castShadow = false; // es la lámpara: no tiene que hacer sombra en la pared
  lamparaTubo = tuboLuz;

  // Enchufes en la pared baja (X −330 y 400)
  for (const ex of [-330, 400]) {
    caja(mm(16), mm(25), mm(1), 0xf7f7f5, mm(ex), mm(40), SALA.paredZ + mm(0.5));
    for (const ey of [33, 47]) caja(mm(8), mm(6), mm(0.6), 0xe4e4e0, mm(ex), mm(ey), SALA.paredZ + mm(1.2));
  }

  // Póster "GAME CORNER" (60 × 85 mm, X 240..300, Z 277.5..362.5)
  const poster = new THREE.Mesh(new THREE.PlaneGeometry(mm(60), mm(85)), new THREE.MeshStandardMaterial({ map: textura('./texturas/poster.png'), roughness: 0.6 }));
  poster.position.set(mm(270), mm(320), SALA.paredZ + mm(0.5));
  poster.receiveShadow = true;
  scene.add(poster);
}
armarSala();

// ---------- luces de noche: el tubo del techo es la única luz; por la ventana entra un poco de luna ----------
scene.add(new THREE.HemisphereLight(0x8090b0, 0x2a2622, 0.7)); // rebote general, frío y bajo
// La luz sale del tubo: una luz puntual en su lugar, con sombras (caen hacia abajo y hacia afuera del tubo)
const tubo = new THREE.PointLight(0xf2f6ff, 0.45, 0, 2); // blanco frío de fluorescente
tubo.position.set(CENTRO_X, SALA.alto - mm(14), TUBO_Z);
tubo.castShadow = true;
tubo.shadow.mapSize.set(TACTIL ? 1024 : 2048, TACTIL ? 1024 : 2048); // en el celu, sombras más livianas
tubo.shadow.bias = -0.002;
tubo.shadow.radius = 4;
Object.assign(tubo.shadow.camera, { near: 0.005, far: 2 });
scene.add(tubo);
// Luz de luna por la ventana: azulada y tenue
const luzVentana = new THREE.PointLight(0x6f8cff, 0.03, 0.6, 2);
luzVentana.position.set(mm(-100), mm(495), SALA.paredZ + mm(20));
scene.add(luzVentana);

// Las piezas vienen con su nombre de SolidCraft ("Pantalla", "Tapa tacho", ...).
// GLTFLoader cambia espacios por "_" y numera los repetidos ("Globo", "Globo_1").
const sanear = n => n.replace(/\s/g, '_');
const buscar = (root, nombre) => {
  const s = sanear(nombre), r = [];
  root.traverse(o => { if (o.isMesh && (o.name === s || o.name.replace(/_\d+$/, '') === s)) r.push(o); });
  return r;
};
const buscarPrefijo = (root, pref) => { const s = sanear(pref), r = []; root.traverse(o => { if (o.isMesh && o.name.startsWith(s)) r.push(o); }); return r; };

// Los GLB no traen UV: proyección frontal (x → u, z → v en coordenadas CAD)
function uvFrontal(mesh) {
  const g = mesh.geometry; g.computeBoundingBox();
  const { min, max } = g.boundingBox, p = g.attributes.position;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[2 * i] = (p.getX(i) - min.x) / (max.x - min.x);
    uv[2 * i + 1] = (p.getZ(i) - min.z) / (max.z - min.z);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

// Mueve el origen de una pieza a un punto (en mm CAD) para poder girarla sobre él
function pivotar(mesh, elegir) {
  const g = mesh.geometry = mesh.geometry.clone(); // la geometría puede estar compartida entre copias
  g.computeBoundingBox();
  const p = elegir(g.boundingBox);
  g.translate(-p.x, -p.y, -p.z);
  mesh.position.add(p);
  return mesh;
}
const centro = b => b.getCenter(new THREE.Vector3());

// Con el hover del arcade, el banquito se arrima un poco hacia el arcade (como alguien que se sienta).
const ARRIME = 0.01; // metros en la escena (10 mm del modelo)
let arrime = null;
function acercarBanquito(t) {
  if (!arrime) {
    const banquito = objetos.find(o => o.clave === 'banquito'), arcade = objetos.find(o => o.clave === 'arcade');
    if (!banquito || !arcade) return;
    const dir = arcade.grupo.position.clone().sub(banquito.grupo.position).setY(0).normalize();
    arrime = { banquito, dir };
  }
  // easing suave sobre t, para que arranque y frene despacio
  const e = t * t * (3 - 2 * t);
  arrime.banquito.contenido.position.copy(arrime.dir).multiplyScalar(ARRIME * e);
}

// Separa de una malla los triángulos que cumplen `dentro(a, b, c)` (vértices en coordenadas
// de la pieza, mm de SolidCraft) y los devuelve como una malla nueva, hermana de la original.
function separar(mesh, dentro) {
  const g = mesh.geometry, pos = g.attributes.position, idx = g.index.array;
  const v = i => new THREE.Vector3().fromBufferAttribute(pos, i);
  const resto = [], sacados = [];
  for (let k = 0; k < idx.length; k += 3) {
    (dentro(v(idx[k]), v(idx[k + 1]), v(idx[k + 2])) ? sacados : resto).push(idx[k], idx[k + 1], idx[k + 2]);
  }
  const g2 = g.clone(); g2.setIndex(sacados);
  mesh.geometry = g.clone(); mesh.geometry.setIndex(resto);
  const parte = new THREE.Mesh(g2, mesh.material);
  parte.name = mesh.name + '_parte';
  parte.position.copy(mesh.position); parte.quaternion.copy(mesh.quaternion); parte.scale.copy(mesh.scale);
  parte.castShadow = parte.receiveShadow = true;
  parte.userData = mesh.userData;
  mesh.parent.add(parte);
  return parte;
}

// La perilla del gacha: en "Mecanismo" (placa + ranura + perilla, todo una malla) la perilla es
// el disco hundido de r 9 mm con centro en x 146, z 92 y la manija que lo cruza (y −63..−59, z 89,5..94,5).
const CX = 146, CZ = 92, R = 9.05, eps = 0.05;
const esPerilla = (...vs) => vs.every(p =>
  (p.y <= -59 + eps && p.z >= 89.5 - eps && p.z <= 94.5 + eps) ||            // manija
  (p.y >= -59 - eps && p.y <= -57 + eps && Math.hypot(p.x - CX, p.z - CZ) <= R)); // disco y su borde

function brillo(meshes, color, intensidad) {
  for (const m of meshes) { m.material.emissive.set(color); m.material.emissiveIntensity = intensidad; }
}

// ---------- efectos de hover por objeto (t va de 0 a 1) ----------
const EFECTOS = {
  arcade(root) {
    const [pantalla] = buscar(root, 'Pantalla');
    uvFrontal(pantalla);
    pantalla.material = new THREE.MeshStandardMaterial({ color: 0x06070a, roughness: 0.15, emissive: 0xffffff, emissiveMap: texPantalla, emissiveIntensity: 0 });
    const [pop] = buscar(root, 'Arte POP');
    uvFrontal(pop);
    pop.material = new THREE.MeshStandardMaterial({ map: texPop, emissive: 0xffffff, emissiveMap: texPop, roughness: 0.4 });
    const botones = [...buscarPrefijo(root, 'Botones'), ...buscarPrefijo(root, 'Start')];
    const colores = botones.map(b => b.material.color.clone());
    pantallaArcade = pantalla;
    let k = 0; // el hover "visible": se apaga suave mientras se juega (con la cámara encima no hay efectos de hover)
    return (t, tiempo, dt = 0) => {
      k += ((jugando ? 0 : t) - k) * (dt ? Math.min(1, dt * 7) : 1);
      if (Math.abs(k - (jugando ? 0 : t)) < 0.002) k = jugando ? 0 : t;
      const parpadeo = k > 0.95 ? 0.92 + 0.08 * Math.sin(tiempo * 30) : 1;
      pantalla.material.emissiveMap = jugando ? texJuego : texPantalla;
      pantalla.material.emissiveIntensity = jugando ? 1.15 : 1.3 * t * parpadeo;
      pop.material.emissiveIntensity = 0.15 + 0.9 * k;
      botones.forEach((b, i) => { b.material.emissive.copy(colores[i]); b.material.emissiveIntensity = k * (0.5 + 0.5 * Math.sin(tiempo * 6 + i)); });
      acercarBanquito(k);
    };
  },
  vending(root) {
    const fondo = buscar(root, 'Fondo'), cartel = buscar(root, 'Cartel'), display = buscar(root, 'Display precio');
    const botones = buscarPrefijo(root, 'Boton');
    return (t, tiempo) => {
      // de noche la vending está siempre prendida; el hover la ilumina un poco más
      brillo(fondo, 0xbfe9ff, 0.45 + 0.5 * t);
      brillo(cartel, 0xffffff, 0.35 + 0.35 * t);
      brillo(display, 0xff5533, 0.6 + 0.6 * t);
      botones.forEach((b, i) => brillo([b], 0x66ff88, t * (Math.sin(tiempo * 5 - i * 0.6) > 0.6 ? 1.5 : 0.1)));
    };
  },
  gacha(root, obj) {
    const globos = buscar(root, 'Globo');
    const perillas = buscar(root, 'Mecanismo').map(m => {
      const p = separar(m, esPerilla);
      piezas.push(p);
      return pivotar(p, () => new THREE.Vector3(CX, -60, CZ)); // gira sobre el centro del disco
    });
    const DURACION = 0.9; // segundos que tarda la vuelta
    let avance = 1;       // 0 → 1 durante la vuelta; 1 = quieta
    let armado = true;    // da una sola vuelta por cada vez que entra el mouse
    return (t, tiempo, dt) => {
      brillo(globos, 0xfff1c4, 0.5 * t);
      if (obj.objetivo === 1 && armado) { avance = 0; armado = false; }
      if (obj.objetivo === 0) armado = true;
      if (avance < 1) avance = Math.min(1, avance + dt / DURACION);
      const e = avance < 0.5 ? 2 * avance * avance : 1 - Math.pow(-2 * avance + 2, 2) / 2; // arranca y frena suave
      perillas.forEach(p => { p.rotation.y = e * Math.PI * 2; });
    };
  },
  microondas(root) {
    const visor = buscar(root, 'Visor'), display = buscar(root, 'Display micro');
    return (t, tiempo) => {
      brillo(visor, 0xffa040, t * (1.0 + 0.15 * Math.sin(tiempo * 12)));
      brillo(display, 0x44ff88, 1.5 * t);
    };
  },
  dispenser(root) {
    const led = buscar(root, 'Linea led');
    const cal = buscar(root, 'Boton caliente'), fri = buscar(root, 'Boton frio'), nat = buscar(root, 'Boton natural');
    return (t, tiempo) => {
      brillo(led, 0x55ccff, 2 * t);
      brillo(cal, 0xff3322, t * (0.6 + 0.4 * Math.sin(tiempo * 4)));
      brillo(fri, 0x3388ff, t * (0.6 + 0.4 * Math.sin(tiempo * 4 + 2)));
      brillo(nat, 0xffffff, 0.6 * t);
    };
  },
  aire(root) {
    const aletas = buscar(root, 'Aleta AC').map(m => pivotar(m, b => new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y, b.max.z)));
    const leds = [...buscarPrefijo(root, 'Led AC'), ...buscar(root, 'Display AC')];
    return (t) => {
      aletas.forEach(a => { a.rotation.x = 0.7 * t; });
      brillo(leds, 0x55ff99, 1.5 * t);
    };
  },
  tacho(root) {
    const tapas = buscar(root, 'Tapa tacho').map(m => pivotar(m, b => new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y, b.min.z)));
    const pedales = buscar(root, 'Pedal tacho').map(m => pivotar(m, b => new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y, b.max.z)));
    return (t) => {
      tapas.forEach(p => { p.rotation.x = -1.1 * t; });
      pedales.forEach(p => { p.rotation.x = 0.25 * t; });
    };
  },
  banquito() {
    return () => {}; // sin hover propio: lo mueve el arcade
  },
  mesa(root) {
    const tapa = buscar(root, 'Tapa plegable');
    return (t) => brillo(tapa, 0xffd9a0, 0.25 * t);
  },
};

// ---------- carga y armado de la escena ----------
// Los GLB salieron de la vitrina de SolidCraft; "corrimiento" es cuánto se movió cada copia
// respecto de su lugar en la escena original (mm, X Y Z de SolidCraft). Restándolo, cada objeto
// vuelve a su posición real en el sótano.
const OBJETOS = [
  ['arcade', 'Arcade', [1581, 0, 0]],
  ['banquito', 'Banquito', [1818, 163, 0]],
  ['vending', 'Máquina expendedora', [1876, 0, 0]],
  ['gacha', 'Gachapon', [1977, 0, 0]],
  ['mesa', 'Mesa plegable', [2088, 0, 0]],
  ['microondas', 'Microondas', [2388, 0, -160]],
  ['dispenser', 'Dispenser de agua', [2419, 0, 0]],
  ['tacho', 'Tacho de basura', [2534, 0, 0]],
  ['aire', 'Aire acondicionado', [2885, 220, 0]],
];
const loader = new GLTFLoader();
const objetos = [];
const piezas = [];

async function cargar() {
  // progreso de descarga (con datos móviles los ~3 MB tardan): suma lo bajado de todos los GLB
  const bajado = OBJETOS.map(() => [0, 0]), aviso = document.getElementById('cargando');
  const progreso = (i, e) => {
    bajado[i] = [e.loaded, e.total || 0];
    const total = bajado.reduce((a, b) => a + b[1], 0);
    if (bajado.every(b => b[1])) aviso.textContent = `Cargando modelos… ${Math.floor(100 * bajado.reduce((a, b) => a + b[0], 0) / total)}%`;
  };
  const gltfs = await Promise.all(OBJETOS.map(([k], i) => loader.loadAsync(`./modelos/${k}.glb`, e => progreso(i, e))));
  gltfs.forEach((gltf, i) => {
    const [clave, nombre, [dx, dy, dz]] = OBJETOS[i];
    const modelo = gltf.scene;
    modelo.position.set(-mm(dx), -mm(dz), mm(dy)); // de vuelta a su lugar en la escena original
    // el grupo queda en el centro del objeto, así los giros pivotean sobre sí mismo
    const centro = new THREE.Box3().setFromObject(modelo).getCenter(new THREE.Vector3());
    modelo.position.x -= centro.x; modelo.position.z -= centro.z;
    const contenido = new THREE.Group(); contenido.add(modelo);
    const grupo = new THREE.Group(); grupo.add(contenido);
    grupo.position.set(centro.x, 0, centro.z);
    const obj = { clave, nombre, grupo, contenido, t: 0, objetivo: 0 };
    modelo.traverse(o => {
      if (!o.isMesh) return;
      o.material = o.material.clone(); // cada pieza con su material, para iluminarlas por separado
      o.castShadow = o.receiveShadow = true;
      o.userData.objeto = obj;
      if (clave !== 'banquito' && clave !== 'mesa') piezas.push(o); // banquito y mesa no se pueden señalar: el mouse los atraviesa
    });
    scene.add(grupo);
    if (clave === 'gacha') { dividirGacha(modelo, obj); return; }
    obj.efecto = EFECTOS[clave](modelo, obj);
    obj.efecto(0, 0, 0); // estado de reposo (la vending arranca prendida)
    objetos.push(obj);
    if (clave === 'vending') {
      // la luz de la vending ilumina un poco lo que tiene adelante y al costado
      const luz = new THREE.PointLight(0xcfeaff, 0.035, 0.5, 2);
      luz.position.set(grupo.position.x, 0.25, grupo.position.z + 0.12);
      scene.add(luz);
    }
  });

  renderer.shadowMap.needsUpdate = true;
  pedirRender();
  anchoFila = ANCHO_SALA;
  const xs = objetos.map(o => o.grupo.position.x);
  limitesX = [Math.min(...xs), Math.max(...xs)];
  xInicio = objetos.find(o => o.clave === 'arcade').grupo.position.x;
  encuadrar();
  document.getElementById('cargando').remove();
}

// El gacha son dos módulos apilados: cada uno se enciende por separado.
// Las piezas de cada módulo se reparten por altura; las compartidas (marco, base, ruedas)
// deciden por la altura del punto donde está el mouse.
function dividirGacha(modelo, base) {
  modelo.updateWorldMatrix(true, true);
  const caja = new THREE.Box3(), centro = new THREE.Vector3();
  const carcasas = buscar(modelo, 'Carcasa').map(m => caja.setFromObject(m).clone()).sort((a, b) => a.min.y - b.min.y);
  const corte = (carcasas[0].max.y + carcasas[1].min.y) / 2;
  const mitades = {};
  for (const [lado, nombre] of [['abajo', 'Gachapon (abajo)'], ['arriba', 'Gachapon (arriba)']]) {
    const mallas = [];
    modelo.traverse(o => {
      if (!o.isMesh || /^(Marco|Base|Etiqueta_base|Rueda|Eje|Horquilla)/.test(o.name)) return;
      caja.setFromObject(o).getCenter(centro);
      if ((centro.y > corte) === (lado === 'arriba')) mallas.push(o);
    });
    // raíz "de mentira" para que el efecto solo vea las piezas de su módulo
    const raiz = { traverse: fn => mallas.forEach(fn) };
    const obj = { ...base, clave: 'gacha-' + lado, nombre, t: 0, objetivo: 0, mallas };
    obj.efecto = EFECTOS.gacha(raiz, obj);
    objetos.push(obj);
    mitades[lado] = obj;
  }
  const divisor = { corte, ...mitades };
  base.divisor = divisor;
  modelo.traverse(o => { if (o.isMesh) o.userData.objeto = divisor; });
}

// ---------- hover ----------
const raycaster = new THREE.Raycaster();
const puntero = new THREE.Vector2();
let activo = null;

function objetoEn(clientX, clientY) {
  puntero.set((clientX / innerWidth) * 2 - 1, -(clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(puntero, camera);
  const hit = raycaster.intersectObjects(piezas, false)[0];
  let obj = hit ? hit.object.userData.objeto : null;
  if (obj && obj.corte !== undefined) obj = hit.point.y > obj.corte ? obj.arriba : obj.abajo;
  return obj;
}

function elegir(clientX, clientY) {
  if (jugando || vuelo) return; // mientras se juega, el arcade queda prendido
  const obj = objetoEn(clientX, clientY);
  if (obj !== activo) {
    if (activo) activo.objetivo = 0;
    activo = obj;
    if (activo) activo.objetivo = 1;
    renderer.domElement.style.cursor = activo ? 'pointer' : '';
  }
}
// el hover es solo con mouse; en pantallas táctiles se prende y apaga tocando (ver pointerup)
renderer.domElement.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') elegir(e.clientX, e.clientY); });
renderer.domElement.addEventListener('pointerleave', e => { if (jugando || e.pointerType !== 'mouse') return; if (activo) activo.objetivo = 0; activo = null; });

// toque (sin arrastrar) en un objeto: lo prende; otro toque en el mismo, o afuera, lo apaga
function tocar(obj) {
  if (activo) activo.objetivo = 0;
  activo = obj && obj !== activo ? obj : null;
  if (activo) activo.objetivo = 1;
}

// ---------- jugar al arcade ----------
// Click en el arcade: la cámara va a la pantalla y se juega JELLY POP! con el teclado. Esc (o click afuera) sale.
const lienzoJuego = document.createElement('canvas');
lienzoJuego.width = 1024; lienzoJuego.height = 786; // mismo formato que la textura de la pantalla
const juego = new JellyPop(lienzoJuego);
const texJuego = new THREE.CanvasTexture(lienzoJuego);
texJuego.colorSpace = THREE.SRGBColorSpace;
texJuego.anisotropy = 8;
let jugando = false, vuelo = null, camaraGuardada = null, pantallaArcade = null;

function volar(pos, target, alTerminar, dur = 0.9) {
  vuelo = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pos, t1: target, k: 0, alTerminar, dur };
}

const ZOOM_JUEGO = { margen: 1.04, desdeArriba: 0.15 }; // aire alrededor del encuadre; cuánto más desde arriba que de frente
function entrarJuego() {
  if (jugando || vuelo || !pantallaArcade) return;
  jugando = true;
  const arcade = objetos.find(o => o.clave === 'arcade');
  if (activo && activo !== arcade) activo.objetivo = 0;
  activo = arcade;
  arcade.objetivo = 1;
  renderer.domElement.style.cursor = '';
  controls.enabled = false;
  mostrarControles(true);
  pistaPendiente = false; pista.classList.remove('visible');
  camaraGuardada = { pos: camera.position.clone(), target: controls.target.clone() };
  // Encuadre: la pantalla entera y, abajo, el tablero con los botones y las palancas.
  // La pantalla está inclinada (arriba más atrás): la cámara la mira casi de frente, un poco desde arriba.
  const caja = new THREE.Box3().setFromObject(pantallaArcade);
  const tam = caja.getSize(new THREE.Vector3());
  arcade.grupo.traverse(o => { if (o.isMesh && /^(Botones|Palanca|Bola|Start)/.test(o.name)) caja.expandByObject(o); });
  const normal = new THREE.Vector3(0, tam.z, tam.y).normalize();
  const dir = normal.clone().add(new THREE.Vector3(0, ZOOM_JUEGO.desdeArriba, 0)).normalize();
  const mira = caja.getCenter(new THREE.Vector3());
  // distancia justa para que entren las 8 esquinas de la caja
  const arriba = new THREE.Vector3(0, 1, 0).sub(dir.clone().multiplyScalar(dir.y)).normalize();
  const derecha = new THREE.Vector3().crossVectors(arriba, dir);
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), tanH = tanV * camera.aspect;
  let dist = 0;
  for (let k = 0; k < 8; k++) {
    const p = new THREE.Vector3(k & 1 ? caja.max.x : caja.min.x, k & 2 ? caja.max.y : caja.min.y, k & 4 ? caja.max.z : caja.min.z).sub(mira);
    const prof = p.dot(dir);
    dist = Math.max(dist, prof + Math.abs(p.dot(arriba)) / tanV, prof + Math.abs(p.dot(derecha)) / tanH);
  }
  dist *= ZOOM_JUEGO.margen;
  volar(mira.clone().addScaledVector(dir, dist), mira);
}

function salirJuego() {
  if (!jugando) return;
  jugando = false;
  // al salir la partida se descarta: la próxima vez arranca de cero en la pantalla de título
  // (el récord se mantiene mientras la página esté abierta)
  juego.record = Math.max(juego.record, juego.puntos);
  juego.reiniciar();
  juego.estado = 'titulo';
  juego.bajando = false;
  mostrarControles(false);
  if (activo) activo.objetivo = 0;
  activo = null;
  volar(camaraGuardada.pos, camaraGuardada.target, () => { controls.enabled = true; });
}

// click (sin arrastrar) para entrar o salir
let presion = null;
renderer.domElement.addEventListener('pointerdown', e => { presion = { x: e.clientX, y: e.clientY }; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!presion || Math.hypot(e.clientX - presion.x, e.clientY - presion.y) > 6) return;
  presion = null;
  const obj = objetoEn(e.clientX, e.clientY);
  if (!jugando && obj && obj.clave === 'arcade') entrarJuego();
  else if (!jugando && !vuelo && e.pointerType !== 'mouse') tocar(obj);
  else if (jugando && obj && obj.clave === 'arcade' && e.pointerType !== 'mouse') juego.tecla('Enter'); // tocar la pantalla = START
  else if (jugando && (!obj || obj.clave !== 'arcade')) salirJuego();
});

const TECLAS_JUEGO = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS', 'KeyX', 'KeyZ', 'Space', 'Enter'];
addEventListener('keydown', e => {
  if (!jugando) return;
  if (e.code === 'Escape') { salirJuego(); return; }
  if (!TECLAS_JUEGO.includes(e.code)) return;
  e.preventDefault();
  if (e.code === 'ArrowDown' || e.code === 'KeyS') { juego.bajando = true; return; }
  // mover se repite si se mantiene apretado; girar y soltar, una vez por toque
  if (!e.repeat || ['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(e.code)) juego.tecla(e.code);
});
// ---------- controles táctiles: botones en pantalla (solo en celus/tablets) ----------
const tactil = TACTIL;
juego.tactil = tactil;
const panelControles = document.getElementById('controles'), botonSalir = document.getElementById('salir');
function mostrarControles(si) {
  if (!tactil) return;
  panelControles.classList.toggle('visible', si);
  botonSalir.classList.toggle('visible', si);
}
botonSalir.addEventListener('click', salirJuego);
for (const boton of panelControles.querySelectorAll('button')) {
  const code = boton.dataset.tecla;
  let repetir = null;
  const soltar = () => {
    boton.classList.remove('apretado');
    clearTimeout(repetir); clearInterval(repetir); repetir = null;
    if (code === 'ArrowDown') juego.bajando = false;
  };
  boton.addEventListener('pointerdown', e => {
    e.preventDefault();
    try { boton.setPointerCapture(e.pointerId); } catch {}
    boton.classList.add('apretado');
    if (juego.estado !== 'jugando') { juego.tecla('Enter'); return; } // cualquier botón arranca la partida
    if (code === 'ArrowDown') { juego.bajando = true; return; }
    juego.tecla(code);
    // mover se repite si se mantiene apretado, como con el teclado
    if (code === 'ArrowLeft' || code === 'ArrowRight')
      repetir = setTimeout(() => { repetir = setInterval(() => juego.tecla(code), 75); }, 200);
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) boton.addEventListener(ev, soltar);
  boton.addEventListener('contextmenu', e => e.preventDefault());
}

addEventListener('keyup', e => { if (e.code === 'ArrowDown' || e.code === 'KeyS') juego.bajando = false; });

// Encuadre inicial.
// Pantalla apaisada: entra toda la fila según el ancho de la ventana.
// Pantalla vertical (celu): toda la fila quedaría chiquita, así que se encuadran ~2 objetos de alto
// completo arrancando por el arcade, y deslizando de costado la cámara recorre la fila ("carrusel").
let anchoFila = 0, carrusel = false, limitesX = [CENTRO_X, CENTRO_X], limitesCarrusel = limitesX, xInicio = CENTRO_X;
const ALTO_VISTA = 0.42, ANCHO_VISTA = 0.26; // lo mínimo que se ve en modo carrusel (m)
const pista = document.getElementById('pista');
let camaraInicioX = CENTRO_X;
let pistaPendiente = false;

function encuadrar() {
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), tanH = tanV * camera.aspect;
  const distFila = Math.max((anchoFila / 2) * 1.05 / tanH, 0.7);
  const distTramo = Math.max(ALTO_VISTA / 2 / tanV, ANCHO_VISTA / 2 / tanH);
  carrusel = camera.aspect < 1 && distTramo < distFila;
  const dist = carrusel ? distTramo : distFila;
  // en carrusel el recorrido termina donde el borde de la imagen llega a la pared lateral
  const medio = dist * tanH;
  limitesCarrusel = [SALA.x0 + medio, Math.max(SALA.x0 + medio, SALA.x1 - medio)];
  const x = carrusel ? THREE.MathUtils.clamp(xInicio, ...limitesCarrusel) : CENTRO_X;
  camera.position.set(x + (carrusel ? 0.06 : 0.12), 0.3, dist);
  controls.target.set(x, 0.2, 0);
  // Cámara acotada para no romper el efecto de vitrina: no se aleja más que el encuadre inicial,
  // se acerca hasta ~1/3, y gira poco alrededor de la vista de frente (ni por detrás de la pared ni desde arriba).
  controls.maxDistance = dist * 1.02;
  controls.minDistance = dist * (carrusel ? 0.55 : 0.35);
  const frente = Math.atan2(camera.position.x - x, camera.position.z); // la vista inicial está un poco ladeada
  controls.minAzimuthAngle = frente - 0.3;
  controls.maxAzimuthAngle = frente + 0.3;
  controls.minPolarAngle = Math.PI * 0.38;
  controls.maxPolarAngle = Math.PI * 0.49;
  // carrusel: un dedo (o el botón izquierdo) desliza; dos dedos hacen zoom y giran
  controls.touches.ONE = carrusel ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
  controls.touches.TWO = carrusel ? THREE.TOUCH.DOLLY_ROTATE : THREE.TOUCH.DOLLY_PAN;
  controls.mouseButtons.LEFT = carrusel ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
  controls.mouseButtons.RIGHT = carrusel ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
  controls.update();
  camaraInicioX = x;
  calcularParadas();
  pistaPendiente = carrusel;
  pista.classList.toggle('visible', carrusel);
}

// El punto al que mira la cámara no sale de la sala; en carrusel solo se mueve a lo largo de la fila.
const _corr = new THREE.Vector3();
function limitarCamara() {
  if (!anchoFila || vuelo || jugando) return;
  const t = controls.target;
  _corr.set(
    THREE.MathUtils.clamp(t.x, ...(carrusel ? limitesCarrusel : limitesX)),
    carrusel ? 0.2 : THREE.MathUtils.clamp(t.y, 0.1, 0.32), // a la altura de los objetos
    0,                                                      // siempre mirando la fila, sin meterse ni salirse
  ).sub(t);
  if (_corr.lengthSq() === 0) return;
  t.add(_corr);
  camera.position.add(_corr);
}
controls.addEventListener('change', () => {
  limitarCamara();
  // la pista se va apenas se recorre la fila
  if (pistaPendiente && Math.abs(controls.target.x - camaraInicioX) > 0.05) { pistaPendiente = false; pista.classList.remove('visible'); }
});

// ---------- paradas del carrusel ----------
// Al soltar, la cámara se acomoda en una "parada" (un objeto o un grupo de objetos juntos): nunca queda
// a mitad de camino. Si deslizaste lo suficiente, pasa a la siguiente en esa dirección.
let paradas = [], xAlEmpezar = 0;
function calcularParadas() {
  const xs = [...new Set(objetos.filter(o => o.clave !== 'banquito').map(o => o.grupo.position.x))].sort((a, b) => a - b);
  const grupos = [];
  for (const x of xs) {
    const g = grupos[grupos.length - 1];
    if (g && x - g[g.length - 1] < 0.06) g.push(x); else grupos.push([x]); // objetos pegados: una sola parada
  }
  paradas = [];
  for (const g of grupos) {
    const x = THREE.MathUtils.clamp(g.reduce((a, b) => a + b) / g.length, ...limitesCarrusel);
    if (!paradas.length || x - paradas[paradas.length - 1] > 0.03) paradas.push(x);
  }
}
function paradaMasCercana(x) {
  return paradas.reduce((mejor, p, i) => Math.abs(p - x) < Math.abs(paradas[mejor] - x) ? i : mejor, 0);
}
controls.addEventListener('start', () => { xAlEmpezar = controls.target.x; });
controls.addEventListener('end', () => {
  if (!carrusel || jugando || vuelo || !paradas.length) return;
  const x = controls.target.x, desde = paradaMasCercana(xAlEmpezar);
  let i = paradaMasCercana(x);
  const delta = x - xAlEmpezar;
  if (i === desde && Math.abs(delta) > 0.025) i = THREE.MathUtils.clamp(desde + Math.sign(delta), 0, paradas.length - 1);
  const corr = new THREE.Vector3(paradas[i] - x, 0.2 - controls.target.y, -controls.target.z);
  if (corr.lengthSq() < 1e-6) return; // ya está en la parada (p. ej. fue un toque): no frenar el click
  volar(camera.position.clone().add(corr), controls.target.clone().add(corr), cortarInercia, 0.35);
});
// el damping de OrbitControls guarda el resto del deslizamiento: se descarta para que no empuje después del ajuste
function cortarInercia() {
  const p = camera.position.clone(), t = controls.target.clone();
  controls.enableDamping = false;
  controls.update();
  controls.enableDamping = true;
  camera.position.copy(p); controls.target.copy(t);
  controls.update();
}

let anchoAnterior = innerWidth;
addEventListener('resize', () => {
  pedirRender();
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  // en el celu la barra del navegador aparece y desaparece cambiando solo el alto: no reencuadrar por eso
  const cambioAncho = innerWidth !== anchoAnterior;
  anchoAnterior = innerWidth;
  if (anchoFila && !jugando && !vuelo && cambioAncho) encuadrar();
});

// ---------- loop ----------
const reloj = new THREE.Clock();
// Render a demanda: solo se dibuja cuando algo cambia (cámara, hover, animación).
// Con la escena quieta la GPU no hace nada.
var pendiente = true; // var: textura() puede llamar a pedirRender antes de esta línea
function pedirRender() { pendiente = true; }
controls.addEventListener('change', pedirRender);

// ---------- parpadeo del fluorescente ----------
// Cada tanto (6–16 s) el tubo titila un instante, como uno viejo. Es sutil: baja como mucho a ~65 %.
// Solo cambia la intensidad de la luz (las sombras no se recalculan) y solo se dibuja mientras dura.
const PARPADEOS = [
  [[0, 0.7], [0.05, 1], [0.11, 0.8], [0.17, 1]],
  [[0, 0.85], [0.04, 0.6], [0.09, 0.95], [0.15, 0.7], [0.22, 0.9], [0.32, 1]],
  [[0, 0.65], [0.08, 1], [0.12, 0.75], [0.2, 0.95], [0.26, 1]],
];
const TUBO_BASE = { luz: tubo.intensity, brillo: 2.5 };
let proximoParpadeo = 8, parpadeo = null;

function parpadearTubo(tiempo) {
  if (!parpadeo && tiempo >= proximoParpadeo) {
    parpadeo = { paso: PARPADEOS[Math.floor(Math.random() * PARPADEOS.length)], t0: tiempo };
  }
  if (!parpadeo) return false;
  const dur = parpadeo.paso[parpadeo.paso.length - 1][0] + 0.06, t = tiempo - parpadeo.t0;
  let m = 1;
  if (t < dur) for (const [desde, valor] of parpadeo.paso) if (t >= desde) m = valor;
  tubo.intensity = TUBO_BASE.luz * m;
  if (lamparaTubo) lamparaTubo.material.emissiveIntensity = TUBO_BASE.brillo * m;
  if (t >= dur) { parpadeo = null; proximoParpadeo = tiempo + 6 + Math.random() * 10; }
  return true;
}

renderer.setAnimationLoop(() => {
  const dt = Math.min(reloj.getDelta(), 0.05), tiempo = reloj.elapsedTime;
  let seMueve = parpadearTubo(tiempo), transicion = false;
  for (const o of objetos) {
    if (o.t === o.objetivo && o.objetivo === 0) continue; // apagado y quieto: nada que hacer
    if (o.t !== o.objetivo) transicion = true;
    o.t += (o.objetivo - o.t) * Math.min(1, dt * 7);
    if (Math.abs(o.objetivo - o.t) < 0.002) o.t = o.objetivo;
    o.efecto(o.t, tiempo, dt);
    seMueve = true; // encendido (los efectos titilan) o en transición
  }
  if (jugando) {
    juego.update(dt);
    juego.draw();
    texJuego.needsUpdate = true;
    seMueve = true;
  }
  if (vuelo) {
    vuelo.k = Math.min(1, vuelo.k + dt / vuelo.dur);
    const e = vuelo.k < 0.5 ? 4 * vuelo.k ** 3 : 1 - (-2 * vuelo.k + 2) ** 3 / 2;
    camera.position.lerpVectors(vuelo.p0, vuelo.p1, e);
    controls.target.lerpVectors(vuelo.t0, vuelo.t1, e);
    camera.lookAt(controls.target);
    if (vuelo.k === 1) { const fin = vuelo.alTerminar; vuelo = null; if (fin) fin(); }
    seMueve = true;
  } else if (controls.enabled) {
    controls.update(); // con damping sigue emitiendo 'change' mientras la cámara frena
  }
  if (!seMueve && !pendiente) return;
  // las sombras solo cambian cuando algo se está moviendo (no mientras un efecto titila)
  if (transicion) renderer.shadowMap.needsUpdate = true;
  pendiente = false;
  renderer.render(scene, camera);
});

cargar().catch(err => {
  document.getElementById('cargando').textContent = 'No se pudieron cargar los modelos: ' + err.message;
  console.error(err);
});

// Para probar desde la consola: vitrina.encender('arcade')
window.vitrina = { objetos, controls, camera, tubo, jugar: entrarJuego, salir: salirJuego, juego, encender: clave => objetos.forEach(o => { o.objetivo = o.clave === clave ? 1 : 0; }) };
