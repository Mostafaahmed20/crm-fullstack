# Architecture review and target structure

Written after reviewing the whole repo at `crm-quick-fixes` (the branch that is actually
running). Measurements are line counts from that branch.

## How the app is laid out today

```
crm-server/server/          crm-client/client/src/
  index.ts            189     pages/            19 files, 12 869 lines
  routes/         22 files    components/       12 files,  5 866 lines (+ 53 ui primitives)
    8 600 lines              components/ui/    53 files
  models/         24 files    lib/api.ts        2 573 lines
  lib/            13 files    contexts/ hooks/
  tests/          12 files
```

## Problems that cost real work

### 1. The money lives in two places

A card carries `paymentStatus`, `coveringStatus`, `netPaidToHotel`, `sellToAgency`,
`accountingStatus`, `salesStage` and `status`. The order and its payments carry the same
money facts again. Nothing keeps them in step, so the same case can read "Won" on the card
and "partially paid" on the order. Every bug of the last two days (Won vs Closed, the
deposit that could not be completed, the balance that would not settle, a closed sale
flipping back to Won) came from this, not from any single screen.

Rule to adopt: **the card is the request and the sales intent. The order is the money.**
Payments exist only on the order. Card money fields become a read-only mirror derived from
the order, then are dropped in a migration.

### 2. Screens are monoliths

`CardDetailModal` 2 691 lines, `BoardView` 2 275, `OrdersWorkspace` 1 784,
`TicketsInbox` 1 267, `lib/api.ts` 2 573. One file holds fetching, form state, layout,
formatting and business rules, so every small change touches a 2 000-line file, and two
people cannot work in parallel. It is also why the card form had thirty fields and a
duplicated Sales stage: nobody could see the whole form at once.

### 3. Three case screens

`TicketsInbox`, `AdminTicketsInbox` and the card modal all render a case, each with its own
field list, its own formatting and its own idea of what "closed" means. A change lands in
one and misses the others (the "Accounting queue" duplicate was the same problem on the
sidebar).

### 4. The backend is split by phase, not by domain

Order logic is spread over `orders.ts` (343) + `orderPhase2.ts` (321) + `orderPhase3.ts`
(157) + `orderPhase4.ts` (612) + `orderPhase5.ts` (445). Nothing says where a rule belongs,
so "close a sale" reads from five files. Rules sit inline in request handlers, which is why
there are only 51 tests for this much behaviour: nothing can be tested without a database
and an HTTP request.

### 5. The API layer is one file

`lib/api.ts` is 2 573 lines: every domain, every type and large mock-data generators in one
module. Each screen also repeats its own fetch plumbing (auth header, error parsing) instead
of calling a helper, so an auth change means touching every page.

### 6. No automated check before a push

`main` does not even build: `SearchWorkspace.tsx` imports `reservationApi`, which only
exists on `crm-quick-fixes`. Nothing runs typecheck + tests + build automatically, so a
broken import reached the default branch and stayed there.

### 7. Names that fight the domain

`trello-frontend`, `@trello/server`, "board / list / card" everywhere, docs about a Trello
clone. The work is travel sales: leads, quotes, programs, suppliers, payments. The mismatch
shows up in the UI copy ("Ticket", "Requester") and makes new code guess.

## Target structure

One shape on both sides: **a module per business area, with the same layers inside**.

### Backend

```
crm-server/server/
  modules/
    cases/            request, board placement, stage rules
    sales/            quotations, orders, order items
    accounting/       payments, readiness, receive, close
    customers/        profiles, travelers, agencies
    travel-services/  priced components of a request   (done in this branch)
    boards/  auth/  notifications/
  shared/             db, logger, audit, http helpers, config
  app.ts              wiring only
```

Every module:

```
<name>.schema.ts        mongoose model
<name>.repository.ts    queries (no rules)
<name>.service.ts       business rules, pure where possible
<name>.routes.ts        HTTP only: auth, validate, call, respond
<name>.test.ts          rules and validation, no database
```

### Frontend

```
crm-client/client/src/
  app/          routes, providers, layout
  features/
    cases/  orders/  customers/  quotes/  travel-services/  accounting/
  shared/
    api/        http.ts + one client per domain
    ui/         the 53 primitives, unchanged
    lib/        formatting, phone, dates
```

Every feature:

```
<Feature>Page.tsx      composition only
<Feature>Form.tsx      presentational
use<Feature>.ts        data + mutations
api.ts                 calls for this domain
```

Rules: a feature imports `shared/`, never another feature (share through `shared/api`
types); no `fetch` inside a component; no business rule inside a `.routes.ts`.

## Migration plan

| Phase | What | Why this order |
| --- | --- | --- |
| **P1 — this branch** | `travel-services` slice end to end (module + feature + tests), `shared/api/http.ts`, this document | Smallest complete example of the target shape; the pricing rules became testable for the first time; no behaviour change |
| P2 | Split `lib/api.ts` by domain behind a compatibility barrel; pull the case form and the order panels out of `CardDetailModal` / `OrdersWorkspace` into `features/` | Mechanical, verifiable by typecheck, and it makes the next phases readable |
| P3 | Move `cases`, `sales`, `accounting` into modules; one owner for money: card mirrors the order, then the duplicate card fields are migrated away | The bug class in problem 1 disappears only when one side owns the number |
| P4 | CI on push (typecheck + tests + build), `trello` naming cleanup, route-level tests for the order and accounting paths | Cheap now, expensive later |

Each phase is a separate branch off the running branch, pushed for review; `main` stays
untouched until the user merges.

## What P1 changed

- `server/modules/travel-services/`: `pricing.ts` (pure net/sell/profit and totals),
  `serviceInput.ts` (field picking + validation), `travelService.schema.ts`,
  `travelService.repository.ts`, `travelServices.routes.ts` (HTTP only).
- `models/TravelService.ts` is now a one-line re-export, so `adminReports.ts` and
  `quotations.ts` keep working unchanged. `index.ts` mounts the module router.
- `server/tests/travel-service-pricing.test.ts`: 6 tests over the pricing and validation
  rules that previously lived inside a mongoose hook.
- `client/features/travel-services/`: `api.ts` (typed client on the new helper),
  `useTravelServices.ts` (list, totals, add, remove, customers), `TravelServicesPanel.tsx`
  (view only). `components/TravelServicesPanel.tsx` re-exports it, so the modal is untouched.
- `client/shared/api/http.ts`: one auth header, one error shape, one JSON request helper.
- `lib/api.ts` re-exports the travel-service types and client, so no call site changed.

No behaviour changed: same endpoints, same payloads, same UI. Typecheck, build and tests
are green.
