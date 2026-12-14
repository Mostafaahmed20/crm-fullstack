import type { CaseDetailsDraft } from "./CaseDetailsForm";

export type CaseDetailsPayload = Record<string, unknown>;

/**
 * The card update the case form sends.
 *
 * Follow-up fields are always sent with a usable value: `followUpChannel` is an enum on the
 * Card model, so sending "" made the PATCH store an invalid card, and the next card save
 * (creating the sale) threw a validation error that killed the server process.
 */
export function buildCaseDetailsPayload(draft: CaseDetailsDraft): CaseDetailsPayload {
  return {
    requester: draft.requester,
    destination: draft.destination.trim(),
    bookingRef: draft.bookingRef,
    agencyName: draft.agencyName,
    hotelName: draft.hotelName,
    supplierName: draft.supplierName,
    supplierConfirmationNumber: draft.supplierConfirmationNumber,
    hotelConfirmationNumber: draft.hotelConfirmationNumber,
    voucherNumber: draft.voucherNumber,
    checkInDate: draft.checkInDate || null,
    checkOutDate: draft.checkOutDate || null,
    arrivalDate: draft.arrivalDate || null,
    paymentStatus: draft.paymentStatus,
    source: draft.ticketSource,
    type: draft.ticketType,
    priority: draft.ticketPriority,
    group: draft.ticketGroup,
    agent: draft.ticketAgent || null,
    salesStage: draft.salesStage,
    qualificationStatus: draft.qualificationStatus,
    leadNeed: draft.leadNeed,
    leadBudget: draft.leadBudget,
    travelDates: draft.travelDates,
    lossReason: draft.salesStage === "Lost" ? draft.lossReason : "",
    followUpAt: draft.followUpEnabled ? draft.followUpAt || null : null,
    followUpChannel: draft.followUpEnabled && draft.followUpChannel ? draft.followUpChannel : "WhatsApp",
    followUpNote: draft.followUpEnabled ? draft.followUpNote : "",
    followUpCompleted: draft.followUpEnabled ? draft.followUpCompleted : false,
    // Accounting state is not part of a card update: the handoff, receive and close on the sale
    // own it, and the server rejects a card PATCH that tries to move it.
  };
}
