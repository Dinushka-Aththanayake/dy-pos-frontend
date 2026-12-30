/* eslint-disable react/prop-types -- this project does not use the prop-types library */
import { Autocomplete, createFilterOptions } from "@mui/material";
import LoadError from "../LoadError/LoadError";
import { useServerList } from "../../../paymentHelpers";

const MAX_MATCHES = 50;

const filterCustomers = createFilterOptions({ limit: MAX_MATCHES });
const getCustomerLabel = (customer) => `${customer.name} - ${customer.telephone}`;

// Search box for one saved customer. value: the customer id as text, or "".
// onChange gets the id as text and the customer.
function CustomerSelect({
  id,
  value,
  onChange,
  placeholder,
  activeOnly = false,
  disabled = false,
}) {
  const { data, loading, error, reload } = useServerList("/customers/search");
  const customers = (Array.isArray(data) ? data : []).filter(
    (customer) => !activeOnly || customer.isActive
  );

  return (
    <>
      <Autocomplete
        id={id}
        autoHighlight
        disabled={disabled}
        options={customers}
        loading={loading}
        filterOptions={filterCustomers}
        getOptionLabel={getCustomerLabel}
        getOptionKey={(customer) => customer.id}
        isOptionEqualToValue={(option, chosen) => option.id === chosen.id}
        value={customers.find((customer) => String(customer.id) === value) ?? null}
        onChange={(event, customer) =>
          onChange(customer ? String(customer.id) : "", customer)
        }
        renderInput={(params) => (
          <div ref={params.InputProps.ref}>
            <input
              {...params.inputProps}
              type="search"
              className="customers-input"
              placeholder={placeholder}
              onChange={(e) => {
                params.inputProps.onChange(e);
                // Clearing the box also clears the choice
                if (e.target.value === "") onChange("", null);
              }}
            />
          </div>
        )}
      />
      {error && (
        <LoadError message={`Customers not loaded: ${error}`} onRetry={reload} />
      )}
    </>
  );
}

export default CustomerSelect;
