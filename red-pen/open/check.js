// Open devis rules: check the text of a French builder's quote from any page or script.
//   import {check} from "https://erwannl.github.io/red-pen/open/check.js";
//   const report = await check(text, {signedAtHome: true});
// No dependency, no key, no AI. The quote is read where this runs. Only the company
// number is sent, to the French State's open register, unless you pass {register: false}.
import {markQuote, readQuote} from "../js/engine.js";
import {explain, letters, remark, ruleList} from "../js/rules.js";
import {lookup} from "../js/register.js";

/**
 * Check a quote.
 * situation: {signedAtHome, urgentRepair, homeOverTwoYearsOld: true | false | null, register: true | false}
 */
export async function check(text, {signedAtHome = false, urgentRepair = false, homeOverTwoYearsOld = null, register = true} = {}) {
  const raw = readQuote(text).facts.number?.raw;
  const company = raw && register ? await lookup(raw) : null;
  const report = markQuote(text, {atHome: signedAtHome, urgent: urgentRepair, olderThan2: homeOverTwoYearsOld}, company);
  if (!report.readable) return {ok: false, reason: "No price found in this text."};
  const letter = letters(report);
  return {
    ok: true, mark: `${report.mark}/20`, remark: remark(report),
    totals: report.totals, totalWithCorrectSums: report.corrected?.ttc ?? null,
    notes: report.findings.filter((f) => f.level !== "ok").map((f) => {
      const e = explain(f);
      return {id: e.key, level: e.level, line: e.line === null ? null : e.line + 1, note: e.note, why: e.why, askInFrench: e.question, askInEnglish: e.questionEn, source: e.source.url};
    }),
    letterInFrench: letter.fr, letterInEnglish: letter.en,
  };
}

/** The rules as data, the same as devis-rules.json. */
export const rules = () => ruleList();
