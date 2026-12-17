// Builds public/data/airports.json, the offline list behind the From/To suggestions.
// Source: OurAirports (public domain), https://ourairports.com/data/
//
// Usage:
//   node scripts/build-airports.mjs                 (downloads the latest CSV)
//   node scripts/build-airports.mjs path/to/airports.csv

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, "..", "public", "data", "airports.json");
const SOURCE = "https://davidmegginson.github.io/ourairports-data/airports.csv";

// Parse CSV with quoted fields.
function parseCsv(text) {
  const rows = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c !== "\r") field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

// IATA metropolitan-area codes that cover several airports.
const METROS = [
  ["NYC", "New York", "US", ["JFK", "LGA", "EWR"]],
  ["LON", "London", "GB", ["LHR", "LGW", "STN", "LTN", "LCY", "SEN"]],
  ["PAR", "Paris", "FR", ["CDG", "ORY", "BVA"]],
  ["TYO", "Tokyo", "JP", ["HND", "NRT"]],
  ["OSA", "Osaka", "JP", ["KIX", "ITM", "UKB"]],
  ["SEL", "Seoul", "KR", ["ICN", "GMP"]],
  ["BJS", "Beijing", "CN", ["PEK", "PKX"]],
  ["CHI", "Chicago", "US", ["ORD", "MDW"]],
  ["WAS", "Washington", "US", ["IAD", "DCA", "BWI"]],
  ["MIL", "Milan", "IT", ["MXP", "LIN", "BGY"]],
  ["ROM", "Rome", "IT", ["FCO", "CIA"]],
  ["STO", "Stockholm", "SE", ["ARN", "BMA", "NYO"]],
  ["MOW", "Moscow", "RU", ["SVO", "DME", "VKO"]],
  ["YTO", "Toronto", "CA", ["YYZ", "YTZ"]],
  ["SAO", "São Paulo", "BR", ["GRU", "CGH", "VCP"]],
  ["RIO", "Rio de Janeiro", "BR", ["GIG", "SDU"]],
  ["BUE", "Buenos Aires", "AR", ["EZE", "AEP"]],
  ["JKT", "Jakarta", "ID", ["CGK", "HLP"]],
  ["DTT", "Detroit", "US", ["DTW"]],
];

async function main() {
  const src = process.argv[2];
  const text = src ? fs.readFileSync(src, "utf8") : await (await fetch(SOURCE)).text();
  const [header, ...rows] = parseCsv(text);
  const col = Object.fromEntries(header.map((h, i) => [h, i]));

  const SIZE = { large_airport: 3, medium_airport: 2, small_airport: 1 };
  const airports = [];
  const seen = new Set();
  for (const r of rows) {
    const iata = (r[col.iata_code] || "").trim().toUpperCase();
    const type = r[col.type];
    const scheduled = r[col.scheduled_service] === "yes";
    if (!/^[A-Z]{3}$/.test(iata) || seen.has(iata)) continue;
    if (!SIZE[type]) continue;
    if (type === "small_airport" && !scheduled) continue;
    if (type === "medium_airport" && !scheduled) continue;
    seen.add(iata);
    const keywords = (r[col.keywords] || "").split(",").map((k) => k.trim()).filter((k) => k && k.length < 40).slice(0, 4).join(", ");
    // [code, airport name, city, country code, region, size (3 large, 2 medium, 1 small), keywords]
    airports.push([iata, r[col.name], r[col.municipality] || "", r[col.iso_country], (r[col.iso_region] || "").split("-")[1] || "", SIZE[type] + (scheduled ? 0 : -1), keywords]);
  }
  airports.sort((a, b) => b[5] - a[5] || a[0].localeCompare(b[0]));

  const metros = METROS.filter(([, , , codes]) => codes.filter((c) => seen.has(c)).length > 1)
    .map(([code, city, country, codes]) => [code, city, country, codes.filter((c) => seen.has(c))]);

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ source: "OurAirports (public domain)", built: new Date().toISOString().slice(0, 10), metros, airports }));
  console.log(`Wrote ${airports.length} airports and ${metros.length} metro areas to ${path.relative(process.cwd(), OUT)} (${Math.round(fs.statSync(OUT).size / 1024)} KB)`);
}

main().catch((e) => { console.error(e); process.exit(1); });
