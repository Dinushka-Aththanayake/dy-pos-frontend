// Shows why something could not be loaded, with a button to load it again.
// An empty list alone would look as if there is no data.
function LoadError({ message, onRetry }) {
  return (
    <span role="alert" style={{ color: "#b3261e" }}>
      {message}{" "}
      <button type="button" onClick={() => onRetry()}>
        Try again
      </button>
    </span>
  );
}

export default LoadError;
