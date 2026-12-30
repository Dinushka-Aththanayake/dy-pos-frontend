import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Autocomplete, Dialog, createFilterOptions } from "@mui/material";
import "../../Customers/Customers.css";
import "../../Debts/Debts.css";
import "./NewGoodsReceived.css";
import CustomerSelect from "../../CustomerSelect/CustomerSelect";
import LoadError from "../../LoadError/LoadError";
import { CheckStep, ConfirmStep } from "../../SaveSteps/SaveSteps";
import { formatMoney, parseMoney } from "../../../../posApi";
import {
  BILL_STATUS_LABELS,
  fromCents,
  getDayAfter,
  toCents,
  toSriLankaDay,
} from "../../../../billHelpers";
import {
  formatSriLankaTime,
  loadCustomerSummary,
  useServerList,
} from "../../../../paymentHelpers";
import {
  getLastId,
  ignoreHeldEnter,
  loadCheckedList,
  useSafeSave,
} from "../../../../safeSave";
import {
  buildGoodsBody,
  findChosenBillsProblem,
  findGoodsRowProblem,
  findReceivedDayProblem,
  getDebtMark,
  getUnpaidBills,
  readGoodsRow,
} from "../../../../goodsHelpers";

const MAX_MATCHES = 50;
const filterProducts = createFilterOptions({ limit: MAX_MATCHES });
const getProductLabel = (product) =>
  `${product.barCode} - ${product.name} - ${product.brand}`;

const formatCents = (cents) => formatMoney(fromCents(cents));

const loadReceipts = (customerId) =>
  loadCheckedList(`/goodsReceipts/search?customerId=${customerId}`);

const listItems = (items) =>
  items.map((item) => `${item.name} x ${item.quantity}`).join(", ");

// Goods from a customer instead of money. The server also adds the stock, so
// nothing is sent to the Inventory from here.
function NewGoodsReceived() {
  const navigate = useNavigate();
  const [customerId, setCustomerId] = useState("");
  const [customer, setCustomer] = useState(null);
  const [customerError, setCustomerError] = useState("");
  const [day, setDay] = useState("");
  const [notes, setNotes] = useState("");
  const [rows, setRows] = useState([]);
  const nextKeyRef = useRef(1);
  const [productText, setProductText] = useState("");
  const products = useServerList("/products/search");
  const productList = useMemo(
    () => (Array.isArray(products.data) ? products.data : []),
    [products.data]
  );
  const [chooseBills, setChooseBills] = useState(false);
  // The typed amount of every ticked bill, by bill number
  const [picks, setPicks] = useState({});
  // A late reply of the customer chosen before must not replace this one
  const wantedIdRef = useRef("");

  const loadCustomer = useCallback(async (id) => {
    wantedIdRef.current = id;
    setCustomerError("");
    if (!id) {
      setCustomer(null);
      return;
    }
    try {
      const summary = await loadCustomerSummary(id);
      if (wantedIdRef.current !== id) return;
      setCustomer(summary);
      // A bill that was paid meanwhile cannot stay chosen
      const openIds = getUnpaidBills(summary).map((bill) => String(bill.id));
      setPicks((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([billId]) => openIds.includes(billId))
        )
      );
    } catch (err) {
      if (wantedIdRef.current !== id) return;
      setCustomer(null);
      setCustomerError(err.message);
    }
  }, []);

  useEffect(() => {
    setCustomer(null);
    setPicks({});
    loadCustomer(customerId);
  }, [customerId, loadCustomer]);

  /* Amounts ---------------------------------------------------------- */

  const goods = rows.map(readGoodsRow);
  const goodsCents = goods.reduce((sum, row) => sum + row.totalCents, 0);
  const debtCents = toCents(customer?.outstandingDebt);
  const unpaidBills = getUnpaidBills(customer);
  const chosenBills = chooseBills
    ? unpaidBills
        .filter((bill) => bill.id in picks)
        .map((bill) => ({
          billId: bill.id,
          cents: toCents(parseMoney(picks[bill.id])),
          maxCents: toCents(bill.remainingAmount),
        }))
    : null;
  const offDebtCents = chosenBills
    ? chosenBills.reduce((sum, bill) => sum + bill.cents, 0)
    : Math.min(goodsCents, debtCents);
  // Only an estimate. The real amount comes from the server after saving.
  const extraCents = Math.max(0, goodsCents - offDebtCents);
  const otherDebtCents = debtCents - offDebtCents;

  const saver = useSafeSave({
    keyName: "goodsReceipt",
    path: "/goodsReceipts/create",
    name: "goods received record",
    prepare: async () => {
      const [latest, known] = await Promise.all([
        loadCustomerSummary(customerId),
        loadReceipts(customerId),
      ]);
      if (getDebtMark(latest) !== getDebtMark(customer)) {
        return {
          problem:
            "The debt of this customer changed a moment ago. Please check the " +
            "amounts and try again.",
        };
      }
      return {
        body: buildGoodsBody({
          customerId: customer.id,
          day,
          notes,
          rows: goods,
          bills: chosenBills,
        }),
        note: {
          customerId: customer.id,
          lastId: getLastId(known),
          text: `${customer.name}: ${listItems(goods)}, ${formatCents(goodsCents)}.`,
        },
      };
    },
    findSaved: async (note) =>
      (await loadReceipts(note.customerId)).filter(
        (receipt) => receipt.id > note.lastId
      ),
    reload: () => loadCustomer(customerId),
  });
  const { stage, error, busy, setError } = saver;

  const findProblem = () => {
    if (!customer) return customerError || "Choose a customer.";
    if (goods.length === 0) return "Add at least one product.";
    for (const row of goods) {
      const problem = findGoodsRowProblem(row);
      if (problem) return problem;
    }
    return (
      findReceivedDayProblem(day) || findChosenBillsProblem(chosenBills, goodsCents)
    );
  };

  const handleContinue = (e) => {
    e.preventDefault();
    const problem = findProblem();
    setError(problem);
    if (!problem) saver.showConfirm();
  };

  const handleClose = () => {
    if (busy) return;
    if (stage === "confirm") saver.showForm();
    else navigate("/goods-received");
  };

  const addProduct = (product) => {
    setProductText("");
    setError("");
    setRows((current) => [
      ...current,
      {
        key: nextKeyRef.current++,
        barCode: Number(product.barCode),
        name: product.name,
        quantity: "",
        unitValue: "",
        sellPrice: "",
        wholesaleSellPrice: "",
      },
    ]);
  };

  const changeRow = (key, field, value) => {
    setError("");
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, [field]: value } : row))
    );
  };

  const renderInput = (row, field, label, extra = {}) => (
    <input
      type="text"
      inputMode={field === "quantity" ? "numeric" : "decimal"}
      className={`customers-input ${field === "quantity" ? "goods-quantity" : ""}`}
      aria-label={`${label} of ${row.name}`}
      value={row[field]}
      onChange={(e) => changeRow(row.key, field, e.target.value)}
      {...extra}
    />
  );

  const renderBills = () => (
    <div className="customers-table-scroll goods-table">
      <table className="customers-table">
        <thead>
          <tr>
            {chooseBills && <th aria-label="Choose this bill" />}
            <th>Bill No</th>
            <th>Date</th>
            <th>Due Date</th>
            <th className="is-num">Remaining</th>
            {chooseBills && <th className="is-num">Take Off</th>}
          </tr>
        </thead>
        <tbody>
          {unpaidBills.map((bill) => (
            <tr key={bill.id}>
              {chooseBills && (
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Choose bill ${bill.id}`}
                    checked={bill.id in picks}
                    onChange={(e) => {
                      const { checked } = e.target;
                      setError("");
                      setPicks((current) => {
                        const next = { ...current };
                        if (checked) next[bill.id] = "";
                        else delete next[bill.id];
                        return next;
                      });
                    }}
                  />
                </td>
              )}
              <td>{bill.id}</td>
              <td>{toSriLankaDay(bill.finalized || bill.created)}</td>
              <td className={bill.isOverdue ? "is-overdue" : undefined}>
                {bill.dueDate ? toSriLankaDay(bill.dueDate) : "-"}
              </td>
              <td className="is-num">{formatMoney(bill.remainingAmount)}</td>
              {chooseBills && (
                <td className="is-num">
                  {bill.id in picks && (
                    <input
                      type="text"
                      inputMode="decimal"
                      className="customers-input"
                      aria-label={`Amount for bill ${bill.id}`}
                      value={picks[bill.id]}
                      onChange={(e) => {
                        const { value } = e.target;
                        setError("");
                        setPicks((current) => ({ ...current, [bill.id]: value }));
                      }}
                    />
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const renderConfirm = () => (
    <ConfirmStep
      saver={saver}
      title="Check these goods"
      saveText="Save goods received"
      warning="Saved goods cannot be changed or cancelled in this app. The stock is added when you save."
    >
      <div className="checkout-row">
        <span>Customer</span>
        <strong>{customer.name}</strong>
      </div>
      {day && day !== getDayAfter(0) && (
        <div className="checkout-row checkout-row--unpaid">
          <span>Older date</span>
          <strong>{day}</strong>
        </div>
      )}
      <div className="payment-bills">
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th className="is-num">Quantity</th>
              <th className="is-num">Unit value</th>
              <th className="is-num">Total</th>
            </tr>
          </thead>
          <tbody>
            {goods.map((row) => (
              <tr key={row.key}>
                <td>{row.name}</td>
                <td className="is-num">{row.quantity}</td>
                <td className="is-num">{formatMoney(row.unitValue)}</td>
                <td className="is-num">{formatCents(row.totalCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="checkout-row checkout-row--total">
        <span>Goods value</span>
        <strong>{formatCents(goodsCents)}</strong>
      </div>
      <div className="checkout-row">
        <span>
          Taken off the debt (estimated),{" "}
          {chosenBills
            ? `bill ${chosenBills.map((bill) => bill.billId).join(", ")}`
            : "oldest bills first"}
        </span>
        <strong>{formatCents(offDebtCents)}</strong>
      </div>
      {extraCents > 0 && (
        <div className="checkout-row checkout-row--unpaid">
          <span>Money to give back to the customer (estimated)</span>
          <strong>{formatCents(extraCents)}</strong>
        </div>
      )}
    </ConfirmStep>
  );

  const renderCheck = () => (
    <CheckStep
      saver={saver}
      name="goods received record"
      sentText={saver.getNote()?.text}
      renderRecord={(receipt) =>
        `${formatSriLankaTime(receipt.receivedDate)}: ` +
        `${listItems(
          (receipt.items ?? []).map((item) => ({
            name: item.product?.name,
            quantity: item.quantity,
          }))
        )}, ${formatMoney(receipt.totalValue)}, ` +
        `by ${receipt.receivedBy?.firstName || "-"}`
      }
      toResult={(receipt) => ({
        goodsReceipt: receipt,
        allocations: receipt.allocations ?? [],
        unallocatedCreditAdded: receipt.unallocatedCreditAmount,
      })}
      onClose={handleClose}
    />
  );

  // Only amounts from the server's reply
  const renderDone = () => {
    const { goodsReceipt, allocations, unallocatedCreditAdded, customerSummary } =
      saver.result;
    const extra = Number(unallocatedCreditAdded);
    return (
      <div className="billing checkout">
        <h2 className="checkout-title" id="save-title">
          Goods received saved
        </h2>
        <div className="checkout-row">
          <span>Customer</span>
          <strong>{goodsReceipt.customer?.name}</strong>
        </div>
        <div className="checkout-row">
          <span>Goods value (stock added)</span>
          <strong>{formatMoney(goodsReceipt.totalValue)}</strong>
        </div>
        {allocations.length > 0 && (
          <div className="payment-bills">
            <table>
              <thead>
                <tr>
                  <th>Bill</th>
                  <th className="is-num">Taken off</th>
                  <th className="is-num">Remaining</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {allocations.map((allocation) => (
                  <tr key={allocation.id}>
                    <td>{allocation.billId}</td>
                    <td className="is-num">{formatMoney(allocation.amount)}</td>
                    <td className="is-num">
                      {formatMoney(allocation.billRemainingAmount)}
                    </td>
                    <td>
                      {BILL_STATUS_LABELS[allocation.billPaymentStatus] ||
                        allocation.billPaymentStatus}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {customerSummary && (
          <div className="checkout-row">
            <span>Debt now</span>
            <strong>{formatMoney(customerSummary.outstandingDebt)}</strong>
          </div>
        )}
        <div className="checkout-row checkout-row--total">
          <span>
            {extra > 0
              ? "Give this money back to the customer"
              : "No money to give back"}
          </span>
          <strong>{formatMoney(extra)}</strong>
        </div>
        <div className="checkout-actions">
          <button
            type="button"
            className="billing-btn billing-btn--primary"
            autoFocus
            onClick={handleClose}
          >
            Done
          </button>
        </div>
      </div>
    );
  };

  const steps = {
    confirm: renderConfirm,
    unknown: renderCheck,
    found: renderCheck,
    done: renderDone,
  };

  return (
    <div className="customers debts">
      <div className="customers-header">
        <h2 className="customers-title">New Goods Received</h2>
      </div>
      <form onSubmit={handleContinue} onKeyDown={ignoreHeldEnter} noValidate>
        <section className="customers-panel" aria-label="Customer">
          <div className="goods-form-top">
            <div className="customers-field">
              <label htmlFor="goods-from">Customer</label>
              <CustomerSelect
                id="goods-from"
                activeOnly
                value={customerId}
                placeholder="Type a name or telephone"
                onChange={(id) => {
                  setCustomerId(id);
                  setError("");
                }}
              />
            </div>
            <div className="customers-field">
              <label htmlFor="goods-day">Date</label>
              <input
                id="goods-day"
                type="date"
                className="customers-input"
                max={getDayAfter(0)}
                value={day || getDayAfter(0)}
                onChange={(e) => {
                  setDay(e.target.value);
                  setError("");
                }}
              />
            </div>
            <div className="customers-field">
              <label htmlFor="goods-notes">Notes (optional)</label>
              <input
                id="goods-notes"
                type="text"
                className="customers-input"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>
          <div className="goods-section">
            {customerError && (
              <LoadError
                message={`Customer not loaded: ${customerError}`}
                onRetry={() => loadCustomer(customerId)}
              />
            )}
            {customer && (
              <p>
                Debt: <strong>{formatMoney(customer.outstandingDebt)}</strong> on{" "}
                {customer.unpaidBillCount} unpaid bill(s)
              </p>
            )}
            {/* The server still checks this type; see contract section 8.1 */}
            {customer && customer.type !== "WHOLESALE" && (
              <p className="goods-extra">
                The server only takes goods from customers saved with the type
                Wholesale, so it will refuse this one. Change the type first:
                Customers, View, Edit.
              </p>
            )}
          </div>
        </section>

        <section className="customers-panel" aria-label="Products">
          <div className="customers-field">
            <label htmlFor="goods-product">Add a product</label>
            <Autocomplete
              id="goods-product"
              autoHighlight
              blurOnSelect={false}
              options={productList}
              loading={products.loading}
              filterOptions={filterProducts}
              getOptionLabel={getProductLabel}
              getOptionKey={(product) => product.barCode}
              value={null}
              inputValue={productText}
              onInputChange={(event, value, reason) => {
                if (reason === "input") setProductText(value);
              }}
              onChange={(event, product) => {
                if (product) addProduct(product);
              }}
              renderInput={(params) => (
                <div ref={params.InputProps.ref}>
                  <input
                    {...params.inputProps}
                    type="search"
                    className="customers-input"
                    placeholder="Barcode, name or brand. A new product must first be added on the Products page."
                  />
                </div>
              )}
            />
            {products.error && (
              <LoadError
                message={`Products not loaded: ${products.error}`}
                onRetry={products.reload}
              />
            )}
          </div>
          {goods.length > 0 && (
            <div className="goods-section">
              <div className="customers-table-scroll goods-table">
                <table className="customers-table">
                  <thead>
                    <tr>
                      <th>Barcode</th>
                      <th>Product</th>
                      <th>Quantity</th>
                      <th>Unit Value (Rs.)</th>
                      <th>Sell Price (Rs.)</th>
                      <th>Wholesale Price (Rs.)</th>
                      <th className="is-num">Total</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, index) => (
                      <tr key={row.key}>
                        <td>{row.barCode}</td>
                        <td className="is-name">{row.name}</td>
                        <td>{renderInput(row, "quantity", "Quantity")}</td>
                        <td>{renderInput(row, "unitValue", "Unit value")}</td>
                        <td>{renderInput(row, "sellPrice", "Sell price")}</td>
                        <td>
                          {renderInput(row, "wholesaleSellPrice", "Wholesale price", {
                            placeholder: "Optional",
                          })}
                        </td>
                        <td className="is-num is-name">
                          {formatCents(goods[index].totalCents)}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="customers-btn customers-btn--danger customers-btn--sm"
                            aria-label={`Remove ${row.name}`}
                            onClick={() =>
                              setRows((current) =>
                                current.filter((other) => other.key !== row.key)
                              )
                            }
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        {unpaidBills.length > 0 && (
          <section className="customers-panel" aria-label="Bills">
            <div className="goods-modes" role="radiogroup" aria-label="Bills to reduce">
              {[
                [false, "Oldest bills first"],
                [true, "Choose bills"],
              ].map(([value, text]) => (
                <label key={text} className="debts-check">
                  <input
                    type="radio"
                    name="goods-mode"
                    checked={chooseBills === value}
                    onChange={() => {
                      setChooseBills(value);
                      setError("");
                    }}
                  />
                  {text}
                </label>
              ))}
            </div>
            <div className="goods-section">{renderBills()}</div>
          </section>
        )}

        <section className="customers-panel" aria-label="Totals">
          <dl className="customers-facts customers-facts--money">
            <div>
              <dt>Goods Value</dt>
              <dd>{formatCents(goodsCents)}</dd>
            </div>
            <div>
              <dt>Customer Debt</dt>
              <dd>{customer ? formatCents(debtCents) : "-"}</dd>
            </div>
            <div>
              <dt>Off the Debt (estimated)</dt>
              <dd>{customer ? formatCents(offDebtCents) : "-"}</dd>
            </div>
            <div>
              <dt>Money to Give Back (estimated)</dt>
              <dd>{customer ? formatCents(extraCents) : "-"}</dd>
            </div>
          </dl>
          <div className="goods-section">
            {customer && extraCents > 0 && (
              <p className="goods-extra" role="status">
                The goods are worth {formatCents(extraCents)} more than the debt
                they reduce. This money is given back to the customer after saving.
                {otherDebtCents > 0 &&
                  ` The customer still owes ${formatCents(otherDebtCents)} on other bills.`}
              </p>
            )}
            <p className="customers-hint">
              This is not a cash payment. The stock is added to the Inventory by
              itself, so do not add it there again.
            </p>
          </div>
        </section>

        {error && stage === "form" && (
          <p className="customers-save-error" role="alert">
            {error}
          </p>
        )}
        <div className="customers-form-actions">
          <button
            type="button"
            className="customers-btn customers-btn--secondary"
            onClick={() => navigate("/goods-received")}
          >
            Cancel
          </button>
          <button type="submit" className="customers-btn customers-btn--primary">
            Continue
          </button>
        </div>
      </form>

      {stage !== "form" && (
        <Dialog
          open
          fullWidth
          maxWidth="sm"
          aria-labelledby="save-title"
          onClose={(event, reason) => {
            if (reason !== "backdropClick") handleClose();
          }}
        >
          {steps[stage]()}
        </Dialog>
      )}
    </div>
  );
}

export default NewGoodsReceived;
