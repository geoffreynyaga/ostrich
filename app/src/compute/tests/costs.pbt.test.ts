import * as fc from "fast-check";

import { CostCalculationError, calculateCosts } from "../costAnalysis";
import { WORKBOOK_COST_INPUTS as BASE } from "./costAnalysisFixture";

const projects = fc.record({
  quantity: fc.integer({ min: 1, max: 2000 }),
  compositePercent: fc.integer({ min: 0, max: 100 }),
  crewRate: fc.integer({ min: 0, max: 120 }),
  flightHours: fc.integer({ min: 50, max: 2000 }),
  interestPercent: fc.integer({ min: 0, max: 20 }),
  years: fc.integer({ min: 1, max: 30 }),
  principal: fc.integer({ min: 0, max: 2_000_000 }),
});
type Project = typeof projects extends fc.Arbitrary<infer T> ? T : never;

const cost = (p: Project, selling_prices = [1_000_000]) =>
  calculateCosts({
    ...BASE,
    development: {
      ...BASE.development,
      production_quantity: p.quantity,
      composite_fraction: p.compositePercent / 100,
      engineering_rate: 90,
      tooling_rate: 60,
      manufacturing_rate: 50,
    },
    operating: {
      ...BASE.operating,
      crew_rate: p.crewRate,
      flight_hours_per_year: p.flightHours,
    },
    financing: {
      loan_term_years: p.years,
      annual_interest_percent: p.interestPercent,
      loan_principal: p.principal,
    },
    selling_prices,
  });

test("the minimum price recovers every cost, the loan is repaid and flying hours carry the yearly bill", () => {
  fc.assert(
    fc.property(projects, (p) => {
      const { development, break_even, financing, operating } = cost(p);
      const price = development.breakdown.minimum_selling_price;
      expect(
        (break_even.variable_cost + break_even.fixed_cost / p.quantity) / price
      ).toBeCloseTo(1, 9);
      const [atCost, atLoss] = cost(p, [
        price,
        break_even.variable_cost * 0.99,
      ]).break_even.scenarios;
      expect(atCost.units! / p.quantity).toBeCloseTo(1, 6);
      expect(atLoss).toMatchObject({ feasible: false, units: null });

      let owed = p.principal;
      for (let month = 0; month < 12 * p.years; month += 1)
        owed = owed * (1 + p.interestPercent / 1200) - financing.monthly_payment;
      expect(owed / (p.principal || 1)).toBeCloseTo(0, 6);
      expect(financing.annual_payment).toBeCloseTo(
        12 * financing.monthly_payment,
        6
      );

      expect(operating.crew).toBe(
        p.crewRate * BASE.aircraft.pilot_count * p.flightHours
      );
      expect(operating.cost_per_flight_hour * p.flightHours).toBeCloseTo(
        operating.total_per_year,
        5
      );
      expect(() => cost({ ...p, flightHours: 0 })).toThrow(CostCalculationError);
    }),
    { numRuns: 200 }
  );
});
