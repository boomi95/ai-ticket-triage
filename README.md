# AI Ticket Triage and Routing

LLM-based classification and routing for support tickets, built on n8n, Gemini, Zendesk and Slack.

> **Provenance.** I built the original workflow in n8n for a B2B software support operation, where it went live. This repository is a rebuild with synthetic data. It contains no employer code, data or names.

| | |
|---|---|
| **Problem** | About 3,000 tickets a month with incomplete fields. Misrouted tickets sat in the wrong queue for one to two days |
| **Approach** | Playbook-grounded LLM classification, deterministic routing rules, a business-defined default order for vague tickets |
| **Result in the original** | About 60% of tickets reached the right team without reassignment |
| **Full specification** | [Business Requirements Document](docs/BRD.md) |

## The demo

![Demo page: ticket fields with confidence labels, the internal note and the five decision steps](docs/images/demo.png)

## The problem in one picture

![Current process and where it fails](docs/images/current-process.png)

## Architecture

![Solution architecture](docs/images/solution-architecture.png)

<details><summary>Step-by-step message flow</summary>

```mermaid
sequenceDiagram
    participant Z as Zendesk
    participant N as n8n
    participant G as Gemini
    participant S as Slack
    Z->>N: New ticket, fields may be blank
    N->>N: Add playbooks and customer context
    N->>G: Prompt with response schema
    G-->>N: disposition, confidence, possible, summary, urgent_reason
    N->>N: Apply default order, team mapping and urgency rules
    N->>Z: Assign the owning team and add an internal note
    N->>S: One-line summary
```

</details>

In this repository a manual trigger with a sample ticket replaces the Zendesk trigger, and the Zendesk and Slack steps are disabled. In the original, the workflow also assigned the team in Zendesk. Here the Zendesk step only writes the note.

## Design decisions

| Decision | Alternative | Why |
|---|---|---|
| Put all playbooks in the prompt | Vector search (RAG) | 16 one-page guides fit easily in the context, so retrieval would add a failure point and no benefit |
| Prompting | Fine-tuning | Playbooks change over time. Editing a document is faster than retraining |
| Model classifies, rules route | Model picks the team | Routing stays predictable, testable and easy to audit |
| Fixed response schema | Free-text answer | Rejects unknown dispositions and limits prompt injection |
| Fixed default order for vague tickets | Let the model guess | The business decides where unclear tickets go: Tier 1 before Tier 2, missing bill first |
| Urgency from the description only | Add customer history | Every customer is judged by what the ticket says |
| n8n | Custom service | Ready connectors and quick changes. The trade-off is weaker version control and testing |

## Evaluation

34 synthetic test tickets, kept separate from the 64 used for tuning. Baseline engine: TF-IDF word matching, no LLM.

| Metric | Result |
|---|---|
| Team accuracy | 33 of 34 (97%) |
| Disposition accuracy, 16 classes | 31 of 34 (91%) |
| Urgency accuracy | 33 of 34 (97%) |
| Tickets that needed the default order | 3 of 34 |

These figures check the logic. They do not predict production accuracy and are unrelated to the 60% above. See [BRD section 9](docs/BRD.md#9-evaluation) for the method, error analysis and limits.

## Repository

```
docs/BRD.md                          Requirements, design, metrics, rollout
n8n/ticket-triage-workflow.json      Importable n8n workflow
triage.py                            Command-line version: baseline and Gemini engines
playbooks/                           16 disposition guides used to ground the model
page.html, engine.js                 Demo page, and the same baseline engine in JavaScript
test_rules.py                        Automated checks for the routing and urgency rules
test_page.js                         Checks that the page and triage.py agree on every test ticket
data/                                Synthetic customers, tuning tickets, test tickets
run.bat                              One-click run on Windows
```

## Run it

**Baseline, no key needed.** Requires Python 3.9 or later and no extra packages.

```
python triage.py
```

On Windows, double-click `run.bat`. The output is `report.html`, laid out like a Zendesk agent screen: ticket fields on the left, the conversation and internal note in the middle, each step of the decision on the right. **As it arrived** shows the same ticket before triage, and **Play** runs the decision one step at a time. Each field has a confidence label. The **Decision log** lists what the tool chose for every ticket and why, and downloads as CSV. **New ticket** sorts a ticket you type, in the browser, with the baseline engine.

**Gemini engine**

```
set GEMINI_API_KEY=your-key
python triage.py --gemini
```

**n8n workflow**

1. Create a workflow and choose **Import from File**, then pick `n8n/ticket-triage-workflow.json`.
2. In **Ask Gemini**, add a Header Auth credential. Name: `x-goog-api-key`. Value: your key.
3. Execute the workflow and open **Build the note**.

To write to real systems, connect your accounts, enable the last two steps and add your Zendesk group IDs.

## Testing status

| Part | Status |
|---|---|
| Baseline engine | Tested on the 34-ticket set |
| Routing and urgency rules | Nine automated checks: `python -m unittest` |
| Demo page | Same result as `triage.py` on all 34 test tickets: `node test_page.js` |
| n8n workflow | Imported and executed in n8n with a simulated Gemini reply |
| Gemini engine | Request, retry and fallback tested with simulated replies. Not yet scored with the live model |
| Zendesk and Slack steps | Configured but disabled. Not tested |

## Roadmap

1. Score Gemini on the test set and compare it with the baseline
2. Record agent corrections and report which issue types are confused with each other
3. Mask personal data before the model call
4. Prevent duplicate notes when a ticket is processed twice
