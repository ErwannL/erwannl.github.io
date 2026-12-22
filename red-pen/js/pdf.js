// Reads the text of a PDF in the browser. The file never leaves the page.
const here = new URL("../vendor/", import.meta.url).href;

/** Return the PDF's text, one printed line per line, columns kept apart by spaces. */
export async function pdfText(file) {
  const pdf = await import("../vendor/pdf.min.mjs");
  pdf.GlobalWorkerOptions.workerSrc = `${here}pdf.worker.min.mjs`;
  const doc = await pdf.getDocument({data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false}).promise;
  const pages = [];
  for (let n = 1; n <= Math.min(doc.numPages, 8); n++) {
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
    pages.push(rows.map((r) => {
      let line = "", end = null;
      for (const c of r.cells.sort((a, b) => a.x - b.x)) {
        const space = end === null ? "" : c.x - end > c.size ? "    " : c.x - end > c.size * 0.12 ? " " : "";
        line += space + c.s; end = c.end;
      }
      return line;
    }).join("\n"));
  }
  return pages.join("\n");
}
