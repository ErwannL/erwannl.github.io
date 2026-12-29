// Le voyage : une voie ferrée au bord de l'eau, un écran géant par projet.
// Le défilement de la page fait avancer le train ; rien ne bouge le long de la voie sans lui.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Color, Vector3, Quaternion, Matrix4, Object3D, Group, Mesh, InstancedMesh, Points,
  BufferGeometry, BufferAttribute, PlaneGeometry, BoxGeometry, SphereGeometry, CylinderGeometry, ConeGeometry, IcosahedronGeometry,
  Shape, ExtrudeGeometry, MeshStandardMaterial, MeshBasicMaterial, ShaderMaterial, PointsMaterial, DirectionalLight, HemisphereLight,
  SpotLight, FogExp2, Texture, CanvasTexture, VideoTexture, TextureLoader, SRGBColorSpace, ACESFilmicToneMapping, PCFShadowMap, BackSide, DoubleSide
} from './lib/three.js';

const PAS = 150, L = 26, H = 14.625, YC = 11.9, FOV = 40;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lisse = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
const mix = (a, b, t) => a + (b - a) * t;
const voieZ = x => 12 * Math.sin(x * .012) + 6 * Math.sin(x * .027 + 1);
const cap = x => Math.atan2(-(voieZ(x + 1) - voieZ(x - 1)) / 2, 1);

// hasard reproductible : le décor est le même à chaque visite
let graine = 7;
const alea = () => { graine = (graine * 16807) % 2147483647; return graine / 2147483647; };
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const bruit = (x, y) => {
  const i = Math.floor(x), j = Math.floor(y), u = lisse(0, 1, x - i), v = lisse(0, 1, y - j);
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v);
};
const fbm = (x, y) => bruit(x, y) * .55 + bruit(x * 2.1 + 9, y * 2.1) * .3 + bruit(x * 4.3, y * 4.3 + 5) * .15;

// Un ciel et une terre par arrêt. La journée passe de l'aube à la nuit.
const S = (haut, bas, soleil, force, dir, mer, sol, sol2, roche, bois, o = {}) => ({ haut, bas, soleil, force, dir, mer, sol, sol2, roche, bois, nuit: 0, neige: 0, amb: 1, voile: .0021, ...o });
const portraitInitial = innerWidth / innerHeight < .9;
const LIEUX = {
  aube:    S('#5b78b8', '#ffc9a3', '#ffb27a', 2.6, [.25, .16, -.95], '#47779c', '#7f9a55', '#a9a860', '#b8604a', '#3f6b46', { type: 'pin' }),
  matin:   S('#5f9bd8', '#ffe0c2', '#ffd9a8', 3.0, [-.55, .38, .5], '#3f8fae', '#86a552', '#b3b062', '#b9644a', '#3f7048', { type: 'pin' }),
  clair:   S('#3f8fdc', '#d5edf7', '#fff1d6', 3.3, [-.5, .75, .5], '#2f93b5', '#7dab4e', '#a9b85a', '#bb6a4b', '#3b7546', { type: 'cypres' }),
  pre:     S('#3b9be6', '#cfeefa', '#fff4dc', 3.4, [-.35, .85, .5], '#2ba0bd', '#6fb64a', '#97c456', '#a98a6a', '#2f7d45', { type: 'pin' }),
  desert:  S('#4d8fc7', '#ffdba6', '#ffe0a6', 3.6, [-.5, .6, .55], '#3a9aa6', '#d58a48', '#c06a38', '#a8482b', '#5c8a4b', { type: 'cactus' }),
  lagon:   S('#2590dc', '#c9f7f2', '#fff6dd', 3.6, [-.4, .85, .4], '#19b8bf', '#d9cf8e', '#b5c573', '#c98f66', '#3d9a5a', { type: 'palmier' }),
  neige:   S('#8398ad', '#e3ebf0', '#e8eef5', 1.7, [-.4, .8, .4], '#5d7f93', '#eef3f6', '#cfdbe3', '#6d7780', '#3d5a55', { type: 'sapin', neige: 1, amb: 1.5, voile: .0042 }),
  dore:    S('#5d8cc4', '#ffd38a', '#ffc163', 3.6, [-.75, .3, .5], '#4a86a0', '#90a548', '#c2ac52', '#bb6d45', '#4d7a40', { type: 'pin' }),
  couchant:S('#4b5ea6', '#ff9a6b', '#ff8a55', 3.0, [-.55, .11, -.83], '#67608f', '#8c8a4c', '#b08a50', '#a9523f', '#43603f', { type: 'cypres', nuit: .25 }),
  brune:   S('#26306f', '#d977a0', '#ff8fa8', 1.7, [-.8, .22, .4], '#4a3f7d', '#5a6a55', '#6f6a5c', '#7a4552', '#2f4a45', { type: 'pin', nuit: .75, amb: .9 }),
  nuit:    S('#070d2b', '#2b3a78', '#b9ccff', 1.25, [.12, portraitInitial ? .42 : .25, -.95], '#16245a', '#3a5247', '#445a4c', '#4b3f55', '#1f3b38', { type: 'cypres', nuit: 1, amb: .75 })
};

export function creerVoyage(canvas, arrets) {
  const N = arrets.length;                      // accueil, projets, terminus
  const rendu = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  rendu.outputColorSpace = SRGBColorSpace;
  rendu.toneMapping = ACESFilmicToneMapping;
  rendu.shadowMap.enabled = true;
  rendu.shadowMap.type = PCFShadowMap;
  const scene = new Scene(), camera = new PerspectiveCamera(FOV, 1, .5, 1600);
  scene.fog = new FogExp2('#ffffff', .002);
  const lieux = arrets.map(a => {
    const l = LIEUX[a.lieu], c = {};
    for (const k of ['haut', 'bas', 'soleil', 'mer', 'sol', 'sol2', 'roche', 'bois']) c[k] = new Color(l[k]);
    return { ...l, ...c, dir: new Vector3(...l.dir).normalize() };
  });
  const X = k => k * PAS, petit = Math.min(innerWidth, innerHeight) < 600;

  /* ---------- terre ---------- */
  const rive = x => 62 + 46 * bruit(x * .011, 3.3);
  const hauteur = (x, z) => {
    const o = z - voieZ(x), r = rive(x), n = fbm(x * .022, z * .022);
    if (o < 0) {
      const d = -o, plage = lisse(r - 26, r + 26, d);
      const falaise = lisse(.58, .8, bruit(x * .016 + 4, z * .02)) * lisse(34, 60, d) * (1 - lisse(r - 6, r + 22, d)) * 13;
      return mix(n * 1.6 * lisse(6, 30, d), -7, plage) + falaise * (.5 + n);
    }
    return n * 1.6 * lisse(6, 30, o) + Math.pow(clamp((o - 52) / 170), 1.35) * (26 + 60 * n);
  };
  const teinte = (x, cle, cible) => {
    const f = clamp(x / PAS, 0, N - 1.001), i = Math.floor(f), t = lisse(.32, .68, f - i);
    return cible.copy(lieux[i][cle]).lerp(lieux[i + 1][cle], t);
  };
  const x0 = -260, x1 = X(N - 1) + 420;
  {
    const nx = petit ? 300 : 460, nz = petit ? 84 : 120, pos = new Float32Array((nx + 1) * (nz + 1) * 3), col = new Float32Array(pos.length), ix = [];
    const a = new Color(), b = new Color(), r = new Color(), sable = new Color('#e6cf9c');
    for (let j = 0, p = 0; j <= nz; j++) for (let i = 0; i <= nx; i++, p += 3) {
      const t = j / nz * 2 - 1, x = mix(x0, x1, i / nx), z = voieZ(x) + Math.sign(t) * Math.pow(Math.abs(t), 1.7) * 330 + (hash(i, j) - .5) * 2, y = hauteur(x, z);
      pos[p] = x; pos[p + 1] = y; pos[p + 2] = z;
      teinte(x, 'sol', a); teinte(x, 'sol2', b); teinte(x, 'roche', r);
      a.lerp(b, clamp(fbm(x * .05, z * .05) * 1.8 - .4));
      const pente = Math.abs(hauteur(x + 3, z) - hauteur(x - 3, z)) + Math.abs(hauteur(x, z + 3) - hauteur(x, z - 3));
      if (z < voieZ(x)) a.lerp(sable, .75 * lisse(rive(x) - 34, rive(x) - 12, voieZ(x) - z));
      a.lerp(r, lisse(1.6, 4.2, pente));
      a.offsetHSL(0, 0, (hash(i * 3, j) - .5) * .035);
      col[p] = a.r; col[p + 1] = a.g; col[p + 2] = a.b;
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const q = j * (nx + 1) + i; ix.push(q, q + nx + 1, q + 1, q + 1, q + nx + 1, q + nx + 2); }
    let g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('color', new BufferAttribute(col, 3)); g.setIndex(ix);
    g.computeVertexNormals();
    const m = new Mesh(g, new MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
    m.receiveShadow = true; scene.add(m);
  }

  /* ---------- ciel et mer ---------- */
  const uCiel = { haut: { value: new Color() }, bas: { value: new Color() }, soleil: { value: new Color() }, dir: { value: new Vector3(0, 1, 0) }, nuit: { value: 0 }, temps: { value: 0 }, mer: { value: new Color() }, oeil: { value: new Vector3() }, voile: { value: .002 } };
  const BRUIT = `float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
  float fb(vec2 p){return vn(p)*.5+vn(p*2.1+3.)*.28+vn(p*4.3+7.)*.14+vn(p*8.7)*.08;}`;
  const FIN = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
  const ciel = new Mesh(new SphereGeometry(1300, 32, 20), new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false, uniforms: uCiel,
    vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform vec3 haut,bas,soleil,dir;uniform float nuit,temps;${BRUIT}
    void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 c=mix(bas,haut,1.-pow(1.-min(y*1.5,1.),2.6));
      float s=max(dot(v,dir),0.);c+=soleil*(pow(s,7.)*.32+pow(s,60.)*.4)*(1.-nuit*.65);
      c=mix(c,mix(vec3(1.),soleil,.35)*1.6,smoothstep(.9992,.9996,s));
      vec2 q=v.xz/(y+.16)*1.25+vec2(temps*.006,0.);float n=smoothstep(.5,.82,fb(q*vec2(1.,1.7)))*smoothstep(.02,.22,y);
      vec3 nu=mix(mix(vec3(1.),bas,.35),soleil,.25+.4*pow(s,3.));c=mix(c,nu,n*mix(.72,.10,nuit));
      vec2 g=vec2(atan(v.z,v.x)*70.,v.y*90.);vec2 e=floor(g);float r=h2(e);vec2 o=fract(g)-vec2(.3)-.4*vec2(h2(e+3.),h2(e+9.));
      c+=nuit*nuit*step(.90,r)*smoothstep(.11,.0,length(o))*(.5+.5*h2(e+5.))*smoothstep(.03,.25,y)*1.1;
      gl_FragColor=vec4(c,1.);${FIN}}`
  }));
  ciel.frustumCulled = false; ciel.renderOrder = -2; scene.add(ciel);
  const mer = new Mesh(new PlaneGeometry(3000, 1500).rotateX(-Math.PI / 2), new ShaderMaterial({
    uniforms: uCiel, vertexShader: 'varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader: `varying vec3 w;uniform vec3 haut,bas,soleil,dir,mer,oeil;uniform float nuit,temps,voile;${BRUIT}
    void main(){vec3 v=w-oeil;float l=length(v);v/=l;float a=1./(1.+l*.008);
      vec2 p=w.xz*.16;float t=temps*.35;float e=.12;
      float n=fb(p+t*vec2(.5,.2)),nx=fb(p+vec2(e,0.)+t*vec2(.5,.2)),nz=fb(p+vec2(0.,e)+t*vec2(.5,.2));
      vec3 m=normalize(vec3((n-nx)*2.6*a,1.,(n-nz)*2.6*a));vec3 r=reflect(v,m);r.y=abs(r.y);
      float f=.05+.95*pow(1.-max(dot(-v,m),0.),5.);vec3 c=mix(mer*(.72+.5*n),mix(bas,haut,min(r.y*1.6,1.)),clamp(f,0.,.82));
      float s=max(dot(normalize(r+vec3(0.,.02,0.)),dir),0.);c+=soleil*(pow(s,220.)*2.2+pow(s,24.)*.28);
      c=mix(c,bas,1.-exp(-l*l*voile*voile*.16));gl_FragColor=vec4(c,1.);${FIN}}`
  }));
  mer.position.y = -1.7; scene.add(mer);

  /* ---------- îles au loin ---------- */
  {
    const g = new ConeGeometry(1, 1, 7, 3), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < .49) { p.setX(i, p.getX(i) * (.8 + hash(i, 1) * .5)); p.setZ(i, p.getZ(i) * (.8 + hash(i, 2) * .5)); }
    g.computeVertexNormals();
    const iles = new InstancedMesh(g, new MeshStandardMaterial({ color: '#8a7f8c', flatShading: true, roughness: 1 }), 34), o = new Object3D();
    for (let i = 0; i < 34; i++) {
      const h = 14 + alea() * 44;
      o.position.set(mix(x0, x1 + 250, i / 33) + alea() * 40, h * .5 - 6, -360 - alea() * 190); o.scale.set(h * (1.5 + alea() * 1.5), h, h * 1.4); o.rotation.y = alea() * 6; o.updateMatrix(); iles.setMatrixAt(i, o.matrix);
    }
    scene.add(iles);
  }

  /* ---------- voie ---------- */
  const std = (color, o) => new MeshStandardMaterial({ color, roughness: .85, ...o });
  const ruban = (dz, larg, y, haut, mat) => {
    const n = 900, p = [], ix = [];
    for (let i = 0; i <= n; i++) {
      const x = mix(x0, x1, i / n), z = voieZ(x) + dz;
      p.push(x, y - haut, z - larg / 2 - haut, x, y, z - larg / 2, x, y, z + larg / 2, x, y - haut, z + larg / 2 + haut);
      if (i < n) for (let k = 0; k < 3; k++) { const q = i * 4 + k; ix.push(q, q + 1, q + 4, q + 1, q + 5, q + 4); }
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setIndex(ix); g.computeVertexNormals();
    const m = new Mesh(g, mat); m.receiveShadow = true; scene.add(m); return m;
  };
  ruban(0, 4.6, .55, 1.1, std('#8d8378', { side: DoubleSide }));
  for (const d of [-.85, .85]) ruban(d, .14, .92, .16, std('#c9ccd2', { metalness: .7, roughness: .35, side: DoubleSide }));
  const o3 = new Object3D(), m4 = new Matrix4();
  const semer = (geo, mat, liste, ombre = true) => {
    if (!liste.length) return;
    const im = new InstancedMesh(geo, mat, liste.length);
    liste.forEach((e, i) => { o3.position.set(...e.p); o3.rotation.set(e.rx || 0, e.r || 0, 0); o3.scale.set(...(e.s.length ? e.s : [e.s, e.s, e.s])); o3.updateMatrix(); im.setMatrixAt(i, o3.matrix); if (e.c) im.setColorAt(i, e.c); });
    im.castShadow = ombre; im.receiveShadow = true; im.frustumCulled = false; scene.add(im); return im;
  };
  const trav = [];
  for (let x = x0; x < x1; x += 1.9) trav.push({ p: [x, .62, voieZ(x)], r: cap(x), s: 1 });
  semer(new BoxGeometry(.5, .16, 2.9), std('#6a5a4c'), trav, false);

  /* ---------- écrans ---------- */
  const chargeur = new TextureLoader(), ecrans = [];
  const plaque = texte => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 144; const x = c.getContext('2d');
    x.fillStyle = '#123a86'; x.fillRect(0, 0, 1024, 144); x.strokeStyle = '#fff'; x.lineWidth = 5; x.strokeRect(12, 12, 1000, 120);
    x.fillStyle = '#fff'; x.font = '600 88px "Barlow Condensed",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(texte, 512, 77);
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
  };
  const lampes = new MeshStandardMaterial({ color: '#fff3d0', emissive: '#ffd88a', emissiveIntensity: 0 });
  const acier = std('#2c3440', { metalness: .5, roughness: .55 }), beton = std('#c9c3b8');
  arrets.forEach((a, k) => {
    if (!a.media) return;
    const g = new Group(), x = X(k), z = voieZ(x) - 17; g.position.set(x, 0, z); g.rotation.y = -a.angle;
    const add = (geo, mat, px, py, pz) => { const m = new Mesh(geo, mat); m.position.set(px, py, pz); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
    add(new BoxGeometry(L + 1, H + 1, .8), acier, 0, YC, -.5);
    const face = new MeshBasicMaterial({ color: '#0b1020', toneMapped: false, fog: false }), dessus = new MeshBasicMaterial({ transparent: true, opacity: 0, toneMapped: false, fog: false });
    add(new PlaneGeometry(L, H), face, 0, YC, 0).castShadow = false; add(new PlaneGeometry(L, H), dessus, 0, YC, .03).castShadow = false;
    add(new BoxGeometry(L * .5, 2, .35), acier, 0, YC + H / 2 + 1.6, -.4);
    add(new PlaneGeometry(L * .49, 1.8), new MeshBasicMaterial({ map: plaque(a.nom), color: '#e9e9e9', toneMapped: false, fog: false }), 0, YC + H / 2 + 1.6, -.2);
    for (const s of [-1, 1]) {
      add(new BoxGeometry(.7, YC, .7), acier, s * L * .36, YC / 2 - 1, -1);
      add(new CylinderGeometry(.16, .16, 9, 6), acier, s * L * .36, 3.2, -3.4).rotation.x = .62;
      add(new BoxGeometry(2.4, 1, 2.4), beton, s * L * .36, .4, -1);
    }
    for (let i = -2; i <= 2; i++) { add(new BoxGeometry(.1, .1, 2), acier, i * 5.4, YC - H / 2 - .6, .9); add(new BoxGeometry(1.5, .22, .4), lampes, i * 5.4, YC - H / 2 - .5, 1.9); }
    scene.add(g);
    // quai
    const q = new Mesh(new BoxGeometry(40, 1.3, 4), beton); q.position.set(x, .55, voieZ(x) - 5.6); q.rotation.y = cap(x); q.receiveShadow = q.castShadow = true; scene.add(q);
    const bord = new Mesh(new BoxGeometry(40, .04, .45), std('#ffc917')); bord.position.set(0, .67, 1.5); q.add(bord);
    for (const s of [-13, 13]) { const b = new Mesh(new BoxGeometry(3.4, .18, .9), std('#123a86')); b.position.set(s, 1.15, -.9); const p = new Mesh(new BoxGeometry(2.8, .5, .5), acier); p.position.y = -.3; b.add(p); b.castShadow = true; q.add(b); }
    ecrans.push({ k, a, face, dessus, images: [], charge: false, video: null });
  });
  const chargerEcran = e => {
    if (e.charge) return; e.charge = true;
    e.a.media.images.forEach((src, i) => chargeur.load(src, t => {
      t.colorSpace = SRGBColorSpace; t.anisotropy = 8; rendu.initTexture(t); e.images[i] = t;
      if (!i && !(e.video && e.video.pret)) { e.face.map = t; e.face.color.set('#fff'); e.face.needsUpdate = true; }
    }));
    if (e.a.media.video) {
      const v = document.createElement('video'); v.muted = v.loop = v.playsInline = true; v.preload = 'none'; v.src = e.a.media.video;
      const t = new VideoTexture(v); t.colorSpace = SRGBColorSpace; e.video = { v, t, pret: false };
      v.addEventListener('playing', () => { e.video.pret = true; e.face.map = t; e.face.color.set('#fff'); e.face.needsUpdate = true; });
    }
  };

  /* ---------- pose de la caméra devant chaque écran ---------- */
  const HAUT = new Vector3(0, 1, 0), regard = (p, c) => new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(p, c, HAUT));
  let poses = [], portrait = false;
  const calculerPoses = asp => {
    const t = Math.tan(FOV * Math.PI / 360);
    portrait = asp < .9;
    const d = portrait ? L / .95 / (2 * t * asp) : Math.max(L / .52 / (2 * t * asp), 41), demi = d * t * asp, part = L / (2 * demi);
    poses = arrets.map((a, k) => {
      const x = X(k), z = voieZ(x);
      if (k === 0) { const p = portrait ? new Vector3(x - 74, 15, z + 44) : new Vector3(x - 62, 13, z + 37); return { p, q: regard(p, new Vector3(x + (portrait ? -8 : -12), portrait ? 22 : 8, z - 10)) }; }
      if (!a.media) { const p = new Vector3(x - 26, 15, z + 48); return { p, q: regard(p, new Vector3(x - (portrait ? 16 : 14), portrait ? 12 : 4, z - 60)) }; }
      const s = Math.sin(a.angle), c = Math.cos(a.angle), dec = portrait ? 0 : demi * (1 - part - .07);
      const p = new Vector3(x - s * d - c * dec, 5.2, z - 17 + c * d - s * dec);
      return { p, q: regard(p, new Vector3(p.x + s, 5.2, p.z - c)), d };
    });
  };
  calculerPoses(innerWidth / innerHeight);
  // place de la caméra pour une position u entre les arrêts k et k + 1
  const tq = new Quaternion(), tv = new Vector3(), cadrer = (k, u, tete, p, q) => {
    const e = lisse(0, 1, u), a = poses[k], b = poses[k + 1], vol = Math.pow(Math.sin(Math.PI * u), 1.4) * .92, tx = tete - 44;
    tv.set(tx, 10.5, voieZ(tx) + (portrait ? 9 : 13)); tq.copy(regard(tv, new Vector3(tete + 34, 4, voieZ(tete + 34) - 5)));
    p.lerpVectors(a.p, b.p, e).lerp(tv, vol); q.slerpQuaternions(a.q, b.q, e).slerp(tq, vol);
  };
  const chemin = [];
  for (let k = 0; k < N - 1; k++) for (let i = 0; i <= 40; i++) { const p = new Vector3(), q = new Quaternion(); cadrer(k, i / 40, X(k + i / 40) + 20, p, q); chemin.push({ x: p.x, z: p.z, d: new Vector3(0, 0, -1).applyQuaternion(q) }); }

  /* ---------- végétation ---------- */
  {
    const v = new Vector3(), libre = (x, z, m) => {
      const o = z - voieZ(x); if (Math.abs(o) < 11) return false;
      for (const c of chemin) { const dx = x - c.x, dz = z - c.z; if (Math.abs(dx) > 30 || Math.abs(dz) > 30) continue; const a = dx * c.d.x + dz * c.d.z; if (a > -8 && a < 27 && Math.abs(dx * c.d.z - dz * c.d.x) < 8 + a * .3) return false; }
      for (let k = 0; k < N; k++) {
        const p = poses[k].p, cx = X(k), cz = voieZ(cx) - 17;
        if (!arrets[k].media) { if (k === 0 && x > p.x - 20 && x < cx + 30 && o > 0 && o < 70) return false; if (k && Math.abs(x - p.x) < 95 && o > -30 && o < 90) return false; continue; }
        if (Math.abs(x - cx) < 17 && z > cz - 7 && z < cz + 8) return false;
        const dx = cx - p.x, dz = cz - p.z, l = Math.hypot(dx, dz), t = ((x - p.x) * dx + (z - p.z) * dz) / l, e = Math.abs((x - p.x) * dz - (z - p.z) * dx) / l;
        if (t > -14 && t < l + 2 && e < 9 + m + t * .42) return false;
      }
      return true;
    };
    const L0 = { tronc: [], tronc2: [], para: [], fut: [], cone: [], neige: [], roche: [], cact: [], palme: [], buis: [] };
    const c = new Color(), brun = new Color('#7a5a43'), total = petit ? 1500 : 2700;
    for (let i = 0; i < total; i++) {
      const x = mix(x0 + 60, x1 - 60, alea()), cote = alea() < .5 ? -1 : 1, o = cote * (12 + Math.pow(alea(), 1.5) * (cote < 0 ? 72 : 190)), z = voieZ(x) + o, y = hauteur(x, z);
      if (y < -.7) continue;
      const l = lieux[clamp(Math.round(x / PAS), 0, N - 1)], e = .75 + alea() * .75;
      if (!libre(x, z, 4)) { continue; }
      const f = teinte(x, 'bois', new Color()).offsetHSL((alea() - .5) * .03, 0, (alea() - .5) * .07), r = alea() * 6.28, sort = alea();
      if (sort < .16) { L0.roche.push({ p: [x, y + .2, z], r, s: [e * 1.8, e * (1 + alea()), e * 1.6], c: teinte(x, 'roche', new Color()) }); continue; }
      if (sort < .42) { L0.buis.push({ p: [x, y + .4, z], r, s: [e * 1.3, e * .9, e * 1.3], c: f.clone().offsetHSL(.01, .05, .05) }); continue; }
      if (l.type === 'pin') {
        const h = 6.5 * e; L0.tronc.push({ p: [x, y + h / 2, z], s: [e, h, e], c: brun });
        L0.para.push({ p: [x, y + h, z], r, s: [4 * e, 1.35 * e, 4 * e], c: f }, { p: [x + 1.6 * e, y + h + .9 * e, z + .6], r: r + 1, s: [2.6 * e, 1.1 * e, 2.6 * e], c: f.clone().offsetHSL(0, 0, .04) });
      } else if (l.type === 'cypres') { const h = 9 * e; L0.fut.push({ p: [x, y + h / 2, z], r, s: [1.25 * e, h, 1.25 * e], c: f }); }
      else if (l.type === 'sapin') for (let n = 0; n < 3; n++) { L0.cone.push({ p: [x, y + (1.9 + n * 1.9) * e, z], r: r + n, s: [(2.6 - n * .65) * e, 3.2 * e, (2.6 - n * .65) * e], c: f }); L0.neige.push({ p: [x, y + (2.45 + n * 1.9) * e, z], r: r + n, s: [(1.9 - n * .5) * e, 2.3 * e, (1.9 - n * .5) * e] }); }
      else if (l.type === 'cactus') { if (alea() < .5) continue; const h = 4.4 * e; L0.cact.push({ p: [x, y + h / 2, z], r, s: [.5 * e, h, .5 * e], c: f }, { p: [x + 1.1 * e, y + h * .62, z], s: [.32 * e, h * .42, .32 * e], c: f }, { p: [x + .6 * e, y + h * .45, z], rx: 0, s: [.95 * e, .55 * e, .32 * e], c: f }); }
      else { const h = 8 * e; L0.tronc2.push({ p: [x, y + h / 2, z], s: [e * .8, h, e * .8], c: brun }); for (let n = 0; n < 7; n++) L0.palme.push({ p: [x, y + h, z], r: r + n * .9, s: e, c: f }); }
    }
    const mat = o => new MeshStandardMaterial({ roughness: 1, flatShading: true, ...o }), boule = new IcosahedronGeometry(1, 1), q = boule.attributes.position;
    for (let i = 0; i < q.count; i++) { v.fromBufferAttribute(q, i); const f = .86 + .28 * hash(Math.round(v.x * 9), Math.round(v.y * 9 + v.z * 23)); q.setXYZ(i, v.x * f, v.y * f, v.z * f); }
    boule.computeVertexNormals();
    const palme = new PlaneGeometry(4.6, 1, 5, 1).rotateX(-Math.PI / 2).translate(2.3, 0, 0), pp = palme.attributes.position;
    for (let i = 0; i < pp.count; i++) { const x = pp.getX(i) / 4.6; pp.setY(i, Math.sin(x * 2.6) * 1 - x * x * 2.1); pp.setZ(i, pp.getZ(i) * (1.25 - x)); } palme.computeVertexNormals();
    const tr = new CylinderGeometry(.16, .28, 1, 6);
    semer(tr, mat(), L0.tronc); semer(tr, mat(), L0.tronc2); semer(boule, mat(), L0.para); semer(boule, mat(), L0.buis); semer(boule, mat(), L0.roche);
    semer(new SphereGeometry(1, 7, 6).scale(1, .5, 1), mat(), L0.fut); semer(new ConeGeometry(1, 1, 7), mat(), L0.cone); semer(new ConeGeometry(1, 1, 7), mat({ color: '#f4f8fb' }), L0.neige, false);
    semer(new CylinderGeometry(1, 1, 1, 8), mat(), L0.cact); semer(palme, mat({ side: DoubleSide }), L0.palme);
  }

  /* ---------- train ---------- */
  const vitres = new MeshStandardMaterial({ color: '#16202c', roughness: .15, metalness: .3, emissive: '#ffcf7a', emissiveIntensity: 0 });
  const bleu = std('#1b4aa6', { roughness: .42, metalness: .15 }), blanc = std('#f3f1ea', { roughness: .45 }), jaune = std('#ffc917', { roughness: .45 }), noir = std('#20262e');
  const caisse = (long, nez) => {
    const g = new Group(), add = (geo, mat, x, y, z) => { const m = new Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
    const prof = (y0, y1, lar) => { const s = new Shape(), a = long / 2; s.moveTo(-a, y0); s.lineTo(a, y0); if (nez) { const n = y => y < 2 ? 0 : (y - 2) * 1.35; s.lineTo(a - n(y0), y0); s.lineTo(a - n(y1), y1); } else s.lineTo(a, y1); s.lineTo(-a, y1); return new ExtrudeGeometry(s, { depth: lar, bevelEnabled: true, bevelSize: .1, bevelThickness: .1, bevelSegments: 2 }).translate(0, 0, -lar / 2); };
    add(prof(.95, 2.05, 2.75), bleu, 0, 0, 0); add(prof(2.05, 2.3, 2.8), jaune, 0, 0, 0); add(prof(2.3, 3.45, 2.62), vitres, 0, 0, 0); add(prof(3.45, 4.15, 2.75), blanc, 0, 0, 0);
    const bout = nez ? long / 2 - 3.4 : long / 2 - .5;
    for (let x = -long / 2 + .5; x <= bout; x += 1.9) for (const s of [-1, 1]) add(new BoxGeometry(.42, 1.2, .1), blanc, x, 2.88, s * 1.42);
    if (nez) for (const s of [-1, 1]) add(new BoxGeometry(.1, .3, .5), lampes, long / 2 + .12, 1.6, s * .9);
    else add(new BoxGeometry(long * .55, .35, 1.7), noir, 0, 4.4, 0);
    for (const x of [-long * .3, long * .3]) { add(new BoxGeometry(3, .5, 2), noir, x, .95, 0); for (const dx of [-.9, .9]) for (const s of [-1, 1]) add(new CylinderGeometry(.42, .42, .16, 14).rotateX(Math.PI / 2), noir, x + dx, 1.05, s * .88); }
    g.position.y = .1; scene.add(g); return g;
  };
  const rame = [{ g: caisse(14, true), r: 7 }, { g: caisse(13, false), r: 21.2 }, { g: caisse(13, false), r: 34.9 }, { g: caisse(13, false), r: 48.6 }];
  const phare = new SpotLight('#ffe2a8', 0, 130, .42, .7, 1.1); scene.add(phare, phare.target);

  /* ---------- lumière, neige ---------- */
  const soleil = new DirectionalLight('#fff', 3), voute = new HemisphereLight('#fff', '#665', 1);
  soleil.castShadow = true; soleil.shadow.mapSize.set(petit ? 1024 : 2048, petit ? 1024 : 2048); soleil.shadow.bias = -.0006; soleil.shadow.normalBias = .12;
  Object.assign(soleil.shadow.camera, { left: -72, right: 72, top: 60, bottom: -60, near: 10, far: 420 });
  scene.add(soleil, soleil.target, voute);
  const rond = document.createElement('canvas'); rond.width = rond.height = 32;
  { const x = rond.getContext('2d'), g = x.createRadialGradient(16, 16, 2, 16, 16, 15); g.addColorStop(0, '#fff'); g.addColorStop(1, '#fff0'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); }
  const nf = petit ? 900 : 1800, fp = new Float32Array(nf * 3); for (let i = 0; i < nf * 3; i++) fp[i] = alea();
  const flocons = new Points(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(nf * 3), 3)), new PointsMaterial({ color: '#fff', size: .4, map: new CanvasTexture(rond), transparent: true, opacity: 0, depthWrite: false, fog: false }));
  flocons.frustumCulled = false; scene.add(flocons);

  /* ---------- une image ---------- */
  const cv = new Vector3(), cq = new Quaternion(), dirs = new Vector3(), c1 = new Color(), blancC = new Color('#fff');
  let px = 0, py = 0, sx = 0, sy = 0;
  const taille = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    if (!soleil.shadow.autoUpdate) rendu.setPixelRatio(1); else rendu.setPixelRatio(Math.min(devicePixelRatio, 1.75)); rendu.setSize(w, h, false);
    camera.aspect = w / h; calculerPoses(w / h);
    camera.setViewOffset(w, h, 0, Math.round(h * (portrait ? .13 : -.165)), w, h);
    camera.updateProjectionMatrix();
  };
  const ou = p => { const k = Math.min(Math.floor(p), N - 2), f = p - k; return k + lisse(.24, .76, f); };

  function image(p, temps, fige) {
    p = clamp(p, 0, N - 1);
    const q = ou(p), k = Math.min(Math.floor(q), N - 2), u = q - k, A = lieux[k], B = lieux[k + 1], m = lisse(.2, .8, u);
    // ambiance
    const nuit = mix(A.nuit, B.nuit, m), neige = mix(A.neige, B.neige, m);
    for (const c of ['haut', 'bas', 'soleil', 'mer']) uCiel[c].value.copy(A[c]).lerp(B[c], m);
    dirs.copy(A.dir).lerp(B.dir, m).normalize(); uCiel.dir.value.copy(dirs); uCiel.nuit.value = nuit; uCiel.voile.value = mix(A.voile, B.voile, m);
    if (!fige) uCiel.temps.value = temps;
    scene.fog.color.copy(uCiel.bas.value); scene.fog.density = uCiel.voile.value;
    soleil.color.copy(uCiel.soleil.value); soleil.intensity = mix(A.force, B.force, m);
    voute.color.copy(uCiel.haut.value).lerp(blancC, .45); voute.groundColor.copy(c1.copy(uCiel.bas.value).multiplyScalar(.55)); voute.intensity = 1.7 * mix(A.amb, B.amb, m);
    vitres.emissiveIntensity = nuit * 1.5; lampes.emissiveIntensity = .3 + nuit * 3.2; phare.intensity = nuit * 420;
    // train : il s'arrête sous l'écran, avance un peu pendant la lecture
    const tete = X(q) + 20 + (p - q) * 14;
    for (const w of rame) { const x = tete - w.r; w.g.position.x = x; w.g.position.z = voieZ(x); w.g.rotation.y = cap(x); }
    phare.position.set(tete + .5, 2.4, voieZ(tete)); phare.target.position.set(tete + 40, 0, voieZ(tete + 40));
    // caméra : fixe devant l'écran, elle longe la voie entre deux arrêts
    cadrer(k, u, tete, cv, cq);
    sx += (px - sx) * .06; sy += (py - sy) * .06;
    camera.position.copy(cv); camera.quaternion.copy(cq); camera.translateX(sx * 1.5); camera.translateY(-sy * .7); camera.position.x += (p - q) * 4;
    camera.position.y = Math.max(camera.position.y, 3);
    camera.updateMatrixWorld();
    ciel.position.copy(camera.position); mer.position.x = camera.position.x; mer.position.z = camera.position.z - 300; uCiel.oeil.value.copy(camera.position);
    const cx = X(q) + 4; soleil.target.position.set(cx, 0, voieZ(cx) - 4); soleil.position.copy(soleil.target.position).addScaledVector(dirs.y < .25 ? dirs.clone().setY(.25).normalize() : dirs, 190);
    // neige
    flocons.material.opacity = neige * .95; flocons.visible = neige > .02;
    if (flocons.visible) { const fa = flocons.geometry.attributes.position, t = uCiel.temps.value; for (let i = 0; i < nf; i++) { const j = i * 3; fa.array[j] = cv.x + ((fp[j] + Math.sin(t * .4 + i) * .006) % 1 - .5) * 90; fa.array[j + 1] = ((fp[j + 1] - t * (.035 + .02 * fp[j]) % 1 + 2) % 1) * 34 - 1; fa.array[j + 2] = cv.z - 9 - fp[j + 2] * 80; } fa.needsUpdate = true; }
    // écrans : on ne charge et ne joue que ceux qui sont proches
    for (const s of ecrans) {
      const loin = Math.abs(s.k - q);
      if (loin < 1.6) chargerEcran(s);
      if (s.video) { const joue = loin < .75 && !fige && !document.hidden; if (joue && s.video.v.paused) s.video.v.play().catch(() => {}); else if (!joue && !s.video.v.paused) s.video.v.pause(); }
      else if (s.images.length > 1 && s.images.every(Boolean) && s.images.length === s.a.media.images.length) {
        const n = s.images.length, t = uCiel.temps.value / 3.6, i = Math.floor(t) % n, j = (i + 1) % n;
        if (s.face.map !== s.images[i]) { s.face.map = s.images[i]; s.face.needsUpdate = true; }
        if (s.dessus.map !== s.images[j]) { s.dessus.map = s.images[j]; s.dessus.needsUpdate = true; }
        s.dessus.opacity = lisse(.8, 1, t % 1);
      }
    }
    rendu.render(scene, camera);
    return q;
  }
  taille();
  const toutCharger = async () => { for (const e of ecrans) { chargerEcran(e); await new Promise(r => setTimeout(r, 350)); } };
  return { image, taille, toutCharger, ou, viser: (x, y) => { px = x; py = y; }, infos: rendu.info, alleger: () => { rendu.setPixelRatio(1); rendu.setSize(canvas.clientWidth, canvas.clientHeight, false); soleil.shadow.autoUpdate = false; } };
}
