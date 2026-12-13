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

export function normalizePhoneDigits(value: unknown): string {
  return String(value ?? "").replace(/\D/g, "");
}

/** Dial code for a phone number, e.g. "+966 53 300 2349" -> "966". Returns "" when unknown. */
export function dialCodeFromPhone(value: unknown): string {
  const digits = normalizePhoneDigits(value);
  if (!digits) return "";
  const normalized = digits.startsWith("00") ? digits.slice(2) : digits;
  for (const length of [3, 2, 1]) {
    const prefix = normalized.slice(0, length);
    if (COUNTRY_BY_DIAL_CODE.some(([code]) => code === prefix)) return prefix;
  }
  return "";
}

/** Country name for a phone number, derived from its dial code. Returns "" when unknown. */
export function countryFromPhone(value: unknown): string {
  const code = dialCodeFromPhone(value);
  if (!code) return "";
  return COUNTRY_BY_DIAL_CODE.find(([dialCode]) => dialCode === code)?.[1] || "";
}
