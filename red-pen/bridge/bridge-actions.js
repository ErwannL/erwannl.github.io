// What Red Pen shares with other agent sites, such as a property or relocation site:
// reads that depend only on what the caller sends and on public registers.
import {check, rules} from "../open/check.js";
import {keyDates} from "../js/engine.js";
import {lookup} from "../js/register.js";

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
    execute: ({text, signedAtHome}) => check(text, {signedAtHome: Boolean(signedAtHome)}),
  });
  actions.register({
    ...read, name: "check_company",
    description: "Look a French company up in the State's open register by SIREN or SIRET.",
    inputSchema: object({number: {type: "string", minLength: 9, maxLength: 24, description: "SIREN or SIRET."}}, ["number"]),
    execute: async ({number}) => {
      const {status, ...company} = await lookup(number);
      return {ok: !["bad_number", "unavailable"].includes(status), status, company: status === "found" ? company : null};
    },
  });
  actions.register({
    ...read, name: "get_signing_dates",
    description: "For a contract signed at home in France: the first day a payment may be taken and the last day to withdraw.",
    inputSchema: object({date: {type: "string", format: "date", description: "Signing date, YYYY-MM-DD."}}, ["date"]),
    execute: ({date}) => keyDates(date),
  });
  actions.register({
    ...read, name: "get_quote_rules",
    description: "The rules Red Pen applies to a French builder's quote: what each one asks for, in English and French, with its source. Send no quote to use it.",
    inputSchema: object({}, []),
    execute: () => ({ok: true, rules: rules()}),
  });
}
