// ============================================================
//  phase4-testing/helpers/fixtures.ts
//  Canonical test fixtures — models "real" COBOL input data
//  Each fixture maps directly to EMPLOYEE-FILE record fields
// ============================================================

import { EmployeeDTO, TimeCardDTO, PayPeriodDTO } from '../../phase2-ddd/zod-schemas';

export const STANDARD_PAY_PERIOD: PayPeriodDTO = {
  start: '2024-01-01',
  end:   '2024-01-14',
  year:  2024,
  periodNumber: 1,
};

// ── Fixture 1: Mid-range salaried employee, single, CA tax ─
export const SALARIED_EMPLOYEE_CA: EmployeeDTO = {
  id:   '10000001',
  ssn:  '123-45-6789',
  name: { last: 'SMITH', first: 'JOHN', middleInitial: 'A' },
  department: 'ACCTNG',
  jobCode: 'MGRA',
  status: 'ACTIVE',
  payType: 'SALARIED',
  baseSalary: 78000,
  hourlyRate: 0,
  overtimeRate: 0,
  hireDate: '2015-03-15',
  taxState: 'CA',
  federalExemptions: 1,
  stateExemptions: 1,
  maritalStatus: 'SINGLE',
  healthPlan: 'PPO',
  dentalPlan: true,
  visionPlan: true,
  retirement401kPercent: 6,
  unionCode: 'NONE',
};

// ── Fixture 2: Hourly with overtime, married, TX tax (zero) ─
export const HOURLY_EMPLOYEE_TX: EmployeeDTO = {
  id:   '10000002',
  ssn:  '234-56-7890',
  name: { last: 'JONES', first: 'MARY' },
  department: 'MAINT1',
  jobCode: 'TECH',
  status: 'ACTIVE',
  payType: 'HOURLY',
  baseSalary: 0,
  hourlyRate: 22.50,
  overtimeRate: 22.50,
  hireDate: '2018-06-01',
  taxState: 'TX',
  federalExemptions: 2,
  stateExemptions: 0,
  maritalStatus: 'MARRIED',
  healthPlan: 'HMO',
  dentalPlan: true,
  visionPlan: false,
  retirement401kPercent: 3,
  unionCode: 'UAW',
};

// ── Fixture 3: Contract employee, head-of-household, IL tax ─
export const CONTRACT_EMPLOYEE_IL: EmployeeDTO = {
  id:   '10000003',
  ssn:  '345-67-8901',
  name: { last: 'JOHNSON', first: 'ROBERT' },
  department: 'ITDEPT',
  jobCode: 'CONS',
  status: 'ACTIVE',
  payType: 'CONTRACT',
  baseSalary: 5500,      // per-period contract rate
  hourlyRate: 0,
  overtimeRate: 0,
  hireDate: '2022-01-10',
  taxState: 'IL',
  federalExemptions: 0,
  stateExemptions: 0,
  maritalStatus: 'HEAD_OF_HOUSEHOLD',
  healthPlan: 'HMO',
  dentalPlan: false,
  visionPlan: false,
  retirement401kPercent: 0,
  unionCode: 'SEIU',
};

// ── Fixture 4: High-earner salaried — tests SS wage-base cap ─
export const HIGH_EARNER_NY: EmployeeDTO = {
  id:   '10000004',
  ssn:  '456-78-9012',
  name: { last: 'WILLIAMS', first: 'PATRICIA' },
  department: 'EXEC01',
  jobCode: 'EXEC',
  status: 'ACTIVE',
  payType: 'SALARIED',
  baseSalary: 420000,
  hourlyRate: 0,
  overtimeRate: 0,
  hireDate: '2010-09-01',
  taxState: 'NY',
  federalExemptions: 0,
  stateExemptions: 0,
  maritalStatus: 'MARRIED',
  healthPlan: 'PPO',
  dentalPlan: true,
  visionPlan: true,
  retirement401kPercent: 10,
  unionCode: 'NONE',
};

// ── Fixture 5: Edge case — waived health, no benefits ────────
export const MINIMAL_EMPLOYEE_FL: EmployeeDTO = {
  id:   '10000005',
  ssn:  '567-89-0123',
  name: { last: 'BROWN', first: 'JAMES' },
  department: 'WAREHSE',
  jobCode: 'WRKR',
  status: 'ACTIVE',
  payType: 'HOURLY',
  baseSalary: 0,
  hourlyRate: 15.00,
  overtimeRate: 15.00,
  hireDate: '2023-07-01',
  taxState: 'FL',
  federalExemptions: 0,
  stateExemptions: 0,
  maritalStatus: 'SINGLE',
  healthPlan: 'WAIVED',
  dentalPlan: false,
  visionPlan: false,
  retirement401kPercent: 0,
  unionCode: 'IBT',
};

// ── Time Cards ────────────────────────────────────────────────

export function makeTimeCard(employeeId: string, totalHours: number): TimeCardDTO {
  return { employeeId, payPeriod: STANDARD_PAY_PERIOD, totalHours };
}
