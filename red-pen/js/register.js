// Looks a company up in the French State's open company register.
// Public API, no key, CORS open: https://recherche-entreprises.api.gouv.fr
import {companyNumber} from "./engine.js";
import {DEMO_COMPANIES} from "./samples.js";

export const API = "https://recherche-entreprises.api.gouv.fr/search";
const known = new Map();

/** Look up a SIREN or SIRET. Only the number leaves the browser. */
export async function lookup(raw, fetcher = fetch) {
  const n = companyNumber(raw);
  if (!n.ok) return {status: "bad_number", reason: n.reason};
  if (DEMO_COMPANIES[n.siren]) return {status: "found", demo: true, siren: n.siren, siret: n.siret, ...DEMO_COMPANIES[n.siren]};
  const key = n.siret || n.siren;
  if (known.has(key)) return known.get(key);
  let answer;
  try {
    const r = await fetcher(`${API}?q=${key}&per_page=1`, {signal: AbortSignal.timeout(9000)});
    if (!r.ok) return {status: "unavailable", code: r.status};
    answer = await r.json();
  } catch { return {status: "unavailable"}; }
  const hit = (answer.results || []).find((c) => c.siren === n.siren);
  const record = hit ? shape(hit, n) : {status: "not_found", siren: n.siren};
  known.set(key, record);
  return record;
}

export function shape(c, n) {
  const branch = (c.matching_etablissements || []).find((e) => e.siret === n.siret) || c.siege || {};
  const open = c.etat_administratif === "A" && (!n.siret || branch.siret !== n.siret || branch.etat_administratif === "A");
  const code = branch.activite_principale || c.activite_principale || "";
  return {
    status: "found", siren: c.siren, siret: n.siret,
    name: c.nom_complet, names: [c.nom_raison_sociale, c.sigle, branch.nom_commercial, ...(branch.liste_enseignes || [])].filter(Boolean),
    active: open, createdOn: c.date_creation, closedOn: open ? null : branch.date_fermeture || c.date_fermeture || null,
    activity: code, building: /^4[1-3]\./.test(code),
    rge: Boolean(c.complements?.est_rge), town: branch.libelle_commune || "", postcode: branch.code_postal || "",
    page: `https://annuaire-entreprises.data.gouv.fr/entreprise/${c.siren}`,
  };
}
