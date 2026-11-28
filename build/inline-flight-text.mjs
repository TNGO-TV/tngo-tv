// The input is already a script-safe JSON string literal produced by vinext.
// Flight text is predominantly JSON: single-quoting the outer JS literal avoids escaping its double quotes.
export function inlineFlightText(literal) {
  return "'" + literal.slice(1, -1).replaceAll('\\"', '"').replaceAll("'", "\\'") + "'";
}
