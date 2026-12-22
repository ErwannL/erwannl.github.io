// Red Pen's checking engine. Pure functions: no page, no network, no AI.
// Give it the text of a French "devis" (a tradesperson's quote) and it returns the
// facts it read and the findings it can prove, each tied to a line of the quote.

const MONEY = /(?<![\d,.])(?:\d{1,3}(?:[ \u00a0\u202f.]\d{3})+|\d+)(?:[.,]\d{1,2})?(?![\d%]|[.,]\d)/g;
const DECIMAL = /(?<![\d,.])(?:\d{1,3}(?:[ \u00a0\u202f.]\d{3})+|\d+)[.,]\d{2}(?!\d|\s*%)/g;
const UNIT = "u|un|unités?|pi[eè]ces?|pces?|h|hr|heures?|m2|m²|m3|m³|ml|m|kg|l|j|jours?|ens|ensemble|forfait|ff|fft|lot|sac|rouleau";
const REDUCED = new Set([5.5, 10]);
const LEGAL_RATES = new Set([2.1, 5.5, 10, 20]);
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

export const round = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
export const euros = (n) => `€${n.toLocaleString("en-GB", {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;

/** Read a French amount such as "1 250,00", "1.250,00" or "1250.00". */
export function amount(text) {
  let s = text.replace(/[\s\u00a0\u202f€]/g, "");
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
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

/** Read one priced row: label, quantity, unit, unit price, total. */
function readRow(line) {
  const cells = [...line.matchAll(DECIMAL)];
  if (cells.length < 2) return null;
  const totalCell = cells[cells.length - 1];
  const priceCell = cells[cells.length - 2];
  const total = amount(totalCell[0]);
  const before = line.slice(0, priceCell.index);
  const unitRe = new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*(${UNIT})\\.?(?=\\s|\\||$)\\s*\\|?\\s*$`, "i");
  const flipped = new RegExp(`(?:^|\\s|\\|)(${UNIT})\\s*\\|?\\s+(\\d+(?:[.,]\\d+)?)\\s*\\|?\\s*$`, "i");
  let quantity = null, unit = "", label = before;
  let m = before.match(unitRe);
  if (m) { quantity = amount(m[1]); unit = m[2]; label = before.slice(0, m.index); }
  else if ((m = before.match(flipped))) { quantity = amount(m[2]); unit = m[1]; label = before.slice(0, m.index); }
  else if ((m = before.match(/(\d+(?:[.,]\d+)?)\s*\|?\s*$/))) { quantity = amount(m[1]); label = before.slice(0, m.index); }
  let price = amount(priceCell[0]);
  // "2 1 250,00" can read as 2 x 1,250 or as 21,250: with no quantity found, keep the
  // reading that multiplies to the printed total.
  if (quantity === null) {
    const parts = priceCell[0].split(/[ \u00a0\u202f]/);
    for (let i = 1; i < parts.length; i++) {
      const q = Number(parts.slice(0, i).join("")), p = amount(parts.slice(i).join(""));
      if (Math.abs(q * p - total) <= 0.02) { quantity = q; price = p; break; }
    }
  }
  label = label.replace(/[|\s]+$/g, "").replace(/^[\s|\-–•*\d.]+(?=[A-Za-zÀ-ÿ])/, "").trim();
  if (!/[A-Za-zÀ-ÿ]{3}/.test(label)) return null;
  return {label, quantity, unit: unit.toLowerCase(), price, total};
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
  let started = false;
  lines.forEach((line, i) => {
    const p = plain[i];
    const cells = [...line.matchAll(DECIMAL)];
    const last = cells.length ? amount(cells[cells.length - 1][0]) : null;
    if (/acompte|arrhes/.test(p)) return;
    if (/\bttc\b|net a payer/.test(p) && /total|net a payer|montant/.test(p) && last !== null) { F.ttc = {line: i, value: last}; return; }
    if (/(total|montant|sous-total)[^a-z]*(net|general|global)?[^a-z]*h\.?t\b/.test(p) && last !== null) { F.ht = {line: i, value: last}; return; }
    if (/\bt\.?v\.?a\b/.test(p) && !/intracom|n° ?tva|293/.test(p)) {
      const r = p.match(/(\d{1,2}(?:[.,]\d{1,2})?)\s*%/);
      const own = cells.map((c) => amount(c[0]));
      if (r && own.length) q.vat.push({line: i, rate: amount(r[1]), base: own.length > 1 ? own[0] : null, value: own[own.length - 1]});
      return;
    }
    const row = readRow(line);
    if (row) { q.items.push({line: i, ...row}); started = true; }
  });
  q.started = started;
  const franchise = find(/293\s*b/);
  if (franchise >= 0) F.franchise = {line: franchise};

  const dep = plain.findIndex((l) => /acompte|arrhes|a la commande|a la signature/.test(l) && (/%/.test(l) || new RegExp(DECIMAL.source).test(l)));
  if (dep >= 0) {
    const pct = plain[dep].match(/(\d{1,3}(?:[.,]\d+)?)\s*%/);
    const cells = [...lines[dep].matchAll(DECIMAL)];
    const total = F.ttc?.value;
    F.deposit = {line: dep, percent: pct ? amount(pct[1]) : cells.length && total ? round((amount(cells[cells.length - 1][0]) / total) * 100) : null, atSigning: /signature|commande/.test(plain[dep])};
  }
  const words = {
    hourly: /taux horaire|\/\s*h\b|de l'heure|par heure|heures? de main/,
    travel: /deplacement/,
    quoteCost: /devis (est )?(gratuit|payant)|cout du devis|etablissement du devis/,
    withdrawal: /retractation/,
    rge: /\brge\b/,
    ageStatement: /(acheve|construit)[a-z ]* (depuis )?plus de (2|deux) ans|plus de (2|deux) ans/,
    pressure: /(offre|remise|prix|tarif)[^.]{0,50}(aujourd'hui|ce jour|immediat|dernier jour)|signature (immediate|ce jour)|48 ?h(eures)?\b[^.]{0,30}(offre|remise|signer)/,
  };
  for (const [key, re] of Object.entries(words)) { const i = find(re); if (i >= 0) F[key] = {line: i}; }
  if (!F.hourly && q.items.some((r) => /^(h|hr|heures?)$/.test(r.unit))) F.hourly = {line: q.items.find((r) => /^(h|hr|heures?)$/.test(r.unit)).line};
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

const FATAL = new Set(["register_closed", "register_none", "number_bad", "iban_bad"]);
const cost = {wrong: 4, missing: 1.5, ask: 0.5, ok: 0};

/**
 * Mark a quote.
 * context: {atHome, urgent, olderThan2: true | false | null}
 * company: the register's record (see register.js), or null when it was not looked up.
 */
export function markQuote(text, context = {}, company = null) {
  const q = readQuote(text);
  const F = q.facts, out = [];
  const add = (id, level, line = null, data = {}) => out.push({id, level, line, data});

  // 1. Who is asking for the money?
  if (!F.number) add("number", "missing");
  else if (!F.number.ok) add("number_bad", "wrong", F.number.line, {reason: F.number.reason});
  else add("number", "ok", F.number.line);
  if (company?.status === "not_found") add("register_none", "wrong", F.number.line);
  if (company?.status === "found") {
    if (!company.active) add("register_closed", "wrong", F.number.line, {since: company.closedOn});
    else add("register", "ok", F.number.line, {name: company.name, since: company.createdOn});
    if (F.company && company.name && !sameName(F.company.value, company)) add("register_name", "ask", F.company.line, {name: company.name});
    if (company.active && !company.building) add("register_trade", "ask", F.number.line, {activity: company.activity});
    if (F.rge) add("rge", company.rge ? "ok" : "wrong", F.rge.line);
    if (company.active && company.createdOn && F.date && days(company.createdOn, F.date.value) < 365) add("register_young", "ask", F.number.line, {since: company.createdOn});
  }

  // 2. What must be written on it.
  for (const id of ["date", "client", "place", "address"]) add(id, F[id] ? "ok" : "missing", F[id]?.line);
  if (!F.validity) add("validity", "missing");
  else if (F.validity.today || (F.validity.days !== null && F.validity.days < 3)) add("validity_short", "ask", F.validity.line);
  else add("validity", "ok", F.validity.line);
  add("hourly", F.hourly ? "ok" : "ask", F.hourly?.line);
  add("travel", F.travel ? "ok" : "ask", F.travel?.line);
  add("quote_cost", F.quoteCost ? "ok" : "missing", F.quoteCost?.line);
  if (!F.insurance) add("insurance", "missing");
  else if (!F.insurance.insurer || !F.insurance.area) add("insurance_part", "missing", F.insurance.line, {insurer: F.insurance.insurer, area: F.insurance.area});
  else add("insurance", "ok", F.insurance.line);

  // 3. The sums.
  let sums = 0;
  for (const r of q.items) {
    if (r.quantity === null) continue;
    const due = round(r.quantity * r.price);
    if (Math.abs(due - r.total) > 0.02) { sums++; add("row_sum", "wrong", r.line, {label: r.label, quantity: r.quantity, price: r.price, printed: r.total, due, gap: round(r.total - due)}); }
  }
  const added = round(q.items.reduce((s, r) => s + r.total, 0));
  if (!q.items.length) add("no_detail", "missing");
  if (F.ht && q.items.length && Math.abs(added - F.ht.value) > 0.05) { sums++; add("ht_sum", "wrong", F.ht.line, {printed: F.ht.value, due: added, gap: round(F.ht.value - added)}); }
  if (!F.ht && !F.franchise) add("ht", "missing");
  if (!F.ttc && !F.franchise) add("ttc", "missing");
  const base = F.ht?.value ?? added;
  if (F.franchise && q.vat.some((v) => v.value > 0)) add("vat_franchise", "wrong", q.vat[0].line);
  else if (!q.vat.length && !F.franchise) add("vat", "missing");
  for (const v of q.vat) {
    if (!LEGAL_RATES.has(v.rate)) add("vat_rate", "wrong", v.line, {rate: v.rate});
    const on = v.base ?? (q.vat.length === 1 ? base : null);
    if (on) { const due = round(on * v.rate / 100); if (Math.abs(due - v.value) > 0.05) { sums++; add("vat_sum", "wrong", v.line, {rate: v.rate, printed: v.value, due, gap: round(v.value - due)}); } }
  }
  if (F.ttc && F.ht && q.vat.length) {
    const due = round(F.ht.value + q.vat.reduce((s, v) => s + v.value, 0));
    if (Math.abs(due - F.ttc.value) > 0.05) { sums++; add("ttc_sum", "wrong", F.ttc.line, {printed: F.ttc.value, due, gap: round(F.ttc.value - due)}); }
  }
  if (!sums && q.items.length && F.ttc) add("sums", "ok", F.ttc.line, {rows: q.items.length});
  for (const r of q.items) if (/^(ens|ensemble|forfait|ff|fft|lot)$/.test(r.unit) && r.total > 500 && base && r.total / base >= 0.3) add("lump", "ask", r.line, {label: r.label, total: r.total, share: Math.round((r.total / base) * 100)});

  // 4. VAT rate against the job and the home.
  const reduced = q.vat.find((v) => REDUCED.has(v.rate));
  const boiler = q.items.find((r) => /chaudiere/.test(strip(r.label)) && /gaz|fioul/.test(strip(r.label)) && !/entretien|reparation|ramonage|depose/.test(strip(r.label)));
  if (boiler && reduced && !q.vat.some((v) => v.rate === 20)) add("vat_boiler", "wrong", boiler.line, {rate: reduced.rate});
  if (reduced && context.olderThan2 === false) add("vat_new_home", "wrong", reduced.line, {rate: reduced.rate});
  else if (reduced && !F.ageStatement) add("vat_statement", "missing", reduced.line, {rate: reduced.rate});
  if (!reduced && q.vat.some((v) => v.rate === 20) && context.olderThan2 === true && !boiler) add("vat_high", "ask", q.vat[0].line);

  // 5. Paying, and changing your mind.
  if (F.deposit) {
    if (context.atHome && !context.urgent) add("deposit_home", "wrong", F.deposit.line, {percent: F.deposit.percent});
    if (F.deposit.percent > 40) add("deposit_high", "ask", F.deposit.line, {percent: F.deposit.percent, value: F.ttc ? round(F.ttc.value * F.deposit.percent / 100) : null});
  }
  if (context.atHome && !context.urgent) add("withdrawal", F.withdrawal ? "ok" : "missing", F.withdrawal?.line);
  if (F.pressure) add("pressure", "ask", F.pressure.line);
  if (F.iban) {
    if (!F.iban.ok) add("iban_bad", "wrong", F.iban.line);
    else if (F.iban.country !== "FR") add("iban_abroad", "ask", F.iban.line, {country: F.iban.country});
  }

  const lost = out.reduce((s, f) => s + cost[f.level], 0);
  const readable = q.items.length > 0 || Boolean(F.ttc);
  // One mistake keeps a copy out of the top band. A company that is closed or cannot be
  // found, or an account number that cannot exist, fails it whatever the rest says.
  const wrong = out.filter((f) => f.level === "wrong").map((f) => f.id);
  const cap = wrong.some((id) => FATAL.has(id)) ? 5 : wrong.length ? 14 : 20;
  return {
    readable,
    mark: readable ? Math.max(0, Math.min(cap, Math.round((20 - lost) * 2) / 2)) : null,
    findings: out,
    overcharge: round(out.filter((f) => ["row_sum", "ht_sum", "vat_sum", "ttc_sum"].includes(f.id)).reduce((s, f) => s + Math.max(0, f.data.gap), 0)),
    totals: {ht: F.ht?.value ?? null, vat: round(q.vat.reduce((s, v) => s + v.value, 0)), rates: q.vat.map((v) => v.rate), ttc: F.ttc?.value ?? null},
    items: q.items,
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

/** Hide who the client is, and any phone, e-mail or IBAN, before a line leaves the page. */
export function mask(line) {
  return line
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[e-mail]")
    .replace(/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{2,4}){3,8}\b/g, "[IBAN]")
    .replace(/(?:\+33\s?|0)[1-9](?:[ .-]?\d{2}){4}/g, "[phone]")
    .replace(/\b(M\.|Mme|Mr|Monsieur|Madame)\s+(?:[A-ZÀ-Ý][\wÀ-ÿ'-]*\s?)+/g, "[client] ");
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
