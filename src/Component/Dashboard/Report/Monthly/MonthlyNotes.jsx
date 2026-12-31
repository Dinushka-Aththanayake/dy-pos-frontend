/* eslint-disable react/prop-types -- this project does not use the prop-types library */

// The notes under both views of the monthly report
function MonthlyNotes({ showUtcNote, children }) {
  return (
    <ul className="customers-hint monthly-notes">
      <li>All amounts are in Rs.</li>
      <li>
        Total income is the bills made in the month, also the ones not paid yet.
        Money received is what was really collected in the month, also for older
        bills. Do not add them together.
      </li>
      <li>
        Profit already paid is the profit in the money customers have paid. Net
        profit is that, less the loss from write-offs. Salaries are not taken off.
      </li>
      <li>
        Net profit after payouts is the net profit less every payout of the month. A
        salary or an advance given as a payout is also taken off there.
      </li>
      <li>
        Extra money given back for goods received is not recorded by the server, so
        it is not in the money given back.
      </li>
      {children}
      {showUtcNote && (
        <li>
          Sales between 12:00 am and 5:30 am on the 1st are counted in the month
          before.
        </li>
      )}
    </ul>
  );
}

export default MonthlyNotes;
