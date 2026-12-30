# DY-POS Backend — Version 2 REST API Contract

**Audience:** Frontend Engineering  
**Backend Version:** 2.0 (REST API only — no WebSockets or third-party SDKs)  
**Backward Compatibility:** All existing v1 endpoints remain functional; v2 adds new endpoints and extends selected v1 endpoints with optional fields.

---

## 1. General Conventions

### 1.1 Protocol & Routing Style
- Pure REST JSON API matching v1 conventions:
  - Reads use `GET /<resource>/<action>` with query parameters.
  - Writes use `POST /<resource>/<action>` with `Content-Type: application/json` body.
  - Note: NestJS returns `201 Created` on `POST` routes unless `@HttpCode` is set (such as `200 OK` on `POST /auth/login`), and `200 OK` on `GET` routes.

### 1.2 Authentication & Roles
- Login via `POST /auth/login` with `{ "username": "...", "password": "..." }` → `{ access_token, employee }`.
- Send `Authorization: Bearer <access_token>` on every endpoint below.
- Roles (`Role`):
  - `admin`
  - `worker`
- Endpoints marked **Admin** return `403 Forbidden` for `worker` tokens.

### 1.3 Data Types, Validation & Nullability
- **ValidationPipe** runs globally with `transform: true` and `enableImplicitConversion: true`.
- **Nullable fields**: Where a field accepts `T | null` (e.g., `creditLimit`, `wholesaleSellPrice`, `supplierName`, `supplierTelephone`, `dueDate`, `customerId`, `address`, `numPlate`, `notes`):
  - Omit the key (`undefined`) to leave it unchanged on update.
  - Send `null` explicitly to clear it.
- **Boolean query params**: Send `true` or `false` (e.g., `?unpaidOnly=true`, `?overdueOnly=false`). All new v2 boolean flags properly parse `"false"` as `false`.
- **Dates**: ISO-8601 strings (e.g., `"2026-12-23T10:30:00.000Z"` or `"2026-12-23"`). All server timestamps are stored in UTC (`TZ=UTC`).
- **Money / Decimals**:
  - All new v2 money columns serialize as **JSON numbers** rounded to 2 decimal places (e.g., `1500.5` or `0`).
  - Legacy v1 decimal columns (`inventory.buyPrice`, `inventory.sellPrice`, `bill.discount`, `item.unitPrice`, `job.charge`) keep their existing v1 serialization (TypeORM decimal strings like `"200.00"` on raw entity reads, or numbers in formatted v2 responses — always coerce with `Number(...)` on the frontend if unsure).
- **Standard Error Responses**:
  - `400 Bad Request`: validation failure (`message: string | string[]`) or business-rule error (including structured `CREDIT_LIMIT_EXCEEDED` on `POST /bills/finalize`).
  - `401 Unauthorized`: missing/invalid JWT token.
  - `403 Forbidden`: insufficient role or invalid admin override credentials.
  - `409 Conflict`: concurrent modification race (safe to retry).

---

## 2. Enums Reference

| Enum | Allowed Values |
|---|---|
| `Role` | `"admin"`, `"worker"` |
| `CustomerType` | `"RETAIL"`, `"WHOLESALE"` |
| `BillPaymentStatus` | `"DRAFT"`, `"UNPAID"`, `"PARTIALLY_PAID"`, `"PAID"`, `"WRITTEN_OFF"` |
| `PaymentMethod` | `"CASH"`, `"BANK_TRANSFER"`, `"CARD"`, `"CHEQUE"`, `"OTHER"` |
| `PaymentAllocationMode` | `"OLDEST_FIRST"`, `"SPECIFIC_BILLS"` |
| `ReturnRefundMethod` | `"CUSTOMER_CREDIT"`, `"CASH_REFUND"` |
| `CustomerTransactionType` | `"BILL"`, `"PAYMENT"`, `"CREDIT_APPLICATION"`, `"GOODS_RECEIVED"`, `"RETURN"`, `"WRITE_OFF"` |

---

## 3. Endpoint Index

| Module | Endpoint | Method | Roles | Status |
|---|---|---|---|---|
| **Products** | `/products/update` | `POST` | Admin | NEW |
| **Inventories** | `/inventories/create` | `POST` | Admin | UPDATED |
| **Inventories** | `/inventories/search` | `GET` | Admin, Worker | UPDATED |
| **Inventories** | `/inventories/update` | `POST` | Admin | NEW |
| **Items** | `/items/upsert` | `POST` | Admin, Worker | UPDATED |
| **Customers** | `/customers/create` | `POST` | Admin, Worker | NEW |
| **Customers** | `/customers/update` | `POST` | Admin, Worker | NEW |
| **Customers** | `/customers/search` | `GET` | Admin, Worker | NEW |
| **Customers** | `/customers/summary` | `GET` | Admin, Worker | NEW |
| **Customers** | `/customers/debts` | `GET` | Admin, Worker | NEW |
| **Customers** | `/customers/creditCheck` | `GET` | Admin, Worker | NEW |
| **Customers** | `/customers/transactions` | `GET` | Admin, Worker | NEW |
| **Customers** | `/customers/whatsappStatement` | `GET` | Admin, Worker | NEW |
| **Bills** | `/bills/upsert` | `POST` | Admin, Worker | UPDATED |
| **Bills** | `/bills/finalize` | `POST` | Admin, Worker | UPDATED |
| **Bills** | `/bills/search` | `GET` | Admin, Worker | UPDATED |
| **Bills** | `/bills/outstanding` | `GET` | Admin, Worker | NEW |
| **Bills** | `/bills/writeOff` | `POST` | Admin | NEW |
| **Bills** | `/bills/whatsapp` | `GET` | Admin, Worker | NEW |
| **Payments** | `/payments/record` | `POST` | Admin, Worker | NEW |
| **Payments** | `/payments/applyCredit` | `POST` | Admin, Worker | NEW |
| **Payments** | `/payments/search` | `GET` | Admin, Worker | NEW |
| **Payments** | `/payments/whatsapp` | `GET` | Admin, Worker | NEW |
| **Goods Receipts** | `/goodsReceipts/create` | `POST` | Admin | NEW |
| **Goods Receipts** | `/goodsReceipts/search` | `GET` | Admin, Worker | NEW |
| **Returns** | `/returns/create` | `POST` | Admin, Worker | NEW |
| **Returns** | `/returns/search` | `GET` | Admin, Worker | NEW |
| **Reports** | `/reports/monthly` | `GET` | Admin | NEW |

---

## 4. Product & Inventory Editing + Wholesale Pricing

### 4.1 `POST /products/update` *(NEW — Admin)*
Updates existing product metadata without deleting/recreating (`barCode` is the lookup key and cannot be changed).

**Request Body:**
| Field | Type | Required | Rules |
|---|---|---|---|
| `barCode` | `number` (int) | Yes | Existing product barcode |
| `name` | `string` | No | Non-empty string |
| `category` | `string` | No | Non-empty string |
| `brand` | `string` | No | Non-empty string |

**Response:**
```json
{
  "barCode": 500001,
  "name": "NUMBER PLATE COVER BLACK REAR",
  "category": "NUMBER PLATE",
  "brand": "UNIVERSAL"
}
```
*Unchanged v1 product endpoints:* `POST /products/create`, `GET /products/search`, `GET /products/categories`, `GET /products/brands`.

---

### 4.2 `POST /inventories/create` *(UPDATED — Admin)*
Adds optional `wholesaleSellPrice` to inventory creation.

**Request Body:**
| Field | Type | Required | Rules |
|---|---|---|---|
| `barCode` | `number` (int) | Yes | Existing product |
| `buyPrice` | `number` | Yes | Max 2 decimal places |
| `sellPrice` | `number` | Yes | Retail selling price, max 2 decimal places |
| `wholesaleSellPrice` | `number \| null` | No | `>= 0`, max 2 decimal places; `null` / omitted falls back to `sellPrice` |
| `supplierName` | `string` | No | |
| `supplierTelephone` | `string` | No | |
| `buyQuantity` | `number` | Yes | Sets both `buyQuantity` and initial `remainingQuantity` |
| `branchId` | `number` | Yes | Existing branch |

**Response:** Saved `Inventory` entity including `wholesaleSellPrice: number | null`.

---

### 4.3 `GET /inventories/search` *(UPDATED — Admin, Worker)*
Same query params as v1 (`barCode?`, `available?`, `branchId?`). Each item in the response array now includes `wholesaleSellPrice: number | null`:
```json
[
  {
    "id": 720,
    "created": "2026-12-01T08:00:00.000Z",
    "buyPrice": "200.00",
    "sellPrice": "975.00",
    "wholesaleSellPrice": 800,
    "supplierName": "ABC Parts",
    "supplierTelephone": "0771234567",
    "buyQuantity": 20,
    "remainingQuantity": 15,
    "product": {
      "barCode": 500001,
      "name": "NUMBER PLATE COVER BLACK",
      "category": "NUMBER PLATE",
      "brand": "UNIVERSAL"
    },
    "branch": { "id": 1, "name": "KADAWATHA" }
  }
]
```

---

### 4.4 `POST /inventories/update` *(NEW — Admin)*
Updates an existing inventory batch inside a locked transaction.

**Request Body:**
| Field | Type | Required | Rules |
|---|---|---|---|
| `id` | `number` (int) | Yes | Existing inventory ID |
| `buyPrice` | `number` | No | `>= 0`, max 2 dp |
| `sellPrice` | `number` | No | `>= 0`, max 2 dp |
| `wholesaleSellPrice` | `number \| null` | No | `>= 0`, max 2 dp; send `null` to clear |
| `supplierName` | `string \| null` | No | Send `null` to clear |
| `supplierTelephone` | `string \| null` | No | Send `null` to clear |
| `buyQuantity` | `number` (int) | No | `>= 0` |
| `remainingQuantity` | `number` (int) | No | `>= 0` |
| `branchId` | `number` (int) | No | Existing branch ID |

**Quantity Rules:**
- If both `buyQuantity` and `remainingQuantity` are sent: requires `0 <= remainingQuantity <= buyQuantity`.
- If only `buyQuantity` is sent: preserves `soldQty = oldBuyQty - oldRemainingQty`, rejects if `buyQuantity < soldQty`, and sets `remainingQuantity = buyQuantity - soldQty`.
- If only `remainingQuantity` is sent: requires `0 <= remainingQuantity <= buyQuantity`.

**Response:** Updated `Inventory` object hydrated with `product` and `branch`.

---

### 4.5 `POST /items/upsert` *(UPDATED — Admin, Worker)*
`unitPrice` is now **optional** (supports automatic retail/wholesale pricing). Adding items to an already finalized bill is rejected with `400`.

**Request Body:**
| Field | Type | Required | Rules |
|---|---|---|---|
| `id` | `number` (int) | No | Omit to add new item; pass to update existing item |
| `billId` | `number` (int) | Yes | Draft (unfinalized) bill ID |
| `jobId` | `number` (int) | No | Optional linked job |
| `inventoryId` | `number` (int) | Yes | Inventory batch ID |
| `quantity` | `number` | Yes | Max 2 dp |
| `unitPrice` | `number \| null` | No | `>= 0`, max 2 dp. If omitted or `null` (on create **or** update), backend auto-sets: `bill.saleType === "WHOLESALE" ? (inventory.wholesaleSellPrice ?? inventory.sellPrice) : inventory.sellPrice`. Explicit value (including `0`) overrides auto-pricing. |

**Response:** Saved `Item` entity (same as v1).

---

## 5. Customers & Wholesale Accounts

### Shared Customer Response Shapes
```ts
interface SerializedCustomer {
  id: number;
  name: string;
  telephone: string;
  address: string | null;
  numPlate: string | null;
  type: "RETAIL" | "WHOLESALE";
  creditPeriodDays: number;
  creditLimit: number | null;
  creditBalance: number; // Prepaid / overpayment credit available
  notes: string | null;
  isActive: boolean;
  created: string; // ISO date
  updated: string; // ISO date
}

interface CustomerWithDebtSummary extends SerializedCustomer {
  outstandingDebt: number;  // Sum of remaining unpaid balance across UNPAID/PARTIALLY_PAID bills
  overdueDebt: number;      // Sum of remaining unpaid balance across overdue bills
  creditBalance: number;
  netBalance: number;       // outstandingDebt - creditBalance (negative means net credit)
  unpaidBillCount: number;
  overdueBillCount: number;
}
```
> **Overdue rule (`isOverdue`):** `paymentStatus` is `"UNPAID"` or `"PARTIALLY_PAID"`, `dueDate !== null`, and `dueDate < now`.

---

### 5.1 `POST /customers/create` *(NEW — Admin, Worker)*
Registers a retail or wholesale customer.

**Request Body:**
| Field | Type | Required | Rules / Default |
|---|---|---|---|
| `name` | `string` | Yes | Trimmed, non-empty, max 255 |
| `telephone` | `string` | Yes | Trimmed, length 7–20, unique (`400` if duplicate) |
| `type` | `CustomerType` | No | Default `"RETAIL"` |
| `address` | `string \| null` | No | Max 255 |
| `numPlate` | `string \| null` | No | Max 20 |
| `creditPeriodDays` | `number` (int) | No | `>= 0`, default `14` |
| `creditLimit` | `number \| null` | No | `>= 0`, max 2 dp; `null` = no credit limit |
| `notes` | `string \| null` | No | |

**Response:** `SerializedCustomer & { outstandingDebt: 0, netBalance: 0 }`.

---

### 5.2 `POST /customers/update` *(NEW — Admin, Worker)*
Updates customer details, credit terms, credit limit (`null` to remove limit), or active status.

**Request Body:**
| Field | Type | Required | Rules |
|---|---|---|---|
| `id` | `number` (int) | Yes | `>= 1` |
| `name` | `string` | No | Trimmed, non-empty, max 255 |
| `telephone` | `string` | No | Trimmed, length 7–20, unique across other customers |
| `type` | `CustomerType` | No | `"RETAIL"` or `"WHOLESALE"` |
| `address` | `string \| null` | No | Max 255; `null` clears |
| `numPlate` | `string \| null` | No | Max 20; `null` clears |
| `creditPeriodDays` | `number` (int) | No | `>= 0` |
| `creditLimit` | `number \| null` | No | `>= 0`, max 2 dp; `null` clears |
| `notes` | `string \| null` | No | `null` clears |
| `isActive` | `boolean` | No | `true` / `false` |

**Response:** `CustomerWithDebtSummary`.

---

### 5.3 `GET /customers/search` *(NEW — Admin, Worker)*
**Query Params:**
| Param | Type | Required | Notes |
|---|---|---|---|
| `id` | `number` (int) | No | Exact customer ID |
| `search` | `string` | No | Substring match (`LIKE`) on `name`, `telephone`, or `numPlate` |
| `type` | `CustomerType` | No | `"RETAIL"` or `"WHOLESALE"` |
| `isActive` | `boolean` | No | `true` / `false` |
| `hasDebt` | `boolean` | No | `true` = `outstandingDebt > 0`; `false` = `outstandingDebt === 0` |

**Response:** `CustomerWithDebtSummary[]` ordered by `name ASC, id ASC`.

---

### 5.4 `GET /customers/summary` *(NEW — Admin, Worker)*
**Query Params:** `customerId` (`number`, int `>= 1`, required).

**Response:**
```json
{
  "id": 1,
  "name": "Apex Traders",
  "telephone": "0771234567",
  "address": "Colombo",
  "numPlate": "CAB-1234",
  "type": "WHOLESALE",
  "creditPeriodDays": 30,
  "creditLimit": 100000,
  "creditBalance": 5000,
  "notes": null,
  "isActive": true,
  "created": "2026-12-01T08:00:00.000Z",
  "updated": "2026-12-10T09:00:00.000Z",
  "outstandingDebt": 25000,
  "overdueDebt": 10000,
  "netBalance": 20000,
  "unpaidBillCount": 2,
  "overdueBillCount": 1,
  "availableCredit": 75000,
  "unpaidBills": [
    {
      "id": 512,
      "branch": { "id": 1, "name": "KADAWATHA" },
      "saleType": "WHOLESALE",
      "paymentStatus": "PARTIALLY_PAID",
      "created": "2026-11-01T10:00:00.000Z",
      "finalized": "2026-11-01T10:05:00.000Z",
      "dueDate": "2026-12-01T10:05:00.000Z",
      "totalAmount": 15000,
      "paidAmount": 5000,
      "returnedAmount": 0,
      "writtenOffAmount": 0,
      "remainingAmount": 10000,
      "isOverdue": true
    }
  ]
}
```
*(Note: `availableCredit` is `null` if `creditLimit` is `null`; otherwise `Math.max(0, creditLimit - outstandingDebt)`.)*

---

### 5.5 `GET /customers/debts` *(NEW — Admin, Worker)*
Lists customers who currently owe money (`outstandingDebt > 0`), sorted by `outstandingDebt DESC`.

**Query Params:**
| Param | Type | Required | Notes |
|---|---|---|---|
| `search` | `string` | No | Matches `name`, `telephone`, `numPlate` |
| `type` | `CustomerType` | No | `"RETAIL"` / `"WHOLESALE"` |
| `overdueOnly` | `boolean` | No | Only customers with `overdueBillCount > 0` |
| `minDebt` | `number` | No | `>= 0`, max 2 dp |
| `maxDebt` | `number` | No | `>= 0`, max 2 dp |

**Response:**
```json
{
  "totalOutstandingDebt": 85000,
  "totalOverdueDebt": 22000,
  "customerCount": 3,
  "customers": [ /* CustomerWithDebtSummary[] */ ]
}
```

---

### 5.6 `GET /customers/creditCheck` *(NEW — Admin, Worker)*
Pre-checks whether adding `additionalDebt` will exceed the customer's credit limit (use before or during checkout to warn the cashier).

**Query Params:**
- `customerId` (`number`, int `>= 1`, required)
- `additionalDebt` (`number`, `>= 0`, max 2 dp, required)

**Response:**
```json
{
  "customerId": 1,
  "creditLimit": 50000,
  "currentOutstandingDebt": 40000,
  "additionalDebt": 15000,
  "projectedDebt": 55000,
  "withinLimit": false,
  "warning": "Projected debt (55000.00) exceeds credit limit (50000.00) by 5000.00. Administrator approval is required.",
  "exceededBy": 5000
}
```
*(When within limit or `creditLimit === null`: `withinLimit: true`, `warning: null`, `exceededBy: 0`.)*

---

### 5.7 `GET /customers/transactions` *(NEW — Admin, Worker)*
Returns the complete chronological account ledger for a customer.

**Query Params:**
| Param | Type | Required | Notes |
|---|---|---|---|
| `customerId` | `number` (int) | Yes | `>= 1` |
| `afterDate` | `string` (ISO date) | No | Inclusive lower bound |
| `beforeDate` | `string` (ISO date) | No | Inclusive upper bound |
| `transactionType` | `CustomerTransactionType` | No | Filter to one transaction type |

**Response:**
```json
{
  "customer": { /* SerializedCustomer */ },
  "summary": {
    "outstandingDebt": 25000,
    "creditBalance": 5000,
    "netBalance": 20000
  },
  "transactions": [
    {
      "type": "BILL",
      "id": 512,
      "date": "2026-12-01T10:05:00.000Z",
      "amount": 15000,
      "direction": "DEBIT",
      "reference": "BILL-512",
      "details": {
        "billId": 512,
        "branch": { "id": 1, "name": "KADAWATHA" },
        "saleType": "WHOLESALE",
        "paymentStatus": "PARTIALLY_PAID",
        "totalAmount": 15000,
        "paidAmount": 5000,
        "returnedAmount": 0,
        "writtenOffAmount": 0,
        "remainingAmount": 10000,
        "dueDate": "2026-12-15T10:05:00.000Z",
        "discount": 0,
        "creditLimitOverridden": false
      }
    }
  ]
}
```
- `direction`: `"DEBIT"` for `BILL`; `"CREDIT"` for `PAYMENT`, `CREDIT_APPLICATION`, `GOODS_RECEIVED`, `RETURN`, `WRITE_OFF`.
- `reference`: `BILL-<id>`, `<payment.reference || PAY-<id>>`, `CREDIT-<id>`, `GR-<id>`, `RET-<id>`, `WO-<id>`.

---

### 5.8 `GET /customers/whatsappStatement` *(NEW — Admin, Worker)*
Generates a formatted account statement and `wa.me` share URL for a customer.

**Query Params:** `customerId` (`number`, int `>= 1`, required).

**Response:**
```json
{
  "customerId": 1,
  "customerName": "Apex Traders",
  "phoneNumber": "94771234567",
  "message": "*Account Statement*\nCustomer: Apex Traders\n...",
  "waMeUrl": "https://wa.me/94771234567?text=...",
  "payload": {
    "customerName": "Apex Traders",
    "statementDate": "2026-12-23T12:00:00.000Z",
    "outstandingDebt": 25000,
    "overdueDebt": 10000,
    "creditBalance": 5000,
    "netBalance": 20000,
    "unpaidBills": [
      {
        "billId": 512,
        "date": "2026-11-01T10:05:00.000Z",
        "dueDate": "2026-12-01T10:05:00.000Z",
        "totalAmount": 15000,
        "remainingAmount": 10000,
        "isOverdue": true
      }
    ]
  }
}
```
*(Phone normalization: 10-digit Sri Lankan numbers starting with `0` are converted to `94XXXXXXXXX` via `WHATSAPP_DEFAULT_COUNTRY_CODE ?? "94"`. If no phone number is present, `phoneNumber` is `null` and `waMeUrl` is `"https://wa.me/?text=..."` so the user can pick a contact in WhatsApp.)*

---

## 6. Bills, Credit Checkout, Write-Offs & Bill WhatsApp

### Shared Formatted Bill Shape (`BillResponse`)
Returned by `GET /bills/search`, `GET /bills/outstanding` (`bills[]`), `POST /bills/finalize` (plus `creditAppliedAmount` & `overpaymentCreditAdded`), and `POST /bills/writeOff` (`bill`):
```json
{
  "id": 512,
  "jobCard": {
    "id": 300,
    "created": "2026-12-01T09:00:00.000Z",
    "completed": null,
    "status": "INCOMPLETE",
    "jobs": [
      {
        "id": 510,
        "title": "Installation",
        "startTime": null,
        "endTime": null,
        "charge": "2500.00",
        "employee": { "id": 5005001, "firstName": "SAJITH" }
      }
    ]
  },
  "customer": {
    "id": 1,
    "name": "Apex Traders",
    "telephone": "0771234567",
    "type": "WHOLESALE",
    "numPlate": "CAB-1234"
  },
  "customerName": "Apex Traders",
  "customerTelephone": "0771234567",
  "customerNumPlate": "CAB-1234",
  "branch": { "id": 1, "name": "KADAWATHA" },
  "createdEmployee": { "id": 1, "firstName": "Ranawaka" },
  "finalizedEmployee": { "id": 1, "firstName": "Ranawaka" },
  "items": [
    {
      "id": 600,
      "quantity": 2,
      "unitPrice": "800.00",
      "inventory": {
        "id": 720,
        "sellPrice": "975.00",
        "product": { "barCode": 500001, "name": "NUMBER PLATE COVER BLACK" }
      }
    }
  ],
  "created": "2026-12-01T10:00:00.000Z",
  "finalized": "2026-12-01T10:05:00.000Z",
  "discount": "100.00",
  "saleType": "WHOLESALE",
  "paymentStatus": "PARTIALLY_PAID",
  "totalAmount": 4000,
  "paidAmount": 1500,
  "returnedAmount": 0,
  "writtenOffAmount": 0,
  "remainingAmount": 2500,
  "dueDate": "2026-12-31T10:05:00.000Z",
  "isOverdue": false,
  "creditLimitOverridden": false,
  "creditLimitOverriddenBy": null
}
```
*(Walk-in bills without an account have `customer: null`.)*

---

### 6.1 `POST /bills/upsert` *(UPDATED — Admin, Worker)*
Creates or updates a draft bill. Supports linking to a registered customer account and choosing `saleType` (`RETAIL` vs `WHOLESALE`).

**Request Body:**
| Field | Type | Required | Rules |
|---|---|---|---|
| `id` | `number` (int) | No | Omit to create; pass to update a draft bill |
| `jobCardId` | `number` (int) | No | Optional linked job card |
| `customerId` | `number \| null` | No | `>= 1`. Must reference an **active** customer (`isActive === true`). When provided: auto-defaults `saleType = customer.type` (if `saleType` omitted), auto-fills `customerName`, `customerTelephone`, `customerNumPlate` if omitted, and satisfies the contact-info check. |
| `saleType` | `CustomerType` | No | `"RETAIL"` or `"WHOLESALE"` (defaults to customer's `type`, or `"RETAIL"` for walk-in) |
| `dueDate` | `string \| null` | No | ISO date string; send `null` to clear |
| `customerName` | `string` | Conditional | Required if `customerId` is not provided; optional override if `customerId` is provided |
| `customerTelephone` | `string` | Conditional | At least one of `customerId`, `customerTelephone`, or `customerNumPlate` is required |
| `customerNumPlate` | `string` | Conditional | See above |
| `branchId` | `number` (int) | Yes | Existing branch ID |
| `discount` | `number` | Yes | Max 2 dp |

**Response:** Saved `Bill` entity (same as v1, plus new columns).

---

### 6.2 `POST /bills/finalize` *(UPDATED — Admin, Worker)*
Finalizes a bill with full cash, partial payment, credit (pay later), customer credit balance application, overpayment-to-credit, due date calculation, and credit limit enforcement/override.

**Request Body:**
| Field | Type | Required | Rules / Defaults |
|---|---|---|---|
| `id` | `number` (int) | Yes | Draft bill ID |
| `isCredit` | `boolean` | No | If `true` and `paidAmount` omitted → `paidNow = 0` |
| `paidAmount` | `number` | No | `>= 0`, max 2 dp. Explicit payment collected now |
| `paymentMethod` | `PaymentMethod` | No | Default `"CASH"` (used when `paidNow > 0`) |
| `paymentReference` | `string` | No | Max 100 chars (e.g., bank slip / cheque no.) |
| `paymentNotes` | `string` | No | |
| `applyCustomerCredit` | `boolean` | No | Automatically apply available `customer.creditBalance` up to remaining bill total |
| `customerCreditAmount` | `number` | No | `> 0`, max 2 dp. Apply an exact credit amount (cannot exceed `creditBalance` or `totalAmount`) |
| `dueDate` | `string \| null` | No | ISO date string overriding default due date |
| `overrideCreditLimit` | `boolean` | No | Set `true` to bypass credit limit when authorized |
| `adminUsername` | `string` | No | Required when a **Worker** sends `overrideCreditLimit: true` |
| `adminPassword` | `string` | No | Required when a **Worker** sends `overrideCreditLimit: true` |

**Exact Precedence Rules:**
1. **`paidNow` resolution:**
   - If `paidAmount` is provided → `paidNow = paidAmount`
   - Else if `isCredit === true` or `applyCustomerCredit === true` or `customerCreditAmount !== undefined` → `paidNow = 0`
   - Else (**v1 backward compatibility**) → `paidNow = totalAmount` (full cash settlement)
2. **Due date resolution:**
   - If `newDebt > 0` → `finalizeDto.dueDate ?? bill.dueDate ?? (finalizedAt + customer.creditPeriodDays)` (default 14 days).
   - If `newDebt === 0` → `dueDate = null`.
3. **Walk-in restrictions (`customerId === null`):** Cannot leave unpaid debt (`newDebt > 0`), apply customer credit, or overpay (`400`).
4. **Overpayment:** Any `paidNow` exceeding `totalAmount - creditApplied` is added to `customer.creditBalance` (`overpaymentCreditAdded`).
5. **Credit Limit Exceeded Error (`400 Bad Request`):**
   If `projectedDebt > customer.creditLimit` and `overrideCreditLimit` is not `true`, returns:
   ```json
   {
     "statusCode": 400,
     "error": "CREDIT_LIMIT_EXCEEDED",
     "message": "Customer credit limit exceeded. Administrator approval is required.",
     "details": {
       "customerId": 1,
       "creditLimit": 50000,
       "currentOutstandingDebt": 40000,
       "billUnpaidAmount": 15000,
       "projectedDebt": 55000,
       "exceededBy": 5000
     }
   }
   ```
   - If logged-in user is `admin` + `overrideCreditLimit: true`: approved immediately.
   - If logged-in user is `worker` + `overrideCreditLimit: true`: requires valid `adminUsername` + `adminPassword` of an `admin` account, else returns `403 Forbidden`.

**Response:** `BillResponse & { creditAppliedAmount: number, overpaymentCreditAdded: number }`.

---

### 6.3 `GET /bills/search` *(UPDATED — Admin, Worker)*
Supports all existing v1 query params (`id`, `jobCardId`, `branchId`, `customerName`, `customerNumPlate`, `customerTelephone`, `finalizedAfter`, `finalizedBefore`, `isFinalized`) plus:

| New Query Param | Type | Notes |
|---|---|---|
| `customerId` | `number` (int) | Filter by linked customer ID |
| `paymentStatus` | `BillPaymentStatus` | `DRAFT \| UNPAID \| PARTIALLY_PAID \| PAID \| WRITTEN_OFF` |
| `saleType` | `CustomerType` | `RETAIL \| WHOLESALE` |
| `unpaidOnly` | `boolean` | `true` returns only `UNPAID` & `PARTIALLY_PAID` bills |
| `overdueOnly` | `boolean` | `true` returns only overdue bills |

**Response:** `BillResponse[]` ordered by `created DESC`.

---

### 6.4 `GET /bills/outstanding` *(NEW — Admin, Worker)*
Dedicated unpaid / partially paid bills view sorted by `dueDate ASC, finalized ASC, id ASC`.

**Query Params:**
| Param | Type | Required | Notes |
|---|---|---|---|
| `customerId` | `number` (int) | No | |
| `branchId` | `number` (int) | No | |
| `saleType` | `CustomerType` | No | `RETAIL \| WHOLESALE` |
| `paymentStatus` | `"UNPAID" \| "PARTIALLY_PAID"` | No | Defaults to both |
| `overdueOnly` | `boolean` | No | `true` / `false` |
| `dueBefore` | `string` (ISO date) | No | `dueDate <= dueBefore` |
| `dueAfter` | `string` (ISO date) | No | `dueDate >= dueAfter` |
| `search` | `string` | No | Matches customer name, phone, numPlate, or numeric bill ID |

**Response:**
```json
{
  "totalOutstandingAmount": 42000,
  "totalOverdueAmount": 12000,
  "count": 3,
  "bills": [ /* BillResponse[] */ ]
}
```

---

### 6.5 `POST /bills/writeOff` *(NEW — Admin)*
Clears all or part of a finalized bill's remaining unpaid debt with a recorded reason.

**Request Body:**
| Field | Type | Required | Rules |
|---|---|---|---|
| `billId` | `number` (int) | Yes | Finalized bill with remaining unpaid balance `> 0` |
| `amount` | `number` | No | `> 0`, max 2 dp, `<= remainingAmount`. Omit to write off the full remaining balance |
| `reason` | `string` | Yes | Trimmed, min length 3 |

**Response:**
```json
{
  "writeOff": {
    "id": 1,
    "billId": 512,
    "customerId": 1,
    "writtenOffBy": { "id": 1, "firstName": "Ranawaka" },
    "amount": 10000,
    "reason": "Unrecoverable bad debt",
    "created": "2026-12-23T11:00:00.000Z"
  },
  "bill": { /* BillResponse (paymentStatus becomes WRITTEN_OFF when remaining reaches 0) */ }
}
```

---

### 6.6 `GET /bills/whatsapp` *(NEW — Admin, Worker)*
**Query Params:** `billId` (`number`, int, required).

**Response:**
```json
{
  "billId": 512,
  "customerName": "Apex Traders",
  "phoneNumber": "94771234567",
  "message": "*Invoice / Bill #512*\nCustomer: Apex Traders\n...",
  "waMeUrl": "https://wa.me/94771234567?text=...",
  "payload": {
    "billId": 512,
    "customerName": "Apex Traders",
    "branchName": "KADAWATHA",
    "saleType": "WHOLESALE",
    "date": "2026-12-01T10:05:00.000Z",
    "items": [{ "name": "NUMBER PLATE COVER BLACK", "quantity": 2, "unitPrice": 800, "lineTotal": 1600 }],
    "jobs": [{ "title": "Installation", "charge": 2500 }],
    "discount": 100,
    "totalAmount": 4000,
    "paidAmount": 1500,
    "returnedAmount": 0,
    "writtenOffAmount": 0,
    "remainingAmount": 2500,
    "paymentStatus": "PARTIALLY_PAID",
    "dueDate": "2026-12-31T10:05:00.000Z",
    "customerTotalOutstandingDebt": 25000,
    "customerCreditBalance": 5000
  }
}
```
*(If no phone exists on the bill or customer: `phoneNumber: null`, `waMeUrl: "https://wa.me/?text=..."`.)*

---

## 7. Payments & Customer Credit

### Shared `billAllocations` Rule (Applies to `/payments/record`, `/payments/applyCredit`, `/goodsReceipts/create`)
- **Omit `billAllocations` (or pass `[]`)**: Allocates **oldest unpaid bill first** (`finalized ASC, id ASC`).
- **Pass `billAllocations: [{ billId, amount? }]`**: Allocates only to the specified customer bills (`SPECIFIC_BILLS`).
  - Either **ALL** entries omit `amount` (allocates sequentially in the provided array order up to each bill's remaining due), **OR**
  - **ALL** entries specify `amount > 0` (each must be `<= bill remaining due` and total must be `<= available amount`).
  - **Mixing explicit and omitted `amount` returns `400 Bad Request`.** Duplicate `billId`s return `400`.

---

### 7.1 `POST /payments/record` *(NEW — Admin, Worker)*
Records a customer payment (partial, full, or overpayment). Any excess over allocated bills is automatically stored in `customer.creditBalance`.

**Request Body:**
| Field | Type | Required | Rules / Defaults |
|---|---|---|---|
| `customerId` | `number` (int) | Yes | `>= 1` |
| `amount` | `number` | Yes | `> 0`, max 2 dp |
| `paymentMethod` | `PaymentMethod` | No | Default `"CASH"` |
| `paymentDate` | `string` (ISO date) | No | Default now |
| `branchId` | `number` (int) | No | `>= 1` |
| `reference` | `string` | No | Max 100 chars |
| `notes` | `string` | No | |
| `billAllocations` | `{ billId: number; amount?: number }[]` | No | Omit for `OLDEST_FIRST` |

**Response:**
```json
{
  "payment": {
    "id": 45,
    "amount": 12000,
    "unallocatedCreditAmount": 2000,
    "paymentMethod": "BANK_TRANSFER",
    "allocationMode": "OLDEST_FIRST",
    "paymentDate": "2026-12-23T09:00:00.000Z",
    "reference": "TXN-8841",
    "notes": null,
    "customer": { "id": 1, "name": "Apex Traders", "telephone": "0771234567", "type": "WHOLESALE" },
    "branch": { "id": 1, "name": "KADAWATHA" },
    "receivedBy": { "id": 1, "firstName": "Ranawaka", "lastName": "" }
  },
  "allocations": [
    {
      "id": 60,
      "billId": 512,
      "amount": 10000,
      "created": "2026-12-23T09:00:00.000Z",
      "billPaymentStatus": "PAID",
      "billRemainingAmount": 0
    }
  ],
  "unallocatedCreditAdded": 2000,
  "customerSummary": {
    "id": 1,
    "name": "Apex Traders",
    "telephone": "0771234567",
    "type": "WHOLESALE",
    "outstandingDebt": 0,
    "overdueDebt": 0,
    "creditBalance": 7000,
    "netBalance": -7000,
    "unpaidBillCount": 0,
    "overdueBillCount": 0
  }
}
```

---

### 7.2 `POST /payments/applyCredit` *(NEW — Admin, Worker)*
Applies a customer's existing `creditBalance` toward their unpaid bills (deducts only the exact amount actually allocated; never burns unused credit). Returns `400` if `creditBalance === 0` or no eligible unpaid bills exist.

**Request Body:**
| Field | Type | Required | Rules |
|---|---|---|---|
| `customerId` | `number` (int) | Yes | `>= 1` |
| `amount` | `number` | No | `> 0`, max 2 dp, `<= creditBalance`. Omit to use up to full `creditBalance` |
| `notes` | `string` | No | |
| `billAllocations` | `{ billId: number; amount?: number }[]` | No | Omit for `OLDEST_FIRST` |

**Response:**
```json
{
  "totalApplied": 5000,
  "applications": [
    {
      "id": 12,
      "billId": 515,
      "amount": 5000,
      "appliedDate": "2026-12-23T09:10:00.000Z",
      "notes": "Applied advance credit",
      "appliedBy": { "id": 1, "firstName": "Ranawaka", "lastName": "" },
      "billPaymentStatus": "PARTIALLY_PAID",
      "billRemainingAmount": 3000
    }
  ],
  "remainingCreditBalance": 2000,
  "customerOutstandingDebt": 3000
}
```

---

### 7.3 `GET /payments/search` *(NEW — Admin, Worker)*
**Query Params:** `id?`, `customerId?`, `billId?`, `paymentMethod?`, `afterDate?` (ISO), `beforeDate?` (ISO).

**Response:** Array of payment objects (`paymentDate DESC, id DESC`), each with `customer`, `branch`, `receivedBy`, and `allocations[]` (`{ id, billId, amount, created, billPaymentStatus, billTotalAmount, billRemainingAmount }`).

---

### 7.4 `GET /payments/whatsapp` *(NEW — Admin, Worker)*
**Query Params:** `paymentId` (`number`, int `>= 1`, required).

**Response:** `{ paymentId, customerName, phoneNumber, message, waMeUrl, payload }` (same `phoneNumber: null` fallback rule as bills/customers).

---

## 8. Wholesale Goods Receipts (Goods Instead of Money)

### 8.1 `POST /goodsReceipts/create` *(NEW — Admin)*
Records goods received from an active **WHOLESALE** customer (`400` for retail or inactive customers):
1. Creates a new `Inventory` batch for each item (`buyPrice = unitValue`, `buyQuantity = remainingQuantity = quantity`, `supplierName = customer.name`, `supplierTelephone = customer.telephone`).
2. Automatically settles the customer's unpaid bills (oldest-first or `billAllocations`) by `totalValue = SUM(quantity * unitValue)`.
3. Adds any remaining excess value to `customer.creditBalance`.

**Request Body:**
| Field | Type | Required | Rules |
|---|---|---|---|
| `customerId` | `number` (int) | Yes | Must be active `WHOLESALE` customer |
| `branchId` | `number` (int) | Yes | Existing branch ID |
| `receivedDate` | `string` (ISO date) | No | Default now |
| `notes` | `string` | No | |
| `items` | `GoodsReceiptItemInput[]` | Yes | Min length 1 |
| `items[].barCode` | `number` (int) | Yes | Existing product `barCode` |
| `items[].quantity` | `number` (int) | Yes | `>= 1` |
| `items[].unitValue` | `number` | Yes | `> 0`, max 2 dp (becomes `inventory.buyPrice`) |
| `items[].sellPrice` | `number` | Yes | `>= 0`, max 2 dp (retail price for new batch) |
| `items[].wholesaleSellPrice` | `number \| null` | No | `>= 0`, max 2 dp |
| `billAllocations` | `{ billId: number; amount?: number }[]` | No | Omit for `OLDEST_FIRST` |

**Response:**
```json
{
  "goodsReceipt": {
    "id": 7,
    "totalValue": 15000,
    "unallocatedCreditAmount": 5000,
    "receivedDate": "2026-12-23T10:00:00.000Z",
    "notes": "Trade-in stock",
    "customer": { "id": 1, "name": "Apex Traders", "telephone": "0771234567", "type": "WHOLESALE" },
    "branch": { "id": 1, "name": "KADAWATHA" },
    "receivedBy": { "id": 1, "firstName": "Ranawaka", "lastName": "" }
  },
  "items": [
    {
      "id": 11,
      "product": { "barCode": 500001, "name": "NUMBER PLATE COVER BLACK", "category": "NUMBER PLATE", "brand": "UNIVERSAL" },
      "inventory": { "id": 1245, "buyPrice": 500, "sellPrice": 975, "wholesaleSellPrice": 800, "buyQuantity": 30, "remainingQuantity": 30 },
      "quantity": 30,
      "unitValue": 500,
      "lineTotal": 15000
    }
  ],
  "allocations": [
    {
      "id": 9,
      "billId": 512,
      "amount": 10000,
      "created": "2026-12-23T10:00:00.000Z",
      "billPaymentStatus": "PAID",
      "billRemainingAmount": 0
    }
  ],
  "unallocatedCreditAdded": 5000,
  "customerSummary": { /* same customerSummary shape as /payments/record */ }
}
```

---

### 8.2 `GET /goodsReceipts/search` *(NEW — Admin, Worker)*
**Query Params:** `id?`, `customerId?`, `branchId?`, `afterDate?` (ISO), `beforeDate?` (ISO).

**Response:** Array of goods receipts (`receivedDate DESC, id DESC`) with `customer`, `branch`, `receivedBy`, `items[]`, and `allocations[]`.

---

## 9. Customer Returns

### 9.1 `POST /returns/create` *(NEW — Admin, Worker)*
Processes a partial or full product return on a **finalized** bill (supports both v2 and legacy v1 backfilled bills).

**Request Body:**
| Field | Type | Required | Rules |
|---|---|---|---|
| `billId` | `number` (int) | Yes | Finalized bill ID |
| `reason` | `string` | Yes | Non-empty string |
| `refundMethod` | `ReturnRefundMethod` | No | Default: `"CUSTOMER_CREDIT"` if bill has a customer, else `"CASH_REFUND"`. Walk-in bills (`customer === null`) cannot use `"CUSTOMER_CREDIT"` (`400`). |
| `items` | `ReturnItemInput[]` | Yes | Min length 1, unique `itemId`s |
| `items[].itemId` | `number` (int) | Yes | `Item.id` belonging to `billId` |
| `items[].quantity` | `number` (int) | Yes | `>= 1`; cumulative returned qty across returns cannot exceed `item.quantity` (`400`) |
| `items[].restock` | `boolean` | Yes | `true` = adds qty back to `inventory.remainingQuantity`; `false` = damaged/unusable (recorded as non-restock cost loss in monthly reports) |
| `items[].refundAmount` | `number` | No | `>= 0`, max 2 dp. Omit to auto-calculate pro-rata after bill discount: `quantity * item.unitPrice * (1 - discount / grossSubtotal)` |

**Balance Settlement Logic:**
1. Return total first reduces any remaining unpaid balance on the bill (`appliedToBillDebt`).
2. Any excess over unpaid balance (`excessRefund`) is either added to `customer.creditBalance` (`creditAdded`, when `CUSTOMER_CREDIT`) or recorded as a cash payout (`cashRefunded`, when `CASH_REFUND`).

**Response:**
```json
{
  "customerReturn": {
    "id": 3,
    "billId": 512,
    "customer": { "id": 1, "name": "Apex Traders", "telephone": "0771234567", "type": "WHOLESALE" },
    "processedBy": { "id": 1, "firstName": "Ranawaka", "lastName": "" },
    "totalReturnAmount": 1600,
    "appliedToBillDebt": 1000,
    "creditAdded": 600,
    "cashRefunded": 0,
    "refundMethod": "CUSTOMER_CREDIT",
    "reason": "Defective batch",
    "created": "2026-12-23T11:30:00.000Z"
  },
  "items": [
    {
      "id": 4,
      "itemId": 600,
      "product": { "barCode": 500001, "name": "NUMBER PLATE COVER BLACK" },
      "inventoryId": 720,
      "quantity": 2,
      "refundAmount": 1600,
      "restock": false,
      "nonRestockCostLoss": 400
    }
  ],
  "billSummary": {
    "id": 512,
    "totalAmount": 4000,
    "paidAmount": 1400,
    "returnedAmount": 1600,
    "writtenOffAmount": 0,
    "remainingAmount": 1000,
    "paymentStatus": "PARTIALLY_PAID"
  },
  "customerSummary": { /* omitted for walk-in bills without a customer */ }
}
```

---

### 9.2 `GET /returns/search` *(NEW — Admin, Worker)*
**Query Params:** `id?`, `billId?`, `customerId?`, `afterDate?` (ISO), `beforeDate?` (ISO).

**Response:** Array of return objects (`created DESC, id DESC`) with `bill`, `customer`, `processedBy`, `items[]` (including `nonRestockCostLoss`).

---

## 10. Monthly Sales & Profit Reports

### 10.1 `GET /reports/monthly` *(NEW — Admin)*
Computes monthly financial performance distinguishing **realized profit from payments received** vs **unrealized profit still sitting in unpaid customer bills**, with retail/wholesale, customer-wise, and product-wise breakdowns.

**Query Params:**
| Param | Type | Required | Rules |
|---|---|---|---|
| `year` | `number` (int) | Yes | `2000`–`2100` |
| `month` | `number` (int) | Yes | `1`–`12` |
| `branchId` | `number` (int) | No | `>= 1` |
| `saleType` | `CustomerType` | No | `"RETAIL"` or `"WHOLESALE"` |
| `customerId` | `number` (int) | No | `>= 1` |

**Response TypeScript Contract:**
```ts
interface MonthlyReportResponse {
  period: {
    year: number;
    month: number;
    monthStart: string;       // Inclusive UTC start, e.g. "2026-12-01T00:00:00.000Z"
    nextMonthStart: string;   // Exclusive UTC end, e.g. "2027-01-01T00:00:00.000Z"
    branchId: number | null;
    saleType: "RETAIL" | "WHOLESALE" | null;
    customerId: number | null;
  };
  summary: ReportFinancialMetrics;
  bySaleType: {
    RETAIL: ReportFinancialMetrics;
    WHOLESALE: ReportFinancialMetrics;
  };
  byCustomer: CustomerReportRow[];
  byProduct: ProductReportRow[];
  jobsSummary: JobsReportSummary;
}

interface ReportFinancialMetrics {
  grossSales: number;                   // Items + jobs finalized in month (before discount)
  itemsSales: number;
  jobsSales: number;
  totalDiscounts: number;
  returnsAmount: number;                // Returns processed in month
  totalSales: number;                   // Net sales: grossSales - totalDiscounts - returnsAmount
  grossMoneyReceived: number;           // Payments received in month
  cashRefunds: number;                  // Cash refunds paid out in month
  totalMoneyReceived: number;           // Net cash received: grossMoneyReceived - cashRefunds
  goodsReceivedValue: number;           // Wholesale goods receipts value in month
  customerCreditApplied: number;        // Customer credit applied to bills in month
  grossCostOfProductsSold: number;
  restockedReturnCost: number;
  costOfProductsSold: number;           // grossCostOfProductsSold - restockedReturnCost
  actualProfitFromPayments: number;     // Realized profit unlocked by payments/credit/goods received in month (incl. prior-month bills paid this month)
  unrealizedProfitOnUnpaidBills: number;// Profit still tied up in unpaid bills as of month-end
  outstandingCustomerDebts: number;     // Total unpaid debt as of month-end
  totalCustomerCreditBalances: number;  // Total unspent customer credit as of month-end
  writtenOffDebtAmount: number;         // Face value of debt written off in month
  writtenOffCostLoss: number;           // Unrecovered COGS loss from write-offs in month
  nonRestockReturnLoss: number;         // Cost of non-restocked (damaged) returns in month
  totalRealizedLoss: number;            // writtenOffCostLoss + nonRestockReturnLoss
  netRealizedProfit: number;            // actualProfitFromPayments - totalRealizedLoss
}

interface CustomerReportRow {
  customerId: number | null;            // null groups walk-in customers
  customerName: string;
  customerType: "RETAIL" | "WHOLESALE";
  telephone: string | null;
  totalSales: number;
  returnsAmount: number;
  totalMoneyReceived: number;
  goodsReceivedValue: number;
  costOfProductsSold: number;
  actualProfitFromPayments: number;
  unrealizedProfitOnUnpaidBills: number;
  outstandingDebt: number;              // As of month-end
  creditBalance: number;                // As of month-end
  losses: number;
  netRealizedProfit: number;
}

interface ProductReportRow {
  barCode: number;
  name: string;
  category: string;
  brand: string;
  quantitySold: number;
  quantityReturned: number;
  restockedQuantity: number;
  nonRestockedQuantity: number;
  netQuantitySold: number;
  grossSales: number;
  discountAllocated: number;
  returnsAmount: number;
  netSales: number;
  costOfProductsSold: number;
  grossProfit: number;
  realizedProfit: number;
  unrealizedProfit: number;
  writeOffLoss: number;
  returnLoss: number;
  netProfit: number;
}

interface JobsReportSummary {
  grossSales: number;
  discountAllocated: number;
  netSales: number;
  realizedProfit: number;
  unrealizedProfit: number;
  writeOffLoss: number;
  returnLoss: number;
  netProfit: number;
}
```
> **Guaranteed Reconciliation for UI Totals:**
> - `bySaleType.RETAIL + bySaleType.WHOLESALE === summary`
> - `SUM(byProduct.*) + jobsSummary.* === summary.*` (sales, realized profit, unrealized profit, losses, net profit)

---

## 11. Key Frontend Integration Flows

### Flow A: Credit / Wholesale Checkout with Credit Limit Override
1. Select or create customer (`GET /customers/search` or `POST /customers/create`).
2. Create draft bill: `POST /bills/upsert` with `{ customerId, branchId, discount }` (`saleType` auto-defaults to `customer.type`).
3. Add items: `POST /items/upsert` with `{ billId, inventoryId, quantity }` — omit `unitPrice` to auto-apply retail/wholesale pricing (or pass `unitPrice` to override).
4. Optional pre-check: `GET /customers/creditCheck?customerId=1&additionalDebt=15000` to show a warning banner if `withinLimit === false`.
5. Finalize: `POST /bills/finalize` with `{ id: billId, isCredit: true, paidAmount: 5000, applyCustomerCredit: true, dueDate: "..." }`.
6. If backend returns `400` with `error === "CREDIT_LIMIT_EXCEEDED"`:
   - Display `details` (`creditLimit`, `currentOutstandingDebt`, `projectedDebt`, `exceededBy`).
   - If logged-in user is `admin`: confirm and retry `POST /bills/finalize` with `overrideCreditLimit: true`.
   - If logged-in user is `worker`: open Admin Approval modal requesting `adminUsername` + `adminPassword`, and retry with `overrideCreditLimit: true, adminUsername, adminPassword`.
7. Offer WhatsApp share button: call `GET /bills/whatsapp?billId=<id>` and open `waMeUrl` in a new tab (`window.open(res.waMeUrl, '_blank')`).

### Flow B: Collecting Debt Payments & Applying Credit
- **General payment (oldest bill first):** `POST /payments/record` with `{ customerId, amount, paymentMethod }` (omit `billAllocations`).
- **Specific bills:** Load unpaid bills from `GET /customers/summary?customerId=<id>`, then call `POST /payments/record` with `billAllocations: [{ billId: 512, amount: 5000 }]` (or omit `amount` on all entries).
- **Apply existing credit balance:** `POST /payments/applyCredit` with `{ customerId }` (or specify `amount` / `billAllocations`).
- **Send receipt via WhatsApp:** `GET /payments/whatsapp?paymentId=<id>` → open `waMeUrl`.

### Flow C: Wholesale Goods Received (Barter Settlement)
- Admin-only form: select wholesale customer, branch, and one or more products (`barCode`, `quantity`, `unitValue`, `sellPrice`, optional `wholesaleSellPrice`), plus optional `billAllocations`.
- Submit `POST /goodsReceipts/create` → displays newly created inventory batches, settled bills, and updated `customerSummary`.

### Flow D: Processing a Customer Return
- Open finalized bill details → pick one or more `items` (`itemId`, `quantity`, `restock` checkbox, optional custom `refundAmount`), enter `reason`, and choose `refundMethod` (`CUSTOMER_CREDIT` or `CASH_REFUND`).
- Submit `POST /returns/create` → displays `appliedToBillDebt`, `creditAdded` / `cashRefunded`, and updated `billSummary`.
