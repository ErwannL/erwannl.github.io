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

/* voyage */
const webgl = () => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } };
if (webgl()) demarrer().catch(e => { console.error(e); racine.classList.remove('train', 'pret'); });

async function demarrer() {
  racine.classList.add('train');
  const arrets = JSON.parse($('#arrets').textContent), N = arrets.length, zone = $('#voyage'), canvas = $('canvas'), ligne = $('.ligne'), ol = $('.ligne ol');
  const fiches = $$('.arret').sort((a, b) => a.dataset.k - b.dataset.k);
  arrets.forEach((a, k) => {
    if (!a.media) return;
    const li = document.createElement('li'), l = document.createElement('a'), s = document.createElement('span');
    l.href = '#' + fiches[k].id; l.dataset.k = k; s.textContent = a.nom; l.setAttribute('aria-label', a.nom); l.append(s); li.append(l); ol.append(li);
  });
  const points = $$('.ligne li a'); ol.style.setProperty('--n', points.length);
  const pas = () => (zone.offsetHeight - innerHeight) / (N - 1);
  const aller = k => scrollTo({ top: zone.offsetTop + k * pas(), behavior: 'instant' });
  // les ancres mènent à un point du défilement, pas à un bloc de la page
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]'), c = a && document.getElementById(a.hash.slice(1));
    if (!c || !c.classList.contains('arret')) return;
    e.preventDefault(); history.replaceState(null, '', a.hash); aller(+c.dataset.k);
  });
  const { creerVoyage } = await import('./voyage.js');
  await Promise.race([document.fonts.load('600 88px "Barlow Condensed"'), new Promise(r => setTimeout(r, 1500))]).catch(() => {});
  const v = creerVoyage(canvas, arrets);
  let fige = false, p = null, dernier = -1, largeur = innerWidth, hauteur = innerHeight, debut = performance.now(), arretA = 0, lent = 0, images = 0, avant = 0;
  const bouton = $('#pause');
  bouton.onclick = () => { fige = !fige; bouton.setAttribute('aria-pressed', fige); bouton.textContent = fige ? 'Animer les images' : 'Figer les images'; if (fige) arretA = performance.now(); else debut += performance.now() - arretA; dernier = -1; };
  addEventListener('resize', () => { if (innerWidth === largeur && Math.abs(innerHeight - hauteur) < 130) return; largeur = innerWidth; hauteur = innerHeight; v.taille(); dernier = -1; });
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !fige) v.viser(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1); });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); racine.classList.remove('train', 'pret'); });
  const cible = document.getElementById(location.hash.slice(1));
  if (cible?.classList.contains('arret')) aller(+cible.dataset.k);
  const boucle = t => {
    requestAnimationFrame(boucle);
    const brut = (scrollY - zone.offsetTop) / pas(), but = Math.min(N - 1, Math.max(0, brut)), dehors = scrollY > zone.offsetTop + zone.offsetHeight - 40;
    ligne.classList.toggle('fin', scrollY > zone.offsetTop + zone.offsetHeight - innerHeight * .75);
    if (!racine.classList.contains('train')) return;
    if (p === null || Math.abs(but - p) > 1.6) p = but + Math.sign((p ?? but) - but) * .35; // saut : on n'assiste qu'à l'arrivée
    p += (but - p) * (1 - Math.exp(-Math.min(60, t - avant || 16) / 130)); if (Math.abs(but - p) < .0004) p = but;
    // appareil lent : moins de pixels, ombres fixes
    if (lent >= 0 && ++images > 90 && avant) { lent += t - avant; if (images === 170) { if (lent / 80 > 34) v.alleger(); lent = -1; } }
    avant = t;
    if (dehors || (fige && p === dernier)) return;
    dernier = p;
    const q = v.image(p, (t - debut) / 1000, fige);
    if (!racine.classList.contains('pret')) { racine.classList.add('pret'); setTimeout(v.toutCharger, 1500); }
    const sortie = Math.min(1, Math.max(0, (scrollY - (zone.offsetTop + zone.offsetHeight - innerHeight)) / innerHeight));
    fiches.forEach((f, k) => {
      const d = k - q, o = Math.max(0, 1 - Math.abs(d) * 7) , vu = o > .01;
      f.classList.toggle('vu', vu); f.classList.toggle('actif', o > .6);
      if (vu) { f.style.opacity = o; f.style.transform = `translate3d(${d * 240}px,${-sortie * innerHeight}px,0)`; }
    });
    const ici = Math.round(q);
    ol.style.setProperty('--p', Math.min(1, Math.max(0, (q - 1) / (points.length - 1))));
    points.forEach((a, i) => { a.classList.toggle('passe', i + 1 < ici); i + 1 === ici ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'); });
  };
  requestAnimationFrame(boucle);
  window.__voyage = v;
}
