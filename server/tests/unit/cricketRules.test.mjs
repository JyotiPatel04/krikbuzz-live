import { describe, it, expect } from "vitest";
import { isLegalDelivery, formatOvers, bucketForRuns } from "../../src/utils/cricketRules.js";

describe("Cricket rules", () => {
  it("does not count wides or no-balls as legal deliveries", () => {
    expect(isLegalDelivery("wide")).toBe(false);
    expect(isLegalDelivery("no-ball")).toBe(false);
  });
  it("counts byes and leg-byes as legal deliveries", () => {
    expect(isLegalDelivery("bye")).toBe(true);
    expect(isLegalDelivery("leg-bye")).toBe(true);
  });
  it("formats overs from legal balls", () => {
    expect(formatOvers(0)).toBe("0.0");
    expect(formatOvers(7)).toBe("1.1");
  });
  it("maps runs to prediction buckets", () => {
    expect(bucketForRuns(5)).toBe("0-5");
    expect(bucketForRuns(10)).toBe("6-10");
    expect(bucketForRuns(11)).toBe("11+");
  });
});
