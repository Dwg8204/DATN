/** Build a local research reference from the two public Lextutor distributions. */
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const output = path.resolve(
  __dirname,
  "../resources/productive-evidence/bnc-local.json",
);
const entries = [];
const supplied = process.argv[2];
const familyBands = [];
const headwordBands = [];
for (let band = 1; band <= 20; band++) {
  let body;
  const suppliedFile =
    supplied && path.resolve(supplied, "basewrd" + band + ".txt");
  if (band <= 14 || (suppliedFile && fs.existsSync(suppliedFile))) {
    familyBands.push(band);
    body =
      suppliedFile && fs.existsSync(suppliedFile)
        ? fs.readFileSync(suppliedFile, "utf8")
        : execFileSync(
            "curl",
            [
              "-fsSL",
              "--max-time",
              "40",
              "https://www.lextutor.ca/vp/comp/nation_14/basewrd" +
                band +
                ".txt",
            ],
            { encoding: "utf8" },
          );
    let head = "";
    for (const line of body.split(/\r?\n/)) {
      const match = /^(\s*)([a-z][a-z'-]*)(?:\s+\d+)?\s*$/i.exec(line);
      if (!match) continue;
      const form = match[2].toLowerCase();
      if (!match[1]) head = form;
      if (head) entries.push([form, head, band]);
    }
  } else {
    headwordBands.push(band);
    body = execFileSync(
      "curl",
      [
        "-fsSL",
        "--max-time",
        "40",
        "--data-urlencode",
        "list_name=bnc_heads(" + band + ").txt",
        "https://www.lextutor.ca/cgi-bin/list_learn/bnc/lists.pl",
      ],
      { encoding: "utf8" },
    );
    const list = /<div\s+style=margin-left:10px;>([\s\S]*?)<\/form>/i.exec(
      body,
    );
    if (!list) throw Error("Missing headword list for K" + band);
    for (const line of list[1].split(/<br\s*\/?\s*>/i)) {
      const head = line.trim().toLowerCase();
      if (!/^[a-z][a-z'-]*$/.test(head)) continue;
      entries.push([head, head, band]);
    }
  }
  if (entries.filter((e) => e[2] === band).length < 500)
    throw Error("Incomplete source for K" + band);
}
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(
  output + ".tmp",
  JSON.stringify({ familyBands, headwordBands, entries }),
);
fs.renameSync(output + ".tmp", output);
console.log({ entries: entries.length, familyBands, headwordBands });
