/**
 * Pulls a lead out of a pasted customer message (usually copied from respond.io).
 * It never invents a name: when the message has none it falls back to the phone number,
 * because "Lead 7240" then travels into the customer profile, the quote and the reports.
 */

export type ParsedLead = {
  name: string;
  phone: string;
  request: string;
};

const NAME_LABEL = /^\s*(?:name|full name|client|customer|contact|الاسم|اسم العميل)\s*[:\-–]\s*(.+)$/i;
// "أنا أحمد بيلدي 0500..." / "my name is Ahmed" / "this is Ahmed" - a name written inside the sentence.
const INLINE_NAME = /(?:^|[\s،,.!])(?:أنا|انا|اسمي|إسمي|معك|معاك|this is|i am|i'm|my name is)\s+([^\n،,0-9]{2,40})/i;
const NAME_STOP_WORDS = new Set(["من", "في", "و", "عايز", "عاوز", "محتاج", "عندي", "لو", "سمحت", "بدي", "اريد", "أريد"]);
const PHONE_RUN = /\+?\d[\d\s().-]{5,}\d/g;

function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

function isLikelyPhone(raw: string): boolean {
  const digits = digitsOnly(raw);
  if (digits.length < 8 || digits.length > 15) return false;
  // A year-like run (2019-2026) or a plain price is not a phone number.
  if (/^(19|20)\d{6,}$/.test(digits)) return false;
  return true;
}

function phoneScore(raw: string): number {
  const trimmed = raw.trim();
  if (trimmed.startsWith("+")) return 3;
  if (digitsOnly(trimmed).startsWith("00")) return 2;
  if (digitsOnly(trimmed).startsWith("0")) return 1;
  return 0;
}

const DATE_FRAGMENT = /\b\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}\b/g;
const PHONE_LABEL = /^\s*(?:phone|mobile|tel|whatsapp|number|رقم الجوال|رقم الهاتف|الجوال|الموبايل|جوال|هاتف|موبايل)\s*[:\-–]\s*/i;

/**
 * A name may contain a number ("Ahmed 2", "محمد ٣") and still be a name: what disqualifies a line is
 * having no letters at all, being a date, or being a phone number. Dropping every line with a digit
 * is why the case ended up titled with the phone number and the client's name was lost.
 */
function looksLikeName(line: string): boolean {
  const value = line.trim();
  if (!value) return false;
  if (value.includes("@")) return false;
  if (value.length > 40) return false;
  // Arabic or Latin letters, without a unicode-regex flag the older build target rejects.
  if (!/[A-Za-z\u0600-\u06FF]/.test(value)) return false;
  if (DATE_FRAGMENT.test(value)) return false;
  DATE_FRAGMENT.lastIndex = 0;
  // A price or a long number makes the line a sentence about money, not a name.
  if (/(?:ريال|دولار|درهم|جنيه|\$|€|\bsar\b|\busd\b|\baed\b|\begp\b|سعر|ميزانية|price)/i.test(value)) return false;
  const digitRuns = value.match(/\d+/g) || [];
  if (digitRuns.some((run) => run.length > 3)) return false;
  PHONE_RUN.lastIndex = 0;
  if (PHONE_RUN.test(value)) return false;
  PHONE_RUN.lastIndex = 0;
  const withoutPhone = value.replace(PHONE_RUN, " ").trim();
  if (!withoutPhone) return false;
  const words = withoutPhone.split(/\s+/).filter(Boolean);
  return words.length > 0 && words.length <= 5;
}

/** A name with a date or a number glued to it keeps the name and loses the rest. */
function cleanName(value: string): string {
  return value
    .replace(PHONE_RUN, " ")
    .replace(DATE_FRAGMENT, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s:–-]+|[\s:–-]+$/g, "")
    .trim();
}

export function parseLeadMessage(input: string): ParsedLead {
  const text = String(input ?? "").replace(/\r\n/g, "\n");
  const lines = text.split("\n");

  // 1) Phone: prefer a number written with a country code, then a local 0-prefixed one.
  const candidates: Array<{ value: string; index: number; score: number }> = [];
  lines.forEach((line, lineIndex) => {
    const matches = line.match(PHONE_RUN) || [];
    matches.forEach((match) => {
      if (!isLikelyPhone(match)) return;
      candidates.push({ value: match.trim(), index: lineIndex, score: phoneScore(match) });
    });
  });
  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const lengthDiff = digitsOnly(b.value).length - digitsOnly(a.value).length;
    if (lengthDiff !== 0) return lengthDiff;
    return a.index - b.index;
  });
  const phone = candidates[0]?.value || "";

  // 2) Name: an explicit "Name: ..." label first, then a name-like first line.
  let name = "";
  let nameLineIndex = -1;
  lines.forEach((line, index) => {
    if (name) return;
    const labelled = line.match(NAME_LABEL);
    if (labelled && labelled[1]) {
      const value = cleanName(labelled[1]);
      if (value) {
        name = value;
        nameLineIndex = index;
      }
    }
  });
  if (!name) {
    const inline = text.match(INLINE_NAME);
    if (inline?.[1]) {
      const words = inline[1]
        .split(/\s+/)
        .map((word) => word.trim())
        .filter(Boolean)
        .filter((word) => !NAME_STOP_WORDS.has(word))
        .slice(0, 3);
      const cleaned = words.join(" ").trim();
      if (cleaned.length >= 2) name = cleaned;
    }
  }
  if (!name) {
    const firstLineIndex = lines.findIndex((line) => line.trim());
    if (firstLineIndex >= 0 && looksLikeName(lines[firstLineIndex])) {
      name = cleanName(lines[firstLineIndex]);
      nameLineIndex = firstLineIndex;
    }
  }

  // 3) Request: everything that is not the name line or the phone number.
  const remaining = lines
    .filter((_line, index) => index !== nameLineIndex)
    // "رقم الجوال:" is a label for the number below it, not part of what the client asked for.
    .filter((line) => !(PHONE_LABEL.test(line) && !line.replace(PHONE_LABEL, "").trim()))
    .join("\n")
    .replace(phone ? phone : /$^/, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const request = remaining || text.trim();

  const fallbackName = phone.trim() || "Client";

  return {
    name: name || fallbackName,
    phone,
    request,
  };
}
