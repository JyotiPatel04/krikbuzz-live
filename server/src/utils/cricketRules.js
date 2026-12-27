export function isLegalDelivery(extrasType) {
  return extrasType !== "wide" && extrasType !== "no-ball";
}

export function deliveryTotal(runs, extrasType) {
  const extras = extrasType === "none" ? 0 : 1;
  return runs + extras;
}

export function formatOvers(legalBalls) {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

export function bucketForRuns(runs) {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}
