---
source_doc: docs/knowledge-sources/unified-rallio-intake-salesforce-routing.md
source_section: "4. Salesforce Connection"
state: proposed
knowledge_type: operational
---

# Proposed Rallio–Salesforce Sync (Internal)

## Rallio Intake — proposed (operational)

### Proposed sync behaviors
- **What:** Rallio would sync with Salesforce to: create a Case; link Account/Location; link submitting Contact; populate Case fields; route to the correct queue; sync Case Name, Status, Due Date, and Priority back to Rallio; transfer attachments; sync client-facing updates both ways.
- **Status:** Proposed design. This corpus does **not** implement sync, modify existing Salesforce tools, or change Intercom/Jira integrations.
- **Open:** Whether Email-to-Case remains available; multi-team reassignment rules; which statuses/comments are client-facing.
- **Source:** Unified Rallio Intake & Salesforce Routing — §4; Key Setup Decisions.
