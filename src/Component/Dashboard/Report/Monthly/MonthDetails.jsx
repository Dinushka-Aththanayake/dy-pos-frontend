/* eslint-disable react/prop-types -- this project does not use the prop-types library */
import { useState } from "react";
import CustomerSelect from "../../CustomerSelect/CustomerSelect";
import MonthlyNotes from "./MonthlyNotes";
import {
  METHOD_COLUMNS,
  MONTH_NAMES,
  formatAmount,
  getCurrentMonth,
  getToneClass,
  sortByProfit,
  startsAtUtcMidnight,
  useMonthReport,
} from "../../../../reportHelpers";

// [field of the server, label, true for a total]
const FIGURE_GROUPS = [
  {
    title: "Sales",
    hint: "Bills made in this month, also the ones not paid yet.",
    figures: [
      ["jobsSales", "Service income"],
      ["itemsSales", "Product income"],
      ["totalDiscounts", "Discounts"],
      ["grossSales", "Income before returns"],
      ["returnsAmount", "Returns"],
      ["totalSales", "Total income", true],
    ],
  },
  {
    title: "Money collected",
    hint: "Collected in this month, also for older bills.",
    figures: [
      ["grossMoneyReceived", "Money received"],
      ["cashRefunds", "Money given back for returns"],
      ["totalMoneyReceived", "Net money received", true],
    ],
  },
  {
    title: "Cost",
    hint: "Buying price of the products sold. Returned products are not counted.",
    figures: [["costOfProductsSold", "Cost of products sold", true]],
  },
  {
    title: "Profit and losses",
    figures: [
      ["actualProfitFromPayments", "Profit already paid"],
      ["totalRealizedLoss", "Loss from write-offs"],
      ["netRealizedProfit", "Net profit", true],
    ],
  },
  {
    title: "Debt",
    figures: [
      ["writtenOffDebtAmount", "Written off in this month"],
      ["outstandingCustomerDebts", "Customer debt at month end"],
      ["unrealizedProfitOnUnpaidBills", "Profit still in unpaid bills at month end"],
    ],
  },
];
// Not money, and by customer and not by bill, so not in the retail and
// wholesale table
const GOODS_GROUP = {
  title: "Goods received",
  hint: "Goods that customers gave instead of money. This is not money received.",
  figures: [["goodsReceivedValue", "Value of goods received"]],
};

const PAYOUT_FIGURES = [
  ["netRealizedProfit", "Net profit"],
  ["payouts", "Payouts"],
  ["netProfitAfterPayouts", "Net profit after payouts", true],
];

const CUSTOMER_COLUMNS = [
  ["totalSales", "Total income"],
  ["returnsAmount", "Returns"],
  ["totalMoneyReceived", "Net money received"],
  ["goodsReceivedValue", "Goods received"],
  ["costOfProductsSold", "Cost"],
  ["actualProfitFromPayments", "Profit already paid"],
  ["unrealizedProfitOnUnpaidBills", "Profit in unpaid bills"],
  ["outstandingDebt", "Debt at month end"],
  ["losses", "Loss from write-offs"],
  ["netRealizedProfit", "Net profit"],
];

const QUANTITY_COLUMNS = [
  ["quantitySold", "Sold"],
  ["quantityReturned", "Returned"],
  ["netQuantitySold", "Net sold"],
];
const PRODUCT_COLUMNS = [
  ["grossSales", "Income before discount"],
  ["discountAllocated", "Discounts"],
  ["returnsAmount", "Returns"],
  ["netSales", "Net income"],
  ["costOfProductsSold", "Cost"],
  ["grossProfit", "Profit on all sales"],
  ["realizedProfit", "Profit already paid"],
  ["unrealizedProfit", "Profit in unpaid bills"],
  ["writeOffLoss", "Loss from write-offs"],
  ["netProfit", "Net profit"],
];
const SERVICE_FIGURES = [
  ["grossSales", "Income before discount"],
  ["discountAllocated", "Discounts"],
  ["netSales", "Net income"],
  ["realizedProfit", "Profit already paid"],
  ["unrealizedProfit", "Profit in unpaid bills"],
  ["writeOffLoss", "Loss from write-offs"],
  ["netProfit", "Net profit", true],
];

const getNumberClass = (value, key) =>
  ["is-num", value < 0 && "is-minus", getToneClass(key, value)]
    .filter(Boolean)
    .join(" ");

function Figures({ source, figures, children }) {
  return (
    <dl className="monthly-figures">
      {figures.map(([key, label, isTotal]) => (
        <div
          key={key}
          className={`${isTotal ? "is-total" : ""} ${getToneClass(key, source[key])}`}
        >
          <dt>{label}</dt>
          <dd>{formatAmount(source[key])}</dd>
        </div>
      ))}
      {children}
    </dl>
  );
}

function ReportTable({ rows, getKey, firstColumns, quantities = [], amounts, empty }) {
  if (rows.length === 0) return <div className="customers-message">{empty}</div>;
  return (
    <div className="customers-table-scroll monthly-table">
      <table className="customers-table">
        <thead>
          <tr>
            {firstColumns.map(([label]) => (
              <th key={label}>{label}</th>
            ))}
            {[...quantities, ...amounts].map(([key, label]) => (
              <th key={key} className={getNumberClass(undefined, key)}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={getKey(row)}>
              {firstColumns.map(([label, getText]) => (
                <td key={label}>{getText(row) || "-"}</td>
              ))}
              {quantities.map(([key]) => (
                <td key={key} className="is-num">
                  {row[key]}
                </td>
              ))}
              {amounts.map(([key]) => (
                <td key={key} className={getNumberClass(row[key], key)}>
                  {formatAmount(row[key])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Everything the server returns about one month
function MonthDetails({ year, month, onBack }) {
  const [saleType, setSaleType] = useState("");
  const [customerId, setCustomerId] = useState("");
  const { loading, error, report, split, payouts, reload } = useMonthReport(
    year,
    month,
    saleType,
    customerId
  );
  const current = getCurrentMonth();
  const isCurrent = year === current.year && month === current.month;

  const renderReport = () => {
    const { summary, bySaleType, byCustomer, byProduct, jobsSummary, period } = report;
    return (
      <>
        <div className="monthly-groups">
          {[...FIGURE_GROUPS, GOODS_GROUP].map(({ title, hint, figures }) => (
            <section key={title} className="customers-panel" aria-label={title}>
              <h3>{title}</h3>
              {hint && <span className="customers-hint">{hint}</span>}
              <Figures source={summary} figures={figures} />
            </section>
          ))}
          <section className="customers-panel" aria-label="Payouts">
            <h3>Payouts</h3>
            <span className="customers-hint">
              Every payout made in this month is counted as a loss.
            </span>
            {payouts?.amounts ? (
              <Figures
                source={{ ...summary, ...payouts.amounts }}
                figures={PAYOUT_FIGURES}
              />
            ) : (
              <p className="customers-hint">
                Not available
                {payouts
                  ? `, because ${payouts.problem}`
                  : " when a sale type or a customer is chosen."}
              </p>
            )}
          </section>
          <section className="customers-panel" aria-label="Money received by method">
            <h3>Money received by method</h3>
            {split?.amounts ? (
              <Figures
                source={split.amounts}
                figures={METHOD_COLUMNS}
              />
            ) : (
              <p className="customers-hint">
                Not available
                {split
                  ? `, because ${split.problem}.`
                  : " when a sale type or a customer is chosen."}
              </p>
            )}
          </section>
        </div>

        <h3 className="customers-subtitle">Retail and Wholesale Bills</h3>
        <div className="customers-table-scroll monthly-table">
          <table className="customers-table">
            <thead>
              <tr>
                <th>Figure</th>
                <th className="is-num">Retail</th>
                <th className="is-num">Wholesale</th>
              </tr>
            </thead>
            <tbody>
              {FIGURE_GROUPS.flatMap(({ figures }) => figures).map(
                ([key, label, isTotal]) => (
                  <tr key={key} className={isTotal ? "is-name" : undefined}>
                    <td>{label}</td>
                    {["RETAIL", "WHOLESALE"].map((type) => (
                      <td
                        key={type}
                        className={getNumberClass(bySaleType[type][key], key)}
                      >
                        {formatAmount(bySaleType[type][key])}
                      </td>
                    ))}
                  </tr>
                )
              )}
            </tbody>
          </table>
        </div>

        <h3 className="customers-subtitle">Services</h3>
        <section className="customers-panel" aria-label="Services">
          <Figures source={jobsSummary} figures={SERVICE_FIGURES} />
        </section>

        <h3 className="customers-subtitle">By Customer ({byCustomer.length}) - highest net profit first</h3>
        <ReportTable
          rows={sortByProfit(byCustomer, "netRealizedProfit")}
          getKey={(row) => row.customerId ?? "walk-in"}
          firstColumns={[
            ["Customer", (row) => row.customerName],
            ["Telephone", (row) => row.telephone],
          ]}
          amounts={CUSTOMER_COLUMNS}
          empty="No customers in this month."
        />

        <h3 className="customers-subtitle">By Product ({byProduct.length}) - highest net profit first</h3>
        <ReportTable
          rows={sortByProfit(byProduct, "netProfit")}
          getKey={(row) => row.barCode}
          firstColumns={[
            ["Product", (row) => row.name],
            ["Barcode", (row) => row.barCode],
            ["Category", (row) => row.category],
            ["Brand", (row) => row.brand],
          ]}
          quantities={QUANTITY_COLUMNS}
          amounts={PRODUCT_COLUMNS}
          empty="No products in this month."
        />
        <MonthlyNotes showUtcNote={startsAtUtcMidnight(period)} />
      </>
    );
  };

  return (
    <div className="customers debts">
      <div className="customers-header">
        <h2 className="customers-title">
          {MONTH_NAMES[month - 1]} {year}
          {isCurrent && " so far"}
        </h2>
        <button
          type="button"
          className="customers-btn customers-btn--secondary"
          onClick={onBack}
        >
          Back to the year
        </button>
      </div>
      <div className="customers-filters">
        <label className="debts-filter">
          Sale type
          <select
            className="customers-input"
            value={saleType}
            onChange={(e) => setSaleType(e.target.value)}
          >
            <option value="">All types</option>
            <option value="RETAIL">Retail</option>
            <option value="WHOLESALE">Wholesale</option>
          </select>
        </label>
        <div className="debts-filter debts-filter--search">
          <label htmlFor="monthly-customer">Customer</label>
          <CustomerSelect
            id="monthly-customer"
            value={customerId}
            placeholder="All customers - type a name or telephone"
            onChange={(id) => setCustomerId(id)}
          />
        </div>
      </div>
      {error ? (
        <div className="customers-message customers-message--error" role="alert">
          <p>{error}</p>
          <button
            type="button"
            className="customers-btn customers-btn--secondary"
            onClick={reload}
          >
            Try again
          </button>
        </div>
      ) : loading ? (
        <div className="customers-message">Loading the report...</div>
      ) : (
        renderReport()
      )}
    </div>
  );
}

export default MonthDetails;
