import * as T from "./three.js";
import { fissures } from "./fracture.js";
import { texture, random } from "./materials.js";
const TAU = Math.PI * 2;
const clamp = (u) => Math.max(0, Math.min(1, u));
export function ramp(a, b, t) {
  const u = clamp((t - a) / (b - a));
  return u * u * (3 - 2 * u);
}
// Distances are in the same units as the 3D shelf. Near and far geometry
// share one moving origin, no image of the outgoing frame is required.
export function track(t, variant, hand) {
  const turn = ramp(0.12, 0.43, t) * (1 - ramp(0.426, 0.666, t));
  const run = ramp(0.33, 0.775, t);
  const into = ramp(0.05, 0.516, t);
  const arrive = ramp(0.673, 0.971, t);
  const lock = clamp((t - 0.821) / 0.179);
  const recoil = Math.sin(Math.PI * lock) * Math.sin(TAU * lock);
  const travel = 14 * into + 36 * run + 4 * arrive + recoil * 0.213;
  const curve = Math.sin(t * 10.7 + variant * 0.6);
  const tilt = turn * hand * [0.75, 1.03, 0.61, 0.92, 0.82][variant];
  const coast = Math.sin(Math.PI * ramp(0.195, 0.805, t));
  const x = hand * coast * (0.57 * curve + 0.2);
  const y = coast * (0.45 * Math.cos(10 * t) - 0.32) + 0.12 * recoil;
  return {
    travel,
    x,
    y,
    roll: tilt + 0.083 * hand * coast * Math.cos(16 * t) + 0.02 * recoil,
    yaw: -0.067 * hand * curve * coast,
    pitch: 0.106 * coast * Math.sin(t * 12.4),
    depart: ramp(0.016, 0.285, t),
    assembly: 1 - ramp(0.687, 0.947, t),
    speed: Math.sin(Math.PI * run),
    turn,
  };
}
function dialMap() {
  return texture(768, 768, (c, w, h) => {
    c.translate(w / 2, h / 2);
    const rim = c.createLinearGradient(-340, -290, 340, 290);
    ["#7c4720", "#fee7ad", "#d28734", "#fff3c8", "#8d5928"].forEach((col, i) =>
      rim.addColorStop(i * 0.25, col),
    );
    const ring = (r, col, line = 1) => {
      c.strokeStyle = col;
      c.lineWidth = line;
      c.beginPath();
      c.arc(0, 0, r, 0, TAU);
      c.stroke();
    };
    ring(309, "#1e1b27", 82);
    ring(365, rim, 6);
    ring(344, rim, 5);
    ring(340, "#6e351c", 4);
    ring(273, rim, 4);
    ring(261, rim, 8);
    ring(222, rim, 2);
    c.fillStyle = rim;
    for (let j = 0; j < 120; j++) {
      c.rotate(TAU / 120);
      c.fillRect(-1, -363, 2, j % 5 === 0 ? 20 : 8);
      if (j % 10 === 0) {
        c.fillRect(-2, -266, 4, 34);
        c.save();
        c.translate(0, -232);
        c.rotate(Math.PI / 4);
        c.fillRect(-6, -6, 12, 12);
        c.restore();
      }
    }
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "bold 43px Georgia,serif";
    for (const s of "XII I II III IV V VI VII VIII IX X XI".split(" ")) {
      c.fillText(s, 0, -304);
      c.rotate(TAU / 12);
    }
  });
}
function haloTexture() {
  return texture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [k, a] of [
      [0, 1],
      [0.06, 0.83],
      [0.18, 0.41],
      [0.44, 0.139],
      [1, 0],
    ])
      g.addColorStop(k, "rgba(255,255,255," + a + ")");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
}
// Geometry is grouped by material. A cabinet with many rails and book
// blocks can follow a single rigid trajectory without one draw per part.
export function voyage(scene, spines) {
  const cracks = fissures(scene);
  const root = new T.Group();
  scene.add(root);
  root.visible = false;
  const rand = random(79921),
    actors = [],
    batches = new Map();
  const cube = new T.BoxGeometry(),
    plane = new T.PlaneGeometry(),
    shaft = new T.CylinderGeometry(1, 1, 1, 14);
  const bead = new T.OctahedronGeometry(1, 0),
    hoop = new T.TorusGeometry(1, 0.027, 6, 66),
    wire = new T.TorusGeometry(1, 0.007, 5, 66);
  const metal = new T.MeshStandardMaterial({
    color: 0xffbf68,
    roughness: 0.33,
    metalness: 0.48,
    emissive: 0x331904,
  });
  const wood = new T.MeshStandardMaterial({
    color: 0x53251c,
    roughness: 0.48,
    metalness: 0.135,
  });
  const black = new T.MeshStandardMaterial({
    color: 0x191427,
    roughness: 0.4,
    metalness: 0.13,
  });
  const marble = new T.MeshStandardMaterial({
    color: 0x74412b,
    roughness: 0.23,
    metalness: 0.32,
  });
  const amber = new T.MeshBasicMaterial({ color: 0xffdf98 });
  const glass = new T.MeshStandardMaterial({
    color: 0x3a6297,
    emissive: 0x143f8f,
    roughness: 0.16,
    metalness: 0.3,
    flatShading: true,
  });
  const vellum = new T.MeshStandardMaterial({
    color: 0xf2cf90,
    roughness: 0.88,
  });
  const gilt = new T.MeshBasicMaterial({ color: 0xc48844 });
  const books = new T.MeshBasicMaterial({
    map: spines,
    color: 0xd3b6a5,
    side: T.DoubleSide,
  });
  const clock = new T.MeshBasicMaterial({
    map: dialMap(),
    alphaTest: 0.27,
    side: T.DoubleSide,
  });
  const glow = new T.MeshBasicMaterial({
    map: haloTexture(),
    color: 0xffb558,
    transparent: true,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    depthWrite: false,
  });
  const cold = glow.clone();
  cold.color.setHex(0x71c7ff);
  const glowMat = new T.MeshBasicMaterial({
    color: 0xffb85b,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });
  const pose = new T.Object3D();
  function actor(x, y, z, move = null) {
    const o = new T.Object3D();
    o.position.set(x, y, z);
    actors.push({ o, move, x, y, z });
    return o;
  }
  function piece(
    parent,
    geometry,
    material,
    x,
    y,
    z,
    w,
    h = w,
    d = w,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    const id = geometry.id + "." + material.id;
    if (!batches.has(id)) batches.set(id, { geometry, material, parts: [] });
    pose.position.set(x, y, z);
    pose.scale.set(w, h, d);
    pose.rotation.set(rx, ry, rz);
    pose.updateMatrix();
    batches.get(id).parts.push({ parent, base: pose.matrix.clone() });
  }
  const bar = (o, m, ...a) => piece(o, cube, m, ...a);
  const rod = (o, m, x, y, z, w, h) => piece(o, shaft, m, x, y, z, w, h, w);
  const light = (o, m, x, y, z, w, h = w) =>
    piece(o, plane, m, x, y, z, w, h, 1);
  function casework(o) {
    bar(o, wood, 0, 0, -0.17, 3, 4.21, 0.35);
    light(o, books, 0, 0, 0.016, 2.85, 4.065);
    for (let j = -2; j <= 2; j++) {
      bar(o, wood, 0, j * 1.02, 0.059, 3.06, 0.064, 0.33);
      bar(
        o,
        j % 2 ? gilt : metal,
        0,
        j * 1.02 + 0.024,
        0.23,
        3.08,
        0.016,
        0.02,
      );
    }
    for (const d of [-1, 1]) {
      bar(o, wood, d * 1.493, 0, 0.035, 0.158, 4.25, 0.475);
      bar(o, metal, d * 1.487, 0, 0.279, 0.027, 4.22, 0.014);
      bar(o, wood, 0, d * 2.127, 0, 3.29, 0.128, 0.67);
      bar(o, metal, 0, d * 2.197, 0, 3.35, 0.036, 0.73);
    }
  }
  // Zero gravity. Loose cases cross at different depths while the viewer
  // banks toward the floating brass orrery.
  for (let j = 0; j < 17; j++) {
    const side = j % 2 ? 1 : -1,
      a = j * 2.4,
      z = -10.7 - j * 1.1;
    const x = side * (3.35 + rand() * 4.6),
      y = Math.sin(a) * 6;
    const size = 0.48 + rand() * 0.63;
    const o = actor(x, y, z, (o, t, hand) => {
      const u = hand * (t - 0.28);
      o.rotation.set(
        0.44 * Math.sin(a + u * 4),
        -side * 0.539 + u * 3,
        Math.sin(a) * 0.79 + u * ((j % 3) - 1) * 3,
      );
      o.position.y = y + u * Math.cos(a) * 3.6;
      o.position.x = x + side * 1.9 * Math.cos(a + u * 4);
    });
    o.scale.setScalar(size);
    casework(o);
  }
  for (let j = 0; j < 34; j++) {
    const a = TAU * rand(),
      r = 1.7 + 5.5 * rand(),
      z = -7 - j * 0.77,
      k = rand();
    const o = actor(0, 0, z, (o, t, hand) => {
      const spin = hand * (t - 0.25) * (1.38 + 2 * k),
        w = a + spin;
      o.position.x = Math.cos(w) * r;
      o.position.y = Math.sin(w) * r;
      o.rotation.set(0.4 * Math.cos(a) + spin, Math.sin(w) * 0.81, a + spin);
    });
    o.scale.setScalar(0.62 + rand() * 0.7);
    if (j % 4 === 0) {
      rod(o, vellum, 0, 0, 0, 0.148, 1.98);
      for (const d of [-1, 1]) {
        rod(o, metal, 0, d, 0, 0.166, 0.1);
        rod(o, wood, 0, d * 1.14, 0, 0.109, 0.192);
        rod(o, metal, 0, d * 0.87, 0, 0.15, 0.033);
      }
    } else {
      const leather = [black, wood, marble][j % 3];
      bar(o, vellum, 0, 0, 0, 0.748, 1.14, 0.161);
      for (const d of [-1, 1])
        bar(o, leather, 0, 0, 0.098 * d, 0.8, 1.2, 0.039);
      bar(o, leather, -0.39, 0, 0, 0.07, 1.21, 0.235);
      for (const d of [-1, 1]) {
        bar(o, metal, d * 0.344, 0, 0.122, 0.018, 1.064, 0.011);
        bar(o, metal, 0, d * 0.531, 0.122, 0.69, 0.018, 0.011);
      }
      bar(o, metal, 0, 0, 0.125, 0.216, 0.216, 0.022, 0, 0, 0.785);
      bar(o, leather, 0, 0, 0.142, 0.168, 0.168, 0.021, 0, 0, 0.785);
    }
  }
  function dial(z, r, inclination) {
    const disk = actor(0, 0, z, (o, t, hand) => {
      const u = ramp(0.225, 0.477, t);
      o.rotation.set(
        (1 - u) * inclination,
        (1 - u) * -0.87 * hand,
        hand * (u * 1.32 - 0.84),
      );
    });
    disk.scale.setScalar(r);
    light(disk, clock, 0, 0, 0, 2, 2);
    piece(disk, hoop, metal, 0, 0, -0.022, 0.974);
    piece(disk, wire, amber, 0, 0, 0.012, 0.675);
    for (let j = 0; j < 8; j++) {
      const a = (j * TAU) / 8;
      piece(
        disk,
        bead,
        metal,
        Math.cos(a) * 0.98,
        Math.sin(a) * 0.98,
        0.013,
        0.176,
        0.055,
        0.083,
        0,
        0,
        a,
      );
      light(disk, glow, Math.cos(a) * 0.948, Math.sin(a) * 0.948, 0.15, 0.38);
    }
    for (const d of [-1, 1]) {
      const g = actor(0, 0, z, (o, t, hand) => {
        const u = ramp(0.096, 0.445, t);
        o.rotation.set(
          d * (1.24 * (1 - u) + 0.087),
          d * (1 - u) * 1.3,
          hand * (2.2 * t + d * 0.61),
        );
      });
      g.scale.setScalar(r);
      piece(g, wire, d === 1 ? amber : gilt, 0, 0, 0, 1 + d * 0.144);
      const x = 1 + d * 0.144;
      piece(g, bead, glass, x, 0, 0, 0.075, 0.137, 0.096);
      light(g, cold, x, 0, 0.07, 0.4);
    }
  }
  dial(-19.55, 3.86, 0.85);
  // An initially scattered forest of shelves locks into a two-sided aisle.
  for (const d of [-1, 1]) {
    for (let j = 0; j < 10; j++) {
      const at = -28.4 - j * 2.9;
      const x = d * (j > 7 ? 3.39 : 2.8);
      const column = actor(x, -0.376, at, (o, t, hand) => {
        const u = 1 - ramp(0.33 + j * 0.024, 0.523 + j * 0.019, t);
        o.position.set(
          x + d * (1.28 * u + 8 * ramp(0.711, 0.808, t)),
          -0.376 + u * d * 3,
          at,
        );
        o.rotation.z = 0.38 * hand * u * Math.sin(j * 3.8);
      });
      rod(column, j < 4 ? black : marble, 0, 1, 0, 0.21, 19);
      for (let i = -1; i <= 2; i++) {
        const h = 4.17 * i - 1.96;
        bar(column, wood, 0, h, 0, 0.71, 0.18, 0.72);
        rod(column, metal, 0, h + 0.165, 0, 0.31, 0.131);
        rod(column, gilt, 0, h + 0.275, 0, 0.251, 0.048);
        rod(column, metal, 0, h - 0.139, 0, 0.284, 0.056);
      }
      for (const level of [0, 1]) {
        const height = 0.9 + level * 4.17;
        bar(column, metal, -d * 0.261, height, 0, 0.28, 0.09, 0.09);
        rod(column, amber, -d * 0.401, height + 0.18, 0, 0.063, 0.37);
        light(
          column,
          j < 3 ? cold : glow,
          -d * 0.432,
          height + 0.18,
          0.071,
          1.26,
          1.52,
        );
      }
      const outer = actor(x * 2.11, 0, at);
      rod(outer, black, 0, 1, 0, 0.31, 23);
      for (const k of [-1, 0, 1]) {
        const y = -0.213 + 4.25 * k;
        const o = actor(x + d * 0.47, y, at - 1.45, (o, t, hand) => {
          const u =
            1 -
            ramp(
              0.28 + j * 0.027 + (k + 1) * 0.023,
              0.5 + j * 0.02 + (k + 1) * 0.021,
              t,
            );
          o.position.set(
            x +
              d *
                (0.47 +
                  8 * ramp(0.711, 0.808, t) +
                  u * (1.27 + Math.cos(j) * 1.3)),
            y + u * (5 * Math.cos(j + 4 * k) + d * 1.67),
            at - 1.45,
          );
          o.rotation.set(
            u * Math.sin(j + 5 * k) * 0.81,
            -d * (Math.PI * 0.5 - u * 0.77),
            hand * u * Math.sin(1.8 * j + k) * 0.7,
          );
        });
        o.scale.set(0.91, 1, 0.93);
        casework(o);
      }
      if (j > 2) {
        for (const y of [-2.48, 2.025, 6.31]) {
          bar(column, wood, d * 0.87, y, -1.45, 1.62, 0.22, 2.99);
          bar(column, metal, 0.09 * d, y - 0.11, -1.45, 0.13, 0.068, 2.99);
        }
      }
    }
  }
  // Light leaking from the end of the aisle and reflections in the
  // polished stone are anchored to the floor boards, not the viewport.
  const floorMap = texture(512, 512, (c, w, h) => {
    c.fillStyle = "#100f1a";
    c.fillRect(0, 0, w, h);
    const cols = c.createLinearGradient(0, 0, w, 0);
    for (let [a, b] of [
      [0, "#26171a"],
      [0.057, "#583627"],
      [0.128, "#1a1724"],
      [0.18, "#251b24"],
      [0.21, "#624125"],
      [0.222, "#bc7b3b"],
      [0.253, "#4e3531"],
      [0.35, "#201e28"],
      [0.5, "#463640"],
      [0.64, "#231e29"],
      [0.75, "#543c2a"],
      [0.78, "#ba7946"],
      [0.809, "#4d3020"],
      [0.85, "#1a1421"],
      [0.937, "#452d2a"],
      [1, "#1c141b"],
    ])
      cols.addColorStop(a, b);
    c.fillStyle = cols;
    c.fillRect(0, 0, w, h);
    const noise = random(541);
    for (let j = 0; j < 3200; j++) {
      c.fillStyle = j % 2 ? "#ffe6b508" : "#03031610";
      c.fillRect(w * noise(), h * noise(), 1 + noise() * 3, 8 + noise() * 64);
    }
    c.strokeStyle = "#d5a856aa";
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(191, 0);
    c.lineTo(122, 256);
    c.lineTo(191, 512);
    c.moveTo(321, 0);
    c.lineTo(390, 256);
    c.lineTo(321, 512);
    c.stroke();
  });
  const floorMat = new T.MeshBasicMaterial({ map: floorMap });
  const oculus = actor(0, 0.28, -18.61, (o, t, hand) => {
    const u = ramp(0.315, 0.457, t);
    o.position.set(4.05 * u * hand, 0.32 + u * 2.8, -18.61);
    o.rotation.set(t * 1.24, t * 2.87, t * 5.85 * hand);
    o.scale.setScalar(0.86 + 0.24 * Math.sin(t * 20));
  });
  piece(oculus, bead, glass, 0, 0, 0, 0.52, 1, 0.52);
  piece(oculus, wire, metal, 0, 0, 0, 1.23, 1.23, 1.23, 0, 0.91);
  piece(oculus, wire, amber, 0, 0, 0, 0.98, 0.98, 0.98, 1.09);
  light(oculus, cold, 0, 0, 0.05, 3.784);
  // A continuous rail from side column to side column.
  for (let j = 0; j < 6; j++) {
    const z = -34.1 - 3.23 * j;
    const o = actor(0, 3.81, z, (o, t, hand) => {
      const swivel = 1 - ramp(0.387 + 0.017 * j, 0.57 + 0.015 * j, t);
      o.rotation.z = swivel * hand * 0.9;
      o.position.y = 3.81 + swivel * 4.5;
    });
    bar(o, wood, 0, 0, 0, 7.7, 0.45, 0.71);
    bar(o, metal, 0, -0.241, 0, 7.72, 0.053, 0.74);
    bar(o, black, 0, -0.328, 0, 7.61, 0.099, 0.67);
    for (let d of [-1, 1]) {
      bar(o, wood, d * 2.393, -0.976, 0, 2.584, 0.186, 0.4, 0, 0, -d * 0.68);
      bar(
        o,
        gilt,
        d * 2.393,
        -1.076,
        0.211,
        2.584,
        0.04,
        0.02,
        0,
        0,
        -d * 0.68,
      );
    }
  }
  // Raised gilded floor runners align under the flight path, with
  // narrow pools of amber reflected from the wall lamps.
  for (let j = 0; j < 9; j++) {
    const z = -31 - j * 3.16;
    const o = actor(0, -2.8, z, (o, t, hand) => {
      const u = 1 - ramp(0.394 + j * 0.016, 0.57 + j * 0.016, t);
      o.position.y = -2.8 - u * (3 + j * 0.41) - ramp(0.718, 0.816, t) * 3.2;
      o.rotation.set(u * 0.76, 0, hand * u * Math.sin(j) * 0.69);
    });
    bar(o, black, 0, -0.126, 0, 5.99, 0.235, 3.15);
    piece(o, plane, floorMat, 0, -0.004, 0, 5.97, 3.14, 1, -Math.PI / 2);
    for (const d of [-1, 1]) {
      bar(o, metal, d * 2.35, 0.002, 0, 0.166, 0.031, 3.158);
      bar(o, gilt, d * 2.15, 0.003, 0, 0.035, 0.022, 3.158);
      bar(o, glowMat, d * 1.96, 0.004, 0, 0.021, 0.016, 3.148);
      piece(o, plane, glow, d * 2.12, 0.036, 0, 0.852, 3.09, 1, -Math.PI / 2);
    }
  }
  // The gate swings out to uncover the destination, giving the orbit a
  // destination even in portrait where much of the aisle is off screen.
  for (const d of [-1, 1]) {
    const o = actor(0, 0, -52.3, (o, t) => {
      const u = ramp(0.557, 0.698, t) + 2 * ramp(0.709, 0.803, t);
      o.position.x = d * (1.4 + u * 2.6);
      o.rotation.y = -d * u * 1.28;
    });
    bar(o, wood, 0, 1, 0, 2.775, 8, 0.31);
    bar(o, metal, 0, 4.92, 0, 2.82, 0.153, 0.37);
    bar(o, metal, 0, -2.75, 0, 2.82, 0.133, 0.4);
    for (let k = 0; k < 2; k++) {
      bar(o, black, 0, k * 3.6 - 0.58, 0.168, 2.147, 3.241, 0.076);
      for (const sign of [-1, 1]) {
        bar(o, gilt, sign * 1.121, k * 3.6 - 0.58, 0.22, 0.053, 3.32, 0.08);
        bar(
          o,
          metal,
          0,
          k * 3.6 - 0.58 + sign * 1.65,
          0.226,
          2.247,
          0.056,
          0.07,
        );
      }
    }
    bar(o, amber, -d * 1.381, 1, 0.21, 0.029, 7.54, 0.056);
    light(o, glow, -d * 1.381, 1, 0.324, 1.26, 8.71);
  }
  // Small distant stars and moving light streaks are handled by rooms.js.
  const dynamic = new T.Matrix4();
  for (const batch of batches.values()) {
    batch.mesh = new T.InstancedMesh(
      batch.geometry,
      batch.material,
      batch.parts.length,
    );
    batch.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    batch.mesh.frustumCulled = false;
    root.add(batch.mesh);
  }
  return (t, travel, hand, bridge = 1) => {
    cracks(t, travel, hand);
    root.visible = bridge > 0 && t > 0.054 && t < 0.81;
    if (!root.visible) return;
    root.position.z = travel;
    const emerge = ramp(0.054, 0.21, t) * bridge;
    const dusk = ramp(0.36, 0.61, t);
    glow.opacity = 0.87 * emerge;
    cold.opacity = glow.opacity;
    books.color.setRGB(
      0.342 + dusk * 0.43,
      0.377 + dusk * 0.129,
      0.55 - dusk * 0.267,
    );
    for (const { o, move, z } of actors) {
      if (z + travel > 8 || z + travel < -39) continue;
      move?.(o, t, hand);
      o.updateMatrix();
    }
    for (const batch of batches.values()) {
      const { mesh, parts } = batch;
      let i = 0;
      for (const { parent, base } of parts) {
        const distance = parent.position.z + travel;
        if (distance > 8 || distance < -39) continue;
        dynamic.multiplyMatrices(parent.matrix, base);
        if (emerge < 1) dynamic.scale(pose.scale.setScalar(emerge));
        mesh.setMatrixAt(i++, dynamic);
      }
      mesh.count = i;
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
}
