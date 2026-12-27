import * as T from "./three.js";
import { ramp } from "./voyage.js";

// Preserve sharp text and the full native resolution at rest. During a flight,
// use a bounded scene buffer and a small light buffer for glare and speed blur.
export function lens(renderer) {
  const frame = new T.WebGLRenderTarget(1, 1);
  const bloom = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const camera = new T.Camera(),
    post = new T.Scene();
  const geo = new T.PlaneGeometry(2, 2);
  const uniforms = {
    colour: { value: frame.texture },
    lights: { value: bloom.texture },
    stepUV: { value: new T.Vector2() },
    t: { value: 0 },
    speed: { value: 0 },
    still: { value: 0 },
    hand: { value: 1 },
    ratio: { value: 1 },
  };
  const vs = `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`;
  const bright = new T.ShaderMaterial({
    vertexShader: vs,
    depthTest: false,
    depthWrite: false,
    uniforms,
    fragmentShader: `varying vec2 v;uniform sampler2D colour;uniform vec2 stepUV;
 void main(){
    vec3 c=texture2D(colour,v).rgb;
    c+=texture2D(colour,v+stepUV*vec2(1.,1.)).rgb;
    c+=texture2D(colour,v+stepUV*vec2(-1.,1.)).rgb;
    c+=texture2D(colour,v+stepUV*vec2(1.,-1.)).rgb;
    c+=texture2D(colour,v-stepUV).rgb;
    gl_FragColor=vec4(max(vec3(0.),c*.2-.11),1.);
 }`,
  });
  const composite = new T.ShaderMaterial({
    vertexShader: vs,
    depthTest: false,
    depthWrite: false,
    uniforms,
    fragmentShader: `varying vec2 v;uniform sampler2D colour,lights;uniform float t,speed,hand,ratio,still;uniform vec2 stepUV;
 void main(){
    vec2 d=v-.5;
    float r=length(d);
    float k=smoothstep(.0,.13,t)*(1.-smoothstep(.79,.94,t));
    vec2 motion=(d+.18*hand*vec2(-d.y,d.x))*(.003+.087*speed*speed)*r;
    vec3 c=texture2D(colour,v).rgb*2.;
    for(int i=1;i<5;i++){
      c+=texture2D(colour,v-motion*(float(i)*.25)).rgb;
    }
    c*=.166667;
    vec3 glow=texture2D(lights,v).rgb*.22;
    vec2 u=stepUV*5.;
    for(int i=0;i<8;i++){
       float a=float(i)*2.399963;
       vec2 sampleAt=v+u*vec2(cos(a),sin(a))*(1.+float(i)*.387);
       glow+=texture2D(lights,sampleAt).rgb*.105;
    }
    float release=smoothstep(.04,.13,t)*(1.-smoothstep(.13,.212,t));
    float align=smoothstep(.574,.703,t)*(1.-smoothstep(.708,.831,t));
    vec2 p=d*vec2(ratio,1.);
    float spot=exp(-length(p)*5.);
    float flare=exp(-abs(p.y)*132.-abs(p.x)*3.);
    vec3 gold=vec3(1.,.52,.18);
    c+=glow*k*(.59+speed*.43+align*.38);
    c+=gold*(align*.065+(.52*release+.24*align)*(spot+flare));
    c*=1.-.51*smoothstep(.23,.77,r)*k;
    // Roll off the sustained amber light so carvings are visible through the gate.
    vec3 hi=max(vec3(0.),c-.58);
    c-=align*(hi-hi/(1.+hi*2.35));
    if(still>0.){
      // A short cold wave bleaches the room. Its radius and all other
      // movement hold together before the fracture propagates.
      vec2 q=p/min(1.,ratio);
      float ring=length(q);
      float front=.046+still*.325;
      float edge=exp(-abs(ring-front)*103.);
      float sweep=exp(-abs(ring-front)*14.);
      float gray=dot(c,vec3(.2126,.7152,.0722));
      vec3 frozen=mix(c,gray*vec3(.63,.85,1.13),.85);
      frozen*=1.-.55*smoothstep(.21,.86,ring);
      frozen+=vec3(.33,.59,.87)*(.15*sweep+.38*edge);
      c=mix(c,frozen,still);
    }
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
 }`,
  });
  const quad = new T.Mesh(geo, bright);
  quad.frustumCulled = false;
  post.add(quad);
  const size = new T.Vector2();
  return {
    render(scene, eye, t, speed, hand, scratch = null, still = 0) {
      if (scratch) size.set(32, 32);
      else renderer.getDrawingBufferSize(size);
      const scale = Math.min(1, Math.sqrt(1240000 / (size.x * size.y)));
      const w = Math.max(1, Math.round(size.x * scale)),
        h = Math.max(1, Math.round(size.y * scale));
      if (frame.width !== w || frame.height !== h) {
        frame.setSize(w, h);
        bloom.setSize(Math.ceil(w / 6), Math.ceil(h / 6));
        uniforms.stepUV.value.set(2 / w, 2 / h);
        uniforms.ratio.value = w / h;
      }
      uniforms.t.value = t;
      uniforms.still.value = still;
      uniforms.hand.value = hand;
      uniforms.speed.value =
        speed + 0.45 * ramp(0.085, 0.16, t) * (1 - ramp(0.16, 0.253, t));
      renderer.setRenderTarget(frame);
      renderer.render(scene, eye);
      quad.material = bright;
      renderer.setRenderTarget(bloom);
      renderer.render(post, camera);
      quad.material = composite;
      renderer.setRenderTarget(scratch);
      renderer.render(post, camera);
      if (scratch) renderer.setRenderTarget(null);
    },
    dispose() {
      geo.dispose();
      frame.dispose();
      bloom.dispose();
      bright.dispose();
      composite.dispose();
    },
  };
}
