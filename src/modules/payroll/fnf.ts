// Full-and-final settlement extras. Gratuity uses the Payment of Gratuity
// formula (15/26 of basic per year, five years minimum, ₹20 lakh cap).
export function completedYears(joinedOn: string, exitedOn: string): number {
  const months =
    (Number(exitedOn.slice(0, 4)) - Number(joinedOn.slice(0, 4))) * 12 + Number(exitedOn.slice(5, 7)) - Number(joinedOn.slice(5, 7)) -
    (Number(exitedOn.slice(8, 10)) < Number(joinedOn.slice(8, 10)) ? 1 : 0);
  // a final part-year of more than six months counts as a full year
  return Math.floor(months / 12) + (months % 12 > 6 ? 1 : 0);
}

export function gratuity(monthlyBasic: number, joinedOn: string, exitedOn: string): number {
  const years = completedYears(joinedOn, exitedOn);
  if (years < 5) return 0;
  return Math.min(2000000, Math.round((monthlyBasic * 15 * years) / 26));
}

export function leaveEncashment(monthlyBasic: number, days: number): number {
  return Math.round((monthlyBasic / 30) * Math.max(0, days));
}
