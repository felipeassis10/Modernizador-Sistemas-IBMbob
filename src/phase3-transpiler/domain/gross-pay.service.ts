// ============================================================
//  phase3-transpiler/domain/gross-pay.service.ts
//  Domain Service: GrossPayCalculation Bounded Context
//  Transpiled from: 2100/2110/2120/2130-CALC-*-GROSS
// ============================================================

import { round2 } from '../utils';
import {
  EmployeeDTO, TimeCardDTO,
  GrossPayResultDTO,
} from '../../phase2-ddd/zod-schemas';
import {
  PAYROLL_CONSTANTS,
} from '../../phase2-ddd/domain-model';

export class GrossPayService {
  /**
   * Orchestrates gross pay calculation across all pay types.
   * COBOL origin: 2100-CALCULATE-GROSS-PAY (EVALUATE EMP-PAY-TYPE)
   */
  calculate(employee: EmployeeDTO, timeCard: TimeCardDTO): GrossPayResultDTO {
    switch (employee.payType) {
      case 'SALARIED':  return this.calculateSalaryGross(employee);
      case 'HOURLY':    return this.calculateHourlyGross(employee, timeCard);
      case 'CONTRACT':  return this.calculateContractGross(employee);
    }
  }

  /**
   * COBOL origin: 2110-CALC-SALARY-GROSS
   *   COMPUTE WS-PERIOD-GROSS ROUNDED = EMP-BASE-SALARY / WS-PERIODS-PER-YEAR
   */
  private calculateSalaryGross(employee: EmployeeDTO): GrossPayResultDTO {
    const grossPay = round2(employee.baseSalary / PAYROLL_CONSTANTS.PERIODS_PER_YEAR);
    return {
      employeeId:    employee.id,
      regularHours:  PAYROLL_CONSTANTS.STANDARD_HOURS_PER_PERIOD,
      overtimeHours: 0,
      regularPay:    grossPay,
      overtimePay:   0,
      grossPay,
    };
  }

  /**
   * COBOL origin: 2120-CALC-HOURLY-GROSS
   *   IF WS-TOTAL-HOURS > WS-OT-THRESHOLD
   *     SUBTRACT WS-OT-THRESHOLD FROM WS-TOTAL-HOURS GIVING WS-OVERTIME-HOURS
   *     MOVE WS-OT-THRESHOLD TO WS-REGULAR-HOURS
   *   COMPUTE WS-REGULAR-PAY ROUNDED = WS-REGULAR-HOURS * EMP-HOURLY-RATE
   *   IF WS-OVERTIME-HOURS > ZERO
   *     COMPUTE WS-OVERTIME-PAY ROUNDED = WS-OVERTIME-HOURS * EMP-OVERTIME-RATE * 1.5
   */
  private calculateHourlyGross(employee: EmployeeDTO, timeCard: TimeCardDTO): GrossPayResultDTO {
    const threshold = PAYROLL_CONSTANTS.OT_THRESHOLD_HOURS;
    const totalHours = timeCard.totalHours;

    const regularHours  = Math.min(totalHours, threshold);
    const overtimeHours = Math.max(0, totalHours - threshold);

    const regularPay  = round2(regularHours * employee.hourlyRate);
    const overtimePay = overtimeHours > 0
      ? round2(overtimeHours * employee.overtimeRate * PAYROLL_CONSTANTS.OT_MULTIPLIER)
      : 0;

    return {
      employeeId: employee.id,
      regularHours,
      overtimeHours,
      regularPay,
      overtimePay,
      grossPay: round2(regularPay + overtimePay),
    };
  }

  /**
   * COBOL origin: 2130-CALC-CONTRACT-GROSS
   *   MOVE EMP-BASE-SALARY TO WS-PERIOD-GROSS
   */
  private calculateContractGross(employee: EmployeeDTO): GrossPayResultDTO {
    const grossPay = round2(employee.baseSalary);
    return {
      employeeId:    employee.id,
      regularHours:  PAYROLL_CONSTANTS.STANDARD_HOURS_PER_PERIOD,
      overtimeHours: 0,
      regularPay:    grossPay,
      overtimePay:   0,
      grossPay,
    };
  }
}
