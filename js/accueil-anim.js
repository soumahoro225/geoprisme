// GéoPrisme · aperçu de la page d'accueil animée
// Three.js (scènes 3D), GSAP + ScrollTrigger (défilement), défilement natif
import * as THREE from 'three';

window.__axOK = true;
const gsap = window.gsap, ScrollTrigger = window.ScrollTrigger;
gsap.registerPlugin(ScrollTrigger);
const $ = id => document.getElementById(id);
const REDUIT = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MOBILE = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
const DPR = Math.min(devicePixelRatio || 1, MOBILE ? 1.25 : 1.5);
// WebGL disponible ? Sinon : images de secours (accueil, parcours, matériel)
const WEBGL = (() => { try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch (e) { return false; } })();
if (!WEBGL) document.documentElement.classList.add('ax-nogl');
const W = 200, D = 150, EXAG = 1.35; // emprise du terrain (unités) et exagération verticale

// ------------------------------------------------------------ défilement fluide
const lenis = null; // défilement natif : plus réactif
// barre de navigation fixe : sa hauteur sert au calage des sections et de l'épinglage
const entete = document.getElementById('site-header');
const hauteurEntete = () => entete ? entete.offsetHeight : 0;
const majEntete = () => document.documentElement.style.setProperty('--hh', hauteurEntete() + 'px');
majEntete(); addEventListener('resize', majEntete);
addEventListener('scroll', () => entete && entete.classList.toggle('ombre', scrollY > 10), { passive: true });
document.querySelectorAll('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
  const t = document.querySelector(a.getAttribute('href')); if (!t) return;
  e.preventDefault(); lenis ? lenis.scrollTo(t, { offset: -10 }) : t.scrollIntoView({ behavior: 'smooth' });
}));

// ------------------------------------------------------------ données du terrain (photo réelle + relief estimé)
function chargerImage(src) { return new Promise((ok, ko) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = ko; i.src = src; }); }
function pixels(img, w, h) { const c = document.createElement('canvas'); c.width = w || img.width; c.height = h || img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height); return g.getImageData(0, 0, c.width, c.height); }

const donnees = (async () => {
  const [meta, imgH, imgP] = await Promise.all([fetch('assets/anim/hauteur.json').then(r => r.json()), chargerImage('assets/anim/hauteur.png'), chargerImage('assets/anim/aerien-1200.jpg')]);
  const hp = pixels(imgH), gw = hp.width, gh = hp.height, H = new Float32Array(gw * gh);
  for (let i = 0; i < gw * gh; i++) H[i] = meta.min + hp.data[i * 4] / 255 * (meta.max - meta.min);
  const photoPx = pixels(imgP, 600, 450);
  // hauteur bilinéaire (u, v dans [0,1], v = 0 en haut de la photo)
  const hauteur = (u, v) => {
    const x = Math.min(gw - 1.001, Math.max(0, u * (gw - 1))), y = Math.min(gh - 1.001, Math.max(0, v * (gh - 1)));
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * gw + x0;
    return (H[i] * (1 - fx) + H[i + 1] * fx) * (1 - fy) + (H[i + gw] * (1 - fx) + H[i + gw + 1] * fx) * fy;
  };
  const couleur = (u, v) => { const x = Math.min(599, Math.max(0, u * 599 | 0)), y = Math.min(449, Math.max(0, v * 449 | 0)), i = (y * 600 + x) * 4; return [photoPx.data[i] / 255, photoPx.data[i + 1] / 255, photoPx.data[i + 2] / 255]; };
  return { meta, H, gw, gh, hauteur, couleur, imgP };
})();
// emprise du stock principal : plus grande zone au-dessus du seuil, en grille 0/1
function masqueStock(dn, seuil) {
  const n = dn.gw * dn.gh, lab = new Int32Array(n), tailles = [0]; let id = 0;
  for (let i = 0; i < n; i++) { if (dn.H[i] <= seuil || lab[i]) continue; id++; let t = 0; const pile = [i]; lab[i] = id;
    while (pile.length) { const j = pile.pop(); t++; const x = j % dn.gw, y = (j / dn.gw) | 0;
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b]) => { const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= dn.gw || Y >= dn.gh) return; const k = Y * dn.gw + X; if (!lab[k] && dn.H[k] > seuil) { lab[k] = id; pile.push(k); } }); }
    tailles.push(t); }
  let best = 1; tailles.forEach((t, k) => { if (t > tailles[best]) best = k; });
  const M = new Float32Array(n); for (let i = 0; i < n; i++) M[i] = lab[i] === best ? 1 : 0; return M;
}
const versUV = (x, z) => [(x + W / 2) / W, (z + D / 2) / D];
const versMonde = (u, v) => [u * W - W / 2, v * D - D / 2];

// marching squares : segments de l'isoligne « niveau » sur la grille
function isolignes(H, gw, gh, niveau) {
  const seg = [];
  for (let y = 0; y < gh - 1; y++) for (let x = 0; x < gw - 1; x++) {
    const a = H[y * gw + x], b = H[y * gw + x + 1], c = H[(y + 1) * gw + x + 1], d = H[(y + 1) * gw + x];
    const k = (a > niveau ? 8 : 0) | (b > niveau ? 4 : 0) | (c > niveau ? 2 : 0) | (d > niveau ? 1 : 0);
    if (k === 0 || k === 15) continue;
    const t = (p, q) => (niveau - p) / (q - p);
    const T = [x + t(a, b), y], R = [x + 1, y + t(b, c)], B = [x + t(d, c), y + 1], L = [x, y + t(a, d)];
    const m = { 1: [[L, B]], 2: [[B, R]], 3: [[L, R]], 4: [[T, R]], 5: [[L, T], [B, R]], 6: [[T, B]], 7: [[L, T]], 8: [[L, T]], 9: [[T, B]], 10: [[T, R], [L, B]], 11: [[T, R]], 12: [[L, R]], 13: [[B, R]], 14: [[L, B]] }[k];
    m.forEach(s => seg.push(s));
  }
  return seg; // en coordonnées de grille
}

// ------------------------------------------------------------ matériau du terrain (photo, hypsométrie, courbes, balayage)
function materiauTerrain(tex, hmax) {
  return new THREE.ShaderMaterial({
    transparent: true, extensions: { derivatives: true },
    uniforms: { uMap: { value: tex }, uPhoto: { value: 1 }, uHypso: { value: 0 }, uPaper: { value: 0 }, uContour: { value: 0 }, uOpacity: { value: 1 }, uHMax: { value: hmax }, uScanP: { value: new THREE.Vector2(999, 999) }, uScanK: { value: 0 }, uScanR: { value: 14 } },
    vertexShader: `varying vec2 vUv; varying float vH; varying vec3 vN; varying vec3 vW;
      void main(){ vUv=uv; vH=position.y/${EXAG.toFixed(2)}; vN=normalize(normalMatrix*normal); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform sampler2D uMap; uniform float uPhoto,uHypso,uPaper,uContour,uOpacity,uHMax,uScanK,uScanR; uniform vec2 uScanP;
      varying vec2 vUv; varying float vH; varying vec3 vN; varying vec3 vW;
      vec3 ramp(float t){ vec3 a=vec3(.05,.22,.45),b=vec3(.16,.48,.36),c=vec3(.62,.74,.38),d=vec3(.9,.76,.45),e=vec3(.74,.42,.3);
        t=clamp(t,0.,1.); if(t<.22) return mix(a,b,t/.22); if(t<.45) return mix(b,c,(t-.22)/.23); if(t<.72) return mix(c,d,(t-.45)/.27); return mix(d,e,(t-.72)/.28); }
      float iso(float h,float pas,float ep){ float f=h/pas; float w=fwidth(f); return 1.-smoothstep(0.,w*ep,abs(fract(f-.5)-.5)); }
      void main(){
        float lam=.55+.45*max(dot(normalize(vN),normalize(vec3(-.35,.85,.4))),0.);
        vec3 photo=texture2D(uMap,vUv).rgb*(.8+.3*lam);
        vec3 hyp=ramp((vH+4.5)/(uHMax+4.5))*(.4+.7*lam);
        vec3 paper=mix(vec3(.86,.92,.98),vec3(.98,.97,.94),step(.15,vH))*(.88+.12*lam);
        vec3 col=mix(hyp,photo,uPhoto); col=mix(col,paper,uPaper);
        float l1=iso(vH,1.,1.2), l5=iso(vH,5.,1.8);
        vec3 cc=mix(vec3(.6,.36,.2),vec3(.15,.32,.62),step(vH,.15));
        col=mix(col,cc,uContour*max(l1*.5,l5*.95));
        float d=distance(vW.xz,uScanP); float s=1.-smoothstep(uScanR*.55,uScanR,d);
        vec2 g=abs(fract(vW.xz/2.5)-.5)*2.; float grid=smoothstep(.86,1.,max(g.x,g.y));
        col+=uScanK*s*(vec3(1.,.3,.68)*grid*.9+vec3(.22,.04,.14)+vec3(1.,.55,.85)*l1*.6);
        col+=uScanK*vec3(1.,.4,.75)*(1.-smoothstep(0.,.9,abs(d-uScanR)))*.8;
        gl_FragColor=vec4(col,uOpacity); }`
  });
}

async function terrain(segX, avecTexture) {
  const dn = await donnees;
  const g = new THREE.PlaneGeometry(W, D, segX, Math.round(segX * D / W)); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const [u, v] = versUV(p.getX(i), p.getZ(i)); p.setY(i, dn.hauteur(u, v) * EXAG); }
  g.computeVertexNormals();
  const tex = new THREE.Texture(dn.imgP); tex.needsUpdate = true; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return { g, mat: materiauTerrain(tex, dn.meta.max), dn };
}
const hauteurMonde = (dn, x, z) => { const [u, v] = versUV(x, z); return dn.hauteur(u, v) * EXAG; };

// ------------------------------------------------------------ drone (modèle procédural)
function drone(echelle = 1) {
  const g = new THREE.Group(), noir = new THREE.MeshStandardMaterial({ color: 0x1c2333, roughness: .5, metalness: .3 }), gris = new THREE.MeshStandardMaterial({ color: 0xdfe4ee, roughness: .45, metalness: .2 }), rose = new THREE.MeshStandardMaterial({ color: 0xc92a80, emissive: 0xc92a80, emissiveIntensity: .8 });
  const corps = new THREE.Mesh(new THREE.BoxGeometry(2.2, .7, 3.2), gris); g.add(corps);
  const dessus = new THREE.Mesh(new THREE.BoxGeometry(1.6, .35, 2.2), noir); dessus.position.y = .5; g.add(dessus);
  const helices = [];
  [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([sx, sz]) => {
    const bras = new THREE.Mesh(new THREE.BoxGeometry(.35, .25, 3.4), noir); bras.position.set(sx * 1.6, .1, sz * 1.6); bras.rotation.y = sx * sz * Math.PI / 4; g.add(bras);
    const mot = new THREE.Mesh(new THREE.CylinderGeometry(.35, .35, .5, 12), noir); mot.position.set(sx * 2.8, .3, sz * 2.8); g.add(mot);
    const h = new THREE.Mesh(new THREE.BoxGeometry(3.4, .04, .32), new THREE.MeshStandardMaterial({ color: 0x2b3245, transparent: true, opacity: .85 })); h.position.set(sx * 2.8, .6, sz * 2.8); g.add(h); helices.push(h);
    const led = new THREE.Mesh(new THREE.SphereGeometry(.14, 8, 8), sz > 0 ? rose : new THREE.MeshBasicMaterial({ color: 0x7dffb0 })); led.position.set(sx * 2.8, -.05, sz * 2.8); g.add(led);
  });
  const cam = new THREE.Mesh(new THREE.SphereGeometry(.45, 16, 12), noir); cam.position.set(0, -.55, 1); g.add(cam);
  const pieds = new THREE.Mesh(new THREE.BoxGeometry(2.6, .12, .12), noir); pieds.position.set(0, -.75, -.8); g.add(pieds);
  const pieds2 = pieds.clone(); pieds2.position.z = .8; g.add(pieds2);
  g.scale.setScalar(echelle); g.userData.helices = helices;
  return g;
}

function quandProche(id, f) { const el = $(id); if (!el) return; const io = new IntersectionObserver(e => { if (e[0].isIntersecting) { io.disconnect(); f(); } }, { rootMargin: '900px 0px' }); io.observe(el); }
function renduVisible(el, cb) { let vis = true; new IntersectionObserver(e => { vis = e[0].isIntersecting; cb && cb(vis); }, { rootMargin: '120px' }).observe(el); return () => vis; }
function moteur(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance' });
  r.setPixelRatio(DPR); r.outputColorSpace = THREE.SRGBColorSpace; return r;
}
function ajuster(r, cam, el) { const w = el.clientWidth, h = el.clientHeight; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }

// ------------------------------------------------------------ 1. HÉROS : le drone survole le terrain réel
async function herosGL() {
  const canvas = $('heroCanvas'), sec = $('accueil'), r = moteur(canvas);
  const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0x0b1430, 140, 330);
  const cam = new THREE.PerspectiveCamera(42, 1, .5, 800);
  scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x1a2340, 1.1)); const sol = new THREE.DirectionalLight(0xffffff, 1.6); sol.position.set(-60, 120, 80); scene.add(sol);
  const t = await terrain(MOBILE ? 100 : 160);
  const mesh = new THREE.Mesh(t.g, t.mat); scene.add(mesh);
  t.mat.uniforms.uScanK.value = 1; t.mat.uniforms.uScanR.value = 16;
  // grille cartographique sous le terrain
  const grille = new THREE.GridHelper(600, 60, 0x31467f, 0x1b2a57); grille.position.y = -6; scene.add(grille);
  const dr = drone(2.4); scene.add(dr);
  // trajectoire en lignes parallèles (plan de vol)
  const pts = []; const lignes = MOBILE ? 4 : 5;
  for (let k = 0; k < lignes; k++) { const z = -55 + k * 110 / (lignes - 1), sens = k % 2 ? -1 : 1; pts.push(new THREE.Vector3(-85 * sens, 0, z), new THREE.Vector3(85 * sens, 0, z)); }
  const courbe = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', .2);
  // emprises des clichés
  const empreintes = new THREE.Group(); scene.add(empreintes);
  const geoEmp = new THREE.EdgesGeometry(new THREE.PlaneGeometry(18, 13).rotateX(-Math.PI / 2));
  let dernier = 0, nb = 0;
  // parallaxe souris
  const souris = { x: 0, y: 0 }; addEventListener('pointermove', e => { souris.x = e.clientX / innerWidth - .5; souris.y = e.clientY / innerHeight - .5; });
  const vis = renduVisible(sec);
  const resize = () => ajuster(r, cam, sec); addEventListener('resize', resize); resize();
  const horloge = new THREE.Clock(); let u = 0;
  // défilement : le terrain bascule et s'éloigne
  let sortie = 0; ScrollTrigger.create({ trigger: sec, start: 'top top', end: 'bottom top', scrub: true, onUpdate: s => sortie = s.progress });
  let saut = 0;
  r.setAnimationLoop(() => {
    if (!vis() || document.hidden) return;
    if (MOBILE && (saut ^= 1)) return;
    const dt = Math.min(horloge.getDelta(), .05), tt = horloge.elapsedTime;
    u = (u + dt * (REDUIT ? .004 : .012)) % 1;
    const p = courbe.getPointAt(u), q = courbe.getPointAt((u + .004) % 1);
    const sol0 = hauteurMonde(t.dn, p.x, p.z); p.y = Math.max(sol0, 2) + 26;
    dr.position.lerp(p, .2); dr.lookAt(q.x, p.y, q.z); dr.rotateY(Math.PI); dr.rotation.z += Math.sin(tt * 2) * .03;
    dr.userData.helices.forEach((h, i) => h.rotation.y += (i % 2 ? .9 : -.9));
    t.mat.uniforms.uScanP.value.set(dr.position.x, dr.position.z);
    if (tt - dernier > 1.1) { dernier = tt; nb++; $('hudPh').textContent = nb;
      const e = new THREE.LineSegments(geoEmp, new THREE.LineBasicMaterial({ color: 0xff6fb6, transparent: true, opacity: .9 }));
      e.position.set(dr.position.x, sol0 + .6, dr.position.z); e.rotation.y = Math.atan2(q.x - p.x, q.z - p.z); e.userData.n = tt; empreintes.add(e); }
    empreintes.children.slice().forEach(e => { const a = tt - e.userData.n; e.material.opacity = Math.max(0, .9 - a / 5); if (a > 5) { empreintes.remove(e); e.material.dispose(); } });
    $('hudAlt').textContent = Math.round(120 + Math.sin(tt * .7) * 2);
    const ang = -.55 + souris.x * .18 + sortie * .4, dist = 175 + sortie * 60;
    cam.position.set(Math.sin(ang) * dist + 40, 95 + souris.y * -10 + sortie * 50, Math.cos(ang) * dist);
    cam.lookAt(MOBILE ? 0 : 35, 0, 0);
    r.render(scene, cam);
  });
}
(async () => { if (!WEBGL) return repliAccueil(); try { await herosGL(); } catch (e) { console.warn(e); repliAccueil(); } })();

// intro du héros : rideau, titre mot à mot, texte, boutons
(function intro() {
  const h = $('heroTitle'), mots = [];
  h.childNodes.forEach(n => { if (n.nodeType === 3) n.textContent.split(/\s+/).filter(Boolean).forEach(m => mots.push([m, false])); else n.textContent.split(/\s+/).filter(Boolean).forEach(m => mots.push([m, true])); });
  h.innerHTML = mots.map(([m, em]) => '<span class="ax-w"><span>' + (em ? '<em>' + m + '</em>' : m) + '</span></span>').join(' ');
  gsap.set('#axCurtain', { scaleY: 0 });
  const tl = gsap.timeline();
  tl.to('#heroTitle .ax-w>span', { y: 0, duration: .7, ease: 'power3.out', stagger: .05 })
    .to('#heroLead', { opacity: 1, y: 0, duration: .5, ease: 'power2.out' }, '-=.45')
    .to('#heroCtas', { opacity: 1, duration: .5 }, '-=.35')
    .from('.ax-hud', { opacity: 0, x: 20, duration: .8 }, '-=.6');
  gsap.set('#heroLead', { y: 20 });
})();

// ------------------------------------------------------------ 2. SCROLLYTELLING : photo → nuage de points → MNT → plan
async function recitGL() {
  const canvas = $('storyCanvas'), stage = $('stage'), r = moteur(canvas);
  const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0x0b1430, 180, 420);
  const cam = new THREE.PerspectiveCamera(40, 1, .5, 900);
  scene.add(new THREE.HemisphereLight(0xe6eeff, 0x26304d, 1.2)); const sol = new THREE.DirectionalLight(0xffffff, 1.5); sol.position.set(-80, 140, 60); scene.add(sol);
  const t = await terrain(MOBILE ? 100 : 170), dn = t.dn;
  const mesh = new THREE.Mesh(t.g, t.mat); scene.add(mesh);
  const fil = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.PlaneGeometry(W, D, 80, 60).rotateX(-Math.PI / 2)), new THREE.LineBasicMaterial({ color: 0x9fb4ff, transparent: true, opacity: 0 }));
  { const p = fil.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, hauteurMonde(dn, p.getX(i), p.getZ(i)) + .15); }
  scene.add(fil);
  // nuage de points coloré par la photo
  const N = MOBILE ? 16000 : 40000, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), rnd = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const u = Math.random(), v = Math.random(), [x, z] = versMonde(u, v), c = dn.couleur(u, v);
    pos[i * 3] = x; pos[i * 3 + 1] = dn.hauteur(u, v) * EXAG + .2; pos[i * 3 + 2] = z;
    col.set(c, i * 3); rnd[i * 3] = Math.random() * 2 - 1; rnd[i * 3 + 1] = Math.random(); rnd[i * 3 + 2] = Math.random() * 2 - 1;
  }
  const gp = new THREE.BufferGeometry(); gp.setAttribute('position', new THREE.BufferAttribute(pos, 3)); gp.setAttribute('aCol', new THREE.BufferAttribute(col, 3)); gp.setAttribute('aRand', new THREE.BufferAttribute(rnd, 3));
  const pm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uOpacity: { value: 0 }, uSize: { value: MOBILE ? 2.6 : 2.3 }, uPR: { value: DPR }, uTime: { value: 0 } },
    vertexShader: `attribute vec3 aCol; attribute vec3 aRand; uniform float uT,uSize,uPR,uTime; varying vec3 vC;
      void main(){ vec3 p=position+aRand*(1.-uT)*vec3(70.,90.,55.); p.y+=sin(uTime*1.4+aRand.x*30.)*.12*uT;
        vec4 mv=modelViewMatrix*vec4(p,1.); gl_PointSize=uSize*uPR*(160./-mv.z); gl_Position=projectionMatrix*mv; vC=aCol; }`,
    fragmentShader: `uniform float uOpacity; varying vec3 vC; void main(){ vec2 c=gl_PointCoord-.5; if(dot(c,c)>.25) discard; gl_FragColor=vec4(vC*1.1,uOpacity); }` });
  const nuage = new THREE.Points(gp, pm); scene.add(nuage);
  // trait de côte (isoligne 0 m) et emprise du stock de sable (isoligne haute)
  const gCote = isolignes(dn.H, dn.gw, dn.gh, .15), seuilStock = dn.meta.max * .62, mStock = masqueStock(dn, seuilStock), gStock = isolignes(mStock, dn.gw, dn.gh, .5);
  const ligne3D = (segs, couleur, dh) => {
    const a = new Float32Array(segs.length * 6);
    segs.forEach((s, i) => s.forEach((q, j) => { const u = q[0] / (dn.gw - 1), v = q[1] / (dn.gh - 1), [x, z] = versMonde(u, v); a.set([x, dn.hauteur(u, v) * EXAG + dh, z], i * 6 + j * 3); }));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: couleur, transparent: true, opacity: 0 }));
  };
  const cote = ligne3D(gCote, 0x1f5fd1, .4), stock = ligne3D(gStock, 0xc92a80, .6); scene.add(cote, stock);
  // volume du stock au-dessus du seuil (estimation de démonstration)
  let vol = 0, cx = 0, cz = 0, n = 0; const cell = (W / (dn.gw - 1)) * (D / (dn.gh - 1));
  for (let y = 0; y < dn.gh; y++) for (let x = 0; x < dn.gw; x++) { const h = dn.H[y * dn.gw + x]; if (mStock[y * dn.gw + x] > .5) { vol += (h - seuilStock) * cell; const [wx, wz] = versMonde(x / (dn.gw - 1), y / (dn.gh - 1)); cx += wx; cz += wz; n++; } }
  cx /= n || 1; cz /= n || 1;
  const etiquette = document.createElement('div');
  etiquette.style.cssText = 'position:absolute;z-index:3;transform:translate(-50%,-120%);background:#fff;color:#1f3266;font:700 13px Inter;padding:8px 12px;border-radius:10px;box-shadow:0 10px 30px #0006;white-space:nowrap;opacity:0;pointer-events:none';
  etiquette.innerHTML = 'Stock de sable · <span style="color:#c92a80">≈ ' + Math.round(vol / 10) * 10 + ' m³</span><br><span style="font-weight:500;color:#5b6670;font-size:11px">cubature calculée sur le MNT (démonstration)</span>';
  stage.appendChild(etiquette);
  const dr = drone(1.4); scene.add(dr);
  const vis = renduVisible(stage);
  const resize = () => ajuster(r, cam, stage); addEventListener('resize', resize); resize();
  let P = 0; const etapes = document.querySelectorAll('#stage .ax-step'), prog = document.querySelectorAll('#prog div');
  const lisse = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  ScrollTrigger.create({ trigger: stage, start: () => 'top ' + hauteurEntete() + 'px', end: () => '+=' + innerHeight * (MOBILE ? 3.2 : 4), pin: true, scrub: true, anticipatePin: 1,
    onToggle: s => stage.classList.toggle('ax-actif', s.isActive),
    onUpdate: s => { P = s.progress; const k = Math.min(3, Math.floor(P * 4 + .05));
      etapes.forEach((e, i) => e.classList.toggle('on', i === k)); prog.forEach((e, i) => e.classList.toggle('on', i === k)); } });
  ScrollTrigger.refresh(); // les sections suivantes se recalent après l'épinglage
  const horloge = new THREE.Clock(), U = t.mat.uniforms, cible = new THREE.Vector3(), v3 = new THREE.Vector3();
  r.setAnimationLoop(() => {
    if (!vis()) return;
    const tt = horloge.getElapsedTime(); pm.uniforms.uTime.value = tt;
    // étape 1 → 2 : la photo disparaît, les points se rassemblent
    const photo = 1 - lisse(.2, .3, P), pts = lisse(.2, .3, P) * (1 - lisse(.5, .6, P)), rassemble = lisse(.2, .34, P);
    const mnt = lisse(.5, .62, P), plan = lisse(.75, .88, P);
    U.uPhoto.value = photo; U.uHypso.value = 1; U.uPaper.value = plan * .85; U.uContour.value = lisse(.72, .84, P);
    U.uOpacity.value = Math.max(photo, mnt); mesh.visible = U.uOpacity.value > .01;
    U.uScanK.value = (1 - lisse(.12, .22, P)) * .9; U.uScanR.value = 14;
    pm.uniforms.uOpacity.value = pts; pm.uniforms.uT.value = rassemble; nuage.visible = pts > .01;
    fil.material.opacity = lisse(.55, .65, P) * (1 - lisse(.72, .82, P)) * .55;
    cote.material.opacity = lisse(.8, .88, P); stock.material.opacity = lisse(.84, .92, P);
    // drone : vol pendant l'acquisition puis départ
    const dp = (tt * .05) % 1, dx = -80 + 160 * dp, dz = -40 + 25 * Math.sin(tt * .3), dh = hauteurMonde(dn, dx, dz);
    dr.position.set(dx, Math.max(dh, 2) + 24 + lisse(.15, .3, P) * 80, dz); dr.rotation.y = -Math.PI / 2; dr.visible = P < .3;
    dr.userData.helices.forEach((h, i) => h.rotation.y += (i % 2 ? .9 : -.9));
    U.uScanP.value.set(dx, dz);
    // caméra en orbite lente
    const ang = -.75 + P * 1.5, dist = (MOBILE ? 215 : 170) - P * 25, haut = 105 - P * 30 + plan * 40;
    cible.set(MOBILE ? 10 : 25 - plan * 5, 0, 0);
    cam.position.set(cible.x + Math.sin(ang) * dist, haut, Math.cos(ang) * dist); cam.lookAt(cible);
    r.render(scene, cam);
    // étiquette du volume
    v3.set(cx, seuilStock * EXAG + 6, cz).project(cam);
    etiquette.style.left = (v3.x * .5 + .5) * stage.clientWidth + 'px'; etiquette.style.top = (-v3.y * .5 + .5) * stage.clientHeight + 'px';
    etiquette.style.opacity = lisse(.88, .95, P);
  });
}
quandProche('stage', async () => { if (!WEBGL) return repliRecit(); try { await recitGL(); } catch (e) { console.warn(e); repliRecit(); } });

// ------------------------------------------------------------ 3. compteurs, titres, révélations, micro-interactions
document.querySelectorAll('[data-count]').forEach(el => {
  const o = { v: 0 }, fin = +el.dataset.count, suf = el.dataset.suffix || '';
  el.textContent = '0' + suf;
  ScrollTrigger.create({ trigger: el, start: 'top 85%', once: true, onEnter: () => gsap.to(o, { v: fin, duration: 2, ease: 'power3.out', onUpdate: () => el.textContent = Math.round(o.v) + suf }) });
});
gsap.from('.ax-stat', { y: 40, opacity: 0, stagger: .12, duration: .8, scrollTrigger: { trigger: '.ax-stats', start: 'top 80%' } });
// titres de section dévoilés mot par mot
document.querySelectorAll('section h2').forEach(h => {
  if (h.closest('.ax-story') || h.children.length) return;
  h.innerHTML = h.textContent.trim().split(/\s+/).map(m => '<span class="ax-line"><span>' + m + '</span></span>').join(' ');
  gsap.from(h.querySelectorAll('.ax-line>span'), { yPercent: 110, duration: .9, ease: 'power4.out', stagger: .05, scrollTrigger: { trigger: h, start: 'top 88%' } });
});
// éléments qui apparaissent au défilement
const groupes = [['#services [style*="grid-template-columns"] > div', 50], ['#deroulement li', 40], ['#expertise .xp-card', 40], ['#realisations > div', 40], ['#materiel [style*="grid-template-columns"] > div', 40], ['.ax-eqgrid', 40], ['#faq details', 20]];
groupes.forEach(([sel, y]) => { const els = document.querySelectorAll(sel); if (!els.length) return;
  gsap.set(els, { opacity: 0 });
  ScrollTrigger.batch(els, { start: 'top 90%', once: true, onEnter: b => gsap.fromTo(b, { y, opacity: 0 }, { y: 0, opacity: 1, duration: .8, ease: 'power3.out', stagger: .08, overwrite: true }) }); });
// images du matériel dévoilées derrière un masque
document.querySelectorAll('#materiel img').forEach((img, i) => {
  gsap.fromTo(img, { clipPath: 'inset(100% 0 0 0)', scale: 1.2 }, { clipPath: 'inset(0% 0 0 0)', scale: 1, duration: 1.2, ease: 'power4.inOut', delay: (i % 5) * .1, scrollTrigger: { trigger: img, start: 'top 90%' } });
});
// parallaxe de la photo de fond de la bande « Matériel »
gsap.fromTo('.materiel-band', { backgroundPosition: 'center 20%' }, { backgroundPosition: 'center 60%', ease: 'none', scrollTrigger: { trigger: '.materiel-band', scrub: true } });
// micro-interactions : boutons magnétiques avec reflet, cartes légèrement inclinées
document.querySelectorAll('.ax-btn').forEach(b => {
  b.addEventListener('pointermove', e => { const r = b.getBoundingClientRect(); b.style.setProperty('--x', e.clientX - r.left + 'px'); b.style.setProperty('--y', e.clientY - r.top + 'px');
    if (b.classList.contains('mag') && !MOBILE) gsap.to(b, { x: (e.clientX - r.left - r.width / 2) * .25, y: (e.clientY - r.top - r.height / 2) * .35, duration: .3 }); });
  b.addEventListener('pointerleave', () => gsap.to(b, { x: 0, y: 0, duration: .6, ease: 'elastic.out(1,.5)' }));
});
if (!MOBILE) document.querySelectorAll('#services [style*="grid-template-columns"] > div, #expertise .xp-card').forEach(c => {
  c.addEventListener('pointermove', e => { const b = c.getBoundingClientRect(), x = (e.clientX - b.left) / b.width - .5, y = (e.clientY - b.top) / b.height - .5; gsap.to(c, { rotateY: x * 6, rotateX: -y * 6, duration: .4, transformPerspective: 900 }); });
  c.addEventListener('pointerleave', () => gsap.to(c, { rotateY: 0, rotateX: 0, duration: .6, ease: 'elastic.out(1,.6)' }));
});
// transition vers les autres pages du site (espace interne, OGECI…)
document.querySelectorAll('a[href^="controle/"], a[href^="/controle"], a[href^="ogeci"], a[href^="/ogeci"]').forEach(a => a.addEventListener('click', e => {
  if (e.ctrlKey || e.metaKey || a.target === '_blank') return;
  e.preventDefault(); const href = a.href;
  gsap.fromTo('#axCurtain', { scaleY: 0, transformOrigin: 'bottom' }, { scaleY: 1, duration: .6, ease: 'power4.inOut', onComplete: () => location.href = href });
}));
addEventListener('pageshow', e => { if (e.persisted) { gsap.set('#axCurtain', { scaleY: 0 }); ScrollTrigger.refresh(); } });
// recalage des déclencheurs quand la mise en page bouge (polices, images, retour arrière, onglet réactivé)
addEventListener('load', () => ScrollTrigger.refresh());
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => ScrollTrigger.refresh());
document.addEventListener('visibilitychange', () => { if (!document.hidden) ScrollTrigger.refresh(); });
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

// ------------------------------------------------------------ 4. comparateur photo aérienne / plan
quandProche('compare', async function comparateur() {
  const box = $('compare'), cP = $('cmpPhoto'), cL = $('cmpPlan'), dn = await donnees;
  const img = await chargerImage(innerWidth > 1300 ? 'assets/anim/aerien.jpg' : 'assets/anim/aerien-1200.jpg');
  let cut = .5; const poser = x => { cut = Math.min(.98, Math.max(.02, x)); box.style.setProperty('--cut', cut * 100 + '%'); };
  let drag = false;
  const deplacer = e => { const b = box.getBoundingClientRect(); poser(((e.touches ? e.touches[0].clientX : e.clientX) - b.left) / b.width); };
  box.addEventListener('pointerdown', e => { drag = true; box.setPointerCapture(e.pointerId); deplacer(e); });
  box.addEventListener('pointermove', e => { if (drag) deplacer(e); });
  box.addEventListener('pointerup', () => drag = false);
  // petite démonstration automatique à l'entrée dans l'écran
  ScrollTrigger.create({ trigger: box, start: 'top 70%', once: true, onEnter: () => { const o = { x: .5 }; gsap.timeline().to(o, { x: .2, duration: 1, ease: 'power2.inOut', onUpdate: () => poser(o.x) }).to(o, { x: .8, duration: 1.4, ease: 'power2.inOut', onUpdate: () => poser(o.x) }).to(o, { x: .5, duration: 1, ease: 'power2.inOut', onUpdate: () => poser(o.x) }); } });
  // niveaux d'isolignes calculés une fois
  const niveaux = []; for (let h = 1; h <= Math.floor(dn.meta.max); h++) niveaux.push([h, isolignes(dn.H, dn.gw, dn.gh, h)]);
  const cote = isolignes(dn.H, dn.gw, dn.gh, .15), seuil = dn.meta.max * .62, stock = isolignes(masqueStock(dn, seuil), dn.gw, dn.gh, .5);
  function dessiner() {
    const w = box.clientWidth, h = box.clientHeight;
    [cP, cL].forEach(c => { c.width = w * DPR; c.height = h * DPR; });
    // même cadrage « cover » pour la photo et le plan
    const s = Math.max(w / img.width, h / img.height), ox = (w - img.width * s) / 2, oy = (h - img.height * s) / 2;
    const gx = x => ox + x / (dn.gw - 1) * img.width * s, gy = y => oy + y / (dn.gh - 1) * img.height * s;
    let g = cP.getContext('2d'); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.drawImage(img, ox, oy, img.width * s, img.height * s);
    g = cL.getContext('2d'); g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, w, h);
    // plan d'eau
    const eau = document.createElement('canvas'); eau.width = dn.gw; eau.height = dn.gh; const ge = eau.getContext('2d'), id = ge.createImageData(dn.gw, dn.gh);
    for (let i = 0; i < dn.gw * dn.gh; i++) if (dn.H[i] < .15) { id.data[i * 4] = 214; id.data[i * 4 + 1] = 230; id.data[i * 4 + 2] = 247; id.data[i * 4 + 3] = 255; }
    ge.putImageData(id, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(eau, ox, oy, img.width * s, img.height * s);
    g.save(); g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.strokeStyle = '#b9d2ee'; g.lineWidth = 1;
    for (let k = -h; k < w; k += 14) { g.beginPath(); g.moveTo(k, h); g.lineTo(k + h * .5, 0); g.stroke(); }
    g.restore();
    // re-blanchir la terre par-dessus les hachures
    const terre = document.createElement('canvas'); terre.width = dn.gw; terre.height = dn.gh; const gt = terre.getContext('2d'), it = gt.createImageData(dn.gw, dn.gh);
    for (let i = 0; i < dn.gw * dn.gh; i++) if (dn.H[i] >= .15) { it.data[i * 4] = 251; it.data[i * 4 + 1] = 250; it.data[i * 4 + 2] = 246; it.data[i * 4 + 3] = 255; }
    gt.putImageData(it, 0, 0); g.drawImage(terre, ox, oy, img.width * s, img.height * s);
    const tracer = (segs, coul, ep, tirets) => { g.strokeStyle = coul; g.lineWidth = ep; g.setLineDash(tirets || []); g.beginPath(); segs.forEach(([a, b]) => { g.moveTo(gx(a[0]), gy(a[1])); g.lineTo(gx(b[0]), gy(b[1])); }); g.stroke(); g.setLineDash([]); };
    niveaux.forEach(([hh, segs]) => tracer(segs, hh % 5 ? '#c9a07e' : '#9a5b33', hh % 5 ? .7 : 1.6));
    tracer(cote, '#1f4fa8', 2.4); tracer(stock, '#c92a80', 2, [7, 5]);
    // cotes des courbes maîtresses
    g.font = '600 11px Inter'; g.fillStyle = '#9a5b33';
    niveaux.filter(([hh]) => hh % 5 === 0).forEach(([hh, segs]) => { const s0 = segs[Math.floor(segs.length / 3)]; if (s0) { g.fillStyle = '#fbfaf6'; g.fillRect(gx(s0[0][0]) - 2, gy(s0[0][1]) - 10, 34, 13); g.fillStyle = '#9a5b33'; g.fillText(hh + ',00', gx(s0[0][0]), gy(s0[0][1])); } });
    // quadrillage et habillage
    g.strokeStyle = '#1f326633'; g.lineWidth = 1; for (let x = 60; x < w; x += 120) for (let y = 60; y < h; y += 120) { g.beginPath(); g.moveTo(x - 6, y); g.lineTo(x + 6, y); g.moveTo(x, y - 6); g.lineTo(x, y + 6); g.stroke(); }
    g.fillStyle = '#1f4fa8'; g.font = 'italic 600 15px Inter'; g.fillText('Plan d\u2019eau', w * .12, h * .45);
    g.fillStyle = '#c92a80'; g.font = '700 13px Inter'; g.fillText('Stock de sable', w * .63, h * .32);
    // flèche du nord
    g.save(); g.translate(w - 44, 84); g.fillStyle = '#1f3266'; g.beginPath(); g.moveTo(0, -24); g.lineTo(9, 10); g.lineTo(0, 4); g.lineTo(-9, 10); g.closePath(); g.fill(); g.font = '800 13px Montserrat'; g.textAlign = 'center'; g.fillText('N', 0, -30); g.restore();
    // cartouche
    const cw = Math.min(300, w * .5); g.fillStyle = '#ffffff'; g.strokeStyle = '#1f3266'; g.lineWidth = 1.5; g.fillRect(w - cw - 16, h - 78, cw, 62); g.strokeRect(w - cw - 16, h - 78, cw, 62);
    g.fillStyle = '#1f3266'; g.font = '800 13px Montserrat'; g.textAlign = 'left'; g.fillText('PLAN TOPOGRAPHIQUE', w - cw - 6, h - 58);
    g.font = '500 11px Inter'; g.fillStyle = '#44505b'; g.fillText('Courbes 1 m · maîtresses 5 m · trait de côte', w - cw - 6, h - 41); g.fillText('GéoPrisme Ingénierie · démonstration', w - cw - 6, h - 25);
  }
  dessiner(); let to; addEventListener('resize', () => { clearTimeout(to); to = setTimeout(dessiner, 150); });
});

// ------------------------------------------------------------ 5. instruments en 3D (rotation à 360°)
function instrumentsGL() {
  const canvas = $('eqCanvas'), box = $('viewer'), r = moteur(canvas);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(35, 1, .1, 100); cam.position.set(0, 1.6, 7.5);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x223366, 1.3)); const k = new THREE.DirectionalLight(0xffffff, 2); k.position.set(4, 6, 5); scene.add(k);
  const rim = new THREE.DirectionalLight(0xff6fb6, 1.4); rim.position.set(-5, 2, -4); scene.add(rim);
  const M = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .45, metalness: .15 }, o));
  const jaune = M(0xf2b705), noir = M(0x1d2230), gris = M(0xd7dbe4), rouge = M(0xd7263d), alu = M(0xb8bfcc, { metalness: .7, roughness: .3 });
  const cyl = (r1, r2, h, m, s = 24) => new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, s), m);
  const box3 = (x, y, z, m) => new THREE.Mesh(new THREE.BoxGeometry(x, y, z), m);
  function trepied(g, h, m) { for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3, l = cyl(.05, .035, h, m, 8); l.position.set(Math.cos(a) * .55, h / 2 - .1, Math.sin(a) * .55); l.rotation.set(Math.sin(a) * .28, 0, -Math.cos(a) * .28); g.add(l); } const t = cyl(.3, .3, .1, alu); t.position.y = h - .05; g.add(t); }
  // GNSS : canne + récepteur + carnet
  const gnss = new THREE.Group();
  for (let i = 0; i < 8; i++) { const s = cyl(.035, .035, .3, i % 2 ? rouge : gris, 12); s.position.y = .15 + i * .3; gnss.add(s); }
  const rec = cyl(.42, .45, .28, M(0xeeeeee)); rec.position.y = 2.55; gnss.add(rec);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(.42, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), M(0x2f3548)); dome.position.y = 2.68; dome.scale.y = .45; gnss.add(dome);
  const bague = cyl(.47, .47, .06, jaune); bague.position.y = 2.5; gnss.add(bague);
  const carnet = box3(.36, .6, .07, noir); carnet.position.set(.2, 1.45, .12); carnet.rotation.x = -.4; gnss.add(carnet);
  const ecran = box3(.3, .38, .01, M(0x4fc3f7, { emissive: 0x1a6fa0, emissiveIntensity: .6 })); ecran.position.set(.2, 1.5, .16); ecran.rotation.x = -.4; gnss.add(ecran);
  gnss.position.y = -1.5;
  // station totale sur trépied
  const st = new THREE.Group(); trepied(st, 1.9, M(0xd9a441));
  const emb = cyl(.28, .3, .12, noir); emb.position.y = 1.95; st.add(emb);
  const base = box3(.7, .22, .55, jaune); base.position.y = 2.12; st.add(base);
  [-.27, .27].forEach(x => { const c = box3(.14, .62, .42, jaune); c.position.set(x, 2.52, 0); st.add(c); });
  const lun = cyl(.16, .2, .62, noir); lun.rotation.x = Math.PI / 2; lun.position.y = 2.6; st.add(lun);
  const obj = cyl(.2, .2, .04, M(0x3a7bd5, { metalness: .8 })); obj.rotation.x = Math.PI / 2; obj.position.set(0, 2.6, .32); st.add(obj);
  const clav = box3(.5, .3, .05, noir); clav.position.set(0, 2.15, .3); st.add(clav);
  const ecr2 = box3(.3, .14, .01, M(0x9be7ff, { emissive: 0x2a8fb3, emissiveIntensity: .7 })); ecr2.position.set(0, 2.2, .33); st.add(ecr2);
  st.position.y = -1.6;
  // drone
  const dro = drone(.32); dro.position.y = .3; dro.rotation.x = .25;
  const modeles = { gnss, station: st, drone: dro }; let actuel = gnss; scene.add(gnss);
  document.querySelectorAll('.ax-eqtab').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.ax-eqtab').forEach(x => x.classList.toggle('on', x === b));
    // station totale : la vraie Leica TS06 plus en vidéo
    const vid = $('eqVideo'), hint = box.querySelector('.ax-hint');
    if (b.dataset.m === 'station' && vid) { box.classList.add('video'); vid.play().catch(() => {}); if (hint) hint.textContent = 'Notre Leica TS06 plus, sous tous les angles'; return; }
    box.classList.remove('video'); if (vid) vid.pause(); if (hint) hint.textContent = '↻ Glisser pour faire tourner à 360°';
    const suiv = modeles[b.dataset.m]; if (suiv === actuel) return;
    const ancien = actuel; actuel = suiv;
    gsap.to(ancien.scale, { x: .01, y: .01, z: .01, duration: .35, ease: 'power2.in', onComplete: () => scene.remove(ancien) });
    suiv.scale.setScalar(.01); scene.add(suiv); gsap.to(suiv.scale, { x: suiv === dro ? .32 : 1, y: suiv === dro ? .32 : 1, z: suiv === dro ? .32 : 1, duration: .6, delay: .3, ease: 'back.out(1.6)' });
  }));
  // rotation à la souris avec inertie
  let rot = 0, vit = .006, glisse = false, px = 0;
  box.addEventListener('pointerdown', e => { glisse = true; px = e.clientX; box.setPointerCapture(e.pointerId); });
  box.addEventListener('pointermove', e => { if (!glisse) return; vit = (e.clientX - px) * .01; px = e.clientX; });
  box.addEventListener('pointerup', () => glisse = false);
  const vis = renduVisible(box); const resize = () => ajuster(r, cam, box); addEventListener('resize', resize); resize();
  r.setAnimationLoop(() => {
    if (!vis()) return;
    rot += vit; if (!glisse) vit += (.006 - vit) * .03;
    [gnss, st, dro].forEach(m => m.rotation.y = rot);
    dro.userData.helices.forEach((h, i) => h.rotation.y += (i % 2 ? .6 : -.6));
    dro.position.y = .3 + Math.sin(performance.now() / 600) * .12;
    cam.lookAt(0, .2, 0); r.render(scene, cam);
  });
}
quandProche('viewer', () => { if (!WEBGL) return repliMateriel(); try { instrumentsGL(); } catch (e) { console.warn(e); repliMateriel(); } });


// ------------------------------------------------------------ solutions de secours sans WebGL
function imageRepli(parent, src, avant) { const i = document.createElement('img'); i.className = 'ax-repli'; i.alt = ''; i.decoding = 'async'; i.src = src; parent.insertBefore(i, avant || parent.firstChild); return i; }
function repliAccueil() {
  const sec = $('accueil'); if (!sec || sec.querySelector('.ax-repli')) return;
  $('heroCanvas').style.display = 'none';
  imageRepli(sec, 'assets/anim/repli-accueil.jpg', $('heroCanvas')).classList.add('zoom');
  let n = 0; setInterval(() => { if (!document.hidden) $('hudPh').textContent = ++n; }, 1100);
}
function repliRecit() {
  const stage = $('stage'); if (!stage || stage.querySelector('.ax-repli')) return;
  $('storyCanvas').style.display = 'none';
  const imgs = [1, 2, 3, 4].map(k => { const i = imageRepli(stage, 'assets/anim/repli-etape' + k + '.jpg', $('storyCanvas')); i.style.opacity = k === 1 ? 1 : 0; return i; });
  const etapes = document.querySelectorAll('#stage .ax-step'), prog = document.querySelectorAll('#prog div');
  ScrollTrigger.create({ trigger: stage, start: () => 'top ' + hauteurEntete() + 'px', end: () => '+=' + innerHeight * (MOBILE ? 3.2 : 4), pin: true, scrub: true, anticipatePin: 1,
    onUpdate: s => { const k = Math.min(3, Math.floor(s.progress * 4 + .05));
      etapes.forEach((e, i) => e.classList.toggle('on', i === k)); prog.forEach((e, i) => e.classList.toggle('on', i === k)); imgs.forEach((im, i) => im.style.opacity = i === k ? 1 : 0); } });
  ScrollTrigger.refresh();
}
function repliMateriel() {
  const box = $('viewer'); if (!box || box.querySelector('.ax-repli')) return;
  $('eqCanvas').style.display = 'none';
  const img = imageRepli(box, 'assets/anim/repli-gnss.jpg', $('eqCanvas')), vid = $('eqVideo'), hint = box.querySelector('.ax-hint');
  if (hint) hint.textContent = 'Cliquez sur un instrument';
  document.querySelectorAll('.ax-eqtab').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.ax-eqtab').forEach(x => x.classList.toggle('on', x === b));
    if (b.dataset.m === 'station' && vid) { box.classList.add('video'); img.style.opacity = 0; vid.play().catch(() => {}); return; }
    box.classList.remove('video'); if (vid) vid.pause(); img.style.opacity = 1; img.src = 'assets/anim/repli-' + b.dataset.m + '.jpg';
  }));
}
