import assert from "node:assert/strict";
import test from "node:test";

import { buildCaseDetailsPayload } from "./caseDetailsPayload.ts";
import type { CaseDetailsDraft } from "./CaseDetailsForm.tsx";

const baseDraft: CaseDetailsDraft = {
  requester: "ahmed Beledy",
  destination: "المدينة المنورة",
  leadNeed: "فندق غرفتين 7 أشخاص",
  travelDates: "19-22 December",
  leadBudget: 7100,
  salesStage: "Quoted",
  lossReason: "",
  agencyName: "",
  hotelName: "",
  supplierName: "",
  bookingRef: "",
  checkInDate: "",
  checkOutDate: "",
  arrivalDate: "",
  supplierConfirmationNumber: "",
  hotelConfirmationNumber: "",
  voucherNumber: "",
  ticketSource: "Chat",
  qualificationStatus: "Unqualified",
  ticketType: "Booking request",
  ticketPriority: "Medium",
  ticketGroup: "Operations",
  paymentStatus: "Not required",
  ticketAgent: "",
  followUpEnabled: false,
  followUpAt: "",
  followUpChannel: "WhatsApp",
  followUpNote: "",
  followUpCompleted: false,
  accountingStatus: "Not ready",
  accountingReference: "",
  accountingNotes: "",
};

test("with the follow-up off the payload never carries an empty channel", () => {
  const payload = buildCaseDetailsPayload({ ...baseDraft, followUpChannel: "", followUpNote: "call back" });
  assert.equal(payload.followUpChannel, "WhatsApp");
  assert.equal(payload.followUpAt, null);
  assert.equal(payload.followUpNote, "");
  assert.equal(payload.followUpCompleted, false);
});

test("with the follow-up on the chosen channel and note are kept", () => {
  const payload = buildCaseDetailsPayload({
    ...baseDraft,
    followUpEnabled: true,
    followUpChannel: "Phone",
    followUpAt: "2026-12-16T10:00",
    followUpNote: "confirm the deposit",
    followUpCompleted: true,
  });
  assert.equal(payload.followUpChannel, "Phone");
  assert.equal(payload.followUpAt, "2026-12-16T10:00");
  assert.equal(payload.followUpNote, "confirm the deposit");
  assert.equal(payload.followUpCompleted, true);
});

test("the basics are sent as typed and the loss reason only when lost", () => {
  const payload = buildCaseDetailsPayload({ ...baseDraft, lossReason: "price too high" });
  assert.equal(payload.requester, "ahmed Beledy");
  assert.equal(payload.leadBudget, 7100);
  assert.equal(payload.lossReason, "");
  const lost = buildCaseDetailsPayload({ ...baseDraft, salesStage: "Lost", lossReason: "price too high" });
  assert.equal(lost.lossReason, "price too high");
});
