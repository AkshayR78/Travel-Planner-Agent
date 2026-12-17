# Travel Deal Agent

A local web app that finds the cheapest flights, hotels and rental cars for a trip. It uses your saved miles, points, status, credit cards, certificates and memberships to lower the price.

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
