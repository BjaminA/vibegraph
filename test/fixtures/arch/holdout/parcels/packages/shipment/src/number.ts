const WEIGHTS = [8, 6, 4, 2, 3, 5, 9, 7];

/** Two letters, eight digits and a check digit, as printed on the label. */
export function isTrackingNumber(text: string): boolean {
  const match = /^[A-Z]{2}(\d{8})(\d)$/.exec(text);
  if (!match) return false;
  const sum = [...match[1]].reduce((total, digit, i) => total + Number(digit) * WEIGHTS[i], 0);
  const check = 11 - (sum % 11);
  return Number(match[2]) === (check === 10 ? 0 : check === 11 ? 5 : check);
}
