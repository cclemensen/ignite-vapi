---
source_doc: docs/knowledge-sources/unified-rallio-intake-salesforce-routing.md
source_section: "3. Salesforce Case Creation & Routing"
state: proposed
knowledge_type: operational
---

# Proposed Salesforce Routing Rules (Internal)

## Rallio Intake — proposed (operational)

### Routing model (proposed)
- **What:** Every Rallio submission creates a Salesforce Case. Salesforce would use **Brand / Account → Area of Support → Request Type → Salesforce Queue**. The client does not choose the internal team; routing happens after Case creation.
- **System of record:** Salesforce remains case management, routing, and system of record. Do not invent queue names beyond the illustrative examples in the source.
- **Source:** Unified Rallio Intake & Salesforce Routing — Goal; §3.

### Illustrative routing examples from the source (not a finalized map)
- Website Support → Website Edits → Help Desk Queue
- Billing → Billing Inquiry → Billing / CS Queue
- Strategy / Marketing → Strategy Question → Customer Success / Account Team
- Performance / Reporting → Dashboard Issue → Appropriate Reporting/Analytics Team
- Cancellation → Cancellation Request → Customer Success Queue
- **Staff guidance:** These are **examples**. Final Area/Type → Queue mapping is an open setup decision. Do not treat example queues as production routing policy.
- **Source:** Unified Rallio Intake & Salesforce Routing — §3; Key Setup Decisions.
