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

/* voyage : images de synthèse rejouées au fil du défilement */
demarrer().catch(e => { console.error(e); racine.classList.remove('train', 'pret'); });

async function demarrer() {
  const canvas = $('canvas'), ctx = canvas.getContext('2d', { alpha: false }); if (!ctx) return;
  racine.classList.add('train');
  const noms = JSON.parse($('#arrets').textContent), N = noms.length, IM = 17, MI = (IM - 1) / 2, zone = $('#voyage'), ligne = $('.ligne'), ol = $('.ligne ol');
  const fiches = $$('.arret').sort((a, b) => a.dataset.k - b.dataset.k), borne = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  noms.forEach((nom, k) => {
    if (!nom) return;
    const li = document.createElement('li'), l = document.createElement('a'), s = document.createElement('span');
    l.href = '#' + fiches[k].id; s.textContent = nom; l.setAttribute('aria-label', nom); l.append(s); li.append(l); ol.append(li);
  });
  const points = $$('.ligne li a'); ol.style.setProperty('--n', points.length);
  const pas = () => (zone.offsetHeight - innerHeight) / (N - 1), aller = k => scrollTo({ top: zone.offsetTop + k * pas(), behavior: 'instant' });
  // les ancres mènent à un point du défilement, pas à un bloc de la page
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]'), c = a && document.getElementById(a.hash.slice(1));
    if (!c || !c.classList.contains('arret')) return;
    e.preventDefault(); history.replaceState(null, '', a.hash); aller(+c.dataset.k);
  });

  /* chargement : la grande image d'abord, puis le mouvement, une image sur quatre avant les autres */
  const lieux = noms.map(() => ({ grande: null, petites: [], demande: false })), file = []; let encours = 0, sale = true;
  const suivre = () => { while (encours < 6 && file.length) { encours++; file.shift()().finally(() => { encours--; suivre(); }); } };
  const charger = (src, fini) => () => { const i = new Image(); i.decoding = 'async'; i.src = src; return i.decode().then(() => { fini(i); sale = true; }, () => {}); };
  const rang = f => (f - MI) % 4 === 0 ? 0 : f % 2 ? 2 : 1, ordre = [...Array(IM).keys()].sort((a, b) => rang(a) - rang(b));
  const vers = k => {
    for (const j of [k, k + 1, k - 1]) {
      const l = lieux[j]; if (!l || l.demande) continue; l.demande = true;
      const t = [charger(`g/${j}.webp`, i => l.grande = i), ...ordre.map(f => charger(`v/${j}/${f}.webp`, i => l.petites[f] = i))];
      j === k ? file.unshift(...t) : file.push(...t);
    }
    lieux.forEach((l, j) => { if (Math.abs(j - k) > 3 && l.petites.length) { l.petites = []; l.demande = false; } });
    suivre();
  };

  let L, H, sx = 0, sy = 0, vx = 0, vy = 0;
  const taille = () => { const r = canvas.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); L = canvas.width = Math.min(2560, Math.round(r.width * d)); H = canvas.height = Math.round(L * r.height / r.width); ctx.imageSmoothingQuality = 'high'; sale = true; };
  const poser = (i, alpha, fx, zoom) => {
    if (!i || alpha <= 0) return;
    const bas = H > L ? H * (1 - 62 / innerHeight) : H, e = Math.max(L / i.naturalWidth, bas / i.naturalHeight) * zoom, w = i.naturalWidth * e, h = i.naturalHeight * e;
    ctx.globalAlpha = alpha; ctx.drawImage(i, borne(L / 2 - fx * w + sx * L * .012, L - w, 0), borne((bas - h) / 2 + sy * H * .012, bas - h, 0), w, h);
  };
  const net = new Float32Array(N); // apparition de la grande image à l'arrêt
  const dessiner = (k, d, alpha, dt) => {
    const l = lieux[k], s = Math.sign(d) * borne((Math.abs(d) - .1) / .4), f = Math.round(MI + s * MI);
    const fx = noms[k] ? .54 + (s < 0 ? .12 : .05) * Math.abs(s) : .5, zoom = 1.026;
    let i = l.petites[f]; for (let e = 1; !i && e < IM; e++) i = l.petites[f - e] || l.petites[f + e];
    const repos = f === MI && l.grande; net[k] = repos ? Math.min(1, net[k] + dt / 220) : 0; if (repos && net[k] < 1) sale = true;
    if (i) { poser(i, alpha, fx, zoom); if (repos) poser(l.grande, alpha * net[k], fx, zoom); } else poser(l.grande, alpha, fx, zoom);
  };
  let p = null, avant = 0, largeur = innerWidth, hauteur = innerHeight, lieu = -1;
  taille();
  addEventListener('resize', () => { if (innerWidth === largeur && Math.abs(innerHeight - hauteur) < 130) return; largeur = innerWidth; hauteur = innerHeight; taille(); });
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { vx = 1 - e.clientX / innerWidth * 2; vy = 1 - e.clientY / innerHeight * 2; } });
  addEventListener('scroll', () => { sale = true; }, { passive: true });
  const cible = document.getElementById(location.hash.slice(1));
  if (cible?.classList.contains('arret')) aller(+cible.dataset.k);
  const boucle = t => {
    requestAnimationFrame(boucle);
    const dt = Math.min(60, t - avant || 16), but = borne((scrollY - zone.offsetTop) / pas(), 0, N - 1), dehors = scrollY > zone.offsetTop + zone.offsetHeight - 40; avant = t;
    ligne.classList.toggle('fin', scrollY > zone.offsetTop + zone.offsetHeight - innerHeight * .75);
    if (p === null) p = but; else if (Math.abs(but - p) > 1.4) p = but + Math.sign(p - but) * .45; // saut : on n'assiste qu'à l'arrivée
    const q = p; p += (but - p) * (1 - Math.exp(-dt / 170)); if (Math.abs(but - p) < .0004) p = but;
    const ox = sx, oy = sy; sx += (vx - sx) * .05; sy += (vy - sy) * .05;
    if (dehors || (q === p && !sale && Math.abs(sx - ox) + Math.abs(sy - oy) < 2e-4)) return;
    sale = false;
    const k = Math.round(p), d = p - k; if (k !== lieu) vers(lieu = k);
    const m = borne((Math.abs(d) - .472) / .028) * .5, v = k + Math.sign(d); // fondu entre deux lieux
    dessiner(k, d, 1, dt); if (m > 0 && lieux[v]) dessiner(v, p - v, m, dt);
    if (!racine.classList.contains('pret') && (lieux[k].grande || lieux[k].petites.length)) racine.classList.add('pret');
    const sortie = borne((scrollY - (zone.offsetTop + zone.offsetHeight - innerHeight)) / innerHeight);
    fiches.forEach((f, j) => {
      const e = j - p, o = borne((.21 - Math.abs(e)) / .09), vu = o > .01;
      f.classList.toggle('vu', vu); f.classList.toggle('actif', o > .6);
      if (vu) { f.style.opacity = o; f.style.transform = `translate3d(${e * 160}px,${-sortie * innerHeight}px,0)`; }
    });
    ol.style.setProperty('--p', borne((p - 1) / (points.length - 1)));
    points.forEach((a, i) => { a.classList.toggle('passe', i + 1 < k); i + 1 === k ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'); });
  };
  requestAnimationFrame(boucle);
}
