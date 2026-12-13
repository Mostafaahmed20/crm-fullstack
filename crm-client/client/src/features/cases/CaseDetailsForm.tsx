import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { TRAVEL_PAYMENT_STATUSES } from "@/shared/api";

export const SALES_STAGES = ["New", "Contacted", "Qualified", "Quoted", "Follow-up", "Won", "Lost"] as const;

export type CaseDetailsDraft = {
  requester: string;
  destination: string;
  leadNeed: string;
  travelDates: string;
  leadBudget: number;
  salesStage: string;
  lossReason: string;
  agencyName: string;
  hotelName: string;
  supplierName: string;
  bookingRef: string;
  checkInDate: string;
  checkOutDate: string;
  arrivalDate: string;
  supplierConfirmationNumber: string;
  hotelConfirmationNumber: string;
  voucherNumber: string;
  ticketSource: string;
  qualificationStatus: string;
  ticketType: string;
  ticketPriority: string;
  ticketGroup: string;
  paymentStatus: string;
  ticketAgent: string;
  followUpEnabled: boolean;
  followUpAt: string;
  followUpChannel: string;
  followUpNote: string;
  followUpCompleted: boolean;
  accountingStatus: string;
  accountingReference: string;
  accountingNotes: string;
};

type CaseDetailsFormProps = {
  values: CaseDetailsDraft;
  setField: <K extends keyof CaseDetailsDraft>(key: K, value: CaseDetailsDraft[K]) => void;
  members: Array<{ id: string; name: string }>;
  customerNameReady: boolean;
  clientNeedReady: boolean;
  canSave: boolean;
  isSaving: boolean;
  onSave: () => void;
  onCancel: () => void;
};

/**
 * The case's details form: five basics, everything else folded into "More details".
 * Presentational only — the caller owns the draft state and the save.
 */
export function CaseDetailsForm({
  values,
  setField,
  members,
  customerNameReady,
  clientNeedReady,
  canSave,
  isSaving,
  onSave,
  onCancel,
}: CaseDetailsFormProps) {
  return (
<div className="rounded-[22px] border border-[#D9E5F4] bg-[#F8FBFF] p-4">
              <div className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-[#64748B]">Basics</div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-[#64748B]">Customer name <span className="text-[#DC2626]">*</span></label>
                  <Input dir="auto" value={values.requester} onChange={(e) => setField("requester", e.target.value)} placeholder="Client name" className="mt-1" />
                  {!customerNameReady && <div className="mt-1 text-xs text-[#DC2626]">The client name is required.</div>}
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#64748B]">Destination</label>
                  <Input dir="auto" value={values.destination} onChange={(e) => setField("destination", e.target.value)} placeholder="City or country" className="mt-1" />
                </div>
                <div className="md:col-span-2">
                  <label className="text-xs font-semibold text-[#64748B]">What does the client need? <span className="text-[#DC2626]">*</span></label>
                  <Input dir="auto" value={values.leadNeed} onChange={(e) => setField("leadNeed", e.target.value)} placeholder="Hotel in Madinah, 2 rooms, 7 people, 19-22 Dec" className="mt-1" />
                  {!clientNeedReady && <div className="mt-1 text-xs text-[#DC2626]">Write what the client is asking for.</div>}
                  {!values.leadNeed.trim() && clientNeedReady && (
                    <div className="mt-1 text-xs text-[#7B8AA0]">Taken from the client message above.</div>
                  )}
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#64748B]">Travel dates</label>
                  <Input dir="auto" value={values.travelDates} onChange={(e) => setField("travelDates", e.target.value)} placeholder="e.g. 19-22 December" className="mt-1" />
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#64748B]">Budget</label>
                  <Input type="number" min="0" dir="ltr" value={values.leadBudget || ""} onChange={(e) => setField("leadBudget", Math.max(0, Number(e.target.value || 0)))} placeholder="0" className="mt-1" />
                </div>
                <div className="md:col-span-2">
                  <label className="text-xs font-semibold text-[#64748B]">Sales stage</label>
                  <select value={values.salesStage} onChange={(e) => setField("salesStage", e.target.value)} className="mt-1 h-11 w-full rounded-2xl border border-[#D9E5F4] bg-white px-4 text-sm text-[#102A43]">
                    {["New", "Contacted", "Qualified", "Quoted", "Follow-up", "Won", "Lost"].map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                </div>
                {values.salesStage === "Lost" && (
                  <div className="md:col-span-2">
                    <label className="text-xs font-semibold text-[#64748B]">Why was it lost?</label>
                    <Input dir="auto" value={values.lossReason} onChange={(e) => setField("lossReason", e.target.value)} placeholder="Price, dates, no answer..." className="mt-1" />
                  </div>
                )}
              </div>

              <details className="mt-4 rounded-[18px] border border-[#D9E5F4] bg-white">
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-[#14324B]">
                  <span>More details</span>
                  <span className="text-xs font-normal text-[#7B8AA0]">Supplier, source, follow-up, accounting, confirmations</span>
                </summary>
                <div className="border-t border-[#E3ECF8] p-4">
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7B8AA0]">Booking</div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div>
                      <label className="text-xs font-semibold text-[#64748B]">Agency</label>
                      <Input dir="auto" value={values.agencyName} onChange={(e) => setField("agencyName", e.target.value)} className="mt-1" />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-[#64748B]">Hotel</label>
                      <Input dir="auto" value={values.hotelName} onChange={(e) => setField("hotelName", e.target.value)} className="mt-1" />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-[#64748B]">Supplier</label>
                      <Input dir="auto" value={values.supplierName} onChange={(e) => setField("supplierName", e.target.value)} className="mt-1" />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-[#64748B]">Booking Ref</label>
                      <Input dir="auto" value={values.bookingRef} onChange={(e) => setField("bookingRef", e.target.value)} placeholder="System booking reference" className="mt-1" />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-[#64748B]">Check-in</label>
                      <Input type="date" value={values.checkInDate} onChange={(e) => setField("checkInDate", e.target.value)} className="mt-1" />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-[#64748B]">Check-out</label>
                      <Input type="date" value={values.checkOutDate} onChange={(e) => setField("checkOutDate", e.target.value)} className="mt-1" />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-[#64748B]">Arrival date</label>
                      <Input type="date" value={values.arrivalDate} onChange={(e) => setField("arrivalDate", e.target.value)} className="mt-1" />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-[#64748B]">Supplier confirmation no.</label>
                      <Input dir="auto" value={values.supplierConfirmationNumber} onChange={(e) => setField("supplierConfirmationNumber", e.target.value)} className="mt-1" />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-[#64748B]">Hotel confirmation no.</label>
                      <Input dir="auto" value={values.hotelConfirmationNumber} onChange={(e) => setField("hotelConfirmationNumber", e.target.value)} className="mt-1" />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-[#64748B]">Voucher no.</label>
                      <Input dir="auto" value={values.voucherNumber} onChange={(e) => setField("voucherNumber", e.target.value)} className="mt-1" />
                    </div>
                  </div>

                  <div className="mb-2 mt-5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7B8AA0]">Workflow</div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div>
                      <label className="text-xs font-semibold text-[#64748B]">Source</label>
                      <select value={values.ticketSource} onChange={(e) => setField("ticketSource", e.target.value)} className="mt-1 h-11 w-full rounded-2xl border border-[#D9E5F4] bg-white px-4 text-sm text-[#102A43]">
                        {["Chat", "WhatsApp", "Email", "Phone", "Agency", "Supplier", "Hotel", "Portal", "API"].map((option) => (
                          <option key={option} value={option}>{option}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-[#64748B]">Qualification</label>
                      <select value={values.qualificationStatus} onChange={(e) => setField("qualificationStatus", e.target.value)} className="mt-1 h-11 w-full rounded-2xl border border-[#D9E5F4] bg-white px-4 text-sm text-[#102A43]">
                        {["Unqualified", "Qualified", "Not a fit"].map((option) => (
                          <option key={option} value={option}>{option}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-[#64748B]">Type</label>
                      <select value={values.ticketType} onChange={(e) => setField("ticketType", e.target.value)} className="mt-1 h-11 w-full rounded-2xl border border-[#D9E5F4] bg-white px-4 text-sm text-[#102A43]">
                        {["Booking request", "Rate request", "Reconfirmation", "Amendment", "Cancellation", "Service request"].map((option) => (
                          <option key={option} value={option}>{option}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-[#64748B]">Priority</label>
                      <select value={values.ticketPriority} onChange={(e) => setField("ticketPriority", e.target.value)} className="mt-1 h-11 w-full rounded-2xl border border-[#D9E5F4] bg-white px-4 text-sm text-[#102A43]">
                        {["Urgent", "High", "Medium", "Low"].map((option) => (
                          <option key={option} value={option}>{option}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-[#64748B]">Group</label>
                      <Input dir="auto" value={values.ticketGroup} onChange={(e) => setField("ticketGroup", e.target.value)} className="mt-1" />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-[#64748B]">Payment status</label>
                      <select value={values.paymentStatus} onChange={(e) => setField("paymentStatus", e.target.value)} className="mt-1 h-11 w-full rounded-2xl border border-[#D9E5F4] bg-white px-4 text-sm text-[#102A43]">
                        {TRAVEL_PAYMENT_STATUSES.map((option) => (
                          <option key={option} value={option}>{option}</option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <label className="text-xs font-semibold text-[#64748B]">Agent</label>
                      <select value={values.ticketAgent} onChange={(e) => setField("ticketAgent", e.target.value)} className="mt-1 h-11 w-full rounded-2xl border border-[#D9E5F4] bg-white px-4 text-sm text-[#102A43]">
                        <option value="">Unassigned</option>
                        {members.map((member) => (
                          <option key={member.id} value={member.id}>{member.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="mb-2 mt-5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7B8AA0]">Follow-up</div>
                  <label className="flex items-center gap-2 text-sm text-[#486581]">
                    <input type="checkbox" checked={values.followUpEnabled} onChange={(e) => setField("followUpEnabled", e.target.checked)} />
                    Follow up this lead
                  </label>
                  {values.followUpEnabled && (
                    <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                      <div>
                        <label className="text-xs font-semibold text-[#64748B]">Follow-up date and time</label>
                        <Input type="datetime-local" value={values.followUpAt} onChange={(e) => setField("followUpAt", e.target.value)} className="mt-1" />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-[#64748B]">Follow-up channel</label>
                        <select value={values.followUpChannel} onChange={(e) => setField("followUpChannel", e.target.value)} className="mt-1 h-11 w-full rounded-2xl border border-[#D9E5F4] bg-white px-4 text-sm text-[#102A43]">
                          {["WhatsApp", "Email", "Phone", "Other"].map((option) => (
                            <option key={option} value={option}>{option}</option>
                          ))}
                        </select>
                      </div>
                      <div className="md:col-span-2">
                        <label className="text-xs font-semibold text-[#64748B]">Follow-up note</label>
                        <Input dir="auto" value={values.followUpNote} onChange={(e) => setField("followUpNote", e.target.value)} placeholder="What should happen next?" className="mt-1" />
                      </div>
                      <label className="flex items-center gap-2 text-sm text-[#486581] md:col-span-2">
                        <input type="checkbox" checked={values.followUpCompleted} onChange={(e) => setField("followUpCompleted", e.target.checked)} />
                        Follow-up completed
                      </label>
                    </div>
                  )}

                  <div className="mb-2 mt-5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7B8AA0]">Accounting handoff</div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div>
                      <label className="text-xs font-semibold text-[#64748B]">Accounting status</label>
                      <select value={values.accountingStatus} onChange={(e) => setField("accountingStatus", e.target.value)} className="mt-1 h-11 w-full rounded-2xl border border-[#D9E5F4] bg-white px-4 text-sm text-[#102A43]">
                        {["Not ready", "Ready for accounting", "Sent to accounting", "Paid", "Closed"].map((option) => (
                          <option key={option} value={option}>{option}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-[#64748B]">Invoice or accounting reference</label>
                      <Input dir="auto" value={values.accountingReference} onChange={(e) => setField("accountingReference", e.target.value)} placeholder="Invoice number" className="mt-1" />
                    </div>
                    <div className="md:col-span-2">
                      <label className="text-xs font-semibold text-[#64748B]">Accounting notes</label>
                      <Input dir="auto" value={values.accountingNotes} onChange={(e) => setField("accountingNotes", e.target.value)} placeholder="Handoff details, payment terms, commission" className="mt-1" />
                    </div>
                  </div>
                </div>
              </details>

              <div className="mt-4 flex items-center justify-end gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onCancel}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  onClick={onSave}
                  disabled={!canSave || isSaving || !customerNameReady || !clientNeedReady}
                  className="rounded-2xl bg-[#2063E9] px-4 text-white hover:bg-[#164FC0]"
                >
                  {isSaving ? "Saving..." : "Save"}
                </Button>
              </div>
            </div>
  );
}
