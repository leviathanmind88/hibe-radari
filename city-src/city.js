// Hibe Radarı – distopik şehir (Three.js). Derleme: city-src/build.sh → docs/js/city.min.js
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const P = 54, HW = 7;                 // sokak aralığı, sokak yarı genişliği
const FOG = new THREE.Color(0.010, 0.026, 0.034);
const FOG_D = 0.0023;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeIn = t => t * t * t;
const clamp01 = x => Math.max(0, Math.min(1, x));

const GLSL_HASH = `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vnoise(p);p*=2.03;a*=.5;}return s;}`;
const GLSL_FOG = `
uniform vec3 uFogColor; uniform float uFogDensity;
vec3 applyFog(vec3 col, vec3 w){
  float d=length(w-cameraPosition);
  float ff=1.-exp(-pow(uFogDensity*d,2.));
  ff=max(ff,(1.-exp(-d*.0016))*exp(-max(w.y,0.)/40.)*.8);
  return mix(col,uFogColor,clamp(ff,0.,1.));
}`;

export async function createCity(canvas, opts = {}) {
  const mobile = Math.min(innerWidth, innerHeight) < 600;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.debug });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobile ? 1.25 : 1.5));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .95;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(FOG, FOG_D);
  scene.background = FOG.clone();
  const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.4, 5000);

  const U = { uTime: { value: 0 }, uFogColor: { value: FOG }, uFogDensity: { value: FOG_D } };
  const R = rng(20261214);
  const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();
  await fontsReady;

  // ---------------- gökyüzü
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime: U.uTime },
    vertexShader: `varying vec3 vD; void main(){vD=normalize(position);vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p.xyww;}`,
    fragmentShader: `uniform float uTime; varying vec3 vD; ${GLSL_HASH}
      void main(){float h=vD.y;
        vec3 c=mix(vec3(.022,.06,.075),vec3(.003,.008,.014),smoothstep(-.02,.55,h));
        c+=vec3(.05,.17,.21)*exp(-abs(h-.04)*6.)*.55;          // camgöbeği gece ışığı
        c+=vec3(.28,.13,.04)*exp(-abs(h)*16.)*.3;             // ufukta şehir ışığı (amber)
        vec2 g=vec2(atan(vD.z,vD.x)*160.,h*160.);vec2 cell=floor(g);float r=h21(cell);
        float st=step(.9975,r)*smoothstep(.12,.4,h)*(.6+.4*sin(uTime*2.+r*90.));
        float d=length(fract(g)-.5);c+=vec3(.9,.9,1.)*st*(1.-smoothstep(.0,.35,d))*.9;
        gl_FragColor=vec4(c,1.);}`
  }));
  sky.renderOrder = -10; scene.add(sky);

  // ---------------- bulutlar (duman tabakası)
  const sigPos = { value: V3(30, 330, -520) }, sigAmt = { value: 0 };
  const clouds = new THREE.Mesh(new THREE.PlaneGeometry(7000, 7000, 1, 1), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { ...U, uSigPos: sigPos, uSig: sigAmt },
    vertexShader: `varying vec3 vW; void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform float uTime; uniform vec3 uSigPos; uniform float uSig; varying vec3 vW; ${GLSL_HASH}
      void main(){vec2 p=vW.xz*.0021+vec2(uTime*.006,uTime*.002);
        float n=fbm(p)*.75+fbm(p*2.7-uTime*.004)*.35;
        float a=smoothstep(.34,.78,n);
        float d=length(vW.xz-cameraPosition.xz);
        a*=(1.-smoothstep(900.,3200.,d))*.8;
        vec3 c=mix(vec3(.025,.075,.09),vec3(.09,.23,.26),n);
        float sd=length((vW.xz-uSigPos.xz)*vec2(1.,.9));
        float glow=uSig*exp(-sd*sd/18000.);
        c+=vec3(1.,.78,.4)*glow*1.4;a=max(a,glow*.35);
        gl_FragColor=vec4(c,a);}`
  }));
  clouds.rotation.x = -Math.PI / 2; clouds.position.y = 210; clouds.renderOrder = 5; scene.add(clouds);

  // ---------------- zemin
  const groundU = { ...U, uMap: { value: 0 } };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), new THREE.ShaderMaterial({
    uniforms: groundU,
    vertexShader: `varying vec3 vW; void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform float uTime; uniform float uMap; varying vec3 vW; ${GLSL_HASH} ${GLSL_FOG}
      float sd(float x){return abs(mod(x+${(P / 2).toFixed(1)},${P.toFixed(1)})-${(P / 2).toFixed(1)});}
      void main(){float dx=sd(vW.x),dz=sd(vW.z);
        float sx=step(dx,${HW.toFixed(1)}),sz=step(dz,${HW.toFixed(1)});float st=max(sx,sz);
        vec3 c=mix(vec3(.018,.018,.026),vec3(.010,.010,.016),st);
        float dash=sx*(1.-sz)*(1.-smoothstep(.08,.16,dx))*step(fract(vW.z/7.),.5)+sz*(1.-sx)*(1.-smoothstep(.08,.16,dz))*step(fract(vW.x/7.),.5);
        c+=dash*vec3(.45,.30,.08)*.6;
        float curb=(1.-smoothstep(0.,.5,abs(dx-${HW.toFixed(1)})))*(1.-sz)+(1.-smoothstep(0.,.5,abs(dz-${HW.toFixed(1)})))*(1.-sx);
        c+=curb*vec3(.03,.20,.30)*(.25+uMap*1.6);
        float wet=smoothstep(.55,.8,fbm(vW.xz*.15))*st;c+=wet*vec3(.025,.02,.045);
        float r=length(vW.xz-vec2(0.,-90.));float ring=mod(r-uTime*70.,650.);
        c+=uMap*vec3(.1,.8,1.)*(1.-smoothstep(0.,5.,ring))*(1.-smoothstep(200.,1100.,r))*.5;
        float gx=1.-smoothstep(0.,1.2,abs(mod(vW.x+${P / 2}.,${P * 2}.)-${P}.));float gz=1.-smoothstep(0.,1.2,abs(mod(vW.z+${P / 2}.,${P * 2}.)-${P}.));
        c+=uMap*(gx+gz)*vec3(.0,.06,.09);
        gl_FragColor=vec4(applyFog(c,vW),1.);}`
  }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);

  // ---------------- binalar
  const blds = [];      // {x,z,w,d,h,lit,pal,crown}
  const lots = [];      // sokağa bakan cepheler için
  const NX = mobile ? 6 : 8, NZ0 = mobile ? -10 : -13, NZ1 = 3;
  const shopBlock = (i, j) => (i === -1 || i === 0) && j === -1;
  for (let i = -NX; i < NX; i++) for (let j = NZ0; j < NZ1; j++) {
    const x0 = i * P + HW, x1 = (i + 1) * P - HW, z0 = j * P + HW, z1 = (j + 1) * P - HW;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const dc = Math.hypot(cx * .9, cz + 170);
    const base = 16 + 150 * Math.exp(-dc / 280);
    const sub = [];
    const r = R();
    if (shopBlock(i, j)) { // dükkânların olduğu blok: caddeye bakan alçak bina + arkada kuleler
      const near = i === -1 ? [x1 - 16, x1] : [x0, x0 + 16];
      sub.push({ x0: near[0], x1: near[1], z0, z1, h: 26 + R() * 6, fixed: true });
      const far = i === -1 ? [x0, x1 - 17.5] : [x0 + 17.5, x1];
      sub.push({ x0: far[0], x1: far[1], z0, z1: (z0 + z1) / 2 - .8 }, { x0: far[0], x1: far[1], z0: (z0 + z1) / 2 + .8, z1 });
    } else if (r < .25) sub.push({ x0, x1, z0, z1 });
    else if (r < .55) { const m = x0 + 12 + R() * 16; sub.push({ x0, x1: m - .8, z0, z1 }, { x0: m + .8, x1, z0, z1 }); }
    else if (r < .8) { const m = z0 + 12 + R() * 16; sub.push({ x0, x1, z0, z1: m - .8 }, { x0, x1, z0: m + .8, z1 }); }
    else { const mx = x0 + 14 + R() * 12, mz = z0 + 14 + R() * 12; sub.push({ x0, x1: mx - .8, z0, z1: mz - .8 }, { x0: mx + .8, x1, z0, z1: mz - .8 }, { x0, x1: mx - .8, z0: mz + .8, z1 }, { x0: mx + .8, x1, z0: mz + .8, z1 }); }
    for (const s of sub) {
      let h = s.h || base * (.3 + Math.pow(R(), 2) * 1.35);
      if (!s.fixed && R() < .07) h *= 1.7;
      h = Math.max(9, Math.min(185, h));
      const ins = s.fixed ? 0 : R() * 1.6;
      const b = { x: (s.x0 + s.x1) / 2, z: (s.z0 + s.z1) / 2, w: s.x1 - s.x0 - ins * 2, d: s.z1 - s.z0 - ins * 2, h, lit: .07 + Math.pow(R(), 1.5) * .38, pal: R(), crown: h > 60 && R() < .26 ? (R() < .5 ? .3 : .8) : 0 };
      blds.push(b); lots.push({ ...b, x0: s.x0 + ins, x1: s.x1 - ins, z0: s.z0 + ins, z1: s.z1 - ins, onX0: s.x0 === x0, onX1: s.x1 === x1, onZ0: s.z0 === z0, onZ1: s.z1 === z1 });
      if (h > 75 && !s.fixed && R() < .55) { // kademeli kule
        const k = .55 + R() * .2; blds.push({ x: b.x + (R() - .5) * 4, z: b.z + (R() - .5) * 4, w: b.w * k, d: b.d * k, h: h + 15 + R() * 45, lit: b.lit, pal: b.pal, crown: R() < .5 ? .8 : .3 });
      }
    }
  }
  // fener kulesi (ana sayfada sol önde)
  const towerB = { x: -84, z: 128, w: 26, d: 22, h: 78, lit: .3, pal: .2, crown: 0 };
  for (let k = blds.length - 1; k >= 0; k--) { const b = blds[k]; if (Math.abs(b.x - towerB.x) < 30 && Math.abs(b.z - towerB.z) < 28) blds.splice(k, 1); }
  blds.push(towerB);
  for (const b of blds) { if (b === towerB) continue; if (b.h > 85 && R() < .5) b.spire = 14 + R() * 40; else if (b.h > 55 && R() < .1) b.dome = Math.min(b.w, b.d) * .42; }
  blds.push({ x: -28, z: -330, w: 15, d: 15, h: 118, lit: .1, pal: .1, crown: .8, spire: 88 });   // katedral kulesi
  const venue = { x: -26, z: 172, w: 50, d: 24, h: 70, lit: .32, pal: .1, crown: .3 };              // ENTER tabelalı mekân
  blds.push(venue);
  blds.push({ x: 120, z: -250, w: 24, d: 24, h: 150, lit: .2, pal: .2, crown: .3, spire: 40 });

  const boxG = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0);
  const bMat = new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: `attribute float aSeed; attribute vec3 aInfo; varying vec3 vL; varying vec3 vN; varying vec3 vW; varying vec3 vS; varying float vSeed; varying vec3 vInfo;
      void main(){vec3 sc=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
        vS=sc;vL=position*sc;vN=normal;vSeed=aSeed;vInfo=aInfo;
        vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform float uTime; varying vec3 vL; varying vec3 vN; varying vec3 vW; varying vec3 vS; varying float vSeed; varying vec3 vInfo; ${GLSL_HASH} ${GLSL_FOG}
      void main(){vec3 col;float hg=vS.y;float sd=floor(vSeed+.5);
        if(vN.y>.5){col=vec3(.010,.011,.016);
          float e=min(min(vS.x*.5-abs(vL.x),vS.z*.5-abs(vL.z)),9.);col+=vec3(.02,.015,.03)*(1.-smoothstep(0.,.6,e));}
        else{
          float face=abs(vN.x)>.5?(vN.x>0.?0.:1.):(vN.z>0.?2.:3.);
          vec2 fc=abs(vN.x)>.5?vec2(vL.z,vL.y):vec2(vL.x,vL.y);
          vec2 g=fc/vec2(2.4,3.3);vec2 cell=floor(g);vec2 f=fract(g);
          float win=step(.2,f.x)*step(f.x,.8)*step(.24,f.y)*step(f.y,.78);
          float r=h21(cell+vec2(sd*1.37,face*13.1));float r2=h21(cell.yx+sd*.73+face);
          float t=floor(uTime*.3+r*50.);float flick=step(.993,h21(vec2(t,r*99.)));
          float lit=abs(step(1.-vInfo.x,r)-flick);
          vec3 warm=vec3(1.,.62,.26),cream=vec3(1.,.82,.52),cool=vec3(.32,.80,.86),grn=vec3(.45,1.,.6);
          vec3 wc=r2<.62?warm:r2<.84?cream:r2<.97?cool:grn;wc=mix(wc,cool,vInfo.y*.18);
          float b=.15+.7*h21(cell*1.7+sd);
          vec2 fw=fwidth(g);float aa=1.-smoothstep(.22,.55,max(fw.x,fw.y));
          vec3 wall=vec3(.010,.019,.024)*(.5+.5*smoothstep(0.,hg,vL.y));
          vec3 nearc=wall+win*(lit*wc*b*1.0+(1.-lit)*vec3(.016,.02,.034));
          vec3 farc=wall+.24*vInfo.x*warm*.45;
          col=mix(farc,nearc,aa);
          col=mix(wall*.55,col,step(4.6,vL.y));
          if(vInfo.z>0.){vec3 cc=vInfo.z<.5?vec3(1.,.62,.22):vec3(.25,.95,.8);float up=smoothstep(hg*.72,hg,vL.y);col+=up*up*cc*.2;
            float cr=smoothstep(hg-1.5,hg-1.1,vL.y)*(1.-smoothstep(hg-.7,hg-.35,vL.y));col+=cr*cc*.75;}
          float edge=min(vS.x*.5-abs(abs(vN.x)>.5?vL.z:vL.x),2.);col+=vec3(.012,.01,.025)*(1.-smoothstep(0.,.25,edge));
        }
        gl_FragColor=vec4(max(applyFog(col,vW),0.),1.);}`
  });
  const bMesh = new THREE.InstancedMesh(boxG, bMat, blds.length);
  const aSeed = new Float32Array(blds.length), aInfo = new Float32Array(blds.length * 3);
  const m4 = new THREE.Matrix4();
  blds.forEach((b, k) => { m4.makeScale(b.w, b.h, b.d).setPosition(b.x, 0, b.z); bMesh.setMatrixAt(k, m4); aSeed[k] = Math.floor(R() * 997); aInfo.set([b.lit, b.pal, b.crown], k * 3); });
  boxG.setAttribute('aSeed', new THREE.InstancedBufferAttribute(aSeed, 1));
  boxG.setAttribute('aInfo', new THREE.InstancedBufferAttribute(aInfo, 3));
  bMesh.frustumCulled = false; scene.add(bMesh);
  {
    const sMat = new THREE.ShaderMaterial({
      uniforms: U,
      vertexShader: `attribute vec3 aCol; varying float vY; varying vec3 vW; varying vec3 vC; void main(){vY=position.y;vC=aCol;vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: `varying float vY; varying vec3 vW; varying vec3 vC; ${GLSL_FOG}
        void main(){vec3 c=vec3(.011,.02,.026)+vC*pow(1.-vY,2.4)*.3+vC*smoothstep(.93,1.,vY)*.5;gl_FragColor=vec4(max(applyFog(c,vW),0.),1.);}`
    });
    const mk = (geo, list, fn) => {
      if (!list.length) return; const im = new THREE.InstancedMesh(geo, sMat, list.length), col = new Float32Array(list.length * 3);
      list.forEach((b, k) => { fn(b); im.setMatrixAt(k, m4); const c = b.crown ? (b.crown < .5 ? [1, .6, .22] : [.25, .95, .8]) : [.18, .45, .5]; col.set(c, k * 3); });
      geo.setAttribute('aCol', new THREE.InstancedBufferAttribute(col, 3)); im.frustumCulled = false; scene.add(im);
    };
    mk(new THREE.ConeGeometry(.5, 1, 4, 1).rotateY(Math.PI / 4).translate(0, .5, 0), blds.filter(b => b.spire), b => { const k = Math.min(b.w, b.d) * .95; m4.makeScale(k, b.spire, k).setPosition(b.x, b.h, b.z); });
    mk(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), blds.filter(b => b.dome), b => { m4.makeScale(b.dome, b.dome * .9, b.dome).setPosition(b.x, b.h, b.z); });
    // kule tepelerinde ince anten
    const ant = blds.filter(b => b.spire); const ag = new THREE.CylinderGeometry(.12, .2, 1, 5).translate(0, .5, 0);
    const am = new THREE.InstancedMesh(ag, new THREE.MeshBasicMaterial({ color: 0x0a1418 }), ant.length);
    ant.forEach((b, k) => { m4.makeScale(1, 9, 1).setPosition(b.x, b.h + b.spire - 1, b.z); am.setMatrixAt(k, m4); }); am.frustumCulled = false; scene.add(am);
  }

  // ---------------- ışık noktaları (sokak lambaları, kule uçları, uçan araçlar)
  const pts = [], pcol = [], psz = [], pbl = [];
  const addP = (x, y, z, c, s, bl = 0) => { pts.push(x, y, z); pcol.push(c.r, c.g, c.b); psz.push(s); pbl.push(bl); };
  const sodium = new THREE.Color(1, .55, .2), whiteL = new THREE.Color(.75, .85, 1), redL = new THREE.Color(1, .05, .05);
  for (let k = -NX; k <= NX; k++) for (let z = NZ0 * P; z < NZ1 * P; z += 22) {
    if (Math.abs(k * P) > 330) continue;
    addP(k * P - HW + .7, 7.2, z, sodium, 5); addP(k * P + HW - .7, 7.2, z + 11, sodium, 5);
  }
  for (let j = NZ0; j <= NZ1; j++) for (let x = -NX * P; x < NX * P; x += 22) {
    if (j * P < -500) continue; addP(x, 7.2, j * P - HW + .7, sodium, 5);
  }
  blds.forEach(b => { if (b.h > 70) addP(b.x, b.h + (b.spire ? b.spire + 8 : 2.5), b.z, redL, 6, .7 + R() * .6); });
  for (let k = 0; k < 40; k++) addP((R() - .5) * 800, 70 + R() * 90, -700 + R() * 750, R() < .5 ? whiteL : redL, 5, 1.2 + R());
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  pGeo.setAttribute('color', new THREE.Float32BufferAttribute(pcol, 3));
  pGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(psz, 1));
  pGeo.setAttribute('aBlink', new THREE.Float32BufferAttribute(pbl, 1));
  const ptScale = { value: innerHeight * .9 };
  const pMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, uScale: ptScale },
    vertexShader: `attribute vec3 color; attribute float aSize; attribute float aBlink; uniform float uTime; uniform float uScale; varying vec3 vC; varying float vA;
      void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;
        float d=-mv.z;gl_PointSize=clamp(aSize*uScale/d,2.,36.);vC=color;
        vA=(aBlink>0.?step(.55,fract(uTime*aBlink+position.x*.013)):1.)*exp(-d*.0011);}`,
    fragmentShader: `varying vec3 vC; varying float vA; void main(){float d=length(gl_PointCoord-.5);float a=(1.-smoothstep(0.,.5,d));a=a*a*a;gl_FragColor=vec4(vC*a*vA*1.1,1.);}`
  });
  const pObj = new THREE.Points(pGeo, pMat); pObj.frustumCulled = false; scene.add(pObj);

  // ---------------- trafik (kayan ışıklar)
  {
    const N = mobile ? 300 : 700, st = [], dir = [], prm = [], col = [];
    for (let k = 0; k < N; k++) {
      const alongZ = R() < .55, lane = (R() < .5 ? -1 : 1) * (2 + R() * 2.5);
      const line = alongZ ? Math.round((R() - .5) * 2 * (NX - 1)) * P : Math.round(NZ0 + R() * (NZ1 - NZ0)) * P;
      const fwd = lane > 0 ? 1 : -1;
      if (alongZ) { st.push(line + lane, .9, NZ0 * P); dir.push(0, 0, 1); } else { st.push(-NX * P, .9, line + lane); dir.push(1, 0, 0); }
      const len = alongZ ? (NZ1 - NZ0) * P : 2 * NX * P;
      prm.push(len, (14 + R() * 16) * fwd, R() * len);
      const c = fwd > 0 ? new THREE.Color(1, .12, .08) : new THREE.Color(1, .9, .7); col.push(c.r, c.g, c.b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(st, 3));
    g.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 3));
    g.setAttribute('aPrm', new THREE.Float32BufferAttribute(prm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, uScale: ptScale },
      vertexShader: `attribute vec3 aDir; attribute vec3 aPrm; attribute vec3 color; uniform float uTime; uniform float uScale; varying vec3 vC; varying float vA;
        void main(){float s=mod(aPrm.z+uTime*aPrm.y,aPrm.x);vec3 p=position+aDir*s;vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
          float d=-mv.z;gl_PointSize=clamp(2.6*uScale/d,2.,30.);vC=color;vA=exp(-d*.0012);}`,
      fragmentShader: `varying vec3 vC; varying float vA; void main(){float d=length(gl_PointCoord-.5);float a=(1.-smoothstep(0.,.5,d));gl_FragColor=vec4(vC*a*a*vA*1.1,1.);}`
    });
    const o = new THREE.Points(g, m); o.frustumCulled = false; scene.add(o);
  }

  // ---------------- neon tabelalar (atlas)
  const WORDS = ['OTEL', 'BAR', '24 SAAT', 'ECZANE', 'OTOPARK', 'SİNEMA', 'TERZİ', 'LOKANTA', 'TAMİR', 'KLİNİK', 'DÖVİZ', 'GAZETE', 'KULÜP', 'MOTEL', 'BANKA', 'BİLET'];
  const atlas = document.createElement('canvas'); atlas.width = 1024; atlas.height = WORDS.length * 64;
  const ac = atlas.getContext('2d'); ac.fillStyle = '#000'; ac.fillRect(0, 0, atlas.width, atlas.height);
  ac.font = '800 50px "Big Shoulders Display", sans-serif'; ac.textBaseline = 'middle'; ac.textAlign = 'center';
  const wW = WORDS.map((w, k) => { const tw = ac.measureText(w).width + 36; ac.shadowColor = '#fff'; ac.shadowBlur = 10; ac.fillStyle = '#fff'; ac.fillText(w, 512, k * 64 + 34); ac.strokeStyle = '#fff'; ac.lineWidth = 3; ac.strokeRect(512 - tw / 2, k * 64 + 6, tw, 52); return tw; });
  const atlasT = new THREE.CanvasTexture(atlas); atlasT.colorSpace = THREE.NoColorSpace; atlasT.anisotropy = 4;
  {
    const NEON = ['#ff7a1f', '#ffa53a', '#ff4a2a', '#46e6ef', '#ffd27a', '#ff6a3d', '#ff8c2a'].map(c => new THREE.Color(c));
    const sg = [];
    for (const L of lots) {
      if (Math.hypot(L.x, L.z + 60) > 340 || L.h < 12) continue;
      const faces = [];
      if (L.onX0) faces.push([L.x0 - .12, -Math.PI / 2, 'z']); if (L.onX1) faces.push([L.x1 + .12, Math.PI / 2, 'z']);
      if (L.onZ0) faces.push([L.z0 - .12, Math.PI, 'x']); if (L.onZ1) faces.push([L.z1 + .12, 0, 'x']);
      for (const [c, rot, ax] of faces) {
        if (R() > .38) continue;
        const k = Math.floor(R() * WORDS.length), hgt = 1.6 + R() * 1.8, w = hgt * wW[k] / 64, y = 4.5 + R() * Math.min(18, L.h - 8);
        const span = ax === 'z' ? [L.z0, L.z1] : [L.x0, L.x1]; if (span[1] - span[0] < w + 2) continue;
        const along = span[0] + w / 2 + 1 + R() * (span[1] - span[0] - w - 2);
        const pos = ax === 'z' ? [c, y, along] : [along, y, c];
        sg.push({ pos, rot, w, h: hgt, k, col: NEON[Math.floor(R() * NEON.length)], fl: R() < .15 ? 1 : 0 });
      }
    }
    // dükkân bloğundaki gereksiz tabelaları sil (cadde girişinde karışmasın)
    const S2 = sg.filter(s => !(Math.abs(s.pos[0]) < 8 && s.pos[2] < -6 && s.pos[2] > -30));
    const g = new THREE.PlaneGeometry(1, 1);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { ...U, uAtlas: { value: atlasT }, uRows: { value: WORDS.length } },
      vertexShader: `attribute vec4 aSg; attribute vec3 aCol; varying vec2 vUv; varying vec3 vC; varying float vF; varying vec3 vW; uniform float uRows;
        void main(){vUv=vec2(.5+(uv.x-.5)*aSg.y/1024.,1.-(aSg.x+1.-(uv.y*52.+6.)/64.)/uRows);vC=aCol;vF=aSg.z;
          vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: `uniform sampler2D uAtlas; uniform float uTime; varying vec2 vUv; varying vec3 vC; varying float vF; varying vec3 vW; ${GLSL_HASH}
        void main(){float t=texture2D(uAtlas,vUv).r;float fl=vF>0.?step(.35,h21(vec2(floor(uTime*9.),vW.x))):1.;
          float d=length(vW-cameraPosition);gl_FragColor=vec4(vC*t*.95*fl*exp(-d*.0016),1.);}`
    });
    const im = new THREE.InstancedMesh(g, m, S2.length);
    const a1 = new Float32Array(S2.length * 4), a2 = new Float32Array(S2.length * 3);
    const q = new THREE.Quaternion(), e = new THREE.Euler();
    S2.forEach((s, k) => { q.setFromEuler(e.set(0, s.rot, 0)); m4.compose(V3(...s.pos), q, V3(s.w, s.h, 1)); im.setMatrixAt(k, m4); a1.set([s.k, wW[s.k], s.fl, 0], k * 4); a2.set([s.col.r, s.col.g, s.col.b], k * 3); });
    g.setAttribute('aSg', new THREE.InstancedBufferAttribute(a1, 4)); g.setAttribute('aCol', new THREE.InstancedBufferAttribute(a2, 3));
    im.frustumCulled = false; scene.add(im);
  }

  // ---------------- dev reklam ekranları
  {
    const ads = [];
    for (const b of blds) if (b.h > 80 && Math.hypot(b.x, b.z + 200) < 420 && R() < .32) ads.push(b);
    const g = new THREE.PlaneGeometry(1, 1);
    const m = new THREE.ShaderMaterial({
      uniforms: U, side: THREE.DoubleSide,
      vertexShader: `attribute float aK; varying vec2 vUv; varying float vK; varying vec3 vW; void main(){vUv=uv;vK=aK;vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: `uniform float uTime; varying vec2 vUv; varying float vK; varying vec3 vW; ${GLSL_HASH} ${GLSL_FOG}
        void main(){float t=uTime*.35+vK*7.;vec3 a=.5+.5*cos(6.28*(vec3(.0,.33,.67)+t*.1+vUv.y*.4+vK));
          a=mix(vec3(1.,.5,.12),vec3(.15,.8,.85),a.x);float bars=step(.5,fract(vUv.y*14.-t*.6));float scan=.75+.25*sin(vUv.y*300.);
          float blk=step(.8,h21(floor(vUv*vec2(6.,10.))+floor(t)));
          vec3 c=a*(.35+.45*bars*blk)*scan;float frame=step(.03,vUv.x)*step(vUv.x,.97)*step(.03,vUv.y)*step(vUv.y,.97);
          gl_FragColor=vec4(applyFog(c*frame*1.1,vW),1.);}`
    });
    const im = new THREE.InstancedMesh(g, m, ads.length); const ak = new Float32Array(ads.length);
    const q = new THREE.Quaternion(), e = new THREE.Euler();
    ads.forEach((b, k) => { const fz = R() < .5; const w = (fz ? b.w : b.d) * .8, h = w * (.6 + R() * .8);
      const y = b.h * (.45 + R() * .35);
      const pos = fz ? V3(b.x, y, b.z + b.d / 2 + .3) : V3(b.x + b.w / 2 + .3, y, b.z);
      q.setFromEuler(e.set(0, fz ? 0 : Math.PI / 2, 0)); m4.compose(pos, q, V3(w, h, 1)); im.setMatrixAt(k, m4); ak[k] = R(); });
    g.setAttribute('aK', new THREE.InstancedBufferAttribute(ak, 1)); im.frustumCulled = false; scene.add(im);
  }

  // ---------------- bilgi panosu (ana sayfadan görünür)
  const infoCv = document.createElement('canvas'); infoCv.width = 1024; infoCv.height = 512;
  const infoT = new THREE.CanvasTexture(infoCv); infoT.colorSpace = THREE.SRGBColorSpace; infoT.anisotropy = 4;
  const info = new THREE.Mesh(new THREE.PlaneGeometry(64, 32), new THREE.MeshBasicMaterial({ map: infoT, toneMapped: false, fog: true, color: new THREE.Color(1.6, 1.6, 1.6) }));
  info.position.set(58, 78, 38); scene.add(info);
  {
    // panonun arkasına bina
    const b = { x: 92, z: 26, w: 52, d: 22, h: 196, lit: .2, pal: .7, crown: .8 };
    const k = blds.findIndex(x => Math.abs(x.x - b.x) < 24 && Math.abs(x.z - b.z) < 24); if (k >= 0) { m4.makeScale(b.w, b.h, b.d).setPosition(b.x, 0, b.z); bMesh.setMatrixAt(k, m4); bMesh.instanceMatrix.needsUpdate = true; aInfo.set([b.lit, b.pal, b.crown], k * 3); }
    info.position.set(92, 158, 37.3);
  }
  let INFO = { calls: null, nNew: 0, favs: 0, ticker: '' };
  function drawInfo() {
    const c = infoCv.getContext('2d'), W = 1024, H = 512;
    c.fillStyle = '#05030a'; c.fillRect(0, 0, W, H);
    c.strokeStyle = '#ff8a2a'; c.lineWidth = 10; c.shadowColor = '#ff8a2a'; c.shadowBlur = 24; c.strokeRect(14, 14, W - 28, H - 28);
    c.shadowBlur = 18; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#46e6ef'; c.shadowColor = '#46e6ef'; c.font = '700 66px "Big Shoulders Display", sans-serif'; c.fillText('HİBE RADARI', W / 2, 92);
    c.fillStyle = '#fff4d6'; c.shadowColor = '#ffb000'; c.font = '800 210px "Big Shoulders Display", sans-serif'; c.fillText(INFO.calls == null ? '—' : String(INFO.calls), W / 2, 258);
    c.font = '700 56px "Big Shoulders Display", sans-serif'; c.fillStyle = '#ffa53a'; c.fillText('AÇIK ÇAĞRI' + (INFO.nNew ? '  ·  ' + INFO.nNew + ' YENİ' : ''), W / 2, 408);
    infoT.needsUpdate = true;
  }
  drawInfo();

  // ---------------- uzak projektörler
  const beamMat = (col, k) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uCol: { value: new THREE.Color(...col) }, uK: { value: k }, uF: { value: k > 0 ? 1 : 0 } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){vUv=uv;vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform vec3 uCol; uniform float uK; uniform float uF; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){float e=pow(abs(dot(vN,vV)),1.6);float a=uK*e*(1.-vUv.y*.82);gl_FragColor=vec4(uCol*a,1.);}`
  });
  const sweeps = [];
  for (const [x, z, ph] of [[-320, -520, 0], [260, -680, 2], [-60, -930, 4]]) {
    const g = new THREE.CylinderGeometry(46, 1.2, 900, 24, 1, true).translate(0, 450, 0);
    const m = new THREE.Mesh(g, beamMat([.55, .78, .9], .085)); m.position.set(x, 0, z); scene.add(m); sweeps.push({ m, ph });
  }

  // ---------------- Anıl Koç feneri
  const lensPos = V3(towerB.x + 2, towerB.h + 4.2 * 3.2, towerB.z - 2);
  const sigTarget = V3(30, 330, -520);
  const proj = new THREE.Group(); scene.add(proj); const PS = 3.2;
  {
    const dark = new THREE.MeshBasicMaterial({ color: 0x0b0c12 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.6 * PS, 2.2 * PS, 1.6 * PS, 16), dark); base.position.set(lensPos.x, towerB.h + .8 * PS, lensPos.z); proj.add(base);
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(4.6 * PS, 2.6 * PS, .5 * PS), dark); yoke.position.set(lensPos.x, towerB.h + 2.6 * PS, lensPos.z); proj.add(yoke);
    const head = new THREE.Group(); head.position.copy(lensPos); proj.add(head);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(1.9 * PS, 1.6 * PS, 4.2 * PS, 24), dark); barrel.rotation.x = Math.PI / 2; head.add(barrel);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(1.75 * PS, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(.9, .7, .35), toneMapped: false })); lens.position.z = -2.12 * PS; lens.rotation.y = Math.PI; head.add(lens);
    head.lookAt(sigTarget); head.rotateY(Math.PI); // mercek hedefe bakar
    proj.userData.lens = lens;
  }
  const beamLen = lensPos.distanceTo(sigTarget);
  const sigBeamG = new THREE.CylinderGeometry(70, 5, beamLen, 32, 1, true).translate(0, beamLen / 2, 0);
  const sigBeam = new THREE.Mesh(sigBeamG, beamMat([1, .78, .42], 0)); sigBeam.position.copy(lensPos);
  sigBeam.quaternion.setFromUnitVectors(V3(0, 1, 0), sigTarget.clone().sub(lensPos).normalize()); scene.add(sigBeam);
  // gökyüzü yazısı: yumuşak ışık halesi + yarı saydam beyaz, düzgün harfler
  const haloCv = document.createElement('canvas'); haloCv.width = 512; haloCv.height = 320;
  {
    const c = haloCv.getContext('2d');
    c.save(); c.translate(256, 160); c.scale(1.55, 1);
    const gr = c.createRadialGradient(0, 0, 10, 0, 0, 150); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.6, 'rgba(255,255,255,.75)'); gr.addColorStop(.8, 'rgba(255,255,255,.28)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gr; c.beginPath(); c.arc(0, 0, 150, 0, 7); c.fill(); c.restore();
  }
  const textCv = document.createElement('canvas'); textCv.width = 2048; textCv.height = 1280;
  {
    const c = textCv.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, 2048, 1280);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff';
    c.font = '600 230px "Inter", sans-serif';
    if ('letterSpacing' in c) c.letterSpacing = '40px';
    c.shadowColor = 'rgba(255,255,255,.9)'; c.shadowBlur = 18;
    c.fillText('ANIL KOÇ', 1024, 650);
    c.shadowBlur = 0; c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 5;
    c.save(); c.translate(1024, 640); c.scale(1.55, 1); c.beginPath(); c.arc(0, 0, 505, 0, 7); c.restore(); c.stroke();
  }
  const haloT = new THREE.CanvasTexture(haloCv), textT = new THREE.CanvasTexture(textCv); textT.anisotropy = 8;
  const discU = { uHalo: { value: haloT }, uText: { value: textT }, uA: { value: 0 }, uTime: U.uTime };
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(300, 188), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false, uniforms: discU,
    vertexShader: `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform sampler2D uHalo; uniform sampler2D uText; uniform float uA; uniform float uTime; varying vec2 vUv; ${GLSL_HASH}
      void main(){float h=texture2D(uHalo,vUv).r;float t=texture2D(uText,vUv).r;float n=.6+.5*fbm(vUv*vec2(5.,3.)+vec2(uTime*.05,0.));
        vec3 c=vec3(.62,.82,.95)*h*n*.17+vec3(1.)*t*.7;gl_FragColor=vec4(c*uA,1.);}`
  }));
  disc.position.copy(sigTarget); disc.renderOrder = 8; scene.add(disc);

  // ---------------- ENTER: mekânın çatısında neon tabela
  const enterL = [];
  {
    const COLR = '#ff7a1f', grp = new THREE.Group(); scene.add(grp);
    const letters = [...'ENTER'], H = 19, gap = 1.8;
    const tmp = document.createElement('canvas').getContext('2d'); tmp.font = '800 300px "Big Shoulders Display", sans-serif';
    const ws = letters.map(ch => tmp.measureText(ch).width / 300 * H * 1.02);
    const total = ws.reduce((a, b) => a + b, 0) + gap * (letters.length - 1);
    let x = -total / 2;
    letters.forEach((ch, k) => {
      const cv = document.createElement('canvas'); const pw = Math.ceil(ws[k] / H * 420) + 220; cv.width = pw; cv.height = 540;
      const c = cv.getContext('2d');
      c.font = '800 400px "Big Shoulders Display", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.shadowColor = COLR; c.shadowBlur = 40; c.fillStyle = COLR; c.fillText(ch, pw / 2, 285); c.fillText(ch, pw / 2, 285);
      c.shadowBlur = 8; c.shadowColor = '#ffd2a0'; c.strokeStyle = '#ffe9d2'; c.lineWidth = 7; c.strokeText(ch, pw / 2, 285);
      const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
      const uFl = { value: 1 };
      const m = new THREE.Mesh(new THREE.PlaneGeometry(ws[k] * pw / (ws[k] / H * 420), H * 540 / 420), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, fog: false, uniforms: { uMap: { value: tx }, uFl },
        vertexShader: `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `uniform sampler2D uMap; uniform float uFl; varying vec2 vUv;
          void main(){vec4 t=texture2D(uMap,vUv);float body=smoothstep(.55,.95,t.a);vec3 off=vec3(.16,.07,.03);
            float k=clamp(uFl,0.,1.);vec3 c=mix(off,t.rgb*1.3*max(uFl,1.),k);gl_FragColor=vec4(c,mix(body,t.a,k));}`
      }));
      m.position.set(x + ws[k] / 2, 0, 0); grp.add(m); enterL.push({ m, uFl, dimUntil: 0 }); x += ws[k] + gap;
    });
    const iron = new THREE.MeshBasicMaterial({ color: 0x0a1114 });
    const beam = new THREE.Mesh(new THREE.BoxGeometry(total + 4, .6, .6), iron); beam.position.set(0, -H / 2 - .6, -.8); grp.add(beam);
    const beam2 = new THREE.Mesh(new THREE.BoxGeometry(total + 4, .4, .4), iron); beam2.position.set(0, H / 2 - 1, -.8); grp.add(beam2);
    for (let px = -total / 2; px <= total / 2 + .1; px += total / 6) { const pole = new THREE.Mesh(new THREE.BoxGeometry(.45, H + 3, .45), iron); pole.position.set(px, -1.5, -.9); grp.add(pole); }
    grp.position.set(venue.x, venue.h + H / 2 + 2.6, venue.z + venue.d / 2 - 3);
    const look = V3(-40, venue.h + H / 2 + 2.6, 330); grp.lookAt(look); grp.rotateX(-.16);
    // çatıya ve cepheye düşen turuncu ışık
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(venue.w - 3, venue.d - 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .45, .12).multiplyScalar(.1), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.rotation.x = -Math.PI / 2; glow.position.set(venue.x, venue.h + .45, venue.z); scene.add(glow);
    const marq = new THREE.Mesh(new THREE.BoxGeometry(venue.w + .4, 2.2, 1.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .6, .25).multiplyScalar(1.6), toneMapped: false }));
    marq.position.set(venue.x, 9, venue.z + venue.d / 2 + .6); scene.add(marq);
    proj.userData.enterGlow = glow;
  }
  const ENT = { next: 0, offUntil: 0, burstUntil: 0 };
  let enterHover = false;
  function updateEnter() {
    if (t > ENT.next) {
      const r = Math.random();
      if (r < .1) ENT.offUntil = t + .05 + Math.random() * .18;
      else if (r < .22) ENT.burstUntil = t + .25 + Math.random() * .45;
      else if (r < .45) enterL[Math.floor(Math.random() * enterL.length)].dimUntil = t + .08 + Math.random() * 1.1;
      ENT.next = t + .12 + Math.random() * (Math.random() < .3 ? 3.2 : 1.1);
    }
    const allOff = t < ENT.offUntil || (t < ENT.burstUntil && Math.random() < .5);
    const ph = (t / 4.7) % 1, weak = (ph > .07 && ph < .08) || (ph > .31 && ph < .36 && ph % .02 < .01) || (ph > .70 && ph < .72);
    let sum = 0;
    enterL.forEach((L, k) => {
      let on = !allOff && t >= L.dimUntil && !(k === 2 && weak);
      const v = on ? (enterHover ? 1.45 : 1) : .1; L.uFl.value = v; sum += v;
    });
    proj.userData.enterGlow.material.opacity = sum / enterL.length;
  }

  // kayan yıldızlar
  const starM = () => new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false, uniforms: { uA: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float uA; varying vec2 vUv; void main(){float w=1.-abs(vUv.y-.5)*2.;float a=pow(vUv.x,3.)*w*w*uA;gl_FragColor=vec4(vec3(.85,.9,1.)*a*2.2,1.);}`
  }));
  const stars = [starM(), starM()]; stars.forEach(s => { s.visible = false; s.renderOrder = 9; scene.add(s); });

  // ---------------- cadde: dükkânlar
  const shopObjs = [];
  function vertSign(text, color) {
    const cv = document.createElement('canvas'), n = [...text].length; cv.width = 256; cv.height = 150 * n + 80;
    const c = cv.getContext('2d'); c.fillStyle = '#07060c'; c.fillRect(0, 0, cv.width, cv.height);
    c.strokeStyle = color; c.lineWidth = 8; c.shadowColor = color; c.shadowBlur = 26; c.strokeRect(16, 16, cv.width - 32, cv.height - 32);
    c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '800 132px "Big Shoulders Display", sans-serif';
    [...text].forEach((ch, k) => { c.shadowBlur = 30; c.fillStyle = color; c.fillText(ch, 128, 40 + 150 * k + 78); c.shadowBlur = 6; c.fillStyle = '#ffffff'; c.globalAlpha = .55; c.fillText(ch, 128, 40 + 150 * k + 78); c.globalAlpha = 1; });
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return { t, aspect: cv.width / cv.height };
  }
  function storeTex(color, label) {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 360; const c = cv.getContext('2d');
    const g = c.createLinearGradient(0, 0, 0, 360); g.addColorStop(0, '#3a2414'); g.addColorStop(1, '#b8743a'); c.fillStyle = g; c.fillRect(0, 0, 1024, 360);
    c.fillStyle = 'rgba(20,10,6,.85)'; for (let k = 0; k < 4; k++) { c.fillRect(40, 70 + k * 70, 560, 8); for (let s = 0; s < 14; s++) c.fillRect(48 + s * 40 + (k * 13 % 17), 30 + k * 70, 22, 40 - (s * 7 + k * 5) % 18); }
    c.fillStyle = '#1a0f0a'; c.fillRect(700, 40, 220, 320); c.fillStyle = 'rgba(255,220,170,.6)'; c.fillRect(712, 52, 196, 296);
    c.fillStyle = '#120806'; c.fillRect(0, 0, 1024, 20); c.fillRect(0, 0, 18, 360); c.fillRect(1006, 0, 18, 360); c.fillRect(640, 0, 14, 360);
    c.font = '800 62px "Big Shoulders Display", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowColor = color; c.shadowBlur = 20; c.fillStyle = color; c.fillText('AÇIK', 810, 120);
    c.font = '700 32px "Big Shoulders Display", sans-serif'; c.fillText(label, 320, 335);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  function screenCv() { const cv = document.createElement('canvas'); cv.width = 512; cv.height = 192; const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return { cv, t }; }
  const SHOP_Z = -16;
  function makeShop(side, name, color, label) {
    const grp = new THREE.Group(); scene.add(grp);
    const fx = side * (HW - .09), rotY = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    const hi = { value: 0 }, fl = { value: 1 };
    const glowMat = tex => new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, uniforms: { uMap: { value: tex }, uHi: hi, uFl: fl, uFogColor: U.uFogColor, uFogDensity: U.uFogDensity },
      vertexShader: `varying vec2 vUv; varying vec3 vW; void main(){vUv=uv;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: `uniform sampler2D uMap; uniform float uHi; uniform float uFl; varying vec2 vUv; varying vec3 vW; ${GLSL_FOG}
        void main(){vec4 t=texture2D(uMap,vUv);vec3 c=t.rgb*(1.15+uHi*.9)*uFl;gl_FragColor=vec4(applyFog(c,vW),1.);}`
    });
    // vitrin
    const st = new THREE.Mesh(new THREE.PlaneGeometry(13, 4.6), glowMat(storeTex(color, label)));
    st.position.set(fx, 2.3, SHOP_Z); st.rotation.y = rotY; grp.add(st);
    // tente + neon şerit
    const aw = new THREE.Mesh(new THREE.BoxGeometry(2.2, .35, 13.6), new THREE.MeshBasicMaterial({ color: 0x0a0910 })); aw.position.set(side * (HW - 1.1), 4.75, SHOP_Z); grp.add(aw);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(.12, .12, 13.6), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.2), toneMapped: false })); strip.position.set(side * (HW - 2.2), 4.6, SHOP_Z); grp.add(strip);
    // dikey tabela (caddeye dik, kameraya dönük)
    const vs = vertSign(name, color); const sh = 7.2, sw = sh * vs.aspect;
    const sMat = glowMat(vs.t);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), sMat); sign.position.set(side * (HW - .35 - sw / 2), 4.7 + sh / 2, SHOP_Z + 6); grp.add(sign);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(sw + .25, sh + .25, .3), new THREE.MeshBasicMaterial({ color: 0x050409 })); frame.position.copy(sign.position); frame.position.z -= .2; grp.add(frame);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(.6, .12, .12), new THREE.MeshBasicMaterial({ color: 0x050409 })); arm.position.set(side * (HW - .2), 4.7 + sh - .4, SHOP_Z + 6); grp.add(arm);
    // sayaç ekranı
    const scr = screenCv(); const sc = new THREE.Mesh(new THREE.PlaneGeometry(sw * 1.25, sw * 1.25 * 192 / 512), glowMat(scr.t));
    sc.position.set(sign.position.x, 3.95, SHOP_Z + 6.05); grp.add(sc);
    // ıslak zemin yansıması
    const refl = new THREE.Mesh(new THREE.PlaneGeometry(sw * 1.05, 10), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uCol: { value: new THREE.Color(color) }, uTime: U.uTime, uHi: hi, uFl: fl },
      vertexShader: `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform vec3 uCol; uniform float uTime; uniform float uHi; uniform float uFl; varying vec2 vUv;
        void main(){float x=vUv.x+sin(vUv.y*55.+uTime*2.2)*.05;float band=exp(-pow((x-.5)*3.2,2.))*(.8+.2*sin(vUv.y*40.+uTime*2.));vec3 t=uCol*band;
          float a=pow(1.-vUv.y,1.3)*.55;gl_FragColor=vec4(t*a*(1.+uHi)*uFl,1.);}`
    }));
    refl.rotation.x = -Math.PI / 2; refl.position.set(sign.position.x, .03, SHOP_Z + 6 + 5.2); grp.add(refl);
    // ışık havuzu
    const pool = new THREE.Mesh(new THREE.CircleGeometry(6, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(.18), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    const hit = [st, sign, frame, sc];
    const o = { side, name, color, grp, hi, fl, scr, sign, hit, hiT: 0 };
    shopObjs.push(o); return o;
  }
  const shopCalls = makeShop(-1, 'ÇAĞRILAR', '#ff8a2a', 'HİBE ÇAĞRILARI · AB · TÜRKİYE · ELÇİLİKLER');
  const shopFavs = makeShop(1, 'FAVORİLER', '#46e6ef', 'SEÇİLMİŞ ÇAĞRILAR · ORTAK ADAYLARI');
  shopCalls.key = 'calls'; shopFavs.key = 'favs';
  function drawScreens() {
    for (const s of shopObjs) {
      const c = s.scr.cv.getContext('2d'); c.fillStyle = '#030208'; c.fillRect(0, 0, 512, 192);
      c.strokeStyle = s.color; c.lineWidth = 6; c.strokeRect(6, 6, 500, 180);
      const v = s.key === 'calls' ? INFO.calls : INFO.favs;
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowColor = s.color; c.shadowBlur = 16; c.fillStyle = '#fff6e0';
      c.font = '800 108px "Big Shoulders Display", sans-serif'; c.fillText(v == null ? '—' : String(v), 190, 100);
      c.font = '700 40px "Big Shoulders Display", sans-serif'; c.fillStyle = s.color; c.fillText(s.key === 'calls' ? (INFO.nNew ? INFO.nNew + ' YENİ' : 'AÇIK') : 'KAYIT', 390, 100);
      s.scr.t.needsUpdate = true;
    }
  }
  drawScreens();

  // sokak lambası direkleri + buhar (yakın plan)
  {
    const dark = new THREE.MeshBasicMaterial({ color: 0x07080c });
    for (let z = 22; z > -130; z -= 22) for (const s of [-1, 1]) {
      if (Math.abs(z - SHOP_Z) < 9 || z > -2) continue;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(.12, .16, 7.2, 8), dark); pole.position.set(s * (HW - .7), 3.6, z + (s > 0 ? 11 : 0)); scene.add(pole);
    }
    // cadde üstü kayan yazı panosu
  }
  const tickCv = document.createElement('canvas'); tickCv.width = 4096; tickCv.height = 128;
  const tickT = new THREE.CanvasTexture(tickCv); tickT.colorSpace = THREE.SRGBColorSpace; tickT.wrapS = THREE.RepeatWrapping; tickT.anisotropy = 8;
  const ticker = new THREE.Mesh(new THREE.PlaneGeometry(13.4, 1.25), new THREE.MeshBasicMaterial({ map: tickT, toneMapped: false, color: new THREE.Color(1.5, 1.5, 1.5), fog: true }));
  ticker.position.set(0, 11.4, -39.6); scene.add(ticker);
  const tickFrame = new THREE.Mesh(new THREE.BoxGeometry(14, 1.7, .4), new THREE.MeshBasicMaterial({ color: 0x050409 })); tickFrame.position.set(0, 11.4, -39.85); scene.add(tickFrame);
  {
    const iron = new THREE.MeshBasicMaterial({ color: 0x081014 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(260, 1.4, 7), iron); deck.position.set(0, 13.8, -42); scene.add(deck);
    for (const y of [15.3, 16.6]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(260, .25, .25), iron); rail.position.set(0, y, -38.6); scene.add(rail); }
    for (let x = -126; x <= 126; x += 6) { const post = new THREE.Mesh(new THREE.BoxGeometry(.25, 2.8, .25), iron); post.position.set(x, 15.2, -38.6); scene.add(post); }
    for (const x of [-9.5, 9.5, -40, 40, -70, 70, -100, 100]) { const pil = new THREE.Mesh(new THREE.BoxGeometry(1.4, 13.2, 1.4), iron); pil.position.set(x, 6.6, -42); scene.add(pil); }
    const lamps = new THREE.Mesh(new THREE.BoxGeometry(260, .12, .12), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .55, .2).multiplyScalar(2), toneMapped: false })); lamps.position.set(0, 13.05, -38.45); scene.add(lamps);
  }
  function drawTicker() {
    const c = tickCv.getContext('2d'); c.fillStyle = '#060309'; c.fillRect(0, 0, 4096, 128);
    c.font = '700 70px "Big Shoulders Display", sans-serif'; c.textBaseline = 'middle'; c.fillStyle = '#ffa53a'; c.shadowColor = '#ff8a2a'; c.shadowBlur = 12;
    let txt = INFO.ticker || 'HİBE RADARI  ◆  YAKLAŞAN SON TARİHLER  ◆  '; let x = 20;
    while (x < 4096) { c.fillText(txt, x, 66); x += c.measureText(txt).width + 60; }
    tickT.needsUpdate = true;
  }
  drawTicker();

  // ---------------- son işlem
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  // bazı sürücülerde tek tük NaN pikseli parlama geçişinde tüm ekranı karartıyor: temizle
  composer.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null } },
    vertexShader: `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv; void main(){vec4 c=texture2D(tDiffuse,vUv);
      if(any(isnan(c))||any(isinf(c)))c=vec4(0.,0.,0.,1.);gl_FragColor=clamp(c,0.,32.);}` }));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), mobile ? .5 : .62, .5, .34);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ---------------- kamera modları
  const MODES = {
    home: { pos: V3(-40, 150, 330), tgt: V3(10, 72, -200) },
    street: { pos: V3(0, 1.7, 8), tgt: V3(0, 6.6, -40) },
    map: { pos: V3(0, 470, 190), tgt: V3(0, 0, -110) },
  };
  let mode = 'home', anim = null, t = 0, last = performance.now(), running = true, frameSkip = 0;
  const camPos = MODES.home.pos.clone(), camTgt = MODES.home.tgt.clone();
  function idlePose(m, tt, outP, outT) {
    const M = MODES[m]; outP.copy(M.pos); outT.copy(M.tgt);
    if (m === 'home') { outP.x += Math.sin(tt * .05) * 16; outP.y += Math.sin(tt * .07) * 4; outT.x += Math.sin(tt * .04) * 10; }
    if (m === 'street') { outP.x += Math.sin(tt * .3) * .12; outP.y += Math.sin(tt * .45) * .05; outT.x += Math.sin(tt * .2) * .5; }
    if (m === 'map') { outP.x += Math.sin(tt * .025) * 90; outT.x += Math.sin(tt * .025) * 90; outP.z += Math.sin(tt * .018) * 40; outT.z += Math.sin(tt * .018) * 40; }
  }
  function setMode(m, o = {}) {
    return new Promise(res => {
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (o.instant || reduced || !o.path) { mode = m; anim = null; idlePose(m, t, camPos, camTgt); groundU.uMap.value = m === 'map' ? 1 : 0; res(); return; }
      const p0 = camPos.clone(), t0 = camTgt.clone(), P1 = V3(), T1 = V3(); idlePose(m, t + (o.dur || 3), P1, T1);
      let pts, tg;
      if (o.path === 'dive') { pts = [p0, V3(-22, 100, 210), V3(-4, 30, 90), V3(0, 5, 32), P1]; tg = [t0, V3(6, 40, -140), V3(0, 9, -70), T1]; }
      else if (o.path === 'rise') { pts = [p0, V3(0, 5, 32), V3(-4, 30, 90), V3(-22, 100, 210), P1]; tg = [t0, V3(0, 12, -70), V3(8, 44, -150), T1]; }
      else if (o.path === 'shopL' || o.path === 'shopR') { const s = o.path === 'shopL' ? -1 : 1; pts = [p0, V3(s * 2.2, 2.0, -6), V3(s * 4.7, 2.1, SHOP_Z + 1)]; tg = [t0, V3(s * 8, 2.3, SHOP_Z - 1), V3(s * 10, 2.1, SHOP_Z - 1)]; }
      else { pts = [p0, P1]; tg = [t0, T1]; }
      const cp = new THREE.CatmullRomCurve3(pts), ct = new THREE.CatmullRomCurve3(tg.length > 1 ? tg : [t0, T1]);
      anim = { cp, ct, start: t, dur: o.dur || 3, to: m, res, fn: o.path.startsWith('shop') ? easeIn : ease };
    });
  }

  // ---------------- fener sekansı
  let sig = null;
  function signal() {
    return new Promise(res => { sig = { t0: t, res }; });
  }
  function updateSignal() {
    const lens = proj.userData.lens.material;
    if (!sig) { sigBeam.material.uniforms.uK.value = 0; discU.uA.value = 0; sigAmt.value = 0; lens.color.setRGB(.9 * hoverLens, .7 * hoverLens, .35 * hoverLens); stars.forEach(s => s.visible = false); return; }
    const e = t - sig.t0;
    const flick = e < 1.1 ? (Math.random() < .35 ? .25 : 1) : 1;
    const on = clamp01((e - .35) / .5) * (1 - clamp01((e - 3.9) / .8)) * flick;
    sigBeam.material.uniforms.uK.value = .55 * on;
    discU.uA.value = clamp01((e - .7) / .5) * (1 - clamp01((e - 3.9) / .8)) * flick;
    sigAmt.value = discU.uA.value * .8;
    const lb = 1 + 2.5 * on; lens.color.setRGB(.9 * lb, .75 * lb, .45 * lb);
    disc.lookAt(camera.position);
    const S = [[4.35, V3(-160, 430, -760), V3(-520, -190, 0)], [4.95, V3(300, 395, -700), V3(-470, -150, 0)]];
    S.forEach(([st, p0, v], k) => {
      const s = stars[k], u = (e - st) / .85;
      if (u < 0 || u > 1) { s.visible = false; return; }
      s.visible = true; const p = p0.clone().addScaledVector(v, u);
      s.position.copy(p).add(camera.position.clone().sub(MODES.home.pos));
      const ang = Math.atan2(v.y, v.x); s.rotation.set(0, 0, ang); s.scale.set(170, 1.8, 1);
      s.material.uniforms.uA.value = Math.sin(u * Math.PI);
    });
    if (e > 6.1) { const r = sig.res; sig = null; stars.forEach(s => s.visible = false); r(); }
  }
  let hoverLens = 1;

  // ---------------- döngü
  const tmpP = V3(), tmpT = V3();
  function step(now) {
    const dt = Math.min(.1, (now - last) / 1000); last = now; t += dt; U.uTime.value = t;
    if (anim) {
      const u = clamp01((t - anim.start) / anim.dur), k = anim.fn(u);
      camPos.copy(anim.cp.getPoint(k)); camTgt.copy(anim.ct.getPoint(k));
      groundU.uMap.value += ((anim.to === 'map' ? 1 : 0) - groundU.uMap.value) * .05;
      if (u >= 1) { mode = anim.to; const r = anim.res; anim = null; r(); }
    } else {
      idlePose(mode, t, tmpP, tmpT); camPos.lerp(tmpP, .05); camTgt.lerp(tmpT, .05);
      groundU.uMap.value += ((mode === 'map' ? 1 : 0) - groundU.uMap.value) * .04;
    }
    camera.position.copy(camPos); camera.lookAt(camTgt);
    sky.position.copy(camera.position);
    sweeps.forEach(({ m, ph }) => { m.rotation.z = Math.sin(t * .23 + ph) * .38; m.rotation.x = Math.cos(t * .17 + ph) * .25; });
    for (const s of shopObjs) {
      s.hi.value += ((hoverKey === s.key ? 1 : 0) - s.hi.value) * .15;
      if (s.hiT < t) { s.fl.value = Math.random() < .03 ? .6 : 1; s.hiT = t + (s.fl.value < 1 ? .05 + Math.random() * .06 : 1.5 + Math.random() * 5); }
    }
    tickT.offset.x = (t * .03) % 1;
    updateSignal();
    updateEnter();
    for (const f of frameCbs) f();
  }
  const frameCbs = [];
  let hoverKey = null;
  function loop(now) {
    if (!running) return;
    requestAnimationFrame(loop);
    if (document.hidden) { last = now; return; }
    step(now);
    if (mode === 'map' && !anim && !sig && (frameSkip++ % 2)) return;   // içerik sayfasında yarım hız
    composer.render();
    perf(now);
  }
  let pf = { n: 0, t0: 0, low: false };
  function perf(now) {
    if (pf.low) return; if (!pf.t0) pf.t0 = now; pf.n++;
    if (now - pf.t0 > 4000) { const fps = pf.n * 1000 / (now - pf.t0); if (fps < 24) { pf.low = true; bloom.enabled = false; renderer.setPixelRatio(1); resize(); } pf.n = 0; pf.t0 = now; }
  }
  function resize() {
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false); composer.setSize(innerWidth, innerHeight);
    bloom.resolution.set(innerWidth / 2, innerHeight / 2); ptScale.value = innerHeight * .9;
  }
  addEventListener('resize', resize);
  idlePose('home', 0, camPos, camTgt);
  if (!opts.manual) requestAnimationFrame(loop);

  // ---------------- seçme
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(x, y) {
    if (mode !== 'street' || anim) return null;
    ndc.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
    for (const s of shopObjs) if (ray.intersectObjects(s.hit, false).length) return s.key;
    return null;
  }
  const _b = new THREE.Box3(), _bb = new THREE.Box3(), _v = V3();
  function screenRect(key) {
    const hit = key === 'enter' ? enterL.map(l => l.m) : (shopObjs.find(o => o.key === key) || {}).hit; if (!hit) return null;
    _b.makeEmpty(); for (const m of hit) _b.union(_bb.setFromObject(m));
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, front = true;
    for (let k = 0; k < 8; k++) {
      _v.set(k & 1 ? _b.max.x : _b.min.x, k & 2 ? _b.max.y : _b.min.y, k & 4 ? _b.max.z : _b.min.z).project(camera);
      if (_v.z > 1) front = false;
      const x = (_v.x + 1) / 2 * innerWidth, y = (1 - _v.y) / 2 * innerHeight;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, on: front };
  }
  function screenOf(key) {
    const s = shopObjs.find(o => o.key === key); if (!s) return null;
    const p = s.sign.getWorldPosition(V3()).project(camera);
    return { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight, on: p.z < 1 };
  }

  return {
    setMode, signal, pick, screenOf, screenRect, get mode() { return mode; }, get busy() { return !!anim || !!sig; },
    hover(k) { hoverKey = k; }, enterHover(on) { enterHover = !!on; }, lensHover(on) { hoverLens = on ? 1.8 : 1; },
    setInfo(o) { INFO = { ...INFO, ...o }; drawInfo(); drawScreens(); if (o.ticker != null) drawTicker(); },
    onFrame(f) { frameCbs.push(f); },
    debugRender(tt, steps = 1) { for (let k = 0; k < steps; k++) step(last + (tt / steps) * 1000); composer.render(); },
    stop() { running = false; }, start() { if (!running) { running = true; last = performance.now(); requestAnimationFrame(loop); } },
    get lowPower() { return pf.low; },
    _dbg: { scene, bloom, camera, THREE, setT(v) { t = v; } },
  };
}
