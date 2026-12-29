// bookingErrors.js - Clear error texts for job cards and appointments

// The database keeps 10 characters. The server does not explain this itself,
// it only answers "Internal server error".
const MAX_NUM_PLATE = 10;

// Problems both screens can find before anything is sent.
// picker: the result of useCustomerPicker
export const findBookingProblems = ({ problem, numPlate }) => {
  const problems = problem ? [problem] : [];
  if (numPlate.length > MAX_NUM_PLATE) {
    problems.push(
      `Vehicle Number can have ${MAX_NUM_PLATE} characters at most. ` +
        `This one has ${numPlate.length}.`
    );
  }
  return problems;
};

// The server's own reason. The phone number is changed on another screen.
export const explainBookingError = (error, { telephone }) =>
  error.message.replace(
    /^Mobile Number is not.*/m,
    (reason) =>
      reason.replace("Mobile Number", () => `Mobile Number "${telephone}"`) +
      " Correct this customer's phone number on the Customers page."
  );
