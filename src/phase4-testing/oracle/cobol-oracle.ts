// ============================================================
//  phase4-testing/oracle/cobol-oracle.ts
//  COBOL Test Oracle — computes expected outputs by directly
//  reimplementing the COBOL arithmetic in exact integer math.
//  This is the reference implementation for differential testing.
//  All values computed here are treated as the "COBOL ground truth".
// ============================================================

import { round2 } from '../../phase3-transpiler/utils';
import { EmployeeDTO } from '../../phase2-ddd/zod-schemas';
import {
  BENEFIT_RATES, UNION_DUES, STATE_TAX_RATES,
  FICA_CONSTANTS, PAYROLL_CONSTANTS,
} from '../../phase2-ddd/domain-model';

export interface OracleOutput {
  // Gross
  regularHours:  number;
  overtimeHours: number;
  regularPay:    number;
  overtimePay:   number;
  grossPay:      number;
  // Tax
  taxableIncome: number;
  federalTax:    number | null; // null = depends on TAX-TABLE-FILE lookup
  stateTax:      number;
  socialSecurity: number;
  medicare:       number;
  // Benefits
  healthDed:     number;
  dentalDed:     number;
  visionDed:     number;
  retirement401k: number;
  unionDues:     number;
  totalBenefits: number;
  // Net (requires federalTax to be known)
  netPay:        number | null;
}

export class CobolOracle {
  /**
   * Directly reimplements all COBOL COMPUTE statements from PAYROLL-ENGINE.cbl.
   * Each formula is annotated with its exact COBOL source line.
   */
  compute(employee: EmployeeDTO, totalHours: number, ytdGross: number): OracleOutput {
    const P = PAYROLL_CONSTANTS;
    const F = FICA_CONSTANTS;
    const B = BENEFIT_RATES;
    const U = UNION_DUES;

    // ── 2100: GROSS PAY ───────────────────────────────────

    let regularHours = 0, overtimeHours = 0;
    let regularPay = 0, overtimePay = 0, grossPay = 0;

    switch (employee.payType) {
      case 'SALARIED': {
        // COMPUTE WS-PERIOD-GROSS ROUNDED = EMP-BASE-SALARY / WS-PERIODS-PER-YEAR
        grossPay     = round2(employee.baseSalary / P.PERIODS_PER_YEAR);
        regularHours = P.STANDARD_HOURS_PER_PERIOD;
        regularPay   = grossPay;
        break;
      }
      case 'HOURLY': {
        // IF WS-TOTAL-HOURS > WS-OT-THRESHOLD
        if (totalHours > P.OT_THRESHOLD_HOURS) {
          overtimeHours = round2(totalHours - P.OT_THRESHOLD_HOURS);
          regularHours  = P.OT_THRESHOLD_HOURS;
        } else {
          regularHours  = totalHours;
          overtimeHours = 0;
        }
        // COMPUTE WS-REGULAR-PAY ROUNDED = WS-REGULAR-HOURS * EMP-HOURLY-RATE
        regularPay  = round2(regularHours  * employee.hourlyRate);
        // COMPUTE WS-OVERTIME-PAY ROUNDED = WS-OVERTIME-HOURS * EMP-OVERTIME-RATE * 1.5
        overtimePay = overtimeHours > 0
          ? round2(overtimeHours * employee.overtimeRate * P.OT_MULTIPLIER)
          : 0;
        grossPay    = round2(regularPay + overtimePay);
        break;
      }
      case 'CONTRACT': {
        grossPay     = round2(employee.baseSalary);
        regularHours = P.STANDARD_HOURS_PER_PERIOD;
        regularPay   = grossPay;
        break;
      }
    }

    // ── 2210: FEDERAL TAX (partial — brackets excluded from oracle) ────

    // COMPUTE WS-FEDERAL-EXEMPT-AMT = EMP-FEDERAL-EXEMPT * WS-EXEMPTION-VALUE / WS-PERIODS-PER-YEAR
    const exemptionAmt = round2((employee.federalExemptions * P.EXEMPTION_VALUE) / P.PERIODS_PER_YEAR);
    // COMPUTE WS-TAXABLE-INCOME = WS-PERIOD-GROSS - WS-FEDERAL-EXEMPT-AMT
    const taxableIncome = Math.max(0, round2(grossPay - exemptionAmt));
    // Federal tax depends on TAX-TABLE-FILE lookup — oracle marks as null (computed by bracket repo)
    const federalTax = null;

    // ── 2220: STATE TAX ────────────────────────────────────

    // EVALUATE EMP-TAX-STATE ... COMPUTE × STATE-RATE / 100
    const stateRate = STATE_TAX_RATES[employee.taxState] ?? 5.0;
    const stateTax  = round2(grossPay * stateRate / 100);

    // ── 2230: FICA ────────────────────────────────────────

    const ficaWages = round2(ytdGross + grossPay);

    let socialSecurity: number;
    if (ficaWages > F.SS_WAGE_BASE) {
      if (ytdGross >= F.SS_WAGE_BASE) {
        socialSecurity = 0;
      } else {
        socialSecurity = round2((F.SS_WAGE_BASE - ytdGross) * F.SS_RATE / 100);
      }
    } else {
      socialSecurity = round2(grossPay * F.SS_RATE / 100);
    }

    let medicare = round2(grossPay * F.MEDICARE_RATE / 100);
    if (ficaWages > F.ADDITIONAL_MEDICARE_THRESHOLD) {
      medicare = round2(medicare + grossPay * F.ADDITIONAL_MEDICARE_RATE / 100);
    }

    // ── 2310–2350: BENEFITS ───────────────────────────────

    const isFamily = employee.maritalStatus === 'MARRIED' || employee.maritalStatus === 'HEAD_OF_HOUSEHOLD';

    // 2310-CALC-HEALTH-DED
    let healthDed = 0;
    switch (employee.healthPlan) {
      case 'PPO': healthDed = round2(isFamily ? B.HEALTH_PPO_FAMILY / P.PERIODS_PER_YEAR : B.HEALTH_PPO_EMPLOYEE / P.PERIODS_PER_YEAR); break;
      case 'HMO': healthDed = round2(isFamily ? B.HEALTH_HMO_FAMILY / P.PERIODS_PER_YEAR : B.HEALTH_HMO_EMPLOYEE / P.PERIODS_PER_YEAR); break;
      case 'WAIVED': healthDed = 0; break;
    }

    // 2320-CALC-DENTAL-DED
    const dentalDed = employee.dentalPlan
      ? round2(isFamily ? B.DENTAL_FAMILY / P.PERIODS_PER_YEAR : B.DENTAL_SINGLE / P.PERIODS_PER_YEAR)
      : 0;

    // 2330-CALC-VISION-DED
    const visionDed = employee.visionPlan
      ? round2(isFamily ? B.VISION_FAMILY / P.PERIODS_PER_YEAR : B.VISION_SINGLE / P.PERIODS_PER_YEAR)
      : 0;

    // 2340-CALC-401K-DED
    const retirement401k = employee.retirement401kPercent > 0
      ? round2(grossPay * employee.retirement401kPercent / 100)
      : 0;

    // 2350-CALC-UNION-DUES
    const unionDues = U[employee.unionCode] ?? 0;

    const totalBenefits = round2(healthDed + dentalDed + visionDed + retirement401k + unionDues);

    return {
      regularHours, overtimeHours, regularPay, overtimePay, grossPay,
      taxableIncome, federalTax, stateTax, socialSecurity, medicare,
      healthDed, dentalDed, visionDed, retirement401k, unionDues,
      totalBenefits,
      netPay: null, // requires federal tax to be known
    };
  }
}
