// What Red Pen shares with other agent sites, such as a property or relocation site:
// reads that depend only on what the caller sends and on public registers.
import {markQuote, readQuote, keyDates} from "../js/engine.js";
import {lookup} from "../js/register.js";
import {explain, remark, letter} from "../js/rules.js";

const EVERY_SITE = ["*"];
const read = {effect: "read", availability: "bridge", callerOrigins: EVERY_SITE};
const object = (properties, required) => ({type: "object", additionalProperties: false, properties, required});

export function registerActions(actions) {
  actions.register({
    ...read, name: "mark_quote_text",
    description: "Mark a French builder's quote out of 20 from its text. Returns the notes with their reasons and sources, and a French letter to the builder. Keeps nothing.",
    inputSchema: object({
      text: {type: "string", minLength: 1, maxLength: 20000, description: "The quote's text in French, one priced line per row, without the client's name."},
      signedAtHome: {type: "boolean", description: "The contract would be signed at the client's home."},
    }, ["text"]),
    execute: async ({text, signedAtHome}) => {
      const raw = readQuote(text).facts.number?.raw;
      const report = markQuote(text, {atHome: Boolean(signedAtHome), urgent: false, olderThan2: null}, raw ? await lookup(raw) : null);
      if (!report.readable) return {ok: false, reason: "No price found in this text."};
      return {ok: true, mark: `${report.mark}/20`, remark: remark(report), letter: letter(report),
        notes: report.findings.filter((f) => f.level !== "ok").map((f) => { const e = explain(f); return {level: e.level, note: e.note, why: e.why, source: e.source.url}; })};
    },
  });
  actions.register({
    ...read, name: "check_company",
    description: "Look a French company up in the State's open register by SIREN or SIRET.",
    inputSchema: object({number: {type: "string", minLength: 9, maxLength: 24, description: "SIREN or SIRET."}}, ["number"]),
    execute: ({number}) => lookup(number),
  });
  actions.register({
    ...read, name: "get_signing_dates",
    description: "For a contract signed at home in France: the first day a payment may be taken and the last day to withdraw.",
    inputSchema: object({date: {type: "string", format: "date", description: "Signing date, YYYY-MM-DD."}}, ["date"]),
    execute: ({date}) => keyDates(date),
  });
}
