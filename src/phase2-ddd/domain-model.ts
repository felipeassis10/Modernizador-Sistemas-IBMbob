// ============================================================
//  phase2-ddd/domain-model.ts
//  Canonical DDD domain model extracted from COBOL analysis
//  Bounded Contexts, Aggregates, Value Objects, Domain Events
// ============================================================

// ─── Ubiquitous Language: Bounded Context Registry ────────

export type BoundedContext =
  | 'GrossPayCalculation'
  | 'TaxCalculation'
  | 'BenefitsDeduction'
  | 'PayrollOutput'
  | 'EmployeeManagement';

// ─── Value Objects ─────────────────────────────────────────

export interface Money {
  readonly amount: number;       // stored as integer cents to avoid float drift
  readonly currency: 'USD';
}

export interface PayPeriod {
  readonly start: string;        // ISO-8601 date
  readonly end: string;
  readonly year: number;
  readonly periodNumber: number; // 1–26 (bi-weekly)
}

export type PayType = 'SALARIED' | 'HOURLY' | 'CONTRACT';
export type FilingStatus = 'S' | 'M' | 'H'; // Single / Married / Head-of-Household
export type HealthPlan = 'PPO' | 'HMO' | 'WAIVED';
export type MaritalStatus = 'SINGLE' | 'MARRIED' | 'HEAD_OF_HOUSEHOLD';
export type UnionCode = 'UAW' | 'IBT' | 'SEIU' | 'NONE';
export type StateCode = 'CA' | 'NY' | 'TX' | 'FL' | 'IL' | 'OH' | string;

// ─── Aggregates ────────────────────────────────────────────

export interface Employee {
  readonly id: string;                        // EMP-ID
  readonly ssn: string;                       // EMP-SSN (masked in logs)
  readonly name: { last: string; first: string; middleInitial?: string };
  readonly department: string;
  readonly jobCode: string;
  readonly status: 'ACTIVE' | 'INACTIVE' | 'TERMINATED';
  readonly payType: PayType;
  readonly baseSalary: number;               // annual salary in USD (for SALARIED/CONTRACT)
  readonly hourlyRate: number;               // for HOURLY
  readonly overtimeRate: number;             // for HOURLY
  readonly hireDate: string;                 // ISO-8601
  readonly taxState: StateCode;
  readonly federalExemptions: number;
  readonly stateExemptions: number;
  readonly maritalStatus: MaritalStatus;
  readonly healthPlan: HealthPlan;
  readonly dentalPlan: boolean;
  readonly visionPlan: boolean;
  readonly retirement401kPercent: number;    // 0.00 – 99.99
  readonly unionCode: UnionCode;
}

export interface TimeCard {
  readonly employeeId: string;
  readonly payPeriod: PayPeriod;
  readonly totalHours: number;               // hours worked this period
}

// ─── Calculation Inputs / Command DTOs ────────────────────

export interface CalculatePayrollCommand {
  readonly employee: Employee;
  readonly timeCard: TimeCard;
  readonly ytdGross: number;                 // year-to-date gross (for FICA cap)
  readonly taxYear: number;
}

// ─── Calculation Result / Domain Events ───────────────────

export interface GrossPayResult {
  readonly employeeId: string;
  readonly regularHours: number;
  readonly overtimeHours: number;
  readonly regularPay: number;
  readonly overtimePay: number;
  readonly grossPay: number;
}

export interface TaxResult {
  readonly employeeId: string;
  readonly taxableIncome: number;
  readonly federalTax: number;
  readonly stateTax: number;
  readonly socialSecurity: number;
  readonly medicare: number;
  readonly totalTax: number;
}

export interface BenefitsResult {
  readonly employeeId: string;
  readonly healthDeduction: number;
  readonly dentalDeduction: number;
  readonly visionDeduction: number;
  readonly retirement401kDeduction: number;
  readonly unionDues: number;
  readonly totalDeductions: number;
}

export interface PayrollResult {
  readonly employeeId: string;
  readonly payPeriod: PayPeriod;
  readonly checkNumber: string;
  readonly gross: GrossPayResult;
  readonly tax: TaxResult;
  readonly benefits: BenefitsResult;
  readonly netPay: number;
}

// ─── Domain Event ──────────────────────────────────────────

export interface PayrollCalculatedEvent {
  readonly eventId: string;
  readonly occurredAt: string;     // ISO-8601 datetime
  readonly programId: string;      // PAYROLL-ENGINE (traceability to COBOL origin)
  readonly payload: PayrollResult;
}

// ─── Tax Bracket (read model from TAX-TABLE-FILE) ─────────

export interface TaxBracket {
  readonly year: number;
  readonly filingStatus: FilingStatus;
  readonly bracketNumber: number;
  readonly incomeFrom: number;
  readonly incomeTo: number;
  readonly rate: number;           // percentage, e.g. 22.0000
  readonly baseAmount: number;     // fixed tax at lower bound
}

// ─── Constants (extracted from WS-BENEFIT-RATES, WS-UNION-RATES) ────

export const BENEFIT_RATES = {
  HEALTH_PPO_EMPLOYEE:  185.50,
  HEALTH_PPO_FAMILY:    520.00,
  HEALTH_HMO_EMPLOYEE:   95.00,
  HEALTH_HMO_FAMILY:    280.00,
  DENTAL_SINGLE:         22.50,
  DENTAL_FAMILY:         67.50,
  VISION_SINGLE:          8.75,
  VISION_FAMILY:         18.00,
} as const;

export const UNION_DUES = {
  UAW:  35.00,
  IBT:  42.50,
  SEIU: 28.75,
  NONE:  0.00,
} as const;

export const STATE_TAX_RATES: Record<StateCode, number> = {
  CA: 9.3000,
  NY: 6.8500,
  TX: 0.0000,
  FL: 0.0000,
  IL: 4.9500,
  OH: 3.9900,
};

export const FICA_CONSTANTS = {
  SS_WAGE_BASE:          160200.00,
  SS_RATE:               6.2000,       // %
  MEDICARE_RATE:         1.4500,       // %
  ADDITIONAL_MEDICARE_RATE: 0.9000,   // %
  ADDITIONAL_MEDICARE_THRESHOLD: 200000.00,
} as const;

export const PAYROLL_CONSTANTS = {
  PERIODS_PER_YEAR: 26,
  STANDARD_HOURS_PER_PERIOD: 80.00,
  OT_THRESHOLD_HOURS: 80.00,
  OT_MULTIPLIER: 1.5,
  EXEMPTION_VALUE: 4850.00,
} as const;
