{
const $ = id => document.getElementById(id);
const DEFAUT = { brut: 2500, net: 1950, depenses: 1400, epargne: 6000, activite: "bnc", ca1: 400, caCible: 2400, montee: 10, caCote: 300, age: "26a54", anciennete: 36, matelas: 2, conges: 10, supra: 0, frais: 50, preavis: 3 };
const CLE = "dernier-lundi", auj = new Date();
const eur = n => Math.round(n).toLocaleString("fr-FR") + " €";
const moisAn = d => d.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
const maj = s => s[0].toUpperCase() + s.slice(1);
const DETAIL = {
  avant: "Chômage entier et chiffre d'affaires s'additionnent, si France Travail reconnaît une «&nbsp;activité conservée&nbsp;».",
  are: "L'allocation baisse quand vous gagnez, et s'arrête à 60 % de vos droits.",
  arce: "60 % de vos droits versés en deux fois, à six mois d'écart.",
  demission: "Aucune aide : l'épargne et l'activité portent tout."
};
let choix = "are", res = {}, points = [], survol = null;

$("activite").innerHTML = Object.entries(BAREME.micro).map(([k, a]) => `<option value="${k}">${a.nom}</option>`).join("");
$("voies").innerHTML = Object.keys(VOIES).map(k => `<label class="voie"><input type="radio" name="voie" id="v-${k}" value="${k}"${k === choix ? " checked" : ""}><span class="puce"></span><span class="n"><b>${VOIES[k].nom}</b><small>${DETAIL[k]}</small></span><span class="c c1"><small>Fin du contrat</small><b id="d-${k}"></b></span><span class="c"><small>Au plus bas</small><b id="m-${k}"></b></span><span class="c"><small>Après deux ans</small><b id="f-${k}"></b></span></label>`).join("");

let sauve = {}; try { sauve = JSON.parse(localStorage.getItem(CLE)) || {}; } catch {}
let netTouche = "net" in sauve;
const remplir = v => { for (const k in DEFAUT) { $(k).value = v[k] ?? DEFAUT[k]; if (!$(k).value) $(k).value = DEFAUT[k]; } };
remplir(sauve);

function lire() {
  const e = {};
  for (const k in DEFAUT) {
    const c = $(k);
    if (c.tagName === "SELECT") { e[k] = c.value; continue; }
    const n = parseFloat(c.value.replace(",", "."));
    e[k] = Math.min(Math.max(Number.isFinite(n) ? n : 0, +c.min), +c.max);
  }
  return e;
}

function calculer() {
  const e = lire();
  res = {};
  for (const v in VOIES) {
    const s = premierDepart(e, v, auj);
    res[v] = { s, vue: s || simuler(e, v, moisMini(e, v, auj), auj) };
    $("d-" + v).textContent = s ? moisAn(finDeMois(auj, s.m)) : "pas d'ici 3 ans";
    $("m-" + v).textContent = s ? eur(s.mini) : "–";
    $("f-" + v).textContent = s ? eur(s.final) : "–";
  }
  feuille(e); stress(e); tableau(); dessiner();
}

function feuille(e) {
  const { s } = res[choix], nom = VOIES[choix].nom.toLowerCase();
  $("num").classList.toggle("mot", !s);
  $("jour").hidden = !s;
  if (s) {
    const fin = finDeMois(auj, s.m), l = dernierLundi(fin);
    $("mois").textContent = maj(moisAn(l)); $("num").textContent = l.getDate();
    $("sous").textContent = `Votre dernier lundi en CDI, si tout se passe comme prévu. Voie choisie : ${nom}.`;
  } else {
    $("mois").textContent = "Avec ces chiffres"; $("num").textContent = "Pas encore";
    $("sous").textContent = `Aucun départ d'ici trois ans ne garde votre réserve de ${eur(e.matelas * e.depenses)}. Voie choisie : ${nom}.`;
  }
  const a = BAREME.micro[e.activite], sorties = [];
  if (e.anciennete < 6) sorties.push("Avec moins de six mois d'ancienneté, le calcul attend que vous ayez six mois de contrat pour compter le chômage. Des emplois plus anciens peuvent changer cela.");
  if (e.caCible * 12 > a.plafond) sorties.push(`Ce rythme dépasse le plafond de la micro-entreprise (${eur(a.plafond)} par an) : ce calcul ne s'applique plus.`);
  else if (e.caCible * 12 > a.tva) sorties.push(`À ce rythme vous passez le seuil de TVA (${eur(a.tva)} par an) : comptez vos encaissements hors taxe.`);
  if (allocation(e.brut).jour > BAREME.are.seuilDegressif && e.age !== "plus55") sorties.push("Votre allocation est assez élevée pour baisser à partir du septième mois. Le calcul en tient compte pour les versements mensuels, pas pour le capital.");
  $("erreur").textContent = sorties.join(" ");
}

function stress(e) {
  const d = s => s ? moisAn(finDeMois(auj, s.m)) : "Pas d'ici 3 ans";
  const moitie = premierDepart({ ...e, facteur: .5 }, choix, auj);
  const base = res[choix].vue, pire = simuler({ ...e, facteur: 0 }, choix, base.m, auj);
  const tient = pire.rouge ? pire.rouge - 1 : null;
  $("stress").innerHTML = [
    [d(moitie), "La fin de contrat possible si vous encaissez moitié moins que prévu. Mieux vaut viser cette date si aucun client n'a encore signé."],
    [tient === null ? "Deux ans et plus" : tient + " mois", `Le temps que vous tenez sans un seul client, en partant fin ${moisAn(finDeMois(auj, base.m))}, réserve comprise.`],
    [eur(caPourRemplacer(e)), "À encaisser chaque mois pour retrouver votre net actuel, une fois l'Acre et le chômage terminés, avant l'impôt sur cette activité."]
  ].map(([n, t]) => `<div><strong>${n}</strong><p>${t}</p></div>`).join("");
}

function tableau() {
  const l = res[choix].vue.lignes.slice(1);
  $("t").innerHTML = "<thead><tr><th>Mois</th><th>Salaire</th><th>Encaissé</th><th>Activité, net</th><th>Chômage, net</th><th>Solde de départ</th><th>Reste</th></tr></thead><tbody>" +
    l.map(x => `<tr${x.t === 1 ? ' class="coupe"' : ""}><td>${x.date.toLocaleDateString("fr-FR", { month: "short", year: "numeric" })}</td><td>${x.salaire ? eur(x.salaire) : "–"}</td><td>${eur(x.ca)}</td><td>${eur(x.activite)}</td><td>${eur(x.aide)}</td><td>${x.depart ? eur(x.depart) : "–"}</td><td${x.solde < 0 ? ' class="neg"' : ""}>${eur(x.solde)}</td></tr>`).join("") + "</tbody>";
}

function dessiner() {
  const svg = $("g"), L = svg.clientWidth, H = svg.clientHeight; if (!L) return;
  const petit = L < 620, x0 = 54, x1 = L - (petit ? 14 : 24), y0 = 26, y1 = H - 34;
  const e = lire(), seuil = e.matelas * e.depenses;
  const autres = Object.keys(VOIES).filter(k => k !== choix), vues = [...autres, choix].map(k => ({ k, l: res[k].vue.lignes }));
  const fin = Math.max(...vues.map(v => v.l.length - 1));
  const tous = vues.flatMap(v => v.l.map(p => p.solde));
  const brutPas = (Math.max(...tous, seuil) - Math.min(...tous, 0)) / 5, p10 = 10 ** Math.floor(Math.log10(brutPas || 1));
  const pas = [1, 2, 5, 10].map(n => n * p10).find(n => n >= brutPas) || p10;
  const haut = Math.ceil(Math.max(...tous, seuil) / pas) * pas, bas = Math.floor(Math.min(...tous, 0) / pas) * pas;
  const X = i => x0 + (x1 - x0) * i / fin, Y = v => y1 - (y1 - y0) * (v - bas) / (haut - bas);
  let h = "";
  for (let v = bas; v <= haut + 1; v += pas) h += `<line x1="${x0}" x2="${x1}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(${v === 0 ? "--ink" : "--trait"})"/><text x="${x0 - 8}" y="${Y(v) + 5}" text-anchor="end">${Math.abs(v) >= 1000 ? (v / 1000).toLocaleString("fr-FR") + " k€" : v + " €"}</text>`;
  const tick = Math.ceil(fin / (petit ? 3 : 7));
  for (let i = 0; i <= fin; i += tick) h += `<text x="${X(i)}" y="${H - 8}" text-anchor="${i ? (X(i) > x1 - 34 ? "end" : "middle") : "start"}">${finDeMois(auj, i).toLocaleDateString("fr-FR", { month: "short", year: "2-digit" })}</text>`;
  if (seuil) h += `<line x1="${x0}" x2="${x1}" y1="${Y(seuil)}" y2="${Y(seuil)}" stroke="var(--doux)" stroke-dasharray="3 5"/>`;
  const trace = l => l.map((p, i) => (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(p.solde).toFixed(1)).join("");
  for (const v of vues) h += `<path d="${trace(v.l)}" fill="none" stroke="${v.k === choix ? "var(--rouge)" : "light-dark(#a3abd0,#5a659f)"}" stroke-width="${v.k === choix ? 3.5 : 1.75}" stroke-linejoin="round"/>`;
  const moi = res[choix].vue, i = moi.m, dr = X(i) > (x0 + x1) / 2;
  h += `<line x1="${X(i)}" x2="${X(i)}" y1="${y0 - 8}" y2="${y1}" stroke="var(--ink)" stroke-dasharray="1 4"/><circle cx="${X(i)}" cy="${Y(moi.lignes[i].solde)}" r="6" fill="var(--rouge)" stroke="var(--bg)" stroke-width="2"/><text class="moi" x="${X(i) + (dr ? -9 : 9)}" y="${y0 - 10}" text-anchor="${dr ? "end" : "start"}">Fin du contrat</text>`;
  h += `<g id="viseur"></g>`;
  svg.innerHTML = h; points = moi.lignes.map((p, n) => ({ x: X(n), y: Y(p.solde), p }));
  $("legende").textContent = `En rouge : ${VOIES[choix].nom.toLowerCase()}. En gris : les trois autres voies, chacune à sa date.` + (seuil ? ` Pointillés : votre réserve de ${eur(seuil)}.` : "") + (res[choix].s ? "" : " Cette voie est tracée avec un départ au plus tôt, qui ne garde pas votre réserve.");
  montrer(null);
}

function montrer(n) {
  survol = n; const b = $("bulle"), v = $("viseur"); if (!v) return;
  b.hidden = n === null; v.innerHTML = ""; if (n === null) return;
  const { x, y, p } = points[n];
  v.innerHTML = `<line x1="${x}" x2="${x}" y1="20" y2="${$("g").clientHeight - 34}" stroke="var(--ink)"/><circle cx="${x}" cy="${y}" r="5" fill="var(--ink)" stroke="var(--bg)" stroke-width="2"/>`;
  b.innerHTML = `<b>${maj(moisAn(p.date))} : ${eur(p.solde)}</b>` + (n ? `<br>${p.salaire ? "Salaire " + eur(p.salaire) + "<br>" : ""}Activité ${eur(p.activite)}<br>Chômage ${eur(p.aide)}${p.depart ? "<br>Solde de départ " + eur(p.depart) : ""}` : "<br>Votre épargne de départ");
  const L = $("g").clientWidth; b.style.left = Math.max(0, Math.min(x + 14 + b.offsetWidth > L ? x - 14 - b.offsetWidth : x + 14, L - b.offsetWidth)) + "px"; b.style.top = "24px";
}
$("g").addEventListener("pointermove", ev => { const x = ev.clientX - $("g").getBoundingClientRect().left; let n = 0; points.forEach((p, i) => { if (Math.abs(p.x - x) < Math.abs(points[n].x - x)) n = i; }); montrer(n); });
$("g").addEventListener("pointerleave", () => montrer(null)); $("g").addEventListener("blur", () => montrer(null));
$("g").addEventListener("keydown", ev => { const d = { ArrowRight: 1, ArrowLeft: -1 }[ev.key]; if (d) { ev.preventDefault(); montrer(Math.min(Math.max((survol ?? -1) + d, 0), points.length - 1)); } });

$("f").addEventListener("submit", ev => ev.preventDefault());
$("f").addEventListener("input", ev => {
  if (ev.target.id === "net") netTouche = true;
  if (ev.target.id === "brut" && !netTouche) $("net").value = Math.round(lire().brut * .078) * 10;
  const v = {}; for (const k in DEFAUT) if (k !== "net" || netTouche) v[k] = $(k).value;
  try { localStorage.setItem(CLE, JSON.stringify(v)); } catch {}
  calculer();
});
$("f").addEventListener("reset", ev => { ev.preventDefault(); netTouche = false; try { localStorage.removeItem(CLE); } catch {} remplir({}); calculer(); });
$("voies").addEventListener("change", ev => { choix = ev.target.value; calculer(); });
$("copier").addEventListener("click", async () => {
  const e = lire(), txt = ["Quand quitter mon CDI ? (estimation, avant impôt)", `Dépenses ${eur(e.depenses)} par mois, épargne ${eur(e.epargne)}, objectif ${eur(e.caCible)} encaissés par mois en ${e.montee} mois.`,
    ...Object.keys(VOIES).map(k => `- ${VOIES[k].nom} : ${res[k].s ? "fin " + moisAn(finDeMois(auj, res[k].s.m)) + ", au plus bas " + eur(res[k].s.mini) : "pas d'ici 3 ans"}`)].join("\n");
  try { await navigator.clipboard.writeText(txt); $("copie").textContent = "Résumé copié."; } catch { $("copie").textContent = "Copie refusée par le navigateur."; }
});
const ro = new ResizeObserver(dessiner); ro.observe($("g"));
calculer();
}
