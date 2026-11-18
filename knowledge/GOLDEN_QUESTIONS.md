# Knowledge smoke tests (`search_knowledge`)

These questions are automated in `apps/gateway/test/corpus.test.ts` (run `pnpm test`). Results are brand-filtered, so each question is checked with the customer's brand known; with no brand, brand-specific entries are withheld and `brandClarificationRequired` is set.

After deploying a corpus change, also ask these in the Render demo (chat or voice) with the **Customer brand** selector set to the brand under test. The assistant should call `search_knowledge` and cite steps from synced help, not invent portal names.

## Five Star Rated (`knowledge/five-star-rated/`)

| Question | Expect in chunks |
|----------|------------------|
| How do I submit a lead dispute? | EverConnect / Rallio portal, Request Review, 7-day review |
| What is qualitative billing? | Billable vs non-billable call criteria |
| What is the qualification policy? | License, insurance, survey requirements |

## Best Pick Reports (`knowledge/best-pick-reports/`)

| Question | Expect in chunks |
|----------|------------------|
| How do I submit a lead dispute? | EverConnect Portal steps; BPR/FSR coverage area dispute type |
| How do I change my company service areas? | `company-service-areas` article procedures |
| What is the qualification policy? | BPR qualification / verification requirements |

## Rallio platform (`knowledge/rallio-help/`, brands: all)

These answer for any customer brand (and when brand is unknown), because platform help is universal.

| Question | Expect in chunks |
|----------|------------------|
| How do I create and schedule a social post in Rallio? | `creating-a-post` / `how-to-create-and-schedule-a-post` |
| How do I connect social accounts in the Rallio app? | Mobile App `how-to-connect-your-social-accounts` |
| How do I manage my inbox in Rallio? | `managing-your-inbox` |

## Unknown brand

In the Developer panel, apply **Unknown customer** and ask "How do I submit a lead dispute?". The assistant should ask whether the customer works with Five Star Rated or Best Pick Reports rather than answering from either. Platform how-tos (above) may still answer without a brand.

## Vapi squad prompt (manual dashboard)

On **Knowledge & Support Specialist** (and Router if it answers KB on turn one): use `search_knowledge` for Five Star Rated and Best Pick Reports directory member topics. If the result has `brandClarificationRequired: true`, ask which brand the customer works with (`candidateBrands`), then search again naming that brand.
