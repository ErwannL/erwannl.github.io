// Red Pen's checking engine. Pure functions: no page, no network, no AI.
// Give it the text of a French "devis" (a tradesperson's quote) and it returns the
// facts it read and the findings it can prove, each tied to a line of the quote.

// An amount: two decimals ("1 250,00"), or whole or one-decimal euros followed by € ("35 €").
// A letter just before the first digit means the digit belongs to a word: the 2 of "m2 140,00".
const GROUPED = "(?<![\\d,.]|[A-Za-zÀ-ÿ])(?:\\d{1,3}(?:[ \\u00a0\\u202f.]\\d{3})+|\\d+)";
const DECIMAL = new RegExp(`${GROUPED}(?:[.,]\\d{2}(?!\\d|\\s*%)|(?:[.,]\\d)?(?=\\s*(?:€|euros?\\b)))`, "gi");
const UNIT = "u|un|unités?|pi[eè]ces?|pces?|pcs|h|hrs?|heures?|m2|m²|m3|m³|m\\.?l|m|cm|kg|t|tonnes?|l|litres?|j|jrs?|jours?|journées?|semaines?|mois|ens|ensemble|forfait|forf|ff|fft|ft|lot|sac|rouleaux?|paires?|kits?|sets?|bo[iî]tes?|palettes?|voyages?|passages?|points?";
const REDUCED = new Set([5.5, 10]);
const RATES = new Set([5.5, 10, 20]);
const ISLAND_RATES = new Set([2.1, 8.5]); // Guadeloupe, Martinique, La Réunion
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

export const round = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
export const euros = (n) => `€${n.toLocaleString("en-GB", {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;

/** Read a French amount such as "1 250,00", "1.250,00" or "1250.00". */
export function amount(text) {
  let s = text.replace(/[\s\u00a0\u202f€]/g, "");
  if (/,\d+\.\d{2}$/.test(s)) s = s.replace(/,/g, "");
  else if (/,\d+$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else if (/\.\d{3}$/.test(s) || (s.match(/\./g) || []).length > 1) s = s.replace(/\./g, "");
  return Number(s);
}

/** Luhn check used by SIREN and SIRET numbers. */
export function luhn(digits) {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return sum % 10 === 0;
}

/** Check a company number: 9 digits (SIREN) or 14 (SIRET). */
export function companyNumber(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length !== 9 && digits.length !== 14) return {ok: false, digits, reason: "length"};
  const siren = digits.slice(0, 9);
  // La Poste's branches are the one official exception to the Luhn rule.
  const ok = luhn(siren) && (digits.length === 9 || luhn(digits) || siren === "356000000");
  return {ok, digits, siren, siret: digits.length === 14 ? digits : null, reason: ok ? null : "checksum"};
}

/** IBAN mod-97 check. */
export function ibanCheck(raw) {
  const s = raw.replace(/\s/g, "").toUpperCase();
  const digits = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (c) => c.charCodeAt(0) - 55);
  let rest = 0;
  for (const c of digits) rest = (rest * 10 + Number(c)) % 97;
  return {ok: rest === 1, country: s.slice(0, 2)};
}

const strip = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const near = (a, b) => Math.abs(a - b) <= 0.02;
// What may follow the quantity on a row: numbers, currency, a VAT rate, column bars.
const TAIL = "(?:[\\s\\d.,€%|()\\-−–]|euros?|ht|ttc|h\\.t\\.?|t\\.t\\.c\\.?|/\\s?(?:u|h|m2|m²|ml|m)(?![a-z]))*";
const WITH_UNIT = new RegExp(`(?:^|[\\s|])(\\d+(?:[ \\u00a0\\u202f]\\d{3})*(?:[.,]\\d+)?)\\s*\\|?\\s*(${UNIT})\\.?(?=[\\s|]|$)(${TAIL})$`, "i");
const UNIT_FIRST = new RegExp(`(?:\\s|\\|)(${UNIT})\\.?\\s*\\|?\\s+(\\d+(?:[.,]\\d+)?)(?=[\\s|])(${TAIL})$`, "i");
const BARE = new RegExp(`(?:^|[\\s|])((?:\\d|[-−–]\\s?\\d)${TAIL})$`, "i");

/**
 * Read one priced row: label, quantity, unit, unit price, total.
 * "sure" says whether quantity, price and total were all told apart. Only sure rows can
 * be called wrong: a row Red Pen misreads is Red Pen's mistake, not the builder's.
 */
export function readRow(line) {
  const text = line.replace(/\s*\((?:non |tva |hors |en |option)[^)]*\)\s*$/i, "");
  let quantity = null, unit = "", label = null, tail = "", m;
  if ((m = text.match(WITH_UNIT)) && /\d/.test(m[3])) { quantity = amount(m[1]); unit = m[2]; tail = m[3]; label = text.slice(0, m.index); }
  else if ((m = text.match(UNIT_FIRST)) && /\d/.test(m[3])) { quantity = amount(m[2]); unit = m[1]; tail = m[3]; label = text.slice(0, m.index); }
  else if ((m = text.match(BARE))) { tail = m[1]; label = text.slice(0, m.index); }
  if (label === null) {
    // Words after the last amount, such as a remark: read the row without them.
    const cells = [...text.matchAll(DECIMAL)];
    if (cells.length < 2) return null;
    const end = cells.at(-1).index + cells.at(-1)[0].length;
    return /^\s*(?:€|ht|ttc)?\s*[A-Za-zÀ-ÿ(*]/i.test(text.slice(end)) ? readRow(text.slice(0, end)) : null;
  }
  label = label.replace(/[|\s:]+$/g, "").replace(/^[\s|\-–•*\d.]+(?=[A-Za-zÀ-ÿ])/, "").trim();
  if (!/[A-Za-zÀ-ÿ]{3}/.test(label)) return null;
  const row = {label, quantity, unit: unit.toLowerCase(), price: null, total: null, sure: false};
  const percent = tail.match(/(\d{1,2}(?:[.,]\d{1,2})?)\s*%/);
  if (percent) row.rate = amount(percent[1]);
  const numbers = tail.replace(/\d{1,2}(?:[.,]\d{1,2})?\s*%/g, " | ");
  const cells = [...numbers.matchAll(DECIMAL)];
  let values = cells.map((c) => amount(c[0]) * (/(?:^|\s|\|)[-−–]\s?$/.test(numbers.slice(0, c.index)) ? -1 : 1));

  if (quantity === null && cells.length) {
    const before = numbers.slice(0, cells[0].index).match(/(\d+(?:[.,]\d+)?)[\s|]*$/);
    if (before) quantity = amount(before[1]);
    // "2 1 250,00" can read as 2 x 1,250 or as 21,250: keep the reading that multiplies.
    else if (values.length > 1) {
      const parts = cells[0][0].split(/[ \u00a0\u202f]/);
      for (let i = 1; i < parts.length && quantity === null; i++) {
        const q = Number(parts.slice(0, i).join("")), p = amount(parts.slice(i).join(""));
        if (near(q * p, values.at(-1))) { quantity = q; values[0] = p; }
      }
    }
  }
  if (!values.length) {
    // Whole numbers with no € sign: believed only when they multiply.
    const whole = (numbers.match(/\d+(?:[.,]\d+)?/g) || []).map(amount);
    if (quantity === null && whole.length === 3) quantity = whole.shift();
    if (quantity !== null && whole.length === 2 && near(quantity * whole[0], whole[1])) return {...row, quantity, price: whole[0], total: whole[1], sure: true};
    return whole.length > 1 ? {...row, quantity} : null;
  }
  // The pair that multiplies is the price and the total, whatever other columns say.
  const seek = (q) => {
    for (let t = values.length - 1; t > 0; t--) for (let p = t - 1; p >= 0; p--) {
      if (near(q * values[p], values[t]) || row.rate && near(q * values[p] * (1 - row.rate / 100), values[t])) return {...row, quantity: q, price: values[p], total: values[t], sure: true};
    }
    return null;
  };
  if (quantity !== null) { const hit = seek(quantity); if (hit) return hit; }
  else if (values.length > 2) {
    const q = values[0]; values = values.slice(1);
    const hit = seek(q);
    if (hit) return hit;
    quantity = q;
  }
  row.quantity = quantity;
  const vat = values.length > 2 ? values.findIndex((v, i) => i > 0 && [0, 5.5, 10, 20].includes(v)) : -1;
  if (vat > 0) values.splice(vat, 1);
  row.total = values.at(-1);
  if (values.length > 1) {
    row.price = values.at(-2);
    row.sure = values.length === 2 && quantity !== null;
  } else if (quantity === null || quantity === 1) {
    row.quantity = 1; row.price = row.total; row.sure = true; row.single = true;
  }
  return row;
}

function readDate(line) {
  let m = line.match(/\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})\b/);
  if (m) return iso(+m[3], +m[2], +m[1]);
  m = strip(line).match(new RegExp(`\\b(\\d{1,2})(?:er)?\\s+(${MONTHS.map(strip).join("|")})\\s+(\\d{4})`));
  return m ? iso(+m[3], MONTHS.map(strip).indexOf(m[2]) + 1, +m[1]) : null;
}
function iso(y, m, d) {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
}

/** Read the facts of a quote. Every fact carries the line it was read on. */
export function readQuote(text) {
  const lines = String(text || "").replace(/\r/g, "").replace(/\t/g, " | ").split("\n").map((l) => l.replace(/[ \u00a0\u202f]+$/g, "")).slice(0, 600);
  const plain = lines.map(strip);
  const find = (re, from = 0) => { for (let i = from; i < plain.length; i++) if (re.test(plain[i])) return i; return -1; };
  const q = {lines, items: [], vat: [], facts: {}};
  const F = q.facts;

  const nameLine = find(/\b(sarl|sasu?|eurl|ei|eirl|sa|scop|ets|entreprise|micro-entrepreneur|artisan)\b/);
  const firstLine = plain.findIndex((l) => l.trim() && !/^\s*(devis|page|n°)/.test(l));
  const company = nameLine >= 0 && nameLine < 12 ? nameLine : firstLine;
  if (company >= 0) F.company = {line: company, value: lines[company].split("|")[0].replace(/\s{2,}.*/, "").trim()};

  const clientLine = find(/^\W*(client|destinataire|a l'attention de|maitre d'ouvrage)\b|\b(m\.|mme|mr|monsieur|madame)\s+[a-z]/);
  if (clientLine >= 0) F.client = {line: clientLine};
  const post = plain.findIndex((l, i) => /\b\d{5}\s+[a-z]/.test(l) && (clientLine < 0 || i < clientLine || i <= company + 4) && !/siret|siren/.test(l));
  if (post >= 0) F.address = {line: post, postcode: plain[post].match(/\b(\d{5})\s+[a-z]/)[1]};
  if (clientLine >= 0 && plain.slice(clientLine, clientLine + 4).some((l) => /\b\d{5}\s+[a-z]/.test(l))) F.clientAddress = {line: clientLine};
  const place = find(/lieu (d'execution|d'intervention|des travaux|du chantier)|adresse (du chantier|des travaux|d'intervention)|^\W*chantier\s*:/);
  if (place >= 0) F.place = {line: place};

  for (let i = 0; i < lines.length && !F.number; i++) {
    const m = plain[i].match(/(?:siret|siren|rcs|r\.c\.s)[^\d]{0,30}((?:\d[ .]?){9,14})/);
    if (m) F.number = {line: i, raw: m[1].trim(), ...companyNumber(m[1])};
  }
  for (let i = 0; i < lines.length && !F.date; i++) {
    if (/valable|validite|jusqu/.test(plain[i]) && !/date du devis/.test(plain[i])) continue;
    const d = readDate(lines[i]);
    if (d) F.date = {line: i, value: d};
  }
  const valid = find(/validite|valable|offre valide/);
  if (valid >= 0) {
    const m = plain[valid].match(/(\d+)\s*(h\b|heures?|jours?|mois|semaines?)/);
    const days = m ? Number(m[1]) * ({h: 1 / 24, m: 30, s: 7, j: 1}[m[2][0]] || 1) : null;
    F.validity = {line: valid, days, today: /aujourd'hui|ce jour|immediat/.test(plain[valid])};
  }

  // Money.
  const ends = (p) => /^\W*((sous[- ]?)?total|montant|net\b|prix total|somme|base ht)/.test(p);
  const isTtc = (p) => /\bttc\b|t\.t\.c|toutes taxes/.test(p) && /total|montant|net\b/.test(p) && !/reste|solde|apres|echeance|livraison/.test(p);
  const isHt = (p) => /\bh\.?t\b|hors taxes?/.test(p) && ends(p);
  const isVat = (p) => /^\W*((dont|total|montant|taux|base h\.?t|plus|\+)\W+)*(de |la )*t\.?v\.?a\b/.test(p) && !/intracom|n° ?(de )?tva|non applicable|293/.test(p);
  const firstTotal = plain.findIndex((p, i) => (isTtc(p) || isHt(p) && !/sous[- ]?total|\blots?\b/.test(p)) && new RegExp(DECIMAL.source, "i").test(lines[i]));
  const header = plain.findIndex((p) => /designation|description|prestation|libelle|quantite|\bqte\b/.test(p) && /\bqte\b|quantite|p\.?\s?u\b|prix|total|montant/.test(p) && !/\d,\d\d/.test(p));
  let optional = false, generic = null, sub = null;
  q.hts = []; q.unread = []; q.options = []; q.aids = [];
  lines.forEach((line, i) => {
    const p = plain[i];
    if (!p.trim() || i === header) return;
    const cells = [...line.matchAll(DECIMAL)];
    const last = cells.length ? amount(cells.at(-1)[0]) : null;
    if (/^\W*(options?|variantes?)\b/.test(p) && last === null) { optional = true; return; }
    if (/^\W*(lot|poste|chapitre|tranche)\b/.test(p) || ends(p)) optional = false;
    if (/acompte|arrhes|deja (verse|regle)|a la commande|a la signature|echeance|echeancier|taux horaire|capital|penalite|indemnite/.test(p)) return;
    if (/^\W*(prime|aide|subvention|maprimerenov|cee|certificats? d'economie)\b/.test(p)) { if (last !== null) q.aids.push({line: i, value: last}); return; }
    if (/^\W*(sous[- ]?total|total\W+(du\W+|de\W+|la\W+)*(lot|poste|chapitre|tranche|partie|section)\b)/.test(p)) { if (last !== null) sub = {line: i, value: last}; return; }
    if (isVat(p)) {
      const r = p.match(/(\d{1,2}(?:[.,]\d{1,2})?)\s*%/);
      const own = cells.map((c) => amount(c[0]));
      if (r && own.length) q.vat.push({line: i, rate: amount(r[1]), base: own.length > 1 ? own[0] : null, value: own.at(-1)});
      return;
    }
    const recap = p.match(/^\W*(\d{1,2}(?:[.,]\d{1,2})?)\s*%[\s|\d.,€]*$/);
    if (recap && cells.length > 1 && firstTotal >= 0) { q.vat.push({line: i, rate: amount(recap[1]), base: amount(cells.at(-2)[0]), value: last}); return; }
    if (/net a payer|reste a payer|reste a charge|solde a/.test(p)) { if (last !== null) F.net = {line: i, value: last}; return; }
    if (isTtc(p)) { if (last !== null) F.ttc = {line: i, value: last}; return; }
    if (isHt(p)) { if (last !== null) { F.ht = {line: i, value: last}; q.hts.push(F.ht); } return; }
    if (/^\W*(remise|rabais|ristourne|escompte|reduction|geste commercial|avoir)\b/.test(p)) {
      if (last === null) { if (firstTotal < 0 || i < firstTotal) q.unread.push(i); }
      else q.items.push({line: i, label: line.trim().split(/\s{2,}|\|/)[0].replace(/[-−–\d.,€%\s]+$/, ""), quantity: 1, unit: "", price: -last, total: -last, sure: true, discount: true});
      return;
    }
    if (/^\W*(total|montant total|prix total)\W*(general|global|net|a payer)?\W*[\d€]/.test(p) && last !== null) { generic = {line: i, value: last}; return; }
    const row = readRow(line);
    if (!row) { if (cells.length > 1 && (firstTotal < 0 || i < firstTotal) && i > header) q.unread.push(i); return; }
    // A lone amount is a row only above the totals. Below them, it is a term or a payment.
    if ((row.single || row.total === null || !row.sure && !row.price) && firstTotal >= 0 && i > firstTotal) return;
    if (row.total === null) { if (header >= 0 && i > header) q.unread.push(i); return; }
    if (optional || /^\W*(option|variante)\b|\ben option\b|\(option|non compris|non inclus|pour memoire|hors devis/.test(p)) { q.options.push({line: i, ...row}); return; }
    if (firstTotal >= 0 && i > firstTotal && !isHt(plain[firstTotal])) return;
    q.items.push({line: i, ...row});
  });
  const franchise = find(/293\s*b|t\.?v\.?a\.? non applicable|non assujetti[^.]{0,20}tva|franchise en base/);
  if (franchise >= 0) F.franchise = {line: franchise};
  if (!F.ht && sub) { F.ht = sub; q.hts.push(sub); }
  if (!F.ttc && F.net && !q.aids.length) F.ttc = F.net;
  if (!F.ttc && generic) F.ttc = generic;
  else if (!F.ht && generic) { F.ht = generic; q.hts.push(generic); }

  const dep = plain.findIndex((l) => /acompte|arrhes|a la commande|a la signature/.test(l) && (/%/.test(l) || new RegExp(DECIMAL.source, "i").test(l)));
  if (dep >= 0) {
    const pct = plain[dep].match(/(\d{1,3}(?:[.,]\d+)?)\s*%/);
    const cells = [...lines[dep].matchAll(DECIMAL)];
    const total = F.ttc?.value;
    F.deposit = {line: dep, percent: pct ? amount(pct[1]) : cells.length && total ? round((amount(cells[cells.length - 1][0]) / total) * 100) : null, atSigning: /signature|commande/.test(plain[dep]),
      later: /(apres|passe|au-dela|a l'issue|expiration)[^.]{0,40}((7|sept|14|quatorze) ?(jours|j\b)|retractation)|(8|huitieme) ?e?(me)? jour|\bneant\b|aucun acompte|sans acompte/.test(plain[dep]),
      arrhes: /\barrhes\b/.test(plain[dep])};
  }
  const words = {
    hourly: /taux horaire|\/\s*h\b|de l'heure|par heure|heures? de main/,
    travel: /deplacement/,
    quoteCost: /devis (est )?(gratuit|payant)|cout du devis|etablissement du devis/,
    withdrawal: /retractation/,
    rge: /\brge\b/,
    waste: /dechets?|gravats?|decharge|dechett?erie|evacuation|deblais/,
    repair: /depannage|reparation|entretien|main[- ]d.oeuvre|urgence/,
    ageStatement: /(acheve|construit)[a-z ]* (depuis )?plus de (2|deux) ans|plus de (2|deux) ans/,
    pressure: /(offre|remise|prix|tarif)[^.]{0,50}(aujourd'hui|ce jour|immediat|dernier jour)|signature (immediate|ce jour)|48 ?h(eures)?\b[^.]{0,30}(offre|remise|signer)/,
  };
  for (const [key, re] of Object.entries(words)) { const i = find(re); if (i >= 0) F[key] = {line: i}; }
  if (!F.hourly && q.items.some((r) => /^(h|hrs?|heures?)$/.test(r.unit))) F.hourly = {line: q.items.find((r) => /^(h|hrs?|heures?)$/.test(r.unit)).line};
  const ins = find(/decennale/);
  if (ins >= 0) {
    const around = [plain[ins], plain[ins + 1] || "", plain[ins + 2] || ""].join(" ");
    F.insurance = {line: ins,
      insurer: /axa|maaf|maif|allianz|smabtp|mma|generali|groupama|gan\b|aviva|abeille|qbe|mic insurance|thelem|macif|matmut|assureur\s*:?\s*[a-z]|aupres de|assurances? [a-z]+|contrat n|police n/.test(around),
      area: /france|metropol|couverture geographique|territoire|union europeenne/.test(around)};
  }
  for (let i = 0; i < lines.length && !F.iban; i++) {
    const m = lines[i].match(/\b([A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{2,4}){3,8})\b/);
    if (m && /iban|rib|virement/i.test(lines[i])) F.iban = {line: i, ...ibanCheck(m[1])};
  }
  return q;
}

const FATAL = new Set(["register_closed", "number_bad", "iban_bad"]);
// Points lost for each kind of note. "info" is about Red Pen's own reading, so it costs nothing.
const cost = {wrong: 4, missing: 1.5, ask: 0.5, info: 0, ok: 0};
// Work that normally needs ten-year cover, and light work that normally doesn't.
const HEAVY = /toit|tuile|charpente|macon|fondation|mur porteur|dalle|beton|plomb|electri|chaudiere|chauffage|clim|carrel|salle de bain|douche|\bwc\b|fenetre|menuiser|isolation|etanch|facade|terrasse|piscine|photovolta|zingu|assainiss|extension|escalier|parquet/;
const LIGHT = /peinture|papier peint|nettoyage|jardin|haie|elagage|tonte|menage|debarras/;

/**
 * Mark a quote.
 * context: {atHome, urgent, olderThan2: true | false | null}
 * company: the register's record (see register.js), or null when it was not looked up.
 */
export function markQuote(text, context = {}, company = null) {
  const q = readQuote(text);
  const F = q.facts, out = [];
  const add = (id, level, line = null, data = {}, points = cost[level]) => out.push({id, level, line, data, points});
  const labels = q.items.map((r) => strip(r.label)).join(" | ");
  const heavy = HEAVY.test(labels), light = !heavy && LIGHT.test(labels);

  // 1. Who is asking for the money?
  if (!F.number) add("number", "missing");
  else if (!F.number.ok) add("number_bad", "wrong", F.number.line, {reason: F.number.reason});
  else add("number", "ok", F.number.line);
  if (company?.status === "not_found") add("register_none", "ask", F.number.line, {}, 3);
  if (company?.status === "found") {
    if (!company.active) add("register_closed", "wrong", F.number.line, {since: company.closedOn});
    else add("register", "ok", F.number.line, {name: company.name, since: company.createdOn});
    if (F.company && company.name && !sameName(F.company.value, company)) add("register_name", "ask", F.company.line, {name: company.name});
    if (company.active && !company.building) add("register_trade", "ask", F.number.line, {activity: company.activity});
    if (F.rge) add("rge", company.rge ? "ok" : "ask", F.rge.line, {}, company.rge ? 0 : 1.5);
    if (company.active && company.createdOn && F.date && days(company.createdOn, F.date.value) < 365) add("register_young", "ask", F.number.line, {since: company.createdOn});
  }

  // 2. What should be written on it.
  for (const id of ["date", "client", "address"]) add(id, F[id] ? "ok" : "missing", F[id]?.line);
  if (F.place) add("place", "ok", F.place.line);
  else add("place", "missing", null, {}, F.clientAddress ? 0.5 : cost.missing);
  if (!F.validity) add("validity", "missing");
  else if (F.validity.today || (F.validity.days !== null && F.validity.days < 3)) add("validity_short", "ask", F.validity.line);
  else add("validity", "ok", F.validity.line);
  if (F.hourly) add("hourly", "ok", F.hourly.line);
  else if (F.repair) add("hourly", "ask");
  add("travel", F.travel ? "ok" : "ask", F.travel?.line);
  add("quote_cost", F.quoteCost ? "ok" : "missing", F.quoteCost?.line, {}, F.quoteCost ? 0 : 0.5);
  if (!F.insurance) add("insurance", light ? "ask" : "missing", null, {light}, light ? 0.5 : heavy ? 3 : cost.missing);
  else if (!F.insurance.insurer || !F.insurance.area) add("insurance_part", "missing", F.insurance.line, {insurer: F.insurance.insurer, area: F.insurance.area}, 0.5);
  else add("insurance", "ok", F.insurance.line);
  if (heavy && !F.waste) add("waste", "ask");

  // 3. The sums. A sum is called wrong only when every number in it was read for certain.
  const all = q.items, certain = all.length > 0 && all.every((r) => r.sure) && !q.unread.length;
  for (const r of all) {
    r.due = r.sure ? round(r.quantity * r.price) : r.total;
    if (r.rate && Math.abs(r.due * (1 - r.rate / 100) - r.total) <= 0.02) r.due = r.total;
    if (Math.abs(r.due - r.total) <= 0.02) r.due = r.total;
  }
  const sum = (rows, key = "total") => round(rows.reduce((s, r) => s + r[key], 0));
  const added = sum(all), discounts = all.filter((r) => r.discount);
  const is = (a, b) => Math.abs(a - b) <= 0.05;
  const base0 = F.ht?.value ?? (F.franchise ? F.ttc?.value : undefined);
  // Quotes place discounts and options in several ways: any reading that adds up is right.
  const gross = sum(all.filter((r) => !r.discount)), withOptions = round(added + sum(q.options));
  const printed = [...q.hts.map((h) => h.value), F.ttc?.value].filter((v) => v !== undefined);
  const agrees = !all.length || [added, gross, withOptions].some((s) => printed.some((v) => is(s, v)));
  // "Total HT 1,500, discount -150, VAT on 1,350": the discount comes off after the subtotal.
  const late = discounts.length && F.ht && is(F.ht.value, gross) && !is(gross, added) && discounts.every((r) => r.line > F.ht.line);
  const base = late ? round(F.ht.value + sum(discounts)) : base0 ?? (all.length ? added : null);

  const rowsWrong = all.filter((r) => r.due !== r.total);
  const htWrong = certain && base0 !== undefined && !agrees;
  const single = q.vat.length === 1 && q.vat[0].base === null || q.vat.length === 1 && q.vat[0].base !== null && base !== null && is(q.vat[0].base, base);
  // What the quote would come to with its own prices and correct sums.
  let corrected = null;
  if (certain && base !== null && F.ttc && (single || F.franchise || (q.vat.length && !rowsWrong.length && !htWrong && q.vat.every((v) => v.base !== null)))) {
    const ht = rowsWrong.length || htWrong ? round(is(base, withOptions) && q.options.length ? sum(all, "due") + sum(q.options) : sum(all, "due")) : base;
    const vat = F.franchise ? 0 : round(q.vat.reduce((s, v) => s + round((single ? ht : v.base) * v.rate / 100), 0));
    corrected = {ht, vat, ttc: round(ht + vat)};
  }
  let sums = 0;
  const wrongSum = (id, line, data) => { sums++; add(id, "wrong", line, {...data, gap: round(data.printed - data.due)}); };
  for (const r of rowsWrong) wrongSum("row_sum", r.line, {label: r.label, quantity: r.quantity, price: r.price, printed: r.total, due: r.due});
  if (!all.length && !q.unread.length) add("no_detail", "missing");
  if (htWrong) wrongSum(F.ht ? "ht_sum" : "ttc_sum", (F.ht ?? F.ttc).line, {printed: base0, due: sum(all, "due")});
  if (!F.ht && !F.franchise) add("ht", "missing");
  if (!F.ttc && !F.franchise) add("ttc", "missing");
  if (F.franchise && q.vat.some((v) => v.value > 0)) add("vat_franchise", "wrong", q.vat[0].line);
  else if (!q.vat.length && !F.franchise) add("vat", "missing");
  const island = [F.address?.postcode, ...q.lines.map((l) => l.match(/\b(97[1246]\d\d)\b/)?.[1])].some((c) => /^97[124]/.test(c || ""));
  for (const v of q.vat) {
    if (!RATES.has(v.rate) && !(island && ISLAND_RATES.has(v.rate))) add("vat_rate", "wrong", v.line, {rate: v.rate});
    const on = v.base ?? (q.vat.length === 1 && F.ht ? base : null);
    if (on !== null && on !== undefined) {
      const due = round(on * v.rate / 100);
      if (!is(due, v.value)) wrongSum("vat_sum", v.line, {rate: v.rate, printed: v.value, on: corrected ? corrected.ht : on, due: corrected ? corrected.vat : due});
    }
  }
  if (F.ttc && F.ht && q.vat.length && !F.franchise) {
    const due = round(base + q.vat.reduce((s, v) => s + v.value, 0));
    if (!is(due, F.ttc.value)) wrongSum("ttc_sum", F.ttc.line, {printed: F.ttc.value, due: corrected ? corrected.ttc : due});
  }
  if ((all.length || q.unread.length) && !certain) add("rows_unread", "info", q.unread[0] ?? all.find((r) => !r.sure).line, {read: all.filter((r) => r.sure).length, rows: all.length + q.unread.length});
  else if (!sums && all.length && F.ttc) add("sums", "ok", F.ttc.line, {rows: all.length});
  for (const r of all) if ((r.single || /^(ens|ensemble|forfait|forf|ff|fft|ft|lot)$/.test(r.unit)) && r.total > 500 && base && r.total / base >= 0.3) add("lump", "ask", r.line, {label: r.label, total: r.total, share: Math.min(100, Math.round((r.total / base) * 100))}, r.total / base > 0.8 ? 2.5 : cost.ask);

  // 4. VAT rate against the job and the home.
  const reduced = q.vat.find((v) => REDUCED.has(v.rate)), full = q.vat.some((v) => v.rate === 20);
  const isBoiler = (r) => { const l = strip(r.label); return /chaudiere/.test(l) && !/entretien|reparation|revision|ramonage|depose|circulateur|vanne|piece|joint|bruleur|detartrage|bois|granule|pellet|biomasse|electrique/.test(l) && !/remplacement (du|de la|d'un|d'une) (?!chaudiere)/.test(l) && !/(evacuation|raccordement|thermostat|kit)[^|]*chaudiere/.test(l); };
  const boiler = all.find((r) => isBoiler(r));
  if (boiler && reduced && !full) {
    if (/gaz|fioul/.test(strip(boiler.label))) add("vat_boiler", "wrong", boiler.line, {rate: reduced.rate});
    else add("vat_boiler_fuel", "ask", boiler.line, {rate: reduced.rate});
  }
  const solar = reduced?.rate === 5.5 && /photovolta|panneaux? solaires?/.test(labels);
  if (reduced && !solar && context.olderThan2 === false) add("vat_new_home", "wrong", reduced.line, {rate: reduced.rate});
  else if (reduced && !solar && !F.ageStatement && !(F.ttc?.value < 1000)) add("vat_statement", "ask", reduced.line, {rate: reduced.rate});
  if (!reduced && full && context.olderThan2 === true && !boiler) add("vat_high", "ask", q.vat[0].line);

  // 5. Paying, and changing your mind.
  if (F.deposit) {
    if (context.atHome && !context.urgent && !F.deposit.later) add("deposit_home", "wrong", F.deposit.line, {percent: F.deposit.percent}, 2);
    if (F.deposit.percent > 40) add("deposit_high", "ask", F.deposit.line, {percent: F.deposit.percent, value: F.ttc ? round(F.ttc.value * F.deposit.percent / 100) : null});
    if (F.deposit.arrhes) add("arrhes", "info", F.deposit.line);
  }
  if (context.atHome && !context.urgent) add("withdrawal", F.withdrawal ? "ok" : "missing", F.withdrawal?.line);
  if (F.pressure) add("pressure", "ask", F.pressure.line);
  if (F.iban) {
    if (!F.iban.ok) add("iban_bad", "wrong", F.iban.line);
    else if (F.iban.country !== "FR") add("iban_abroad", "ask", F.iban.line, {country: F.iban.country});
  }

  // Each note gets a name of its own, so that the assistant can point at one.
  const seen = {};
  for (const f of out) { seen[f.id] = (seen[f.id] || 0) + 1; f.key = seen[f.id] > 1 ? `${f.id}_${seen[f.id]}` : f.id; }
  const lost = out.reduce((s, f) => s + f.points, 0);
  const readable = all.length > 0 || Boolean(F.ttc);
  // One mistake keeps a copy out of the top band. A company that is closed, or a number
  // that cannot exist, fails it whatever the rest says.
  const wrong = out.filter((f) => f.level === "wrong").map((f) => f.id);
  const cap = wrong.some((id) => FATAL.has(id)) ? 5 : wrong.length ? 14 : 20;
  const gaps = out.filter((f) => ["row_sum", "ht_sum", "vat_sum", "ttc_sum"].includes(f.id)).reduce((s, f) => s + Math.max(0, f.data.gap), 0);
  return {
    readable,
    mark: readable ? Math.max(0, Math.min(cap, Math.round((20 - lost) * 2) / 2)) : null,
    findings: out,
    corrected: sums ? corrected : null,
    overcharge: round(corrected && sums ? Math.max(0, F.ttc.value - corrected.ttc) : gaps),
    totals: {ht: F.ht?.value ?? null, vat: sum(q.vat, "value"), rates: q.vat.map((v) => v.rate), ttc: F.ttc?.value ?? null},
    items: all,
    quote: q,
  };
}

export const POINTS = cost;

function days(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 864e5); }

function sameName(printed, company) {
  const tokens = (s) => strip(s || "").replace(/\b(sarl|sasu?|eurl|eirl|ei|sa|ets|entreprise|monsieur|madame|et|fils|de|la|le|les|du)\b/g, " ").split(/[^a-z0-9]+/).filter((t) => t.length > 2);
  const known = new Set([company.name, ...(company.names || [])].flatMap(tokens));
  return tokens(printed).some((t) => known.has(t));
}

/**
 * Hide who the client is, their street, and any phone, e-mail or bank account, before a
 * line leaves the page. Works on one line or on a whole pasted text.
 */
export function mask(text) {
  return String(text)
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[e-mail]")
    .replace(/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{2,4}){3,8}\b/g, "[IBAN]")
    .replace(/(?:(?:\+|\b00)33[ .]?(?:\(0\)[ .]?)?|\b0)[1-9](?:[ .-]?\d{2}){4}\b/g, "[phone]")
    .replace(/^(\W*(?:client(?:e|s)?|destinataire|ma[iî]tre d['’]ouvrage|[aà] l['’]attention de|nom du client)\s*:?\s*)(?=\S).+$/gim, "$1[client]")
    .replace(/(?<![A-Za-zÀ-ÿ])(?:(?:M\.?|MM\.?|Mme|Mlle|Mr\.?|Monsieur|Madame|Mademoiselle)(?:\s+(?:et|ou|&)\s+(?:Mme|Mlle|Madame|M\.?))?)\s+(?:(?:de|du|des|la|le|van|von|d['’])\s*)*[A-ZÀ-Ýa-zà-ÿ][\wÀ-ÿ'’-]*(?:\s+[A-ZÀ-Ý][\wÀ-ÿ'’-]*)*/gi, (m) => /^m\s/i.test(m) && !/^M\.?\s+(?:et\s|[A-ZÀ-Ý])/.test(m) ? m : "[client]")
    .replace(/(^\W*(?:lieu (?:des travaux|d['’](?:ex[eé]cution|intervention)|du chantier)|adresse (?:des travaux|du chantier|d['’]intervention)|chantier)\s*:?\s*).*?((?:\b\d{5}\b.*)?)$/gim, "$1[address] $2");
}

/** French public holidays of a year, as ISO dates. */
export function holidays(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  const easter = iso(year, month, day);
  return new Set([`${year}-01-01`, shift(easter, 1), `${year}-05-01`, `${year}-05-08`, shift(easter, 39), shift(easter, 50), `${year}-07-14`, `${year}-08-15`, `${year}-11-01`, `${year}-11-11`, `${year}-12-25`]);
}
export function shift(date, n) { return new Date(Date.parse(date) + n * 864e5).toISOString().slice(0, 10); }

/** The dates that matter after signing at home: no payment for 7 days, 14 days to withdraw. */
export function keyDates(signedOn) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(signedOn || "") || Number.isNaN(Date.parse(signedOn))) return {ok: false, reason: "Give the signing date as YYYY-MM-DD."};
  const last = shift(signedOn, 14);
  let extended = last;
  const off = (d) => [0, 6].includes(new Date(d).getUTCDay()) || holidays(Number(d.slice(0, 4))).has(d);
  while (off(extended)) extended = shift(extended, 1);
  return {ok: true, signedOn, noPaymentUntil: shift(signedOn, 7), payFrom: shift(signedOn, 8), withdrawBy: last, withdrawByIfExtended: extended};
}
