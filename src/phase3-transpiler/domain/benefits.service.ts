// ============================================================
//  phase3-transpiler/domain/benefits.service.ts
//  Domain Service: BenefitsDeduction Bounded Context
//  Transpiled from: 2300/2310/2320/2330/2340/2350
// ============================================================

import { round2 } from '../utils';
import { EmployeeDTO, BenefitsResultDTO } from '../../phase2-ddd/zod-schemas';
import { BENEFIT_RATES, UNION_DUES, PAYROLL_CONSTANTS } from '../../phase2-ddd/domain-model';

export class BenefitsService {
  /**
   * COBOL origin: 2300-CALCULATE-BENEFITS (orchestrator)
   */
  calculate(employee: EmployeeDTO, periodGross: number): BenefitsResultDTO {
    const healthDeduction         = this.calculateHealthDeduction(employee);
    const dentalDeduction         = this.calculateDentalDeduction(employee);
    const visionDeduction         = this.calculateVisionDeduction(employee);
    const retirement401kDeduction = this.calculate401kDeduction(employee, periodGross);
    const unionDues               = this.calculateUnionDues(employee);

    const totalDeductions = round2(
      healthDeduction + dentalDeduction + visionDeduction +
      retirement401kDeduction + unionDues
    );

    return {
      employeeId: employee.id,
      healthDeduction,
      dentalDeduction,
      visionDeduction,
      retirement401kDeduction,
      unionDues,
      totalDeductions,
    };
  }

  // ─── 2310-CALC-HEALTH-DED ────────────────────────────

  /**
   * COBOL origin: 2310-CALC-HEALTH-DED
   *   EVALUATE EMP-HEALTH-PLAN
   *     WHEN 'PP' IF EMP-MARRIED → FAMILY rate ELSE EMPLOYEE rate
   *     WHEN 'HM' IF EMP-MARRIED OR EMP-HEAD-HOUSE → FAMILY rate ELSE EMPLOYEE rate
   *     WHEN 'WV' MOVE ZERO TO WS-HEALTH-DED-AMT
   */
  calculateHealthDeduction(employee: EmployeeDTO): number {
    const isFamily = employee.maritalStatus === 'MARRIED' || employee.maritalStatus === 'HEAD_OF_HOUSEHOLD';
    const periods  = PAYROLL_CONSTANTS.PERIODS_PER_YEAR;

    switch (employee.healthPlan) {
      case 'PPO':
        return round2(isFamily ? BENEFIT_RATES.HEALTH_PPO_FAMILY / periods : BENEFIT_RATES.HEALTH_PPO_EMPLOYEE / periods);
      case 'HMO':
        return round2(isFamily ? BENEFIT_RATES.HEALTH_HMO_FAMILY / periods : BENEFIT_RATES.HEALTH_HMO_EMPLOYEE / periods);
      case 'WAIVED':
        return 0;
    }
  }

  // ─── 2320-CALC-DENTAL-DED ────────────────────────────

  /**
   * COBOL origin: 2320-CALC-DENTAL-DED
   *   EVALUATE EMP-DENTAL-PLAN WHEN 'Y' → FAMILY or SINGLE / 26
   */
  calculateDentalDeduction(employee: EmployeeDTO): number {
    if (!employee.dentalPlan) return 0;
    const isFamily = employee.maritalStatus === 'MARRIED' || employee.maritalStatus === 'HEAD_OF_HOUSEHOLD';
    return round2(isFamily
      ? BENEFIT_RATES.DENTAL_FAMILY / PAYROLL_CONSTANTS.PERIODS_PER_YEAR
      : BENEFIT_RATES.DENTAL_SINGLE / PAYROLL_CONSTANTS.PERIODS_PER_YEAR
    );
  }

  // ─── 2330-CALC-VISION-DED ────────────────────────────

  /**
   * COBOL origin: 2330-CALC-VISION-DED
   *   EVALUATE EMP-VISION-PLAN WHEN 'Y' → FAMILY or SINGLE / 26
   */
  calculateVisionDeduction(employee: EmployeeDTO): number {
    if (!employee.visionPlan) return 0;
    const isFamily = employee.maritalStatus === 'MARRIED' || employee.maritalStatus === 'HEAD_OF_HOUSEHOLD';
    return round2(isFamily
      ? BENEFIT_RATES.VISION_FAMILY / PAYROLL_CONSTANTS.PERIODS_PER_YEAR
      : BENEFIT_RATES.VISION_SINGLE / PAYROLL_CONSTANTS.PERIODS_PER_YEAR
    );
  }

  // ─── 2340-CALC-401K-DED ──────────────────────────────

  /**
   * COBOL origin: 2340-CALC-401K-DED
   *   IF EMP-401K-PERCENT > ZERO
   *     COMPUTE WS-401K-DED-AMT ROUNDED = WS-PERIOD-GROSS * EMP-401K-PERCENT / 100
   */
  calculate401kDeduction(employee: EmployeeDTO, periodGross: number): number {
    if (employee.retirement401kPercent <= 0) return 0;
    return round2(periodGross * employee.retirement401kPercent / 100);
  }

  // ─── 2350-CALC-UNION-DUES ────────────────────────────

  /**
   * COBOL origin: 2350-CALC-UNION-DUES
   *   EVALUATE EMP-UNION-CODE
   *     WHEN 'UAW' MOVE WS-UNION-UAW-RATE TO WS-UNION-DUES-AMT
   *     WHEN 'IBT' MOVE WS-UNION-IBT-RATE TO WS-UNION-DUES-AMT
   *     WHEN 'SEI' MOVE WS-UNION-SEIU-RATE TO WS-UNION-DUES-AMT
   *     WHEN OTHER MOVE ZERO TO WS-UNION-DUES-AMT
   */
  calculateUnionDues(employee: EmployeeDTO): number {
    return UNION_DUES[employee.unionCode] ?? 0;
  }
}
