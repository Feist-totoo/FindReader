import { quickDial } from "./quick-dial.js";
import { museumQuick } from "./museum-quick.js";
import {
  advanceWatch,
  createWatch,
  flightMs,
  openingMs,
  frameDelta,
} from "./watch-motion.js";
import { lens } from "./lens.js";
import { track, ramp } from "./voyage.js";
import * as T from "./three.js";
import {
  mod,
  random,
  texture,
  grain,
  center,
  cover,
  binding,
  placard,
} from "./materials.js";

import { library, moulding } from "./scenery.js";
import { worlds } from "./worlds.js";
import { joinery } from "./joinery.js";
const ease = (t) => t * t * (3 - 2 * t),
  clamp = (t) => Math.max(0, Math.min(1, t));
function disposeTree(root) {
  const assets = new Set();
  root.traverse((o) => {
    if (o.isInstancedMesh) assets.add(o);
    if (o.geometry) assets.add(o.geometry);
    if (o.material) {
      assets.add(o.material);
      if (o.material.map && !o.material.map.userData.shared)
        assets.add(o.material.map);
    }
  });
  assets.forEach((x) => x.dispose());
  root.removeFromParent();
}
function group(p, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  g.position.set(x, y, z);
  p.add(g);
  return g;
}
function mat(color, metalness = 0.1, roughness = 0.65) {
  return new T.MeshStandardMaterial({ color, metalness, roughness });
}
function mesh(p, geo, m, x, y, z) {
  const o = new T.Mesh(geo, m);
  o.position.set(x, y, z);
  p.add(o);
  return o;
}
function box(p, m, x, y, z, w, h, d) {
  return mesh(p, new T.BoxGeometry(w, h, d), m, x, y, z);
}
function panel(p, map, x, y, z, w, h, lit = false) {
  return mesh(
    p,
    new T.PlaneGeometry(w, h),
    lit
      ? new T.MeshStandardMaterial({ map })
      : new T.MeshBasicMaterial({ map }),
    x,
    y,
    z,
  );
}
function band(p, m, x, y, z, r, width, start = 0, arc = Math.PI * 2) {
  const g = mesh(p, new T.TorusGeometry(r, width, 6, 56, arc), m, x, y, z);
  g.rotation.z = start;
  return g;
}
function softGlow(p, x, y, z, w, h, color) {
  const map = texture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, color);
    g.addColorStop(1, "#00000000");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  const o = panel(p, map, x, y, z, w, h);
  Object.assign(o.material, {
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });
  return o;
}
export function shelfPlan(n) {
  const roomCount = worlds.length,
    capacity = 5;
  const count = Math.max(roomCount, Math.ceil(n / capacity));
  // Very small collections can visit every room; larger ones have disjoint ranges.
  const boundary = (i) =>
    n <= roomCount * capacity
      ? Math.floor((i * n) / roomCount)
      : Math.min(n, i * capacity);
  return Array.from({ length: count }, (_, i) => ({
    first: n < roomCount ? 0 : boundary(i),
    end: n < roomCount ? Math.min(capacity, n) : boundary(i + 1),
    name: worlds[i % roomCount][0],
  }));
}
export function swipe(dx, dy, w, h) {
  const vertical = Math.abs(dy) >= Math.abs(dx);
  const distance = vertical ? dy : dx;
  return Math.abs(distance) > Math.min(66, (vertical ? h : w) * 0.105)
    ? -Math.sign(distance)
    : 0;
}
function room(p, serial, range, books, atlas) {
  const style = serial % worlds.length,
    [name, , tint, gold, light, bg] = worlds[style],
    rand = random(55 + serial * 127);
  const wood = mat(tint),
    brass = mat(gold, 0.44, 0.36),
    shadow = mat(bg),
    glow = new T.MeshBasicMaterial({ color: light }),
    ink = mat(0x19202a),
    frame = group(p),
    shelf = group(p),
    sides = [-1, 1];
  wood.map = texture(256, 256, (c, w, h) => grain(c, w, h, "#f9ecdd", 1.5));
  const custom = style === 0 || style === 3 || style === 5;
  const carve = custom ? null : moulding(shelf, atlas.frieze, style);
  const pool = softGlow(frame, 0, -2.29, 0, 7.1, 3.72, "#090300ff");
  pool.material.blending = T.NormalBlending;
  pool.rotation.x = -Math.PI / 2;
  if (!custom) {
    box(shelf, shadow, 0, -2.26, 0, 4.54, 0.13, 1.16);
    box(shelf, wood, 0, -2.16, 0, 4.39, 0.077, 1.04);
  }
  const reflection = softGlow(frame, 0, -2.33, 0, 6.75, 5.3, "#120704ee");
  reflection.rotation.x = -Math.PI / 2;
  reflection.material.blending = T.NormalBlending;
  if (!custom) carve(0, -2.254, 0.583, 4.52, 0.124, 7);
  const ledge = (x, y, w, z = 0) => {
    box(shelf, wood, x, y, z, w, 0.141, 0.69);
    box(shelf, shadow, x, y - 0.012, z + 0.359, w + 0.02, 0.127, 0.026);
    carve(x, y - 0.012, z + 0.374, w, 0.132, Math.round(w / 0.79));
    box(shelf, brass, x, y + 0.061, z + 0.361, w + 0.041, 0.018, 0.045);
    box(shelf, brass, x, y - 0.084, z + 0.359, w + 0.041, 0.013, 0.029);

    box(shelf, shadow, x, y - 0.082, z, w - 0.09, 0.049, 0.57);
  };
  const pillar = (parent, x, y, z, h, r, material) => {
    mesh(parent, new T.CylinderGeometry(r * 0.83, r, h, 18), material, x, y, z);
    for (const d of sides) {
      box(parent, material, x, y + d * h * 0.5, z, r * 2.85, 0.13, r * 2.85);
      mesh(
        parent,
        new T.CylinderGeometry(r * 1.28, r * 1.22, 0.07, 18),
        brass,
        x,
        y + d * (h * 0.5 - 0.14),
        z,
      );
    }
  };
  function pointed(x, y, z, r, thick, m) {
    for (let d of sides) {
      const path = new T.QuadraticBezierCurve3(
        new T.Vector3(x + d * r, y, z),
        new T.Vector3(x + d * r, y + r * 0.78, z),
        new T.Vector3(x, y + r * 1.22, z),
      );
      mesh(frame, new T.TubeGeometry(path, 25, thick, 9, false), m, 0, 0, 0);
    }
  }
  if (custom) {
    joinery(style, shelf, atlas.arts, {
      box,
      band,
      group,
      mat,
      mesh,
      wood,
      brass,
      ink,
      shadow,
    });
  } else {
    // Recessed, locally lit niches. Darken the joinery where the rails meet.
    const backMap = texture(512, 256, (c, w, h) => {
      grain(
        c,
        w,
        h,
        ["#51231a", "#432720", "#0c2d41", "#211514", "#422219"][style],
        0.57,
      );
      const light = c.createRadialGradient(256, 100, 4, 256, 150, 276);
      light.addColorStop(0, "#ffbf6855");
      light.addColorStop(0.7, "#33180947");
      light.addColorStop(1, "#000008a7");
      c.fillStyle = light;
      c.fillRect(0, 0, w, h);
      const g = c.createLinearGradient(0, 0, 0, h);
      for (let [k, col] of [
        [0, "#110800ef"],
        [0.2, "#130b0511"],
        [0.78, "#0000"],
        [1, "#080000dc"],
      ])
        g.addColorStop(k, col);
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      c.strokeStyle = "#dfb16968";
      c.lineWidth = 2;
      c.strokeRect(14, 14, w - 28, h - 28);
      c.lineWidth = 1;
      c.strokeRect(20, 20, w - 40, h - 40);
    });
    for (const y of [0.72, -0.91]) panel(shelf, backMap, 0, y, -0.286, 4, 1.68);
    for (const d of sides) {
      box(shelf, wood, d * 1.977, -0.25, -0.015, 0.205, 3.86, 0.64);
      carve(d * 1.98, -0.24, 0.317, 3.74, 0.196, 4, (d * Math.PI) / 2);
    }

    if (style === 1) {
      for (const d of sides) {
        pillar(shelf, d * 1.995, -0.3, 0.01, 3.72, 0.162, wood);
        for (let i = -2; i <= 2; i++)
          box(
            shelf,
            brass,
            d * 1.995 + i * 0.04,
            -0.28,
            0.153,
            0.013,
            3.2,
            0.014,
          );
      }
      band(shelf, wood, 0, 1.28, -0.44, 2.03, 0.17, 0, Math.PI).scale.y = 0.68;
      for (let j = 0; j < 3; j++)
        band(
          shelf,
          brass,
          0,
          1.28,
          -0.226,
          1.9 + j * 0.091,
          0.019,
          0,
          Math.PI,
        ).scale.y = 0.68;
      for (let j = -1; j <= 1; j++)
        band(shelf, brass, j * 1.27, 0.98, -0.22, 0.58, 0.027, 0, Math.PI);
      ledge(0, 1.61, 4.45);
      box(shelf, wood, 0, 1.772, 0, 4.215, 0.21, 0.55);
      carve(0, 1.769, 0.291, 4.204, 0.203, 4);
    } else if (style === 2) {
      for (const d of sides) {
        box(shelf, wood, d * 2, -0.23, 0, 0.37, 4, 0.54);
        carve(d * 2, -0.23, 0.327, 3.894, 0.334, 3, (d * Math.PI) / 2);
        for (const x of [1.8, 2.2])
          box(shelf, brass, d * x, -0.16, 0.3, 0.035, 4, 0.05);
      }
      pointed(0, 0.64, 0.03, 1.94, 0.213, wood);
      pointed(0, 0.64, 0.26, 1.94, 0.037, brass);
      box(shelf, wood, 0, 1.612, 0, 4.42, 0.27, 0.637);
      carve(0, 1.612, 0.359, 4.4, 0.28, 3);
    } else {
      // Batter-sided pylon, bundled papyrus shafts and a winged solar disc.
      for (const d of sides) {
        {
          const hh = 3.85,
            r = 0.171;
          const g = group(shelf, d * 2, -0.28, 0);
          mesh(
            g,
            new T.CylinderGeometry(r * 0.73, r * 1.1, hh, 18),
            wood,
            0,
            0,
            0,
          );
          mesh(
            g,
            new T.CylinderGeometry(r * 1.64, r * 0.81, 0.46, 20),
            brass,
            0,
            hh / 2 - 0.19,
            0,
          );
          for (let j = 0; j < 5; j++)
            mesh(
              g,
              new T.CylinderGeometry(r * 1.07, r * 1.07, 0.07, 18),
              j % 2 ? brass : ink,
              0,
              -hh * 0.4 + j * 0.074,
              0,
            );
          for (let j = -3; j <= 3; j++)
            box(g, brass, j * r * 0.214, 0, r * 0.86, 0.011, hh * 0.65, 0.01);
        }
        for (let k = 0; k < 11; k++) {
          const feather = box(
            shelf,
            k % 3 === 1 ? wood : brass,
            d * (0.34 + 0.15 * k),
            2.01 - 0.018 * k,
            0.03,
            0.138,
            0.61 - 0.027 * k,
            0.086,
          );
          feather.rotation.z = -d * (0.21 + 0.07 * k);
        }
      }
      ledge(0, 1.58, 4.51);
      mesh(
        shelf,
        new T.CylinderGeometry(0.42, 0.42, 0.15, 48),
        glow,
        0,
        2.09,
        0.19,
      ).rotation.x = Math.PI / 2;
      band(shelf, brass, 0, 2.09, 0.29, 0.46, 0.046);
      softGlow(shelf, 0, 2.1, 0.32, 2.3, 2.3, "#ffad41aa");
    }
  }
  const count = range.end - range.first;
  const bottom =
    count > 3
      ? style === 1 || style === 3
        ? count - 3
        : count - 2
      : count > 1
        ? 1
        : 0;
  if (!custom) {
    for (const y of [-1.94, -1.728, -0.082]) ledge(0, y, 4.17);
    for (let d of sides) box(shelf, wood, d * 1.69, -2.14, 0, 0.39, 0.31, 0.53);
  }
  const volumes = [];
  if (count === 1) {
    for (const d of sides)
      for (let k = 0; k < 3; k++) {
        const roll = mesh(
          shelf,
          new T.CylinderGeometry(0.114, 0.114, 1.28, 24),
          mat(0xae8354),
          d * 0.84,
          -1.525 + k * 0.212,
          0.046,
        );
        roll.rotation.z = Math.PI / 2;
        for (let sign of sides)
          box(
            shelf,
            brass,
            d * 0.84 + sign * 0.4,
            -1.525 + k * 0.212,
            0.158,
            0.036,
            0.19,
            0.013,
          );
      }
  }
  for (let j = 0; j < count; j++) {
    const i = range.first + j,
      lower = j >= count - bottom,
      num = lower ? bottom : count - bottom,
      col = lower ? j - count + bottom : j;
    const offset = style === 3 ? (lower ? -0.18 : 0.1) : 0;
    const x = (col - (num - 1) * 0.5) * (num === 3 ? 1.19 : 1.55) + offset;
    const y = lower ? -1.654 : 0;
    const book = group(shelf, x, y, 0.17);
    const w = num === 3 ? 0.925 : 1.015,
      hh = 1.28 + rand() * 0.057;
    book.userData.book = i;
    box(book, mat(0xd3b17d), 0, hh / 2, 0, w - 0.04, hh - 0.04, 0.16);
    box(book, shadow, 0, hh / 2, -0.095, w, hh, 0.04);
    const jacket = panel(
      book,
      cover(books[i], i, style),
      0,
      hh / 2,
      0.105,
      w,
      hh,
    );
    jacket.material.color.setScalar(0.94);
    book.rotation.x = -0.088;
    book.rotation.y = -x * 0.066;
    const shade = softGlow(
      book,
      0.084,
      hh * 0.5,
      -0.174,
      w * 1.54,
      hh * 1.45,
      "#070200f3",
    );
    shade.material.blending = T.NormalBlending;
    box(book, wood, 0, hh / 2, 0.086, w, hh, 0.036);
    box(book, brass, -w * 0.48, hh / 2, 0.107, 0.011, hh - 0.01, 0.009);
    for (let d of sides)
      box(
        book,
        brass,
        -w * 0.433,
        hh * (0.5 + d * 0.401),
        0.108,
        w * 0.118,
        0.015,
        0.006,
      );
    box(book, shadow, 0, 0.023, 0.139, w * 0.72, 0.055, 0.087);
    box(book, brass, 0, 0.05, 0.176, w * 0.711, 0.016, 0.023);

    volumes.push({ book, i, num });
  }
  const parts = [...shelf.children, ...frame.children].map((o) => ({
    o,
    at: o.position.clone(),
    rot: o.rotation.clone(),
    sign:
      o.position.x < -0.03
        ? -1
        : o.position.x > 0.03
          ? 1
          : rand() < 0.5
            ? -1
            : 1,
    v: rand(),
    r: rand() * 2 - 1,
    delay: rand() * 0.24,
  }));
  return {
    name,
    serial,
    light,
    volumes,
    fly(t, kind = 0, hand = 1) {
      for (const { o, at, rot, sign, v, r, delay } of parts) {
        const u = ease(clamp((t - delay) / 0.76)),
          a = u * hand;
        let x = at.x,
          y = at.y,
          z = at.z,
          rx = 0,
          ry = 0,
          rz = 0;
        if (o.userData.book !== undefined) {
          const b = hand * u * 1.63;
          const side = sign * hand;
          x += side * (2.16 + v * 1.9) * u;
          y += Math.sin(b) * r * 3.1;
          z += u * (1.76 + 0.73 * v);
          rx = b * r * 0.55;
          ry = b * (0.44 + v);
          rz = b * 0.65 * sign;
        } else if (kind === 0) {
          x += sign * (3 + v * 4) * u;
          ry = sign * u * 1.62;
          z += u * (v + 1);
        } else if (kind === 1) {
          y += (at.y < 0 ? -1 : 1) * (4 + v * 5) * u;
          rx = 2 * r * u;
          z += v * u * 2;
        } else if (kind === 2) {
          const theta = Math.atan2(y, x) + 2 * a,
            rad = Math.hypot(x, y) + u * (3 + v * 4);
          x = Math.cos(theta) * rad;
          y = Math.sin(theta) * rad;
          rz = 2 * a;
          z += v * u * 3;
        } else if (kind === 3) {
          x += a * (4 + 4 * v);
          y += u * r * 4;
          rz = -1.6 * a;
          ry = r * u;
          z += u * 2;
        } else if (kind === 4) {
          x += sign * (1 + v * 4) * u;
          y += (at.y < 0 ? -1 : 1) * (2 + 4 * v) * u;
          rz = r * u * 2;
          rx = r * u;
          z += 4 * v * u;
        }
        o.position.set(x, y, z);
        o.rotation.set(rot.x + rx, rot.y + ry, rot.z + rz);
      }
    },
  };
}

// The room stays fixed in world space. Each bay owns one codex, cradle and label.
function exhibitionHall(scene) {
  const map = new T.TextureLoader().load("./exhibit.jpg");
  map.colorSpace = T.SRGBColorSpace;
  const hall = group(scene);
  hall.rotation.y = 0.22;
  for (let i = 0; i < 4; i++) {
    const wall = group(hall);
    wall.rotation.y = (i * Math.PI) / 2;
    const facade = panel(wall, map, 0, 1.55, -10.5, 21.01, 21.01);
    facade.material.color.setRGB(0.49, 0.55, 0.65);
  }
  // The floor starts exactly at the wall/floor seam of the photographed environment.
  const floor = panel(
    hall,
    texture(768, 768, (c, w, h) => {
      const rand = random(452);
      c.fillStyle = "#1c1b1c";
      c.fillRect(0, 0, w, h);
      for (let k = 0; k < 21000; k++) {
        c.fillStyle = k % 2 ? "#fff9e709" : "#00000019";
        c.fillRect(rand() * w, rand() * h, rand() * 7, 1);
      }
      for (let j = 0; j < 4; j++) {
        c.save();
        c.translate(384, 384);
        c.rotate((j * Math.PI) / 2);
        c.scale(0.55, 1.36);
        for (let s of [-1, 1]) {
          const x = 350 * s;
          let g = c.createRadialGradient(x, -261, 0, x, -261, 184);
          g.addColorStop(0, "#efc59230");
          g.addColorStop(1, "#fff1d500");
          c.fillStyle = g;
          c.fillRect(x - 190, -290, 380, 260);
        }
        c.restore();
      }
    }),
    0,
    -3.39,
    0,
    21,
    21,
  );
  floor.rotation.x = -Math.PI / 2;
  return map;
}
function vitrine(p, map) {
  const trim = mat(0x40372c, 0.53, 0.42);
  const metal = mat(0x867865, 0.62, 0.3);
  const black = mat(0x111114, 0.12, 0.54);
  const charcoal = mat(0x313135, 0.05, 0.78);
  charcoal.map = texture(256, 256, (c, w, h) =>
    grain(c, w, h, "#d4d1cf", 0.32),
  );
  const deck = mat(0x776958, 0.09, 0.87);
  const riser = mat(0x978872, 0.04, 0.9);
  const X = 1.035,
    Z = 0.697,
    lo = -0.8,
    hi = 1.79;
  box(p, charcoal, 0, -2.124, 0, 2.11, 2.39, 1.445).receiveShadow = true;
  box(p, black, 0, -3.31, 0, 2.02, 0.14, 1.4);
  box(p, black, 0, -0.96, 0, 2.14, 0.079, 1.484);
  box(p, trim, 0, -0.875, 0, 2.12, 0.104, 1.455);
  box(p, deck, 0, -0.826, 0, 2.04, 0.046, 1.38).receiveShadow = true;
  const shade = softGlow(p, 0, -3.376, 0, 4.8, 3.2, "#000000fa");
  shade.rotation.x = -Math.PI / 2;
  shade.material.blending = T.NormalBlending;
  box(p, black, 0, -0.78, 0, 1.51, 0.046, 0.916);
  const podium = box(p, riser, 0, -0.692, 0, 1.55, 0.15, 0.956);
  podium.castShadow = podium.receiveShadow = true;
  const pad = softGlow(p, 0, -0.613, 0.15, 1.49, 0.68, "#170e09e0");
  pad.rotation.x = -Math.PI / 2;
  pad.material.blending = T.NormalBlending;
  for (const d of [-1, 1]) {
    for (const s of [-1, 1]) {
      box(p, trim, d * X, (lo + hi) / 2, s * Z, 0.034, hi - lo, 0.038);
      box(
        p,
        metal,
        d * X + 0.015,
        (lo + hi) / 2,
        s * Z + 0.019,
        0.004,
        hi - lo,
        0.004,
      );
      for (const y of [hi - 0.024, lo + 0.02])
        box(p, trim, d * X, y, s * Z, 0.043, 0.09, 0.045);
    }
    for (const y of [lo, hi]) {
      box(p, trim, 0, y, d * Z, 2 * X + 0.035, 0.044, 0.041);
      box(p, metal, 0, y + 0.021, d * Z + 0.019, 2 * X, 0.004, 0.004);
      box(p, trim, d * X, y, 0, 0.036, 0.043, 2 * Z);
    }
  }
  // The reflected environment slides over the panes as the viewer turns.
  const pane = new T.ShaderMaterial({
    uniforms: { wall: { value: map } },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: `varying vec3 point, n;
     void main(){
       vec4 wp=modelMatrix*vec4(position,1.);
       point=wp.xyz;
       n=normalize(mat3(modelMatrix)*normal);
       gl_Position=projectionMatrix*viewMatrix*wp;
     }`,
    fragmentShader: `uniform sampler2D wall;
     varying vec3 point,n;
     void main(){
       vec3 v=normalize(point-cameraPosition),r=reflect(v,n);
       float a=atan(r.x,r.z)*.63661977+.5;
       vec2 uv=vec2(fract(a+.56),.54+.59*r.y);
       vec3 reflection=texture2D(wall,uv).rgb;
       float f=pow(1.-abs(dot(v,n)),3.);
       gl_FragColor=vec4(vec3(.018,.026,.029)+reflection*(1.16+.47*f),.112+.31*f);
       #include <colorspace_fragment>
     }`,
  });
  box(p, pane, 0, (hi + lo) * 0.5, 0, X * 2, hi - lo, Z * 2).renderOrder = 2;
}
function display(p, b, i, n, env) {
  p.rotation.y = -0.244 - 0.07 * Math.cos(i * 2.58);
  vitrine(p, env);
  const brass = mat(0x997042, 0.52, 0.43),
    trim = mat(0x493824, 0.43, 0.44),
    ivory = mat(0xceb389, 0.02, 0.92);
  const stand = group(p, 0, -0.616, 0.025);
  for (const d of [-1, 1]) {
    const x = d * 0.405;
    box(stand, trim, x, 0.021, 0.023, 0.077, 0.04, 0.74);
    box(stand, trim, x, 0.17, 0.278, 0.047, 0.28, 0.047);
    box(stand, brass, x, 0.285, 0.292, 0.046, 0.048, 0.318);
    box(stand, brass, x, 0.341, 0.449, 0.047, 0.126, 0.043).rotation.x = -0.24;
    box(stand, trim, x, 0.694, -0.105, 0.043, 1.39, 0.045).rotation.x = -0.28;
    box(stand, brass, x, 0.35, -0.21, 0.032, 0.78, 0.044).rotation.x = 0.4;
  }
  stand.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  const book = group(p, 0, 0.591, 0.046);
  book.rotation.x = -0.28;

  const cloth = mat([0x132940, 0x23382c, 0x5b2d21, 0x3a243e][i % 4]);
  const block = mat(0xd5b982, 0.01, 0.93);
  box(book, block, 0, 0, 0, 1.27, 1.79, 0.174);
  for (let k = 0; k < 12; k++)
    box(
      book,
      k % 2 ? block : ivory,
      0,
      0,
      -0.081 + k * 0.014,
      1.27 + 0.005 * Math.sin(k * 3),
      1.798,
      0.008,
    );
  for (let z of [-0.102, 0.102]) box(book, cloth, 0, 0, z, 1.32, 1.84, 0.031);
  panel(book, binding(b, i), 0, 0, 0.119, 1.32, 1.84, true);
  for (let y of [-0.83, -0.32, 0.32, 0.83]) {
    mesh(
      book,
      new T.CylinderGeometry(0.008, 0.008, 0.13, 8),
      ivory,
      -0.607,
      y,
      0.129,
    ).rotation.z = Math.PI / 2;
    mesh(
      book,
      new T.CylinderGeometry(0.008, 0.008, 0.251, 8),
      ivory,
      -0.668,
      y,
      0,
    ).rotation.x = Math.PI / 2;
    mesh(book, new T.SphereGeometry(0.015, 8, 6), trim, -0.548, y, 0.124);
  }
  mesh(
    book,
    new T.CylinderGeometry(0.006, 0.006, 1.69, 8),
    ivory,
    -0.548,
    0,
    0.13,
  );
  book.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  const plaque = group(p, 0, -1.423, 0.825);
  plaque.rotation.x = -0.285;
  box(plaque, mat(0x1a1a1c), 0, 0, 0, 1.91, 0.702, 0.035);
  const card = panel(
    plaque,
    texture(1024, 374, (c, w, h) => {
      grain(c, w, h, "#343332", 0.39);
      c.fillStyle = "#ab9c84";
      c.fillRect(58, 96, 901, 2);
      c.fillStyle = "#c6b69c";
      c.font = "43px Georgia,serif";
      c.fillText("Nº  " + String(i + 1).padStart(3, "0"), 58, 74);
      c.textAlign = "right";
      c.font = "37px serif";
      c.fillText("觅 览 典 藏", 954, 71);
      const title = [...(b.title || "未命名")];
      if (title.length < 11)
        center(c, title.join(""), 512, 197, 95, 912, "#fff8e5");
      else {
        const mid = Math.min(14, Math.ceil(title.length / 2));
        center(c, title.slice(0, mid).join(""), 512, 158, 67, 924, "#fff8e5");
        center(
          c,
          title.slice(mid, mid + 14).join("") + (title.length > 28 ? "…" : ""),
          512,
          237,
          67,
          924,
          "#fff8e5",
        );
      }
      center(c, b.author || "佚名", 512, 316, 46, 872, "#d8cfbc");
    }),
    0,
    0,
    0.019,
    1.895,
    0.69,
  );
  card.material.toneMapped = false;
  if (b.cover) {
    // Freestanding label, inside the exhibit's picking and yaw hierarchy.
    const sign = group(p, 1.52, -0.48, 0.1);
    sign.rotation.y = 0.13;
    box(sign, trim, 0, -1.64, 0, 0.06, 2.32, 0.065);
    box(sign, trim, 0, -2.795, 0, 0.58, 0.055, 0.5);
    box(sign, brass, 0, -2.758, 0, 0.34, 0.028, 0.27);
    const frame = group(sign);
    frame.rotation.x = -0.18;
    box(frame, brass, 0, 0, 0, 0.82, 1.07, 0.064);
    box(frame, mat(0x171615), 0, 0, 0.034, 0.786, 1.034, 0.012);
    panel(
      frame,
      placard(b.cover),
      0,
      0,
      0.041,
      0.72,
      0.96,
    ).material.toneMapped = false;
  }
  for (let d of [-1, 1])
    if (i + d >= 0 && i + d < n)
      softGlow(p, d * 2.74, 0.25, -2.31, 2.35, 4.7, "#ffc3821f");
  p.userData.book = i;
}

export function rooms({ stage, books, select, mode, label, initial }) {
  const gallery = mode === "gallery",
    n = books.length,
    ranges = shelfPlan(n),
    pages = ranges.length;
  const directory = document.createElement("div");
  directory.hidden = true;
  directory.className = "directory";
  document.body.append(directory);
  const titles = document.createElement("div");
  titles.className = "titles";

  const shelfOf = (i) =>
    Math.max(
      0,
      ranges.findIndex((r) => i >= r.first && i < r.end),
    );
  function closePanel() {
    if (plaza?.close() || watch?.close()) return true;
    const visible = !directory.hidden;
    directory.hidden = true;
    return visible;
  }
  function browse() {
    if (closePanel()) return;
    directory.replaceChildren();
    directory.hidden = false;
    ranges.forEach(({ name, first, end }, j) => {
      const button = document.createElement("button");
      button.innerHTML = "<small></small><span></span>";
      button.firstChild.textContent = "第 " + (j + 1) + " 架    ·    " + name;
      button.lastChild.textContent = books
        .slice(first, end)
        .map((b) => b.title)
        .join("  /  ");
      button.setAttribute("aria-current", String(j === serial));
      button.onclick = () => {
        closePanel();
        go(j, first);
      };
      directory.append(button);
    });
    directory.children[serial].scrollIntoView({ block: "center" });
  }
  function plates() {
    if (gallery || !current) return;
    titles.replaceChildren();
    const W = stage.clientWidth,
      H = stage.clientHeight;
    if (!W || !H) return;
    camera.updateMatrixWorld();
    current.node.updateMatrixWorld(true);
    for (const { book, i, num } of current.volumes) {
      const b = books[i],
        v = new T.Vector3(0, b.cover ? 0.22 : 0.354, 0.12)
          .applyMatrix4(book.matrixWorld)
          .project(camera);
      const l = document.createElement("span");
      l.className = highlight?.i === i ? "plate located" : "plate";
      l.textContent = b.title;
      l.dataset.index = i;
      const unit =
        (0.94 * H) / 2 / Math.tan((camera.fov * Math.PI) / 360) / 5.71;
      if (b.cover) l.classList.add("onCover");
      const w = unit * (num === 3 ? 0.978 : 1.077);
      l.style.cssText =
        "left:" +
        ((1 + v.x) * W) / 2 +
        "px;top:" +
        ((1 - v.y) * H) / 2 +
        "px;width:" +
        w +
        "px;font-size:" +
        Math.max(12, Math.min(20, w * (b.title.length > 5 ? 0.16 : 0.211))) +
        "px";
      titles.append(l);
    }
  }
  let pending = null,
    lastKind = -1,
    highlightIndex;
  let index = initial,
    serial = shelfOf(initial),
    yaw = index,
    anim = null,
    startYaw,
    highlight,
    stamp = 0;
  const renderer = new T.WebGLRenderer({
    antialias: true,
    powerPreference: "high-performance",
  });
  stage.append(renderer.domElement, titles);
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(55, 1, 0.05, 55);
  scene.background = new T.Color(gallery ? 0x050506 : 0x0b0816);
  scene.add(new T.HemisphereLight(0xffefd8, 0xad8068, gallery ? 0.66 : 1.52));
  const lamp = new T.SpotLight(
    0xffe0ad,
    gallery ? 79 : 65,
    14,
    gallery ? 0.381 : 0.73,
    0.78,
  );
  lamp.position.set(-1.2, 3.6, -3.4);
  lamp.target.position.set(0, -0.5, -6);
  scene.add(lamp, lamp.target);
  const rim = new T.DirectionalLight(
    gallery ? 0xb8dbff : 0xffe2b6,
    gallery ? 0.63 : 1.16,
  );
  rim.position.set(3, 3, 4);
  scene.add(rim);
  const optics = gallery ? null : lens(renderer);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let normalRatio = 1,
    flightRatio = 1,
    primed = false;
  // The WebView also composites the native shelf controls. Reserve room for
  // that pass on mobile and retain full resolution for the DOM book titles.
  const mobile = !gallery && !!window.NativeShelf;
  let renderBudget = mobile ? 568000 : 1120000;
  let frames = 0,
    frameCost = 0;
  // Render the first set of flight programs into a small offscreen buffer
  // once the shelf is on screen. This must never change the visible canvas.
  function prime() {
    if (!atlas || anim || primed || reduce.matches) return;
    primed = true;
    const scratch = new T.WebGLRenderTarget(32, 32, { depthBuffer: false });
    try {
      atlas.travel(serial, serial, 0.13, 0.5, 1, 0);
      optics.render(scene, camera, 0.13, 0, 1, scratch);
    } finally {
      renderer.setRenderTarget(null);
      scratch.dispose();
      atlas.travel(serial, serial, 0, 0, 1, 0);
    }
  }
  if (!gallery) scene.fog = new T.FogExp2(0x10132c, 0);
  const atlas = gallery ? null : library(scene);
  const env = gallery ? exhibitionHall(scene) : null;
  camera.rotation.order = "YXZ";
  if (gallery) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(512, 512);
    lamp.shadow.bias = -0.0004;
    lamp.shadow.normalBias = 0.008;
    lamp.shadow.camera.near = 1;
    lamp.shadow.camera.far = 10;
    camera.position.y = 0.63;
    camera.rotation.x = -0.112;
  }
  const field = group(scene),
    r = random(345),
    dust = new T.BufferGeometry();
  const xyz = Array.from({ length: gallery ? 0 : 1100 }, () => [
    (r() - 0.5) * 14,
    (r() - 0.5) * 11,
    -r() * 16,
  ]).flat();
  dust.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  const sparks = new T.Points(
    dust,
    new T.PointsMaterial({
      size: 0.013,
      color: 0xffce86,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    }),
  );
  if (!gallery) scene.add(sparks);
  const trail = [];
  for (let j = 0; j < 430; j++) {
    const angle = r() * Math.PI * 2,
      dist = 0.68 + r() * 4,
      z = -r() * 16;
    const x = dist * Math.cos(angle),
      y = dist * Math.sin(angle);
    trail.push(x, y, z, x, y, z - r() * 0.85);
  }
  const streaks = new T.LineSegments(
    new T.BufferGeometry().setAttribute(
      "position",
      new T.Float32BufferAttribute(trail, 3),
    ),
    new T.LineBasicMaterial({
      color: 0xffe7ba,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  streaks.visible = false;
  scene.add(streaks);
  let current,
    next,
    items = new Map();
  function build(s) {
    const node = group(field, 0, 0, -6);
    node.position.y = -0.525;
    node.scale.setScalar(0.94);
    return { node, ...room(node, s, ranges[s], books, atlas) };
  }
  function bays() {
    const keep = new Set([Math.floor(yaw), Math.ceil(yaw)]);
    if (anim) keep.add(index);

    for (const [i, g] of items)
      if (!keep.has(i) && (!anim || Math.abs(i - index) > 1)) {
        disposeTree(g);
        items.delete(i);
      }
    for (const i of keep)
      if (i >= 0 && i < n && !items.has(i)) {
        const pivot = group(field),
          g = group(pivot, 0, 0, -6);
        display(g, books[i], i, n, env);
        items.set(i, pivot);
      }
    // Anchor all four walls, even when the logical index passes a full turn.
    for (const [i, g] of items) {
      g.visible = Math.abs(i - yaw) < 0.985;
      g.rotation.y = (-(i % 4) * Math.PI) / 2;
    }
    const theta = (-(yaw % 4) * Math.PI) / 2;
    const sin = Math.sin(theta),
      cos = Math.cos(theta);
    camera.rotation.y = theta;
    const wall =
      ((Math.floor(yaw) + ease(clamp((yaw - Math.floor(yaw) - 0.35) / 0.3))) *
        Math.PI) /
      2;
    // The main lamp belongs to the nearest vitrine, not the visitor.
    const S = -Math.sin(wall),
      C = Math.cos(wall);
    lamp.position.set(-3.96 * S - 1.46 * C, 3.19, -3.96 * C + 1.46 * S);
    lamp.target.position.set(-6 * S, -0.23, -6 * C);
    rim.position.set(4.5 * cos + 1.7 * sin, 3, -4.5 * sin + 1.7 * cos);
  }
  function update() {
    if (books[index]) sessionStorage.setItem("last-" + mode, books[index].id);
    label(
      !n
        ? "暂无藏书"
        : gallery
          ? "广场   " + (index + 1) + "   /   " + n
          : ranges[serial].name + " · " + (serial + 1) + " / " + pages + "  ≡",
    );
  }
  const plaza = gallery
    ? museumQuick({ stage, books, scene: { focus } })
    : null;
  const watch = gallery
    ? null
    : quickDial({
        stage,
        books,
        cinematic: true,
        initial: () => index,
        detail: (i) =>
          ranges[shelfOf(i)].name + " · 第 " + (shelfOf(i) + 1) + " 架",
        onOpen() {
          closePanel();
          clearHighlight();
          if (reduce.matches) return;
          frames = frameCost = 0;
          if (renderer.getPixelRatio() !== flightRatio)
            renderer.setPixelRatio(flightRatio);
          anim = {
            preview: true,
            clock: createWatch(),
            kind: 2,
            hand: 1,
            at: performance.now(),
          };
        },
        preview(offset) {
          if (anim?.preview) anim.clock.offset = offset;
        },
        finish(i) {
          const clock = anim?.clock;
          if (anim?.preview) anim = null;
          if (i !== null) go(shelfOf(i), i, 1, true, clock || null, true);
          else if (clock) {
            current.node.visible = true;
            titles.style.opacity = "";
            streaks.visible = false;
            current.fly(0);
            current.node.position.z = -6;
            current.node.rotation.y = 0;
            camera.position.set(0, 0, 0);
            camera.rotation.set(0, 0, 0);
            sparks.position.z = 0;
            lamp.intensity = 65;
            rim.color.set(0xffe2b6);
            if (renderer.getPixelRatio() !== normalRatio)
              renderer.setPixelRatio(normalRatio);
            titles.hidden = false;
            plates();
            stamp = -Infinity;
          }
        },
      });
  if (gallery) bays();
  else current = build(serial);
  update();
  function resize() {
    const w = stage.clientWidth,
      h = stage.clientHeight;
    camera.aspect = w / h;
    camera.fov =
      (2 *
        Math.atan(
          Math.max(
            gallery ? 3.18 : 3.91,
            (gallery ? 2.145 : 2.98) / camera.aspect,
          ) / 6,
        ) *
        180) /
      Math.PI;
    camera.updateProjectionMatrix();
    atlas?.resize(camera);
    normalRatio = Math.min(
      devicePixelRatio,
      2,
      Math.sqrt((mobile ? 1320000 : 2400000) / (w * h)),
    );
    flightRatio = Math.min(normalRatio, Math.sqrt(renderBudget / (w * h)));
    renderer.setPixelRatio(
      !gallery && anim && !anim.simple ? flightRatio : normalRatio,
    );
    renderer.setSize(w, h);
    if (!anim) plates();
    stamp = -Infinity;
  }
  let turnQueue = 0,
    trailYaw = yaw,
    dragging = false;
  function turn(target, gesture = false) {
    dragging = false;
    index = Math.max(0, Math.min(n - 1, target));
    const delta = Math.abs(index - yaw);
    anim = {
      at: performance.now(),
      from: yaw,
      lag: yaw - trailYaw,
      lead: gesture ? 0 : 62,
      duration: delta < 0.135 ? 335 : Math.round(435 + 478 * Math.sqrt(delta)),
    };
    update();
  }
  function clearHighlight() {
    if (!highlight) return;
    highlight.o.position.z = 0.17;
    titles.querySelector(".located")?.classList.remove("located");
    highlight = null;
  }
  function illuminate() {
    if (highlightIndex === undefined) return;
    const o = current.volumes.find((v) => v.i === highlightIndex)?.book;
    if (o) {
      highlight = { o, i: highlightIndex, at: performance.now() };
      titles
        .querySelector('[data-index="' + highlightIndex + '"]')
        ?.classList.add("located");
    }
    highlightIndex = undefined;
  }
  function go(
    to,
    i,
    dir = Math.sign(to - serial) || 1,
    focused = false,
    clock = null,
    throughWatch = false,
  ) {
    if (anim) {
      pending = { to, i, dir, focused };
      // Coalesce rapid input by destination. Do not retime the current
      // shot or the next one to catch up with the gestures.
      return;
    }
    clearHighlight();
    index = i;
    highlightIndex = focused ? i : undefined;
    if (serial === to && !throughWatch) {
      illuminate();
      update();
      return;
    }
    serial = to;
    update();
    if (!clock) titles.hidden = true;
    if (watch) watch.busy = true;
    next = build(to);
    next.node.position.z = -60;
    const kind = throughWatch
      ? 2
      : lastKind < 0
        ? Math.floor(Math.random() * 5)
        : mod(lastKind + 1 + Math.floor(Math.random() * 4), 5);
    lastKind = kind;
    const hand = throughWatch ? 1 : (Math.random() < 0.5 ? -1 : 1) * dir;
    next.node.visible = false;

    next.fly(1, kind, hand);
    frames = 0;
    frameCost = 0;
    if (!reduce.matches) {
      primed = true;
      flightRatio = Math.min(
        normalRatio,
        Math.sqrt(renderBudget / (stage.clientWidth * stage.clientHeight)),
      );
      if (renderer.getPixelRatio() !== flightRatio)
        renderer.setPixelRatio(flightRatio);
    }
    anim = {
      at: performance.now(),
      duration: reduce.matches ? 220 : flightMs,
      simple: reduce.matches,
      kind,
      hand,
      clock,
      elapsed: 0,
    };
    if (anim.simple && clock) {
      // If motion was disabled while the picker was open, release its UI.
      watch.present({ merge: 1 });
      anim.clock = null;
    }
  }
  function step(d) {
    if (!n || !d) return;
    closePanel();
    if (gallery) {
      if (anim) {
        const dest = Math.max(
          0,
          Math.min(n - 1, index + turnQueue + Math.sign(d)),
        );
        turnQueue = dest - index;
      } else turn(index + Math.sign(d));
      return;
    }
    const to = mod((pending?.to ?? serial) + Math.sign(d), pages);
    go(to, ranges[to].first, Math.sign(d));
  }
  function draw(t) {
    if (
      !anim &&
      !highlight &&
      t - stamp < (gallery ? (yaw !== index ? 16 : 150) : 120)
    )
      return;
    // Stable cruising needs less fill rate. The dial and its labels
    // continue on their own input/animation frames.
    if (
      anim?.preview &&
      anim.clock.age >= openingMs &&
      anim.clock.velocity < 0.04 &&
      t - stamp < 31
    )
      return;
    if (!gallery && anim && !anim.simple && t > anim.at && stamp >= anim.at) {
      frameCost += Math.min(300, t - stamp);
      frames++;
      // Qualify sustained slow frames. Only change the drawing buffer
      // once during a shot and restore sharp book lettering at rest.
      if (frames === 5 && frameCost > 322 && renderBudget > 330000) {
        renderBudget = Math.min(
          renderBudget,
          frameCost > 550 ? 270000 : mobile ? 328000 : 619000,
        );
        const limited = Math.min(
          flightRatio,
          Math.sqrt(renderBudget / (stage.clientWidth * stage.clientHeight)),
        );
        if (limited < flightRatio) {
          flightRatio = limited;
          renderer.setPixelRatio(flightRatio);
        }
      }
    }
    stamp = t;
    let flight,
      pose,
      f = 0;
    const frameAnim = anim;
    if (anim) {
      if (gallery) f = clamp((t - anim.at) / anim.duration);
      else {
        const dt = frameDelta(anim.lastFrame ?? anim.at, t);
        anim.lastFrame = Math.max(anim.at, t);
        if (anim.clock) {
          pose = advanceWatch(anim.clock, dt, !anim.preview);
          f = pose.phase;
          if (!anim.settled) {
            watch.present(pose);
            anim.settled = anim.preview ? pose.list === 1 : pose.merge === 1;
          }
          titles.hidden = pose.captions === 0;
          titles.style.opacity = titles.hidden ? "" : String(pose.captions);
        } else {
          anim.elapsed += dt;
          f = clamp(anim.elapsed / anim.duration);
        }
      }
    }
    if (gallery) {
      if (anim) {
        const u = clamp(
          (t - anim.at - anim.lead) / (anim.duration - anim.lead),
        );
        // Saccade, head movement, then a slower shoulder follow-through.
        const eye = ease(clamp(u * 1.57));
        const neck = ease(clamp((u - 0.04) / 0.84));
        const torso = ease(clamp((u - 0.12) / 0.88));
        const d = index - anim.from;
        yaw = anim.from + d * (eye * 0.27 + neck * 0.55 + torso * 0.18);
        trailYaw =
          anim.from + d * torso - anim.lag * (1 - ease(clamp(u * 2.4)));
        if (f === 1) yaw = trailYaw = index;
      } else if (dragging) trailYaw += (yaw - trailYaw) * 0.29;
      const follow = Math.max(-1, Math.min(1, (yaw - trailYaw) * 2.9));
      const angle = (-yaw * Math.PI) / 2;
      camera.position.x =
        follow * 0.158 * Math.cos(angle) -
        Math.abs(follow) * 0.1 * Math.sin(angle);
      camera.position.z =
        -follow * 0.158 * Math.sin(angle) -
        Math.abs(follow) * 0.1 * Math.cos(angle);
      camera.position.y = 0.63 - 0.057 * follow * follow;
      camera.rotation.z = -follow * 0.026;
      camera.rotation.x = -0.112 - 0.018 * Math.abs(follow);
      bays();
      lamp.intensity =
        79 +
        (anim?.reveal && f > 0.58
          ? 40 * Math.sin(((f - 0.58) * Math.PI) / 0.42)
          : 0);
    } else if (anim) {
      const { hand, kind, simple } = anim;
      const path = track(f, kind, hand);
      if (!simple) flight = path;
      const { travel, depart, assembly, speed, roll, x, y, yaw, pitch } = path;
      current.node.visible = simple
        ? f < 0.48
        : travel < 10.8 && (!pose || f < 0.275);
      if (next) next.node.visible = simple ? f >= 0.48 : f > 0.621;
      if (simple) {
        next.node.position.z = -6;
        next.fly(0, kind, hand);
      } else {
        // Move the world relative to the lens. This keeps all depth buffers
        // and point lights near the origin even after hundreds of page turns.
        if (current.node.visible) {
          current.node.position.z = -6 + travel;
          current.node.rotation.y = hand * 0.39 * depart;
          current.fly(depart, kind, hand);
        }
        if (next?.node.visible) {
          next.node.position.z = -60 + travel;
          next.node.rotation.y = -hand * 0.35 * assembly;
          next.fly(assembly, (kind + 2) % 5, -hand);
        }
        // Keep the spindle and the vanishing point aligned through absorption.
        const steering = pose ? pose.bridge : 1;
        camera.position.set(x * steering, y * steering, 0);
        const bank = pose ? roll * steering * 0.42 : roll;
        camera.rotation.set(pitch * steering, yaw * steering, bank, "YXZ");
        lamp.color
          .set(current.light)
          .lerp(new T.Color(0x94c4ff), ramp(0.089, 0.364, f))
          .lerp(
            new T.Color(next?.light ?? current.light),
            ramp(0.394, 0.764, f),
          );
        lamp.intensity = 65 + 111 * path.turn + 102 * speed;
        rim.color.set(0xffe2b6).lerp(new T.Color(0x89bfff), path.turn);
        sparks.position.z = travel % 13;
        streaks.visible = f > 0.27 && f < 0.82 && steering > 0;
        streaks.position.z = travel % 10;
        streaks.material.opacity = 0.153 * speed * speed * steering;
      }
      if (f === 1) {
        disposeTree(current.node);
        current = next;
        next = null;
        sparks.position.z = 0;
      }
    }
    if (f === 1) {
      anim = null;
      if (gallery && turnQueue) {
        const d = Math.sign(turnQueue);
        turnQueue -= d;
        turn(index + d, true);
      }
      if (!gallery) {
        camera.position.set(0, 0, 0);
        camera.rotation.set(0, 0, 0);
        if (pending) {
          const { to, i, dir, focused } = pending;
          pending = null;
          go(to, i, dir, focused);
          if (anim && !anim.simple) anim.at += 180;
        }
        if (!anim) {
          if (renderer.getPixelRatio() !== normalRatio)
            renderer.setPixelRatio(normalRatio);
          if (watch) watch.busy = false;
          plates();
          titles.hidden = false;
          illuminate();
        }
      }
    }
    if (!pose || pose.phase > 0)
      sparks.position.y = 0.28 * Math.sin(t * 0.00024);
    sparks.visible = !gallery && (!pose || pose.veil < 1);
    if (!gallery && !anim) lamp.color.set(current.light);
    if (highlight) {
      const { o, at } = highlight;
      const k = clamp((t - at) / 2350);
      if (!reduce.matches) o.position.z = 0.17 + 0.41 * Math.sin(Math.PI * k);
      if (k === 1) clearHighlight();
    }
    if (atlas) {
      const u = anim && anim === frameAnim && !anim.simple ? f : 0;
      const s =
        anim === frameAnim && anim?.simple && f >= 0.48
          ? next.serial
          : current.serial;
      atlas.travel(
        s,
        next?.serial ?? s,
        u,
        // Rebase the chamber at the same instant the shelf becomes current.
        u > 0 ? flight.travel : 0,
        anim?.hand ?? 1,
        camera.rotation.z,
        pose,
      );
      const mist = ramp(0.085, 0.245, u) * (1 - ramp(0.733, 0.87, u));
      scene.fog.density = mist * (0.032 + 0.014 * ramp(0.341, 0.55, u));
      scene.fog.color
        .set(0x121935)
        .lerp(new T.Color(0x365778), ramp(0.24, 0.455, u))
        .lerp(new T.Color(0xf2b278), ramp(0.478, 0.72, u));
    }
    if (flight && f < 1)
      optics.render(
        scene,
        camera,
        f,
        flight.speed,
        frameAnim.hand,
        null,
        pose?.freeze ?? 0,
      );
    else renderer.render(scene, camera);
  }
  const warmup = gallery ? null : setTimeout(prime, 600);
  function focus(i) {
    closePanel();
    turnQueue = 0;
    if (anim && gallery) draw(anim.at + anim.duration + 1);
    if (gallery) {
      if (Math.abs(i - index) > 1) {
        // Keep the previous case in view during a long search jump, without constructing every intervening case.
        const old = items.get(index),
          from = i - Math.sign(i - index);
        if (old) {
          items.delete(index);
          items.get(from) && disposeTree(items.get(from));
          items.set(from, old);
        }
        yaw = trailYaw = from;
      }
      turn(i);
      anim.reveal = true;
      return;
    }
    go(shelfOf(i), i, 1, true);
  }
  return {
    draw,
    resize,
    step,
    focus,
    closePanel,
    back: closePanel,
    key: watch?.key,
    enter(key) {
      if (plaza && !key) {
        turnQueue = 0;
        return plaza.open(index);
      }
      if (!gallery && !key) {
        browse();
        return;
      }
      if (!anim) select(index);
    },
    tap({ x, y }, menu) {
      if (closePanel() || anim) return;
      if (!gallery)
        for (const plate of titles.children) {
          const b = plate.getBoundingClientRect();
          if (x >= b.left && x <= b.right && y >= b.top && y <= b.bottom) {
            index = Number(plate.dataset.index);
            update();
            select(index, menu);
            return;
          }
        }
      const ray = new T.Raycaster();
      ray.setFromCamera(
        { x: (x / innerWidth) * 2 - 1, y: 1 - (y / innerHeight) * 2 },
        camera,
      );
      for (const hit of ray.intersectObject(field, true)) {
        let o = hit.object;
        while (o && o.userData.book === undefined) o = o.parent;
        if (o && (!gallery || o.userData.book === index)) {
          index = o.userData.book;
          update();
          select(index, menu);
          break;
        }
      }
    },
    start() {
      startYaw = yaw;
    },
    drag(dx) {
      if (!gallery || anim) return;
      dragging = true;
      const raw =
          startYaw - Math.max(-1, Math.min(1, dx / (innerWidth * 0.91))),
        limit = Math.max(0, n - 1);
      yaw =
        raw < 0
          ? -0.09 * Math.tanh(-raw * 3)
          : raw > limit
            ? limit + 0.09 * Math.tanh((raw - limit) * 3)
            : raw;
    },
    cancel() {
      if (gallery && !anim) turn(index, true);
    },
    release(dx, dy, d) {
      if (gallery) {
        if (anim) return;
        if (d.held) {
          turn(index, true);
          return;
        }
        const move = Math.abs(dx) > innerWidth * 0.14 || Math.abs(d.vx) > 0.4;
        turn(move ? index - Math.sign(dx) : index, true);
      } else step(swipe(dx, dy, innerWidth, innerHeight));
    },
    dispose() {
      clearTimeout(warmup);
      plaza?.dispose();
      watch?.dispose();
      directory.remove();
      disposeTree(scene);
      atlas?.dispose();
      optics?.dispose();
      lamp.shadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
