# Digital Supply Chain Control Tower

This frontend proof of concept for **Virtual IT Solutions** follows the flow of an automotive component from purchase order through vendor production, inspection, dispatch, inbound delivery, receipt, and assembly planning. The demo manufacturer is Apex Automotive Manufacturing Pvt. Ltd.

## Run locally

Use Node.js 20.9 or later with npm.

```sh
npm install
npm run dev
```

Open [localhost:3000](http://localhost:3000). Choose a demo role from **Username**, enter `123` in **Password**, and select **Sign in**. All demo roles share this password. The browser remembers the session until you sign out from the profile menu. You can also open the [login screen](http://localhost:3000/login/) directly.

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

The production build generates a static site in `out/`. Serve that directory at the root of a static web host. The demo checks the password in the browser. Production authentication would require a backend or identity provider.

## Architecture

- Next.js App Router and TypeScript serve the local workspaces. Business records, calculations and mutations run in the browser.
- Tailwind CSS, locally styled Shadcn/Radix dialog primitives, Lucide, Recharts and TanStack Table provide the interface.
- React Hook Form and Zod validate form input. The command layer enforces permissions, quantity reconciliation and state transitions before committing a change. Sonner reports the outcome.
- Zustand uses versioned localStorage persistence with explicit client hydration. TypeScript seed data, scoped views, calculations, commands, and the guided scenario live in [src/lib](src/lib).
- Audit events record actor, role, timestamp and changes. Notifications are generated from the current business state and configured thresholds. Repeated checks deduplicate notifications.

## Demo roles

| Role                         | Main workspace actions                                                                         |
| ---------------------------- | ---------------------------------------------------------------------------------------------- |
| Manufacturer Administrator   | Access all workspaces and manage master data and workflow settings                             |
| Procurement / Sourcing Team  | Create and issue orders, monitor commitments, and review revisions                             |
| Vendor Coordinator           | Acknowledge assigned POs, commit dates, package finished goods, and plan dispatch              |
| Vendor Production User       | Update assigned batches and request quality inspection                                         |
| Quality Team                 | Inspect units, record defects and holds, request reinspection, and release eligible quantities |
| Logistics / Transporter User | Manage assigned carrier shipments and record tracking and ETA changes                          |
| Warehouse / Receiving Team   | Reconcile plant arrivals and post accepted, damaged, rejected, short and excess receipts       |
| Production Planner           | Manage BOMs, demand and inventory reservations, and record planning decisions                  |
| Management User              | Review consolidated dashboards, exceptions, reports and vendor scorecards                      |
| Customer                     | Order finished products and review the signed-in company's orders and delivery targets         |

Use the header role control to switch roles. In a vendor workspace, use the authorized vendor selector to view assignments. The header plant selector sets the workspace scope. Route guards and command permissions are simulated frontend controls. Data and audit history are browser-local and can be changed through browser developer tools.

## Navigation

| Group | Workspaces |
| --- | --- |
| Order Management | Order Management |
| Component Requirements | Bill of Materials, Component Master, Product Master |
| Vendor & Purchasing | Vendor Management, Leads, Quote Requests, Purchase Orders, Vendor Acknowledgment |
| Materials & Manufacturing | Raw Material Management, Production Tracking, Production Milestones, Quality Inspection, Finished Goods Readiness |
| Logistics & Receiving | Dispatch Management, Shipment Tracking, Goods Receipt, Inventory Availability |
| Assembly Planning | Assembly Readiness, Assembly Orders, Final Assembly |
| Monitoring & Reports | Control Tower, Exception Center, Notifications, Operational Reports, KPI Analytics, Vendor Performance, Activity Feed, Audit Logs |
| Administration | Users and Roles, Plants and Locations, Transporter Master, Workflow Configuration, Notification Rules, Integration Settings, Demo Settings |
| AI Assistant | Ask AI |

Vendor Acknowledgment lists issued POs awaiting a vendor response. Final Assembly shows released and completed assembly orders.

Order Management lists BOM shortfalls using inbound shipments due by the target date. Procurement can select an eligible supplier and create a linked draft PO from each unsourced mandatory component. Raw material lots are linked to production by vendor and component. Pending and failed lots block further production and release. Confirmed goods receipts link back to their shipments and forward to affected assembly orders. Dashboard KPIs, readiness reports, and the Assembly Readiness workspace use shared priority allocation.

Most record identifiers open a detail view. Use the search control or `Ctrl+K` / `⌘K` to find workspaces and records. List views support sorting, pagination and browser CSV downloads. Purchase order, receipt and report views provide print layouts.

## Place a customer order

1. Open [Login](http://localhost:3000/login/), choose **Customer**, select a company and enter the demo password `123`.
2. On **Customer Dashboard**, select **New order** or choose a product. Enter a delivery plant, target date, priority and quantity. Use **Add product** to include more items, then select **Place order**.
3. Open **My Orders** to review the confirmed order. This page shows orders linked to the signed-in customer account. The demo includes three company accounts, each with its own sample order.
4. In another tab of the same browser profile, sign in as **Manufacturer Administrator**. Open the latest entry in **Customer orders** or the bell notification to review the order and its component requirements in **Order Management**. The selected plant filters orders and notifications.

## Track a customer order through delivery

1. From either dashboard, open the order. **Track order** also opens it from **My Orders** or **Order Management**. Both views show the current stage, expected delivery and tracking history. The three most recently updated orders appear on each dashboard.
2. The administrator can choose **Start fulfillment** or **New lead for order**. Sending a linked quote request starts fulfillment. Linked purchase orders, supplier confirmations, production and incoming component receipts add progress updates. Customers see progress without supplier quotes or internal component details.
3. Use the next action on the order to record readiness and assembly. Linked assembly orders also update progress automatically. When assemblies are linked, all ordered quantities must be completed for each product before dispatch.
4. At **Dispatch order**, enter the carrier, tracking number and expected delivery date. Advance to **In Transit** and **Out for Delivery**. **Post update** records a location, revised ETA or note without advancing the stage. The customer's bell links to the order.
5. The customer can **Confirm receipt** after dispatch and enter the recipient's name. The administrator receives a notification. The administrator can also record the delivery and recipient after the order goes out for delivery.

The demo synchronizes tabs in the same browser profile and origin. Locations are reported by the administrator. Tracking uses the workspace date and time of entry in IST. Carrier GPS, background polling and cross-device synchronization are outside this browser-only demo.

## Vendor dashboard

Both vendor roles see their own available material, pending quote requests, open purchase orders and production progress for the selected plant. Available material counts the remaining balance of QC-passed lots separately for each unit. Open a batch to review its reserved, consumed and rejected quantities. The coordinator sees units ready for dispatch. The production user sees pending inspections.

## Lead → Quote → Purchase Order

1. As **Manufacturer Administrator**, open **Vendor & Purchasing → Leads → New lead**. Enter the material, quantity, unit, delivery plant, days until delivery and specifications. **Save lead** creates a private requirement with a delivery date based on the day it was saved.
2. Review the lead and select **Request quotes from all vendors**. Every active or approved vendor receives a bell notification and a dashboard card. The original delivery target stays fixed.
3. Sign in as **Vendor Coordinator** or **Vendor Production User** in another tab. Open the notification or choose **Create quote** on the **Vendor Dashboard**. Enter the INR rate per unit, delivery time and terms. Each vendor can send one quote while the request is open and sees only its own offer.
4. As admin, open the reply notification or select **Review quotes** on the lead. Compare totals, delivery dates and terms. Select **Create PO** on the preferred quote, review the details and confirm **Issue purchase order**. The vendor must be active or approved and assigned to the plant. The order uses the quoted delivery date, even when it is later than the target.
5. Issuing the PO closes the request and notifies the selected vendor. The linked lead, quote and PO numbers let both parties follow the records. Each lead supports one PO. Existing quote requests gain linked leads automatically without sending fresh notifications.

**New component PO** and the BOM shortage workflow still support direct component orders. Free-text material POs from vendor quotes support vendor acknowledgment and date commitments. Component production batches require an item from the component master.

Tabs on the same origin share demo data and notifications while retaining their own selected accounts. The demo uses the workspace date and browser storage. Separate devices and browser profiles do not synchronize.

## Walk through the 100-vehicle scenario

1. Open **Demo Center**, choose **Start guided demo**, then **Run step 1**. Each subsequent step applies a normal business command under the appropriate role. Completed steps link to their records when the active role has access.
2. Open the 100-vehicle demand order, review the steering shortage, and follow the linked PO. Acknowledge it from Prime Steering Solutions, clear incoming material QC, finish the production batch, and request inspection.
3. Inspect 100, accept and release 90, record 10 rejected units, then confirm labeling and packaging.
4. Reserve 90 units on a shipment. Confirm pickup and dispatch, report a delay past assembly need-by, and review the exception.
5. Confirm arrival. Record 85 physical units, 80 accepted and five damaged, with five short against the shipment.
6. Review assembly order **ASO-1048**. Starting from the baseline dataset, the PO shows 80 accepted and 20 outstanding. Pune has 80 usable steering assemblies, allowing 80 vehicles to be built. Management can review the final operational results.

The eight scenario loaders cover normal operations, production delays, quality failures, ETA delays, partial receipts, shortages, stale updates, and high rejection rates. **Advance demo date** changes deadline calculations. **Run risk check** recomputes active exceptions. **Reset demo data** restores the original dated baseline after confirmation.

## Calculation rules

| Measure                    | Rule                                                                                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Active vendors             | Vendors with open POs or active shipment commitments                                                                                        |
| Purchase order fulfillment | Accepted material, including separately approved excess, capped at the ordered amount per line                                              |
| Shipment availability      | Eligible released or permitted uninspected units with packaging, labeling and required authorization, less active allocations               |
| Usable inventory           | Opening plus usable receipts less quality-hold stock and reservations, floored at zero                                                      |
| Current readiness          | The smallest buildable quantity across mandatory BOM materials, capped at planned units                                                     |
| Projected readiness        | Current stock plus eligible inward quantities due by need-by. Excludes delivered shipments, cancelled shipments and held undispatched goods |
| Priority allocation        | Critical before High before Normal, then earliest need-by and order number. A reservation excludes that stock from competing orders         |
| On-time delivery           | Delivered shipments meeting every line’s original or latest approved commitment divided by delivered shipments                              |
| OTIF                       | On-time shipments with all dispatched units accepted divided by delivered shipments                                                         |
| ETA accuracy               | Delivered within one calendar day of the original ETA divided by delivered shipments                                                        |
| Vendor score               | Delivery 40%, quality 30%, milestone adherence 20%, update responsiveness 10% by default. Administrators can edit weights                   |
| Empty KPI denominators     | Displays zero for a metric with no eligible records                                                                                         |

Pipeline units are assigned to one stage. In the order view, a multi-line or partially fulfilled PO can appear in more than one stage. Order counts across stages therefore overlap. Reinspection consumes a rejected or held inspection pool while preserving the original inspection and previously approved units. Receipt excess approval is separate from receipt confirmation.

The readiness what-if panel simulates quantities and dates without writing inventory changes. Planners record proposed actions as separate decisions. Per-order projected supply may appear in multiple forecasts until physical stock is reserved. Confirmed allocations are exclusive.

## POC boundaries

- Demo roles, role switching, permissions, notifications and audit history are browser-local. The nine role definitions and their permissions are fixed in code. Administrators can manage demo accounts and assignments through the UI.
- ERP imports preview bundled sample rows. External connectors, notification channels, document storage and vehicle location are simulated. Attachments retain file metadata. Historical vendor score trends are local seed history.
- Advanced Analytics Preview uses deterministic rules. It records operator decisions and does not automatically reschedule production.
- Reports describe the local snapshot. Signed documents, tamper-evident auditing, transactional concurrency across browser tabs or users, change approval chains and enterprise-scale import processing are outside this POC.

## Future backend integration

Keep the command boundary and normalized IDs. Replace the browser store as the source of truth with an authenticated domain API and transactional database. Move permission and tenant checks to the API and enforce idempotency and quantity invariants in data transactions. Use an event outbox for ERP, carrier and notification integrations, and use persistent storage for evidence and attachments. Preserve the read-model calculations for reporting and inventory as separately testable logic.

See the [requirements coverage checklist](REQUIREMENTS.md) for the page-by-page business case comparison and POC-specific additions.
