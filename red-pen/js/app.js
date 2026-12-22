// The page. It keeps one quote in memory and redraws when that changes.
// The buttons here and the assistant's actions call the same methods.
import {markQuote, readQuote, mask, keyDates, euros} from "./engine.js";
import {lookup} from "./register.js";
import {explain, remark, letter} from "./rules.js";
import {SAMPLES} from "./samples.js";

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
const long = (iso) => new Date(iso).toLocaleDateString("en-GB", {weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC"});
const MAX = 20000;

export class Page {
  constructor() {
    this.version = 0;
    this.state = {text: "", source: null, context: {atHome: false, urgent: false, olderThan2: null}, company: null, report: null, signedOn: ""};
    this.previous = null;
  }

  // Operations -----------------------------------------------------------------

  /** Mark a quote. Refuses text it can't read as a quote, and then changes nothing. */
  async checkQuote(text, context = {}, source = "yours") {
    const clean = String(text || "").trim();
    if (clean.length < 40) return {ok: false, field: "text", reason: "That is too short to be a quote. Paste the whole text, prices included."};
    if (clean.length > MAX) return {ok: false, field: "text", reason: `That is over ${MAX.toLocaleString("en-GB")} characters. Paste only the quote.`};
    const next = {...this.state.context, ...context};
    if (!markQuote(clean, next).readable) return {ok: false, field: "text", reason: "I can't find any price here. A quote needs priced lines, such as “Peinture 20 m2 15,00 300,00”."};
    if (this.state.text && this.state.source === "yours") this.previous = {text: this.state.text, context: this.state.context};
    const turn = ++this.version;
    this.state = {...this.state, text: clean, source, context: next, company: null, report: null};
    const company = await this.findCompany(clean);
    if (turn !== this.version) return {ok: false, reason: "Another quote was opened meanwhile."};
    this.state.company = company;
    this.remark();
    this.draw(true);
    return this.getState();
  }

  loadSample(id) {
    const s = SAMPLES[id];
    if (!s) return Promise.resolve({ok: false, field: "id", reason: `Choose one of: ${Object.keys(SAMPLES).join(", ")}.`});
    return this.checkQuote(s.text, s.context, id);
  }

  setContext(change) {
    if (!this.state.report) return {ok: false, reason: "Open a quote first."};
    this.state.context = {...this.state.context, ...change};
    this.version++;
    this.remark();
    this.draw(false);
    return this.getState();
  }

  setSigningDate(date) {
    const dates = keyDates(date);
    if (!dates.ok) return {...dates, field: "date"};
    this.state.signedOn = date;
    this.version++;
    this.drawDates();
    return Page.dates(date);
  }

  static dates(date) {
    const d = keyDates(date);
    if (!d.ok) return d;
    const both = (iso) => ({date: iso, day: long(iso)});
    return {ok: true, signedOn: both(d.signedOn), firstDayAPaymentMayBeTaken: both(d.payFrom), lastDayToWithdraw: both(d.withdrawBy), lastDayIfExtendedToAWorkingDay: both(d.withdrawByIfExtended), appliesTo: "Contracts signed at your home or away from the seller's premises. Urgent repairs you asked for are an exception."};
  }

  checkErase({expectedVersion}) {
    if (!this.state.text) return {ok: false, reason: "There is no quote on the page."};
    if (this.state.source !== "yours") return {ok: false, reason: "The quote on the page is an example, so there is nothing of yours to erase."};
    if (expectedVersion !== undefined && expectedVersion !== this.version) return {ok: false, reason: "The page changed. Read it again before erasing."};
    return {ok: true, lines: this.state.report.quote.lines.filter((l) => l.trim()).length, total: this.state.report.totals.ttc};
  }

  /** Forget the visitor's quote and any earlier one. Nothing brings it back. */
  async eraseQuote(args = {}) {
    const check = this.checkErase(args);
    if (!check.ok) return check;
    this.previous = null;
    this.state = {...this.state, text: "", source: null, company: null, report: null, signedOn: ""};
    if ($("paste-text")) $("paste-text").value = "";
    await this.loadSample("roof");
    this.previous = null;
    this.draw(false);
    return {ok: true, erased: true, nowShowing: "example: roof", version: this.version};
  }

  async restore() {
    if (!this.previous) return {ok: false, reason: "There is no earlier quote."};
    const back = this.previous;
    this.previous = null;
    this.state.source = null;
    return this.checkQuote(back.text, back.context);
  }

  getLetter() {
    if (!this.state.report) return {ok: false, reason: "Open a quote first."};
    return {ok: true, language: "French", letter: letter(this.state.report)};
  }

  /** What the assistant may read. Names, phones, e-mails and IBANs are masked. */
  getState() {
    const {report, company, context, source, signedOn} = this.state;
    const today = new Date();
    const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const base = {ok: true, version: this.version, today: {date: iso, day: long(iso)}, examples: Object.fromEntries(Object.entries(SAMPLES).map(([k, s]) => [k, s.title.en]))};
    if (!report) return {...base, quote: null};
    return {
      ...base,
      quote: source === "yours" ? "the visitor's own" : `a fictional example (${source})`,
      answers: {signedAtHome: context.atHome, urgentRepair: context.urgent, homeOverTwoYearsOld: context.olderThan2 ?? "not answered"},
      mark: `${report.mark}/20`, remark: remark(report),
      totals: {beforeVat: money(report.totals.ht), vat: money(report.totals.vat), vatRates: report.totals.rates.map((r) => `${r}%`), withVat: money(report.totals.ttc)},
      overchargedInSums: euros(report.overcharge),
      company: companyFacts(company),
      findings: report.findings.map((f) => ({...pick(explain(f)), printed: f.line === null ? undefined : mask(report.quote.lines[f.line].trim().replace(/\s{2,}/g, "  "))})),
      signingDates: signedOn ? Page.dates(signedOn) : null,
      limits: "Red Pen can't tell whether a price is fair for the area, and it does not give legal advice.",
    };
  }

  // Inside -----------------------------------------------------------------------

  remark() { this.state.report = markQuote(this.state.text, this.state.context, this.state.company); }

  async findCompany(text) {
    const raw = readQuote(text).facts.number?.raw;
    return raw ? lookup(raw) : null;
  }

  // Drawing ------------------------------------------------------------------------

  draw(fresh) {
    const {report, context, source} = this.state;
    if (!report) return;
    const sheet = $("sheet");
    sheet.replaceChildren();
    const byLine = new Map(), missing = [];
    for (const f of report.findings) {
      if (f.level === "ok") continue;
      if (f.line === null || f.level === "missing" && f.line === undefined) missing.push(f);
      else byLine.set(f.line, [...(byLine.get(f.line) || []), f]);
    }
    let order = 0;
    report.quote.lines.forEach((line, i) => {
      const row = el("li", "row");
      const notes = byLine.get(i) || [];
      const text = el("span", "ink", line.replace(/ \| /g, "   ") || "\u00a0");
      if (notes.length) text.classList.add(notes.some((n) => n.level === "wrong") ? "struck" : "queried");
      row.append(text);
      if (notes.length) {
        const box = el("div", "notes");
        for (const f of notes) box.append(this.note(f, order++));
        row.append(box);
      }
      sheet.append(row);
    });
    $("missing").replaceChildren(...missing.map((f) => { const li = el("li"); li.append(this.note(f, order++)); return li; }));
    $("missing-block").hidden = !missing.length;

    $("mark").textContent = String(report.mark);
    $("remark").textContent = remark(report);
    $("mark-block").setAttribute("aria-label", `Mark: ${report.mark} out of 20. ${remark(report)}`);
    const wrong = report.findings.filter((f) => f.level === "wrong").length, asks = report.findings.filter((f) => f.level === "ask").length;
    const bits = [plural(wrong, "mistake"), missing.length + report.findings.filter((f) => f.level === "missing" && f.line !== null && !missing.includes(f)).length + " missing", asks + " to ask about"];
    $("tally").textContent = bits.join(", ") + ".";
    $("overcharge").hidden = !(report.overcharge > 0);
    $("overcharge").textContent = `The sums are ${euros(report.overcharge)} too high.`;
    const oks = report.findings.filter((f) => f.level === "ok").map((f) => OKS[f.id] || null).filter(Boolean);
    $("fine").textContent = oks.length ? `Fine: ${oks.join(", ")}.` : "";
    $("example-tag").hidden = source === "yours";
    $("restore").hidden = !this.previous;
    $("erase").hidden = source !== "yours";
    for (const b of document.querySelectorAll("[data-sample]")) b.setAttribute("aria-pressed", String(b.dataset.sample === source));
    $("at-home").checked = context.atHome;
    $("urgent").checked = context.urgent;
    $("urgent-label").hidden = !context.atHome;
    $("age").value = context.olderThan2 === null ? "unsure" : context.olderThan2 ? "old" : "new";
    this.drawCompany();
    $("letter").textContent = letter(report).replace(/(\d) (?=\d{3}\b|€|%)/g, "$1\u00a0");
    if (fresh) {
      const paper = $("paper");
      paper.classList.remove("marking");
      void paper.offsetWidth;
      paper.classList.add("marking");
    }
  }

  note(f, order) {
    const e = explain(f);
    const d = el("details", `note ${f.level}`);
    d.style.setProperty("--n", String(Math.min(order, 14)));
    d.append(el("summary", "", e.note));
    const p = el("p", "", e.why + " ");
    if (e.source.url) {
      const a = el("a", "", e.source.name);
      a.href = e.source.url; a.target = "_blank"; a.rel = "noopener";
      p.append(a);
    }
    d.append(p);
    return d;
  }

  drawCompany() {
    const c = this.state.company, box = $("company");
    box.replaceChildren();
    const say = (text) => box.append(el("p", "", text));
    if (!c) return say("No company number on this quote, so there is nothing to look up. Ask for the SIRET.");
    if (c.status === "bad_number") return say("The number printed here can't exist, so the register can't be asked.");
    if (c.status === "unavailable") return say("The register did not answer. The mark leaves it out. Try again in a minute.");
    if (c.status === "not_found") return say("No visible company has this number. Ask for a registration extract before you pay.");
    box.append(el("p", "company-name", c.name));
    say(c.active ? `Open since ${long(c.createdOn).replace(/^\w+,? /, "")}.` : `Closed${c.closedOn ? ` on ${long(c.closedOn).replace(/^\w+,? /, "")}` : ""}.`);
    say(`${[c.postcode, c.town].filter(Boolean).join(" ")}. ${c.building ? "Registered in the building trades." : "Not registered in the building trades."}`);
    if (c.demo) say("Fictional company, made for this example.");
    else { const a = el("a", "", "See the official record"); a.href = c.page; a.target = "_blank"; a.rel = "noopener"; box.append(a); }
  }

  drawDates() {
    const box = $("dates-out");
    box.replaceChildren();
    const d = Page.dates(this.state.signedOn);
    if (!d.ok) return;
    for (const [when, what] of [[d.firstDayAPaymentMayBeTaken, "First day they may take any payment"], [d.lastDayIfExtendedToAWorkingDay, "Last day to change your mind"]]) {
      const row = el("div");
      row.append(el("dt", "", what), el("dd", "", when.day));
      box.append(row);
    }
    if ($("signed-on").value !== this.state.signedOn) $("signed-on").value = this.state.signedOn;
  }

  /** Wire the page's own controls. */
  start() {
    const fail = (id, r) => { $(id).textContent = r.ok === false ? r.reason : ""; return r.ok !== false; };
    for (const b of document.querySelectorAll("[data-sample]")) b.addEventListener("click", () => this.loadSample(b.dataset.sample));
    const dialog = $("paste");
    $("open-paste").addEventListener("click", () => { $("paste-error").textContent = ""; dialog.showModal(); });
    $("close-paste").addEventListener("click", () => dialog.close());
    $("paste-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      $("paste-go").disabled = true;
      const home = $("paste-home").checked;
      const r = await this.checkQuote($("paste-text").value, {atHome: home, urgent: false, olderThan2: null});
      $("paste-go").disabled = false;
      if (fail("paste-error", r)) { dialog.close(); $("paper").scrollIntoView({block: "start"}); }
    });
    $("pdf").addEventListener("change", async () => {
      const file = $("pdf").files[0];
      if (!file) return;
      $("paste-error").textContent = "Reading the PDF…";
      try {
        const {pdfText} = await import("./pdf.js");
        const text = await pdfText(file);
        $("paste-text").value = text;
        $("paste-error").textContent = text.trim() ? "" : "This PDF is a picture, with no text to read. Type or paste the lines instead.";
      } catch { $("paste-error").textContent = "This PDF can't be read. Paste its text instead."; }
      $("pdf").value = "";
    });
    $("restore").addEventListener("click", () => this.restore());
    $("erase").addEventListener("click", () => { if (this.checkErase({}).ok) $("erase-ask").showModal(); });
    $("erase-no").addEventListener("click", () => $("erase-ask").close());
    $("erase-yes").addEventListener("click", async () => { $("erase-ask").close(); await this.eraseQuote(); });
    $("at-home").addEventListener("change", () => this.setContext({atHome: $("at-home").checked, urgent: false}));
    $("urgent").addEventListener("change", () => this.setContext({urgent: $("urgent").checked}));
    $("age").addEventListener("change", () => this.setContext({olderThan2: {old: true, new: false, unsure: null}[$("age").value]}));
    $("signed-on").addEventListener("change", () => { if ($("signed-on").value) fail("date-error", this.setSigningDate($("signed-on").value)); });
    $("copy").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText($("letter").textContent); $("copied").textContent = "Copied."; }
      catch { $("copied").textContent = "Select the text and copy it."; }
    });
    return this.loadSample("roof");
  }
}

const OKS = {number: "the company number", register: "the company is open", rge: "the RGE label", date: "the date", client: "the client", place: "the address of the work", address: "the company address", validity: "how long it holds", hourly: "the hourly rate", travel: "travel costs", quote_cost: "the cost of the quote", insurance: "the insurance", sums: "every sum", withdrawal: "the right to withdraw"};
const money = (n) => n === null ? null : euros(n);
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const pick = (e) => ({verdict: {ok: "fine", ask: "ask about it", missing: "missing", wrong: "mistake"}[e.level], note: e.note, why: e.why, source: e.source.url || e.source.name});
export function companyFacts(c) {
  if (!c) return "No company number on the quote.";
  if (c.status !== "found") return {bad_number: "The number can't exist.", not_found: "No visible company has this number.", unavailable: "The register did not answer."}[c.status];
  return {name: c.name, open: c.active, since: c.createdOn, closedOn: c.closedOn, buildingTrade: c.building, rgeLabel: c.rge, town: c.town, record: c.demo ? "fictional example" : c.page};
}

export class App { static page = new Page(); }
if (typeof window !== "undefined") App.ready = App.page.start();
