// GéoPrisme : coupe animée des réseaux enterrés (canvas 2D, sans WebGL)
(() => {
  const stage = document.getElementById('stageR'), cv = document.getElementById('resCanvas');
  if (!stage || !cv) return;
  const ctx = cv.getContext('2d');
  const etapes = stage.querySelectorAll('.ax-step'), prog = stage.querySelectorAll('.ax-prog div');
  const MOBILE = matchMedia('(max-width:760px)').matches;

  // Réseaux (x : travers de la rue en m, z : profondeur de l'axe en m, r : rayon en m)
  const RES = [
    { nom: 'Électricité BT', court: 'Élec. BT', det: '−0,75 m', x: -5.4, z: -0.75, r: .07, c: '#e5383b' },
    { nom: 'Télécom fibre', court: 'Télécom', det: '−0,60 m', x: -4.5, z: -0.60, r: .08, c: '#2fb36a' },
    { nom: 'Assainissement', court: 'Assain.', det: 'Ø 600 · −2,40 m', x: 0.7, z: -2.40, r: .32, c: '#9a6a3a' },
    { nom: 'Eau potable', court: 'Eau', det: 'DN 200 · −1,10 m', x: 4.4, z: -1.10, r: .13, c: '#3b8cf0' },
    { nom: 'Électricité HTA', court: 'Élec. HTA', det: '−0,95 m', x: 5.5, z: -0.95, r: .08, c: '#e5383b' },
  ];
  const XL = 7, L = 8, ZB = -3.6, YC = 3.2;      // demi-largeur, longueur, fond, ligne de passage du radar
  const KX = .62, KY = .36, ZS = 2.1;               // projection oblique

  let Wd = 0, Hd = 0, s = 30, cx = 0, cy = 0, P = 0, dpr = 1, sol = null, bruit = null, besoin = true;
  const lisse = (a, b, t) => { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); };
  const pr = (x, y, z) => [cx + s * (x + y * KX), cy - s * (z * ZS + y * KY)];

  function taille() {
    const r = stage.getBoundingClientRect(); Wd = r.width; Hd = r.height;
    dpr = Math.min(devicePixelRatio || 1, MOBILE ? 1.5 : 2);
    cv.width = Math.round(Wd * dpr); cv.height = Math.round(Hd * dpr);
    const largeurMonde = 2 * XL + L * KX, hauteurMonde = -ZB * ZS + L * KY + 2.2;
    if (MOBILE) {
      s = Math.min((Wd - 28) / largeurMonde, Hd * .5 / hauteurMonde);
      cx = Wd / 2 - s * (L * KX) / 2; cy = 18 + s * (L * KY + 1.9);
    } else {
      const g = Wd * .42, larg = Wd - g - (Wd > 1100 ? 190 : 60);
      s = Math.min(larg / largeurMonde, (Hd - 150) / (hauteurMonde + 1.6));
      cx = g + (larg - s * largeurMonde) / 2 + s * XL; cy = Hd * .5 - s * (hauteurMonde + 1.6) / 2 + s * (L * KY + 2.0);
    }
    textures(); besoin = true;
  }

  function textures() {
    // latérite rouge d'Abidjan, grain
    const t = document.createElement('canvas'); t.width = t.height = 96; const g = t.getContext('2d');
    g.fillStyle = '#8c3f22'; g.fillRect(0, 0, 96, 96);
    for (let i = 0; i < 520; i++) { g.fillStyle = Math.random() < .5 ? '#a24f2b' : '#6f2f19'; g.globalAlpha = .35 + Math.random() * .4; const r = Math.random() * 1.8 + .4; g.fillRect(Math.random() * 96, Math.random() * 96, r, r); }
    sol = ctx.createPattern(t, 'repeat');
    // fond du radargramme
    const b = document.createElement('canvas'); b.width = 300; b.height = 130; const h = b.getContext('2d');
    h.fillStyle = '#1b1f2a'; h.fillRect(0, 0, 300, 130);
    for (let y = 0; y < 130; y++) { const v = 128 + 70 * Math.sin(y * .9) * Math.exp(-y / 22) + (Math.random() - .5) * 36; h.fillStyle = `rgb(${v | 0},${v | 0},${(v + 6) | 0})`; h.globalAlpha = .55; h.fillRect(0, y, 300, 1); }
    h.globalAlpha = 1; const im = h.getImageData(0, 0, 300, 130), d = im.data;
    for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - .5) * 22; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    h.putImageData(im, 0, 0); bruit = b;
  }

  function poly(pts, fill, stroke, lw) {
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
  }
  const quad = (x0, x1, y0, y1, z) => [pr(x0, y0, z), pr(x1, y0, z), pr(x1, y1, z), pr(x0, y1, z)];

  // ------------------------------------------------------------------ dessin
  function dessiner(t) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, Wd, Hd);
    const radar = lisse(.04, .36, P), ouvre = lisse(.38, .56, P) * (1 - .45 * lisse(.72, .86, P)), marque = lisse(.7, .93, P), plan = lisse(.66, .8, P);
    const cart = -XL + .4 + radar * (2 * XL - .8);
    const detecte = RES.map(r => P > .62 ? 1 : lisse(r.x - .2, r.x + .5, cart) * (radar > 0 ? 1 : 0));
    const opaq = 1 - .8 * ouvre;

    // ombre portée
    ctx.save(); ctx.globalAlpha = .45; ctx.filter = 'blur(18px)';
    poly([pr(-XL, 0, ZB - .3), pr(XL, 0, ZB - .3), pr(XL, L, ZB - .3), pr(-XL, L, ZB - .3)], '#000'); ctx.restore();

    // face droite (x = XL)
    ctx.globalAlpha = opaq;
    poly([pr(XL, 0, 0), pr(XL, L, 0), pr(XL, L, ZB), pr(XL, 0, ZB)], '#5e2814');
    ctx.globalAlpha = opaq * .35; poly([pr(XL, 0, 0), pr(XL, L, 0), pr(XL, L, ZB), pr(XL, 0, ZB)], sol);

    // surface : accotements, trottoirs, chaussée
    ctx.globalAlpha = Math.max(opaq, .22);
    poly(quad(-XL, -6.2, 0, L, 0), '#9b5a33'); poly(quad(6.2, XL, 0, L, 0), '#9b5a33');
    poly(quad(-6.2, -3.6, 0, L, 0), '#b9b4aa'); poly(quad(3.6, 6.2, 0, L, 0), '#b9b4aa');
    poly(quad(-3.6, 3.6, 0, L, 0), '#3a3f48');
    ctx.strokeStyle = '#e8e4da'; ctx.lineWidth = Math.max(1, s * .05);
    [[-3.6], [3.6]].forEach(([x]) => { const a = pr(x, 0, 0), b = pr(x, L, 0); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); });
    ctx.setLineDash([s * .6, s * .5]); ctx.strokeStyle = '#f1f1f1';
    { const a = pr(0, 0, 0), b = pr(0, L, 0); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
    ctx.setLineDash([]);
    // dalles du trottoir
    ctx.strokeStyle = '#00000022'; ctx.lineWidth = 1;
    for (let y = 1; y < L; y += 1) [[-6.2, -3.6], [3.6, 6.2]].forEach(([a, b]) => { const p = pr(a, y, 0), q = pr(b, y, 0); ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); });

    // marquage au sol (étape 3)
    if (marque > 0) {
      ctx.globalAlpha = 1; ctx.lineCap = 'round';
      RES.forEach(r => {
        const a = pr(r.x, 0, 0), b = pr(r.x, L * marque, 0);
        ctx.setLineDash([s * .45, s * .3]); ctx.strokeStyle = r.c; ctx.lineWidth = Math.max(2, s * .11);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      });
      ctx.setLineDash([]); ctx.lineCap = 'butt';
    }

    // face avant : la coupe (y = 0)
    ctx.globalAlpha = 1;
    const couches = [[0, -.45, '#7d7a72'], [-.45, -1.4, '#a2512c'], [-1.4, ZB, '#8a3f20']];
    couches.forEach(([z0, z1, c]) => { poly([pr(-XL, 0, z0), pr(XL, 0, z0), pr(XL, 0, z1), pr(-XL, 0, z1)], c); });
    ctx.globalAlpha = .55; poly([pr(-XL, 0, -.45), pr(XL, 0, -.45), pr(XL, 0, ZB), pr(-XL, 0, ZB)], sol);
    ctx.globalAlpha = 1;
    poly([pr(-3.6, 0, 0), pr(3.6, 0, 0), pr(3.6, 0, -.1), pr(-3.6, 0, -.1)], '#24282f');
    poly([pr(-6.2, 0, 0), pr(-3.6, 0, 0), pr(-3.6, 0, -.08), pr(-6.2, 0, -.08)], '#c9c4b9');
    poly([pr(3.6, 0, 0), pr(6.2, 0, 0), pr(6.2, 0, -.08), pr(3.6, 0, -.08)], '#c9c4b9');
    { const g = ctx.createLinearGradient(0, pr(0, 0, 0)[1], 0, pr(0, 0, ZB)[1]); g.addColorStop(0, '#0000'); g.addColorStop(1, '#0006');
      poly([pr(-XL, 0, 0), pr(XL, 0, 0), pr(XL, 0, ZB), pr(-XL, 0, ZB)], g); }
    // graduation de profondeur
    ctx.fillStyle = '#ffffffb0'; ctx.font = `600 ${Math.max(9, s * .3)}px Inter,sans-serif`; ctx.textAlign = MOBILE ? 'left' : 'right'; ctx.textBaseline = 'middle';
    for (let z = -1; z >= -3; z--) { const p = pr(-XL, 0, z); ctx.fillRect(MOBILE ? p[0] : p[0] - 6, p[1], 6, 1); ctx.fillText('−' + (-z) + ' m', MOBILE ? p[0] + 9 : p[0] - 9, p[1]); }

    // réseaux : corps (vue en transparence) puis sections dans la coupe
    const dir = [s * KX, -s * KY], nd = Math.hypot(dir[0], dir[1]), n = [-dir[1] / nd, dir[0] / nd];
    RES.forEach((r, i) => {
      if (ouvre <= .01) return;
      const a = pr(r.x, 0, r.z), b = pr(r.x, L, r.z), R = r.r * s * ZS * .9 + 1.5;
      ctx.globalAlpha = ouvre;
      const g = ctx.createLinearGradient(a[0] + n[0] * R, a[1] + n[1] * R, a[0] - n[0] * R, a[1] - n[1] * R);
      g.addColorStop(0, r.c); g.addColorStop(.45, '#ffffffcc'); g.addColorStop(.6, r.c); g.addColorStop(1, '#00000099');
      ctx.save(); ctx.shadowColor = r.c; ctx.shadowBlur = 14 * ouvre;
      poly([[a[0] + n[0] * R, a[1] + n[1] * R], [b[0] + n[0] * R, b[1] + n[1] * R], [b[0] - n[0] * R, b[1] - n[1] * R], [a[0] - n[0] * R, a[1] - n[1] * R]], g);
      ctx.restore();
    });
    RES.forEach((r, i) => {
      const d = detecte[i]; if (d <= 0) return;
      const p = pr(r.x, 0, r.z), R = r.r * s * ZS * .9 + 1.5;
      ctx.globalAlpha = d;
      ctx.beginPath(); ctx.arc(p[0], p[1], R + 2.5, 0, 7); ctx.fillStyle = '#0b1430'; ctx.fill();
      ctx.beginPath(); ctx.arc(p[0], p[1], R, 0, 7); ctx.fillStyle = r.c; ctx.fill();
      ctx.beginPath(); ctx.arc(p[0], p[1], R * .55, 0, 7); ctx.fillStyle = '#00000055'; ctx.fill();
      if (d < 1) { ctx.beginPath(); ctx.arc(p[0], p[1], R + 4 + (1 - d) * 26, 0, 7); ctx.strokeStyle = r.c; ctx.lineWidth = 2; ctx.globalAlpha = d * (1 - d) * 3; ctx.stroke(); }
    });
    ctx.globalAlpha = 1;

    // étiquettes sous la coupe
    const eti = lisse(.46, .58, P);
    if (eti > 0) {
      const y0 = pr(0, 0, ZB)[1] + 16, larg = (2 * XL * s) / RES.length, court = larg < 84;
      ctx.globalAlpha = eti; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      RES.forEach((r, i) => {
        const p = pr(r.x, 0, r.z), lx = pr(-XL, 0, 0)[0] + larg * (i + .5);
        ctx.strokeStyle = r.c + 'cc'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(p[0], p[1] + r.r * s * ZS + 3); ctx.lineTo(p[0], y0 - 14); ctx.lineTo(lx, y0 - 4); ctx.stroke();
        ctx.fillStyle = r.c; ctx.beginPath(); ctx.arc(lx, y0 - 4, 3, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = `700 ${court ? 10.5 : 11.5}px Inter,sans-serif`; ctx.fillText(court ? r.court : r.nom, lx, y0 + 3);
        ctx.fillStyle = '#b9c4e6'; ctx.font = `500 ${court ? 10 : 11}px Inter,sans-serif`; ctx.fillText(court ? r.det.split(' · ').pop() : r.det, lx, y0 + (court ? 17 : 20));
      });
      ctx.globalAlpha = 1;
    }

    // radar sur la surface + ondes + repères
    if (radar > 0 && radar < 1 && P < .4) chariot(cart, t);
    RES.forEach((r, i) => { if (detecte[i] > .5 && marque < .3) { const p = pr(r.x, YC, 0); ctx.globalAlpha = (1 - marque / .3); fanion(p, r.c); } });
    ctx.globalAlpha = 1;

    encart(cart, radar, plan, detecte);
  }

  function chariot(x, t) {
    const y = YC;
    for (let k = 0; k < 3; k++) {                       // ondes au sol
      const ph = ((t / 900) + k / 3) % 1, R = .3 + ph * 2.2, c = pr(x, y, 0);
      ctx.beginPath();
      for (let a = 0; a <= 64; a++) { const th = a / 64 * Math.PI * 2, p = pr(x + Math.cos(th) * R, y + Math.sin(th) * R, 0); a ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }
      ctx.strokeStyle = '#ff6fb6'; ctx.globalAlpha = (1 - ph) * .8; ctx.lineWidth = 1.5; ctx.stroke();
    }
    ctx.globalAlpha = 1;
    const b = (x0, x1, y0, y1, z0, z1, top, side, front) => {
      poly([pr(x1, y0, z0), pr(x1, y1, z0), pr(x1, y1, z1), pr(x1, y0, z1)], side);
      poly([pr(x0, y0, z1), pr(x1, y0, z1), pr(x1, y1, z1), pr(x0, y1, z1)], top);
      poly([pr(x0, y0, z0), pr(x1, y0, z0), pr(x1, y0, z1), pr(x0, y0, z1)], front);
    };
    b(x - .4, x + .4, y - .3, y + .3, .08, .38, '#ff8cc6', '#9c1f60', '#c92a80');
    [[-.3, -.3], [.3, -.3]].forEach(([dx]) => { const p = pr(x + dx, y - .3, .08); ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(2, s * .09), 0, 7); ctx.fill(); });
    const h0 = pr(x, y + .3, .38), h1 = pr(x - .2, y + 1.1, 1.4);
    ctx.strokeStyle = '#e6e8f0'; ctx.lineWidth = Math.max(2, s * .07); ctx.beginPath(); ctx.moveTo(h0[0], h0[1]); ctx.lineTo(h1[0], h1[1]); ctx.stroke();
    const e = pr(x - .2, y + 1.1, 1.4); ctx.fillStyle = '#1f3266'; ctx.fillRect(e[0] - s * .25, e[1] - s * .16, s * .5, s * .3);
    ctx.fillStyle = '#7cf'; ctx.fillRect(e[0] - s * .2, e[1] - s * .12, s * .4, s * .2);
  }

  function fanion(p, c) {
    const h = Math.max(14, s * .8);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0], p[1] - h); ctx.stroke();
    ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(p[0], p[1] - h); ctx.lineTo(p[0] + h * .55, p[1] - h * .82); ctx.lineTo(p[0], p[1] - h * .64); ctx.fill();
    ctx.beginPath(); ctx.ellipse(p[0], p[1], 4, 2, 0, 0, 7); ctx.fill();
  }

  // encart : radargramme puis plan des réseaux
  function encart(cart, radar, plan, detecte) {
    const w = MOBILE ? Math.min(190, Wd * .5) : 300, h = MOBILE ? 92 : 150, x0 = MOBILE ? Wd - w - 12 : Wd - w - Math.max(24, (Wd - 1152) / 2), y0 = MOBILE ? Hd * .56 - h - 6 : 28;
    if (radar <= 0) return;
    ctx.save(); ctx.globalAlpha = Math.min(1, radar * 8);
    ctx.fillStyle = '#0b1430e6'; ctx.strokeStyle = '#ffffff2a'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(x0, y0, w, h + 26, 12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff9fd0'; ctx.font = `700 ${MOBILE ? 9.5 : 11}px Inter,sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(plan < .5 ? 'RADARGRAMME' : 'PLAN DES RÉSEAUX', x0 + 12, y0 + 14);
    const ix = x0 + 10, iy = y0 + 26, iw = w - 20, ih = h - 8;
    ctx.save(); ctx.beginPath(); ctx.rect(ix, iy, iw, ih); ctx.clip();
    const X = x => ix + (x + XL) / (2 * XL) * iw;
    if (plan < 1) {                                       // radargramme
      ctx.globalAlpha = 1 - plan;
      ctx.fillStyle = '#141824'; ctx.fillRect(ix, iy, iw, ih);
      const vu = (cart + XL) / (2 * XL);
      ctx.drawImage(bruit, 0, 0, 300 * vu, 130, ix, iy, iw * vu, ih);
      ctx.lineWidth = MOBILE ? 1.4 : 2;
      RES.forEach((r, i) => {
        const prof = (-r.z) / 3.2 * ih * .85 + 6;
        [['#000000aa', 2.5], ['#ffffffdd', 0]].forEach(([c, dy]) => {
          ctx.strokeStyle = c; ctx.beginPath(); let go = false;
          for (let x = r.x - 3; x <= Math.min(cart, r.x + 3); x += .05) {
            const t = Math.sqrt(r.z * r.z + (x - r.x) * (x - r.x) * 1.4) / 3.2 * ih * .85 + 6 + dy;
            go ? ctx.lineTo(X(x), iy + t) : ctx.moveTo(X(x), iy + t); go = true;
          }
          ctx.stroke();
        });
        if (detecte[i] > .6) { ctx.fillStyle = r.c; ctx.beginPath(); ctx.arc(X(r.x), iy + prof, 3.5, 0, 7); ctx.fill(); }
      });
      ctx.fillStyle = '#ff6fb6'; ctx.fillRect(X(cart) - 1, iy, 2, ih);
    }
    if (plan > 0) {                                       // plan
      ctx.globalAlpha = plan;
      ctx.fillStyle = '#f6f3ea'; ctx.fillRect(ix, iy, iw, ih);
      ctx.fillStyle = '#e4e0d4'; ctx.fillRect(X(-6.2), iy, X(-3.6) - X(-6.2), ih); ctx.fillRect(X(3.6), iy, X(6.2) - X(3.6), ih);
      ctx.fillStyle = '#d3d6dc'; ctx.fillRect(X(-3.6), iy, X(3.6) - X(-3.6), ih);
      ctx.strokeStyle = '#8a8f99'; ctx.lineWidth = 1; [-3.6, 3.6].forEach(x => { ctx.beginPath(); ctx.moveTo(X(x), iy); ctx.lineTo(X(x), iy + ih); ctx.stroke(); });
      RES.forEach((r, i) => {
        ctx.strokeStyle = r.c; ctx.lineWidth = r.r > .2 ? 3 : 2; ctx.setLineDash(r.c === '#e5383b' ? [6, 3] : []);
        const yy = iy + ih * Math.min(1, plan * 1.2);
        ctx.beginPath(); ctx.moveTo(X(r.x), iy); ctx.lineTo(X(r.x), yy); ctx.stroke(); ctx.setLineDash([]);
        if (!MOBILE) { ctx.save(); ctx.translate(X(r.x) + 4, iy + ih * (.3 + (i % 2) * .35)); ctx.rotate(-Math.PI / 2); ctx.fillStyle = r.c; ctx.font = '700 8.5px Inter,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText(r.det.split(' · ').pop(), 0, 0); ctx.restore(); }
      });
      ctx.fillStyle = '#1f3266'; ctx.beginPath(); const nx = ix + iw - 14, ny = iy + 8; ctx.moveTo(nx, ny); ctx.lineTo(nx + 5, ny + 13); ctx.lineTo(nx, ny + 10); ctx.lineTo(nx - 5, ny + 13); ctx.fill();
      ctx.fillRect(ix + 8, iy + ih - 8, iw / (2 * XL) * 5, 2); ctx.font = '600 8px Inter,sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillText('5 m', ix + 8, iy + ih - 10);
    }
    ctx.restore(); ctx.restore();
  }

  // ------------------------------------------------------------------ défilement
  function etape(k) { etapes.forEach((e, i) => e.classList.toggle('on', i === k)); prog.forEach((e, i) => e.classList.toggle('on', i === k)); }
  let visible = false, raf = 0;
  function boucle(t) {
    raf = 0; if (!visible) return;
    const anime = P > .04 && P < .38;
    if (besoin || anime) { dessiner(t); besoin = false; }
    if (anime) raf = requestAnimationFrame(boucle);
  }
  const relancer = () => { besoin = true; if (!raf && visible) raf = requestAnimationFrame(boucle); };
  new IntersectionObserver(e => { visible = e[0].isIntersecting; if (visible) relancer(); }, { rootMargin: '200px' }).observe(stage);
  addEventListener('resize', () => { taille(); relancer(); });
  taille();

  const hh = () => (document.getElementById('site-header') || { offsetHeight: 0 }).offsetHeight;
  const brancher = () => {
    if (!window.ScrollTrigger) { P = .95; etape(2); relancer(); return; }
    gsap.registerPlugin(ScrollTrigger);
    ScrollTrigger.create({ trigger: stage, start: () => 'top ' + hh() + 'px', end: () => '+=' + innerHeight * (MOBILE ? 2.4 : 2.8), pin: true, scrub: true, anticipatePin: 1, refreshPriority: -1,
      onUpdate: st => { P = st.progress; etape(P < .37 ? 0 : P < .66 ? 1 : 2); relancer(); } });
    ScrollTrigger.refresh();
  };
  if (document.readyState === 'complete') brancher(); else addEventListener('load', brancher);
})();
