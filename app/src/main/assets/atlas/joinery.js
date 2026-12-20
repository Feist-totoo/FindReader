import * as T from "./three.js";
import { texture, grain } from "./materials.js";

// Use a separate rigid assembly for each screen leaf and shelf runner. The
// mortises, pins and lattice travel with their parent during disassembly.
function assembly(parent, x, y, z, yaw = 0) {
  const leaf = new T.Group();
  parent.add(leaf);
  leaf.position.set(x, y, z);
  leaf.rotation.y = yaw;
  const groups = new Map(),
    pose = new T.Object3D();
  function rail(m, x, y, z, w, h, b, angle = 0) {
    pose.position.set(x, y, z);
    pose.rotation.set(0, 0, angle);
    pose.scale.set(w, h, b);
    pose.updateMatrix();
    if (!groups.has(m)) groups.set(m, []);
    groups.get(m).push(pose.matrix.clone());
  }
  function build() {
    for (const [m, matrices] of groups) {
      const batch = new T.InstancedMesh(
        new T.BoxGeometry(),
        m,
        matrices.length,
      );
      matrices.forEach((v, i) => batch.setMatrixAt(i, v));
      leaf.add(batch);
    }
  }
  return { rail, build, leaf };
}

function relief(map) {
  // Barycentric triangular topology excludes the unused upper corners
  // of the marble panel. The material drives its own shallow relief.
  const g = new T.BufferGeometry(),
    coords = [],
    uv = [],
    indices = [];
  const rows = 66;
  for (let j = 0; j <= rows; j++) {
    for (let k = 0; k <= j; k++) {
      const u = (k - j * 0.5) / rows,
        v = 1 - j / rows;
      const i = coords.length / 3;
      coords.push(u * 4.717, 1.549 * v, 0);
      uv.push(0.5 + u, 0.5018 + 0.497 * v);
      if (j < rows) {
        indices.push(i, i + j + 1, i + j + 2);
        if (k < j) indices.push(i, i + j + 2, i + 1);
      }
    }
  }
  g.setAttribute("position", new T.Float32BufferAttribute(coords, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return new T.Mesh(
    g,
    new T.MeshStandardMaterial({
      map,
      side: T.DoubleSide,
      displacementMap: map,
      displacementScale: 0.117,
      color: 0xbdb9b4,
      roughness: 0.77,
      metalness: 0.026,
      emissive: 0x22170f,
    }),
  );
}
export function joinery(
  style,
  shelf,
  arts,
  { box, band, group, mat, mesh, wood, brass, ink, shadow },
) {
  const sides = [-1, 1];
  if (style === 0) {
    const lacquer = mat(0x5e1913, 0.13, 0.32),
      bright = mat(0x963d21, 0.19, 0.39);
    // The side leaves fold towards the viewer, with a cut-through fret and
    // brass hinges. The rear screen leaves the city visible through its cells.
    for (const d of sides) {
      const { rail, build } = assembly(
        shelf,
        d * 2.077,
        -0.19,
        -0.302,
        -d * 0.881,
      );
      for (const b of sides) {
        rail(lacquer, b * 0.395, 0, 0, 0.089, 4.083, 0.101);
        rail(brass, b * 0.357, 0, 0.053, 0.018, 4.013, 0.019);
        rail(bright, 0, b * 1.943, 0, 0.881, 0.134, 0.125);
      }
      for (let j = -3; j <= 3; j++) {
        const y = j * 0.515;
        rail(bright, 0, y, 0.003, 0.694, 0.037, 0.057);
        for (const s of sides) {
          rail(bright, s * 0.151, y, 0.02, 0.045, 0.445, 0.065, s * 0.781);
          rail(brass, s * 0.151, y, 0.026, 0.041, 0.446, 0.04, -s * 0.781);
          rail(brass, -d * 0.416, y, 0.053, 0.104, 0.11, 0.104);
        }
      }
      build();
    }
    for (let i = -1; i < 2; i++) {
      const { rail, build } = assembly(shelf, i * 1.248, -0.1, -0.416);
      for (const d of sides) rail(lacquer, 0.594 * d, 0, 0, 0.071, 3.667, 0.11);
      for (let j = -3; j <= 3; j++) {
        for (const d of sides) {
          rail(bright, 0.28 * d, j * 0.53, 0, 0.046, 0.766, 0.073, d * 0.818);
          rail(
            lacquer,
            0.28 * d,
            j * 0.53,
            0.002,
            0.048,
            0.766,
            0.071,
            -d * 0.818,
          );
        }
      }
      build();
    }
    for (const d of sides) {
      const { rail, build } = assembly(shelf, 1.882 * d, -0.118, 0);
      rail(lacquer, 0, 0, 0, 0.202, 4.22, 0.624);
      for (const side of sides)
        rail(brass, 0.073 * side, 0, 0.318, 0.016, 4.148, 0.021);
      for (const y of [-1.623, 0.036, 1.714]) {
        rail(bright, 0, y, 0.024, 0.32, 0.194, 0.642);
        rail(brass, 0, y, 0.357, 0.103, 0.105, 0.022, Math.PI * 0.25);
      }
      rail(lacquer, 0, -2.031, 0, 0.369, 0.204, 1.007);
      build();
    }
    for (const y of [-1.73, -0.079, 1.581]) {
      const { rail, build } = assembly(shelf, 0, y, 0);
      rail(wood, 0, 0, 0, 4.41, 0.141, 0.601);
      rail(brass, 0, 0.041, 0.305, 4.39, 0.017, 0.023);
      rail(lacquer, 0, -0.084, 0, 3.74, 0.064, 0.532);
      for (const d of sides) {
        rail(bright, d * 2.093, 0, 0, 0.153, 0.227, 0.41);
        rail(brass, d * 2.091, -0.015, 0.218, 0.067, 0.061, 0.017);
        rail(lacquer, d * 1.537, -0.24, -0.034, 0.116, 0.558, 0.42, -d * 0.969);
      }
      build();
    }
    const { rail, build } = assembly(shelf, 0, 1.876, -0.047);
    rail(lacquer, 0, 0.212, 0.02, 4.33, 0.097, 0.36);
    rail(brass, 0, 0.252, 0.211, 4.331, 0.021, 0.01);
    for (let i = -5; i <= 5; i++) {
      rail(lacquer, i * 0.348, 0, 0, 0.041, 0.36, 0.12);
      for (const d of sides)
        rail(
          bright,
          i * 0.348 + d * 0.084,
          0,
          0.079,
          0.04,
          0.243,
          0.103,
          d * 0.785,
        );
    }
    for (const d of sides) {
      rail(bright, d * 2.111, 0.264, 0, 0.47, 0.087, 0.412, d * 0.338);
      rail(brass, d * 2.318, 0.35, 0, 0.11, 0.082, 0.419, d * 0.338);
    }
    build();
  } else if (style === 3) {
    const ebony = mat(0x211519, 0.29, 0.21),
      cinnabar = mat(0x892717, 0.153, 0.33);
    const paper = mat(0x987046);
    paper.map = texture(256, 256, (c, w, h) =>
      grain(c, w, h, "#cfb487", 0.672),
    );
    for (const d of sides) {
      box(shelf, ebony, d * 1.928, -0.338, 0, 0.118, 3.553, 0.504);
      box(shelf, brass, d * 1.928, -0.338, 0.264, 0.025, 3.55, 0.022);
      box(shelf, ebony, d * 1.671, -2.109, 0, 0.332, 0.405, 0.772);
      for (let j = 0; j < 2; j++) {
        const { rail, build } = assembly(
          shelf,
          0.9 * d,
          j * 1.655 - 0.901,
          -0.311,
        );
        rail(paper, 0, 0, 0, 1.813, 1.588, 0.038);
        for (let k = -3; k <= 3; k++)
          rail(ebony, k * 0.27, 0, 0.029, 0.027, 1.569, 0.029);
        for (let k = -2; k <= 2; k++)
          rail(ebony, 0, k * 0.346, 0.031, 1.809, 0.027, 0.036);
        build();
      }
    }
    for (const y of [-1.728, -0.085, 1.541]) {
      const { rail, build } = assembly(shelf, y === -0.085 ? -0.052 : 0, y, 0);
      rail(ebony, 0, 0, 0, 4.221, 0.141, 0.744);
      rail(cinnabar, 0, 0.019, 0.379, 4.223, 0.057, 0.022);
      rail(brass, 0, 0.057, 0.395, 4.222, 0.018, 0.012);
      for (const d of sides)
        rail(brass, d * 1.958, 0, 0.397, 0.204, 0.12, 0.021);
      build();
    }
    for (let j = -1; j <= 1; j++) {
      box(shelf, ebony, j * 1.255, -1.977, 0, 1.23, 0.302, 0.732);
      box(shelf, cinnabar, j * 1.255, -1.977, 0.37, 1.143, 0.197, 0.034);
      band(shelf, brass, j * 1.255, -1.977, 0.406, 0.063, 0.019);
    }
    for (const d of sides) {
      const y = d < 0 ? 1.712 : 1.951;
      box(shelf, ebony, d * 1.032, y, 0, 2.122, 0.115, 0.615);
      box(shelf, brass, d * 1.032, y + 0.053, 0.309, 2.128, 0.023, 0.028);
      box(shelf, ebony, d * 1.88, (1.541 + y) * 0.5, 0, 0.138, y - 1.51, 0.516);
      if (d > 0) {
        box(shelf, ebony, 0, 1.816, 0, 0.105, 0.389, 0.518);
        box(shelf, cinnabar, 1, 1.759, -0.25, 1.93, 0.295, 0.158);
        for (let k = 0; k < 4; k++)
          band(shelf, brass, 0.23 + k * 0.495, 1.758, -0.14, 0.083, 0.018);
      }
    }
  } else {
    const marble = mat(0xe7e2d8, 0.073, 0.576);
    marble.map = texture(512, 512, (c, w, h) => {
      grain(c, w, h, "#f7f4ed", 0.198);
      for (let j = 0; j < 8; j++) {
        c.strokeStyle = "#78696637";
        c.lineWidth = j % 3 ? 1.21 : 2.11;
        c.beginPath();
        for (let i = 0; i < 512; i += 3)
          c.lineTo(
            i,
            j * 111 -
              254 +
              i * 0.43 +
              18 * Math.sin(i * 0.031 + j) +
              5 * Math.sin(i * 0.116),
          );
        c.stroke();
      }
    });
    const lapis = mat(0x143650, 0.157, 0.46);
    box(shelf, lapis, 0, -0.16, -0.366, 4.12, 3.441, 0.117);
    for (const d of sides) {
      const { rail, build, leaf } = assembly(shelf, d * 1.999, -0.106, 0);
      mesh(
        leaf,
        new T.CylinderGeometry(0.177, 0.211, 3.499, 24),
        marble,
        0,
        0,
        0,
      );
      for (let k = 0; k < 14; k++) {
        const a = (k * Math.PI) / 7;
        rail(
          marble,
          0.181 * Math.cos(a),
          0,
          0.181 * Math.sin(a),
          0.044,
          3.284,
          0.049,
        );
      }
      for (const s of sides) {
        rail(marble, 0, s * 1.569, 0, 0.489, 0.181, 0.568);
        rail(brass, 0, s * 1.433, 0, 0.423, 0.051, 0.512);
      }
      for (const s of sides)
        band(leaf, brass, s * 0.169, 1.551, 0.301, 0.092, 0.024);
      build();
    }
    for (const y of [-2.222, -1.977, -1.73, -0.083, 1.603]) {
      const { rail, build } = assembly(shelf, 0, y, 0);
      const w = y < -1.8 ? 4.774 - 1.04 * (y + 2.19) : 4.463;
      rail(marble, 0, 0, 0, w, y === -0.083 ? 0.149 : 0.215, 0.73);
      rail(brass, 0, -0.037, 0.381, w, 0.026, 0.012);
      if (y === 1.603 || y === -1.977) {
        rail(lapis, 0, 0, 0.387, w, 0.155, 0.014);
        for (let k = -12; k <= 12; k++) {
          const x = k * 0.174;
          rail(brass, x, -0.041, 0.405, 0.126, 0.017, 0.017);
          rail(brass, x - 0.062, 0.003, 0.405, 0.016, 0.097, 0.017);
          rail(brass, x - 0.022, 0.045, 0.405, 0.093, 0.017, 0.017);
          rail(brass, x + 0.023, 0.023, 0.405, 0.016, 0.055, 0.017);
          rail(brass, x + 0.061, 0.011, 0.405, 0.089, 0.017, 0.017);
        }
      }
      build();
    }
    const head = group(shelf, 0, 1.704, 0.217);
    head.add(relief(arts));
    for (const d of sides) {
      box(
        head,
        marble,
        d * 1.196,
        0.799,
        0.017,
        2.984,
        0.137,
        0.536,
      ).rotation.z = -d * 0.581;
      box(
        head,
        brass,
        d * 1.196,
        0.807,
        0.307,
        2.959,
        0.036,
        0.043,
      ).rotation.z = -d * 0.581;
    }
  }
}
