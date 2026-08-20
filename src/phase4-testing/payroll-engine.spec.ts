// ============================================================
//  phase4-testing/payroll-engine.spec.ts
//  Differential Validation Suite — Phase 4 Test Oracle
//  Compares TypeScript microservice output vs COBOL oracle
//  Target: 100% deterministic equivalence on all numeric fields
// ============================================================

import { describe, it, expect, beforeAll } from '@jest/globals';
import request from 'supertest';
import { createApp } from '../phase3-transpiler/http/app';
import { CobolOracle } from './oracle/cobol-oracle';
import {
  SALARIED_EMPLOYEE_CA,
  HOURLY_EMPLOYEE_TX,
  CONTRACT_EMPLOYEE_IL,
  HIGH_EARNER_NY,
  makeTimeCard,
} from './helpers/fixtures';
import { round2 } from '../phase3-transpiler/utils';
import type { Application } from 'express';

// ─── Setup ────────────────────────────────────────────────

let app: Application;
const oracle = new CobolOracle();

beforeAll(() => {
  app = createApp();
});

// ─── Differential tolerance ───────────────────────────────
// COBOL ROUNDED uses half-up rounding; we accept 0.01 tolerance
// on any single monetary field.
const TOLERANCE = 0.005;

function expectClose(actual: number, expected: number, label: string) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(TOLERANCE);
  if (Math.abs(actual - expected) > TOLERANCE) {
    console.error(`DIFFERENTIAL MISMATCH [${label}]: actual=${actual} expected=${expected} delta=${actual - expected}`);
  }
}

// ══════════════════════════════════════════════════════════
//  SUITE 1: Gross Pay Calculation
// ══════════════════════════════════════════════════════════

describe('GrossPayService — differential vs COBOL oracle', () => {

  it('SALARIED: grossPay = baseSalary / 26 (rounded)', async () => {
    const expected = oracle.compute(SALARIED_EMPLOYEE_CA, 80, 0);
    const res = await request(app)
      .post('/payroll/gross')
      .send({ employee: SALARIED_EMPLOYEE_CA, timeCard: makeTimeCard(SALARIED_EMPLOYEE_CA.id, 80) });

    expect(res.status).toBe(200);
    expectClose(res.body.grossPay,      expected.grossPay,      'grossPay');
    expectClose(res.body.regularHours,  expected.regularHours,  'regularHours');
    expectClose(res.body.overtimeHours, expected.overtimeHours, 'overtimeHours');
    expect(res.body.overtimePay).toBe(0);
    // Spot check: $78,000 / 26 = $3,000.00
    expect(res.body.grossPay).toBe(3000.00);
  });

  it('HOURLY no OT: grossPay = regularHours × hourlyRate', async () => {
    const employee = HOURLY_EMPLOYEE_TX;
    const totalHours = 72; // under 80h threshold
    const expected   = oracle.compute(employee, totalHours, 0);

    const res = await request(app)
      .post('/payroll/gross')
      .send({ employee, timeCard: makeTimeCard(employee.id, totalHours) });

    expect(res.status).toBe(200);
    expectClose(res.body.grossPay,      expected.grossPay,      'grossPay');
    expectClose(res.body.regularHours,  expected.regularHours,  'regularHours');
    expect(res.body.overtimeHours).toBe(0);
    expect(res.body.overtimePay).toBe(0);
    // 72 × $22.50 = $1,620.00
    expect(res.body.grossPay).toBe(1620.00);
  });

  it('HOURLY with OT: grossPay = regular + (OT × rate × 1.5)', async () => {
    const employee   = HOURLY_EMPLOYEE_TX;
    const totalHours = 92; // 12h OT
    const expected   = oracle.compute(employee, totalHours, 0);

    const res = await request(app)
      .post('/payroll/gross')
      .send({ employee, timeCard: makeTimeCard(employee.id, totalHours) });

    expect(res.status).toBe(200);
    expectClose(res.body.grossPay,      expected.grossPay,      'grossPay');
    expectClose(res.body.regularHours,  80,                     'regularHours=80');
    expectClose(res.body.overtimeHours, 12,                     'overtimeHours=12');
    // OT: 12 × $22.50 × 1.5 = $405.00; regular: 80 × $22.50 = $1800.00; total = $2,205.00
    expect(res.body.regularPay).toBe(1800.00);
    expect(res.body.overtimePay).toBe(405.00);
    expect(res.body.grossPay).toBe(2205.00);
  });

  it('HOURLY exactly at OT threshold (80h): no overtime charged', async () => {
    const employee   = HOURLY_EMPLOYEE_TX;
    const totalHours = 80;
    const res = await request(app)
      .post('/payroll/gross')
      .send({ employee, timeCard: makeTimeCard(employee.id, totalHours) });

    expect(res.status).toBe(200);
    expect(res.body.overtimeHours).toBe(0);
    expect(res.body.overtimePay).toBe(0);
    expect(res.body.grossPay).toBe(round2(80 * 22.50));
  });

  it('CONTRACT: grossPay = baseSalary (flat, no proration)', async () => {
    const employee = CONTRACT_EMPLOYEE_IL;
    const expected = oracle.compute(employee, 80, 0);

    const res = await request(app)
      .post('/payroll/gross')
      .send({ employee, timeCard: makeTimeCard(employee.id, 80) });

    expect(res.status).toBe(200);
    expect(res.body.grossPay).toBe(expected.grossPay);
    expect(res.body.grossPay).toBe(5500.00);
  });
});

// ══════════════════════════════════════════════════════════
//  SUITE 2: Tax Calculation
// ══════════════════════════════════════════════════════════

describe('TaxService — differential vs COBOL oracle', () => {

  it('STATE TAX: CA 9.3% flat', async () => {
    const employee  = SALARIED_EMPLOYEE_CA;
    const grossPay  = round2(employee.baseSalary / 26); // 3000.00
    const expected  = oracle.compute(employee, 80, 0);

    const res = await request(app)
      .post('/payroll/tax')
      .send({ employee, periodGross: grossPay, ytdGross: 0, taxYear: 2024 });

    expect(res.status).toBe(200);
    expectClose(res.body.stateTax, expected.stateTax, 'stateTax CA');
    // $3000 × 9.3% = $279.00
    expect(res.body.stateTax).toBe(279.00);
  });

  it('STATE TAX: TX = $0 (no state income tax)', async () => {
    const employee  = HOURLY_EMPLOYEE_TX;
    const grossPay  = round2(80 * employee.hourlyRate); // 1800.00

    const res = await request(app)
      .post('/payroll/tax')
      .send({ employee, periodGross: grossPay, ytdGross: 0, taxYear: 2024 });

    expect(res.status).toBe(200);
    expect(res.body.stateTax).toBe(0);
  });

  it('STATE TAX: FL = $0 (no state income tax)', async () => {
    const employee  = { ...SALARIED_EMPLOYEE_CA, taxState: 'FL' };
    const grossPay  = round2(employee.baseSalary / 26);

    const res = await request(app)
      .post('/payroll/tax')
      .send({ employee, periodGross: grossPay, ytdGross: 0, taxYear: 2024 });

    expect(res.status).toBe(200);
    expect(res.body.stateTax).toBe(0);
  });

  it('FICA: SS = periodGross × 6.2% when below wage base', async () => {
    const employee = SALARIED_EMPLOYEE_CA;
    const grossPay = 3000.00;
    const expected = oracle.compute(employee, 80, 0);

    const res = await request(app)
      .post('/payroll/tax')
      .send({ employee, periodGross: grossPay, ytdGross: 0, taxYear: 2024 });

    expect(res.status).toBe(200);
    expectClose(res.body.socialSecurity, expected.socialSecurity, 'socialSecurity');
    // $3000 × 6.2% = $186.00
    expect(res.body.socialSecurity).toBe(186.00);
    // $3000 × 1.45% = $43.50
    expect(res.body.medicare).toBe(43.50);
  });

  it('FICA SS CAP: SS = 0 when ytdGross already >= wage base ($160,200)', async () => {
    const employee  = HIGH_EARNER_NY;
    const grossPay  = round2(employee.baseSalary / 26);
    const ytdGross  = 160200.00; // exactly at cap

    const res = await request(app)
      .post('/payroll/tax')
      .send({ employee, periodGross: grossPay, ytdGross, taxYear: 2024 });

    expect(res.status).toBe(200);
    expect(res.body.socialSecurity).toBe(0);
    // Medicare still applies
    expect(res.body.medicare).toBeGreaterThan(0);
  });

  it('FICA SS CROSSING: SS is prorated at wage-base crossing period', async () => {
    const employee  = HIGH_EARNER_NY;
    const grossPay  = round2(employee.baseSalary / 26); // ~$16,153.85
    const ytdGross  = 155000.00; // SS base not yet reached

    const res = await request(app)
      .post('/payroll/tax')
      .send({ employee, periodGross: grossPay, ytdGross, taxYear: 2024 });

    expect(res.status).toBe(200);
    // Should prorate: (160200 - 155000) × 6.2% = $322.40
    const expectedSS = round2((160200 - 155000) * 6.2 / 100);
    expectClose(res.body.socialSecurity, expectedSS, 'SS prorate crossing');
  });

  it('Additional Medicare: +0.9% when YTD+period > $200,000', async () => {
    const employee  = HIGH_EARNER_NY;
    const grossPay  = round2(employee.baseSalary / 26);
    const ytdGross  = 185000; // will cross $200k (185000 + ~16153 > 200000)

    const res = await request(app)
      .post('/payroll/tax')
      .send({ employee, periodGross: grossPay, ytdGross, taxYear: 2024 });

    expect(res.status).toBe(200);
    // Additional Medicare applies: medicare = gross × (1.45% + 0.9%)
    const baseMedicare    = round2(grossPay * 1.45 / 100);
    const addlMedicare    = round2(grossPay * 0.9 / 100);
    const totalMedicare   = round2(baseMedicare + addlMedicare);
    // Accept 1¢ tolerance for double-rounding
    expect(Math.abs(res.body.medicare - totalMedicare)).toBeLessThanOrEqual(0.01);
  });

  it('Federal Tax: zero when high exemptions wipe out taxable income', async () => {
    // Employee with 10 exemptions; exemption = 10 × 4850 / 26 ≈ $1865 per period
    const employee = { ...SALARIED_EMPLOYEE_CA, federalExemptions: 99 };
    const res = await request(app)
      .post('/payroll/tax')
      .send({ employee, periodGross: 100, ytdGross: 0, taxYear: 2024 });

    expect(res.status).toBe(200);
    expect(res.body.federalTax).toBe(0);
    expect(res.body.taxableIncome).toBe(0);
  });
});

// ══════════════════════════════════════════════════════════
//  SUITE 3: Benefits Deduction
// ══════════════════════════════════════════════════════════

describe('BenefitsService — differential vs COBOL oracle', () => {

  it('PPO Single: health = $185.50 / 26 ≈ $7.13', async () => {
    const expected = oracle.compute(SALARIED_EMPLOYEE_CA, 80, 0);
    const res = await request(app)
      .post('/payroll/benefits')
      .send({ employee: SALARIED_EMPLOYEE_CA, periodGross: 3000 });

    expect(res.status).toBe(200);
    expectClose(res.body.healthDeduction, expected.healthDed, 'health PPO single');
    expect(res.body.healthDeduction).toBe(round2(185.50 / 26));
  });

  it('HMO Family (MARRIED): health = $280 / 26', async () => {
    const expected = oracle.compute(HOURLY_EMPLOYEE_TX, 80, 0);
    const res = await request(app)
      .post('/payroll/benefits')
      .send({ employee: HOURLY_EMPLOYEE_TX, periodGross: 1800 });

    expect(res.status).toBe(200);
    expectClose(res.body.healthDeduction, expected.healthDed, 'health HMO family');
    expect(res.body.healthDeduction).toBe(round2(280 / 26));
  });

  it('WAIVED: healthDeduction = 0', async () => {
    const employee = { ...SALARIED_EMPLOYEE_CA, healthPlan: 'WAIVED' as const };
    const res = await request(app)
      .post('/payroll/benefits')
      .send({ employee, periodGross: 1200 });

    expect(res.status).toBe(200);
    expect(res.body.healthDeduction).toBe(0);
  });

  it('HMO HEAD_OF_HOUSEHOLD: same family rate as MARRIED', async () => {
    const employee = CONTRACT_EMPLOYEE_IL; // maritalStatus: HEAD_OF_HOUSEHOLD, HMO
    const expected = oracle.compute(employee, 80, 0);
    const res = await request(app)
      .post('/payroll/benefits')
      .send({ employee, periodGross: 5500 });

    expect(res.status).toBe(200);
    expect(res.body.healthDeduction).toBe(round2(280 / 26));
    expectClose(res.body.healthDeduction, expected.healthDed, 'HMO HOH = family rate');
  });

  it('401k: contribution = periodGross × percent / 100', async () => {
    const grossPay = 3000.00;
    const res = await request(app)
      .post('/payroll/benefits')
      .send({ employee: SALARIED_EMPLOYEE_CA, periodGross: grossPay });

    expect(res.status).toBe(200);
    // 6% × $3000 = $180.00
    expect(res.body.retirement401kDeduction).toBe(180.00);
  });

  it('401k = 0 when percent = 0', async () => {
    const employee = CONTRACT_EMPLOYEE_IL; // 401k = 0%
    const res = await request(app)
      .post('/payroll/benefits')
      .send({ employee, periodGross: 5500 });

    expect(res.status).toBe(200);
    expect(res.body.retirement401kDeduction).toBe(0);
  });

  it('Union dues: UAW = $35.00 fixed', async () => {
    const expected = oracle.compute(HOURLY_EMPLOYEE_TX, 80, 0);
    const res = await request(app)
      .post('/payroll/benefits')
      .send({ employee: HOURLY_EMPLOYEE_TX, periodGross: 1800 });

    expect(res.status).toBe(200);
    expect(res.body.unionDues).toBe(35.00);
    expectClose(res.body.unionDues, expected.unionDues, 'UAW dues');
  });

  it('Union dues: SEIU = $28.75 fixed', async () => {
    const res = await request(app)
      .post('/payroll/benefits')
      .send({ employee: CONTRACT_EMPLOYEE_IL, periodGross: 5500 });

    expect(res.status).toBe(200);
    expect(res.body.unionDues).toBe(28.75);
  });

  it('Non-union employee: unionDues = 0', async () => {
    const res = await request(app)
      .post('/payroll/benefits')
      .send({ employee: SALARIED_EMPLOYEE_CA, periodGross: 3000 });

    expect(res.status).toBe(200);
    expect(res.body.unionDues).toBe(0);
  });
});

// ══════════════════════════════════════════════════════════
//  SUITE 4: Full Payroll Integration (2000-PROCESS-EMPLOYEES)
// ══════════════════════════════════════════════════════════

describe('CalculatePayrollUseCase — full end-to-end differential', () => {

  it('Salaried CA employee: net = gross − all deductions, ≥ 0', async () => {
    const res = await request(app)
      .post('/payroll/calculate')
      .send({
        employee: SALARIED_EMPLOYEE_CA,
        timeCard: makeTimeCard(SALARIED_EMPLOYEE_CA.id, 80),
        ytdGross: 0,
        taxYear: 2024,
      });

    expect(res.status).toBe(200);
    expect(res.body.netPay).toBeGreaterThan(0);
    expect(res.body.checkNumber).toBeTruthy();
    // Net = gross − (fed + state + SS + Medicare + benefits)
    const calculated = round2(
      res.body.gross.grossPay -
      res.body.tax.totalTax -
      res.body.benefits.totalDeductions
    );
    expect(res.body.netPay).toBe(Math.max(0, calculated));
  });

  it('TX hourly with OT: stateTax = 0, net > 0', async () => {
    const res = await request(app)
      .post('/payroll/calculate')
      .send({
        employee: HOURLY_EMPLOYEE_TX,
        timeCard: makeTimeCard(HOURLY_EMPLOYEE_TX.id, 92),
        ytdGross: 0,
        taxYear: 2024,
      });

    expect(res.status).toBe(200);
    expect(res.body.tax.stateTax).toBe(0);
    expect(res.body.gross.overtimeHours).toBe(12);
    expect(res.body.gross.grossPay).toBe(2205.00);
    expect(res.body.netPay).toBeGreaterThan(0);
  });

  it('Net pay: NEVER negative (floor invariant from 2400-CALCULATE-NET-PAY)', async () => {
    // High deductions: 99% 401k election to force near-zero net
    const employee = {
      ...SALARIED_EMPLOYEE_CA,
      retirement401kPercent: 95, // extreme edge case
      federalExemptions: 0,
    };
    const res = await request(app)
      .post('/payroll/calculate')
      .send({
        employee,
        timeCard: makeTimeCard(employee.id, 80),
        ytdGross: 0,
        taxYear: 2024,
      });

    expect(res.status).toBe(200);
    // Core invariant: net pay must be >= 0 (COBOL: IF WS-NET-PAY-AMT < ZERO MOVE ZERO)
    expect(res.body.netPay).toBeGreaterThanOrEqual(0);
  });

  it('Full payroll: all component fields present in response', async () => {
    const res = await request(app)
      .post('/payroll/calculate')
      .send({
        employee: HIGH_EARNER_NY,
        timeCard: makeTimeCard(HIGH_EARNER_NY.id, 80),
        ytdGross: 50000,
        taxYear: 2024,
      });

    expect(res.status).toBe(200);
    // Gross
    expect(res.body.gross).toHaveProperty('grossPay');
    expect(res.body.gross).toHaveProperty('regularHours');
    expect(res.body.gross).toHaveProperty('overtimePay');
    // Tax
    expect(res.body.tax).toHaveProperty('federalTax');
    expect(res.body.tax).toHaveProperty('stateTax');
    expect(res.body.tax).toHaveProperty('socialSecurity');
    expect(res.body.tax).toHaveProperty('medicare');
    // Benefits
    expect(res.body.benefits).toHaveProperty('healthDeduction');
    expect(res.body.benefits).toHaveProperty('retirement401kDeduction');
    // Net
    expect(res.body).toHaveProperty('netPay');
    expect(res.body).toHaveProperty('checkNumber');
  });
});

// ══════════════════════════════════════════════════════════
//  SUITE 5: Input Validation (Zod schema guards)
// ══════════════════════════════════════════════════════════

describe('Input Validation — Zod schema enforcement', () => {

  it('Returns 400 when employee id is missing', async () => {
    const { id: _id, ...noId } = SALARIED_EMPLOYEE_CA;
    const res = await request(app)
      .post('/payroll/gross')
      .send({ employee: noId, timeCard: makeTimeCard('', 80) });
    expect(res.status).toBe(400);
  });

  it('Returns 400 when totalHours exceeds 336 (14 days × 24h)', async () => {
    const res = await request(app)
      .post('/payroll/gross')
      .send({
        employee: HOURLY_EMPLOYEE_TX,
        timeCard: { ...makeTimeCard(HOURLY_EMPLOYEE_TX.id, 400) },
      });
    expect(res.status).toBe(400);
  });

  it('Returns 400 when SSN format is invalid', async () => {
    const badEmployee = { ...SALARIED_EMPLOYEE_CA, ssn: 'INVALID' };
    const res = await request(app)
      .post('/payroll/gross')
      .send({ employee: badEmployee, timeCard: makeTimeCard(badEmployee.id, 80) });
    expect(res.status).toBe(400);
  });

  it('Returns 400 when HOURLY employee has hourlyRate = 0', async () => {
    const badEmployee = { ...HOURLY_EMPLOYEE_TX, hourlyRate: 0, overtimeRate: 0 };
    const res = await request(app)
      .post('/payroll/gross')
      .send({ employee: badEmployee, timeCard: makeTimeCard(badEmployee.id, 80) });
    expect(res.status).toBe(400);
  });
});
