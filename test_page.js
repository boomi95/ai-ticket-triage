// Checks that the page's engine gives the same result as triage.py. Run: python triage.py, then node test_page.js
const page = require("fs").readFileSync(__dirname + "/report.html", "utf8");
const DATA = JSON.parse(page.match(/const DATA = (.*);<\/script>/)[1]);
const { run } = require("./engine.js")(DATA);
let bad = 0;
for (const r of DATA.results) {
  const got = run({ id: r.id, requester: r.requester, subject: r.subject, description: r.description });
  const same = ["company", "product", "urgency", "disposition", "assign_to", "by_default"].every(k => got[k] === r[k])
    && Math.abs(got.confidence - r.confidence) < 1e-9;
  if (!same) { bad++; console.log("Different:", r.id); }
}
console.log(`${DATA.results.length - bad} of ${DATA.results.length} tickets match`);
process.exit(bad ? 1 : 0);
