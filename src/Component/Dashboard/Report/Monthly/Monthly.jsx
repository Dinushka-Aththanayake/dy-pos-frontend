import { useSearchParams } from "react-router-dom";
import "../../Customers/Customers.css";
import "../../Debts/Debts.css";
import "./Monthly.css";
import MonthDetails from "./MonthDetails";
import MonthlyNotes from "./MonthlyNotes";
import {
  FIRST_YEAR,
  METHOD_COLUMNS,
  MONTH_NAMES,
  formatAmount,
  getCurrentMonth,
  getToneClass,
  startsAtUtcMidnight,
  sumAmounts,
  useYearReport,
} from "../../../../reportHelpers";

// isBalance: the amount at the end of the month, so it is never added up
const SALES_COLUMNS = [
  { key: "jobsSales", label: "Service income" },
  { key: "itemsSales", label: "Product income" },
  { key: "totalDiscounts", label: "Discounts" },
  { key: "returnsAmount", label: "Returns" },
  { key: "totalSales", label: "Total income" },
];
const MONEY_COLUMNS = [
  { key: "grossMoneyReceived", label: "Money received" },
  ...METHOD_COLUMNS.map(([method, label]) => ({ method, label })),
  { key: "cashRefunds", label: "Given back for returns" },
  { key: "totalMoneyReceived", label: "Net money received" },
];
const OTHER_COLUMNS = [
  { key: "outstandingCustomerDebts", label: "Debt at month end", isBalance: true },
  { key: "writtenOffDebtAmount", label: "Written off" },
  { key: "netRealizedProfit", label: "Net profit" },
  { key: "payouts", label: "Payouts", isPayout: true },
  { key: "netProfitAfterPayouts", label: "Net profit after payouts", isPayout: true },
];
const GROUPS = [
  ["Sales, also not yet paid", SALES_COLUMNS],
  ["Money collected", MONEY_COLUMNS],
  ["Debt and profit", OTHER_COLUMNS],
];
const COLUMNS = GROUPS.flatMap(([, columns]) =>
  columns.map((column, index) => ({ ...column, isStart: index === 0 }))
);

const getCellClass = (column, value) =>
  [
    "is-num",
    column.isStart && "is-start",
    /^(totalSales|totalMoneyReceived|netRealizedProfit|netProfitAfterPayouts)$/.test(column.key) && "is-name",
    value < 0 && "is-minus",
    getToneClass(column.key, value),
  ]
    .filter(Boolean)
    .join(" ");

// undefined means not available
const getValue = (column, { report, split, payouts }) => {
  if (column.method) return split?.amounts?.[column.method];
  if (column.isPayout) return payouts?.amounts?.[column.key];
  return report.summary[column.key];
};

// One row per month of a year. A month opens with all its details.
function Monthly() {
  const [params, setParams] = useSearchParams();
  const current = getCurrentMonth();
  const year = Number(params.get("year")) || current.year;
  const openMonth = Number(params.get("month")) || null;
  // Kept while a month is open, so Back does not load the year again
  const { months, reload, retryMonth } = useYearReport(year);

  const show = (next) => setParams(next, { replace: true });

  if (openMonth) {
    return (
      <MonthDetails
        key={`${year}-${openMonth}`}
        year={year}
        month={openMonth}
        onBack={() => show({ year })}
      />
    );
  }

  const shownMonths = Object.keys(months)
    .map(Number)
    .sort((a, b) => b - a);
  const loaded = shownMonths.map((month) => months[month]).filter((m) => m.report);
  const isLoading = shownMonths.some((month) => months[month].loading);
  const failedCount = shownMonths.filter((month) => months[month].error).length;
  const splitProblems = shownMonths.filter((month) => months[month].split?.problem);
  const payoutProblems = shownMonths.filter((month) => months[month].payouts?.problem);

  const renderTotal = (column) => {
    const values = loaded.map((month) => getValue(column, month));
    const total = values.includes(undefined) ? undefined : sumAmounts(values);
    let text = total === undefined ? "Not available" : formatAmount(total);
    if (column.isBalance) text = "-";
    return (
      <td key={column.label} className={getCellClass(column, total)}>
        {text}
      </td>
    );
  };

  let totalLabel = "Total";
  if (isLoading) totalLabel = "Total so far, still loading";
  else if (failedCount > 0) totalLabel = `Not complete, ${failedCount} month(s) missing`;

  return (
    <div className="customers debts">
      <div className="customers-header">
        <h2 className="customers-title">Monthly Report</h2>
      </div>
      <div className="customers-filters monthly-filters">
        <label className="debts-filter">
          Year
          <select
            className="customers-input"
            value={year}
            onChange={(e) => show({ year: e.target.value })}
          >
            {Array.from(
              { length: current.year - FIRST_YEAR + 1 },
              (_, index) => current.year - index
            ).map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="customers-btn customers-btn--secondary"
          onClick={reload}
        >
          Refresh
        </button>
      </div>

      <div className="customers-table-scroll monthly-table">
        <table className="customers-table">
          <thead>
            <tr>
              <th aria-label="Month" />
              {GROUPS.map(([label, columns]) => (
                <th key={label} colSpan={columns.length} className="is-group is-start">
                  {label}
                </th>
              ))}
            </tr>
            <tr>
              <th>Month</th>
              {COLUMNS.map((column) => (
                <th key={column.label} className={getCellClass(column)}>
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shownMonths.map((month) => {
              const data = months[month];
              const name = MONTH_NAMES[month - 1];
              const isCurrent = year === current.year && month === current.month;
              return (
                <tr key={month}>
                  <td className="is-nowrap">
                    <button
                      type="button"
                      className="debts-link"
                      onClick={() => show({ year, month })}
                    >
                      {name}
                    </button>
                    {isCurrent && " so far"}
                  </td>
                  {data.report ? (
                    COLUMNS.map((column) => {
                      const value = getValue(column, data);
                      return (
                        <td key={column.label} className={getCellClass(column, value)}>
                          {value === undefined ? "Not available" : formatAmount(value)}
                        </td>
                      );
                    })
                  ) : (
                    <td colSpan={COLUMNS.length} className="is-start">
                      {data.loading ? (
                        "Loading..."
                      ) : (
                        <span role="alert" className="is-overdue">
                          Not loaded: {data.error}{" "}
                          <button
                            type="button"
                            className="customers-btn customers-btn--secondary customers-btn--sm"
                            aria-label={`Retry ${name}`}
                            onClick={() => retryMonth(month)}
                          >
                            Retry
                          </button>
                        </span>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
          {loaded.length > 0 && (
            <tfoot>
              <tr>
                <td>{totalLabel}</td>
                {COLUMNS.map(renderTotal)}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <MonthlyNotes showUtcNote={loaded.some((m) => startsAtUtcMidnight(m.report.period))}>
        <li>
          Debt at month end is a balance, not an amount per month, so it has no
          total.
        </li>
        {splitProblems.map((month) => (
          <li key={month}>
            {MONTH_NAMES[month - 1]}: cash, cheque, card, bank transfer and other are
            not available, because {months[month].split.problem}.
          </li>
        ))}
        {payoutProblems.map((month) => (
          <li key={`payouts-${month}`}>
            {MONTH_NAMES[month - 1]}: payouts and net profit after payouts are not
            available, because {months[month].payouts.problem}
          </li>
        ))}
      </MonthlyNotes>
    </div>
  );
}

export default Monthly;
