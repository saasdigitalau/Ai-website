export interface WebsiteData {
  html: string;
  metadata: {
    name: string;
    description: string;
    businessType: string;
    primaryColor: string;
    secondaryColor: string;
    fontFamily: string;
    logoText: string;
  };
}

// Descriptions are typed by hand and usually arrive as a fragment ("a local real
// estate agent in Port Kennedy helping people buy and sell homes"). Dropped into
// a paragraph as-is it ran on from the business name with no punctuation, so it
// is normalised to a sentence: capital first letter, trailing full stop.
function asSentence(text: string): string {
  const trimmed = (text || "").trim();
  if (!trimmed) return "";
  const capitalised = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  return /[.!?]$/.test(capitalised) ? capitalised : `${capitalised}.`;
}

// Templates open the About paragraph with the business name ("Joe's Cafe. A
// family cafe in Bondi."). When the description named no business the name is
// the honest placeholder, and that prefix reads as a stutter ("Your Business
// Name. A family dentist in Parramatta."), so the description stands alone.
function aboutWithName(name: string, desc: string): string {
  const sentence = asSentence(desc);
  if (!sentence) return "";
  return /^Your\b/.test((name || "").trim()) ? sentence : `${name}. ${sentence}`;
}

// Words that introduce a place in a hand-typed description ("servicing Joondalup",
// "in Parramatta", "around Morley"), in the order they are tried. An explicit
// service phrase is the strongest signal, so "An electrician in Perth …
// Servicing Joondalup, Morley" reads its suburbs from "Servicing" rather than
// from the city that merely locates the business. Bare "in"/"near" come last:
// they say where the business is, not where it works, so they are only used when
// nothing better in the text names an area.
const AREA_INTROS = [
  "servicing", "service", "serves", "covering", "covers", "cover",
  "around", "across", "throughout", "based in", "located in", "in", "near"
];

// Capitalised words that are never a place: a new sentence after the area
// ("... in Bondi. We fix leaks") must not be read as more suburbs.
const NOT_A_PLACE = new Set([
  "We", "Our", "Us", "The", "A", "An", "I", "My", "Me", "You", "Your", "They",
  "It", "This", "That", "These", "Those", "All", "Every", "No", "Yes", "Call",
  "Contact", "Free", "Get", "Book", "Email", "Phone", "Open",
  "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"
]);

// Australian state abbreviations close a place name rather than being one:
// "Sydney NSW" gives "Sydney".
const AU_STATES = new Set(["NSW", "VIC", "QLD", "WA", "SA", "TAS", "ACT", "NT"]);

// The suburbs a description actually names. Nothing is guessed: a description
// that names no area returns an empty list and the caller keeps its [Suburb]
// placeholders. "A Perth electrician servicing Joondalup and Morley" gives the
// two suburbs; "a family dentist" gives none.
function extractSuburbs(description: string): string[] {
  const text = (description || "").replace(/\s+/g, " ").trim();
  if (!text) return [];

  // Intros are tried in priority order, not by where they sit in the text, and
  // the first one that actually names an area wins. A "Servicing Joondalup,
  // Morley" late in the description therefore beats an earlier "in Perth".
  for (const intro of AREA_INTROS) {
    const re = new RegExp(`\\b${intro}\\s+`, "gi");
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const at = m.index + m[0].length;
      if (!/^[A-Z]/.test(text.slice(at))) continue;
      const areas = areasFrom(text.slice(at));
      if (areas.length) return areas.slice(0, 6);
    }
  }

  return [];
}

// Reads the run of capitalised place words that opens `rest`, stopping at the
// first word that is not a place ("… Joondalup, Morley and the northern
// suburbs." gives the two suburbs). Nothing is guessed.
function areasFrom(rest: string): string[] {
  const areas: string[] = [];
  let current: string[] = [];
  const flush = () => {
    if (current.length) areas.push(current.join(" "));
    current = [];
  };

  for (const raw of rest.split(" ")) {
    const endsSentence = /[.!?]$/.test(raw);
    // A comma ends one area and starts the next: "Joondalup, Morley" is two
    // chips, while "Port Kennedy" (no comma) stays one.
    const endsArea = /,$/.test(raw);
    const word = raw.replace(/^[("\u201c'[]+/, "").replace(/[)"\u201d',.;:!?\]]+$/, "");
    if (!word) {
      flush();
      continue;
    }
    const lower = word.toLowerCase();
    if (lower === "and" || lower === "or" || lower === "&" || lower === "/") {
      flush();
      continue;
    }
    if (word.length <= 3 && AU_STATES.has(word.toUpperCase())) {
      flush();
      continue;
    }
    if (!/^[A-Z]/.test(word) || NOT_A_PLACE.has(word)) {
      flush();
      break;
    }
    current.push(word);
    if (endsArea || current.length >= 3) flush();
    if (endsSentence) break;
  }
  flush();

  return areas;
}

// Suburbs as a sentence fragment: "Joondalup", "Joondalup and Morley",
// "Joondalup, Morley and Rockingham". With no suburb named the caller's
// placeholder is used instead, so no area is ever invented.
function areaPhrase(areas: string[], fallback: string): string {
  if (!areas.length) return fallback;
  if (areas.length === 1) return areas[0];
  return `${areas.slice(0, -1).join(", ")} and ${areas[areas.length - 1]}`;
}

// One `trades` template, three variants. Electricians, plumbers and builders want
// the same shape of site — call-out strip, service cards, service area, licence
// details, photos of past jobs — but different service names and hero line, so the
// variant is picked from the description instead of duplicating the whole template.
type TradeVariant = "electrical" | "plumbing" | "building";

const TRADE_VARIANT_KEYWORDS: Record<TradeVariant, string[]> = {
  electrical: ["electrician", "electrical", "sparky", "solar"],
  plumbing: ["plumber", "plumbing", "blocked drain", "gas fit", "gasfitting", "hot water"],
  building: ["builder", "building", "construction", "renovation", "extension", "carpenter", "concreting", "tiling", "roofing", "landscap", "painter", "painting", "handyman", "deck"],
};

function pickTradeVariant(description: string): TradeVariant {
  const lower = (description || "").toLowerCase();
  for (const variant of ["electrical", "plumbing", "building"] as TradeVariant[]) {
    if (TRADE_VARIANT_KEYWORDS[variant].some((kw) => lower.includes(kw))) return variant;
  }
  // "tradesman"/"trade" match the template without naming a trade — building is
  // the broadest wording, so it is the least wrong guess.
  return "building";
}

const TRADE_VARIANTS: Record<TradeVariant, {
  badge: string;
  heroLine: string;
  services: { title: string; desc: string; icon: string }[];
}> = {
  electrical: {
    badge: "Electrical",
    heroLine: "Switchboards, lighting, fault finding and new wiring, quoted before we start.",
    services: [
      { title: "Switchboard upgrades", icon: "fa-bolt", desc: "Older fuse boxes replaced with safety switches and modern circuit protection." },
      { title: "Safety inspections", icon: "fa-clipboard-check", desc: "Wiring, power points and switchboards checked, with a written list of anything that needs fixing." },
      { title: "New installations", icon: "fa-plug", desc: "Power points, circuits and lighting for new rooms, sheds, garages and fit-outs." },
      { title: "Lighting design", icon: "fa-lightbulb", desc: "Indoor and outdoor lighting planned around how you actually use the space." },
      { title: "Fault finding", icon: "fa-screwdriver-wrench", desc: "Tripping circuits and dead power points traced and repaired." },
      { title: "Solar-ready wiring", icon: "fa-solar-panel", desc: "Switchboard capacity and cabling prepared so panels can be added later." },
    ],
  },
  plumbing: {
    badge: "Plumbing & gas",
    heroLine: "Blocked drains, hot water, leaks and gas fitting, quoted before we start.",
    services: [
      { title: "Blocked drains", icon: "fa-toilet", desc: "Drains cleared and camera-checked so you know what caused the blockage." },
      { title: "Hot water systems", icon: "fa-temperature-high", desc: "Repairs and replacements for gas, electric and heat-pump units." },
      { title: "Leaks and repairs", icon: "fa-droplet", desc: "Leaking taps, toilets and pipes found and fixed before they cause damage." },
      { title: "Gas fitting", icon: "fa-fire-flame-simple", desc: "Gas appliance installation, servicing and leak testing." },
      { title: "Bathroom renovations", icon: "fa-shower", desc: "Rough-in and fit-off plumbing for bathroom and laundry renovations." },
      { title: "New connections", icon: "fa-faucet-drip", desc: "Water, sewer and stormwater connections for new builds and extensions." },
    ],
  },
  building: {
    badge: "Building & renovations",
    heroLine: "Renovations, extensions and new builds, quoted before we start.",
    services: [
      { title: "Renovations", icon: "fa-hammer", desc: "Kitchens, bathrooms and whole-of-home renovations managed from demolition to handover." },
      { title: "Extensions", icon: "fa-house-chimney", desc: "Single and double-storey extensions tied into the existing structure." },
      { title: "New builds", icon: "fa-house", desc: "New homes built from slab to handover against an agreed scope of work." },
      { title: "Repairs and maintenance", icon: "fa-screwdriver-wrench", desc: "Structural repairs, patching and general maintenance jobs, big or small." },
      { title: "Decks and pergolas", icon: "fa-tree", desc: "Timber and composite decks, pergolas and carports built to plan." },
      { title: "Project management", icon: "fa-clipboard-list", desc: "Trades, approvals and timelines coordinated so you deal with one builder." },
    ],
  },
};

// One `legal` template, two variants. A law firm and an accounting practice want
// the same page shape — practice areas, how a matter runs, credentials, fees,
// office — but different practice-area names and credential wording, so the
// variant is picked from the description instead of duplicating the template.
type LegalVariant = "legal" | "accounting";

const LEGAL_VARIANT_KEYWORDS: Record<LegalVariant, string[]> = {
  legal: ["solicitor", "lawyer", "law firm", "law practice", "legal practice", "conveyanc", "barrister", "family law", "wills", "estate planning", "litigation", "legal advice", "legal services"],
  accounting: ["accountant", "accounting", "bookkeep", "tax agent", "tax return", "chartered accountant", "cpa", "payroll", "bas agent", "bas lodgement", "auditor"],
};

function pickLegalVariant(description: string): LegalVariant {
  const lower = (description || "").toLowerCase();
  for (const variant of ["legal", "accounting"] as LegalVariant[]) {
    if (LEGAL_VARIANT_KEYWORDS[variant].some((kw) => lower.includes(kw))) return variant;
  }
  // Matched the template without naming a practice — solicitors are the broader
  // reading of "legal & accounting", so legal is the least wrong guess.
  return "legal";
}

const LEGAL_VARIANTS: Record<LegalVariant, {
  badge: string;
  heroLine: string;
  credentialsHeading: string;
  credentialItems: { label: string; value: string }[];
  practiceAreas: { title: string; desc: string; icon: string }[];
}> = {
  legal: {
    badge: "Solicitors & conveyancing",
    heroLine: "Conveyancing, family law, wills and estates, and business matters, explained in plain language.",
    credentialsHeading: "Qualified and accountable",
    credentialItems: [
      { label: "Practising certificate", value: "[Your practising certificate]" },
      { label: "ABN", value: "[Your ABN]" },
      { label: "Professional body", value: "[Your professional body membership]" },
      { label: "In practice", value: "[Years in practice]" },
    ],
    practiceAreas: [
      { title: "Conveyancing", icon: "fa-file-signature", desc: "Contracts, searches and settlement for buying or selling a property, with each step explained as it happens." },
      { title: "Family law", icon: "fa-people-roof", desc: "Separation, parenting arrangements and property matters, working towards agreement before court where that is possible." },
      { title: "Wills & estates", icon: "fa-scroll", desc: "Wills, powers of attorney and probate, drafted around what you want to happen." },
      { title: "Employment", icon: "fa-briefcase", desc: "Contracts, unfair dismissal and workplace disputes for employers and employees." },
      { title: "Business law", icon: "fa-building", desc: "Company setup, commercial contracts, leases and shareholder agreements for small businesses." },
      { title: "Dispute resolution", icon: "fa-gavel", desc: "Letters of demand, mediation and court work when a disagreement cannot be settled between the parties." },
    ],
  },
  accounting: {
    badge: "Accountants & bookkeepers",
    heroLine: "Tax returns, bookkeeping and BAS, company setup and business advisory, explained in plain language.",
    credentialsHeading: "Registered and accountable",
    credentialItems: [
      { label: "Registration", value: "[Your registration type]" },
      { label: "ABN", value: "[Your ABN]" },
      { label: "Professional body", value: "[Your professional body membership]" },
      { label: "In practice", value: "[Years in practice]" },
    ],
    practiceAreas: [
      { title: "Tax returns", icon: "fa-file-invoice-dollar", desc: "Individual and business returns prepared and lodged, with the records needed listed up front." },
      { title: "Bookkeeping & BAS", icon: "fa-calculator", desc: "Regular bookkeeping and BAS lodgement, so the figures are current before year end." },
      { title: "Company & trust setup", icon: "fa-sitemap", desc: "Company, trust and ABN registrations set up, with the structure explained in plain language." },
      { title: "Payroll", icon: "fa-money-check-dollar", desc: "Payroll processing, superannuation and payroll reporting for your team." },
      { title: "Business advisory", icon: "fa-chart-line", desc: "Cash flow, budgeting and structure reviews when you are making a decision about the business." },
      { title: "Audit support", icon: "fa-magnifying-glass-dollar", desc: "Records and reconciliations prepared for an audit or a review, with what is needed listed clearly." },
    ],
  },
};

// One `portfolio` template, three variants. A photographer, a celebrant and a venue
// want the same gallery-first page shape — gallery, packages, how booking works,
// approach, where I work, contact — but different packages, call to action and hire
// detail block, so the variant is picked from the description instead of duplicating
// the whole template.
type PortfolioVariant = "photographer" | "celebrant" | "venue";

// Multi-word or unambiguous wording only. Bare "photo", "venue", "studio", "space",
// "event", "wedding", "hire", "booking" and "services" are deliberately absent: they
// would swallow restaurants with function rooms, generic studios and event catering,
// which must keep falling through to `general`.
const PORTFOLIO_VARIANT_KEYWORDS: Record<PortfolioVariant, string[]> = {
  photographer: ["photographer", "photography", "photo studio", "portrait photographer", "wedding photographer", "headshot", "portrait session"],
  celebrant: ["celebrant", "marriage celebrant", "wedding celebrant", "funeral celebrant", "naming ceremony", "vow renewal"],
  venue: ["wedding venue", "function room", "function centre", "function center", "event space", "reception venue", "venue hire", "hire the venue"],
};

function pickPortfolioVariant(description: string): PortfolioVariant {
  const lower = (description || "").toLowerCase();
  for (const variant of ["photographer", "celebrant", "venue"] as PortfolioVariant[]) {
    if (PORTFOLIO_VARIANT_KEYWORDS[variant].some((kw) => lower.includes(kw))) return variant;
  }
  // Matched the template without naming which — photography is the broadest reading
  // of "portfolio businesses", so photographer is the least wrong guess.
  return "photographer";
}

const PORTFOLIO_VARIANTS: Record<PortfolioVariant, {
  badge: string;
  heroLine: string;
  cta: string;
  galleryHeading: string;
  galleryTag: string;
  packages: { title: string; desc: string; icon: string }[];
  bookingSteps: { title: string; desc: string }[];
  approachHeading: string;
  approachLine: string;
  areaEyebrow: string;
  areaLead: string;
  areaNote: string;
  hireDetails?: { eyebrow: string; heading: string; note: string; items: { label: string; value: string }[] };
}> = {
  photographer: {
    badge: "Photography",
    heroLine: "Weddings, portraits and events, photographed in [Suburb] and surrounds.",
    cta: "Check availability",
    galleryHeading: "Recent work",
    galleryTag: "Photograph",
    packages: [
      { title: "Half-day coverage", icon: "fa-camera", desc: "Up to [Your hours] on the day for a ceremony, portrait session or event, with the edited photographs delivered afterwards." },
      { title: "Full-day coverage", icon: "fa-camera-retro", desc: "Coverage from preparation through to the end of the day, with the edited photographs delivered afterwards." },
      { title: "Portrait session", icon: "fa-image-portrait", desc: "A shorter studio or outdoor session for headshots, couples or family photographs, with the edited photographs delivered afterwards." },
    ],
    bookingSteps: [
      { title: "Enquire", desc: "Send your date, the location and what you have in mind, and you get a reply with availability." },
      { title: "Date and quote confirmed", desc: "The package, the coverage and the price are agreed in writing before anything is locked in." },
      { title: "Booking secured", desc: "A deposit and a signed agreement secure the date, and the shoot is planned from there." },
    ],
    approachHeading: "How I work",
    approachLine: "Every booking is planned around your date, the location and what you want the photographs for, so nothing on the day is improvised.",
    areaEyebrow: "Where I work",
    areaLead: "Based in [Suburb], working across [Suburb 2] and surrounds",
    areaNote: "Placeholder suburbs — replace with the areas you work in. Travel outside [Suburb] is quoted with the package, and sessions run by appointment.",
  },
  celebrant: {
    badge: "Marriage & funeral celebrancy",
    heroLine: "Marriage, funeral and naming ceremonies, written with you and held in [Suburb] and surrounds.",
    cta: "Enquire about your date",
    galleryHeading: "Recent ceremonies",
    galleryTag: "Ceremony",
    packages: [
      { title: "Marriage ceremony", icon: "fa-ring", desc: "The ceremony written with you, a run-through before the day, and the paperwork lodged after the ceremony." },
      { title: "Funeral or memorial service", icon: "fa-dove", desc: "A service written with the family, with help preparing the eulogy and the order of service, held where the family chooses." },
      { title: "Naming ceremony", icon: "fa-baby", desc: "A welcome for a new child, written with the family and held wherever suits you." },
    ],
    bookingSteps: [
      { title: "Enquire about your date", desc: "Send your date and the kind of ceremony, and you get a reply confirming whether the date is free." },
      { title: "Date and quote confirmed", desc: "We talk through the ceremony you want, and the date and the price are confirmed in writing." },
      { title: "Booking secured", desc: "The booking is secured and the notice and paperwork requirements are set out for you." },
    ],
    approachHeading: "How I work",
    approachLine: "Ceremonies are written with you — the words are yours, and there is a run-through before the day.",
    areaEyebrow: "Where I work",
    areaLead: "Based in [Suburb], officiating in [Suburb 2] and surrounds",
    areaNote: "Placeholder suburbs — replace with the areas you travel to. [Your notice period] is needed before a date can be confirmed.",
  },
  venue: {
    badge: "Venue hire",
    heroLine: "A [Suburb] venue for weddings, parties and functions, with capacity and hire details confirmed on enquiry.",
    cta: "Check availability",
    galleryHeading: "The venue",
    galleryTag: "Venue",
    packages: [
      { title: "Ceremony and reception", icon: "fa-champagne-glasses", desc: "Hire of the ceremony space and the reception room, with tables and seating set up as agreed." },
      { title: "Function hire", icon: "fa-calendar-check", desc: "Hire of the function room for an agreed period, with the layout and access times confirmed beforehand." },
      { title: "Exclusive-use day", icon: "fa-key", desc: "Exclusive use of the venue for the day, including set-up and pack-down time." },
    ],
    bookingSteps: [
      { title: "Enquire", desc: "Send your date, your guest numbers and what the event is, and you get a reply with availability." },
      { title: "Inspection and quote", desc: "Come and look through the venue, and the hire period and the price are confirmed in writing." },
      { title: "Booking secured", desc: "A deposit and a signed hire agreement secure the date." },
    ],
    approachHeading: "About the venue",
    approachLine: "Hire is arranged around your date, your guest numbers and how you want the room set up.",
    areaEyebrow: "Where to find us",
    areaLead: "At [Suburb], with guests travelling from [Suburb 2] and surrounds",
    areaNote: "Placeholder suburbs — replace with your own location and the areas your guests travel from. Access times are confirmed with the hire agreement.",
    // Capacity and hire terms are placeholders. Nothing here is invented: the venue
    // types in its own capacity, hire period, inclusions and deposit terms.
    hireDetails: {
      eyebrow: "Hire details",
      heading: "Capacity and hire",
      note: "Placeholder details — replace with your own capacity, hire periods, inclusions and deposit terms.",
      items: [
        { label: "Capacity", value: "[Your capacity]" },
        { label: "Hire period", value: "[Your hire period]" },
        { label: "Included", value: "[What's included]" },
        { label: "Deposit", value: "[Your deposit terms]" },
      ],
    },
  },
};

// One `health` template, two variants. An allied health practice and a veterinary
// clinic want the same appointment-led page shape — appointment types, the team,
// what to expect, fees and rebates, location and hours — but different appointment
// names, fee wording and after-hours handling, so the variant is picked from the
// description instead of duplicating the whole template.
type HealthVariant = "allied" | "vet";

// Named professions and multi-word clinic wording only. Bare "health", "clinic",
// "care", "therapy", "vet", "medical", "doctor" and "services" are deliberately
// absent: they would swallow a medical centre, a childcare centre and every generic
// "services" business, which must keep falling through to their own template.
const HEALTH_VARIANT_KEYWORDS: Record<HealthVariant, string[]> = {
  allied: ["physiotherapist", "physiotherapy", "physio", "chiropractor", "chiropractic", "osteopath", "podiatrist", "podiatry", "myotherapist", "remedial massage", "occupational therapist", "speech pathologist", "psychologist", "dietitian", "allied health", "medical clinic", "medical practice"],
  vet: ["veterinary clinic", "vet clinic", "veterinarian", "animal hospital", "vet hospital", "veterinary surgeon", "veterinary practice", "vet practice"],
};

function pickHealthVariant(description: string): HealthVariant {
  const lower = (description || "").toLowerCase();
  for (const variant of ["allied", "vet"] as HealthVariant[]) {
    if (HEALTH_VARIANT_KEYWORDS[variant].some((kw) => lower.includes(kw))) return variant;
  }
  // Matched the template without naming a profession — allied health is the broader
  // reading of "allied health & veterinary", so allied is the least wrong guess.
  return "allied";
}

const HEALTH_VARIANTS: Record<HealthVariant, {
  badge: string;
  heroLine: string;
  appointmentHeading: string;
  appointmentNote: string;
  appointments: { title: string; desc: string; icon: string }[];
  teamEyebrow: string;
  teamHeading: string;
  teamNote: string;
  teamIcon: string;
  stepsNote: string;
  steps: { title: string; desc: string }[];
  fees: { eyebrow: string; heading: string; text: string; placeholder: string; extra: string; note: string };
  office: { eyebrow: string; heading: string; lead: string; note: string };
  afterHours?: string;
}> = {
  allied: {
    badge: "Allied health",
    heroLine: "Assessment, treatment and ongoing care, by appointment in [Suburb] and surrounds.",
    appointmentHeading: "Appointment types",
    appointmentNote: "Every appointment is booked in advance. Tell us what you need help with when you book, so the right appointment type and length are set.",
    appointments: [
      { title: "Initial consultation", icon: "fa-comments", desc: "A first appointment to hear what brought you in, take a history and assess what is going on, with the findings explained to you." },
      { title: "Standard follow-up", icon: "fa-notes-medical", desc: "A shorter appointment to continue treatment and review how things have gone since your last visit." },
      { title: "Extended consultation", icon: "fa-clock", desc: "A longer appointment for more than one issue, or where there is more to work through." },
      { title: "Care plan review", icon: "fa-clipboard-check", desc: "A scheduled review of your written care plan and your goals, with the plan updated as things change." },
      { title: "Telehealth appointment", icon: "fa-video", desc: "An appointment by video where coming in is not practical, confirmed as an option when you book." },
      { title: "Referral appointment", icon: "fa-file-medical", desc: "An appointment booked on a referral from your GP or another practitioner, with the referral noted when you book." },
    ],
    teamEyebrow: "Our team",
    teamHeading: "Your practitioners",
    teamNote: "Placeholder bios — replace with your own practitioners' names, qualifications, special interests and the days they are available. Registration details are the practice's to supply.",
    teamIcon: "fa-user-md",
    stepsNote: "Three steps, the same for every appointment.",
    steps: [
      { title: "Book an appointment", desc: "Book online or by phone, and say what you would like help with so the right appointment type and length are set." },
      { title: "Your first appointment", desc: "Your practitioner takes a history, assesses what is going on and talks through the options with you. Referral and paperwork requirements are set out when you book: [Your referral requirements]." },
      { title: "Ongoing plan", desc: "You leave with a written plan setting out what was found, what happens next and when to book again." },
    ],
    // Fees and rebates are the honesty-critical block: no fee, no gap and no rebate
    // amount is knowable here, so every figure is the practice's own placeholder and
    // any rebate is described as conditional on the provider and the client's cover.
    fees: {
      eyebrow: "Fees and rebates",
      heading: "Fees are confirmed when you book",
      text: "The fee for each appointment type is confirmed when you book, and it is set out on our fee schedule. Any rebate depends on the provider or fund involved — a health fund, a government scheme or a compensable claim — and on your level of cover, so it differs from one client to the next. Ask before you book if you need to know what your cover provides.",
      placeholder: "[Your fee schedule]",
      extra: "[Your rebate information]",
      note: "No fees and no rebate amounts are shown on this page. Replace this with your own fee schedule and your own rebate information, including the funds and providers you are recognised by.",
    },
    office: {
      eyebrow: "Location and hours",
      heading: "Where to find us",
      lead: "At [Suburb], with clients travelling from [Suburb 2] and surrounds",
      note: "Placeholder details — replace with your own clinic address, the suburbs you serve and your opening hours.",
    },
  },
  vet: {
    badge: "Veterinary clinic",
    heroLine: "Appointments for check-ups, vaccinations and ongoing care, at [Suburb].",
    appointmentHeading: "Appointment types",
    appointmentNote: "Every appointment is booked in advance. Tell us what your animal needs when you book, so the right appointment type is set.",
    appointments: [
      { title: "General check-up", icon: "fa-stethoscope", desc: "A routine examination, with what was found, what to watch for and what happens next explained at the visit." },
      { title: "Vaccination appointment", icon: "fa-syringe", desc: "A scheduled vaccination appointment, with the due dates and the records confirmed at the visit." },
      { title: "New puppy or kitten visit", icon: "fa-paw", desc: "A first appointment for a new puppy or kitten, covering the checks and the questions you have about care at home." },
      { title: "Dental appointment", icon: "fa-tooth", desc: "A dental check, with any scale and polish booked as a separate appointment and confirmed with you beforehand." },
      { title: "Senior animal check", icon: "fa-dog", desc: "A check-up for older animals, looking at mobility, weight and comfort, with the findings talked through with you." },
      { title: "Post-operative recheck", icon: "fa-heart-pulse", desc: "A follow-up appointment after surgery or a procedure, to check healing and answer your questions." },
    ],
    teamEyebrow: "Our team",
    teamHeading: "Our vets and nurses",
    teamNote: "Placeholder bios — replace with your own team's names, qualifications, special interests and the days they are available. Registration details are the clinic's to supply.",
    teamIcon: "fa-paw",
    stepsNote: "Three steps, the same for every appointment.",
    steps: [
      { title: "Book an appointment", desc: "Book online or by phone, and say what kind of appointment your animal needs and how they travel." },
      { title: "Your first visit", desc: "Bring [What to bring] — records from a previous clinic, current medication and vaccination history — and the vet goes through it with you." },
      { title: "Ongoing care", desc: "Any treatment is explained to you, and the cost of it is confirmed with you before treatment begins." },
    ],
    fees: {
      eyebrow: "Fees and rebates",
      heading: "Costs are confirmed before treatment begins",
      text: "The cost of a consultation, and of any treatment that follows it, is confirmed with you before treatment begins. If your animal is insured, any rebate depends on your insurer and your level of cover — it is paid by the insurer, and it differs from one policy to the next. Ask at booking if you need to know what your cover includes.",
      placeholder: "[Your fee schedule]",
      extra: "[Your rebate information]",
      note: "No costs and no rebate amounts are shown on this page. Replace this with your own fee schedule and your own rebate information, including the insurers you work with.",
    },
    office: {
      eyebrow: "Location and hours",
      heading: "Where to find us",
      lead: "At [Suburb], with clients travelling from [Suburb 2] and surrounds",
      note: "Placeholder details — replace with your own clinic address, opening hours and after-hours arrangement.",
    },
    // No "24/7" and no emergency-service claim: the clinic supplies its own wording.
    afterHours: "[Your after-hours arrangement]",
  },
};

// One `restaurant` template, two variants. A café and a bistro want the same page
// shape — hero, services, about, contact — but fine-dining copy on a café page is
// simply wrong, so the variant is picked from the description instead of
// duplicating the template. Café words are tried first; anything else keeps the
// restaurant content unchanged.
type RestaurantVariant = "cafe" | "restaurant";

// Café wording only. A bistro, grill, pizza place or sushi bar names none of
// these and keeps the fine-dining variant.
const CAFE_KEYWORDS = ["cafe", "café", "coffee", "espresso", "brunch", "breakfast", "pastries", "bakery", "patisserie"];

function pickRestaurantVariant(description: string): RestaurantVariant {
  const lower = normaliseForMatch(description);
  // Accents are folded first, so "café" and "cafe" both match.
  return CAFE_KEYWORDS.some((kw) => lower.includes(normaliseForMatch(kw))) ? "cafe" : "restaurant";
}

// "Are they open?" is the first question a diner asks, so both restaurant
// variants carry labelled opening hours — as placeholders only. No hours are
// invented and nothing is claimed about the kitchen.
const RESTAURANT_HOURS = {
  eyebrow: "Opening hours",
  heading: "When we're open",
  note: "Placeholder hours — replace these with your own. No hours are shown on this page until you add them.",
  items: [
    { label: "Monday – Friday", value: "[Your hours]" },
    { label: "Saturday", value: "[Your hours]" },
    { label: "Sunday", value: "[Your hours]" }
  ]
};

const RESTAURANT_VARIANTS: Record<RestaurantVariant, {
  heroTitle: (name: string) => string;
  heroLine: string;
  heroBadge: string;
  aboutHeading: string;
  aboutText: (name: string, areas: string[]) => string;
  servicesHeading: string;
  servicesNote: string;
  services: { title: string; desc: string; icon: string }[];
}> = {
  cafe: {
    // Name-led and plainly true: the café sells coffee, breakfast and lunch.
    heroTitle: (name) => `Coffee, breakfast and lunch at ${name}`,
    heroLine: "Coffee, breakfast and lunch, made to order.",
    heroBadge: "Open [Your opening hours]",
    aboutHeading: "A local café",
    // The hero already carries the customer's own description, so About says
    // something else and shorter: where it is, and how the day runs. Suburbs the
    // description names are used; with none named the placeholder stays.
    aboutText: (_name, areas) =>
      `A café in ${areaPhrase(areas, "[Your suburb]")}, with breakfast from opening through to lunch, and coffee served all day.`,
    servicesHeading: "Menu",
    servicesNote: "Placeholder menu — replace each item and price with your own.",
    services: [
      { title: "Coffee & espresso", icon: "fa-mug-hot", desc: "Beans, milk and the usual espresso menu, made to order." },
      { title: "Breakfast & brunch", icon: "fa-egg", desc: "All-day breakfast plates and brunch, from opening through to lunch." },
      { title: "Pastries & cakes", icon: "fa-cake-candles", desc: "Baked on site or brought in from a local bakery." },
      { title: "Lunch & light meals", icon: "fa-bowl-food", desc: "Sandwiches, salads and a daily special." }
    ]
  },
  restaurant: {
    heroTitle: (name) => `Exquisite Dining at ${name}`,
    // No claim about the ingredients or the kitchen: the page cannot know them.
    heroLine: "Lunch and dinner, with tables booked by phone or online.",
    heroBadge: "Open [Your opening hours]",
    aboutHeading: "Our Story",
    // Same rule as the café and the trades template: the hero carries the
    // customer's words, so About says something else rather than reprinting the
    // description.
    aboutText: (_name, areas) =>
      `A restaurant in ${areaPhrase(areas, "[Your suburb]")}. Tables are booked by phone or online, and the menu is [Your menu note].`,
    servicesHeading: "Menu",
    servicesNote: "Placeholder menu — replace each course and price with your own.",
    // Courses, not features: a diner opens a restaurant page for the menu first.
    services: [
      { title: "Entrées", icon: "fa-plate-wheat", desc: "Small plates to start the meal — [Your entrées]." },
      { title: "Mains", icon: "fa-utensils", desc: "The main course — [Your mains]." },
      { title: "Desserts", icon: "fa-ice-cream", desc: "Something sweet to finish — [Your desserts]." }
    ]
  }
};

const BUSINESS_TEMPLATES: Record<string, any> = {
  restaurant: {
    icon: "🍽️",
    keywords: ["food", "restaurant", "cafe", "coffee", "espresso", "brunch", "bistro", "pizza", "sushi", "dining", "grill", "burger", "steak", "pasta", "bakery"],
    defaultName: "Gourmet Bistro",
    primaryColor: "#c2410c",
    // Dark secondary so the menu-led page opens on a dark hero; generateHtml then
    // forces the contact section onto a light surface.
    secondaryColor: "#3b1608",
    fontFamily: "'Playfair Display', serif",
    generateContent: (name: string, desc: string) => {
      const variant = pickRestaurantVariant(desc);
      const v = RESTAURANT_VARIANTS[variant];
      const areas = extractSuburbs(desc);
      return {
        restaurantVariant: variant,
        // A diner decides on the menu, the hours and where the place is: a dark
        // hero with the hours in the badge, then menu, hours, location, reviews
        // and contact — not a generic about/services page.
        darkHero: true,
        heroBadge: v.heroBadge,
        // A café page leads with the customer's own description under a name-led,
        // plainly true headline. A restaurant keeps its fine-dining headline.
        heroTitle: v.heroTitle(name),
        heroSubtitle: variant === "cafe" && desc ? asSentence(desc) : v.heroLine,
        ctaPrimary: { label: "Book a table", href: "#contact" },
        ctaSecondary: { label: "See the menu", href: "#services" },
        navLinks: [
          { label: "Opening hours", href: "#hours" },
          { label: "Find us", href: "#office" }
        ],
        aboutHeading: v.aboutHeading,
        // Never a reprint of the description: the hero already carries it.
        aboutText: v.aboutText(name, areas),
        servicesEyebrow: "Menu",
        servicesHeading: v.servicesHeading,
        servicesNavLabel: "Menu",
        servicesNote: v.servicesNote,
        services: v.services.map((s) => ({ title: s.title, desc: s.desc, icon: s.icon, price: "[Your price]" })),
        // Both variants: labelled hours, in placeholders only. Nothing invented.
        openingHours: RESTAURANT_HOURS,
        // Where the place is and how to book it. Address, hours and number stay
        // placeholders; only the suburbs the description names are used.
        office: {
          eyebrow: "Find us",
          heading: "Find us",
          lead: areas.length ? `Dining in ${areaPhrase(areas, "")}` : "Book a table on [Your phone number]",
          address: "[Your street address], [Suburb]",
          hours: "[Your opening hours]",
          note: "Placeholder details — replace with your own address, opening hours and booking number.",
          suburbs: areas.length ? areas : ["[Suburb 1]", "[Suburb 2]", "[Suburb 3]", "[Suburb 4]"]
        },
        testimonialsHeading: variant === "cafe" ? "What our regulars say" : "What diners say",
        testimonials: [
          {
            name: "[Customer name]",
            text: "Sample review — replace with a real customer quote.",
            role: "[Customer role]",
            stars: 0
          },
          {
            name: "[Customer name]",
            text: "Sample review — replace with a real customer quote.",
            role: "[Customer role]",
            stars: 0
          }
        ],
        contactInfo: {
          address: "[Your street address]",
          phone: "[Your phone number]",
          email: "[your@email]",
          hours: "[Your opening hours]"
        }
      };
    }
  },
  gym: {
    icon: "💪",
    keywords: ["gym", "fitness", "workout", "crossfit", "training", "coach", "bodybuilding", "pilates", "exercise"],
    defaultName: "Iron Strength Gym",
    primaryColor: "#dc2626",
    // Near-black secondary: it drives the dark hero and the class-timetable strip.
    secondaryColor: "#171717",
    fontFamily: "'Montserrat', sans-serif",
    generateContent: (name: string, desc: string) => ({
      darkHero: true,
      heroBadge: "Classes & open gym",
      heroTitle: `Unleash Your Potential at ${name}`,
      // What the gym has, not a promise about results.
      heroSubtitle: `Group classes, a full weights floor and one-on-one coaching at ${name}.`,
      ctaPrimary: { label: "Start a trial", href: "#process" },
      ctaSecondary: { label: "See memberships", href: "#fees" },
      navLinks: [
        { label: "Trainers", href: "#practitioners" },
        { label: "Memberships", href: "#fees" },
        { label: "Trial", href: "#process" }
      ],
      aboutHeading: "About the gym",
      aboutText: desc
        ? aboutWithName(name, desc)
        : `${name} is a local gym with a weights floor, a group class studio and coaches on the floor through the day.`,
      // The timetable is the first thing a member checks, so it sits directly
      // under the hero. Class times are the gym's own placeholder.
      availability: { icon: "fa-calendar-days", text: "Group classes", detail: "[Your class timetable]" },
      // Facilities, not memberships: the memberships are their own three-tier
      // block below, so nothing here carries a price.
      servicesEyebrow: "Facilities",
      servicesHeading: "Facilities",
      servicesNavLabel: "Facilities",
      servicesNote: "Placeholder facilities — replace these with what your gym actually has.",
      services: [
        { title: "Weights floor", icon: "fa-dumbbell", desc: "Racks, benches and free weights — [What you have on the floor].", price: "" },
        { title: "Cardio & conditioning", icon: "fa-heart-pulse", desc: "Treadmills, rowers and bikes — [What you have].", price: "" },
        { title: "Group class studio", icon: "fa-users", desc: "HIIT, strength and conditioning classes — [Your class list].", price: "" }
      ],
      // Trainers are placeholders only: no invented names, qualifications or
      // years of experience.
      practitioners: {
        eyebrow: "Trainers",
        heading: "Meet the trainers",
        note: "Placeholder team — replace each name, qualification and day with your own.",
        icon: "fa-user",
        items: [1, 2, 3].map(() => ({
          name: "[Trainer name]",
          details: [
            { label: "Qualification", value: "[Qualification]" },
            { label: "Specialty", value: "[Specialty]" },
            { label: "Days available", value: "[Days available]" }
          ]
        }))
      },
      // Three membership tiers. Every price and inclusion is the gym's own
      // placeholder — no "from $X", no joining-fee claim, no contract term.
      fees: {
        eyebrow: "Memberships",
        heading: "Memberships",
        text: "Pick the membership that suits how often you train. Every price and inclusion on this page is a placeholder.",
        tiers: [
          { name: "Casual visit", price: "[Your price]", note: "[What's included]" },
          { name: "Monthly", price: "[Your price]", note: "[What's included]" },
          { name: "12 months", price: "[Your price]", note: "[What's included]" }
        ],
        placeholder: "",
        note: "No prices are shown on this page. Replace each tier with your own price and what it includes."
      },
      processSteps: {
        heading: "Start with a trial",
        note: "[Your trial offer — replace with your own terms.]",
        steps: [
          { title: "Come in", desc: "Drop in during staffed hours and have a look around — [Your staffed hours]." },
          { title: "Try a class", desc: "Sit in on a group class, or book a session with a trainer." },
          { title: "Choose a membership", desc: "Join for the term that suits you, or stay casual." }
        ]
      },
      // Photo tiles, not photos. No generated or stock imagery goes anywhere.
      workGallery: {
        heading: "Inside the gym",
        note: "Add photos of your own gym — these tiles are placeholders, not examples.",
        items: [0, 1, 2].map(() => ({
          label: "Add a photo of your gym",
          tag: "[Area]",
          caption: "[What it shows]"
        }))
      },
      testimonialsHeading: "What members say",
      testimonials: [
        {
          name: "[Customer name]",
          text: "Sample review — replace with a real customer quote.",
          role: "[Customer role]",
          stars: 0
        },
        {
          name: "[Customer name]",
          text: "Sample review — replace with a real customer quote.",
          role: "[Customer role]",
          stars: 0
        }
      ],
      contactInfo: {
        address: "[Your street address]",
        phone: "[Your phone number]",
        email: "[your@email]",
        hours: "[Your opening hours]"
      }
    })
  },
  salon: {
    icon: "✨",
    keywords: ["salon", "spa", "hair", "beauty", "nails", "makeup", "esthetician", "lash", "barber", "facial"],
    defaultName: "Elegance Beauty Salon",
    primaryColor: "#db2777",
    secondaryColor: "#fdf2f8",
    fontFamily: "'Cormorant Garamond', serif",
    generateContent: (name: string, desc: string) => ({
      heroTitle: `Discover Your Glow at ${name}`,
      heroSubtitle: `Where beauty meets relaxation. Premium care for every style.`,
      ctaPrimary: { label: "Book an appointment", href: "#contact" },
      ctaSecondary: { label: "See the price list", href: "#services" },
      navLinks: [
        { label: "Our stylists", href: "#practitioners" },
        { label: "Opening hours", href: "#hours" },
        { label: "Booking", href: "#process" }
      ],
      aboutHeading: "About the salon",
      aboutText: desc
        ? aboutWithName(name, desc)
        : `${name} is a hair and beauty salon offering cuts, colour, treatments and nails, with stylists who talk through what suits you before they start.`,
      // A price list with an appointment length against each service, because
      // that is what a client rings up to ask. Both figures are placeholders.
      servicesEyebrow: "Price list",
      servicesHeading: "Price list",
      servicesNavLabel: "Price list",
      servicesNote: "Placeholder prices and appointment lengths — replace each one with your own.",
      services: [
        { title: "Cut & blow-dry", icon: "fa-scissors", desc: "Consultation, cut and finish.", price: "[Your price] · [Duration]" },
        { title: "Colour", icon: "fa-palette", desc: "Full colour, foils or a root refresh.", price: "[Your price] · [Duration]" },
        { title: "Treatments", icon: "fa-spa", desc: "Conditioning and scalp treatments.", price: "[Your price] · [Duration]" }
      ],
      openingHours: {
        eyebrow: "Opening hours",
        heading: "Opening hours",
        note: "Placeholder hours — replace these with your own.",
        items: [
          { label: "Monday – Friday", value: "[Your hours]" },
          { label: "Saturday", value: "[Your hours]" },
          { label: "Sunday", value: "[Your hours]" }
        ]
      },
      // Stylists are placeholders only: no invented names, specialties or days.
      practitioners: {
        eyebrow: "Our stylists",
        heading: "Our stylists",
        note: "Placeholder team — replace each name, specialty and day with your own.",
        icon: "fa-user",
        items: [1, 2, 3].map(() => ({
          name: "[Stylist name]",
          details: [
            { label: "Specialty", value: "[Specialty]" },
            { label: "Days in the salon", value: "[Days available]" }
          ]
        }))
      },
      processSteps: {
        heading: "How booking works",
        note: "Three steps, the same for every appointment.",
        steps: [
          { title: "Book", desc: "Call [Your phone number] or book online — [Your booking link]." },
          { title: "Consultation", desc: "Your stylist talks through what you want, how long it takes and what it costs before they start." },
          { title: "Your appointment", desc: "The service itself, plus what to do between visits — [Your aftercare advice]." }
        ]
      },
      // Photo tiles, not photos. No stock or generated imagery goes anywhere.
      workGallery: {
        heading: "Inside the salon",
        note: "Add photos of your own work — these tiles are placeholders, not examples.",
        items: [0, 1, 2].map(() => ({
          label: "Add a photo of your work",
          tag: "[Service]",
          caption: "[Style description]"
        }))
      },
      testimonials: [
        {
          name: "[Customer name]",
          text: "Sample review — replace with a real customer quote.",
          role: "[Customer role]",
          stars: 0
        },
        {
          name: "[Customer name]",
          text: "Sample review — replace with a real customer quote.",
          role: "[Customer role]",
          stars: 0
        }
      ],
      contactInfo: {
        address: "[Your street address]",
        phone: "[Your phone number]",
        email: "[your@email]",
        hours: "[Your opening hours]"
      }
    })
  },
  dentist: {
    icon: "🦷",
    // No bare "clinic": it swallowed every veterinary and medical clinic into
    // dentistry. "dental" still catches "a dental clinic", and because "clinic" is
    // gone this entry can sit ahead of `health` without stealing its traffic.
    keywords: ["dentist", "teeth", "orthodontist", "oral", "smile", "dental", "hygiene"],
    defaultName: "Bright Smile Dental",
    primaryColor: "#0284c7",
    secondaryColor: "#f0f9ff",
    fontFamily: "'Plus Jakarta Sans', sans-serif",
    generateContent: (name: string, desc: string) => ({
      heroTitle: `Your Brightest Smile Starts at ${name}`,
      heroSubtitle: `Gentle, modern dentistry. We make every visit comfortable.`,
      ctaPrimary: { label: "Book an appointment", href: "#contact" },
      // No enquiry form: a form that posts nowhere is a fake. Phone only.
      ctaSecondary: { label: "Call [Your phone number]", href: "tel:[Your phone number]" },
      navLinks: [
        { label: "Your first visit", href: "#process" },
        { label: "Health funds", href: "#credentials" },
        { label: "Our team", href: "#practitioners" }
      ],
      aboutHeading: "About the practice",
      aboutText: desc
        ? aboutWithName(name, desc)
        : `${name} is a dental practice offering check-ups, general dentistry, cosmetic work and orthodontics.`,
      // Each card is a treatment and what the appointment covers. No price is
      // stated on a card: the practice sets its own.
      servicesEyebrow: "What we do",
      servicesHeading: "What we do",
      servicesNavLabel: "What we do",
      servicesNote: "Placeholder treatments — replace each one, and what it includes, with your own.",
      services: [
        { title: "Check-up & clean", icon: "fa-tooth", desc: "Exam, scale and clean, with X-rays only where they are needed — [What's included].", price: "[Your price]" },
        { title: "Fillings & repairs", icon: "fa-screwdriver-wrench", desc: "Fillings, crowns and repairs — [What's included].", price: "[Your price]" },
        { title: "Cosmetic", icon: "fa-wand-magic-sparkles", desc: "Whitening, veneers and smile makeovers — [What's included].", price: "[Your price]" },
        { title: "Orthodontics", icon: "fa-teeth-open", desc: "Braces and aligners for adults and children — [What's included].", price: "[Your price]" }
      ],
      openingHours: {
        eyebrow: "Opening hours",
        heading: "Opening hours",
        note: "Placeholder hours — replace these with your own.",
        items: [
          { label: "Monday – Friday", value: "[Your hours]" },
          { label: "Saturday", value: "[Your hours]" },
          { label: "Sunday", value: "[Your hours]" }
        ]
      },
      // The team is placeholders only: no invented names, qualifications or
      // registration numbers.
      practitioners: {
        eyebrow: "Our team",
        heading: "Meet the team",
        note: "Placeholder team — replace each name, qualification and day with your own.",
        icon: "fa-user-doctor",
        items: [1, 2, 3].map(() => ({
          name: "[Dentist name]",
          details: [
            { label: "Qualification", value: "[Your qualification]" },
            { label: "Special interest", value: "[Special interest]" },
            { label: "Days available", value: "[Days available]" }
          ]
        }))
      },
      processSteps: {
        heading: "Your first visit",
        note: "Three steps, the same for every new patient.",
        steps: [
          { title: "Book", desc: "Call [Your phone number] or book online — [Your booking link]." },
          { title: "The appointment", desc: "A check-up, a talk through your history, and a treatment plan with the costs set out before anything is done." },
          { title: "After that", desc: "Recall reminders at the interval your dentist recommends — [Your recall period]." }
        ]
      },
      // Health funds and payment. No fund, rebate, gap or "no gap" claim: every
      // field is the practice's own placeholder.
      credentials: {
        eyebrow: "Health funds & payment",
        heading: "Health funds & payment",
        note: "Placeholder details — replace with the health funds you accept, how claims are made and your payment options.",
        items: [
          { label: "Health funds", value: "[Your health funds]" },
          { label: "Claims on the spot", value: "[HICAPS — yes / no]" },
          { label: "Payment options", value: "[Your payment options]" },
          { label: "After hours", value: "[Your after-hours arrangement]" }
        ]
      },
      testimonials: [
        {
          name: "[Customer name]",
          text: "Sample review — replace with a real customer quote.",
          role: "[Customer role]",
          stars: 0
        },
        {
          name: "[Customer name]",
          text: "Sample review — replace with a real customer quote.",
          role: "[Customer role]",
          stars: 0
        }
      ],
      contactInfo: {
        address: "[Your street address]",
        phone: "[Your phone number]",
        email: "[your@email]",
        hours: "[Your opening hours]"
      }
    })
  },
  health: {
    icon: "🩺",
    // Named professions and multi-word clinic wording only — no bare "health",
    // "clinic", "care", "therapy", "vet", "medical", "doctor" or "services". It sits
    // AFTER `dentist` now that dentistry no longer owns the bare keyword "clinic":
    // "a veterinary clinic" and "a medical clinic" both land here, and "a dental
    // clinic" still lands on `dentist` through its own "dental" keyword.
    keywords: [...HEALTH_VARIANT_KEYWORDS.allied, ...HEALTH_VARIANT_KEYWORDS.vet],
    defaultName: "Your Clinic",
    // Deep-green accent on a near-black green. secondaryColor drives the dark hero and
    // the availability / location panels, so darkHero is set: generateHtml then paints
    // the hero dark with white headings and forces the contact section light.
    primaryColor: "#059669",
    secondaryColor: "#0b2b26",
    fontFamily: "'Inter', sans-serif",
    generateContent: (name: string, desc: string) => {
      const variant = pickHealthVariant(desc);
      const v = HEALTH_VARIANTS[variant];
      const areas = extractSuburbs(desc);
      return {
        healthVariant: variant,
        darkHero: true,
        // The clinic name is the headline; the customer's own description is the
        // sub-line. No invented tagline and no claim about outcomes.
        heroBadge: v.badge,
        heroTitle: name,
        heroSubtitle: desc ? asSentence(desc) : v.heroLine,
        ctaPrimary: { label: "Book an appointment", href: "#contact" },
        // No booking form: a form that posts nowhere is a fake. Phone only.
        ctaSecondary: { label: "Call [Your phone number]", href: "tel:[Your phone number]" },
        navLinks: [
          { label: "Our team", href: "#practitioners" },
          { label: "What to expect", href: "#process" },
          { label: "Fees", href: "#fees" },
          { label: v.office.eyebrow, href: "#office" }
        ],
        // An appointment-led page is appointment types, the team, what to expect, fees
        // and rebates, location and contact — not an "about us" essay plus review cards,
        // so the two standard sections are switched off for this template only.
        hideAbout: true,
        hideTestimonials: true,
        // Vet only: the clinic's own after-hours arrangement, never "24/7" and never an
        // emergency-service claim.
        availability: v.afterHours ? { text: "After hours", detail: v.afterHours } : undefined,
        servicesEyebrow: "Appointment types",
        servicesHeading: v.appointmentHeading,
        servicesNavLabel: "Appointments",
        servicesNote: v.appointmentNote,
        // Each card is something a patient or client books, not a marketing feature.
        // No price on a card: fees are confirmed at booking (see the fees block).
        services: v.appointments.map((a) => ({ title: a.title, desc: a.desc, icon: a.icon, price: "" })),
        // Practitioner bios are placeholders only: no invented names, qualifications,
        // registrations, years in practice or photos.
        practitioners: {
          eyebrow: v.teamEyebrow,
          heading: v.teamHeading,
          note: v.teamNote,
          icon: v.teamIcon,
          items: [1, 2, 3].map(() => ({
            name: "[Practitioner name]",
            details: [
              { label: "Qualification", value: "[Qualification]" },
              { label: "Special interest", value: "[Special interest]" },
              { label: "Days available", value: "[Days available]" }
            ]
          }))
        },
        processSteps: {
          heading: "What to expect",
          note: v.stepsNote,
          steps: v.steps
        },
        // Fees and rebates: no fee, no gap and no rebate amount is stated anywhere. Both
        // figures are the clinic's own placeholders and every rebate is conditional on
        // the provider and the client's level of cover.
        fees: v.fees,
        // Clinic location and hours. Hours are the clinic's own, never "24/7".
        office: {
          eyebrow: v.office.eyebrow,
          heading: v.office.heading,
          // Suburbs the description names go into the lead and the chips; with none
          // named the variant's placeholder wording and chips stay.
          lead: areas.length ? `Working with clients across ${areaPhrase(areas, "")}` : v.office.lead,
          address: "[Your street address], [Suburb]",
          hours: "[Your opening hours]",
          note: v.office.note,
          suburbs: areas.length ? areas : ["[Suburb 1]", "[Suburb 2]", "[Suburb 3]", "[Suburb 4]"]
        },
        contactInfo: {
          address: "[Your street address]",
          phone: "[Your phone number]",
          phoneLink: true,
          email: "[Your email]",
          hours: "[Your opening hours]",
          // One short line so nobody mistakes a generated page for clinical advice.
          note: "This page is general information only and is not medical or veterinary advice."
        }
      };
    }
  },
  yoga: {
    icon: "🧘",
    keywords: ["yoga", "pilates", "meditation", "mindfulness", "zen", "breathwork", "wellness"],
    defaultName: "Serene Yoga Studio",
    primaryColor: "#0d9488",
    secondaryColor: "#f0fdfa",
    fontFamily: "'Quicksand', sans-serif",
    generateContent: (name: string, desc: string) => ({
      heroTitle: `Find Your Inner Peace at ${name}`,
      heroSubtitle: `A sanctuary for body, mind, and soul. All levels welcome.`,
      ctaPrimary: { label: "See the timetable", href: "#hours" },
      ctaSecondary: { label: "Intro offer", href: "#fees" },
      navLinks: [
        { label: "Teachers", href: "#practitioners" },
        { label: "Intro offer", href: "#fees" },
        { label: "What to bring", href: "#approach" }
      ],
      aboutHeading: "About the studio",
      aboutText: desc
        ? aboutWithName(name, desc)
        : `${name} is a yoga studio running classes through the week, with teachers who will help you find the level that suits you.`,
      // The timetable sits directly under the hero: it is the first thing a new
      // student looks for. Class times are the studio's own placeholder.
      availability: { icon: "fa-calendar-days", text: "Classes", detail: "[Your timetable]" },
      // Class styles, not prices: the intro offer is its own block below.
      servicesEyebrow: "Class types",
      servicesHeading: "Class types",
      servicesNavLabel: "Classes",
      servicesNote: "Placeholder classes — replace each one with the styles you actually teach.",
      services: [
        { title: "Vinyasa flow", icon: "fa-spa", desc: "Sequences linking breath with movement — [Your class description]." },
        { title: "Yin & restorative", icon: "fa-leaf", desc: "Slow, held poses for the end of the day — [Your class description]." },
        { title: "Beginners", icon: "fa-seedling", desc: "An introduction to the basic poses and the breath — [Your class description]." }
      ],
      // Teachers are placeholders only: no invented names, trainings or years.
      practitioners: {
        eyebrow: "Teachers",
        heading: "Our teachers",
        note: "Placeholder team — replace each name, training and day with your own.",
        icon: "fa-user",
        items: [1, 2, 3].map(() => ({
          name: "[Teacher name]",
          details: [
            { label: "Training", value: "[Your training]" },
            { label: "Teaches", value: "[Class types]" },
            { label: "Days available", value: "[Days available]" }
          ]
        }))
      },
      // What to bring is the practical question a first-timer has. No claim about
      // mats, showers or parking: the studio fills in its own.
      approach: {
        eyebrow: "Before class",
        heading: "What to bring",
        text: "Comfortable clothing, a water bottle and a mat if you have one. [Add your own notes — mat hire, parking and anything else a first-timer should know.]"
      },
      // Intro offer: a single placeholder figure, no "first class free" claim.
      fees: {
        eyebrow: "Intro offer",
        heading: "Intro offer",
        text: "New to the studio? Start with an intro pass, then choose a casual class or a class pack.",
        placeholder: "[Your intro offer]",
        extra: "[Your casual class price]",
        note: "No prices are shown on this page. Replace this with your own intro offer and class prices."
      },
      testimonialsHeading: "What students say",
      testimonials: [
        {
          name: "[Customer name]",
          text: "Sample review — replace with a real customer quote.",
          role: "[Customer role]",
          stars: 0
        },
        {
          name: "[Customer name]",
          text: "Sample review — replace with a real customer quote.",
          role: "[Customer role]",
          stars: 0
        }
      ],
      contactInfo: {
        address: "[Your street address]",
        phone: "[Your phone number]",
        email: "[your@email]",
        hours: "[Your opening hours]"
      }
    })
  },
  realestate: {
    icon: "🏡",
    // Real-estate wording only. The bare word "agent" is deliberately absent —
    // it would swallow travel agents and insurance brokers.
    keywords: ["real estate", "realtor", "realty", "estate agent", "property", "properties", "listing", "listings", "appraisal", "homes for sale", "house and land", "buyer's agent", "mortgage broker"],
    defaultName: "Your Agency Name",
    primaryColor: "#1e3a5f",
    secondaryColor: "#f7f4ef",
    fontFamily: "'Inter', sans-serif",
    generateContent: (name: string, desc: string) => ({
      // Serif headings over the sans body set above.
      headingFontFamily: "'Playfair Display', serif",
      heroBadge: "Property sales & appraisals",
      heroTitle: name,
      heroSubtitle: desc ? asSentence(desc) : "Local property sales, buyer representation and free appraisals, from first meeting to settlement.",
      ctaPrimary: { label: "Book a free appraisal", href: "#contact" },
      ctaSecondary: { label: "View listings", href: "#listings" },
      navLinks: [
        { label: "Listings", href: "#listings" },
        { label: "How it works", href: "#process" }
      ],
      aboutHeading: "About your agent",
      // The hero carries the customer's description, so the About block does not
      // repeat it: it says what the agent does and how the sale runs instead.
      aboutText: `${name} helps people buy and sell property locally, from the first appraisal through to settlement.`,
      servicesHeading: "What I Do",
      services: [
        { title: "Selling your home", icon: "fa-sign-hanging", desc: "Appraisal, marketing campaign and negotiation, handled from listing through to settlement.", price: "" },
        { title: "Buying with confidence", icon: "fa-key", desc: "Shortlisting, inspections and offers, with the paperwork looked after for you.", price: "" },
        { title: "Free property appraisal", icon: "fa-clipboard-check", desc: "An honest opinion of what your property is worth today, with no obligation to list.", price: "" }
      ],
      // Every factual field on a listing card is a visible placeholder — no
      // addresses, suburbs, prices or dates are invented for the customer.
      listings: {
        heading: "Current Listings",
        note: "Placeholder listings — replace each field with your own property details.",
        items: [0, 1, 2].map(() => ({
          suburb: "[Suburb]",
          type: "[Property type]",
          spec: "[X] bed · [X] bath · [X] car",
          price: "[Sale price]",
          status: "[Sold date]"
        }))
      },
      processSteps: {
        heading: "How Selling Works",
        note: "The same three steps for every property. No two campaigns are identical.",
        steps: [
          { title: "Appraisal", desc: "We walk through the property, agree a realistic price guide and set the plan for the campaign." },
          { title: "Campaign", desc: "Photography, listing copy and inspections are arranged, then offers are presented and negotiated." },
          { title: "Sold", desc: "Contracts are exchanged and the sale is managed through to settlement." }
        ]
      },
      testimonials: [
        {
          name: "[Customer name]",
          text: "Sample review — replace with a real customer quote.",
          role: "[Customer role]",
          stars: 0
        },
        {
          name: "[Customer name]",
          text: "Sample review — replace with a real customer quote.",
          role: "[Customer role]",
          stars: 0
        }
      ],
      contactInfo: {
        address: "[Your street address]",
        phone: "[Your phone number]",
        email: "[Your email]",
        hours: "[Your opening hours]",
        // WA agents must display a licence/registration number, so this is a
        // placeholder field rather than a made-up credential.
        licence: "[Your licence number]"
      }
    })
  },
  trades: {
    icon: "🔧",
    // Trade wording only, and deliberately no bare "services": the general entry
    // below owns "services"/"agency"/"studio"/"shop", so this entry has to sit
    // before it without stealing those businesses.
    keywords: ["electrician", "electrical", "sparky", "plumber", "plumbing", "blocked drain", "gas fitting", "builder", "building", "construction", "renovation", "extensions", "carpenter", "concreting", "tiling", "tiler", "roofing", "roofer", "landscaper", "landscaping", "painter", "painting", "handyman", "trade", "tradesman"],
    defaultName: "Your Trade Business",
    // Hi-vis orange accent on dark slate. secondaryColor is the dark slate: it
    // drives the dark hero and the availability / service-area panels, and
    // generateHtml forces the contact section light when darkHero is set, so no
    // heading ever lands dark-on-dark.
    primaryColor: "#ea580c",
    secondaryColor: "#0f172a",
    fontFamily: "'Inter', sans-serif",
    generateContent: (name: string, desc: string) => {
      const variant = pickTradeVariant(desc);
      const v = TRADE_VARIANTS[variant];
      const areas = extractSuburbs(desc);
      return {
        tradeVariant: variant,
        darkHero: true,
        heroBadge: v.badge,
        // The business name is the headline; the customer's own one-line
        // description is the sub-line.
        heroTitle: name,
        heroSubtitle: desc ? asSentence(desc) : v.heroLine,
        ctaPrimary: { label: "Get a free quote", href: "#contact" },
        // No quote form: a form that posts nowhere is a fake. Phone and email only.
        ctaSecondary: { label: "Call [Your phone number]", href: "tel:[Your phone number]" },
        navLinks: [
          { label: "What we do", href: "#services" },
          { label: "Service area", href: "#service-area" },
          { label: "Our work", href: "#work" }
        ],
        // Availability is a placeholder the customer fills in — never "24/7".
        availability: { text: "Same-day call-outs", detail: "[Your hours]" },
        aboutHeading: "Who you're calling",
        // The hero already carries the customer's own description, so the About
        // block says something else and shorter: where the work is done, and how a
        // job starts. The area is the suburbs the description names, or the
        // placeholder when it names none.
        aboutText: `Working across ${areaPhrase(areas, "[Your suburb] and surrounds")}. Every job at ${name} starts with a quote, so you know what is being done and what it costs before any work begins.`,
        servicesHeading: "What We Do",
        services: v.services.map((s) => ({ title: s.title, desc: s.desc, icon: s.icon, price: "" })),
        // Suburbs the description names go into the lead and the chips; with none
        // named the placeholders stay, so no area is invented.
        serviceArea: {
          eyebrow: "Service Area",
          heading: "Service Area",
          lead: areas.length ? `Servicing ${areaPhrase(areas, "")}` : "Servicing [Your suburb] and surrounds",
          note: areas.length
            ? "Suburbs taken from your description — check they are the areas you actually cover."
            : "Placeholder suburbs — replace these with the areas you actually cover.",
          suburbs: areas.length ? areas : ["[Suburb 1]", "[Suburb 2]", "[Suburb 3]", "[Suburb 4]"]
        },
        // Credentials are placeholders. Nothing here is invented: the customer
        // types in their own licence, ABN and insurer.
        credentials: {
          heading: "Licensed, insured and accountable",
          note: "Placeholder details — replace with your own licence number, ABN, insurer and years in business.",
          items: [
            { label: "Licence", value: "[Your licence number]" },
            { label: "ABN", value: "[Your ABN]" },
            { label: "Insured by", value: "[Your insurer]" },
            { label: "In business", value: "[Years in business]" }
          ]
        },
        // Photo tiles, not photos. No generated or stock imagery goes anywhere.
        workGallery: {
          heading: "Before & After",
          note: "Add photos of your own work — these tiles are placeholders, not examples.",
          items: [0, 1, 2].map(() => ({
            label: "Add a photo of your work",
            tag: "Before / After",
            caption: "[Job description]"
          }))
        },
        testimonials: [
          {
            name: "[Customer name]",
            text: "Sample review — replace with a real customer quote.",
            role: "[Customer role]",
            stars: 0
          },
          {
            name: "[Customer name]",
            text: "Sample review — replace with a real customer quote.",
            role: "[Customer role]",
            stars: 0
          }
        ],
        contactInfo: {
          address: "[Your street address]",
          phone: "[Your phone number]",
          phoneLink: true,
          email: "[Your email]",
          hours: "[Your opening hours]"
        }
      };
    }
  },
  legal: {
    icon: "⚖️",
    // Practice wording only, and no bare "law", "tax", "firm", "advice" or
    // "services": a taxi service, a law-adjacent shop or a generic firm must
    // still fall through to `general`. Multi-word keywords only.
    keywords: ["solicitor", "lawyer", "law firm", "law practice", "legal practice", "conveyancer", "conveyancing", "barrister", "family law", "wills and estates", "wills & estates", "estate planning", "litigation", "accountant", "accounting", "bookkeeper", "bookkeeping", "tax agent", "tax return", "chartered accountant", "payroll services"],
    defaultName: "Your Practice",
    // Bronze accent on deep navy, the way a practice site usually reads. The
    // secondary colour is dark: it drives the dark hero and the office panel, and
    // generateHtml forces the contact section light when darkHero is set.
    primaryColor: "#b45309",
    secondaryColor: "#0f172a",
    fontFamily: "'Inter', sans-serif",
    generateContent: (name: string, desc: string) => {
      const variant = pickLegalVariant(desc);
      const v = LEGAL_VARIANTS[variant];
      const areas = extractSuburbs(desc);
      return {
        legalVariant: variant,
        darkHero: true,
        // The practice name is the headline; the customer's own description is
        // the sub-line. No invented tagline or claim.
        heroBadge: v.badge,
        heroTitle: name,
        heroSubtitle: desc ? asSentence(desc) : v.heroLine,
        ctaPrimary: { label: "Book a consultation", href: "#contact" },
        // No enquiry form: a form that posts nowhere is a fake. Phone only.
        ctaSecondary: { label: "Call [Your phone number]", href: "tel:[Your phone number]" },
        navLinks: [
          { label: "Practice areas", href: "#services" },
          { label: "How it works", href: "#process" },
          { label: "Fees", href: "#fees" },
          { label: "Office", href: "#office" }
        ],
        // A practice page is practice areas, how a matter runs, credentials, fees,
        // office and contact — not an "about us" essay plus review cards, so the
        // two standard sections are switched off for this template only.
        hideAbout: true,
        hideTestimonials: true,
        servicesHeading: "Practice areas",
        services: v.practiceAreas.map((p) => ({ title: p.title, desc: p.desc, icon: p.icon, price: "" })),
        processSteps: {
          heading: "How it works",
          note: "Three steps, the same for every matter.",
          steps: [
            { title: "First meeting", desc: "We talk through what you need and the documents you already have, and set out the options in plain language." },
            { title: "We handle the paperwork", desc: "Drafting, lodgement and correspondence are handled for you, with a list of what is needed from you at each stage." },
            { title: "You are kept informed", desc: "You get an update at each milestone, and you can call your contact directly with a question." }
          ]
        },
        // Credentials are placeholders. Nothing here is invented: the practice
        // types in its own certificate, registration, ABN and memberships.
        credentials: {
          heading: v.credentialsHeading,
          note: "Placeholder details — replace with your own registration, ABN, professional body memberships and years in practice.",
          items: v.credentialItems
        },
        // Fees are quoted per matter. No price, no "fixed fee", no "free
        // consultation", no success rate, no award — none of that is knowable here.
        fees: {
          eyebrow: "Fees",
          heading: "Fees are quoted per matter",
          text: "Every matter is different, so fees are quoted per matter after the first meeting, once we know what is involved. You are told what it will cost before any work starts.",
          placeholder: "[Your fee structure]",
          note: "No prices are shown on this page. Replace this with your own fee structure — hourly rates, fixed-fee options or scale fees."
        },
        // Office and service area. Hours are the practice's own, never "24/7".
        office: {
          eyebrow: "Office",
          heading: "Where to find us",
          // The office address stays a placeholder; only the areas the description
          // names are used, and the placeholder wording stays when it names none.
          lead: areas.length ? `Working with clients across ${areaPhrase(areas, "")}` : "Based in [Suburb], working with clients across [Suburb 2] and surrounds",
          address: "[Your street address], [Suburb]",
          hours: "[Your opening hours]",
          note: "Placeholder details — replace with your own office address, the suburbs you service and your opening hours.",
          suburbs: areas.length ? areas : ["[Suburb 1]", "[Suburb 2]", "[Suburb 3]", "[Suburb 4]"]
        },
        contactInfo: {
          address: "[Your street address]",
          phone: "[Your phone number]",
          phoneLink: true,
          email: "[Your email]",
          hours: "[Your opening hours]",
          // One short line so nobody mistakes a generated page for advice.
          note: "General information only — nothing on this page is legal or financial advice."
        }
      };
    }
  },
  portfolio: {
    icon: "📸",
    // Portfolio wording only, and no bare "photo", "wedding", "venue", "studio",
    // "space", "event", "hire", "booking" or "services": a restaurant with a
    // function room, a generic studio and an event caterer must still fall through
    // to their own template. Multi-word or unambiguous terms only.
    keywords: ["photographer", "photography", "photo studio", "portrait photographer", "wedding photographer", "headshot", "portrait session", "celebrant", "marriage celebrant", "wedding celebrant", "funeral celebrant", "naming ceremony", "vow renewal", "wedding venue", "function room", "function centre", "function center", "event space", "reception venue", "venue hire", "hire the venue"],
    defaultName: "Your Business Name",
    // Teal accent on near-black. secondaryColor is the dark panel behind the gallery
    // tiles and the service-area section, so darkHero is set: generateHtml then paints
    // the hero dark with white headings and forces the contact section light.
    primaryColor: "#0f766e",
    secondaryColor: "#111827",
    fontFamily: "'Inter', sans-serif",
    generateContent: (name: string, desc: string) => {
      const variant = pickPortfolioVariant(desc);
      const v = PORTFOLIO_VARIANTS[variant];
      const areas = extractSuburbs(desc);
      return {
        portfolioVariant: variant,
        darkHero: true,
        // Serif headings over the sans body set above.
        headingFontFamily: "'DM Serif Display', serif",
        // The business name is the headline; the customer's own description is the
        // sub-line. No invented tagline, no award, no client count.
        heroBadge: v.badge,
        heroTitle: name,
        heroSubtitle: desc ? asSentence(desc) : v.heroLine,
        ctaPrimary: { label: v.cta, href: "#contact" },
        // No enquiry form: a form that posts nowhere is a fake. Phone only.
        ctaSecondary: { label: "Call [Your phone number]", href: "tel:[Your phone number]" },
        navLinks: [
          { label: "Gallery", href: "#gallery" },
          { label: "Booking", href: "#process" },
          { label: v.areaEyebrow, href: "#service-area" }
        ],
        // Gallery first: six placeholder tiles and no images at all — no <img>, no
        // stock photography and no link to a portfolio that does not exist.
        portfolioGallery: {
          eyebrow: "Gallery",
          heading: v.galleryHeading,
          note: "Placeholder tiles — add your own photos here. No images are included with this page.",
          items: [1, 2, 3, 4, 5, 6].map((n) => ({
            label: `[Your photo ${n}]`,
            tag: v.galleryTag,
            caption: "[Photo caption]"
          }))
        },
        // A portfolio page is gallery, packages, how booking works, approach, where I
        // work and contact — not an "about us" essay plus review cards, so the two
        // standard sections are switched off for this template only.
        hideAbout: true,
        hideTestimonials: true,
        servicesEyebrow: "Packages",
        servicesHeading: "Packages",
        servicesNavLabel: "Packages",
        // No price is invented: never "from $X", never a discount.
        servicesNote: "Package prices are confirmed on enquiry, once the date, location and what is needed are known.",
        services: v.packages.map((p) => ({ title: p.title, desc: p.desc, icon: p.icon, price: "[Your package price]" })),
        processSteps: {
          heading: "How booking works",
          note: "Three steps, the same for every booking.",
          steps: v.bookingSteps
        },
        // The approach section replaces the standard About block (see hideAbout
        // above) so the gallery can sit directly under the hero.
        // The hero already carries the customer's description, so this block —
        // which stands in for the About paragraph — is the approach line only,
        // never the hero sentence again.
        approach: {
          eyebrow: "Approach",
          heading: v.approachHeading,
          text: v.approachLine
        },
        // Where I work. Suburbs and travel/notice terms are placeholders; the hours
        // are the customer's own, never "24/7".
        serviceArea: {
          eyebrow: v.areaEyebrow,
          // Suburbs the description names replace the lead and the chips; with none
          // named the variant's own placeholder wording stays.
          lead: areas.length ? `Working across ${areaPhrase(areas, "")}` : v.areaLead,
          note: areas.length
            ? "Suburbs taken from your description — check they are the areas you actually work in."
            : v.areaNote,
          suburbs: areas.length ? areas : ["[Suburb 1]", "[Suburb 2]", "[Suburb 3]", "[Suburb 4]"]
        },
        // Venues only: capacity and hire terms. Undefined for the other two variants,
        // which leaves the block out of their pages entirely.
        credentials: v.hireDetails,
        contactInfo: {
          address: "[Your street address]",
          phone: "[Your phone number]",
          phoneLink: true,
          email: "[Your email]",
          hours: "[Your opening hours]",
          // One short line so nobody mistakes a generated page for a confirmed date.
          note: "Availability is confirmed before any booking is made."
        }
      };
    }
  },
  general: {
    icon: "💼",
    keywords: ["business", "professional", "services", "consulting", "agency", "studio", "shop"],
    defaultName: "Professional Services",
    primaryColor: "#4f46e5",
    secondaryColor: "#f5f3ff",
    fontFamily: "'Inter', sans-serif",
    generateContent: (name: string, desc: string) => ({
      heroTitle: `Welcome to ${name}`,
      heroSubtitle: `Professional services tailored to your needs.`,
      aboutText: desc
        ? aboutWithName(name, desc)
        : `${name} delivers top-quality professional services. We're committed to excellence and client satisfaction in everything we do.`,
      services: [
        { title: "Consultation", icon: "fa-comments", desc: "Expert advice tailored to your goals.", price: "[Your price]" },
        { title: "Full Service", icon: "fa-briefcase", desc: "End-to-end management of your project.", price: "[Your price]" },
        { title: "Support", icon: "fa-headset", desc: "Ongoing maintenance and support.", price: "[Your price]" }
      ],
      testimonials: [
        {
          name: "[Customer name]",
          text: "Sample review — replace with a real customer quote.",
          role: "[Customer role]",
          stars: 0
        },
        {
          name: "[Customer name]",
          text: "Sample review — replace with a real customer quote.",
          role: "[Customer role]",
          stars: 0
        }
      ],
      contactInfo: {
        address: "[Your street address]",
        phone: "[Your phone number]",
        email: "[your@email]",
        hours: "[Your opening hours]"
      }
    })
  }
};

// Fold accents away before keyword matching: NFD splits "é" into "e" + a
// combining mark, and dropping the marks turns "café" into "cafe" so it can
// match the plain-ASCII keyword list.
function normaliseForMatch(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function extractBusinessType(description: string): string {
  const lower = normaliseForMatch(description);
  for (const [type, config] of Object.entries(BUSINESS_TEMPLATES)) {
    if (config.keywords.some((kw: string) => lower.includes(normaliseForMatch(kw)))) return type;
  }
  return "general";
}

// Words that describe a kind of business rather than name one. A candidate made
// only of these is a description of a business, not its name.
const GENERIC_NAME_WORDS = new Set([
  "a", "an", "the", "and", "or", "of", "for", "in", "at", "on", "near", "with", "to",
  "we", "our", "my", "your", "it", "this", "that", "by",
  "family", "local", "friendly", "trusted", "professional", "experienced", "qualified",
  "modern", "new", "small", "boutique", "best", "leading", "independent", "mobile",
  "online", "quality", "affordable", "premium", "expert", "caring", "gentle", "full",
  "specialist", "dedicated", "reliable", "honest", "community", "award", "winning",
  "dentist", "dental", "dentistry", "doctor", "gp", "physio", "physiotherapist",
  "physiotherapy", "chiropractor", "podiatrist", "optometrist", "veterinarian", "vet",
  "vets", "psychologist", "therapist", "therapy", "counsellor", "counselor", "clinic",
  "medical", "health", "wellness", "hospital", "pharmacy", "surgery", "allied",
  "solicitor", "lawyer", "law", "legal", "attorney", "barrister", "conveyancer",
  "accountant", "accounting", "bookkeeper", "bookkeeping", "tax", "auditor", "advisor",
  "adviser", "consultant", "consultancy", "consulting", "agency", "agent",
  "plumber", "plumbing", "electrician", "electrical", "builder", "building", "carpenter",
  "carpentry", "painter", "painting", "roofer", "roofing", "landscaper", "landscaping",
  "gardener", "tiler", "tiling", "handyman", "mechanic", "automotive", "construction",
  "trades", "trade", "contractor",
  "restaurant", "cafe", "coffee", "bakery", "bar", "pub", "takeaway", "bistro", "eatery",
  "kitchen", "catering", "food",
  "gym", "fitness", "pilates", "yoga", "studio", "personal", "trainer", "training",
  "coach", "coaching", "sports", "sport", "dance", "swimming",
  "salon", "hairdresser", "hair", "barber", "beauty", "nails", "lashes", "brows", "spa",
  "massage", "aesthetics", "cosmetic", "skin", "skincare",
  "photographer", "photography", "photo", "videographer", "celebrant", "wedding",
  "weddings", "venue", "events", "event", "florist", "stylist", "styling", "designer",
  "design", "designs", "creative", "artist",
  "shop", "store", "retail", "supplies", "supplier", "services", "service", "solutions",
  "group", "company", "co", "business", "practice", "firm", "partners", "associates",
  "team", "centre", "center", "hub", "collective", "emporium", "studios", "works",
  "real", "estate", "property", "properties", "rentals", "leasing", "mortgage", "broker",
  "brokerage", "finance", "financial", "insurance", "investment",
  "pet", "pets", "grooming", "groomer", "kennel", "childcare", "child", "care",
  "kindergarten", "preschool", "tutoring", "tuition", "school", "academy", "education",
  "learning",
]);

// The honest label shown when a description names no business at all.
const PLACEHOLDER_NAME = "Your Business Name";

// Title-case an extracted name without mangling the way people write names:
// acronyms (NSW, HVAC) and internal capitals (McDonald's, iPhone) are kept.
function titleCaseName(value: string): string {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      const letters = word.replace(/[^A-Za-z'’]/g, "");
      if (/^[A-Z]{2,4}$/.test(letters) || /[A-Z]/.test(letters.slice(1))) return word;
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(" ");
}

// Cut a description down to the words that could be a business name: drop the
// leading article, stop at the first verb, drop a trailing "in <place>" clause
// and never cut a word in half.
function nameCandidate(description: string): string {
  // Only the first sentence/clause can hold the name.
  let text = (description || "").split(/[\n.;!?]/)[0];

  // "a family dentist in Parramatta" -> "family dentist in Parramatta"
  text = text.replace(/^\s*(?:we\s+are\s+|we're\s+|we\s+|this\s+is\s+)?(?:a|an|the)\s+/i, "");

  // The name is the subject; from the first verb on it is description:
  // "Joe's Cafe is a ...", "Bright Smile Dental offers ...".
  text = text.split(
    /\s+(?:is|are|was|were|offers?|provides?|serves?|serving|offering|providing|speciali[sz]es?|speciali[sz]ing|has|have|helps?|delivers?|runs?|operates?|makes?|sells?|does|do|can|will)\b/i
  )[0];

  // Drop a trailing location clause: "family dentist in Parramatta",
  // "solicitor based in Perth". A capitalised place is always a clause, and so
  // is anything following two or more words; that keeps names like
  // "Bread in Common" intact.
  const location = text.match(
    /\s+(?:(?:located|based|situated|serving)\s+)?(?:in|at|near|around|across)\s+(.*)$/u
  );
  if (location) {
    const before = text.slice(0, location.index ?? 0);
    if (/^[A-Z0-9]/.test(location[1]) || before.trim().split(/\s+/).length >= 2) {
      text = before;
    }
  }

  text = text.replace(/[\s,&/-]+$/g, "").trim();

  // Cut on a word boundary so no word is ever emitted half-finished.
  const MAX_LENGTH = 40;
  if (text.length > MAX_LENGTH) {
    const head = text.slice(0, MAX_LENGTH);
    const lastSpace = head.lastIndexOf(" ");
    text = (lastSpace > 0 ? head.slice(0, lastSpace) : head).replace(/[\s,&/-]+$/g, "").trim();
  }

  // A dangling conjunction is not part of a name either.
  return text.replace(/\s+(?:and|or|of|for|the|a|an|in|at|on|with|&)$/i, "").trim();
}

function isNameLike(candidate: string): boolean {
  const words = candidate.split(/\s+/).filter(Boolean);
  if (!words.length) return false;
  const bare = words.map((word) => word.toLowerCase().replace(/[^a-z0-9'’]/g, ""));
  // Nothing but description words ("family dentist", "plumbing services").
  if (!bare.some((word) => word && !GENERIC_NAME_WORDS.has(word))) return false;
  // A proper noun carries the name; a bare capitalised adjective at the start of
  // a sentence does not ("A Family Dentist in Parramatta").
  return words.some(
    (word, i) =>
      (/^[A-Z0-9]/.test(word) || /['’]s$/i.test(word)) && !GENERIC_NAME_WORDS.has(bare[i])
  );
}

function extractName(description: string, businessType: string): string {
  const templateDefault = BUSINESS_TEMPLATES[businessType]?.defaultName;
  // Templates whose default is already an honest placeholder ("Your Clinic",
  // "Your Practice") keep it; invented-sounding defaults never stand in for a
  // name the description did not give.
  const fallback =
    templateDefault && /^Your\b/.test(templateDefault) ? templateDefault : PLACEHOLDER_NAME;

  // "a cafe called Joe's" / 'the "Little Bakery"' — an explicit name is taken
  // as written.
  const explicit = description.match(
    /(?:called|named|known\s+as)\s+["“']?([^",.;!?\n]{2,60})/i
  );
  const quoted = description.match(/["“]([^"”\n]{2,60})["”]/);
  const named = explicit?.[1] ?? quoted?.[1];
  if (named) {
    const cleaned = nameCandidate(named.replace(/["“”]/g, ""));
    if (cleaned && cleaned.length > 1) return titleCaseName(cleaned);
  }

  const candidate = nameCandidate(description);
  if (!candidate || !isNameLike(candidate)) return fallback;
  return titleCaseName(candidate);
}

// UI chrome strings, translated for the most common languages.
// Keys are English; values are Record<langCode, translation>. Falls back to English.
const UI_STRINGS: Record<string, Record<string, string>> = {
  About: { es: "Nosotros", fr: "À propos", de: "Über uns", it: "Chi siamo", pt: "Sobre nós", ja: "私たちについて", zh: "关于我们", ar: "من نحن" },
  Services: { es: "Servicios", fr: "Services", de: "Leistungen", it: "Servizi", pt: "Serviços", ja: "サービス", zh: "服务", ar: "خدماتنا" },
  Testimonials: { es: "Testimonios", fr: "Témoignages", de: "Bewertungen", it: "Testimonianze", pt: "Depoimentos", ja: "お客様の声", zh: "客户评价", ar: "آراء العملاء" },
  Contact: { es: "Contacto", fr: "Contact", de: "Kontakt", it: "Contatti", pt: "Contato", ja: "お問い合わせ", zh: "联系我们", ar: "اتصل بنا" },
  "Open For Business": { es: "Abierto al público", fr: "Ouvert au public", de: "Geöffnet", it: "Aperto", pt: "Aberto", ja: "営業中", zh: "营业中", ar: "مفتوح للعمل" },
  "Get Started": { es: "Empezar", fr: "Commencer", de: "Loslegen", it: "Inizia", pt: "Começar", ja: "はじめる", zh: "开始", ar: "ابدأ" },
  "Our Services": { es: "Nuestros servicios", fr: "Nos services", de: "Unsere Leistungen", it: "I nostri servizi", pt: "Nossos serviços", ja: "サービス内容", zh: "我们的服务", ar: "خدماتنا" },
  "Our Story": { es: "Nuestra historia", fr: "Notre histoire", de: "Unsere Geschichte", it: "La nostra storia", pt: "Nossa história", ja: "私たちのストーリー", zh: "我们的故事", ar: "قصتنا" },
  "What We Offer": { es: "Qué ofrecemos", fr: "Ce que nous proposons", de: "Was wir anbieten", it: "Cosa offriamo", pt: "O que oferecemos", ja: "私たちの提供内容", zh: "我们提供什么", ar: "ماذا نقدم" },
  "What Clients Say": { es: "Qué dicen los clientes", fr: "Ce que disent nos clients", de: "Das sagen Kunden", it: "Cosa dicono i clienti", pt: "O que dizem os clientes", ja: "お客様の声", zh: "客户评价", ar: "ماذا يقول العملاء" },
  "Get In Touch": { es: "Ponte en contacto", fr: "Entrez en contact", de: "Kontakt aufnehmen", it: "Mettiti in contatto", pt: "Entre em contato", ja: "お問い合わせ", zh: "联系我们", ar: "تواصل معنا" },
  "Built with SiteLaunch AI": { es: "Creado con SiteLaunch AI", fr: "Créé avec SiteLaunch AI", de: "Erstellt mit SiteLaunch AI", it: "Creato con SiteLaunch AI", pt: "Criado com SiteLaunch AI", ja: "SiteLaunch AIで作成", zh: "由SiteLaunch AI创建", ar: "تم إنشاؤه بواسطة SiteLaunch AI" },
};

function T(str: string, lang: string): string {
  return UI_STRINGS[str]?.[lang] || str;
}

// Avatar content for a testimonial name. A placeholder name ("[Customer name]")
// stands for no real person, so it shows a person glyph instead of the stray
// letter of a bracketed label. Real names keep their initial.
function avatarContent(name: string): string {
  const label = name || "";
  if (/^\s*\[/.test(label)) return '<i class="fas fa-user"></i>';
  const m = /[A-Za-z0-9]/.exec(label);
  return m ? m[0].toUpperCase() : '<i class="fas fa-user"></i>';
}

// Google Fonts needs the family on its own, spaces as "+" and weights after a
// colon: `family=Playfair+Display:wght@400;500;600&display=swap`. Handing it the
// raw CSS stack ("'Playfair Display', serif") produced an invalid URL that the
// browser dropped, so every page silently fell back to a system font.
function googleFontFamilyParam(fontStack: string): string {
  const family = (fontStack || "")
    .split(",")[0]
    .trim()
    .replace(/['"]/g, "")
    .trim()
    .replace(/ /g, "+");
  return family ? `family=${family}:wght@400;500;600&display=swap` : "";
}

/* ─────────────────────────── 3D visuals layer (opt-in) ───────────────────────
 * A decoration layer on top of whichever template was picked — not a twelfth
 * template and not a change to any of the eleven layouts. It adds three things:
 * one WebGL solid behind the hero, a pointer tilt on the card grids, and a
 * shallow scroll parallax on the sections.
 *
 * It is OFF unless the request says so (`threeD: true`) or the description says
 * "3D" / "interactive" / "immersive" / "parallax" / "animated". With it off every
 * insertion point in generateHtml interpolates "" and the page is byte-for-byte
 * the page it was before; the whole layer is these three functions plus four
 * `${threeD ? … : ""}` sites, so it is easy to find and easy to switch off.
 *
 * No third-party dependency: the shaders and the geometry are written inline,
 * because a published page must not need a CDN to look right. If WebGL is
 * missing, a shader will not compile, the context is lost, or the visitor asks
 * for reduced motion, the canvas is never added and the flat hero renders.
 * ------------------------------------------------------------------------- */
const THREE_D_KEYWORDS = [
  "3d",
  "three-dimensional",
  "three dimensional",
  "interactive",
  "immersive",
  "parallax",
  "animated",
];

// Folded the same way the template keywords are: case-insensitive, accents off.
function descriptionAsksFor3D(description: string): boolean {
  const lower = normaliseForMatch(description || "");
  return THREE_D_KEYWORDS.some((kw) => lower.includes(normaliseForMatch(kw)));
}

/** True when the 3D layer should be built: the switch, or a 3D word in the text. */
export function wantsThreeD(description: string, threeD?: boolean): boolean {
  return threeD === true || descriptionAsksFor3D(description);
}

// Styles for the layer. Emitted only when it is on, so the page carries no
// unused rules otherwise. `sl3d` is on <html>; the hero slot sits immediately
// before the hero's text container, which is raised above the canvas here.
function threeDStyle(): string {
  return `
    /* 3D layer */
    .sl3d-hero { position: absolute; top: 0; right: 0; bottom: 0; width: min(46%, 560px); z-index: 0; pointer-events: none; opacity: 0; transition: opacity 900ms ease; -webkit-mask-image: radial-gradient(ellipse at 62% 50%, #000 38%, transparent 76%); mask-image: radial-gradient(ellipse at 62% 50%, #000 38%, transparent 76%); }
    .sl3d-hero.sl3d-on { opacity: 1; }
    .sl3d-hero canvas { display: block; width: 100%; height: 100%; }
    /* The hero text always paints above the canvas, never through it. */
    .sl3d-hero + div { position: relative; z-index: 1; }
    .sl3d .sl3d-grid { perspective: 1000px; }
    .sl3d .sl3d-card { transform-style: preserve-3d; transition: transform 220ms ease-out, box-shadow 220ms ease-out; }
    @media (max-width: 767px) { .sl3d-hero { display: none; } }
    @media (prefers-reduced-motion: reduce) {
      .sl3d-hero { display: none; }
      .sl3d .sl3d-card { transition: none; transform: none !important; }
      .sl3d .sl3d-parallax { transform: none !important; }
    }`;
}

// The empty slot the script fills. Nothing is drawn here without JS and WebGL,
// so a page whose canvas never starts has no canvas at all — not an empty box.
function threeDHeroSlot(): string {
  return `<div class="sl3d-hero" aria-hidden="true"></div>`;
}

// Geometry, shaders, the animation loop and the CSS 3D behaviour, all inline.
// Every failure path returns quietly: no canvas, no console error, flat page.
function threeDScript(primaryColor: string): string {
  const color = String(primaryColor || "#0f766e").replace(/[^#0-9a-fA-F]/g, "");
  return `
  <script>
    (function () {
      var hero = document.querySelector('.sl3d-hero');
      if (!hero) return;
      var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
      if (mq && mq.matches) return;
      var raf = window.requestAnimationFrame;
      if (!raf) return;
      var PRIMARY = "${color}";

      // ---- the solid: an icosahedron, 12 corners and 20 faces ----
      var t = (1 + Math.sqrt(5)) / 2;
      var raw = [[-1,t,0],[1,t,0],[-1,-t,0],[1,-t,0],[0,-1,t],[0,1,t],[0,-1,-t],[0,1,-t],[t,0,-1],[t,0,1],[-t,0,-1],[-t,0,1]];
      var V = [];
      for (var i = 0; i < raw.length; i++) {
        var l = Math.sqrt(raw[i][0]*raw[i][0] + raw[i][1]*raw[i][1] + raw[i][2]*raw[i][2]);
        V.push([raw[i][0]/l, raw[i][1]/l, raw[i][2]/l]);
      }
      var F = [[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],[3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
      var facePos = [], faceNorm = [], edgePos = [], edgeNorm = [], seen = {};
      for (var f = 0; f < F.length; f++) {
        var a = V[F[f][0]], b = V[F[f][1]], c = V[F[f][2]];
        var abx = b[0]-a[0], aby = b[1]-a[1], abz = b[2]-a[2];
        var acx = c[0]-a[0], acy = c[1]-a[1], acz = c[2]-a[2];
        var nx = aby*acz - abz*acy, ny = abz*acx - abx*acz, nz = abx*acy - aby*acx;
        var nl = Math.sqrt(nx*nx + ny*ny + nz*nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        var corners = [a, b, c];
        for (var q = 0; q < 3; q++) {
          facePos.push(corners[q][0], corners[q][1], corners[q][2]);
          faceNorm.push(nx, ny, nz);
        }
        for (var e = 0; e < 3; e++) {
          var p1 = F[f][e], p2 = F[f][(e + 1) % 3];
          var key = p1 < p2 ? p1 + '-' + p2 : p2 + '-' + p1;
          if (seen[key]) continue;
          seen[key] = 1;
          edgePos.push(V[p1][0], V[p1][1], V[p1][2], V[p2][0], V[p2][1], V[p2][2]);
          edgeNorm.push(0, 0, 1, 0, 0, 1);
        }
      }

      var canvas = document.createElement('canvas');
      var gl = null;
      function fail() {
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
        hero.classList.remove('sl3d-on');
      }

      // ---- CSS 3D: tilt on the card grids, shallow parallax on the sections ----
      var grids = document.querySelectorAll('section .grid');
      for (var g = 0; g < grids.length; g++) {
        (function (grid) {
          var cards = [];
          for (var k = 0; k < grid.children.length; k++) {
            if (grid.children[k].tagName === 'DIV') cards.push(grid.children[k]);
          }
          if (cards.length < 2 || cards.length > 6) return;
          grid.classList.add('sl3d-grid');
          for (var c2 = 0; c2 < cards.length; c2++) cards[c2].classList.add('sl3d-card');
          grid.addEventListener('pointermove', function (event) {
            for (var j = 0; j < cards.length; j++) {
              var r = cards[j].getBoundingClientRect();
              var cx = (event.clientX - r.left) / r.width - 0.5;
              var cy = (event.clientY - r.top) / r.height - 0.5;
              if (cx < -0.55 || cx > 0.55 || cy < -0.55 || cy > 0.55) { cards[j].style.transform = ''; continue; }
              cards[j].style.transform = 'rotateX(' + (-cy * 4).toFixed(2) + 'deg) rotateY(' + (cx * 5).toFixed(2) + 'deg)';
            }
          });
          grid.addEventListener('pointerleave', function () {
            for (var j = 0; j < cards.length; j++) cards[j].style.transform = '';
          });
        })(grids[g]);
      }

      var layers = [];
      var sections = document.querySelectorAll('section');
      for (var s = 0; s < sections.length; s++) {
        if (sections[s].querySelector('.sl3d-hero')) continue;
        var inner = sections[s].firstElementChild;
        if (!inner) continue;
        inner.classList.add('sl3d-parallax');
        layers.push(inner);
      }
      var ticking = false;
      function parallax() {
        ticking = false;
        var vh = window.innerHeight || 800;
        for (var p = 0; p < layers.length; p++) {
          var rect = layers[p].getBoundingClientRect();
          var mid = rect.top + rect.height / 2 - vh / 2;
          var shift = Math.max(-1, Math.min(1, mid / vh)) * -10;
          layers[p].style.transform = 'translate3d(0,' + shift.toFixed(2) + 'px,0)';
        }
      }
      window.addEventListener('scroll', function () {
        if (ticking) return;
        ticking = true;
        raf(parallax);
      }, { passive: true });
      parallax();

      // ---- WebGL hero: one slowly turning solid, flat-shaded, wireframe edges ----
      try {
        gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: false }) ||
             canvas.getContext('experimental-webgl', { alpha: true, antialias: true, premultipliedAlpha: false });
      } catch (err) { gl = null; }
      if (!gl) return;

      var VS = 'attribute vec3 aPos; attribute vec3 aNormal; uniform float uTime; uniform vec2 uFit; varying float vLight;' +
        'void main(){ float a = uTime * 0.28; float ca = cos(a); float sa = sin(a);' +
        ' vec3 p = vec3(ca * aPos.x + sa * aPos.z, aPos.y, -sa * aPos.x + ca * aPos.z);' +
        ' vec3 n = vec3(ca * aNormal.x + sa * aNormal.z, aNormal.y, -sa * aNormal.x + ca * aNormal.z);' +
        ' float ct = 0.9492; float st = 0.3146;' +
        ' p = vec3(p.x, ct * p.y - st * p.z, st * p.y + ct * p.z);' +
        ' n = vec3(n.x, ct * n.y - st * n.z, st * n.y + ct * n.z);' +
        ' vec2 xy = p.xy * (1.75 / (3.5 - p.z)) * uFit;' +
        ' vLight = 0.45 + 0.55 * max(dot(n, normalize(vec3(0.35, 0.75, 0.55))), 0.0);' +
        ' gl_Position = vec4(xy, p.z * 0.25, 1.0); }';
      var FS = 'precision mediump float; uniform vec3 uColor; uniform float uAlpha; varying float vLight;' +
        'void main(){ gl_FragColor = vec4(uColor * (0.58 + 0.42 * vLight), uAlpha); }';

      function compile(kind, src) {
        var sh = gl.createShader(kind);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        return gl.getShaderParameter(sh, gl.COMPILE_STATUS) ? sh : null;
      }
      var vs = compile(gl.VERTEX_SHADER, VS);
      var fs = compile(gl.FRAGMENT_SHADER, FS);
      if (!vs || !fs) return;
      var prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
      gl.useProgram(prog);

      function buffer(data) {
        var buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
        return buf;
      }
      var facePosBuf = buffer(facePos), faceNormBuf = buffer(faceNorm);
      var edgePosBuf = buffer(edgePos), edgeNormBuf = buffer(edgeNorm);

      var aPos = gl.getAttribLocation(prog, 'aPos');
      var aNormal = gl.getAttribLocation(prog, 'aNormal');
      var uTime = gl.getUniformLocation(prog, 'uTime');
      var uFit = gl.getUniformLocation(prog, 'uFit');
      var uColor = gl.getUniformLocation(prog, 'uColor');
      var uAlpha = gl.getUniformLocation(prog, 'uAlpha');

      function bind(posBuf, normBuf) {
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
        gl.enableVertexAttribArray(aNormal);
        gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 0, 0);
      }

      function rgb(hex) {
        var h = String(hex || '#0f766e').replace('#', '');
        if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
        var v = parseInt(h, 16);
        if (!isFinite(v)) v = 0x0f766e;
        return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
      }
      var base = rgb(PRIMARY);
      var wire = [Math.min(1, base[0] * 0.5 + 0.45), Math.min(1, base[1] * 0.5 + 0.45), Math.min(1, base[2] * 0.5 + 0.45)];

      var fitX = 1, fitY = 1;
      function resize() {
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        var w = Math.max(1, Math.round(hero.clientWidth * dpr));
        var h = Math.max(1, Math.round(hero.clientHeight * dpr));
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        gl.viewport(0, 0, w, h);
        fitX = w > h ? h / w : 1;
        fitY = h > w ? w / h : 1;
      }

      function draw(now) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform1f(uTime, now / 1000);
        gl.uniform2f(uFit, fitX, fitY);
        gl.uniform3f(uColor, base[0], base[1], base[2]);
        gl.uniform1f(uAlpha, 0.55);
        bind(facePosBuf, faceNormBuf);
        gl.drawArrays(gl.TRIANGLES, 0, facePos.length / 3);
        gl.depthMask(false);
        gl.uniform3f(uColor, wire[0], wire[1], wire[2]);
        gl.uniform1f(uAlpha, 0.35);
        bind(edgePosBuf, edgeNormBuf);
        gl.drawArrays(gl.LINES, 0, edgePos.length / 3);
        gl.depthMask(true);
      }

      var running = false, visible = true, frame = 0;
      function tick(now) {
        if (!running) return;
        frame = raf(tick);
        resize();
        draw(now);
      }
      function start() {
        if (running || !visible || document.hidden) return;
        running = true;
        frame = raf(tick);
      }
      function stop() {
        running = false;
        if (frame && window.cancelAnimationFrame) window.cancelAnimationFrame(frame);
        frame = 0;
      }

      if (window.IntersectionObserver) {
        new IntersectionObserver(function (entries) {
          visible = entries[0].isIntersecting;
          if (visible) start(); else stop();
        }, { threshold: 0 }).observe(hero);
      }
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) stop(); else start();
      });
      canvas.addEventListener('webglcontextlost', function (event) {
        event.preventDefault();
        stop();
        fail();
      });

      try {
        hero.appendChild(canvas);
        resize();
        draw(0);
        hero.classList.add('sl3d-on');
        start();
      } catch (err) { fail(); }
    })();
  </script>`;
}

function generateHtml(data: WebsiteData["metadata"], content: any, lang: string = "en", threeD: boolean = false): string {
  const bodyFontParam = googleFontFamilyParam(data.fontFamily);
  // A dark-hero template (trades) uses its secondary colour as a dark slate panel,
  // so the contact section is forced onto a light surface — otherwise its
  // text-gray-900 headings would land dark-on-dark.
  const contactBg = content.darkHero ? "#f1f5f9" : data.secondaryColor;
  // One list, rendered twice: inline on desktop (`hidden md:flex`) and stacked in
  // the mobile panel the hamburger opens. Built once so the two can never drift.
  const navItems: { href: string; label: string }[] = [
    ...(content.hideAbout ? [] : [{ href: "#about", label: T("About", lang) }]),
    { href: "#services", label: content.servicesNavLabel || T("Services", lang) },
    ...(content.navLinks || []).map((l: any) => ({ href: l.href, label: l.label })),
    ...(content.hideTestimonials ? [] : [{ href: "#testimonials", label: T("Testimonials", lang) }]),
    { href: "#contact", label: T("Contact", lang) },
  ];
  const navLinksHtml = (anchorClass: string) =>
    navItems.map((l) => `<a href="${l.href}" class="${anchorClass}">${l.label}</a>`).join("");
  return `<!DOCTYPE html>
<html lang="${lang}"${threeD ? ' class="sl3d"' : ""}>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${data.name}</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.0/css/all.min.css">
  <style>
    ${bodyFontParam ? `@import url('https://fonts.googleapis.com/css2?${bodyFontParam}');` : ""}
    ${content.headingFontFamily ? `@import url('https://fonts.googleapis.com/css2?family=${content.headingFontFamily.replace(/['"]/g, "").split(",")[0].trim().replace(/ /g, "+")}&display=swap');` : ""}
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: ${data.fontFamily}, sans-serif; }
    ${content.headingFontFamily ? `h1, h2, h3 { font-family: ${content.headingFontFamily}; }` : ""}
    .gradient-bg { background: linear-gradient(135deg, ${data.primaryColor}, ${data.secondaryColor}); }${threeD ? threeDStyle() : ""}
  </style>
</head>
<body>
  <nav class="sticky top-0 z-50 bg-white/95 backdrop-blur border-b border-gray-100">
    <div class="max-w-6xl mx-auto px-6 py-3 flex items-center justify-between">
      <div class="flex items-center gap-2">
        <div class="w-8 h-8 rounded-lg gradient-bg flex items-center justify-center text-white font-bold text-sm">${data.logoText[0]}</div>
        <span class="font-bold text-lg">${data.name}</span>
      </div>
      <div class="hidden md:flex items-center gap-6 text-sm font-medium text-gray-600">
        ${navLinksHtml("hover:text-gray-900")}
      </div>
      <button type="button" id="nav-toggle" class="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-gray-200 text-gray-700" aria-label="Menu" aria-expanded="false" aria-controls="nav-panel">
        <i class="fas fa-bars"></i>
      </button>
    </div>
    <div id="nav-panel" class="hidden md:hidden border-t border-gray-100 bg-white">
      <div class="max-w-6xl mx-auto px-6 py-2 flex flex-col text-sm font-medium text-gray-600">
        ${navLinksHtml("block py-2 hover:text-gray-900")}
      </div>
    </div>
  </nav>

  <section class="relative min-h-[80vh] flex items-center" style="${content.darkHero ? `background:${data.secondaryColor}` : `background: linear-gradient(135deg, ${data.primaryColor}15, ${data.secondaryColor}30)`}">
    ${threeD ? threeDHeroSlot() + "\n    " : ""}<div class="max-w-6xl mx-auto px-6 py-20">
      <div class="max-w-3xl">
        <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold mb-6" style="${content.darkHero ? `background:${data.primaryColor};color:${data.secondaryColor}` : `background:${data.primaryColor}20;color:${data.primaryColor}`}">
          <span>★</span> ${content.heroBadge || T("Open For Business", lang)}
        </div>
        <h1 class="text-5xl md:text-7xl font-extrabold leading-[0.95] tracking-tight ${content.darkHero ? "text-white" : "text-gray-900"}">${content.heroTitle}</h1>
        <p class="mt-6 text-lg md:text-xl ${content.darkHero ? "text-slate-300" : "text-gray-600"} max-w-xl leading-relaxed">${content.heroSubtitle}</p>
        <div class="mt-8 flex flex-wrap gap-3">
          <a href="${content.ctaPrimary?.href || "#contact"}" class="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold text-white shadow-lg hover:brightness-110 transition-all" style="background:${data.primaryColor}">${content.ctaPrimary?.label || T("Get Started", lang)} <i class="fas fa-arrow-right text-xs"></i></a>
          <a href="${content.ctaSecondary?.href || "#services"}" class="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold text-gray-700 bg-white shadow-sm hover:shadow transition-all border border-gray-200">${content.ctaSecondary?.label || T("Our Services", lang)}</a>
        </div>
      </div>
    </div>
  </section>

  ${content.availability ? `
  <section class="px-6 py-3 border-t border-b border-white/10" style="background:${data.secondaryColor}">
    <div class="max-w-6xl mx-auto flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center text-sm font-bold">
      <i class="fas ${content.availability.icon || "fa-bolt"}" style="color:${data.primaryColor}"></i>
      <span style="color:${data.primaryColor}">${content.availability.text}</span>
      <span class="text-white">— ${content.availability.detail}</span>
    </div>
  </section>
  ` : ""}${content.portfolioGallery ? `
  <section id="gallery" class="py-20 px-6 bg-gray-50">
    <div class="max-w-6xl mx-auto">
      <div class="text-center mb-12">
        <div class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-widest mb-4" style="background:${data.primaryColor}10;color:${data.primaryColor}">${content.portfolioGallery.eyebrow}</div>
        <h2 class="text-4xl md:text-5xl font-extrabold tracking-tight text-gray-900">${content.portfolioGallery.heading}</h2>
        <p class="mt-4 text-sm text-gray-500 max-w-xl mx-auto">${content.portfolioGallery.note}</p>
      </div>
      <div class="grid grid-cols-2 md:grid-cols-3 gap-4">
        ${content.portfolioGallery.items.map((g: any) => `
        <div class="bg-white rounded-2xl overflow-hidden shadow-sm border border-gray-100">
          <div class="h-40 md:h-52 flex flex-col items-center justify-center gap-2 border-b border-dashed border-gray-300" style="background:${data.secondaryColor}0d">
            <i class="fas fa-image text-xl" style="color:${data.primaryColor}"></i>
            <span class="text-[10px] font-bold uppercase tracking-widest text-center px-4" style="color:${data.primaryColor}">${g.label}</span>
          </div>
          <div class="p-4">
            <div class="text-[10px] font-bold uppercase tracking-widest text-gray-400 mb-1">${g.tag}</div>
            <div class="text-sm font-bold text-gray-900">${g.caption}</div>
          </div>
        </div>
        `).join("")}
      </div>
    </div>
  </section>
  ` : ""}

  ${content.hideAbout ? "" : `<section id="about" class="py-20 px-6">
    <div class="max-w-4xl mx-auto text-center">
      <div class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-widest mb-4" style="background:${data.primaryColor}10;color:${data.primaryColor}">${T("About", lang)}</div>
      <h2 class="text-4xl md:text-5xl font-extrabold tracking-tight text-gray-900">${content.aboutHeading || T("Our Story", lang)}</h2>
      <p class="mt-6 text-lg text-gray-600 leading-relaxed max-w-2xl mx-auto">${content.aboutText}</p>
    </div>
  </section>`}

  <section id="services" class="py-20 px-6 bg-gray-50">
    <div class="max-w-6xl mx-auto">
      <div class="text-center mb-12">
        <div class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-widest mb-4" style="background:${data.primaryColor}10;color:${data.primaryColor}">${content.servicesEyebrow || T("Services", lang)}</div>
        <h2 class="text-4xl md:text-5xl font-extrabold tracking-tight text-gray-900">${content.servicesHeading || T("What We Offer", lang)}</h2>${content.servicesNote ? `<p class="mt-4 text-sm text-gray-500 max-w-xl mx-auto">${content.servicesNote}</p>` : ""}
      </div>
      <div class="grid md:grid-cols-3 gap-6">
        ${content.services.map((s: any) => `
        <div class="bg-white rounded-2xl p-6 shadow-sm border border-gray-100 hover:shadow-md transition-all">
          <div class="w-10 h-10 rounded-xl flex items-center justify-center text-white text-sm font-bold mb-4" style="background:${data.primaryColor}"><i class="fas ${s.icon || "fa-circle-check"}"></i></div>
          <h3 class="text-lg font-bold text-gray-900">${s.title}</h3>
          <p class="mt-2 text-sm text-gray-500">${s.desc}</p>
          ${s.price ? `<div class="mt-4 text-xs font-bold" style="color:${data.primaryColor}">${s.price}</div>` : ""}
        </div>
        `).join("")}
      </div>
    </div>
  </section>

  ${content.openingHours ? `<section id="hours" class="py-20 px-6">
    <div class="max-w-3xl mx-auto">
      <div class="text-center mb-10">
        <div class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-widest mb-4" style="background:${data.primaryColor}10;color:${data.primaryColor}">${content.openingHours.eyebrow}</div>
        <h2 class="text-4xl md:text-5xl font-extrabold tracking-tight text-gray-900">${content.openingHours.heading}</h2>
        <p class="mt-4 text-sm text-gray-500 max-w-xl mx-auto">${content.openingHours.note}</p>
      </div>
      <div class="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden divide-y divide-gray-100">
        ${content.openingHours.items.map((h: any) => `
        <div class="flex items-center justify-between gap-4 px-6 py-4">
          <span class="text-sm font-bold text-gray-900">${h.label}</span>
          <span class="text-sm font-semibold" style="color:${data.primaryColor}">${h.value}</span>
        </div>
        `).join("")}
      </div>
    </div>
  </section>
  ` : ""}${content.listings ? `
  <section id="listings" class="py-20 px-6">
    <div class="max-w-6xl mx-auto">
      <div class="text-center mb-12">
        <div class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-widest mb-4" style="background:${data.primaryColor}10;color:${data.primaryColor}">Listings</div>
        <h2 class="text-4xl md:text-5xl font-extrabold tracking-tight text-gray-900">${content.listings.heading}</h2>
        <p class="mt-4 text-sm text-gray-500 max-w-xl mx-auto">${content.listings.note}</p>
      </div>
      <div class="grid md:grid-cols-3 gap-6">
        ${content.listings.items.map((p: any) => `
        <div class="bg-white rounded-2xl overflow-hidden shadow-sm border border-gray-100 hover:shadow-md transition-all">
          <div class="h-36 flex items-center justify-center text-[10px] font-bold uppercase tracking-widest text-white/70" style="background:${data.primaryColor}">Photo placeholder</div>
          <div class="p-6">
            <div class="text-[10px] font-bold uppercase tracking-widest mb-2" style="color:${data.primaryColor}">${p.type}</div>
            <h3 class="text-lg font-bold text-gray-900">${p.suburb}</h3>
            <p class="mt-2 text-sm text-gray-500">${p.spec}</p>
            <div class="mt-4 pt-4 border-t border-gray-100 flex items-center justify-between">
              <span class="text-sm font-bold text-gray-900">${p.price}</span>
              <span class="text-[10px] font-bold uppercase tracking-widest text-gray-400">${p.status}</span>
            </div>
          </div>
        </div>
        `).join("")}
      </div>
    </div>
  </section>
  ` : ""}${content.practitioners ? `
  <section id="practitioners" class="py-20 px-6">
    <div class="max-w-6xl mx-auto">
      <div class="text-center mb-12">
        <div class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-widest mb-4" style="background:${data.primaryColor}10;color:${data.primaryColor}">${content.practitioners.eyebrow}</div>
        <h2 class="text-4xl md:text-5xl font-extrabold tracking-tight text-gray-900">${content.practitioners.heading}</h2>
        <p class="mt-4 text-sm text-gray-500 max-w-xl mx-auto">${content.practitioners.note}</p>
      </div>
      <div class="grid md:grid-cols-3 gap-6">
        ${content.practitioners.items.map((p: any) => `
        <div class="bg-white rounded-2xl p-6 shadow-sm border border-gray-100">
          <div class="w-10 h-10 rounded-xl flex items-center justify-center text-white text-sm font-bold mb-4" style="background:${data.primaryColor}"><i class="fas ${content.practitioners.icon}"></i></div>
          <h3 class="text-lg font-bold text-gray-900">${p.name}</h3>
          <div class="mt-4 space-y-2">
            ${p.details.map((d: any) => `
            <div>
              <div class="text-[10px] font-bold uppercase tracking-widest text-gray-400">${d.label}</div>
              <div class="text-sm font-semibold text-gray-700">${d.value}</div>
            </div>
            `).join("")}
          </div>
        </div>
        `).join("")}
      </div>
    </div>
  </section>
  ` : ""}

  ${content.processSteps ? `
  <section id="process" class="py-20 px-6 bg-gray-50">
    <div class="max-w-5xl mx-auto">
      <div class="text-center mb-12">
        <div class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-widest mb-4" style="background:${data.primaryColor}10;color:${data.primaryColor}">Process</div>
        <h2 class="text-4xl md:text-5xl font-extrabold tracking-tight text-gray-900">${content.processSteps.heading}</h2>
        <p class="mt-4 text-sm text-gray-500 max-w-xl mx-auto">${content.processSteps.note}</p>
      </div>
      <div class="grid md:grid-cols-3 gap-6">
        ${content.processSteps.steps.map((s: any, i: number) => `
        <div class="bg-white rounded-2xl p-6 shadow-sm border border-gray-100">
          <div class="w-10 h-10 rounded-xl flex items-center justify-center text-white text-sm font-bold mb-4" style="background:${data.primaryColor}">${i + 1}</div>
          <h3 class="text-lg font-bold text-gray-900">${s.title}</h3>
          <p class="mt-2 text-sm text-gray-500">${s.desc}</p>
        </div>
        `).join("")}
      </div>
    </div>
  </section>
  ` : ""}${content.approach ? `
  <section id="approach" class="py-20 px-6">
    <div class="max-w-4xl mx-auto text-center">
      <div class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-widest mb-4" style="background:${data.primaryColor}10;color:${data.primaryColor}">${content.approach.eyebrow}</div>
      <h2 class="text-4xl md:text-5xl font-extrabold tracking-tight text-gray-900">${content.approach.heading}</h2>
      <p class="mt-6 text-lg text-gray-600 leading-relaxed max-w-2xl mx-auto">${content.approach.text}</p>
    </div>
  </section>
  ` : ""}

  ${content.serviceArea ? `
  <section id="service-area" class="py-20 px-6" style="background:${data.secondaryColor}">
    <div class="max-w-5xl mx-auto text-center">
      <div class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-widest mb-4" style="background:${data.primaryColor};color:${data.secondaryColor}">${content.serviceArea.eyebrow}</div>
      <h2 class="text-4xl md:text-5xl font-extrabold tracking-tight text-white">${content.serviceArea.lead}</h2>
      <p class="mt-4 text-sm text-slate-300 max-w-xl mx-auto">${content.serviceArea.note}</p>
      <div class="mt-8 flex flex-wrap justify-center gap-3">
        ${content.serviceArea.suburbs.map((s: string) => `
        <span class="px-4 py-2 rounded-full text-sm font-semibold text-white bg-white/10 border border-white/20">${s}</span>
        `).join("")}
      </div>
    </div>
  </section>
  ` : ""}

  ${content.credentials ? `
  <section id="credentials" class="py-16 px-6 bg-white border-b border-gray-100">
    <div class="max-w-6xl mx-auto">
      <div class="text-center mb-10">
        <div class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-widest mb-4" style="background:${data.primaryColor}10;color:${data.primaryColor}">${content.credentials.eyebrow || "Credentials"}</div>
        <h2 class="text-3xl md:text-4xl font-extrabold tracking-tight text-gray-900">${content.credentials.heading}</h2>
        <p class="mt-4 text-sm text-gray-500 max-w-xl mx-auto">${content.credentials.note}</p>
      </div>
      <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
        ${content.credentials.items.map((c: any) => `
        <div class="rounded-2xl p-5 text-center bg-gray-50 border border-gray-200">
          <div class="text-[10px] font-bold uppercase tracking-widest text-gray-400 mb-2">${c.label}</div>
          <div class="text-sm font-bold text-gray-900">${c.value}</div>
        </div>
        `).join("")}
      </div>
    </div>
  </section>
  ` : ""}${content.fees ? `
  <section id="fees" class="py-20 px-6 bg-gray-50">
    <div class="max-w-4xl mx-auto">
      <div class="text-center mb-10">
        <div class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-widest mb-4" style="background:${data.primaryColor}10;color:${data.primaryColor}">${content.fees.eyebrow}</div>
        <h2 class="text-4xl md:text-5xl font-extrabold tracking-tight text-gray-900">${content.fees.heading}</h2>
      </div>
      ${content.fees.tiers ? `<p class="text-lg text-gray-700 leading-relaxed max-w-2xl mx-auto text-center">${content.fees.text}</p>
      <div class="mt-8 grid md:grid-cols-3 gap-4">
        ${content.fees.tiers.map((t: any) => `
        <div class="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 text-center">
          <div class="text-[10px] font-bold uppercase tracking-widest text-gray-400 mb-2">${t.name}</div>
          <div class="text-base font-bold text-gray-900">${t.price}</div>
          <p class="mt-2 text-xs text-gray-500">${t.note}</p>
        </div>
        `).join("")}
      </div>
      <p class="mt-6 text-xs text-gray-500 max-w-xl mx-auto text-center">${content.fees.note}</p>` : `<div class="bg-white rounded-2xl border border-gray-200 shadow-sm p-8 text-center">
        <p class="text-lg text-gray-700 leading-relaxed max-w-2xl mx-auto">${content.fees.text}</p>
        <div class="mt-6 inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-bold text-white" style="background:${data.primaryColor}">${content.fees.placeholder}</div>${content.fees.extra ? `
        <div class="mt-3 inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-bold text-white" style="background:${data.primaryColor}">${content.fees.extra}</div>` : ""}
        <p class="mt-6 text-xs text-gray-500 max-w-xl mx-auto">${content.fees.note}</p>
      </div>`}
    </div>
  </section>
  ` : ""}${content.office ? `
  <section id="office" class="py-20 px-6" style="background:${data.secondaryColor}">
    <div class="max-w-5xl mx-auto">
      <div class="text-center">
        <div class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-widest mb-4" style="background:${data.primaryColor};color:${data.secondaryColor}">${content.office.eyebrow}</div>
        <h2 class="text-4xl md:text-5xl font-extrabold tracking-tight text-white">${content.office.heading}</h2>
        <p class="mt-4 text-sm text-slate-300 max-w-xl mx-auto">${content.office.note}</p>
      </div>
      <div class="mt-10 grid md:grid-cols-2 gap-4 max-w-3xl mx-auto">
        <div class="rounded-2xl p-5 text-center bg-white/10 border border-white/20">
          <i class="fas fa-map-marker-alt text-xl mb-3" style="color:${data.primaryColor}"></i>
          <div class="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">Address</div>
          <div class="text-sm font-semibold text-white">${content.office.address}</div>
        </div>
        <div class="rounded-2xl p-5 text-center bg-white/10 border border-white/20">
          <i class="fas fa-clock text-xl mb-3" style="color:${data.primaryColor}"></i>
          <div class="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">Opening hours</div>
          <div class="text-sm font-semibold text-white">${content.office.hours}</div>
        </div>
      </div>
      <p class="mt-8 text-center text-lg font-bold text-white">${content.office.lead}</p>
      <div class="mt-6 flex flex-wrap justify-center gap-3">
        ${content.office.suburbs.map((s: string) => `
        <span class="px-4 py-2 rounded-full text-sm font-semibold text-white bg-white/10 border border-white/20">${s}</span>
        `).join("")}
      </div>
    </div>
  </section>
  ` : ""}

  ${content.workGallery ? `
  <section id="work" class="py-20 px-6 bg-gray-50">
    <div class="max-w-6xl mx-auto">
      <div class="text-center mb-12">
        <div class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-widest mb-4" style="background:${data.primaryColor}10;color:${data.primaryColor}">Our Work</div>
        <h2 class="text-4xl md:text-5xl font-extrabold tracking-tight text-gray-900">${content.workGallery.heading}</h2>
        <p class="mt-4 text-sm text-gray-500 max-w-xl mx-auto">${content.workGallery.note}</p>
      </div>
      <div class="grid md:grid-cols-3 gap-6">
        ${content.workGallery.items.map((w: any) => `
        <div class="bg-white rounded-2xl overflow-hidden shadow-sm border border-gray-100">
          <div class="h-44 flex flex-col items-center justify-center gap-2 border-b border-dashed border-gray-300" style="background:${data.secondaryColor}0d">
            <i class="fas fa-camera text-xl" style="color:${data.primaryColor}"></i>
            <span class="text-[10px] font-bold uppercase tracking-widest text-center px-4" style="color:${data.primaryColor}">${w.label}</span>
          </div>
          <div class="p-6">
            <div class="text-[10px] font-bold uppercase tracking-widest text-gray-400 mb-2">${w.tag}</div>
            <h3 class="text-lg font-bold text-gray-900">${w.caption}</h3>
          </div>
        </div>
        `).join("")}
      </div>
    </div>
  </section>
  ` : ""}

  ${content.hideTestimonials ? "" : `<section id="testimonials" class="py-20 px-6">
    <div class="max-w-6xl mx-auto">
      <div class="text-center mb-12">
        <div class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-widest mb-4" style="background:${data.primaryColor}10;color:${data.primaryColor}">${T("Testimonials", lang)}</div>
        <h2 class="text-4xl md:text-5xl font-extrabold tracking-tight text-gray-900">${content.testimonialsHeading || T("What Clients Say", lang)}</h2>
      </div>
      <div class="grid md:grid-cols-3 gap-6">
        ${content.testimonials.map((t: any) => `
        <div class="bg-white rounded-2xl p-6 shadow-sm border border-gray-100">
          ${t.stars ? `<div class="flex items-center gap-1 text-amber-400 text-sm mb-4">${"★".repeat(t.stars)}</div>` : `<div class="text-[10px] font-bold uppercase tracking-widest text-gray-400 mb-4">Sample review</div>`}
          <p class="text-gray-600 text-sm leading-relaxed">"${t.text}"</p>
          <div class="mt-4 pt-4 border-t border-gray-100 flex items-center gap-3">
            <div class="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white" style="background:${data.primaryColor}">${avatarContent(t.name)}</div>
            <div><div class="text-sm font-semibold text-gray-900">${t.name}</div><div class="text-xs text-gray-500">${t.role}</div></div>
          </div>
        </div>
        `).join("")}
      </div>
    </div>
  </section>`}

  <section id="contact" class="py-20 px-6" style="background:${contactBg}">
    <div class="max-w-4xl mx-auto">
      <div class="text-center mb-12">
        <div class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-widest mb-4" style="background:${data.primaryColor}10;color:${data.primaryColor}">${T("Contact", lang)}</div>
        <h2 class="text-4xl md:text-5xl font-extrabold tracking-tight text-gray-900">${T("Get In Touch", lang)}</h2>
      </div>
      <div class="grid ${content.contactInfo.licence ? "md:grid-cols-4" : "md:grid-cols-3"} gap-6">
        <div class="bg-white rounded-2xl p-5 text-center shadow-sm">
          <i class="fas fa-map-marker-alt text-xl mb-3" style="color:${data.primaryColor}"></i>
          <p class="text-sm text-gray-600">${content.contactInfo.address}</p>
        </div>
        <div class="bg-white rounded-2xl p-5 text-center shadow-sm">
          <i class="fas fa-phone text-xl mb-3" style="color:${data.primaryColor}"></i>
          <p class="text-sm text-gray-600">${content.contactInfo.phoneLink ? `<a href="tel:${content.contactInfo.phone}" class="hover:underline">${content.contactInfo.phone}</a>` : content.contactInfo.phone}</p>
        </div>
        <div class="bg-white rounded-2xl p-5 text-center shadow-sm">
          <i class="fas fa-clock text-xl mb-3" style="color:${data.primaryColor}"></i>
          <p class="text-sm text-gray-600">${content.contactInfo.hours}</p>
        </div>
        ${content.contactInfo.licence ? `
        <div class="bg-white rounded-2xl p-5 text-center shadow-sm">
          <i class="fas fa-id-card text-xl mb-3" style="color:${data.primaryColor}"></i>
          <p class="text-sm text-gray-600">${content.contactInfo.licence}</p>
        </div>
        ` : ""}
      </div>
      <div class="mt-6 text-center">
        ${/^\[/.test(content.contactInfo.email)
          ? `<span class="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold text-white shadow-lg" style="background:${data.primaryColor}"><i class="fas fa-envelope"></i> ${content.contactInfo.email}</span>`
          : `<a href="mailto:${content.contactInfo.email}" class="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold text-white shadow-lg hover:brightness-110 transition-all" style="background:${data.primaryColor}"><i class="fas fa-envelope"></i> ${content.contactInfo.email}</a>`}
      </div>${content.contactInfo.note ? `<p class="mt-8 text-xs text-gray-500 max-w-xl mx-auto text-center">${content.contactInfo.note}</p>` : ""}
    </div>
  </section>

  <footer class="py-8 px-6 bg-gray-900 text-gray-400 text-center text-sm">
    <p>© 2026 ${data.name}. ${T("Built with SiteLaunch AI", lang)}.</p>
  </footer>
  <script>
    (function () {
      var toggle = document.getElementById('nav-toggle');
      var panel = document.getElementById('nav-panel');
      if (!toggle || !panel) return;
      function setOpen(open) {
        panel.classList.toggle('hidden', !open);
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        var icon = toggle.querySelector('i');
        if (icon) icon.className = open ? 'fas fa-times' : 'fas fa-bars';
      }
      toggle.addEventListener('click', function () {
        setOpen(panel.classList.contains('hidden'));
      });
      // Tapping a link closes the panel instead of leaving it over the page.
      panel.addEventListener('click', function (event) {
        var target = event.target;
        if (target && target.closest && target.closest('a')) setOpen(false);
      });
      // Widening to desktop hides the panel by breakpoint; keep the button honest.
      window.addEventListener('resize', function () {
        if (window.innerWidth >= 768) setOpen(false);
      });
    })();
  </script>${threeD ? threeDScript(data.primaryColor) : ""}
</body>
</html>`;
}

export async function generateWebsite(
  description: string,
  businessType?: string,
  name?: string,
  lang: string = "en",
  // Opt-in decoration layer: the switch, or a 3D word in the description.
  threeD: boolean = false
): Promise<WebsiteData> {
  const type = businessType || extractBusinessType(description);
  const template = BUSINESS_TEMPLATES[type] || BUSINESS_TEMPLATES.general;
  const siteName = name || extractName(description, type);
  const content = template.generateContent(siteName, description);

  const metadata: WebsiteData["metadata"] = {
    name: siteName,
    description,
    businessType: type,
    primaryColor: template.primaryColor,
    secondaryColor: template.secondaryColor,
    fontFamily: template.fontFamily,
    logoText: siteName,
    lang,
  } as WebsiteData["metadata"] & { lang: string };

  const html = generateHtml(metadata, content, lang, wantsThreeD(description, threeD));
  return { html, metadata };
}