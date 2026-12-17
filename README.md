# Travel Deal Agent

**Your personal travel-booking agent: it finds the cheapest way to book a trip using what you already have.**

Enter where you're going and when. An AI agent (Claude) searches the live web for flights, hotels and rental cars. It then works out the lowest true cost after counting the perks in your wallet. You get one clear plan: what to book, where to book it, what you'll pay in cash and points, and how much you'll get back.

Most comparison sites show the sticker price. This app answers a harder question: **what is the cheapest option for *me*, given my miles, points, status, cards and memberships?**

### What it considers

- **Cash fares and rates** across aggregators and booking direct, including nearby airports, flexible dates and split tickets.
- **Points and miles:** award prices, transfer partners and cents-per-point value, so you know when to pay with points and when to pay cash.
- **Elite status and memberships:** free bags, upgrades, member rates, Costco/AAA rates and car-rental perks.
- **Certificates and credit-card benefits:** free-night certificates, companion fares, travel credits and rental coverage.
- **Flight passes** like the Frontier GoWild! Pass, priced as taxes and fees, with a backup plan in case seats aren't available.
- **Student discounts** (StudentUniverse, youth fares, young-driver fee waivers), recommended only when they actually win.
- **Cashback portals** such as Rakuten, stacked on top of card rewards, counted in an "effective cost" for each option.

### Highlights

- **Save your wallet once:** frequent-flyer, hotel, car and points programs, cards, passes and memberships are stored locally and applied to every search.
- **Smart search bar:** flights, stays and/or cars in one search, with instant airport and city suggestions (offline, 4,000+ airports, "all airports" options for cities like NYC, London and Tokyo).
- **Watch it work:** live progress as the agent searches, then summary cards with "Book on …" links and the full write-up with booking steps.
- **History:** reopen or re-run any of your last 30 searches.
- **Private by design:** runs on your own computer. Your wallet and history never leave it, except as part of the prompt sent to the Claude API during a search.

## Setup

1. Install dependencies (already done if `node_modules/` exists):
   ```
   npm install
   ```
2. Give it Claude API access, using either option:
   - `ant auth login` (Anthropic CLI browser sign-in), or
   - copy `.env.example` to `.env` and set `ANTHROPIC_API_KEY=...` (create a key at https://platform.claude.com).
   Web search must be enabled for your organization in the Claude Console.
3. Start the app:
   ```
   npm start
   ```
   Then open http://localhost:3000.

## Using it

- **My Wallet** (top right): add your programs, cards and perks once. They're saved to `data/profile.json` and applied to every search. Switch one off to leave it out of a search. Expiring certificates are flagged.
- **Search bar**: choose Flights, Stays and/or Cars. The fields and labels change to match what you picked. Your last trip is remembered.
- **Fine-tune**: stops, bags, hotel area and must-haves, car type, and your strategy (lowest total cost, least cash, or save points).
- **Results**: live progress while the agent works, then a summary of the best plan, one card per category with "Book on …" links, and the full analysis.
- **History**: finished searches are saved to `data/history.json` (the last 30). You can reopen any search or run it again.

## Files

- `server.js`: the web server, profile and history storage, and the agent loop (Claude `claude-opus-5-5` with web search and web fetch, streamed to the page).
- `agent/prompt.js`: the agent's search strategy and report format. Edit this file to change how it searches.
- `public/`: the UI. `js/catalog.js` holds the program lists and the fine-tune options, `js/wallet.js` the wallet panel, and `js/app.js` everything else.
- `public/data/airports.json`: the airport and city list behind the From/To suggestions, built from OurAirports (public domain). To refresh it, run `node scripts/build-airports.mjs`.
- `data/`: your saved wallet and history. Git ignores this folder.

A search usually takes a few minutes. It can run up to 30 web searches and read up to 20 pages, and API cost grows with how much it reads. You can lower the `max_uses` limits in `server.js` to cut cost. Prices are live snapshots, so confirm them at checkout.

## Room for improvement

The app works well as a personal tool, but it has clear limits and plenty of room to grow:

- **Not deployed yet.** For now, the app runs only on your own computer (`npm start`, then http://localhost:3000). A hosted version is planned and will be live soon, so you'll be able to use it from any browser without installing anything.
- **Needs paid API access.** Every search calls the Claude API. Without a key or an `ant auth login` sign-in, searches don't run. A free mode that builds ready-made search links for Google Flights, Kayak and the award sites would make the app useful at no cost.
- **Relies on web search, not booking APIs.** Prices come from what the agent can find and read on public pages. Many fares and award seats only show up after a live search on an airline's site, so results can miss deals or be out of date. Connecting to real fare, hotel and car-rental data feeds would make prices more accurate and complete.
- **Slow and variable cost per search.** A search takes a few minutes and can read dozens of pages. Caching repeat lookups, searching flights, hotels and cars in parallel, and a "quick" mode with fewer searches would cut both time and cost.
- **Simple trips only.** It handles round-trip and one-way flights, but not multi-city trips, open-jaw tickets or several travelers flying from different cities.
- **No price tracking.** It finds the best deal right now. It can't watch a route over time, alert you when a price drops, or tell you to rebook when a hotel or car gets cheaper.
- **Point values are estimates.** Cents-per-point values and cashback rates change often. A settings page to set your own values, and automatic syncing of balances from your accounts, would make the math more precise.
- **The wallet is US-focused.** Most built-in programs, portals and discounts are American. Wider coverage for other regions and currencies would help travelers elsewhere.
- **Single user, single computer.** Data is stored in local JSON files with no accounts, sync or backup. Exporting and importing the wallet, or syncing across devices, would make it easier to use on a phone or a second machine.
- **No automated tests.** Features have been checked by hand and with browser screenshots. A test suite for the server routes, the airport search ranking and the summary parsing would make changes safer.
