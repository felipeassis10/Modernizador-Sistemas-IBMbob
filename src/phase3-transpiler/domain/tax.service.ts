// ============================================================
//  phase3-transpiler/domain/tax.service.ts
//  Domain Service: TaxCalculation Bounded Context
//  Transpiled from: 2200/2210/2211/2220/2230
// ============================================================

import { round2 } from '../utils';
import {
  EmployeeDTO, TaxBracketDTO, TaxResultDTO,
} from '../../phase2-ddd/zod-schemas';
import {
  FICA_CONSTANTS, PAYROLL_CONSTANTS, STATE_TAX_RATES,
} from '../../phase2-ddd/domain-model';
import { ITaxBracketRepository } from '../ports';

export class TaxService {
  constructor(private readonly taxBracketRepo: ITaxBracketRepository) {}

  async calculate(
    employee: EmployeeDTO,
    periodGross: number,
    ytdGross: number,
    taxYear: number,
  ): Promise<TaxResultDTO> {
    const federalTax     = await this.calculateFederalTax(employee, periodGross, taxYear);
    const stateTax       = this.calculateStateTax(employee.taxState, periodGross);
    const { socialSecurity, medicare } = this.calculateFica(periodGross, ytdGross);
    const taxableIncome  = this.computeTaxableIncome(employee.federalExemptions, periodGross);

    return {
      employeeId:     employee.id,
      taxableIncome,
      federalTax,
      stateTax,
      socialSecurity,
      medicare,
      totalTax: round2(federalTax + stateTax + socialSecurity + medicare),
    };
  }

  // ─── 2210-CALC-FEDERAL-TAX ────────────────────────────

  private computeTaxableIncome(federalExemptions: number, periodGross: number): number {
    const exemptionAmt = round2(
      (federalExemptions * PAYROLL_CONSTANTS.EXEMPTION_VALUE) / PAYROLL_CONSTANTS.PERIODS_PER_YEAR
    );
    return Math.max(0, round2(periodGross - exemptionAmt));
  }

  /**
   * COBOL origin: 2210-CALC-FEDERAL-TAX
   *   COMPUTE WS-FEDERAL-EXEMPT-AMT = EMP-FEDERAL-EXEMPT * WS-EXEMPTION-VALUE / WS-PERIODS-PER-YEAR
   *   COMPUTE WS-TAXABLE-INCOME = WS-PERIOD-GROSS - WS-FEDERAL-EXEMPT-AMT
   *   PERFORM 2211-LOOKUP-TAX-BRACKET UNTIL TAX-BRACKET-NUM > 7 OR WS-TAXABLE-INCOME <= TAX-INCOME-TO
   *   COMPUTE WS-FEDERAL-TAX-AMT = TAX-BASE-AMOUNT + (WS-TAXABLE-INCOME - TAX-INCOME-FROM) * TAX-RATE / 100
   */
  private async calculateFederalTax(
    employee: EmployeeDTO,
    periodGross: number,
    taxYear: number,
  ): Promise<number> {
    const taxableIncome = this.computeTaxableIncome(employee.federalExemptions, periodGross);
    if (taxableIncome <= 0) return 0;

    const filingStatus = employee.maritalStatus === 'MARRIED' ? 'M'
      : employee.maritalStatus === 'HEAD_OF_HOUSEHOLD' ? 'H' : 'S';

    const bracket = await this.taxBracketRepo.findBracket(taxYear, filingStatus, taxableIncome);
    if (!bracket) return 0; // W004: emit warning — no bracket found

    return round2(
      bracket.baseAmount + (taxableIncome - bracket.incomeFrom) * bracket.rate / 100
    );
  }

  // ─── 2220-CALC-STATE-TAX ──────────────────────────────

  /**
   * COBOL origin: 2220-CALC-STATE-TAX
   *   EVALUATE EMP-TAX-STATE
   *     WHEN 'CA' COMPUTE ... × WS-CA-STATE-RATE / 100
   *     ...
   *     WHEN OTHER COMPUTE ... × 5.0000 / 100
   */
  calculateStateTax(taxState: string, periodGross: number): number {
    const rate = STATE_TAX_RATES[taxState] ?? 5.0;
    return round2(periodGross * rate / 100);
  }

  // ─── 2230-CALC-FICA ───────────────────────────────────

  /**
   * COBOL origin: 2230-CALC-FICA
   *   ADD WS-ANNUAL-GROSS-YTD WS-PERIOD-GROSS GIVING WS-FICA-WAGES
   *   IF WS-FICA-WAGES > WS-SS-WAGE-BASE ...
   *   COMPUTE WS-MEDICARE-AMT = WS-PERIOD-GROSS * WS-MEDICARE-RATE / 100
   *   IF WS-FICA-WAGES > WS-ADD-MEDICARE-THR ...
   */
  calculateFica(periodGross: number, ytdGross: number): { socialSecurity: number; medicare: number } {
    const ficaWages = ytdGross + periodGross;
    const { SS_WAGE_BASE, SS_RATE, MEDICARE_RATE, ADDITIONAL_MEDICARE_RATE, ADDITIONAL_MEDICARE_THRESHOLD } = FICA_CONSTANTS;

    // Social Security with wage-base cap
    let socialSecurity: number;
    if (ficaWages > SS_WAGE_BASE) {
      if (ytdGross >= SS_WAGE_BASE) {
        socialSecurity = 0;
      } else {
        // Crossing period: only withhold on remaining uncapped wages
        socialSecurity = round2((SS_WAGE_BASE - ytdGross) * SS_RATE / 100);
      }
    } else {
      socialSecurity = round2(periodGross * SS_RATE / 100);
    }

    // Medicare base
    let medicare = round2(periodGross * MEDICARE_RATE / 100);

    // Additional Medicare (0.9%) for high earners
    if (ficaWages > ADDITIONAL_MEDICARE_THRESHOLD) {
      medicare = round2(medicare + periodGross * ADDITIONAL_MEDICARE_RATE / 100);
    }

    return { socialSecurity, medicare };
  }

  /** Expose bracket list for the /tax/brackets endpoint */
  async listBrackets(year: number, filingStatus: 'S' | 'M' | 'H'): Promise<TaxBracketDTO[]> {
    return this.taxBracketRepo.listBrackets(year, filingStatus);
  }
}
