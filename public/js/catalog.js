// Data that drives the UI: benefit categories, popular programs, and the search options.

export const CATEGORIES = [
  {
    id: "airline", label: "Airline miles", icon: "plane", color: "#2563eb",
    hint: "Frequent flyer programs and elite status",
    balanceLabel: "Miles balance", balancePh: "e.g. 85,000",
    statuses: ["Member", "Silver", "Gold", "Platinum", "Top tier (1K, Exec Platinum, Diamond…)"],
    programs: ["United MileagePlus", "American AAdvantage", "Delta SkyMiles", "Alaska Atmos Rewards", "Southwest Rapid Rewards",
      "JetBlue TrueBlue", "Air Canada Aeroplan", "British Airways Club", "Air France-KLM Flying Blue", "Virgin Atlantic Flying Club",
      "Emirates Skywards", "Qatar Privilege Club", "Singapore KrisFlyer", "Cathay Asia Miles", "ANA Mileage Club",
      "Turkish Miles&Smiles", "Avianca LifeMiles", "Lufthansa Miles & More", "Etihad Guest", "Qantas Frequent Flyer"],
  },
  {
    id: "pass", label: "Flight pass", icon: "ticket", color: "#15803d",
    hint: "All-you-can-fly passes and fare clubs",
    balanceLabel: null,
    statuses: ["Annual pass", "Seasonal pass", "Fare club member"],
    programs: ["Frontier GoWild! Pass", "Frontier Discount Den", "Alaska Flight Pass", "Breeze Breezy Rewards"],
  },
  {
    id: "points", label: "Transferable points", icon: "coins", color: "#7c3aed",
    hint: "Bank points you can move to airlines and hotels",
    balanceLabel: "Points balance", balancePh: "e.g. 120,000",
    statuses: [],
    programs: ["Amex Membership Rewards", "Chase Ultimate Rewards", "Citi ThankYou Points", "Capital One Miles", "Bilt Rewards", "Wells Fargo Rewards"],
  },
  {
    id: "hotel", label: "Hotel loyalty", icon: "bed", color: "#0d9488",
    hint: "Hotel points and elite status",
    balanceLabel: "Points balance", balancePh: "e.g. 210,000",
    statuses: ["Member", "Silver", "Gold", "Platinum", "Top tier (Globalist, Diamond, Titanium…)"],
    programs: ["Marriott Bonvoy", "Hilton Honors", "World of Hyatt", "IHG One Rewards", "Wyndham Rewards", "Choice Privileges",
      "Accor ALL", "Best Western Rewards", "Radisson Rewards", "Hotels.com One Key", "Booking.com Genius"],
  },
  {
    id: "car", label: "Car rental", icon: "car", color: "#ea580c",
    hint: "Rental loyalty programs and status",
    balanceLabel: "Points / free days", balancePh: "e.g. 1,200 points",
    statuses: ["Member", "Five Star / Executive", "President's Circle / Executive Elite"],
    programs: ["Hertz Gold Plus Rewards", "National Emerald Club", "Avis Preferred", "Enterprise Plus", "Sixt ONE", "Budget Fastbreak", "Alamo Insiders"],
  },
  {
    id: "card", label: "Credit card", icon: "card", color: "#334155",
    hint: "Cards with travel perks, credits or rental insurance",
    balanceLabel: null,
    statuses: [],
    programs: ["Chase Sapphire Preferred", "Chase Sapphire Reserve", "Amex Platinum", "Amex Gold", "Capital One Venture X",
      "Capital One Venture", "Citi Strata Premier", "Bilt Mastercard", "United Explorer Card", "Delta SkyMiles Gold Amex",
      "Southwest Rapid Rewards Card", "Marriott Bonvoy Boundless", "Hilton Honors Aspire", "World of Hyatt Card", "IHG Premier Card"],
  },
  {
    id: "cert", label: "Certificate or voucher", icon: "ticket", color: "#db2777",
    hint: "Companion fares, free nights, travel credits",
    balanceLabel: "Value or count", balancePh: "e.g. 1 night up to 35k, or $250",
    statuses: [],
    programs: ["Delta Companion Certificate", "Alaska Companion Fare", "Southwest Companion Pass", "Hilton Free Night", "Marriott Free Night",
      "Hyatt Free Night", "IHG Anniversary Night", "Airline travel credit", "Hotel credit", "Upgrade certificate"],
  },
  {
    id: "cashback", label: "Cashback portal", icon: "percent", color: "#bf1e2e",
    hint: "Rakuten and other shopping portals",
    balanceLabel: "Pending / available cash back", balancePh: "e.g. $42.50 pending",
    statuses: ["Earning cash back", "Earning Amex MR points"],
    programs: ["Rakuten", "TopCashback", "Capital One Shopping", "BeFrugal", "United MileagePlus Shopping", "AAdvantage eShopping", "Delta SkyMiles Shopping", "Chase Shop through Chase"],
  },
  {
    id: "membership", label: "Membership or discount", icon: "tag", color: "#b45309",
    hint: "Costco, AAA, corporate or student rates",
    balanceLabel: null,
    statuses: [],
    programs: ["Costco", "AAA", "AARP", "USAA", "Corporate discount code", "Government / military", "Student"],
  },
];

export const catById = (id) => CATEGORIES.find((c) => c.id === id) || CATEGORIES[0];

// Map the category names used by the first version of the app.
export function legacyCategory(label = "") {
  const l = label.toLowerCase();
  if (l.includes("pass")) return "pass";
  if (l.includes("airline")) return "airline";
  if (l.includes("transfer")) return "points";
  if (l.includes("hotel")) return "hotel";
  if (l.includes("car")) return "car";
  if (l.includes("credit")) return "card";
  if (l.includes("cashback") || l.includes("cash back")) return "cashback";
  if (l.includes("certif") || l.includes("voucher")) return "cert";
  return "membership";
}

export const MODES = [
  { id: "flights", label: "Flights", icon: "plane" },
  { id: "hotels", label: "Stays", icon: "bed" },
  { id: "car", label: "Cars", icon: "car" },
];

// Fine-tune options, rendered by app.js. Each group shows only when its mode is on.
export const TUNE = {
  flights: {
    title: "Flights", icon: "plane",
    fields: [
      { k: "flexDays", label: "Date flexibility", type: "seg", opts: [["", "Exact"], ["1", "±1 day"], ["3", "±3 days"], ["7", "±1 week"]] },
      { k: "maxStops", label: "Stops", type: "seg", opts: [["Any", "Any"], ["Nonstop only", "Nonstop"], ["1 stop", "≤1 stop"]] },
      { k: "bags", label: "Checked bags per person", type: "stepper", min: 0, max: 3 },
      { k: "nearbyAirports", label: "Include nearby airports", type: "switch" },
      { k: "airlinePrefs", label: "Airline preferences", type: "text", ph: "e.g. Star Alliance, no basic economy" },
    ],
  },
  hotels: {
    title: "Stay", icon: "bed",
    fields: [
      { k: "hotelArea", label: "Area or landmark", type: "text", ph: "e.g. Shinjuku, near the convention center" },
      { k: "minStars", label: "Minimum rating", type: "seg", opts: [["", "Any"], ["3", "3★+"], ["4", "4★+"], ["5", "5★"]] },
      { k: "hotelMustHaves", label: "Must-haves", type: "multi", opts: ["Free cancellation", "Breakfast", "Free parking", "Pool", "Gym", "Kitchen", "Pet friendly"] },
      { k: "rentalsOk", label: "Consider vacation rentals", type: "switch" },
    ],
  },
  car: {
    title: "Car", icon: "car",
    fields: [
      { k: "carPickup", label: "Pick-up location", type: "text", ph: "Destination airport", places: true },
      { k: "carDropoff", label: "Drop-off location", type: "text", ph: "Same as pick-up", places: true },
      { k: "carPickupTime", label: "Pick-up time", type: "time", half: true },
      { k: "carDropoffTime", label: "Drop-off time", type: "time", half: true },
      { k: "carClass", label: "Car type", type: "pick", opts: ["Cheapest available", "Compact", "Midsize", "Full-size", "SUV", "Minivan"] },
      { k: "driverAge", label: "Driver age", type: "stepper", min: 18, max: 99 },
    ],
  },
};

export const GOALS = [
  { id: "total", icon: "sparkles", title: "Lowest total cost", text: "Cash plus a fair value for points used", prompt: "Lowest total cost (cash + fair value of points)" },
  { id: "cash", icon: "wallet", title: "Least cash", text: "Spend points freely to keep money in pocket", prompt: "Lowest cash out of pocket (use points freely)" },
  { id: "save", icon: "coins", title: "Save my points", text: "Pay cash unless a redemption is exceptional", prompt: "Save my points (cash only unless the redemption is exceptional)" },
];

export const DEFAULT_TRIP = {
  modes: { flights: true, hotels: true, car: false },
  tripType: "Round trip",
  origin: "", destination: "", departDate: "", returnDate: "",
  adults: 1, children: 0, rooms: 1, cabin: "Economy",
  flexDays: "", maxStops: "Any", bags: 1, nearbyAirports: true, airlinePrefs: "",
  hotelArea: "", minStars: "3", hotelMustHaves: [], rentalsOk: false,
  carPickup: "", carDropoff: "", carPickupTime: "10:00", carDropoffTime: "10:00", carClass: "Cheapest available", driverAge: 30,
  goal: "total", transferOk: true, refundable: false, cashback: true, student: false, notes: "",
};
