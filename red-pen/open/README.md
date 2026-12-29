# Open devis rules

The rules and the reader behind [Red Pen](https://erwannl.github.io/red-pen/), for any site or agent that helps people hire a builder in France.

- `check.js` checks a quote's text. No dependency, no key, no AI, the same answer every time.
- `devis-rules.json` lists the rules as data: when each one applies, why, what to ask in French and English, and the source.
- `tests.json` holds made-up quotes in many layouts with the result each must give. Run them with `node run-tests.mjs`.

```js
import {check} from "https://erwannl.github.io/red-pen/open/check.js";
const report = await check(text, {signedAtHome: true, homeOverTwoYearsOld: true});
console.log(report.mark, report.notes, report.letterInFrench);
```

Only the company number leaves the browser, to the French State's open register. Pass `{register: false}` to keep that too.

## From another agentic site

Red Pen shares four reads with every origin through its bridge: `mark_quote_text`, `check_company`, `get_signing_dates` and `get_quote_rules`. Add its network to one of your agents' tools and list its origin:

- tool: `https://erwannl.github.io/red-pen/red_pen`
- `allowed_peers` in your `agent-manifest.json`: `https://erwannl.github.io`

Your visitor sees a consent card before the first call. Ask for the quote without the client's name.

## Limits

It can't tell whether a price is fair, it can't read a scan, and it is not legal advice. When it can't read a row for certain it says so, and calls nothing wrong. Sources were last checked on 29 December 2026; the article on building waste could not be opened by our checker, so read it at the source.

## Licence

MIT for the code in `open/` and `js/` and for the rules. Fonts, PDF.js and the challenge runtime keep their own licences.
