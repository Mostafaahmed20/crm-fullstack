import { CustomerProfile } from "../models/CustomerProfile.js";

/**
 * Minimal shape of a card (travel request) needed to build a client profile.
 * The Card model does not declare every CRM field, so the fields are read defensively.
 */
export type CardLike = {
  title?: string;
  requester?: string;
  agencyName?: string;
  customerPhone?: string;
  customerEmail?: string;
};

const COUNTRY_BY_DIAL_CODE: Array<[string, string]> = [
  ["1", "United States / Canada"],
  ["20", "Egypt"],
  ["27", "South Africa"],
  ["30", "Greece"],
  ["31", "Netherlands"],
  ["32", "Belgium"],
  ["33", "France"],
  ["34", "Spain"],
  ["36", "Hungary"],
  ["39", "Italy"],
  ["40", "Romania"],
  ["41", "Switzerland"],
  ["43", "Austria"],
  ["44", "United Kingdom"],
  ["45", "Denmark"],
  ["46", "Sweden"],
  ["47", "Norway"],
  ["48", "Poland"],
  ["49", "Germany"],
  ["51", "Peru"],
  ["52", "Mexico"],
  ["54", "Argentina"],
  ["55", "Brazil"],
  ["56", "Chile"],
  ["57", "Colombia"],
  ["60", "Malaysia"],
  ["61", "Australia"],
  ["62", "Indonesia"],
  ["63", "Philippines"],
  ["64", "New Zealand"],
  ["65", "Singapore"],
  ["66", "Thailand"],
  ["81", "Japan"],
  ["82", "South Korea"],
  ["84", "Vietnam"],
  ["86", "China"],
  ["90", "Turkey"],
  ["91", "India"],
  ["92", "Pakistan"],
  ["93", "Afghanistan"],
  ["94", "Sri Lanka"],
  ["95", "Myanmar"],
  ["98", "Iran"],
  ["212", "Morocco"],
  ["213", "Algeria"],
  ["216", "Tunisia"],
  ["218", "Libya"],
  ["220", "Gambia"],
  ["221", "Senegal"],
  ["234", "Nigeria"],
  ["249", "Sudan"],
  ["251", "Ethiopia"],
  ["252", "Somalia"],
  ["254", "Kenya"],
  ["255", "Tanzania"],
  ["256", "Uganda"],
  ["260", "Zambia"],
  ["263", "Zimbabwe"],
  ["961", "Lebanon"],
  ["962", "Jordan"],
  ["963", "Syria"],
  ["964", "Iraq"],
  ["965", "Kuwait"],
  ["966", "Saudi Arabia"],
  ["967", "Yemen"],
  ["968", "Oman"],
  ["970", "Palestine"],
  ["971", "United Arab Emirates"],
  ["972", "Israel"],
  ["973", "Bahrain"],
  ["974", "Qatar"],
  ["975", "Bhutan"],
  ["976", "Mongolia"],
  ["977", "Nepal"],
  ["992", "Tajikistan"],
  ["993", "Turkmenistan"],
  ["994", "Azerbaijan"],
  ["995", "Georgia"],
  ["996", "Kyrgyzstan"],
  ["998", "Uzbekistan"],
];

/** Digits only, so "+966 53 300 2349", "00966533002349" and "966533002349" compare equal. */
export function normalizePhoneDigits(value: unknown): string {
  return String(value ?? "").replace(/\D/g, "");
}

/** Best-effort country name from the phone's dial code. Returns "" when the code is unknown. */
export function countryFromPhone(value: unknown): string {
  const digits = normalizePhoneDigits(value);
  if (!digits) return "";
  const normalized = digits.startsWith("00") ? digits.slice(2) : digits;
  for (const length of [3, 2, 1]) {
    const prefix = normalized.slice(0, length);
    const match = COUNTRY_BY_DIAL_CODE.find(([code]) => code === prefix);
    if (match) return match[1];
  }
  return "";
}

function samePhone(left: unknown, right: unknown): boolean {
  const a = normalizePhoneDigits(left);
  const b = normalizePhoneDigits(right);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length < 9 || b.length < 9) return false;
  return a.slice(-9) === b.slice(-9);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Card data can carry an email address in `requester`; that is not a usable client name. */
export function customerNameFromCard(card: CardLike): string {
  const candidates = [card.agencyName, card.requester, card.title];
  for (const candidate of candidates) {
    const value = String(candidate ?? "").trim();
    if (value && !value.includes("@")) return value;
  }
  const fallback = String(card.title || card.requester || "").trim();
  return fallback || "Client";
}

/**
 * Finds the client profile that belongs to this card, or creates it from the card's name and phone.
 * Matching order: phone, then email, then name, so an existing profile is reused instead of duplicated.
 */
export async function ensureCustomerProfileForCard(card: CardLike, ownerId: string) {
  const name = customerNameFromCard(card);
  const phone = String(card.customerPhone || "").trim();
  const email = String(card.customerEmail || "").trim().toLowerCase();
  const country = countryFromPhone(phone);

  if (phone) {
    const candidates = await CustomerProfile.find({ owner: ownerId }).select("_id phone").lean();
    const match = candidates.find((candidate: any) => samePhone(candidate.phone, phone));
    if (match) return CustomerProfile.findById(match._id);
  }

  if (email) {
    const byEmail = await CustomerProfile.findOne({ owner: ownerId, email });
    if (byEmail) return byEmail;
  }

  const byName = await CustomerProfile.findOne({
    owner: ownerId,
    agencyName: { $regex: `^${escapeRegex(name)}$`, $options: "i" },
  });
  if (byName) return byName;

  try {
    return await CustomerProfile.create({
      owner: ownerId,
      agencyName: name,
      customerName: name,
      phone,
      country,
      language: "",
      bookingValue: "",
      location: "",
      // No address means no address: storing "" made two clients without an email collide on the
      // (owner, email) index and turned Create sale into a failed request.
      email: email || (undefined as unknown as string),
      decisionRole: "Decision Maker",
    });
  } catch (error: any) {
    if (error?.code === 11000) {
      const existing = await CustomerProfile.findOne({
        owner: ownerId,
        agencyName: { $regex: `^${escapeRegex(name)}$`, $options: "i" },
      });
      if (existing) return existing;
      if (email) {
        const byEmail = await CustomerProfile.findOne({ owner: ownerId, email });
        if (byEmail) return byEmail;
      }
    }
    throw error;
  }
}
