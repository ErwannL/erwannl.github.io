// Page : tableau des départs, puis voyage en 3D si l'appareil le permet.
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], racine = document.documentElement;

/* tableau */
{
  const rangs = $$('#departs tbody tr'), types = ['Tous', ...new Set(rangs.map(r => r.dataset.t))], zone = $('.filtres'), compte = $('.compte');
  const choisir = t => {
    let n = 0; for (const r of rangs) { r.hidden = t !== 'Tous' && r.dataset.t !== t; if (!r.hidden) n++; }
    for (const b of zone.children) b.setAttribute('aria-pressed', b.textContent === t);
    compte.textContent = n + (n > 1 ? ' projets affichés' : ' projet affiché');
  };
  for (const t of types) { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = () => choisir(t); zone.append(b); }
  choisir('Tous');
}

/* voyage : en gare le train suit le défilement, net et lent ; entre deux gares, le trajet se joue seul */
demarrer().catch(e => { console.error(e); racine.classList.remove('train', 'pret'); });

async function demarrer() {
  const canvas = $('canvas'), ctx = canvas.getContext('2d', { alpha: false }); if (!ctx) return;
  racine.classList.add('train');
  const { noms, gares } = JSON.parse($('#arrets').textContent), N = noms.length, zone = $('#voyage'), cadre = $('.cadre'), ligne = $('.ligne'), ol = $('.ligne ol');
  const fiches = $$('.arret').sort((a, b) => a.dataset.k - b.dataset.k), borne = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), doigt = matchMedia('(pointer:coarse)').matches;
  noms.forEach((nom, k) => {
    if (!nom) return;
    const li = document.createElement('li'), l = document.createElement('a'), s = document.createElement('span');
    l.href = '#' + fiches[k].id; s.textContent = nom; l.setAttribute('aria-label', nom); l.append(s); li.append(l); ol.append(li);
  });
  const points = $$('.ligne li a'); ol.style.setProperty('--n', points.length);

  /* une gare occupe une longueur fixe du défilement : aucune position ne correspond à un trajet */
  const DEBUT = -3.2, FIN = 1.6, dist = k => zone.offsetTop + k * pas(), pas = () => (zone.offsetHeight - cadre.offsetHeight) / N;
  const lire = () => { const q = borne((scrollY - zone.offsetTop) / pas(), 0, N - 1e-4), k = Math.floor(q); return { k, u: q - k }; };
  const aller = (k, u) => scrollTo({ top: dist(k) + u * pas(), behavior: 'instant' }), metres = u => DEBUT + (FIN - DEBUT) * u;
  let direct = false, geste = -1e4;
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]'), c = a && document.getElementById(a.hash.slice(1));
    if (!c || !c.classList.contains('arret')) return;
    e.preventDefault(); history.replaceState(null, '', a.hash); direct = true; aller(+c.dataset.k, +c.dataset.k ? .5 : 0);
  });

  /* images : g = le lieu, net ; r = le train net en gare ; v = le trajet, flou de vitesse compris */
  const lieux = noms.map((_, k) => ({ g: null, r: [], v: [], dg: false, dr: false, dv: false })), file = []; let encours = 0, sale = true;
  const suivre = () => { while (encours < 6 && file.length) { file.sort((a, b) => a.o - b.o); encours++; const t = file.shift(); charger(t).finally(() => { encours--; suivre(); }); } };
  const charger = ({ src, fini }) => { const i = new Image(); i.decoding = 'async'; i.src = src; return i.decode().then(() => { fini(i); sale = true; }, () => {}); };
  const ARR = [...Array(13).keys()], DEP = [...Array(14).keys()].map(i => i + 19);
  const demander = (k, o) => {
    const l = lieux[k]; if (!l) return;
    const t = (o, src, fini) => file.push({ o, k, src, fini });
    if (!l.dg) { l.dg = true; t(o, `g/${k}.webp`, i => l.g = i); }
    if (!l.dv) { l.dv = true; for (const f of [...ARR, ...DEP]) if (f % 2 === 0 || gares[k][5]) t(o + (f % 4 ? f % 2 ? 6 : 4 : 2), `t/${k}/${f}.webp`, i => l.v[f] = i); }
    if (!l.dr) { l.dr = true; const n = gares[k][4]; for (let f = 0; f < n; f++) if (!doigt || f % 2 === 0) t(o + (f % 6 ? f % 2 ? 5 : 3 : 1), `r/${k}/${f}.webp`, i => l.r[f] = i); }
  };
  const vers = k => {
    for (let i = file.length; i--;) if (Math.abs(file[i].k - k) > 1) { const l = lieux[file[i].k]; l.dg = !!l.g; l.dv = l.dr = false; file.splice(i, 1); }
    lieux.forEach((l, j) => { if (Math.abs(j - k) > 1) { l.r = []; l.dr = false; } if (Math.abs(j - k) > 3) { l.v = []; l.dv = false; } });
    demander(k, 0); demander(k + 1, 10); demander(k - 1, 20); suivre();
  };

  let L, H, sx = 0, sy = 0, vx = 0, vy = 0;
  const taille = () => { const r = canvas.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); L = canvas.width = Math.min(2560, Math.round(r.width * d)); H = canvas.height = Math.round(L * r.height / r.width); ctx.imageSmoothingQuality = 'high'; sale = true; };
  const poser = (i, alpha, fx, dec, c) => { // dec : décalage de raccord ; c : place du morceau dans l'image entière
    if (!i || alpha <= 0) return;
    const bas = H > L ? H * (1 - 62 / innerHeight) : H, w = Math.max(L, bas * 16 / 9) * 1.036, h = w * 9 / 16;
    const x = borne((w > L * 1.1 ? L / 2 - fx * w : (L - w) / 2) + sx * L * .008 + dec[0] * w, L - w, 0), y = borne((bas - h) / 2 + sy * H * .008 + dec[1] * h, bas - h, 0);
    ctx.globalAlpha = alpha; c ? ctx.drawImage(i, x + c[0] * w, y + c[1] * h, c[2] * w, c[3] * h) : ctx.drawImage(i, x, y, w, h);
  };
  const vise = (k, x) => noms[k] ? .54 + (x < 0 ? .12 : .05) * Math.min(1, (Math.abs(x) / 47) ** .5714) : .5;
  const proche = (t, f) => { for (let e = 0; e < 40; e++) if (t[f - e] || t[f + e]) return t[f - e] || t[f + e]; };
  const gare = (k, x, alpha) => {
    const l = lieux[k], c = gares[k], fx = vise(k, x), q = x < 0 ? x / DEBUT / 2 : x / FIN / 2, o = x < 0 ? 6 : 8, dec = [c[o] * q, c[o + 1] * q], i = proche(l.r, Math.round((x - DEBUT) / (FIN - DEBUT) * (c[4] - 1)));
    if (!l.g) return poser(proche(l.v, 12), alpha, fx, dec);
    poser(l.g, alpha, fx, dec); poser(i, alpha, fx, dec, c);
  };
  const vitesse = (k, a, sens, alpha) => { // a : 0 en gare, 1 au loin ; sens : -1 avant la gare, 1 après
    const l = lieux[k], c = gares[k], f = Math.round(16 + sens * a * 16), t = [], q = -borne((.8 - a) / .55) / 2, o = sens < 0 ? 6 : 8, dec = [c[o] * q, c[o + 1] * q];
    for (const j of sens < 0 ? ARR : DEP) t[j] = l.v[j];
    const i = proche(t, f); i ? poser(i, alpha, vise(k, sens * 47 * a ** 1.75), dec) : poser(l.g, alpha, .5, dec);
  };

  let lieu, x, trajet = null, voile = null, avant = 0, largeur = innerWidth, hauteur = innerHeight;
  const cible = document.getElementById(location.hash.slice(1));
  if (cible?.classList.contains('arret') && +cible.dataset.k) aller(+cible.dataset.k, .5);
  taille();
  const montrer = (k, actif) => fiches.forEach((f, j) => { const vu = actif && j === k; f.classList.toggle('vu', vu); f.style.setProperty('--x', vu ? '0px' : j < k ? '-50px' : '50px'); });
  const marquer = k => { ol.style.setProperty('--p', borne((k - 1) / (points.length - 1))); points.forEach((a, i) => { a.classList.toggle('passe', i + 1 < k); i + 1 === k ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'); }); };
  const poseA = k => { lieu = k; x = metres(lire().u); vers(k); marquer(k); montrer(k, true); };
  poseA(lire().k);
  addEventListener('resize', () => {
    if (innerWidth === largeur && Math.abs(innerHeight - hauteur) < 130) return;
    const u = (x - DEBUT) / (FIN - DEBUT), dedans = scrollY < zone.offsetTop + zone.offsetHeight - cadre.offsetHeight; largeur = innerWidth; hauteur = innerHeight; taille(); if (dedans) aller(trajet ? trajet.a : lieu, trajet ? .5 : u);
  });
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { vx = 1 - e.clientX / innerWidth * 2; vy = 1 - e.clientY / innerHeight * 2; } });
  const freine = e => { geste = performance.now(); if (trajet?.quai != null && e.cancelable) e.preventDefault(); };
  addEventListener('wheel', e => { if (!e.ctrlKey) freine(e); }, { passive: false }); addEventListener('touchmove', e => { if (e.touches.length < 2) freine(e); }, { passive: false });
  addEventListener('keydown', e => { if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', ' '].includes(e.key) && !e.target.closest('a,button')) freine(e); });

  const partir = (a, t) => {
    const sens = Math.sign(a - lieu), bord = sens > 0 ? FIN : DEBUT, elan = Math.abs(bord - x);
    // à la molette ou au doigt, un trajet mène à la gare voisine et s'y arrête ; la barre de défilement et les liens restent libres
    const tenu = !direct && t - geste < 1200 && Math.abs(a - lieu) === 1; direct = false;
    trajet = { de: lieu, a, sens, t: 0, x0: x, bord, elan: Math.sqrt(elan) * 200, quai: tenu ? sens > 0 ? .3 : .7 : null, attente: 0 };
    if (tenu) { if (doigt) racine.style.overflowY = 'hidden'; aller(a, trajet.quai); }
    montrer(a, false); marquer(a); vers(a);
  };
  const DP = 720, AR = 900, FONDU = 130;
  const rouler = dt => {
    const T = trajet; T.t += dt;
    if (T.quai != null && Math.abs(scrollY - dist(T.a) - T.quai * pas()) > 1) aller(T.a, T.quai);
    let t = T.t;
    if (t < T.elan) { x = T.x0 + (T.bord - T.x0) * (t / T.elan) ** 2; gare(T.de, x, 1); return; }
    t -= T.elan;
    const a0 = T.sens > 0 ? .19 : .24, b0 = T.sens > 0 ? .24 : .19;
    if (t < DP) {
      const a = a0 + (1 - a0) * (t / DP) ** 1.3; vitesse(T.de, a, T.sens, 1);
      if (t < FONDU) gare(T.de, T.bord, 1 - t / FONDU);
    } else {
      const l = lieux[T.a]; // l'arrivée attend ses images, le train reste au loin
      if (!(l.g && l.v.some(Boolean)) && T.attente < 4000) { T.attente += dt; T.t -= dt; vitesse(T.de, 1, T.sens, 1); return; }
      t -= DP; const m = t / FONDU;
      if (t >= AR) { // en gare, net
        lieu = T.a; x = T.sens > 0 ? DEBUT : FIN; voile = { k: lieu, a: b0, sens: -T.sens, o: 1 }; trajet = null; racine.style.overflowY = '';
        gare(lieu, x, 1); vitesse(lieu, b0, -T.sens, 1); return;
      }
      if (m < 1) vitesse(T.de, 1, T.sens, 1);
      vitesse(T.a, b0 + (1 - b0) * (1 - t / AR) ** 1.5, -T.sens, Math.min(1, m));
      if (t > AR * .62) montrer(T.a, true);
    }
  };
  const boucle = t => {
    requestAnimationFrame(boucle);
    const dt = Math.min(60, t - avant || 16), fin = zone.offsetTop + zone.offsetHeight - cadre.offsetHeight, dehors = scrollY > fin + cadre.offsetHeight - 40; avant = t;
    ligne.classList.toggle('fin', scrollY > fin + innerHeight * .25);
    const c = lire();
    if (dehors) { if (trajet || c.k !== lieu) { trajet = null; racine.style.overflowY = ''; poseA(c.k); } direct = false; return; }
    const sortie = borne((scrollY - fin) / innerHeight); fiches[N - 1].style.translate = sortie ? `0 ${-sortie * innerHeight}px` : '';
    const ox = sx, oy = sy; sx += (vx - sx) * .05; sy += (vy - sy) * .05;
    if (!trajet && c.k !== lieu) partir(c.k, t);
    if (trajet && trajet.quai == null && trajet.t < trajet.elan + DP && c.k !== trajet.a && c.k !== trajet.de) { trajet.a = c.k; vers(c.k); marquer(c.k); }
    if (trajet) { rouler(dt); sale = true; }
    else {
      const but = metres(c.u), q = x, pasMax = .0036 * dt; x += borne((but - x) * (1 - Math.exp(-dt / 240)), -pasMax, pasMax); if (Math.abs(but - x) < .004) x = but;
      if (q === x && !sale && !voile && Math.abs(sx - ox) + Math.abs(sy - oy) < 2e-4) return;
      sale = false; gare(lieu, x, 1);
      if (voile) { voile.o -= dt / FONDU; voile.o > 0 ? vitesse(voile.k, voile.a, voile.sens, voile.o) : voile = null; }
    }
    if (!racine.classList.contains('pret') && lieux[lieu].g) racine.classList.add('pret');
    racine.dataset.etat = trajet ? 'trajet' : 'gare';
  };
  requestAnimationFrame(boucle);
}
