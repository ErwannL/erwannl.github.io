// node run-tests.mjs: every made-up quote must give exactly the mistakes listed for it.
import {readFileSync} from "node:fs";
import {check} from "./check.js";

const SUMS = /^(row|ht|vat|ttc)_sum/;
let failed = 0;
const tests = JSON.parse(readFileSync(new URL("tests.json", import.meta.url)));
for (const t of tests) {
  const r = await check(t.text, {...t.situation, register: false});
  const got = (r.notes || []).filter((n) => SUMS.test(n.id)).map((n) => n.id);
  const ok = r.ok && JSON.stringify(got) === JSON.stringify(t.wrongSums);
  if (!ok) { failed++; console.log(`FAIL ${t.name}: expected ${JSON.stringify(t.wrongSums)}, got ${JSON.stringify(got)} ${r.reason || ""}`); }
}
console.log(`${tests.length - failed} of ${tests.length} quotes read as expected.`);
process.exitCode = failed ? 1 : 0;
