// Reads the text of a PDF in the browser. The file never leaves the page.
const here = new URL("../vendor/", import.meta.url).href;

const MAX_PAGES = 15;
const words = (r) => r.cells.some((c) => /[A-Za-zÀ-ÿ]{3}/.test(c.s) && !/^(forfait|heures?|jours?|unités?|pièces?|ens|ensemble)$/i.test(c.s));
const amounts = (r) => r.cells.filter((c) => /\d[.,]\d{2}\b/.test(c.s) || /\d\s*€/.test(c.s)).length;

/**
 * In a table with centred cells, a description on two lines leaves its prices alone on a
 * line between them. Put the description back in front of its prices.
 */
export function rejoin(rows) {
  const gone = new Set();
  rows.forEach((r, i) => {
    if (words(r) || !amounts(r)) return;
    const size = r.cells[0].size, left = Math.min(...r.cells.map((c) => c.x));
    const near = [];
    for (const step of [-1, 1]) for (let j = i + step; rows[j] && Math.abs(rows[j].y - r.y) < size * 2.4; j += step) {
      const other = rows[j];
      if (gone.has(j) || !words(other) || amounts(other) || Math.min(...other.cells.map((c) => c.x)) >= left) break;
      near.push(j);
    }
    // Only text both above and below, or one line close by, belongs to these prices.
    const above = near.filter((j) => j < i), below = near.filter((j) => j > i);
    const take = above.length && below.length ? near : near.filter((j) => Math.abs(rows[j].y - r.y) < size * 1.1);
    if (!take.length) return;
    take.sort((a, b) => a - b).forEach((j) => gone.add(j));
    const parts = take.flatMap((j) => rows[j].cells);
    const x = Math.min(...parts.map((c) => c.x));
    r.cells.unshift({x, end: Math.min(left - size * 1.5, Math.max(...parts.map((c) => c.end))), s: parts.map((c) => c.s).join(" "), size});
  });
  return rows.filter((r, i) => !gone.has(i));
}

/** Return the PDF's text, one printed line per line, columns kept apart by spaces. */
export async function pdfText(file) {
  const pdf = await import("../vendor/pdf.min.mjs");
  pdf.GlobalWorkerOptions.workerSrc = `${here}pdf.worker.min.mjs`;
  const doc = await pdf.getDocument({data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false}).promise;
  const pages = [];
  for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
    const {items} = await (await doc.getPage(n)).getTextContent();
    const rows = [];
    for (const it of items) {
      if (!it.str.trim()) continue;
      const x = it.transform[4], y = it.transform[5];
      let row = rows.find((r) => Math.abs(r.y - y) < 3);
      if (!row) rows.push(row = {y, cells: []});
      row.cells.push({x, end: x + it.width, s: it.str.trim(), size: Math.abs(it.transform[3]) || 10});
    }
    rows.sort((a, b) => b.y - a.y);
    pages.push(rejoin(rows).map((r) => {
      let line = "", end = null;
      for (const c of r.cells.sort((a, b) => a.x - b.x)) {
        const space = end === null ? "" : c.x - end > c.size ? "    " : c.x - end > c.size * 0.12 ? " " : "";
        line += space + c.s; end = c.end;
      }
      return line;
    }).join("\n"));
  }
  return {text: pages.join("\n"), pages: doc.numPages, read: Math.min(doc.numPages, MAX_PAGES)};
}
