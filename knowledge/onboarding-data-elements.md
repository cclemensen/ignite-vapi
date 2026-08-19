# Onboarding Data Elements — Agent Knowledge Base

**Purpose.** This is the knowledge the onboarding assistant uses to explain *what* each piece of information is, *why* the team needs it, and *where* the client can find or provide it. Each entry below is a self-contained chunk keyed by its heading so it retrieves cleanly.

**How the agent should use this.**
- Answer "what is X / why do you need X / how do I find X" from the matching entry.
- Prefer walking the user to where the value lives over doing it for them (the agent is answer-only).
- For access items, **granting access to a named email is preferred over sharing passwords** — never ask a user for a password.
- Platform menus change. The click-paths below reflect the current UIs as of **August 2026**. If what the user sees doesn't match, say so plainly and offer to connect them with the onboarding team rather than guessing.
- Where an official page exists, an entry has a **Reference** line: a direct **Access** URL (where the item lives / to log in) and, where available, an official **How-to** link. Verification status (Aug 2026): the **Google Ads, GA4, GTM, Search Console, and Local Services** steps and how-to links were checked against live Google support docs. The **Meta** and **Microsoft Ads** steps are written from product knowledge with stable portal links — their help centers are client-rendered and can't be machine-verified, so have a human confirm those two against the live UI before this goes client-facing. Client-provided items (name, goals, contacts, locations, lead routing) have no external reference — the client simply supplies them.

**Legend.** Each entry ends with: *Provided by* (Agency or Client) · *Source* · *Stored in* (Salesforce or Monday).

> `[onboarding access email]` is a placeholder — replace with the actual address(es) your onboarding team uses to be granted access (e.g. an analytics@ or launch@ address), or templatize per brand.

---

## Kickoff — confirming what we heard

### Company legal name & DBA
- **What:** Your business's full legal entity name, plus any "doing business as" (DBA) name you operate under publicly.
- **Why:** Used on the contract, billing, and when we set up ad and analytics accounts — it has to match your legal and tax records.
- **Where:** On your business registration or Secretary of State filing (legal name) and your storefront/website branding (DBA). If they're the same, just confirm that.
- *Provided by Agency · Source: Agency Contract · Stored in Salesforce*

### Goals / Focus / KPIs
- **What:** What success looks like for you — the outcomes and metrics that matter (leads, phone calls, booked jobs, revenue, return on ad spend, etc.).
- **Why:** Shapes strategy, how campaigns are built, and how we report results back to you.
- **Where:** Usually captured in your proposal/sales conversation. If you're unsure, share your top one to three business objectives for the next few months.
- *Provided by Agency · Source: Rallio Proposal · Stored in Salesforce*

### Primary client contacts (name, phone, email)
- **What:** The main people we'll work with, with name, phone, email, and role. Include a day-to-day contact and, if different, a billing contact.
- **Why:** So we know exactly who to reach for approvals, assets, and updates — and nothing stalls waiting on the wrong person.
- **Where:** You provide this. Pick whoever is most responsive day to day.
- *Provided by Client · Source: Contract · Stored in Salesforce*

### Competitors
- **What:** The businesses you compete with locally and online — three to five names or website URLs.
- **Why:** Informs positioning, keyword strategy, and performance benchmarking.
- **Where:** You provide it. Think about who you lose customers to, or who outranks you in search.
- *Provided by Agency · Source: Rallio Proposal · Stored in Salesforce*

---

## Location information

### Location names / addresses / phone
- **What:** Each location's name, full street address, and phone number.
- **Why:** Powers local ad targeting, your Google Business Profile, call routing, and listing accuracy.
- **Where:** You provide it. Use the exact address and phone as they appear publicly — they must match your existing listings or it hurts local ranking.
- *Provided by Client · Source: Client Input · Stored in Salesforce*

### Location status (existing, upcoming, closed)
- **What:** Whether each location is currently open, opening soon, or closed.
- **Why:** We only advertise active locations, and we can pre-plan launches for upcoming ones.
- **Where:** You tell us per location. For upcoming locations, include the expected open date.
- *Provided by Client · Source: Client Input · Stored in Salesforce*

### Cities, ZIP codes, counties, or service areas
- **What:** The geographic area each location serves.
- **Why:** Defines ad targeting and service-area pages. Too broad wastes budget; too narrow starves you of leads.
- **Where:** You provide it — a list of ZIPs/counties, or a radius (e.g. "25 miles around each store"). A spreadsheet of ZIPs is perfect.
- *Provided by Client · Source: Client Input · Stored in Salesforce*

### Services / products being promoted
- **What:** The specific services or products the campaigns should drive leads for.
- **Why:** Determines ad copy, landing pages, and the keywords we target.
- **Where:** From your contract/scope. List the services you most want to grow.
- *Provided by Agency · Source: Agency Contract · Stored in Salesforce*

### Priority services by location
- **What:** Which services matter most at each location, if they differ.
- **Why:** Lets us weight budget and effort toward your highest-value services in each market.
- **Where:** From your scope. Rank services per location if the priorities aren't the same everywhere.
- *Provided by Agency · Source: Agency Contract · Stored in Salesforce*

### Brand guidelines
- **What:** Your logo files, brand colors, fonts, and any voice or usage rules.
- **Why:** Keeps ads, landing pages, and creative on-brand.
- **Where:** Upload your brand kit or style guide. If you don't have one, send your logo (vector or high-res PNG) and your primary colors (hex codes if you have them).
- *Provided by Client · Source: Client Input · Stored in Monday*

---

## Account access & IDs

### Google Ads Customer ID (CID)
- **What:** A 10-digit number that identifies your Google Ads account, formatted like `123-456-7890`. It is **not** your Gmail address.
- **Why:** We need it to request management access and run/optimize your paid search campaigns.
- **Where:** Sign in at **ads.google.com**. The Customer ID shows at the **top right, next to your account name/email** (click the account name if it's collapsed). Read us the 3-3-4 digit number.
- **Reference:** Access — https://ads.google.com · How-to (official) — https://support.google.com/google-ads/answer/1704344
- *Provided by Client · Source: Client Input · Stored in Salesforce*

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

### Local Services Ads (LSA) ID — if applicable
- **What:** The account/customer ID for your Google **Local Services Ads** (the "Google Screened / Guaranteed" lead ads at the very top of search). Only relevant if you run LSAs.
- **Why:** To manage your LSA leads, budget, and disputes.
- **Where:** Sign in at **ads.google.com/local-services-ads**; the account ID is in your LSA **account settings**. If you're not sure whether you have LSAs, tell us and we'll check for you.
- **Reference:** Access — https://ads.google.com/local-services-ads
- *Provided by Client · Source: Client Input · Stored in Salesforce*

### GA4 access
- **What:** User access to your **Google Analytics 4** property (your website traffic and conversion data).
- **Why:** To measure traffic, conversions, and campaign performance accurately and report on real results.
- **Where:** In **Google Analytics → Admin** (gear, bottom-left) → under the **Property** column → **Property Access Management** → the **"+"** → **Add users** → enter `[onboarding access email]` and give at least **Analyst** (Editor is better). Grant, and you're done.
- **Reference:** Access — https://analytics.google.com · How-to (official) — https://support.google.com/analytics/answer/9305587
- *Provided by Client · Source: Client Input · Stored in Monday*

### GTM access
- **What:** User access to your **Google Tag Manager** container, where your tracking tags live.
- **Why:** To set up and verify conversion tracking (calls, form fills) — the tracking that proves your campaigns are working.
- **Where:** In **Tag Manager** (tagmanager.google.com) → **Admin** → **User Management** (at the container level) → the **"+"** → **Add users** → enter `[onboarding access email]` with **Publish** permission.
- **Reference:** Access — https://tagmanager.google.com · How-to (official) — https://support.google.com/tagmanager/answer/6107011
- *Provided by Client · Source: Client Input · Stored in Monday*

### Google Search Console account access
- **What:** User access to your **Search Console** property (your organic search performance and indexing data).
- **Why:** To monitor search visibility, indexing issues, and keyword performance.
- **Where:** In **Search Console** (search.google.com/search-console) → **Settings** → **Users and permissions** → **Add user** → enter `[onboarding access email]` with **Full** access.
- **Reference:** Access — https://search.google.com/search-console · How-to (official) — https://support.google.com/webmasters/answer/7687615
- *Provided by Client · Source: Client Input · Stored in Monday*

---

## Lead routing & conversion information

### Primary phone numbers for call routing
- **What:** The phone number(s) that leads/calls should ultimately ring to.
- **Why:** So calls generated by ads route to the right line, and so we can set up call tracking on top of them.
- **Where:** You provide the destination number(s) — your main business line, or a specific line per location.
- *Provided by Client · Source: Client Input · Stored in Monday*

### Tracking numbers / call tracking requirements
- **What:** Whether you want call tracking numbers, and any requirements (call recording, a "whisper" message, separate numbers per location).
- **Why:** Call tracking attributes each lead to the campaign that drove it and lets us review call quality.
- **Where:** Tell us whether you want tracking numbers and any preferences — we provision them for you.
- *Provided by Client · Source: Client Input · Stored in Monday*

### Lead notification email addresses
- **What:** The email inbox(es) that should receive lead notifications (form submissions, calls).
- **Why:** So you and your team get every lead in real time and nothing slips.
- **Where:** You provide the inbox(es). Include any team distribution lists so the right people are notified.
- *Provided by Client · Source: Client Input · Stored in Monday*

---

## Additional fields — Socius & Earned Media flows

*These flows collect everything above, plus the items below. Same What / Why / Where conventions.*

### Business background
- **What:** A short overview of your business — what you do, how long you've operated, and what makes you distinct.
- **Why:** Gives the strategy and content team real context so messaging rings true.
- **Where:** You provide it — a few sentences is plenty, or a link to your "About" page.
- *Provided by Agency · Source: Rallio Proposal · Stored in Salesforce*

### Key differentiators / value proposition
- **What:** What sets you apart — your edge, guarantees, or specialties.
- **Why:** Shapes positioning, ad copy, and page content so you stand out.
- **Where:** You provide it. Think about why customers choose you over a competitor.
- *Provided by Agency · Source: Rallio Proposal · Stored in Salesforce*

### Ideal customer
- **What:** The customer you most want more of.
- **Why:** Guides targeting, tone, and which services to promote.
- **Where:** You provide a short description of your best-fit customer.
- *Provided by Agency · Source: Rallio Proposal · Stored in Salesforce*

### Seasonality (slow / peak periods)
- **What:** Whether your business has slow or peak seasons.
- **Why:** Lets us pace budget and campaigns to your demand curve.
- **Where:** You tell us — e.g., "busy May–Sept, slow in winter."
- *Provided by Client · Source: Client Input · Stored in Salesforce*

### Hours of operation
- **What:** Your business hours, per location.
- **Why:** Powers your listings, call-routing windows, and ad scheduling.
- **Where:** You provide them; note any differences by location or season.
- *Provided by Client · Source: Client Input · Stored in Salesforce*

### Imagery preference (upload)
- **What:** The kind of images to use — lifestyle vs. product-focused, and whether stock, manufacturer, your own photos, or a mix.
- **Why:** So creative and web pages look like your brand, not generic.
- **Where:** Upload any photos you want used and tell us your preference. If you have none, we can use stock or manufacturer imagery.
- *Provided by Client · Source: Client Input · Stored in Monday*

### Address or phone changed in the last 2 years?
- **What:** Whether your business address or phone number changed recently — and the previous one if so.
- **Why:** Old addresses/numbers scattered across the web hurt local ranking; we clean them up.
- **Where:** You tell us; include the previous address/number if it changed.
- *Provided by Client · Source: Client Input · Stored in Salesforce*

### Type of business location
- **What:** What kind of location this is — pick all that apply: retail storefront/showroom, office with full-time staff, warehouse, shared/coworking office, residential address, or P.O. box.
- **Why:** Affects how (and whether) your address shows on listings and maps.
- **Where:** You select the option(s) that apply.
- *Provided by Client · Source: Client Input · Stored in Salesforce*

### Permanent signage at this location?
- **What:** Whether there's permanent signage clearly displaying the business name.
- **Why:** Google may require it to verify a physical location.
- **Where:** You tell us; if yes, upload a photo of the signage.
- *Provided by Client · Source: Client Input · Stored in Salesforce*

### Google Business Profile access
- **What:** Manager access to your Google Business Profile (your listing on Search and Maps).
- **Why:** To keep your listing accurate, post updates, and respond to reviews.
- **Where:** At **business.google.com**, open **Business Profile settings → People and access → Add**, enter `[onboarding access email]`, choose **Manager**, and select **Invite**.
- **Reference:** Access — https://business.google.com · How-to (official) — https://support.google.com/business/answer/3403100
- *Provided by Client · Source: Client Input · Stored in Monday*

### Bing / Microsoft Webmaster Tools access
- **What:** User access to your Bing Webmaster Tools (organic search data on the Microsoft/Bing network).
- **Why:** To monitor and improve your visibility in Bing search.
- **Where:** Sign in at **bing.com/webmasters**, open your site → **Settings → Users → Add user**, and add `[onboarding access email]`. If it isn't set up yet, tell us and we'll help.
- **Reference:** Access — https://www.bing.com/webmasters
- *Provided by Client · Source: Client Input · Stored in Monday*

### Social account logins (Meta, Instagram, etc.)
- **What:** Access to your social accounts — preferably by granting a role, not sharing passwords.
- **Why:** To post, run organic social, and connect ad/insight tools.
- **Where:** For Facebook/Instagram, add us in **business.facebook.com → Business settings → People / Partners** and assign a role to your Page and Instagram account. For other networks, grant access or share via a password manager — never email raw passwords.
- **Reference:** Access — https://business.facebook.com/settings
- *Provided by Client · Source: Client Input · Stored in Monday*

### CMS access (website)
- **What:** Editor/Admin access to your website's CMS (e.g., WordPress).
- **Why:** To make on-site changes, add tracking, and optimize pages.
- **Where:** Add `[onboarding access email]` as an Editor/Admin in your CMS, or delegate access. Share credentials only through a secure method — never plain email.
- *Provided by Client · Source: Client Input · Stored in Monday*

### Website accurately represents your products / services?
- **What:** Whether your current site covers everything you offer — and anything missing or no longer offered.
- **Why:** So we promote what you actually sell and drop what you don't.
- **Where:** You tell us what's missing or outdated.
- *Provided by Client · Source: Client Input · Stored in Salesforce*

### Markets where certain services aren't offered
- **What:** Any locations where specific services or products aren't available.
- **Why:** So we don't advertise a service where you can't fulfill it.
- **Where:** You tell us the service + market exceptions.
- *Provided by Client · Source: Client Input · Stored in Salesforce*

### Messaging restrictions
- **What:** Anything we must avoid saying (e.g., "don't reference full-time employees — we use contractors," or "don't reference pediatric care — we don't treat children").
- **Why:** Keeps campaigns compliant and accurate to your business.
- **Where:** You tell us the do-not-say items.
- *Provided by Client · Source: Client Input · Stored in Salesforce*

### Specials or financing
- **What:** Any promotions or financing you offer, how often they change, and whether there's a calendar we can follow.
- **Why:** So campaigns feature current offers and refresh on schedule.
- **Where:** You share the offers and any promo calendar.
- *Provided by Client · Source: Client Input · Stored in Salesforce*
