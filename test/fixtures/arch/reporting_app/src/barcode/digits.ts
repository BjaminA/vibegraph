/** The check digit of a twelve-digit code: odd places count once, even places three times. */
export function checkDigit(code: string): number {
  const sum = [...code].reduce((total, d, i) => total + Number(d) * (i % 2 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10;
}
