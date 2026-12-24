/** Format a numeric value for display without changing its stored/computed value. */
export function formatDisplayNumber(value: number): string {
  if (value === Infinity) return '∞';
  if (value === -Infinity) return '−∞';
  if (Number.isNaN(value)) return 'NaN';
  const rounded = Number(value.toFixed(4));
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

/** Format labels that are numeric while leaving other user and algorithm text untouched. */
export function formatDisplayText(value: string): string {
  if (!/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) return value;
  return formatDisplayNumber(Number(value));
}
