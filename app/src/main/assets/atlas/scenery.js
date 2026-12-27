import * as T from "./three.js";
import { timeTunnel } from "./time-tunnel.js";
import { voyage, ramp } from "./voyage.js";
import { chamber } from "./chamber.js";
import { worlds } from "./worlds.js";
import { random } from "./materials.js";

export function library(scene) {
  const loader = new T.TextureLoader();
  const load = (name) => {
    const t = loader.load("./" + name + ".jpg");
    t.colorSpace = T.SRGBColorSpace;
    return t;
  };
  const frieze = load("frieze"),
    books = load("spines"),
    arts = load("arts");
  arts.userData.shared = true;
  frieze.userData.shared = true;
  const fly = voyage(scene, books);
  const halls = new Map();
  function hall(i) {
    if (!halls.has(i)) {
      const h = chamber(i, books, fog, arts);
      halls.set(i, h);
      scene.add(h.root);
    }
    return halls.get(i);
  }
  // Repeatable noise, sampled at different velocities for layers of dust.
  const rand = random(3812);
  const fog = new T.DataTexture(
    Uint8Array.from({ length: 128 * 128 * 4 }, () => 255 * rand()),
    128,
    128,
  );
  fog.magFilter = T.LinearFilter;
  fog.minFilter = T.LinearFilter;
  fog.wrapS = fog.wrapT = T.RepeatWrapping;
  fog.needsUpdate = true;
  const shader = new T.ShaderMaterial({
    uniforms: {
      noiseMap: { value: fog },
      locationId: { value: 0 },
      phase: { value: 0 },
      aspect: { value: 1 },
      bank: { value: 0 },
    },
    depthWrite: false,
    depthTest: false,
    vertexShader: `varying vec2 p;void main(){p=position.xy;gl_Position=vec4(p,1.,1.);}`,
    fragmentShader: `
      uniform sampler2D noiseMap;
      uniform float phase,aspect,bank,locationId;
      varying vec2 p;
vec3 horizon(vec2 q,float loc){
  vec2 st=q*vec2(.029,.077);
  float cloud=texture2D(noiseMap,st).r*.6+texture2D(noiseMap,st*2.43).b*.26+texture2D(noiseMap,st*5.).g*.14;
  float h=q.y;
  if(loc<.5){
    vec3 base=mix(vec3(.204,.116,.243),vec3(.021,.062,.212),smoothstep(-.04,.36,h));
    base=mix(base,vec3(.003,.006,.048),smoothstep(.25,.93,h));
    base+=vec3(.095,.124,.22)*smoothstep(.41,.98,cloud)*.37;
    float star=texture2D(noiseMap,floor(q*208.)/128.).a;
    base+=vec3(.52,.65,1.)*step(.995,star)*(1.-smoothstep(.06,.41,length(fract(q*208.)-.5)));
    float d=length(q-vec2(-.121,.446));
    base+=vec3(1.,.861,.622)*((1.-smoothstep(.071,.073,d))+.42*exp(-d*12.));
    for(int i=0;i<2;i++){
      float ridge=.125+.093*texture2D(noiseMap,vec2(q.x*.11,float(i)*.17)).b+.049*cos(9.*q.x+float(i)*4.)+.069*abs(q.x)-float(i)*.067;
      if(h<ridge)base=mix(vec3(.086,.066,.169),vec3(.036,.039,.106),float(i));
    }
    return base;
  }
  if(loc>4.5){
    vec3 sky=mix(vec3(.836,.759,.642),vec3(.067,.329,.69),smoothstep(-.082,.71,h));
    sky=mix(sky,vec3(1.,.921,.84),smoothstep(.59,.81,cloud)*.737);
    float d=length(q-vec2(.29,.335));
    sky+=vec3(1.,.777,.533)*exp(-d*5.);
    float coast=-.041+.053*cos(q.x*9.25)+.089*texture2D(noiseMap,vec2(q.x*.19,.266)).r;
    if(h<coast)sky=vec3(.21,.346,.409)+cloud*.141;
    if(h<-.065)sky=vec3(.015,.232,.323)+vec3(.079,.192,.2)*cloud+vec3(.45,.36,.29)*exp(-abs(q.x-.29)*12.);
    return sky;
  }
  return vec3(.011,.012,.027);
}

      void main(){
        float t=phase;
        vec3 col=vec3(.011,.012,.027);
        if(t>0. && t<.9){
          vec2 q=vec2(p.x*aspect,p.y);
          float r=length(q);
          vec2 v=mat2(cos(bank),sin(bank),-sin(bank),cos(bank))*q;
          vec2 sky=v/(1.+.42*r);
          vec2 warp=texture2D(noiseMap,sky*.04+t*.034).rg-.5;
          vec2 uv=sky+warp*.068+vec2(t*.25,-.11*t);
          float wisps=.5*texture2D(noiseMap,uv*.054+t*.022).x+
               .27*texture2D(noiseMap,uv*.12).y+.17*texture2D(noiseMap,uv*.234-t*.12).z+
               .06*texture2D(noiseMap,uv*.622).z;
          float band=exp(-abs(v.y+.28*v.x+.163*sin(v.x*4.-t*2.)+.14*warp.x)*3.);
          col+=vec3(.057,.083,.24)*band*wisps*wisps*2.5;
          float glow=exp(-2.6*r);
          vec3 az=vec3(.24,.56,1.);
          vec3 gold=vec3(1.,.49,.143);
          float intensity=smoothstep(.14,.371,t)*(1.-smoothstep(.555,.74,t));
          vec3 mist=mix(az,gold,smoothstep(.431,.61,t));
          col+=intensity*mist*(glow*.65+.24*exp(-77.*abs(v.y)-r*3.));
        }
        float ambient=1.-smoothstep(.016,.182,t)+smoothstep(.585,.798,t);
        if(ambient>.001&&(locationId<.5||locationId>4.5))
          col=mix(col,horizon(vec2(p.x*aspect,p.y)*.768,locationId),ambient);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  });
  const background = new T.Mesh(new T.PlaneGeometry(2, 2), shader);
  background.renderOrder = -30;
  background.frustumCulled = false;
  scene.add(background);
  const tunnel = timeTunnel(scene, fog);
  return {
    arts,
    frieze,
    resize(camera) {
      shader.uniforms.aspect.value = camera.aspect;
    },
    travel(a, b, t, travel, hand, bank, watch = null) {
      tunnel.update(watch, shader.uniforms.aspect.value);
      background.visible = watch?.veil !== 1;
      shader.uniforms.phase.value = t;
      shader.uniforms.locationId.value = (t < 0.5 ? a : b) % worlds.length;
      shader.uniforms.bank.value = bank;
      for (const h of halls.values()) h.root.visible = false;
      if (t < 0.221)
        hall(a % worlds.length).place(travel, ramp(0.037, 0.221, t));
      if (t > 0.53) hall(b % worlds.length).place(travel - 54, 0);
      fly(t, travel, hand, watch?.bridge ?? 1);
    },
    dispose() {
      tunnel.dispose();
      books.dispose();
      arts.dispose();
      frieze.dispose();
      fog.dispose();
    },
  };
}

// Each relief occupies a separate band in a single atlas. The trim wraps
// around the pilasters as well as the horizontal shelf edges.
export function moulding(parent, map, style) {
  const material = new T.MeshStandardMaterial({
    map,
    metalness: 0.17,
    roughness: 0.51,
  });
  return (x, y, z, width, height, repeat = 1, angle = 0) => {
    const geometry = new T.PlaneGeometry(width, height, repeat * 2, 1);
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const k = uv.getX(i) * repeat;
      uv.setXY(
        i,
        0.006 + 0.988 * (1 - Math.abs((k % 2) - 1)),
        1 - (style + 0.032 + 0.936 * (1 - uv.getY(i))) / 5,
      );
    }
    const trim = new T.Mesh(geometry, material);
    trim.position.set(x, y, z);
    trim.rotation.z = angle;
    parent.add(trim);
    return trim;
  };
}
