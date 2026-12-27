import * as T from "./three.js";
import { random, texture } from "./materials.js";

function chapterRing() {
  return texture(1024, 1024, (c) => {
    c.translate(512, 512);
    const stroke = (r, w, ink) => {
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.strokeStyle = ink;
      c.lineWidth = w;
      c.stroke();
    };
    stroke(492, 3, "#ffe2a8");
    stroke(481, 5, "#a77647");
    stroke(442, 2, "#f6dba2");
    stroke(378, 1.5, "#fff1ca");
    stroke(366, 6, "#bf9c72");
    stroke(356, 2, "#f5f4da");
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "42px Georgia,serif";
    const hours = [
      "XII",
      "I",
      "II",
      "III",
      "IV",
      "V",
      "VI",
      "VII",
      "VIII",
      "IX",
      "X",
      "XI",
    ];
    for (let i = 0; i < 120; i++) {
      c.fillStyle = "#ffebbe";
      c.fillRect(-1.5, -474, 3, i % 5 ? 11 : 25);
      if (i % 10 === 0) {
        c.fillText(hours[i / 10], 0, -411);
        c.save();
        c.translate(0, -462);
        c.rotate(Math.PI / 4);
        c.fillRect(-7, -7, 14, 14);
        c.restore();
      } else if (i % 5 === 0) {
        c.fillRect(-2, -420, 4, 18);
      }
      c.rotate(Math.PI / 60);
    }
  });
}

// The perspective is independent of the room's FOV so the vanishing point
// stays under the watch spindle in both portrait and landscape. Each particle
// and ring wraps in depth outside the visible volume, never the whole shot.
const projection = `
  uniform float aspect, distanceZ, twist, amount, rush;
  varying float alpha;
  mat2 spin(float a) { float s=sin(a), c=cos(a); return mat2(c,s,-s,c); }
  void projectPoint(vec2 xy, float z, float strength){
    float scale = min(1.,.21+.83*aspect);
    float d = max(.05,z);
    alpha = amount*strength*smoothstep(.65,2.4,z)*(1.-smoothstep(15.,26.,z));
    gl_Position=vec4(xy*scale/vec2(aspect,1.),d-.1,d);
  }
`;

export function timeTunnel(scene, noiseMap) {
  const root = new T.Group();
  root.visible = false;
  scene.add(root);
  const dial = chapterRing();
  const uniforms = {
    noiseMap: { value: noiseMap },
    dial: { value: dial },
    aspect: { value: 1 },
    distanceZ: { value: 0 },
    twist: { value: 0 },
    amount: { value: 0 },
    rush: { value: 0 },
    impact: { value: 0 },
  };
  function add(geo, vertexShader, fragmentShader, backdrop = false) {
    const m = new T.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      depthWrite: false,
      depthTest: !backdrop,
      transparent: !backdrop,
      side: T.DoubleSide,
      blending: backdrop ? T.CustomBlending : T.AdditiveBlending,
      blendSrc: T.SrcAlphaFactor,
      blendDst: T.OneMinusSrcAlphaFactor,
    });
    m.forceSinglePass = true;
    const o = new T.Mesh(geo, m);
    o.frustumCulled = false;
    o.renderOrder = backdrop ? -29 : 1;
    root.add(o);
  }
  // Polar noise is sampled on the unit circle rather than the angle itself,
  // so there is no texture seam at the top of the tunnel.
  add(
    new T.PlaneGeometry(2, 2),
    `varying vec2 v; void main(){v=position.xy;gl_Position=vec4(v,1.,1.);}`,
    `varying vec2 v;
    uniform sampler2D noiseMap;
    uniform float aspect,distanceZ,twist,amount,rush,impact;
    void main(){
      vec2 p=v*vec2(aspect,1.)/min(1.,.21+.83*aspect);
      float r=max(.002,length(p));
      float z=1./(.13+r);
      float wind=.36*log(.12+r)+twist+.021*distanceZ;
      float c=cos(wind),s=sin(wind);
      vec2 ray=mat2(c,s,-s,c)*p/r;
      float depth=z+.084*distanceZ;
      vec2 uv=.094*ray+vec2(.076,.021)*depth;
      vec3 m=texture2D(noiseMap,uv).rgb;
      float grain=texture2D(noiseMap,ray*.48+uv+depth*.034).r;
      float mist=.55*m.r+.3*m.g+.15*grain;
      float silk=pow(abs(.76*ray.y+.65*ray.x),5.);
      float edges=smoothstep(.09,.52,r)*(1.-smoothstep(1.,2.4,r));
      float beam=pow(max(0.,.45+.55*ray.x),4.)+.5*max(0.,-ray.y);
      vec3 blue=vec3(.042,.23,.41);
      vec3 gold=vec3(.84,.407,.134);
      vec3 ink=mix(blue,gold,.86*silk);
      vec3 col=vec3(.003,.006,.02)+blue*(.033+.19*exp(-2.2*r));
      col+=ink*edges*(.024+.38*mist*mist*mist+grain*grain*.048)*(.44+beam);
      float axial=exp(-r*5.);
      col+=mix(vec3(.095,.34,.63),gold,rush)*axial*.75;
      col+=vec3(1.,.83,.54)*(exp(-r*26.)+.35*exp(-abs(p.y)*180.-r*5.));
      col+=vec3(.9,.6,.28)*impact*(1.7*axial+.56*exp(-abs(p.y)*48.-r*2.));
      gl_FragColor=vec4(col,amount);
      #include <colorspace_fragment>
    }`,
    true,
  );

  // One instanced draw for the engraved brass chapter rings.
  const ring = new T.RingGeometry(0.675, 1, 128);
  const rings = new T.InstancedBufferGeometry();
  rings.setIndex(ring.index);
  rings.setAttribute("position", ring.attributes.position);
  rings.setAttribute("uv", ring.attributes.uv);
  rings.setAttribute(
    "layer",
    new T.InstancedBufferAttribute(new Float32Array([0, 1, 2, 3, 4, 5]), 1),
  );
  rings.instanceCount = 6;
  add(
    rings,
    projection +
      `
    attribute float layer;
    varying vec2 st;
    void main(){
      st=uv;
      float z=mod(4.65*layer+3.55-distanceZ,27.9);
      float side=mod(layer,2.)*2.-1.;
      vec2 xy=spin(twist+layer*1.7+side*distanceZ*.041)*position.xy*3.42;
      float pitch=sin(layer*3.75+.33)*.27;
      z+=pitch*xy.y;
      xy.y*=sqrt(1.-pitch*pitch);
      projectPoint(xy,z,.73*(1.-.55*rush)*(1.-smoothstep(8.,19.,z)));
    }`,
    `varying vec2 st; varying float alpha; uniform sampler2D dial;
    void main(){
      vec4 ink=texture2D(dial,st);
      gl_FragColor=vec4(ink.rgb,ink.a*alpha);
      #include <colorspace_fragment>
    }`,
  );
  const rand = random(45303);
  const seeds = [],
    pts = [];
  // Tapered glass splinters interspersed with fine trajectories of dust.
  for (let i = 0; i < 620; i++) {
    const angle = rand() * Math.PI * 2,
      z = rand() * 26,
      radius = 1.1 + rand() * 4.6;
    const size = i < 58 ? 0.04 + rand() * 0.115 : 0.004 + rand() * 0.012;
    for (const [x, y] of [
      [0, 0],
      [1, 0.22],
      [0.18, 1],
      [0.18, 1],
      [-0.36, 0.66],
      [0, 0],
    ]) {
      pts.push(x, y, 0);
      seeds.push(angle, z, radius, size);
    }
  }
  const debris = new T.BufferGeometry();
  debris.setAttribute("position", new T.Float32BufferAttribute(pts, 3));
  debris.setAttribute("seed", new T.Float32BufferAttribute(seeds, 4));
  add(
    debris,
    projection +
      `
    attribute vec4 seed;
    varying vec3 tint;
    void main(){
      float shard=step(.035,seed.w);
      float z=mod(seed.y-distanceZ*(.68+.1*seed.z),26.);
      float theta=seed.x+twist*.77+.009*distanceZ;
      float a=seed.y*13.+distanceZ*.16;
      float width=seed.w*(.55+abs(cos(a)));
      float len=mix(.12, .57,shard)+rush*2.;
      vec2 off=spin(a)*vec2(width*position.x,shard*seed.w*1.68*position.y);
      vec2 xy=spin(theta)*(vec2(seed.z,0.)+off);
      float gold=step(.4,fract(seed.y*3.61));
      tint=mix(vec3(.37,.66,.98),vec3(.97,.62,.24),gold);
      float opacity=mix(.88,.17,shard)*(.9-.58*position.y);
      projectPoint(xy,z+position.y*len,opacity);
    }`,
    `varying vec3 tint; varying float alpha;
    void main(){
      gl_FragColor=vec4(tint,alpha);
      #include <colorspace_fragment>
    }`,
  );
  return {
    update(state, aspect) {
      root.visible = !!state?.veil;
      if (!root.visible) return;
      uniforms.aspect.value = aspect;
      uniforms.distanceZ.value = state.distance;
      uniforms.twist.value = state.twist;
      uniforms.amount.value = state.veil;
      uniforms.rush.value = state.surge;
      uniforms.impact.value = state.impact;
    },
    dispose() {
      dial.dispose();
    },
  };
}
