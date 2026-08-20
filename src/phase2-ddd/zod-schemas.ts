// ============================================================
//  phase2-ddd/zod-schemas.ts
//  Runtime Zod validation schemas derived from domain-model.ts
//  These are the authoritative DTOs used across all phases.
// ============================================================

import { z } from 'zod';

// ─── Value Objects ─────────────────────────────────────────

export const PayPeriodSchema = z.object({
  start:        z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be ISO-8601 date'),
  end:          z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be ISO-8601 date'),
  year:         z.number().int().min(2000).max(2099),
  periodNumber: z.number().int().min(1).max(26),
}).refine(d => new Date(d.start) <= new Date(d.end), {
  message: 'Pay period start must be before or equal to end',
});

export const EmployeeNameSchema = z.object({
  last:          z.string().min(1).max(30),
  first:         z.string().min(1).max(20),
  middleInitial: z.string().max(1).optional(),
});

// ─── Employee ──────────────────────────────────────────────

export const EmployeeSchema = z.object({
  id:                    z.string().min(1).max(8),
  ssn:                   z.string().regex(/^\d{3}-\d{2}-\d{4}$/, 'SSN must be NNN-NN-NNNN'),
  name:                  EmployeeNameSchema,
  department:            z.string().max(6),
  jobCode:               z.string().max(4),
  status:                z.enum(['ACTIVE', 'INACTIVE', 'TERMINATED']),
  payType:               z.enum(['SALARIED', 'HOURLY', 'CONTRACT']),
  baseSalary:            z.number().min(0),
  hourlyRate:            z.number().min(0),
  overtimeRate:          z.number().min(0),
  hireDate:              z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be ISO-8601 date'),
  taxState:              z.string().min(2).max(2),
  federalExemptions:     z.number().int().min(0).max(99),
  stateExemptions:       z.number().int().min(0).max(99),
  maritalStatus:         z.enum(['SINGLE', 'MARRIED', 'HEAD_OF_HOUSEHOLD']),
  healthPlan:            z.enum(['PPO', 'HMO', 'WAIVED']),
  dentalPlan:            z.boolean(),
  visionPlan:            z.boolean(),
  retirement401kPercent: z.number().min(0).max(100),
  unionCode:             z.enum(['UAW', 'IBT', 'SEIU', 'NONE']),
}).refine(e => {
  // HOURLY employees must have positive hourly/OT rates
  if (e.payType === 'HOURLY') {
    return e.hourlyRate > 0 && e.overtimeRate > 0;
  }
  return true;
}, {
  message: 'HOURLY employees must have hourlyRate > 0 and overtimeRate > 0',
  path: ['hourlyRate'],
}).refine(e => {
  // SALARIED and CONTRACT must have positive base salary
  if (e.payType === 'SALARIED' || e.payType === 'CONTRACT') {
    return e.baseSalary > 0;
  }
  return true;
}, {
  message: 'SALARIED/CONTRACT employees must have baseSalary > 0',
  path: ['baseSalary'],
});

export const TimeCardSchema = z.object({
  employeeId:  z.string().min(1),
  payPeriod:   PayPeriodSchema,
  totalHours:  z.number().min(0).max(336), // max 14 days × 24h
});

// ─── Command/Request schemas ───────────────────────────────

export const CalculatePayrollRequestSchema = z.object({
  employee:  EmployeeSchema,
  timeCard:  TimeCardSchema,
  ytdGross:  z.number().min(0),
  taxYear:   z.number().int().min(2000).max(2099),
}).refine(r => r.employee.id === r.timeCard.employeeId, {
  message: 'employee.id must match timeCard.employeeId',
  path: ['timeCard', 'employeeId'],
});

export const CalculateGrossRequestSchema = z.object({
  employee: EmployeeSchema,
  timeCard: TimeCardSchema,
});

export const CalculateTaxRequestSchema = z.object({
  employee:    EmployeeSchema,
  periodGross: z.number().min(0),
  ytdGross:    z.number().min(0),
  taxYear:     z.number().int().min(2000).max(2099),
});

export const CalculateBenefitsRequestSchema = z.object({
  employee:    EmployeeSchema,
  periodGross: z.number().min(0),
});

// ─── Result schemas ────────────────────────────────────────

export const GrossPayResultSchema = z.object({
  employeeId:    z.string(),
  regularHours:  z.number().min(0),
  overtimeHours: z.number().min(0),
  regularPay:    z.number().min(0),
  overtimePay:   z.number().min(0),
  grossPay:      z.number().min(0),
});

export const TaxResultSchema = z.object({
  employeeId:     z.string(),
  taxableIncome:  z.number().min(0),
  federalTax:     z.number().min(0),
  stateTax:       z.number().min(0),
  socialSecurity: z.number().min(0),
  medicare:       z.number().min(0),
  totalTax:       z.number().min(0),
});

export const BenefitsResultSchema = z.object({
  employeeId:              z.string(),
  healthDeduction:         z.number().min(0),
  dentalDeduction:         z.number().min(0),
  visionDeduction:         z.number().min(0),
  retirement401kDeduction: z.number().min(0),
  unionDues:               z.number().min(0),
  totalDeductions:         z.number().min(0),
});

export const PayrollResultSchema = z.object({
  employeeId:  z.string(),
  payPeriod:   PayPeriodSchema,
  checkNumber: z.string(),
  gross:       GrossPayResultSchema,
  tax:         TaxResultSchema,
  benefits:    BenefitsResultSchema,
  netPay:      z.number().min(0),
});

export const TaxBracketSchema = z.object({
  year:          z.number().int(),
  filingStatus:  z.enum(['S', 'M', 'H']),
  bracketNumber: z.number().int().min(1).max(7),
  incomeFrom:    z.number().min(0),
  incomeTo:      z.number().min(0),
  rate:          z.number().min(0).max(100),
  baseAmount:    z.number().min(0),
});

// ─── Inferred TypeScript types from schemas ────────────────

export type EmployeeDTO                  = z.infer<typeof EmployeeSchema>;
export type TimeCardDTO                  = z.infer<typeof TimeCardSchema>;
export type PayPeriodDTO                 = z.infer<typeof PayPeriodSchema>;
export type CalculatePayrollRequestDTO   = z.infer<typeof CalculatePayrollRequestSchema>;
export type CalculateGrossRequestDTO     = z.infer<typeof CalculateGrossRequestSchema>;
export type CalculateTaxRequestDTO       = z.infer<typeof CalculateTaxRequestSchema>;
export type CalculateBenefitsRequestDTO  = z.infer<typeof CalculateBenefitsRequestSchema>;
export type GrossPayResultDTO            = z.infer<typeof GrossPayResultSchema>;
export type TaxResultDTO                 = z.infer<typeof TaxResultSchema>;
export type BenefitsResultDTO            = z.infer<typeof BenefitsResultSchema>;
export type PayrollResultDTO             = z.infer<typeof PayrollResultSchema>;
export type TaxBracketDTO                = z.infer<typeof TaxBracketSchema>;
