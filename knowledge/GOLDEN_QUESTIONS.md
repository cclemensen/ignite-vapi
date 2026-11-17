# Knowledge smoke tests (`search_knowledge`)

Run after deploying a corpus change. On production, ask these in the Render demo (chat or voice). The assistant should call `search_knowledge` and cite steps from synced help, not invent portal names.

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

## Vapi squad prompt (manual dashboard)

On **Knowledge & Support Specialist** (and Router if it answers KB on turn one): use `search_knowledge` for Five Star Rated and Best Pick Reports directory member topics; when FSR and BPR chunks both match, prefer the chunk whose public `source_url` matches the customer's brand.