# Business Requirements Document: AI Ticket Triage and Routing

| | |
|---|---|
| **Author** | Boominathan R M |
| **Version** | 5.1, portfolio edition |
| **Status** | Original workflow went live. This document and repository are a rebuild |
| **Related files** | `README.md`, `n8n/ticket-triage-workflow.json`, `triage.py` |

This document was written for a portfolio. It is not a former employer's document, and it names no company or customer. Every requirement carries one of three tags so that the original work is never mixed with the rebuild:

- **Live:** part of the original workflow
- **Demo:** built and tested in this repository
- **Proposed:** recommended for a production version, not built

## 1. Executive summary

Support receives about 3,000 tickets a month, roughly 150 per working day. Customers often leave product, issue type and priority blank, so rule-based routing has nothing to act on. Level 0 assigns tickets by hand, and at high volume some reach the wrong queue and sit there for one to two days.

The solution is an event-driven workflow in n8n. It gives the ticket, the customer's context and a set of one-page playbooks to a large language model (Gemini), which returns a disposition. The workflow then writes an internal note in Zendesk and posts a summary to Slack.

**Outcome of the original:** about 60% of tickets reached the right team without anyone changing the assignment. At 3,000 tickets a month, that is around 1,800 tickets that needed no manual re-sorting.

## 2. Context

### 2.1 Support operating model

| Team | Responsibility | Boundary |
|---|---|---|
| Level 0: First response | Acknowledge, validate customer, product and details, assign | Does not investigate |
| Tier 1: Data Continuity | Missing or delayed bills, provider not responding, utility login failures | Before data reaches the customer |
| Tier 2: Data Quality | Wrong usage, charge, currency or unit of measure, missed charge lines | After data reaches the customer |
| Tariff | Missing tariffs, wrong rates or line items, cost calculator results | Separate product and data set |
| Onboarding | New accounts and sites | Separate team, before regular service starts |

### 2.2 Current process and where it fails

![Current process: tickets with blank fields are sorted by hand, and at high volume some go to the wrong team, where they sit for one to two days](images/current-process.png)

| Failure point | Effect |
|---|---|
| 1. Customers leave fields blank | Rules cannot route the ticket |
| 2. About 150 tickets a day are sorted by hand | Level 0 effort grows with volume |
| 3. At high volume, tickets go to the wrong team | The ticket needs a second assignment |
| 4. The ticket waits in the wrong queue | One to two days pass before work starts |

### 2.3 Problem statement

> Level 0 has to infer the owning team from unstructured text, at volume and without enough detail. Wrong assignments are found only when the wrong team opens the ticket, which adds one to two days before work begins.

## 3. Goals and non-goals

| Goal | Metric | Original result | Target for next version |
|---|---|---|---|
| Reduce manual sorting | Straight-through routing rate | About 60% | 75% *(proposed)* |
| Reduce misplaced tickets | Reassignment rate | Reduced, not quantified | Under 10% of auto-routed tickets *(proposed)* |
| Reduce idle time | Hours in the wrong queue | Reduced, not quantified | Under 4 working hours *(proposed)* |

**Non-goals:** replying to customers, resolving or closing tickets, replacing Level 0's validation, and changing customer or billing data.

## 4. Users and user stories

| ID | As a | I want | So that |
|---|---|---|---|
| US-1 | Level 0 agent | a suggested team and disposition on each ticket | I can assign it without decoding the free text |
| US-2 | Tier 1 or Tier 2 analyst | only tickets that belong to my queue, with a one-line issue | I start on the fix, not on sorting |
| US-3 | Tariff analyst | tariff issues separated from billing data issues | they do not wait in another team's queue |
| US-4 | Support manager | tickets described as urgent flagged with the reason | I can step in before an escalation |
| US-5 | Playbook owner | to change the guidance in a document | routing improves without editing the workflow |
| US-6 | Level 0 agent | to see which suggestions are uncertain | I check the doubtful tickets first |

## 5. Functional requirements

| ID | Requirement | Acceptance criteria | Priority | Status |
|---|---|---|---|---|
| FR-1 | Read each new ticket's subject, description and requester | Works when product, issue type and priority are all blank | Must | Live |
| FR-2 | Use customer context to identify the product and issue: product, past behaviour, escalation trend | Product comes from the customer record when the ticket does not state it. The demo uses product only | Must | Live |
| FR-3 | Classify against the playbooks | Returns exactly one of 16 dispositions | Must | Live |
| FR-4 | Set urgency to Normal or High | Based on the ticket description only. Customer history does not change it | Must | Live |
| FR-5 | Explain a High urgency | The note shows the words or impact that triggered it | Should | Demo |
| FR-6 | Write an internal note in Zendesk | Contains product, urgency, one-line issue and disposition. Never visible to the customer | Must | Live |
| FR-7 | Post the same summary to Slack | One message per ticket | Should | Live |
| FR-8 | Assign the ticket to the owning team | Each disposition has exactly one team. The workflow sets it in Zendesk through n8n | Must | Live. The demo shows the team, but does not change a real ticket |
| FR-9 | Apply a default order when the ticket lacks detail | Missing bill before history gap. Template defect before template modification. Tier 1 before Tier 2 | Must | Live |
| FR-10 | Log each decision | Team, issue type, urgency, confidence and reason are listed for every ticket and can be downloaded. The demo page does not store it after closing | Should | Demo |
| FR-11 | Label how sure each field is | Team and issue type show High, Medium or Low (section 9.5). Priority shows Rule, and product shows Record when it comes from the customer record | Should | Demo |
| FR-12 | Record agent corrections | Original and final team are stored for every changed ticket | Should | Proposed |

## 6. Non-functional requirements

| ID | Area | Requirement | Status |
|---|---|---|---|
| NFR-1 | Reliability | Retry temporary model errors. If the answer cannot be read, send the ticket to Level 0 | Demo |
| NFR-2 | Fail-safe | If the workflow stops, tickets stay in the Level 0 queue and the manual process continues | Proposed |
| NFR-3 | Security | API keys are held in n8n credentials or environment variables, never in code | Demo |
| NFR-4 | Prompt injection | Ticket text is treated as data. Output is limited to a fixed schema and list of dispositions | Demo |
| NFR-5 | Privacy | Mask personal data before the model call | Proposed |
| NFR-6 | Latency | Note written within 60 seconds of ticket creation, 95% of the time | Proposed |
| NFR-7 | Idempotency | Processing the same ticket twice does not create a second note | Proposed |
| NFR-8 | Auditability | Store the prompt version, model version, confidence and result for each ticket | Proposed |

## 7. Solution design

### 7.1 Architecture

![Solution architecture: Zendesk ticket, playbooks and customer context go to Gemini, then routing rules, then a Zendesk note and a Slack message](images/solution-architecture.png)

The original ran as playbook document, Gemini, Zendesk and Slack in n8n, with the same default order. Zendesk was connected to n8n, so the workflow assigned the team in the ticket itself. The numeric threshold that decides when to use that order was added in the demo.

### 7.2 Division of work between model and rules

| Decision | Made by | Reason |
|---|---|---|
| Disposition and one-line summary | Model | Needs understanding of free text |
| Owning team | Rules | One-to-one lookup from disposition, so it stays predictable |
| Product | Rules | Known from the customer record |
| Urgency | Rules on the description, plus a business-impact signal from the model | Must be explainable to a manager |
| What to do when detail is missing | Rules | The business sets the order, not the model |

### 7.3 Data contract

**Model output**, enforced through a response schema:

```json
{
  "disposition": "template_defect",
  "confidence": 0.91,
  "possible": ["template_defect"],
  "summary": "Water usage shown in ounces instead of gallons",
  "urgent_reason": ""
}
```

**Workflow output:**

| Field | Type | Example |
|---|---|---|
| `ticket_id` | integer | 1001 |
| `urgency` | `Normal` or `High` | High |
| `assign_to` | team name | Tier 1: Data Continuity |
| `internal_note` | text | Product, urgency, issue, disposition, team |
| `slack_message` | text | One-line summary |

### 7.4 Decision logic

```
if the model's answer is unreadable -> Level 0 assigns by hand
else if confidence >= 0.4           -> team of the best-matching disposition
else                                -> first possible issue in the default order

default order:
    Tier 1: missing bill > history gap > other Tier 1 issues
    Tier 2: template defect > template modification > other Tier 2 issues
    then Onboarding, then Tariff
    (no detail at all -> missing bill)

urgency = High if the description:
    contains an urgency signal ("urgent", "escalate", "blocked", ...)
    or states a business impact or deadline
```

A customer who uses only the tariff service stays with the Tariff team, even when detail is missing *(Demo)*.

### 7.5 Failure handling

| Failure | Behaviour | Status |
|---|---|---|
| Rate limit or temporary model error | Retry with a wait | Demo |
| Unreadable answer or unknown disposition | Level 0 assigns the ticket by hand | Demo |
| Model unavailable after all retries | Run stops, no note is written, ticket stays in the queue | Demo |
| Zendesk or Slack write fails | Retry, then alert the workflow owner | Proposed |

## 8. Classification taxonomy

Three products are covered: a utility data feed, a utility data portal and a tariff service. The first two share the same data issues.

| Team | Disposition | Identification rule |
|---|---|---|
| Tier 1: Data Continuity | Account missing | A whole utility account does not appear, not just one bill. |
| Tier 1: Data Continuity | Utility login failure | The connection to the utility website has stopped because of a login problem. |
| Tier 1: Data Continuity | History gap | Data is missing for a past period, while recent months are present. |
| Tier 1: Data Continuity | Missing bill | One or more recent bills have not arrived. Older bills are present. |
| Tier 2: Data Quality | Account number change | The same service now has a different account number. |
| Tier 2: Data Quality | Adapter fix | The tool that collects data from one provider has stopped working for many accounts, and logins are fine. |
| Tier 2: Data Quality | Provider name change | The utility company has a new name, often after a merger. |
| Tier 2: Data Quality | Data quality history | Past data is present but wrong over several months, and needs correcting. |
| Tier 2: Data Quality | Status change | The customer wants an account marked active, inactive or closed. |
| Tier 2: Data Quality | Extraction template modification | The data is correct, but the customer wants another field captured, or the bill has a new format. |
| Tier 2: Data Quality | Extraction template defect | The bill was read wrongly: for example the usage, charge, currency or unit is incorrect, or a charge line was missed. |
| Onboarding | Onboarding | The customer wants new accounts or sites set up. |
| Tariff | Net metering (NEM) change | The question is about solar customers selling power back to the grid. |
| Tariff | Tariff addition | The tariff the customer needs is not in the system at all. |
| Tariff | Tariff correction | A tariff exists in the system, but a rate, line item, hours or dates are wrong, so the calculated cost is wrong. |
| Tariff | Zip code addition | No utility or tariff is returned for a zip code. |

## 9. Evaluation

### 9.1 Method

- **Development set:** 64 labelled example tickets, four per disposition. Used to choose the matching settings and the threshold, by testing each ticket against the other 63.
- **Test set:** 34 separate tickets. Not used for tuning.
- **Baseline engine:** word matching (TF-IDF) with no language model, so that anyone can reproduce the numbers without a key.

### 9.2 Demo results on the test set

| Metric | Definition | Result |
|---|---|---|
| Team accuracy | Ticket reached the correct team | 33 of 34 (97%) |
| Disposition accuracy | Correct disposition out of all tickets | 31 of 34 (91%) |
| Urgency accuracy | Correct Normal or High | 33 of 34 (97%) |
| Default order used | Tickets with too little detail | 3 of 34, 2 of them correct |

### 9.3 Error analysis

| Ticket | Expected | Given | Effect |
|---|---|---|---|
| "Months absent from 2024" | History gap | Missing bill | Same team, so no delay |
| "Numbers look off" | Template defect | Account number change | Same team, so no delay |
| "Bill looks different now" | Template modification | Missing bill, by default order | Wrong team |
| "Customers quoted wrongly" | High | Normal | Business impact without an urgency word. Word matching cannot see it, the model is asked to |

### 9.4 Threshold choice

Settings were compared on the development set. Using the default order below 0.3 or 0.4 gave the same team accuracy (62 of 64). At 0.5 and above it was used more often and accuracy fell to 61. The threshold is 0.4.

The routing and urgency rules also have nine automated checks in `test_rules.py`. The demo page runs the same engine in the browser, and `test_page.js` confirms that both agree on all 34 test tickets.

**Limits:** the tickets are synthetic, the sample is small, and the same author wrote the tickets and the playbooks. These numbers show that the logic works. They do not predict production accuracy and are unrelated to the 60% result. The Gemini path has been tested only with simulated replies, so it has no accuracy figure yet.

### 9.5 Confidence labels

The cut-offs were chosen on the development set and then checked on the test set.

| Field | High | Medium | Low |
|---|---|---|---|
| Team | 60% sure or more | 40% to 60% | Below 40%, or the default order was used |
| Issue type | Second-best match scores half of the best, or less | Between half and three quarters | Above three quarters, or the default order was used |

| Correct on the test set | High | Medium | Low |
|---|---|---|---|
| Team | 21 of 21 | 10 of 10 | 2 of 3 |
| Issue type | 21 of 21 | 6 of 7 | 4 of 6 |

The counts are small, so this shows only that lower labels point to the riskier tickets. The labels belong to the word matching engine and must be set again for Gemini.

## 10. Success metrics and instrumentation

| Metric | Formula | Source | Status |
|---|---|---|---|
| Straight-through routing rate | Tickets never reassigned / all tickets | Zendesk assignment history | Live, about 60% |
| Reassignment rate | Auto-routed tickets reassigned / all auto-routed tickets | Zendesk assignment history | Proposed |
| Idle time in wrong queue | Time from first assignment to reassignment | Zendesk assignment history | Proposed |
| Missed urgency rate | Tickets raised to High by an agent / all tickets set to Normal | Zendesk audit log | Proposed |
| Disposition drift | Weekly change in the share of each disposition | Workflow log | Proposed |

## 11. Rollout plan *(proposed)*

| Phase | Scope | Exit criteria |
|---|---|---|
| 1. Shadow | Tool suggests, Level 0 still assigns. Notes go to a test channel | Two weeks, team accuracy of 85% or more |
| 2. Assisted | Suggestion appears in Zendesk, Level 0 confirms | Agents change fewer than 15% |
| 3. Automatic | Tickets are routed directly | Reassignment under 10% for four weeks |
| 4. Improve | Corrections feed a monthly playbook review | Ongoing |

**Rollback:** switch off the workflow. Tickets return to manual assignment with no data change.

## 12. Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Default order sends too many tickets to Tier 1 | Medium | Medium | Track its share each week. Ask customers for the missing fields |
| Wrong team chosen with high confidence | Medium | High | Track reassignments. Improve the playbooks of weak dispositions |
| Overlapping dispositions, such as template defect and data quality history | High | Medium | Identification rules in each playbook. Review confused pairs monthly |
| Playbooks become outdated | Medium | Medium | Named owner and quarterly review |
| Personal data sent to the model | Medium | High | Masking before the call. Approved enterprise licence |
| Instructions hidden in ticket text | Low | Medium | Fixed schema, fixed disposition list, no customer-facing action |
| Model version change alters results | Medium | Medium | Pin the version. Re-run the test set before upgrading |

## 13. Assumptions and open question

**Assumptions**

- 150 tickets a day equals about 3,000 a month at 20 working days.
- Each disposition has one owning team.
- The customer record holds the correct product.
- The order among the remaining dispositions follows the team order and is set in the demo.

**Open question**

1. How should a ticket that contains two separate issues be routed?
