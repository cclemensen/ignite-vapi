---
source_doc: docs/knowledge-sources/unified-rallio-intake-salesforce-routing.md
source_section: "5. User Access & Permissions; 6. Client Communication"
state: proposed
---

# Proposed Portal Access and Client Communication

## Rallio Intake — proposed (customer)

### Proposed portal visibility rules
- **What:** Portal visibility would be based on Salesforce Account/Contact relationships: confirm the user exists as a Salesforce Contact; confirm association with the correct Account/Location; support Parent/Child Account relationships; location users see only authorized location requests; corporate/parent users can see authorized child-location requests; multi-location users access the appropriate locations.
- **Status:** Proposed. Exact permission rules are not fully detailed beyond these principles.
- **Source:** Unified Rallio Intake & Salesforce Routing — §5 User Access & Permissions.

### Proposed client communication
- **What:** Clients would receive immediate submission confirmation; view current Case status; receive and respond to updates; upload additional files; receive notifications when information or approval is required; receive notification when a request is completed. Responses and attachments from Rallio would sync to the Salesforce Case; client-facing Salesforce updates would sync back to Rallio.
- **Open decisions:** Which Salesforce statuses are client-facing, and which comments/updates sync, are not finalized.
- **Source:** Unified Rallio Intake & Salesforce Routing — §6 Client Communication; Key Setup Decisions.
