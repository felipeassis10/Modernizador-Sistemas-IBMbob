// ============================================================
//  phase2-ddd/rule-extractor.ts
//  Translates COBOL paragraph analysis into DDD domain specs
//  Each extracted rule becomes a typed DomainRuleSpec document
// ============================================================

import { CobolAnalysisResult, BusinessRuleHint, Paragraph } from '../shared/types';
import {
  BoundedContext, BENEFIT_RATES, UNION_DUES,
  STATE_TAX_RATES, FICA_CONSTANTS, PAYROLL_CONSTANTS,
} from './domain-model';

// ─── Extracted rule document ──────────────────────────────

export interface DomainRuleSpec {
  ruleId: string;
  cobolParagraph: string;
  boundedContext: BoundedContext;
  aggregateName: string;
  serviceMethod: string;
  description: string;
  businessLogic: string;
  inputs: FieldSpec[];
  outputs: FieldSpec[];
  invariants: string[];
  edgeCases: EdgeCase[];
  cobolOrigin: {
    lineStart: number;
    lineEnd: number;
    involvedDataItems: string[];
    complexity: number;
  };
}

export interface FieldSpec {
  name: string;
  type: 'number' | 'string' | 'boolean' | 'enum';
  description: string;
  constraints?: string[];
  enumValues?: string[];
  cobolField?: string;
}

export interface EdgeCase {
  scenario: string;
  condition: string;
  expectedBehavior: string;
}

// ─── Paragraph-to-DDD mapping table ──────────────────────

type ParagraphMapping = {
  boundedContext: BoundedContext;
  aggregate: string;
  serviceMethod: string;
  buildSpec: (para: Paragraph, hint: BusinessRuleHint) => Partial<DomainRuleSpec>;
};

const PARAGRAPH_MAP: Record<string, ParagraphMapping> = {
  '2110-CALC-SALARY-GROSS': {
    boundedContext: 'GrossPayCalculation',
    aggregate: 'GrossPayCalculator',
    serviceMethod: 'calculateSalaryGross',
    buildSpec: (_para) => ({
      description: 'Calculate bi-weekly gross pay for salaried employees',
      businessLogic:
        `grossPay = baseSalary / ${PAYROLL_CONSTANTS.PERIODS_PER_YEAR}\n` +
        `regularHours = ${PAYROLL_CONSTANTS.STANDARD_HOURS_PER_PERIOD} (standard)\n` +
        `overtimePay = 0 (salaried employees are exempt from OT)`,
      inputs: [
        { name: 'baseSalary', type: 'number', description: 'Annual base salary', cobolField: 'EMP-BASE-SALARY', constraints: ['> 0'] },
        { name: 'periodsPerYear', type: 'number', description: 'Pay periods per year', cobolField: 'WS-PERIODS-PER-YEAR', constraints: ['= 26'] },
      ],
      outputs: [
        { name: 'grossPay', type: 'number', description: 'Bi-weekly gross pay', constraints: ['> 0', 'rounded to 2 decimal places'] },
        { name: 'regularHours', type: 'number', description: 'Standard hours per period', constraints: [`= ${PAYROLL_CONSTANTS.STANDARD_HOURS_PER_PERIOD}`] },
        { name: 'overtimeHours', type: 'number', description: 'Overtime hours', constraints: ['= 0'] },
      ],
      invariants: [
        'Salaried employees receive full period pay regardless of hours worked',
        'No overtime applies to salaried employees',
        `Biweekly amount = annual ÷ ${PAYROLL_CONSTANTS.PERIODS_PER_YEAR} (rounded)`,
      ],
      edgeCases: [
        { scenario: 'Mid-period hire', condition: 'hire date within pay period', expectedBehavior: 'Prorate by remaining days (not implemented in COBOL — emit warning)' },
        { scenario: 'Zero base salary', condition: 'baseSalary = 0', expectedBehavior: 'grossPay = 0; emit validation warning' },
      ],
    }),
  },

  '2120-CALC-HOURLY-GROSS': {
    boundedContext: 'GrossPayCalculation',
    aggregate: 'GrossPayCalculator',
    serviceMethod: 'calculateHourlyGross',
    buildSpec: (_para) => ({
      description: 'Calculate gross pay for hourly employees with overtime',
      businessLogic:
        `if totalHours > ${PAYROLL_CONSTANTS.OT_THRESHOLD_HOURS}:\n` +
        `  overtimeHours = totalHours - ${PAYROLL_CONSTANTS.OT_THRESHOLD_HOURS}\n` +
        `  regularHours  = ${PAYROLL_CONSTANTS.OT_THRESHOLD_HOURS}\n` +
        `else:\n` +
        `  regularHours = totalHours; overtimeHours = 0\n` +
        `regularPay  = regularHours  × hourlyRate\n` +
        `overtimePay = overtimeHours × overtimeRate × ${PAYROLL_CONSTANTS.OT_MULTIPLIER}\n` +
        `grossPay    = regularPay + overtimePay`,
      inputs: [
        { name: 'totalHours', type: 'number', description: 'Total hours worked in pay period', cobolField: 'WS-TOTAL-HOURS', constraints: ['>= 0', '<= 336 (14 days × 24h)'] },
        { name: 'hourlyRate', type: 'number', description: 'Regular hourly rate', cobolField: 'EMP-HOURLY-RATE', constraints: ['> 0'] },
        { name: 'overtimeRate', type: 'number', description: 'Overtime base rate (× 1.5)', cobolField: 'EMP-OVERTIME-RATE', constraints: ['> 0'] },
      ],
      outputs: [
        { name: 'regularHours', type: 'number', description: 'Hours at regular rate', constraints: [`<= ${PAYROLL_CONSTANTS.OT_THRESHOLD_HOURS}`] },
        { name: 'overtimeHours', type: 'number', description: 'Hours at OT rate', constraints: ['>= 0'] },
        { name: 'regularPay', type: 'number', description: 'Regular earnings' },
        { name: 'overtimePay', type: 'number', description: 'Overtime earnings' },
        { name: 'grossPay', type: 'number', description: 'Total gross pay' },
      ],
      invariants: [
        `Overtime threshold is ${PAYROLL_CONSTANTS.OT_THRESHOLD_HOURS} hours per period`,
        `Overtime rate multiplier is ${PAYROLL_CONSTANTS.OT_MULTIPLIER}×`,
        'grossPay = regularPay + overtimePay (always)',
      ],
      edgeCases: [
        { scenario: 'Exactly at threshold', condition: `totalHours = ${PAYROLL_CONSTANTS.OT_THRESHOLD_HOURS}`, expectedBehavior: 'overtimeHours = 0; no OT premium' },
        { scenario: 'Zero hours', condition: 'totalHours = 0', expectedBehavior: 'grossPay = 0; valid for unpaid leave' },
        { scenario: 'Very high hours', condition: 'totalHours > 168', expectedBehavior: 'Reject — exceeds 7-day maximum' },
      ],
    }),
  },

  '2210-CALC-FEDERAL-TAX': {
    boundedContext: 'TaxCalculation',
    aggregate: 'FederalTaxCalculator',
    serviceMethod: 'calculateFederalTax',
    buildSpec: (_para) => ({
      description: 'Progressive federal income tax via bracket table lookup with exemption offset',
      businessLogic:
        `exemptionAmt   = federalExemptions × ${PAYROLL_CONSTANTS.EXEMPTION_VALUE} ÷ ${PAYROLL_CONSTANTS.PERIODS_PER_YEAR}\n` +
        `taxableIncome  = max(0, periodGross - exemptionAmt)\n` +
        `bracket        = lookup(year, filingStatus, taxableIncome) → [incomeFrom, rate, baseAmount]\n` +
        `federalTax     = baseAmount + (taxableIncome - incomeFrom) × rate ÷ 100`,
      inputs: [
        { name: 'periodGross', type: 'number', description: 'Gross pay this period', constraints: ['>= 0'] },
        { name: 'federalExemptions', type: 'number', description: 'Number of W-4 allowances', cobolField: 'EMP-FEDERAL-EXEMPT', constraints: ['>= 0', '<= 99'] },
        { name: 'filingStatus', type: 'enum', description: 'Tax filing status', cobolField: 'EMP-MARITAL-STATUS', enumValues: ['S', 'M', 'H'] },
        { name: 'taxYear', type: 'number', description: 'Calendar year for bracket lookup', constraints: ['YYYY format'] },
      ],
      outputs: [
        { name: 'taxableIncome', type: 'number', description: 'Income after exemptions', constraints: ['>= 0'] },
        { name: 'federalTax', type: 'number', description: 'Federal withholding amount', constraints: ['>= 0'] },
      ],
      invariants: [
        'Taxable income is floored at zero (cannot be negative)',
        'Bracket lookup uses per-period income, not annualized',
        'VSAM TAX-TABLE-FILE is the source of truth for rates',
      ],
      edgeCases: [
        { scenario: 'High exemptions', condition: 'exemptionAmt > periodGross', expectedBehavior: 'taxableIncome = 0; federalTax = 0' },
        { scenario: 'Missing bracket', condition: 'no row found in TAX-TABLE-FILE', expectedBehavior: 'federalTax = 0 and emit W004 warning' },
        { scenario: 'Top bracket', condition: 'taxableIncome > all bracket ranges', expectedBehavior: 'Use bracket 7 (highest)' },
      ],
    }),
  },

  '2220-CALC-STATE-TAX': {
    boundedContext: 'TaxCalculation',
    aggregate: 'StateTaxCalculator',
    serviceMethod: 'calculateStateTax',
    buildSpec: (_para) => ({
      description: 'Flat-rate state income tax based on employee tax domicile state',
      businessLogic:
        Object.entries(STATE_TAX_RATES)
          .map(([state, rate]) => `${state}: stateTax = periodGross × ${rate}%`)
          .join('\n') +
        '\nOTHER: stateTax = periodGross × 5.0%  (fallback)',
      inputs: [
        { name: 'periodGross', type: 'number', description: 'Gross pay this period', constraints: ['>= 0'] },
        { name: 'taxState', type: 'enum', description: 'Employee state of tax domicile', cobolField: 'EMP-TAX-STATE', enumValues: Object.keys(STATE_TAX_RATES) },
      ],
      outputs: [
        { name: 'stateTax', type: 'number', description: 'State income tax withheld', constraints: ['>= 0'] },
      ],
      invariants: [
        'TX and FL have zero state income tax',
        'Unknown states fall back to 5.0% flat rate',
        'State rates are hardcoded — must move to configuration in Phase 3',
      ],
      edgeCases: [
        { scenario: 'No-tax state', condition: 'taxState in [TX, FL]', expectedBehavior: 'stateTax = 0.00 exactly' },
        { scenario: 'Unknown state', condition: 'taxState not in registry', expectedBehavior: 'Apply 5.0% fallback and emit W005 warning' },
      ],
    }),
  },

  '2230-CALC-FICA': {
    boundedContext: 'TaxCalculation',
    aggregate: 'FicaCalculator',
    serviceMethod: 'calculateFica',
    buildSpec: (_para) => ({
      description: 'FICA: Social Security (capped at wage base) + Medicare (with additional surcharge)',
      businessLogic:
        `ficaWages = ytdGross + periodGross\n` +
        `if ficaWages > SS_WAGE_BASE (${FICA_CONSTANTS.SS_WAGE_BASE}):\n` +
        `  if ytdGross >= SS_WAGE_BASE: socialSecurity = 0\n` +
        `  else: socialSecurity = (SS_WAGE_BASE - ytdGross) × ${FICA_CONSTANTS.SS_RATE}%\n` +
        `else:\n` +
        `  socialSecurity = periodGross × ${FICA_CONSTANTS.SS_RATE}%\n` +
        `medicare = periodGross × ${FICA_CONSTANTS.MEDICARE_RATE}%\n` +
        `if ficaWages > ${FICA_CONSTANTS.ADDITIONAL_MEDICARE_THRESHOLD}:\n` +
        `  medicare += periodGross × ${FICA_CONSTANTS.ADDITIONAL_MEDICARE_RATE}%`,
      inputs: [
        { name: 'periodGross', type: 'number', description: 'Gross pay this period', constraints: ['>= 0'] },
        { name: 'ytdGross', type: 'number', description: 'Year-to-date gross (before this period)', cobolField: 'WS-ANNUAL-GROSS-YTD', constraints: ['>= 0'] },
      ],
      outputs: [
        { name: 'socialSecurity', type: 'number', description: 'OASDI withholding', constraints: ['>= 0'] },
        { name: 'medicare', type: 'number', description: 'Medicare withholding (incl. additional)', constraints: ['>= 0'] },
      ],
      invariants: [
        `Social Security wage base cap: $${FICA_CONSTANTS.SS_WAGE_BASE.toLocaleString()}`,
        `SS rate: ${FICA_CONSTANTS.SS_RATE}% (employee share)`,
        `Additional Medicare: ${FICA_CONSTANTS.ADDITIONAL_MEDICARE_RATE}% over $${FICA_CONSTANTS.ADDITIONAL_MEDICARE_THRESHOLD.toLocaleString()} YTD`,
        'SS can be partially withheld in the wage-base crossing period',
      ],
      edgeCases: [
        { scenario: 'SS cap crossing period', condition: `ytdGross < SS_WAGE_BASE AND ytdGross + periodGross > SS_WAGE_BASE`, expectedBehavior: 'Prorate SS to remaining uncapped wages only' },
        { scenario: 'SS already capped', condition: `ytdGross >= SS_WAGE_BASE`, expectedBehavior: 'socialSecurity = 0' },
        { scenario: 'Additional Medicare trigger', condition: `ficaWages > $${FICA_CONSTANTS.ADDITIONAL_MEDICARE_THRESHOLD.toLocaleString()}`, expectedBehavior: `+${FICA_CONSTANTS.ADDITIONAL_MEDICARE_RATE}% on full period gross` },
      ],
    }),
  },

  '2310-CALC-HEALTH-DED': {
    boundedContext: 'BenefitsDeduction',
    aggregate: 'BenefitsCalculator',
    serviceMethod: 'calculateHealthDeduction',
    buildSpec: (_para) => ({
      description: 'Bi-weekly health insurance premium deduction based on plan type and coverage level',
      businessLogic:
        `PPO + MARRIED/HOH:  healthDed = ${BENEFIT_RATES.HEALTH_PPO_FAMILY} ÷ 26\n` +
        `PPO + SINGLE:       healthDed = ${BENEFIT_RATES.HEALTH_PPO_EMPLOYEE} ÷ 26\n` +
        `HMO + MARRIED/HOH:  healthDed = ${BENEFIT_RATES.HEALTH_HMO_FAMILY} ÷ 26\n` +
        `HMO + SINGLE:       healthDed = ${BENEFIT_RATES.HEALTH_HMO_EMPLOYEE} ÷ 26\n` +
        `WAIVED:             healthDed = 0`,
      inputs: [
        { name: 'healthPlan', type: 'enum', description: 'Health plan code', cobolField: 'EMP-HEALTH-PLAN', enumValues: ['PPO', 'HMO', 'WAIVED'] },
        { name: 'maritalStatus', type: 'enum', description: 'Marital/coverage tier', cobolField: 'EMP-MARITAL-STATUS', enumValues: ['SINGLE', 'MARRIED', 'HEAD_OF_HOUSEHOLD'] },
      ],
      outputs: [
        { name: 'healthDeduction', type: 'number', description: 'Per-period health premium', constraints: ['>= 0'] },
      ],
      invariants: [
        'MARRIED and HEAD_OF_HOUSEHOLD both qualify for family rate',
        'WAIVED employees pay zero premium',
        'All rates are annual / 26 (bi-weekly)',
      ],
      edgeCases: [
        { scenario: 'Head of household on HMO', condition: 'maritalStatus = HOH AND plan = HMO', expectedBehavior: 'Use family HMO rate (same as MARRIED)' },
      ],
    }),
  },

  '2350-CALC-UNION-DUES': {
    boundedContext: 'BenefitsDeduction',
    aggregate: 'BenefitsCalculator',
    serviceMethod: 'calculateUnionDues',
    buildSpec: (_para) => ({
      description: 'Fixed bi-weekly union dues deduction based on union affiliation code',
      businessLogic: Object.entries(UNION_DUES)
        .map(([code, amount]) => `${code}: unionDues = $${amount}`)
        .join('\n'),
      inputs: [
        { name: 'unionCode', type: 'enum', description: 'Union affiliation code', cobolField: 'EMP-UNION-CODE', enumValues: ['UAW', 'IBT', 'SEIU', 'NONE'] },
      ],
      outputs: [
        { name: 'unionDues', type: 'number', description: 'Fixed bi-weekly union dues', constraints: ['>= 0'] },
      ],
      invariants: ['Union dues are fixed amounts, not percentage-based'],
      edgeCases: [
        { scenario: 'Non-union employee', condition: 'unionCode = NONE or not in registry', expectedBehavior: 'unionDues = 0.00' },
      ],
    }),
  },

  '2340-CALC-401K-DED': {
    boundedContext: 'BenefitsDeduction',
    aggregate: 'BenefitsCalculator',
    serviceMethod: 'calculate401kDeduction',
    buildSpec: (_para) => ({
      description: '401(k) pre-tax contribution deducted as percentage of gross pay',
      businessLogic: `if 401kPercent > 0:\n  contribution = periodGross × 401kPercent ÷ 100`,
      inputs: [
        { name: 'periodGross', type: 'number', description: 'Gross pay this period', constraints: ['>= 0'] },
        { name: 'retirement401kPercent', type: 'number', description: 'Employee 401k election %', cobolField: 'EMP-401K-PERCENT', constraints: ['>= 0', '<= 100'] },
      ],
      outputs: [
        { name: 'retirement401kDeduction', type: 'number', description: '401(k) pre-tax deduction', constraints: ['>= 0'] },
      ],
      invariants: [
        'IRS annual limit not enforced in COBOL (must add in Phase 3)',
        '401k is pre-tax: reduces taxable income for federal/state (NOT implemented in COBOL — emit W006)',
      ],
      edgeCases: [
        { scenario: 'No 401k election', condition: '401kPercent = 0', expectedBehavior: 'contribution = 0; no deduction' },
        { scenario: 'IRS limit breach', condition: 'YTD contribution > $23,000', expectedBehavior: 'Cap and emit compliance warning (new behavior in Phase 3)' },
      ],
    }),
  },

  '2400-CALCULATE-NET-PAY': {
    boundedContext: 'PayrollOutput',
    aggregate: 'NetPayCalculator',
    serviceMethod: 'calculateNetPay',
    buildSpec: (_para) => ({
      description: 'Final net pay = gross minus all taxes and benefit deductions, floored at zero',
      businessLogic:
        `totalDeductions = federalTax + stateTax + socialSecurity + medicare\n` +
        `                + healthDed + dentalDed + visionDed + 401kDed + unionDues\n` +
        `netPay = max(0, grossPay - totalDeductions)`,
      inputs: [
        { name: 'grossPay', type: 'number', description: 'Period gross pay', constraints: ['>= 0'] },
        { name: 'federalTax', type: 'number', description: 'Federal withholding', constraints: ['>= 0'] },
        { name: 'stateTax', type: 'number', description: 'State withholding', constraints: ['>= 0'] },
        { name: 'socialSecurity', type: 'number', description: 'SS/OASDI withholding', constraints: ['>= 0'] },
        { name: 'medicare', type: 'number', description: 'Medicare withholding', constraints: ['>= 0'] },
        { name: 'totalBenefitDeductions', type: 'number', description: 'Sum of all benefit deductions', constraints: ['>= 0'] },
      ],
      outputs: [
        { name: 'netPay', type: 'number', description: 'Take-home pay', constraints: ['>= 0'] },
        { name: 'checkNumber', type: 'string', description: 'Sequential check number', constraints: ['> 0'] },
      ],
      invariants: [
        'Net pay is NEVER negative (floored at 0)',
        'Negative net pay condition is counted as an error in WS-RECORDS-ERR',
      ],
      edgeCases: [
        { scenario: 'Total deductions exceed gross', condition: 'totalDeductions > grossPay', expectedBehavior: 'netPay = 0; increment error counter; do NOT crash' },
      ],
    }),
  },
};

// ─── Rule Extractor orchestrator ─────────────────────────

export class RuleExtractor {
  extract(analysis: CobolAnalysisResult): DomainRuleSpec[] {
    const specs: DomainRuleSpec[] = [];

    for (const para of analysis.paragraphs) {
      const mapping = PARAGRAPH_MAP[para.name.toUpperCase()] ?? PARAGRAPH_MAP[para.name];
      if (!mapping) continue;

      const hint = analysis.businessRules.find(r => r.paragraph === para.name);

      const partial = mapping.buildSpec(para, hint ?? {
        ruleId: '', paragraph: para.name, category: 'CONTROL_FLOW',
        description: '', involvedDataItems: [],
        lineStart: para.lineStart, lineEnd: para.lineEnd, complexity: para.complexity,
      });

      specs.push({
        ruleId: hint?.ruleId ?? para.name,
        cobolParagraph: para.name,
        boundedContext: mapping.boundedContext,
        aggregateName: mapping.aggregate,
        serviceMethod: mapping.serviceMethod,
        description: partial.description ?? '',
        businessLogic: partial.businessLogic ?? '',
        inputs: partial.inputs ?? [],
        outputs: partial.outputs ?? [],
        invariants: partial.invariants ?? [],
        edgeCases: partial.edgeCases ?? [],
        cobolOrigin: {
          lineStart: para.lineStart,
          lineEnd: para.lineEnd,
          involvedDataItems: hint?.involvedDataItems ?? [],
          complexity: para.complexity,
        },
      });
    }

    return specs;
  }
}
