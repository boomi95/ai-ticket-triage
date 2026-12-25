// The offline engine and the routing rules, in the browser. Same logic as triage.py;
// test_page.js checks that both give the same result for every test ticket.
const Triage = (D => {
  const words = t => (t.toLowerCase().match(/[a-z]+|[0-9]+/g) || [])
    .filter(w => !D.stop.includes(w)).map(w => w.slice(0, 5));

  function vector(tokens) {
    const n = {}, v = {};
    for (const w of tokens) if (w in D.weight) n[w] = (n[w] || 0) + 1;
    for (const w in n) v[w] = (1 + Math.log(n[w])) * D.weight[w];
    const size = Math.hypot(...Object.values(v)) || 1;
    for (const w in v) v[w] /= size;
    return v;
  }

  function classify(ticket) {
    const t = vector(words(ticket.subject + " " + ticket.description));
    const score = D.keys.map(k => [k, Object.keys(t).reduce((s, w) => s + t[w] * (D.docs[k][w] || 0), 0)]);
    const total = score.reduce((s, x) => s + x[1], 0);
    const [best, top] = score.reduce((a, b) => (b[1] > a[1] ? b : a));
    const group = D.books[best].group;
    const same = score.filter(([k]) => D.books[k].group === group).reduce((s, x) => s + x[1], 0);
    return {
      disposition: best, confidence: total ? same / total : 0,
      possible: total ? score.filter(x => x[1] >= 0.75 * top).map(x => x[0]) : [],
      summary: ticket.subject, urgent_reason: "",
      scores: total ? score.filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 3) : [],
    };
  }

  function run(ticket) {
    const a = classify(ticket), customer = D.customers[ticket.requester] || null;
    const allowed = D.order.filter(k => !customer || customer.data_product || D.books[k].group === "Tariff");
    let key = a.disposition, by_default = false;
    if (!(a.confidence >= D.clear_from && allowed.includes(key))) {
      key = allowed.find(k => a.possible.includes(k)) || allowed[0];
      by_default = true;
    }
    const book = D.books[key], text = ticket.description.toLowerCase();
    const reasons = D.urgent.filter(w => new RegExp(`\\b${w}(ly)?\\b`).test(text)).map(w => `description says "${w}"`);
    return {
      ...ticket, company: customer ? customer.company : "Unknown customer",
      product: book.group === "Tariff" ? "Tariff" : (customer && customer.data_product) || "Not clear",
      urgency: reasons.length ? "High" : "Normal", reasons, summary: a.summary,
      disposition: key, assign_to: book.group, confidence: a.confidence, by_default, answer: a,
    };
  }
  return { run };
});
if (typeof module !== "undefined") module.exports = Triage;
