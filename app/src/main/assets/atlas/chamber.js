import { furnishing } from "./interiors.js";
import * as T from "./three.js";

// Each chamber occupies the same world as its shelf. The floor is y=-2.71,
// the shelf sits at z=-6 and the back wall at z=-16. No projected hall art.
const palettes = [
  // column, shadow, accent, clerestory, lamp
  [0x982e21, 0x35191c, 0xd69342, 0x4a81ae, 0xffab48],
  [0xb19a80, 0x36232a, 0xe0b163, 0x97bada, 0xffca79],
  [0x126777, 0x091d3a, 0xcfa355, 0x37b7ea, 0x83e9ff],
  [0x784431, 0x201d20, 0xc58043, 0xf3c38f, 0xffb45e],
  [0xba793b, 0x3e2621, 0xe1b054, 0xe9984c, 0xffba49],
  [0xe2cfb6, 0x574b45, 0xd8a54b, 0xa0cce1, 0xffc668],
];
const half = Math.PI / 2;
const TAU = 2 * Math.PI;
const sides = [-1, 1];
const normal = 0,
  metal = 1,
  luminous = 2,
  windowPane = 3,
  row = 4,
  floor = 5,
  globe = 6;
function surfaces(style, spines, opening, detail, arts) {
  const [, shade, gold, light, lamp] = palettes[style];
  return new T.ShaderMaterial({
    uniforms: {
      spines: { value: spines },
      detail: { value: detail },
      opening,
      arts: { value: arts },
      clock: { value: 0 },
      ambience: { value: new T.Color(shade) },
      sun: { value: new T.Color(lamp) },
      skylight: { value: new T.Color(light) },
      trim: { value: new T.Color(gold) },
      region: { value: style },
    },
    vertexShader: `
      attribute float finish;
      varying float kind;
      varying vec3 n,base,p;
      varying vec2 tc;
      uniform float opening,clock;
      void main(){
        kind=finish;tc=uv;base=instanceColor;
        mat3 basis=mat3(instanceMatrix);
        n=normalize(basis*normal);
        vec3 pos=(instanceMatrix*vec4(position,1.)).xyz;
        vec3 center=instanceMatrix[3].xyz;
        // The arcades draw apart as the camera penetrates the fissures.
        float wing=sign(center.x)*opening;
        pos.x+=wing*(1.3+abs(center.z)*.27);
        pos.y+=(center.y< -2.?-3.:max(0.,center.y*.48))*opening;
        if(abs(finish-8.)<.5 || abs(finish-14.)<.5){
            float seed=center.x*3.17+center.z;
            pos.y+=mod(center.y+clock*(.27+.078*cos(seed)),40.)-center.y;
            pos.x+=.37*sin(clock*.27+seed);
        }
        p=pos;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
      }`,
    fragmentShader: `
      varying float kind;
      varying vec2 tc;
      varying vec3 n,base,p;
      uniform vec3 sun,skylight,trim,ambience;
      uniform float opening,region;
      uniform sampler2D spines,detail,arts;
      uniform mat4 modelMatrix;
      float hash(vec2 a){return fract(52.982*fract(dot(a,vec2(.06711056,.00583715))));}
      float sq(float x){return x*x;}
      float grid(float x){
        float grad=min(.23,.6*fwidth(x)+.002);
        return 1.-smoothstep(.001,grad+.002,abs(fract(x+.5)-.5));
      }
      void main(){
        vec3 observer=cameraPosition-modelMatrix[3].xyz;
        vec3 eye=normalize(observer-p);
        vec3 norm=normalize(n);
        float dust=hash(gl_FragCoord.xy);
        vec2 point=p.xz+vec2(.77,-.49)*p.y;
        vec3 grain=texture2D(detail,point*.157).rgb;
        float patina=dot(grain-.5,vec3(.18,.14,.125));
        float lampZ=mod(p.z+7.3,3.6)-1.8;
        vec3 toLamp=vec3(3.32-abs(p.x),3.36-p.y,-lampZ);
        toLamp.x*=sign(p.x);
        float beam=1./(.42+dot(toLamp,toLamp));
        vec3 lightDir=normalize(toLamp);
        float depth=clamp((-p.z-3.)*.073,0.,1.);
        float facing=max(0.,dot(norm,lightDir));
        vec3 col;
if(kind>14.5 || (kind>11.5&&kind<12.5) || (kind>8.5&&kind<9.5)){
    vec2 q=p.xz+vec2(0.,6.);
    float edge=abs(q.x);
    float contact=exp(-sq(max(0.,edge-2.089)*3.4)-sq(max(0.,abs(q.y)-.55)*3.61));
    if(kind>14.5){
      float line=max(grid(q.x/1.8),grid(q.y/1.8));
      float vein=sin(6.*q.x+q.y*3.+3.*grain.r+sin(q.y*3.))*.5+.5;
      col=base*(.64+patina*.47-.17*pow(vein,8.))*(1.-line*.43);
      if(region==5.){
        float slats=mod(q.x+q.y*.3,3.6);
        col*=mix(vec3(.52,.59,.75),vec3(1.19,1.03,.89),smoothstep(.38,.85,abs(slats-1.8)));
        float band=abs(length(q)-2.97);
        col=mix(col,vec3(.039,.117,.173),1.-smoothstep(.11,.13,band));
        col+=trim*(1.-smoothstep(.016,.039,abs(band-.09)));col*=1.-.61*exp(-sq((edge-4.036)*.744)-sq((q.y+.45)*.801));
      }else{
        float carpet=1.-smoothstep(1.71,1.76,edge);
        col=mix(col,vec3(.118,.012,.014)+patina*.037,carpet);
        col+=trim*(1.-smoothstep(.011,.03,abs(edge-1.58)))*.38;
        col+=trim*step(.33,sin(q.y*23.))*(1.-smoothstep(.008,.09,abs(edge-1.419)))*.19;
      }
    }else if(kind>11.5){
      float u=q.y/.39;
      float seam=max(grid(u),grid(q.x/3.52+.5*mod(floor(u),2.)));
      float streak=texture2D(detail,vec2(q.x*.014,q.y*.95)).b;
      col=base*(.456+.29*streak+.34*patina)*(1.-.71*seam);
      col+=sun*exp(-sq((edge-3.27)*1.67)-sq(q.y*.342))*.243;
      col+=skylight*.057*(.26+grain.x);
   vec2 table=vec2(edge-3.721,q.y+(p.x<0.?.561:1.48));
   col*=1.-.82*exp(-sq(table.x*.92)-sq(table.y*1.23));
   col*=1.-.72*exp(-sq((edge-3.41)*2.29)-sq((table.y-1.)*2.61));
    }else{
      vec2 matUV=vec2(q.x/1.92,q.y/3.84);
      float seam=max(grid(matUV.x),grid(matUV.y));
      float weave=.932+.052*sin(q.y*360.)+.134*patina;
      col=base*(.633+.149*cos(floor(matUV.x)*15.))*weave;
      if(abs(fract(matUV.x+.5)-.5)<.022)col=vec3(.014,.047,.031)*(.85+.157*sin(q.y*38.));
      col*=1.-seam*.32;
      col+=sun*.214*exp(-sq((edge-3.42)*1.667)-sq(q.y+.47));
    }
    col*=1.-.808*contact;
    col*=1.-.57*smoothstep(2.24,5.86,q.y);
  }else if(kind>13.5||abs(kind-6.)<.5){
    float d=length(tc-.5)*2.;
    float halo=max(0.,1.-d)*(1.-smoothstep(.06,.53,opening));
    gl_FragColor=vec4(base*halo*halo,.74*halo);
    #include <colorspace_fragment>
    return;
  }else if(kind>12.5){
    float fold=sin(tc.x*37.+tc.y*2.);
    col=base*(.72+.35*fold+.113*patina);
    col+=trim*.39*step(.467,abs(tc.x-.5));
    col+=trim*.24*step(.486,abs(tc.y-.5));
  }else if(kind>10.5){
    vec2 v=tc*vec2(2.,4.);
    vec2 cell=fract(v)-.5;
    float k=length(cell);
    float rose=sin(atan(cell.y,cell.x)*8.)+k*6.;
    col=mix(vec3(.052,.095,.342),vec3(.716,.268,.08),step(.5,cos(rose*2.)));
    col+=vec3(.286,.415,.76)*smoothstep(.27,.84,tc.y);
    col*=.37+.652*smoothstep(.025,.049,abs(k-.36));
    col*=.22+.78*step(.057,min(abs(cell.x),abs(cell.y)));
  }else if(kind>9.5){
    float v=abs(sin(1.63*p.y+2.96*p.x+2.31*grain.g+sin(p.z*6.)));
    float light=.421+.462*dot(norm,normalize(vec3(.52,.55,.36)));
    col=base*(.747+.116*patina-.129*pow(v,13.))*mix(vec3(.438,.56,.72),vec3(1.21,1.088,.91),light);
    col*=.376+.624*smoothstep(-2.72,-1.41,p.y);
  }else if(kind>7.5){
    col=mix(vec3(1.,.68,.15),vec3(.999,.109,.011),smoothstep(.0,.774,tc.y));
    col*=.984-.27*smoothstep(.88,.986,tc.y);
  }else if(kind>6.5){
    col=texture2D(arts,vec2(tc.x,.003+tc.y*.493)).rgb*(.591+.19*sin(tc.x*8.)+.178*grain.g);
  }else if(kind>4.5){
          vec2 q=vec2(p.x,p.z+6.);
          float radius=length(q);
          float a=atan(q.y,q.x);
          float polish=.974+.026*sin(q.y*213.+dust*4.);
          float axis=abs(q.x);
          float corner=length(vec2(axis-4.235,lampZ));
          float falloff=smoothstep(.33,.996,corner);
          float rim=1.-smoothstep(.0,.35,abs(axis-4.33));
          vec3 tile=ambience*.25+vec3(.007,.007,.012);
          float seams=max(grid(q.x/1.22),grid(q.y/1.22));
          float bands;
          if(region==3.){
            seams=max(grid(q.x/.43),grid(q.y/2.86));
            bands=1.-smoothstep(.002,.038,abs(axis-2.32));
          }else{
            bands=1.-smoothstep(.008,.024,abs(radius-2.65));
            bands+=1.-smoothstep(.032,.05,abs(radius-2.83));
            bands+=step(.73,cos(a*48.))*(1.-smoothstep(.017,.05,abs(radius-2.5)));
            bands+=1.-smoothstep(.00,.029,abs(axis-3.24));
          }
          col=tile+trim*(.195*bands+.012*seams);
          // Reflect the lantern positions in the polished floor. Blur grows
          // with distance from each foot, and follows the moving camera.
          vec2 lampPos=observer.xz+(p.xz-observer.xz)*(1.+6.097/max(.1,observer.y+2.737));
          float lampDistance=abs(abs(lampPos.x)-3.32)+.23*(grain.b-.5);
          float lamps=exp(-sq(lampDistance*1.87))*(1.-smoothstep(15.,19.,-lampPos.y));
          float shaft=exp(-sq(lampDistance*5.53))*exp(-sq(1.3*(mod(lampPos.y+7.05,3.6)-1.8)));
          float contact=exp(-sq(max(0.,axis-2.03)*3.9)-sq(max(0.,abs(q.y)-.54)*5.));
          col+=sun*(.064*lamps+.226*shaft+.065*exp(-sq((axis-3.75)*1.81)));
          col+=skylight*.047*exp(-sq(axis-4.26));
          col*=mix(.16,1.,falloff)*(.53+.47*smoothstep(.0,.74,5.74-axis))*(1.-.77*contact);
          float k=(observer.z+5.46)/max(.05,observer.z-p.z);
          float x=abs(mix(observer.x,p.x,k));
          float y=(k-1.)*(observer.y+2.737)+.043*patina;
          float width=1.-smoothstep(2.01,2.32,x+patina*.22);
          vec3 reflected=ambience*.27+.012+trim*(.16*exp(-sq((y-.095)*16.))+.079*exp(-sq((y-.44)*7.)));
          reflected+=trim*.047*exp(-sq((x-1.82)*5.));
          col=mix(col,reflected,width*smoothstep(-.02,.065,y)*(1.-smoothstep(.42,2.21,y))*(1.-opening));
          col*=polish*(1.+patina)*(.86+.14*grain.r)*(1.-.44*seams);
          col*=1.-smoothstep(3.51,6.9,q.y)*.59;
        }else if(kind>3.5){
          vec2 st=vec2(tc.x,tc.y);
          st.x=fract(st.x+floor((p.z+1.87)/3.6)*.218);
          col=texture2D(spines,st).rgb*(.21+sun*beam*2.1);
          col*=.47+.53*smoothstep(0.,.59,fract((p.y+2.32)*1.092));
        }else if(kind>2.5){
          vec2 edge=min(tc,1.-tc);
          float proximity=smoothstep(.0,.21,min(edge.x,edge.y));
          col=base*(.16+.46*proximity)*(1.1-tc.y*.55);
          col+=vec3(.017,.013,.022);
        }else if(kind>1.5){
          col=base*(.59+.55*max(dot(norm,eye),0.))+.12*sun;
        }else{
          float rim=1.-abs(dot(norm,eye));
          float height=smoothstep(-2.74,-1.67,p.y);
          float filigree=step(.5,kind);
          float gloss=pow(max(dot(norm,normalize(eye+lightDir)),0.),18.);
          float sunward=max(0.,dot(norm,normalize(vec3(.6,.89,.3))));
          float strands=sin(63.*p.x+sin(p.y*.8)*2.+p.z*41.+dust);
          vec3 fill=vec3(.12+.175*sunward)+.22*skylight*(.47+rim);
          col=base*(fill+sun*beam*(.48+1.72*facing))*(.94+strands*.035+patina);
          float glint=pow(max(0.,dot(norm,normalize(vec3(-sign(p.x)*.67,.17,.74)))),29.);
          col+=glint*(.019+.121*filigree)*mix(sun,skylight,.41);
          float belt=step(1.5,region)*(1.-step(2.5,region)+step(3.5,region)*(1.-step(4.5,region)))*(1.-smoothstep(.25,.294,abs(p.y+1.921)))*step(3.59,abs(p.x))*step(abs(p.x),4.82);
          float engraving=pow(abs(sin(tc.x*62.83+sin(tc.y*12.)*1.5)),9.);
          col=mix(col,col*.65+trim*(.07+.24*engraving),belt);
          col+=sun*gloss*(.16+.8*filigree)*min(1.,beam*4.);
          col+=trim*filigree*(.079+.22*sq(rim));
          col*=.27+.73*height;
          col*=.46+.54*smoothstep(-2.,1.14,p.y);
          col*=1.-.43*smoothstep(4.63,6.5,p.y);
        }
        if(abs(kind-8.)>.5 && abs(kind-10.)>.5 && abs(kind-15.)>.5){
        col=mix(col,ambience*.49+.058*skylight,depth*depth*.339);
        col*=1.-.56*smoothstep(3.94,8.55,length(p.xy));
        col*=1.-.42*smoothstep(5.3,10.8,p.y);
        }
        if(opening>0.){
          float r=length(p.xy)/max(1.,-p.z);
          float a=atan(p.y,p.x);
          float edge=opening*2.75-r*(1.+.092*sin(a*8.+r*3.)+.063*sin(a*13.));
          if(edge>0.)discard;
          col+=sun*exp(27.*edge)*.75;
        }
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  });
}
export function chamber(style, spines, detail, arts) {
  const [wood, shade, gold, light, lamp] = palettes[style];
  const root = new T.Group(),
    opening = { value: 0 },
    groups = new Map();
  const common = surfaces(style, spines, opening, detail, arts);
  const cube = new T.BoxGeometry(),
    pillar = new T.CylinderGeometry(0.5, 0.545, 1, 18);
  const arch = new T.TorusGeometry(1, 0.046, 6, 36, Math.PI);
  const circle = new T.TorusGeometry(1, 0.026, 7, 64);
  const bulb = new T.SphereGeometry(0.5, 12, 8),
    pane = new T.PlaneGeometry();
  const halo = new T.PlaneGeometry();
  const taper = new T.CylinderGeometry(0.55, 0.362, 1, 16);
  const pose = new T.Object3D();
  function put(geometry, color, k, x, y, z, w, h, b, rx = 0, ry = 0, rz = 0) {
    if (!groups.has(geometry)) groups.set(geometry, []);
    pose.position.set(x, y, z);
    pose.rotation.set(rx, ry, rz);
    pose.scale.set(w, h, b);
    pose.updateMatrix();
    groups
      .get(geometry)
      .push({ matrix: pose.matrix.clone(), color: new T.Color(color), k });
  }
  const bar = (...args) => put(cube, ...args);
  const band = (...args) => put(pillar, ...args);
  const ring = (x, y, z, r, color, k = metal) =>
    put(circle, color, k, x, y, z, r, r, r);
  function lantern(x, y, z, r) {
    band(shade, normal, x, (9 + y) * 0.5, z, 0.018, 9 - y, 0.018);

    put(pillar, lamp, luminous, x, y, z, r, r * 1.53, r);
    for (const sign of sides) {
      band(
        gold,
        metal,
        x,
        y + sign * r * 0.69,
        z,
        r * 0.88,
        r * 0.16,
        r * 0.88,
      );
      band(
        shade,
        normal,
        x,
        y + sign * r * 0.82,
        z,
        r * 0.64,
        r * 0.127,
        r * 0.64,
      );
    }
    for (let j = 0; j < 6; j++) {
      const a = (j * TAU) / 6;

      bar(
        gold,
        metal,
        x + Math.cos(a) * r * 0.52,
        y,
        z + Math.sin(a) * r * 0.52,
        0.018,
        r * 1.42,
        0.018,
      );
    }
    if (style === 2) {
      band(gold, metal, x, y - r * 1.24, z, r * 0.064, r * 0.92, r * 0.064);
      put(
        bulb,
        lamp,
        luminous,
        x,
        y - r * 1.76,
        z,
        r * 0.16,
        r * 0.27,
        r * 0.16,
      );
    }
    put(halo, lamp, globe, x, y, z + 0.28, r * 6.5, r * 6.5, 1);
  }
  if (style !== 2 && style !== 4) {
    furnishing(style, {
      bar,
      band,
      put,
      cube,
      halo,
      pane,
      bulb,
      circle,
      taper,
    });
  } else {
    // Recessed side libraries and windows, with independent vertical mullions.
    for (const d of sides) {
      bar(shade, normal, d * 5.91, 3, -9, 0.26, 12, 16);
      for (let j = 0; j < 4; j++) {
        const z = -3.7 - 3.6 * j;
        if (style === 4) {
          for (let n = 0; n < 6; n++)
            bar(
              n % 2 ? wood : shade,
              normal,
              d * 5.65,
              0.4 + n * 0.33,
              z,
              0.22,
              0.23,
              3.514,
            );
          for (const sign of sides) {
            bar(
              gold,
              metal,
              d * 5.48,
              -0.95,
              z + sign * 0.668,
              0.27,
              2.153,
              0.213,
              sign * 0.323,
            );
          }
        } else
          put(pane, wood, row, d * 5.73, -0.49, z, 3.46, 3.64, 1, 0, -d * half);
        for (let m = 0; m <= 4; m++) {
          bar(wood, normal, d * 5.62, -2.32 + m * 0.916, z, 0.26, 0.104, 3.59);
          bar(gold, metal, d * 5.48, -2.294 + m * 0.916, z, 0.039, 0.035, 3.58);
        }
        put(
          pane,
          light,
          windowPane,
          d * 5.72,
          4.79,
          z,
          3.25,
          6,
          1,
          0,
          -d * half,
        );
        for (let i = -3; i <= 3; i++)
          bar(
            shade,
            normal,
            d * 5.65,
            4.79,
            z + i * 0.538,
            0.17,
            i % 3 === 0 ? 6.21 : 6.04,
            0.077,
          );
        for (let i = 0; i <= 7; i++)
          bar(wood, normal, d * 5.621, 1.77 + i * 0.862, z, 0.2, 0.066, 3.41);
        if (style === 2)
          put(
            arch,
            gold,
            metal,
            d * 5.42,
            5.41,
            z,
            1.59,
            2.31,
            2,
            0,
            -d * half,
          );
      }
      for (let j = 0; j < 4; j++) {
        const z = -5.5 - 3.6 * j,
          x = d * 4.235;
        const w = style === 4 ? 1.07 : 0.48;
        const shaft = pillar;
        put(shaft, wood, normal, x, 1.736, z, w, 8.11, w);
        for (const [y, f, h, colour] of [
          [-2.52, 1.61, 0.4, shade],
          [-2.61, 1.73, 0.069, gold],
          [-2.303, 1.56, 0.078, wood],
          [-2.199, 1.41, 0.043, shade],
          [-2.24, 1.47, 0.14, gold],
          [-1.91, 1.18, 0.54, wood],
          [-1.62, 1.23, 0.06, gold],
          [4.81, 1.13, 0.13, gold],
          [5.62, 1.38, 0.16, gold],
          [5.939, 1.63, 0.44, wood],
          [6.24, 1.93, 0.13, gold],
        ]) {
          put(
            shaft,
            colour,
            colour === gold ? metal : normal,
            x,
            y,
            z,
            w * f,
            h,
            w * f,
          );
        }
        if (style === 4) {
          put(taper, gold, metal, x, 5.34, z, w * 1.54, 1.13, w * 1.54);
          for (let m = 0; m < 8; m++)
            band(
              m % 2 ? shade : light,
              normal,
              x,
              4.1 + m * 0.079,
              z,
              w * 1.084,
              0.042,
              w * 1.084,
            );
        } else {
          for (let k = 0; k < 10; k++) {
            const a = (k * TAU) / 10;
            band(
              gold,
              metal,
              x + Math.sin(a) * w * 0.54,
              1.544,
              z + Math.cos(a) * w * 0.54,
              0.031,
              6.29,
              0.031,
            );
          }
        }
        lantern(3.32 * d, 3.36, z + 0.25, 0.377);
      }
    }
    // Vault ribs over the nave, descending in perspective.
    for (let j = 0; j < 4; j++) {
      const z = -5.5 - 3.6 * j;
      if (style === 2) {
        put(arch, wood, normal, 0, 4.85, z, 4.2, 4.33, 6.34);
        put(arch, gold, metal, 0, 4.85, z + 0.16, 4.11, 4.33, 1.7);
        if (style === 2)
          for (const d of sides)
            bar(
              gold,
              metal,
              1.74 * d,
              7.534,
              z,
              0.081,
              4.41,
              0.126,
              0,
              0,
              d * 0.92,
            );
      } else {
        bar(wood, normal, 0, 6.52, z, 11.53, 0.65, 0.77);
        for (const y of [6.2, 6.69])
          bar(gold, metal, 0, y, z + 0.4, 11.51, 0.048, 0.13);
        if (style === 4)
          bar(light, windowPane, 0, 6.33, z + 0.406, 10.56, 0.085, 0.04);
      }
    }
    for (let k = -3; k <= 3; k++)
      bar(wood, normal, k * 1.69, 9.17, -8, 0.23, 0.33, 16);
    bar(shade, normal, 0, 9.52, -8, 12, 0.51, 16);
    bar(shade, normal, 0, 3.71, -16.56, 12.21, 13.2, 0.39);
    // A different light well at the vanishing point of each architecture.
    const y = style === 4 ? 4.48 : 5.235,
      z = -15.94;
    for (let i = -6; i <= 6; i++) {
      bar(wood, normal, i * 0.882, 3.61, z - 0.32, 0.092, 12.6, 0.09);
      if (Math.abs(i) > 3)
        bar(light, windowPane, i * 0.882, 3.66, z - 0.35, 0.68, 8.92, 0.048);
    }
    const count = style === 4 ? 28 : 16;
    if (style === 4) {
      for (const d of sides)
        for (let i = 0; i < 10; i++)
          bar(
            i % 2 ? gold : wood,
            metal,
            d * (1.34 + i * 0.35),
            y + i * 0.062,
            z + 0.21,
            0.31,
            1.97 - i * 0.12,
            0.1,
            0,
            0,
            -d * 0.39,
          );
    }
    {
      const r = style === 4 ? 1.64 : 2.65;
      ring(0, y, z, r, gold);
      ring(0, y, z, r * 0.914, wood);
      ring(0, y, z, r * 0.66, gold);
      for (let i = 0; i < count; i++) {
        const a = (i * TAU) / count;
        bar(
          gold,
          metal,
          Math.sin(a) * r * 0.816,
          y + Math.cos(a) * r * 0.816,
          z + 0.14,
          0.047,
          r * 0.28,
          0.071,
          0,
          0,
          -a,
        );
        if (style === 2) {
          bar(
            style === 2 ? light : gold,
            metal,
            Math.sin(a) * r * 0.714,
            y + Math.cos(a) * r * 0.714,
            z + 0.171,
            0.085,
            r * 0.913,
            0.133,
            0,
            0,
            -a + 0.91,
          );
        }
      }
    }
    const radius = style === 4 ? 0.78 : 1.283;
    put(bulb, lamp, luminous, 0, y, z + 0.34, radius, radius, 0.29);
    put(halo, lamp, globe, 0, y, z + 0.57, 7.5, 7.5, 1);

    bar(shade, normal, 0, -2.33, z, 11, 0.8, 0.56);
    put(pane, shade, floor, 0, -2.71, -7.17, 13, 19.05, 1, -half);
  }
  for (const [geo, parts] of groups) {
    let material = common;
    if (geo === halo) {
      material = common.clone();
      material.uniforms = common.uniforms;
      material.transparent = true;
      material.depthWrite = false;
      material.blending = T.AdditiveBlending;
    }
    const mesh = new T.InstancedMesh(geo, material, parts.length);
    geo.setAttribute(
      "finish",
      new T.InstancedBufferAttribute(
        new Float32Array(parts.map((o) => o.k)),
        1,
      ),
    );
    parts.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
    });
    mesh.frustumCulled = false;
    root.add(mesh);
  }
  function place(position, split) {
    root.visible = split < 1;
    common.uniforms.clock.value = performance.now() * 0.001;
    opening.value = split;
    root.position.z = position;
  }
  return { root, place };
}
