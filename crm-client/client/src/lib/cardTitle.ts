type CardTitleSource = {
  agencyName?: string;
  requester?: string;
  destination?: string;
  travelDates?: string;
  checkInDate?: string;
  checkOutDate?: string;
  title?: string;
  customerPhone?: string;
};

const clean = (value?: string) => String(value || "").trim();

function shortDate(value?: string): string {
  const raw = clean(value);
  if (!raw) return "";
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

/**
 * Wraps a date range in LTR isolates. Without them, Arabic text around the range
 * reverses the two dates on screen ("22 – 15 Jan" for a 15 to 22 Jan trip).
 */
function isolateDirection(value: string): string {
  return `\u2066${value}\u2069`;
}

/** The customer's name, never an email address (respond.io leads can arrive with one). */
export function cardCustomerName(card: CardTitleSource): string {
  const name = clean(card.agencyName) || clean(card.requester);
  return name && !name.includes("@") ? name : "";
}

export function cardTravelDateLabel(card: CardTitleSource): string {
  const explicit = clean(card.travelDates);
  // Free text like "19-22 December" reverses to "22-19" inside Arabic text, so it is isolated too.
  if (explicit) return isolateDirection(explicit);
  const checkIn = shortDate(card.checkInDate);
  const checkOut = shortDate(card.checkOutDate);
  if (checkIn && checkOut) return isolateDirection(`${checkIn} – ${checkOut}`);
  return checkIn || "";
}

/**
 * Card heading: destination + travel date. The customer name has its own line next to it,
 * so it is not repeated here.
 */
export function cardDisplayTitle(card: CardTitleSource): string {
  const parts = [clean(card.destination), cardTravelDateLabel(card)].filter(Boolean);
  if (parts.length) return parts.join(" · ");
  return clean(card.title) || "Untitled request";
}

export function phoneDigitsForLink(phone?: string): string {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits.startsWith("00") ? digits.slice(2) : digits;
}

export function whatsappLink(phone?: string): string {
  const digits = phoneDigitsForLink(phone);
  return digits ? `https://wa.me/${digits}` : "";
}

export function callLink(phone?: string): string {
  const digits = String(phone || "").replace(/[^\d+]/g, "");
  return digits ? `tel:${digits}` : "";
}
