/* Dernier lundi : moteur de calcul, sans dépendance.
   Barèmes au 22/12/2026. Sources détaillées dans methode.html.
   À relire : 1er janvier (diviseur, plafond Sécu, Smic), 1er juillet (allocations). */
const BAREME = {
  are: { taux1: 0.404, fixe: 13.18, taux2: 0.57, mini: 32.13, plafondSJR: 0.75, seuilDegressif: 92.57 },
  brutMaxMois: 16020,          // 4 plafonds mensuels de la Sécurité sociale 2026
  seuilCsgJour: 61,            // au-dessous, l'allocation n'est pas soumise à CSG/CRDS
  csgCrds: 0.067 * 0.9825,
  retraiteCompl: 0.03,
  diviseurDiffere: 111.8,
  dureeMaxRC: { moins55: 456, plus55: 624 },
  micro: {
    bnc:   { nom: "Services libéraux (développement, conseil, design…)", taux: 0.256, acre: 0.192, cfp: 0.002, abat: 0.34, tva: 37500, plafond: 83600 },
    bic:   { nom: "Services artisanaux ou commerciaux", taux: 0.212, acre: 0.159, cfp: 0.003, abat: 0.50, tva: 37500, plafond: 83600 },
    vente: { nom: "Vente de marchandises", taux: 0.123, acre: 0.093, cfp: 0.001, abat: 0.71, tva: 85000, plafond: 203100 }
  }
};
const HORIZON = 24;   // mois simulés après le départ
const VOIES = {
  avant:     { nom: "Micro-entreprise créée avant la rupture", rc: true },
  are:       { nom: "Rupture, puis chômage chaque mois", rc: true },
  arce:      { nom: "Rupture, puis chômage en capital", rc: true },
  demission: { nom: "Démission sans chômage", rc: false }
};

const finDeMois = (d, m) => new Date(d.getFullYear(), d.getMonth() + m + 1, 0);
function dernierLundi(fin) {
  const d = new Date(fin); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d;
}

/* Allocation chômage à partir du salaire brut mensuel moyen, primes comprises. */
function allocation(brut) {
  const a = BAREME.are, sjr = Math.min(brut, BAREME.brutMaxMois) * 12 / 365;
  let jour = Math.max(a.taux1 * sjr + a.fixe, a.taux2 * sjr, a.mini);
  jour = Math.min(jour, a.plafondSJR * sjr);
  return { sjr, jour: Math.round(jour * 100) / 100 };
}
/* Net d'une allocation journalière brute, avant impôt sur le revenu. */
function netJour(jour, sjr) {
  let net = jour > BAREME.are.mini ? Math.max(jour - BAREME.retraiteCompl * sjr, BAREME.are.mini) : jour;
  if (jour > BAREME.seuilCsgJour) net -= jour * BAREME.csgCrds;
  return net;
}
function dureeDroits(ancienneteMois, age) {
  const plus55 = age === "plus55";
  if (ancienneteMois < 6) return 0;
  const jours = Math.min(ancienneteMois, plus55 ? 36 : 24) * 30.4375 * 0.75;
  return Math.min(Math.max(Math.round(jours), 182), BAREME.dureeMaxRC[plus55 ? "plus55" : "moins55"]);
}
function indemniteLegale(brut, ancienneteMois) {
  const ans = ancienneteMois / 12;
  return brut * (Math.min(ans, 10) / 4 + Math.max(ans - 10, 0) / 3);
}
function differe(supra, iccpBrut, sjr) {
  return Math.min(Math.floor(supra / BAREME.diviseurDiffere), 150) + Math.min(Math.floor(iccpBrut / sjr), 30) + 7;
}
/* Jours indemnisables d'un mois quand la micro est créée après la rupture. */
function joursIndemnises(jour, sjr, dispo, ca, act) {
  let abat = ca * act.abat;
  if (act === BAREME.micro.bnc) abat = Math.max(abat, 305);
  const rem = Math.max(ca - abat, 0);
  const j = Math.round((jour * dispo - 0.7 * rem) / jour);
  const plafond = Math.floor((sjr * 30.42 - rem) / jour);
  return Math.max(0, Math.min(j, plafond, dispo));
}
/* L'Acre court jusqu'à la fin du 3e trimestre civil suivant celui du début d'activité. */
function finAcre(debut) {
  return new Date(debut.getFullYear(), (Math.floor(debut.getMonth() / 3) + 4) * 3, 0);
}
const chiffre = (e, t) => {      // montée linéaire du chiffre d'affaires, t = 1 au premier mois
  const n = Math.max(e.montee, 1);
  return (t >= n ? e.caCible : e.ca1 + (e.caCible - e.ca1) * (t - 1) / Math.max(n - 1, 1)) * (e.facteur ?? 1);
};

/* Trésorerie mois par mois pour une voie et un départ à la fin du mois m (0 = mois en cours). */
function simuler(e, voie, m, jourJ) {
  const act = BAREME.micro[e.activite], { sjr, jour } = allocation(e.brut), rc = VOIES[voie].rc;
  const duree = rc ? dureeDroits(e.anciennete + m, e.age) : 0;
  const iccp = e.conges * e.brut / 21.67;
  let attente = differe(e.supra, iccp, sjr);
  const debutMicro = voie === "avant" ? finDeMois(jourJ, 0) : new Date(finDeMois(jourJ, m).getTime() + 864e5);
  const acreOk = e.age === "moins26" || voie === "are" || voie === "arce";
  const limiteAcre = finAcre(debutMicro);
  const net = (ca, date) => ca * (1 - (acreOk && duree + (e.age === "moins26") > 0 && date <= limiteAcre ? act.acre : act.taux) - act.cfp);

  let solde = e.epargne;
  const lignes = [{ t: -m, date: jourJ, solde }];
  for (let i = 1; i <= m; i++) {
    const ca = voie === "avant" ? e.caCote * (e.facteur ?? 1) : 0;
    const activite = ca ? net(ca, finDeMois(jourJ, i)) - e.frais : 0;
    solde += e.net - e.depenses + activite;
    lignes.push({ t: i - m, date: finDeMois(jourJ, i), salaire: e.net, ca, activite, aide: 0, solde });
  }
  const depart = (rc ? indemniteLegale(e.brut, e.anciennete + m) + e.supra : 0) + iccp * (e.net / e.brut);
  solde += depart; lignes[lignes.length - 1].solde = solde; lignes[lignes.length - 1].depart = depart;

  const capital = duree * jour * 0.6;
  const capitalNet = capital * (0.97 - (jour > BAREME.seuilCsgJour ? BAREME.csgCrds : 0));
  const moisArce = Math.floor(attente / 30) + 1;
  let reste = voie === "are" ? Math.floor(duree * 0.6) : duree, payes = 0, finAide = null, mini = solde;
  for (let t = 1; t <= HORIZON; t++) {
    const date = finDeMois(jourJ, m + t);
    let ca = chiffre(e, t);
    if (voie === "avant") ca = Math.max(ca, e.caCote * (e.facteur ?? 1));
    let aide = 0;
    if (duree && (voie === "are" || voie === "avant")) {
      const dispo = Math.max(30 - attente, 0); attente = Math.max(attente - 30, 0);
      let j = voie === "are" ? joursIndemnises(jour, sjr, dispo, ca, act) : dispo;
      j = Math.min(j, reste); reste -= j;
      const degressif = e.age !== "plus55" && jour > BAREME.are.seuilDegressif && payes >= 182;
      aide = j * netJour(degressif ? Math.max(jour * 0.7, BAREME.are.seuilDegressif) : jour, sjr);
      payes += j;
      if (reste === 0 && !finAide) finAide = t;
    } else if (duree && voie === "arce" && (t === moisArce || t === moisArce + 6)) aide = capitalNet / 2;
    const activite = net(ca, date) - e.frais;
    solde += aide + activite - e.depenses;
    mini = Math.min(mini, solde);
    lignes.push({ t, date, ca, activite, aide, solde });
  }
  const rouge = lignes.find(l => l.t > 0 && l.solde < 0);
  return { voie, m, lignes, mini, final: solde, duree, jour, sjr, depart, capital, capitalNet, finAide, rouge: rouge ? rouge.t : null };
}

/* Premier mois où la voie est matériellement possible. */
function moisMini(e, voie, jourJ) {
  const d = new Date(jourJ);
  if (voie === "demission") d.setMonth(d.getMonth() + e.preavis);
  else d.setDate(d.getDate() + (voie === "avant" ? 70 : 45));
  let m = 0; while (finDeMois(jourJ, m) < d) m++;
  return m;
}
/* Premier départ qui garde le matelas de sécurité pendant toute la période simulée. */
function premierDepart(e, voie, jourJ, max = 36) {
  const seuil = e.matelas * e.depenses;
  for (let m = moisMini(e, voie, jourJ); m <= max; m++) {
    const s = simuler(e, voie, m, jourJ);
    if (s.mini >= seuil) return s;
  }
  return null;
}
const caPourRemplacer = e => (e.net + e.frais) / (1 - BAREME.micro[e.activite].taux - BAREME.micro[e.activite].cfp);

if (typeof module !== "undefined") module.exports = { BAREME, HORIZON, VOIES, allocation, netJour, dureeDroits, indemniteLegale, differe, joursIndemnises, finAcre, simuler, moisMini, premierDepart, dernierLundi, finDeMois, caPourRemplacer };
