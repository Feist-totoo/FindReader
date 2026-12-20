import * as T from "./three.js";
import { random } from "./materials.js";

// Each design owns its floor plan. Shapes in an assembly are emitted into
// the chamber's geometry batches, including repeated rails, tiles and lamps.
const dark = 0x211623,
  gild = 0xd69742,
  cedar = 0x913625,
  walnut = 0x592626,
  cream = 0xffd273,
  ember = 0xff8333;
const half = Math.PI / 2,
  tau = 2 * Math.PI,
  sides = [-1, 1];
const plain = 0,
  metal = 1,
  lit = 2,
  silk = 3,
  books = 4,
  glow = 6,
  fusuma = 7,
  paper = 8,
  tatami = 9,
  stone = 10,
  glass = 11,
  planks = 12,
  brocade = 13,
  skyGlow = 14,
  tile = 15;
export function furnishing(style, kit) {
  const { put, bar, band, bulb, pane, halo, circle, taper, cube } = kit;
  const rand = random(755 + style);
  const lamp = (x, y, z, r) => put(halo, cream, glow, x, y, z, r, r, 1);
  const orb = (c, f, x, y, z, w, h = w, b = w) =>
    put(bulb, c, f, x, y, z, w, h, b);
  const panel = (c, f, x, y, z, w, h, a = 0) =>
    put(pane, c, f, x, y, z, w, h, 1, 0, a);
  const ground = (f, c) => put(pane, c, f, 0, -2.712, -9, 24, 22, 1, -half);
  // A roof flares at the corners and recedes in tiers, each with a lit gallery.
  function pagoda(x, y, z, w, stories) {
    const darkRoof = 0x1f2c49;
    const dy = w * 0.33;
    for (let j = 0; j < stories; j++) {
      const b = w * (1 - j * 0.085),
        top = y + j * dy;
      bar(walnut, plain, x, top - 0.16 * dy, z, b * 0.68, dy, 1.1);
      for (let i = -3; i <= 3; i++) {
        bar(
          rand() < 0.28 ? 0x934324 : 0xffae48,
          lit,
          x + i * b * 0.089,
          top,
          z + 0.563,
          b * 0.064,
          dy * 0.48,
          0.066,
        );
      }
      for (const d of sides)
        for (let m = 0; m < 5; m++) {
          const u = (m + 0.5) / 5;
          const pitch = d * (-0.28 + 0.76 * u ** 4);
          const e = x + d * b * 0.55 * u,
            h = top + dy * (0.67 - 0.42 * u + 0.23 * u ** 5);
          bar(darkRoof, plain, e, h, z, b * 0.14, b * 0.055, 1.63, 0, 0, pitch);
          bar(
            0xec9344,
            lit,
            e,
            h - b * 0.026,
            z + 0.825,
            b * 0.128,
            0.036,
            0.062,
            0,
            0,
            pitch,
          );
        }
      for (const d of sides)
        orb(ember, lit, x + d * b * 0.44, top - 0.11, z + 0.7, 0.134, 0.235);
    }
    band(gild, metal, x, y + dy * stories, z, 0.077, dy, 0.077);
  }
  if (style === 0) {
    ground(planks, walnut);
    // Skyline at three distinct distances below a sky of floating lanterns.
    for (let j = 0; j < 2; j++)
      for (let i = -9; i <= 9; i++) {
        const x = i * 3.6 + rand(),
          z = -27 - j * 8 - rand() * 2;
        const h = rand() * 2.4 + 1.24 + j * 1.3;
        bar(0x293049, plain, x, h * 0.5 - 6.96, z, 3.52, h + 12, 2.1);
        for (let k = -2; k < 3; k++)
          bar(
            rand() < 0.36 ? 0x844433 : 0xffb55c,
            lit,
            x + k * 0.646,
            h - 1.89,
            z + 1.115,
            0.28 + rand() * 0.15,
            0.213 + rand() * 0.2,
            0.1,
          );
        bar(0x151e31, plain, x, h - 0.92, z, 3.88, 0.339, 2.61);
      }
    pagoda(-11.1, -1.42, -20, 5.71, 4);
    pagoda(7.72, -1.49, -23.65, 5.46, 5);
    pagoda(14.59, -1.57, -18.3, 6.2, 3);
    pagoda(-4.71, -1.2, -21, 3.98, 6);
    const lampShape = new T.CylinderGeometry(0.52, 0.364, 1, 8);
    for (let i = 0; i < 120; i++) {
      const far = i > 39;
      const z = far ? 17 + rand() * 17 : 8.8 + rand() * 9;
      const x = (rand() - 0.5) * z * 2.38,
        y = (rand() * 1.27 - 0.04) * z;
      const r = far ? 0.083 + rand() * 0.26 : 0.187 + rand() * 0.239;
      put(
        lampShape,
        ember,
        paper,
        x,
        y,
        -z,
        r,
        r * 1.36,
        r,
        0,
        rand(),
        (rand() - 0.5) * 0.42,
      );
      put(halo, ember, skyGlow, x, y, -z, r * 4.28, r * 4.28, 1);
    }
    // The silk falls hang from a common beam just over the open terrace.
    bar(cedar, plain, 0, 5.55, -5.979, 16.1, 0.49, 0.43);
    bar(gild, metal, 0, 5.34, -5.733, 16.14, 0.052, 0.06);
    for (const d of sides) {
      band(gild, metal, 1.99 * d, 5.325, -5.701, 0.244, 0.153, 0.244);
      orb(0x972617, plain, 1.99 * d, 5.176, -5.701, 0.217, 0.309);
      band(gild, metal, 1.99 * d, 4.919, -5.701, 0.048, 0.312, 0.048);
    }
    // Wraparound balcony with low bracketed rails, no colonnade.
    for (let i = -8; i <= 8; i++) {
      const x = i * 1.49;
      bar(cedar, plain, x, -1.74, -9.52, 0.191, 1.94, 0.191);
      bar(gild, metal, x, -0.883, -9.52, 0.294, 0.072, 0.291);
      orb(gild, metal, x, -0.71, -9.52, 0.22, 0.29);
      if (i === 8) continue;
      for (let k = 0; k < 4; k++)
        bar(
          walnut,
          plain,
          x + 0.19 + 0.37 * k,
          -1.86,
          -9.52,
          0.069,
          1.02,
          0.085,
        );
      for (const d of sides)
        bar(
          cedar,
          plain,
          x + 0.745 + d * 0.231,
          -1.694,
          -9.429,
          0.079,
          0.72,
          0.091,
          0,
          0,
          d * 0.79,
        );
    }
    for (const y of [-1.116, -1.371, -2.287]) {
      bar(cedar, plain, 0, y, -9.52, 24, 0.15, 0.22);
      bar(gild, metal, 0, y + 0.08, -9.52, 24, 0.021, 0.228);
    }
    for (const d of sides) {
      // Silk strips and tasselled eave lanterns outside the open centre.
      for (let i = 0; i < 14; i++) {
        const a = i / 13,
          x = d * (1.876 + a * 5.39),
          y = 5.38 - 1.99 * Math.sin(a * 2.26);
        bar(
          i % 2 ? 0x872128 : 0xbe3a26,
          plain,
          x,
          y,
          -5.95,
          0.51,
          0.66,
          0.142,
          0,
          0,
          -d * 0.72 * Math.cos(a * 2.26),
        );
        bar(
          gild,
          metal,
          x,
          y - 0.33,
          -5.87,
          0.53,
          0.046,
          0.061,
          0,
          0,
          -d * 0.72 * Math.cos(a * 2.26),
        );
      }
      for (let i = 0; i < 3; i++) {
        const x = d * (2.77 + i * 1.68),
          y = (d > 0 ? 3.03 : 3.44) - i * 0.46,
          z = -6.97 + i * 0.23;
        band(dark, plain, x, y + 1.76, z, 0.028, 3.69, 0.028);
        orb(0xed2309, lit, x, y, z, 0.71, 0.921);
        for (let j = -3; j <= 3; j++)
          band(
            j % 3 === 0 ? gild : 0x58110a,
            metal,
            x,
            y + j * 0.119,
            z,
            0.714 * Math.sqrt(1 - (j * 0.246) ** 2),
            0.034,
            0.714 * Math.sqrt(1 - (j * 0.246) ** 2),
          );
        band(cream, lit, x, y - 0.743, z, 0.038, 0.676, 0.038);
        band(cedar, plain, x, y - 0.986, z, 0.117, 0.33, 0.117);
        lamp(x, y, z + 0.38, 1.47);
      }
      const x = d * 3.721,
        z = d === -1 ? -6.561 : -7.48;
      bar(cedar, plain, x, -1.591, z, 2.16, 0.147, 1.19);
      bar(gild, metal, x, -1.642, z, 2.16, 0.057, 1.219);
      for (const u of sides)
        for (const v of sides)
          bar(
            walnut,
            plain,
            x + u * 0.834,
            -2.16,
            z + v * 0.406,
            0.155,
            1.07,
            0.141,
          );
      orb(0x8ebac8, metal, x + d * 0.29, -1.171, z, 0.55, 0.706);
      band(0x386d7c, metal, x + d * 0.29, -1.446, z, 0.313, 0.129, 0.313);
      band(0x892414, plain, x + d * 0.29, -0.723, z, 0.301, 0.105, 0.301);
      // Tapered lamps mark the far ends of the banquet tables.
      const u = x + d * 0.805;
      bar(0xffb752, lit, u, -1.018, z - 0.114, 0.35, 0.821, 0.368);
      for (const side of sides) {
        bar(
          walnut,
          plain,
          u,
          -1.018 + side * 0.436,
          z - 0.114,
          0.478,
          0.091,
          0.486,
        );
        bar(
          walnut,
          plain,
          u + 0.181 * side,
          -1.018,
          z + 0.083,
          0.029,
          0.856,
          0.053,
        );
      }
      lamp(u, -1.017, z + 0.155, 1.64);
      band(gild, metal, x + d * 0.29, -0.826, z, 0.21, 0.215, 0.21);
      for (let i = 0; i < 3; i++)
        put(
          taper,
          0xf5e4bd,
          metal,
          x - 0.55 + 0.48 * i,
          -1.411,
          z + 0.35,
          0.188,
          0.199,
          0.188,
        );
      band(walnut, plain, x - 0.31 * d, -2.096, z + 1, 0.753, 0.18, 0.753);
      for (const u of sides)
        bar(
          cedar,
          plain,
          x - 0.31 * d + u * 0.21,
          -2.42,
          z + 1,
          0.12,
          0.62,
          0.144,
        );
    }
  }
  if (style === 3) {
    ground(tatami, 0xb99c63);
    // A raised audience platform, stepped lacquer sill, and sliding gold paintings.
    for (let j = 0; j < 3; j++) {
      bar(dark, plain, 0, -2.608 + j * 0.197, -10.25 - j * 0.21, 16, 0.21, 5.7);
      bar(
        gild,
        metal,
        0,
        -2.529 + j * 0.197,
        -7.397 - j * 0.21,
        16,
        0.033,
        0.046,
      );
    }
    bar(0x986a3a, plain, 0, 1.82, -12.8, 18, 9, 0.15);
    panel(cream, fusuma, 0, 1.891, -12.622, 16.65, 8.041);
    for (let i = -4; i <= 4; i++) {
      const x = i * 2.082;
      bar(dark, plain, x, 1.91, -12.52, 0.073, 8.164, 0.105);
      for (const d of sides) {
        orb(0x201918, plain, x + d * 0.144, -0.42, -12.441, 0.143, 0.18, 0.036);
        orb(gild, metal, x + d * 0.144, -0.42, -12.407, 0.078, 0.11, 0.028);
      }
    }
    for (const d of sides) {
      for (let j = 0; j < 7; j++) {
        const x = d * (6.87 + (j % 2) * 0.151),
          z = -11.87 + j * 1.411;
        const a = -d * half + (j % 2 ? 0.245 : -0.245);
        bar(0x553020, plain, x, 1.74, z, 0.24, 8.71, 1.62);
        panel(0xf8c685, silk, x - d * 0.27, 1.8, z, 1.59, 7.72, a);
        for (let k = 0; k < 4; k++)
          bar(
            dark,
            plain,
            x - d * 0.47,
            1.8,
            z - 0.71 + 0.35 * k,
            0.048,
            7.74,
            0.047,
          );
        for (let k = 0; k < 14; k++)
          bar(
            walnut,
            plain,
            x - d * 0.49,
            -1.871 + 0.561 * k,
            z,
            0.071,
            0.042,
            1.42,
          );
      }
      for (const y of [-1.974, 5.85, 6.11, 7.39]) {
        bar(dark, plain, 0, y, -12.29, 16.32, 0.184, 0.389);
        bar(gild, metal, 0, y + 0.081, -12.085, 16.32, 0.045, 0.053);
      }
      // Suspended purple curtains and gold clan medallions.
      for (const x of [3.68, 5.63]) {
        const z = -9.14;
        panel(0x391b47, brocade, d * x, 4.07, z, 1.413, 5.077);
        for (const s of sides)
          bar(
            gild,
            metal,
            d * x + s * 0.691,
            4.067,
            z + 0.018,
            0.036,
            5.081,
            0.031,
          );
        bar(gild, metal, d * x, 1.65, z + 0.03, 1.41, 0.063, 0.053);
        put(circle, gild, metal, d * x, 3.31, z + 0.047, 0.443, 0.443, 0.443);
        for (let k = 0; k < 3; k++) {
          const a = (k * tau) / 3;
          put(
            bulb,
            0xffcc71,
            metal,
            d * x + 0.181 * Math.sin(a),
            3.31 + 0.181 * Math.cos(a),
            z + 0.056,
            0.292,
            0.336,
            0.034,
            0,
            0,
            -a,
          );
        }
      }
      // Paper floor lamps with black square frames.
      for (const [x, z] of [
        [3.035, -6.896],
        [5.43, -8.32],
      ]) {
        const h = z < -7 ? -0.89 : -1.43;
        bar(dark, plain, d * x, h - 0.88, z, 0.666, 0.13, 0.657);
        bar(dark, plain, d * x, h - 0.568, z, 0.118, 0.63, 0.121);
        bar(0xffc163, lit, d * x, h, z, 0.446, 0.864, 0.418);
        for (const s of sides) {
          bar(dark, plain, d * x, h + s * 0.441, z, 0.619, 0.088, 0.643);
          bar(
            dark,
            plain,
            d * x + s * 0.224,
            h,
            z + 0.213,
            0.033,
            0.842,
            0.036,
          );
        }
        for (let j = -2; j <= 2; j++)
          bar(
            walnut,
            plain,
            d * x,
            h + j * 0.144,
            z + 0.214,
            0.454,
            0.021,
            0.024,
          );
        lamp(d * x, h, z + 0.321, 2.53);
      }
      bar(dark, plain, d * 4.56, -1.565, -7.96, 2.08, 0.187, 0.82);
      for (const s of sides)
        bar(
          walnut,
          plain,
          d * 4.56 + s * 0.68,
          -1.85,
          -7.96,
          0.162,
          0.54,
          0.63,
        );
    }
    // Kabuto helmet on a stand and a paired sword rack.
    orb(0x1e2630, metal, -4.59, -0.756, -7.94, 1.22, 1.085, 0.98);
    for (let i = 0; i < 4; i++)
      band(
        i % 2 ? walnut : dark,
        plain,
        -4.59,
        -0.812 - 0.136 * i,
        -7.94,
        1.39 + i * 0.097,
        0.119,
        1.03,
      );
    for (const d of sides) {
      bar(
        gild,
        metal,
        -4.59 + d * 0.379,
        -0.202,
        -7.411,
        0.149,
        1.101,
        0.104,
        0,
        0,
        -d * 0.713,
      );
      bar(
        gild,
        metal,
        -4.59 + d * 0.786,
        0.316,
        -7.402,
        0.086,
        0.476,
        0.096,
        0,
        0,
        -d * 0.472,
      );
      bar(
        0x172032,
        metal,
        -4.59 + d * 0.75,
        -0.804,
        -7.68,
        0.285,
        0.471,
        0.33,
        0,
        0,
        d * 0.47,
      );
      for (let m = 0; m < 4; m++)
        orb(gild, metal, -4.59 + d * (0.12 + m * 0.153), -0.81, -7.268, 0.074);
      bar(dark, plain, 4.56 + d * 0.391, -0.932, -7.94, 0.098, 1.19, 0.112);
    }
    orb(gild, metal, -4.59, -0.51, -7.351, 0.318, 0.318, 0.115);
    for (let i = 0; i < 2; i++) {
      bar(
        0x251322,
        metal,
        4.56,
        -0.61 - i * 0.39,
        -7.83,
        2.12,
        0.101,
        0.097,
        0,
        0,
        0.112,
      );
      bar(gild, metal, 3.978, -0.667 - i * 0.39, -7.826, 0.045, 0.267, 0.201);
      for (let k = 0; k < 4; k++)
        bar(
          cream,
          metal,
          3.544 + k * 0.091,
          -0.715 - i * 0.39,
          -7.77,
          0.031,
          0.102,
          0.034,
        );
    }
    // Painted coffered ceiling rather than tall architectural supports.
    bar(0x6a3225, plain, 0, 6.919, -7, 16, 0.245, 12);
    for (let i = -5; i <= 5; i++)
      bar(dark, plain, i * 1.378, 6.704, -7, 0.163, 0.212, 12);
    for (let i = 0; i < 9; i++) {
      bar(dark, plain, 0, 6.63, -1.47 - 1.38 * i, 16, 0.256, 0.162);
      bar(gild, metal, 0, 6.489, -1.47 - 1.38 * i, 16, 0.033, 0.131);
      for (let j = -5; j < 5; j++)
        band(
          gild,
          metal,
          0.69 + 1.378 * j,
          6.731,
          -2.16 - 1.38 * i,
          0.423,
          0.123,
          0.423,
        );
    }
    for (let j = -9; j <= 9; j++)
      bar(
        j % 2 ? gild : cedar,
        metal,
        j * 0.72,
        6.433,
        -12,
        0.425,
        0.425,
        0.114,
        0,
        0,
        0.786,
      );
  }
  if (style === 1) {
    // Each bay is a chord of the rotunda. Railings and gallery floors project
    // inwards, so the front rim occludes the rows on the storey below.
    ground(tile, 0x513227);
    const N = 24,
      r = 8.59,
      zc = -2.54;
    const at = (a, r) => [Math.sin(a) * r, zc - Math.cos(a) * r];
    for (let j = -8; j <= 8; j++) {
      const a = (j * tau) / N,
        [x, z] = at(a, r);
      const piece = (c, f, R, y, w, h, b, offs = 0) => {
        const [X, Z] = at(a + offs, R);
        bar(c, f, X, y, Z, w, h, b, 0, -a - offs);
      };
      for (let floor = 0; floor < 4; floor++) {
        const y = -2.67 + floor * 3.774;
        const window =
          floor > 0 &&
          (j === 0 || (Math.abs(j) === 1 && floor > 1) || Math.abs(j) === 4);
        panel(
          window ? 0x445ba1 : walnut,
          window ? glass : books,
          x,
          y + 1.851,
          z,
          2.32,
          3.76,
          -a,
        );
        if (!window)
          for (let k = 1; k < 8; k++)
            piece(
              0x5a3323,
              plain,
              r - 0.051,
              y + 0.459 * k,
              2.29,
              0.074,
              0.158,
            );
        piece(
          0x603724,
          plain,
          r - 0.068,
          y + 1.843,
          0.179,
          3.78,
          0.36,
          (tau / N) * 0.5,
        );
        if (window)
          piece(0xbb7e4a, metal, r - 0.126, y + 1.916, 0.053, 3.75, 0.14);
        if (floor === 0) {
          piece(0x502020, plain, r - 0.093, -2.437, 2.314, 0.561, 0.29);
          piece(gild, metal, r - 0.253, -2.153, 2.32, 0.031, 0.141);
          if (j > 0 && j % 2 === 0) {
            const [L, Z] = at(a, r - 1.214);
            band(0xa97232, metal, L, -1.531, Z, 0.14, 2.36, 0.14);
            band(gild, metal, L, -2.566, Z, 0.713, 0.192, 0.713);
            for (let k = -1; k <= 1; k++) {
              const u = L + k * 0.326;
              bar(gild, metal, u, -0.417, Z, 0.077, 0.795, 0.079);
              orb(cream, lit, u, 0.081, Z, 0.105, 0.239);
              lamp(u, 0.08, Z + 0.081, 1.374);
            }
            bar(gild, metal, L, -0.653, Z, 0.745, 0.066, 0.128);
          }
          continue;
        }
        piece(0x3a1b1b, plain, r - 1.139, y, 2.303, 0.29, 2.345);
        piece(0x844025, plain, r - 2.311, y, 1.89, 0.465, 0.136);
        for (const h of [-0.18, 0.196, 1.099])
          piece(gild, metal, r - 2.383, y + h, 1.86, 0.075, 0.085);
        for (let k = -3; k <= 3; k++)
          piece(
            0x805235,
            plain,
            r - 2.298,
            y + 0.631,
            0.055,
            0.871,
            0.071,
            k * 0.036,
          );
        if (j % 2 === 0) {
          const [lx, lz] = at(a, r - 2.393);
          band(gild, metal, lx, y + 0.252, lz, 0.217, 0.199, 0.217);
          orb(0xffbb5b, lit, lx, y + 0.503, lz, 0.147, 0.389);
          lamp(lx, y + 0.513, lz + 0.13, 1.42);
        }
      }
      if (Math.abs(j) === 2 || Math.abs(j) === 5) {
        const [bx, bz] = at(a, r - 2.439);
        panel(0x971525, brocade, bx, 4.52, bz, 1.28, 5.99, -a);
        put(
          circle,
          gild,
          metal,
          bx,
          3.69,
          bz + 0.078,
          0.426,
          0.426,
          0.426,
          0,
          -a,
        );
        piece(0xd69546, metal, r - 2.581, 3.69, 0.428, 0.428, 0.076);
      }
    }
    // A timber stair climbs around the outside of the reading well.
    for (let i = 0; i < 26; i++) {
      const a = -1.087 + i * 0.0282,
        y = -2.596 + i * 0.149;
      for (const [h, w, b, th, c, R] of [
        [0, 0.218, 1.398, 0.157, 0x935c31, 6.08],
        [0.944, 0.237, 0.12, 0.133, gild, 5.38],
        [0.914, 0.233, 0.116, 0.152, walnut, 5.38],
        [0.464, 0.063, 0.066, 0.932, 0x906337, 5.38],
        [0.449, 0.085, 0.072, 0.084, gild, 5.38],
      ]) {
        const [x, z] = at(a, R);
        bar(c, c === gild ? metal : plain, x, y + h, z, w, th, b, 0, -a);
      }
    }
    // Two-tier wheel chandelier with chains and individual taper flames.
    const z = -8.26;
    for (let j = 0; j < 2; j++) {
      const y = 3.513 + j * 1.267,
        r = 1.96 - j * 0.683;
      for (const q of [-0.077, 0.077])
        put(circle, gild, metal, 0, y + q, z, r, r, r, half);
      for (let k = 0; k < 16; k++) {
        const a = (k * tau) / 16,
          x = r * Math.cos(a),
          Z = z + r * Math.sin(a);
        band(cream, plain, x, y + 0.262, Z, 0.072, 0.48, 0.072);
        orb(0xffde7d, lit, x, y + 0.55, Z, 0.074, 0.182);
        lamp(x, y + 0.57, Z + 0.05, 0.749);
        if (k % 4 === 0) bar(gild, metal, x, y + 3.29, Z, 0.039, 6.62, 0.039);
      }
    }
  }
  if (style === 5) {
    const limestone = 0xe2cfb6,
      white = 0xf6e7d1;
    ground(tile, 0xded2bc);
    // Fluted shafts, separate capitals and bronze votive bowls around an
    // open, sunlit peristyle. The floor continues beyond the stair.
    for (let i = 0; i < 3; i++)
      bar(
        limestone,
        stone,
        0,
        -2.637 + i * 0.13,
        -11.69 - i * 0.6,
        23,
        0.144,
        5.87,
      );
    for (const d of sides) {
      for (let j = 0; j < 4; j++) {
        const x = d * (4.036 + j * 1.586),
          z = -6.45 - j * 3.5;
        bar(limestone, stone, x, -2.435, z, 1.68, 0.548, 1.732);
        for (let k = 0; k < 3; k++)
          band(
            k === 2 ? gild : white,
            k === 2 ? metal : stone,
            x,
            -2.099 + k * 0.131,
            z,
            1.493 - 0.125 * k,
            0.129,
            1.493 - 0.125 * k,
          );
        band(limestone, stone, x, 1.92, z, 1.137, 7.533, 1.137);
        for (let k = 0; k < 18; k++) {
          const a = (k * tau) / 18;
          band(
            white,
            stone,
            x + 0.556 * Math.cos(a),
            1.94,
            z + 0.556 * Math.sin(a),
            0.121,
            7.414,
            0.121,
          );
        }
        put(taper, white, stone, x, 5.887, z, 1.736, 0.514, 1.736);
        bar(white, stone, x, 6.284, z, 1.978, 0.33, 1.949);
        bar(gild, metal, x, 6.437, z, 1.984, 0.067, 1.957);
      }
      bar(
        limestone,
        stone,
        6.56 * d,
        7.13,
        -11.86,
        2.415,
        1.437,
        16.89,
        0,
        -d * 0.425,
      );
      for (let k = 0; k < 2; k++) {
        const x = d * (3.281 + k * 3.363),
          z = -7.034 - 6.55 * k;
        bar(limestone, stone, x, -2.361, z, 1.22, 0.722, 1.18);
        band(0x7a4527, metal, x, -1.427, z, 0.314, 1.226, 0.314);
        put(taper, gild, metal, x, -0.842, z, 1.293, 0.577, 1.293);
        band(dark, plain, x, -0.548, z, 1.366, 0.122, 1.366);
        for (let i = -2; i <= 2; i++)
          orb(
            0xf76d17,
            lit,
            x + 0.133 * i,
            -0.323,
            z,
            0.156,
            0.733 - rand() * 0.437,
            0.162,
          );
        lamp(x, -0.171, z + 0.31, 2.394);
      }
    }
    bar(limestone, stone, 0, 7.65, -13.16, 16.036, 0.861, 0.711);
    bar(gild, metal, 0, 7.301, -12.758, 16.099, 0.069, 0.096);
    for (let j = -5; j <= 5; j++) {
      bar(
        j % 2 ? white : limestone,
        stone,
        j * 1.91,
        8.076,
        -8.913,
        1.884,
        0.427,
        9.282,
      );
      bar(0x1e5572, plain, j * 1.91, 7.732, -12.773, 1.746, 0.35, 0.119);
    }
    for (let i = 0; i < 24; i++) {
      const x = (i - 12) * 1.72,
        z = -22 - rand() * 11;
      const h = 0.934 + rand() * 0.736;
      bar(0xd1d7d1, stone, x, -2.162, z, 1.76, h, 1.593);
      if (i % 3 === 0)
        orb(0x28789d, metal, x, -2.173 + h * 0.51, z, 1.43, 1.51);
    }
  }
}
