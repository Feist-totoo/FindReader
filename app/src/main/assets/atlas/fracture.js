import { random } from "./materials.js";
import * as T from "./three.js";

// A shared irregular web of spokes and concentric stress cracks. Clip each
// cell in view-space units so phone portraits and ultra-wide displays have
// an identical impact radius and the fragments still tile the full image.
export function facets(aspect, rand = Math.random) {
  const ox = (rand() - 0.5) * Math.min(0.35, aspect * 0.53),
    oy = (rand() - 0.5) * 0.29;
  const n = 24 + Math.floor(rand() * 9);
  const axes = Array.from(
    { length: n },
    (_, i) => ((i + rand() * 0.53) * 2 * Math.PI) / n,
  );
  const rim = Math.hypot(aspect + Math.abs(ox), 1 + Math.abs(oy));
  const result = [];
  const clip = (shape, k, sign, radius) => {
    const cell = [];
    if (!shape.length) return cell;
    let p = shape.at(-1),
      d = sign * p[k] - radius;
    for (const v of shape) {
      const f = sign * v[k] - radius;
      if (f > 0 !== d > 0) {
        const u = d / (d - f);
        cell.push([p[0] + u * (v[0] - p[0]), p[1] + u * (v[1] - p[1])]);
      }
      if (f <= 0) cell.push(v);
      p = v;
      d = f;
    }
    return cell;
  };
  function add(points) {
    let poly = points;
    for (const sign of [-1, 1]) {
      poly = clip(poly, 0, sign, aspect);
      poly = clip(poly, 1, sign, 1);
    }
    if (poly.length < 3) return;
    const x = poly.reduce((a, p) => a + p[0], 0) / poly.length;
    const y = poly.reduce((a, p) => a + p[1], 0) / poly.length;
    result.push({
      polygon: poly,
      site: [x, y],
      offset: [x - ox, y - oy],
      origin: [ox, oy],
    });
  }
  let prev;
  for (const radius of [
    0,
    0.063,
    0.153,
    0.327,
    0.632,
    1.127,
    ...(rim > 1.7 ? [1.72] : []),
    rim * 1.55,
  ]) {
    const nodes = axes.map((a) => {
      const angle = a + (rand() - 0.5) * 0.065;
      const r = radius * (0.82 + rand() * 0.36);
      return [ox + r * Math.cos(angle), oy + r * Math.sin(angle)];
    });
    if (prev)
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const a = prev[i],
          b = nodes[i],
          c = nodes[j],
          d = prev[j];
        if (radius < 0.1) add([a, b, c]);
        else {
          // Truncated spokes and alternating cross-cracks make long spearheads
          // and a few larger slabs. Only merge convex cells.
          const cross = (a, b, c) =>
            (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
          if (
            rand() < 0.45 &&
            cross(a, b, c) > 0 &&
            cross(c, d, a) > 0 &&
            cross(d, a, b) > 0 &&
            cross(b, c, d) > 0
          )
            add([a, b, c, d]);
          else if (cross(a, b, c) > 0 && cross(c, d, a) > 0) {
            add([a, b, c]);
            add([a, c, d]);
          } else {
            add([d, a, b]);
            add([d, b, c]);
          }
        }
      }
    prev = nodes;
  }
  return result;
}

// The web follows the vanishing point behind the departing books.
// No render capture: these splinters are layered in the same volume as the cases.
export function fissures(scene) {
  const g = new T.BufferGeometry();
  const coords = [],
    life = [],
    r = random(3256);
  for (const { site, polygon, offset } of facets(1.79, r)) {
    const a = r(),
      depth = r() * 0.94,
      dist = Math.hypot(...offset);
    const at = (p, h, z) => {
      coords.push(p[0] * 6.9, p[1] * 6.9, z);
      life.push(a, h, dist, depth);
    };
    for (let j = 0; j < polygon.length; j++) {
      const p = polygon[j],
        q = polygon[(j + 1) % polygon.length];
      at(p, 0, 0);
      at(q, 0, 0);
      at(site, 1, -depth);
    }
  }
  g.setAttribute("position", new T.Float32BufferAttribute(coords, 3));
  g.setAttribute("life", new T.Float32BufferAttribute(life, 4));
  const m = new T.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `uniform float time;attribute vec4 life;varying vec4 f;
    void main(){
      f=life;
      vec3 v=position;
      float pulse=smoothstep(.107,.237,time-.03*life.z);
      v.xy+=pulse*life.w*normalize(position.xy)*3.2;
      v.z+=pulse*(.62+life.x)*3.;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(v,1.);
    }`,
    fragmentShader: `varying vec4 f;uniform float time;
    void main(){
       float d=time-f.z*.039;
       float light=smoothstep(.022,.079,d)*(1.-smoothstep(.107,.195,d))*(1.-smoothstep(.185,.248,time));
       float edge=exp(-f.y*24.)+.23*exp(-f.y*4.);
       vec3 col=mix(vec3(1.,.24,.033),vec3(1.,.73,.32),f.x);
       gl_FragColor=vec4(col,light*(edge+f.w*.053));
       #include <colorspace_fragment>
    }`,
  });
  const o = new T.Mesh(g, m);
  o.position.z = -8.85;
  o.visible = false;
  scene.add(o);
  return (f, travel, hand) => {
    o.visible = f > 0.027 && f < 0.249;
    o.rotation.z = f * 0.409 * hand;
    o.position.z = -8.85 + travel;
    m.uniforms.time.value = f;
  };
}
