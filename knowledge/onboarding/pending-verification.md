---
review_status: draft
source_doc: knowledge/onboarding/data-elements.md
source_section: Paid media — Meta and Microsoft Ads (pending human UI confirmation)
---

# Onboarding Data Elements — Pending Verification

**Status.** Draft. These click-paths are written from product knowledge with stable portal links, but the Meta and Microsoft Ads help centers are client-rendered and cannot be machine-verified. A human must confirm both against the live UI before `review_status` is flipped to `approved`.

**Domain.** Onboarding (inherits folder `_corpus.json`). Excluded from production until approved (`KNOWLEDGE_INCLUDE_DRAFT`).

---

## Paid media accounts — pending verification

### Meta Business Manager + Ad Account IDs
- **What:** Two IDs — your **Meta Business Manager (Portfolio) ID** and your **Ad Account ID** for Facebook/Instagram ads. Both are numbers.
- **Why:** To connect to your business, run and optimize Meta ads, and share assets like Pages and pixels.
- **Where:** Go to **business.facebook.com → Business settings** (the gear; in Meta Business Suite this is your **business portfolio** settings). The **Business (portfolio) ID** is under **Business info**. The **Ad Account ID** is under **Accounts → Ad accounts**, shown beside the account name. Easiest path: in Ad Accounts, click **Assign Partner**, choose "give a partner access," and enter the Business ID we provide — then you don't have to hunt down every number.
- **Reference:** Access — https://business.facebook.com/settings · Help — https://www.facebook.com/business/help
- *Provided by Client · Source: Client Input · Stored in Salesforce*

### Microsoft Ads Account Number(s)
- **What:** The account number(s) for your Microsoft Advertising (Bing) account.
- **Why:** To access and manage your search ads across the Microsoft/Bing network.
- **Where:** Sign in at **ads.microsoft.com**. The **Account number** appears under **Settings → Account settings**, and next to the account name in the account picker. Alternatively, invite the email we provide as a user under **Settings → Account access**.
- **Reference:** Access — https://ads.microsoft.com · Help — https://help.ads.microsoft.com
- *Provided by Client · Source: Client Input · Stored in Salesforce*
