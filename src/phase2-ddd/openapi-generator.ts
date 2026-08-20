// ============================================================
//  phase2-ddd/openapi-generator.ts
//  Generates an OpenAPI 3.1 specification from the DDD domain
//  model. Produces a complete, valid openapi.yaml document.
// ============================================================

import { stringify } from 'yaml';
import * as fs from 'fs';
import * as path from 'path';
import { DomainRuleSpec } from './rule-extractor';

// ─── OpenAPI document type (minimal subset) ───────────────

interface OpenAPISpec {
  openapi: string;
  info: object;
  servers: object[];
  tags: object[];
  paths: Record<string, object>;
  components: { schemas: Record<string, object>; };
}

// ─── Schema builder helpers ───────────────────────────────

function numberSchema(description: string, constraints: string[] = []): object {
  return {
    type: 'number',
    format: 'double',
    description: constraints.length ? `${description}. Constraints: ${constraints.join('; ')}` : description,
  };
}

function stringSchema(description: string): object {
  return { type: 'string', description };
}

function enumSchema(description: string, values: string[]): object {
  return { type: 'string', enum: values, description };
}

function ref(name: string): object {
  return { $ref: `#/components/schemas/${name}` };
}

// ─── Reusable component schemas ───────────────────────────

const COMPONENT_SCHEMAS: Record<string, object> = {

  // ── Employee ───────────────────────────────────────────
  Employee: {
    type: 'object',
    description: 'Employee master record — maps from EMPLOYEE-FILE (EMP-* COBOL fields)',
    required: ['id', 'ssn', 'name', 'payType', 'taxState', 'maritalStatus'],
    properties: {
      id:               stringSchema('Unique employee identifier (EMP-ID)'),
      ssn:              { type: 'string', pattern: '^\\d{3}-\\d{2}-\\d{4}$', description: 'SSN (masked in responses)' },
      name:             ref('EmployeeName'),
      department:       stringSchema('Department code (EMP-DEPARTMENT)'),
      jobCode:          stringSchema('Job classification code (EMP-JOB-CODE)'),
      status:           enumSchema('Employment status', ['ACTIVE', 'INACTIVE', 'TERMINATED']),
      payType:          enumSchema('Pay type (EMP-PAY-TYPE)', ['SALARIED', 'HOURLY', 'CONTRACT']),
      baseSalary:       numberSchema('Annual base salary in USD (EMP-BASE-SALARY)', ['> 0 for SALARIED/CONTRACT']),
      hourlyRate:       numberSchema('Hourly rate (EMP-HOURLY-RATE)', ['> 0 for HOURLY']),
      overtimeRate:     numberSchema('OT base rate (EMP-OVERTIME-RATE; OT = rate × 1.5)', ['> 0 for HOURLY']),
      hireDate:         { type: 'string', format: 'date', description: 'Hire date (ISO-8601)' },
      taxState:         enumSchema('State of tax domicile', ['CA', 'NY', 'TX', 'FL', 'IL', 'OH']),
      federalExemptions: { type: 'integer', minimum: 0, maximum: 99, description: 'W-4 federal allowances (EMP-FEDERAL-EXEMPT)' },
      stateExemptions:  { type: 'integer', minimum: 0, maximum: 99, description: 'State allowances (EMP-STATE-EXEMPT)' },
      maritalStatus:    enumSchema('Marital / coverage status (EMP-MARITAL-STATUS)', ['SINGLE', 'MARRIED', 'HEAD_OF_HOUSEHOLD']),
      healthPlan:       enumSchema('Health plan code (EMP-HEALTH-PLAN)', ['PPO', 'HMO', 'WAIVED']),
      dentalPlan:       { type: 'boolean', description: 'Dental coverage enrolled (EMP-DENTAL-PLAN)' },
      visionPlan:       { type: 'boolean', description: 'Vision coverage enrolled (EMP-VISION-PLAN)' },
      retirement401kPercent: numberSchema('401(k) contribution percent (EMP-401K-PERCENT)', ['>= 0', '<= 100']),
      unionCode:        enumSchema('Union affiliation (EMP-UNION-CODE)', ['UAW', 'IBT', 'SEIU', 'NONE']),
    },
  },

  EmployeeName: {
    type: 'object',
    required: ['last', 'first'],
    properties: {
      last:          stringSchema('Last name (EMP-LAST-NAME)'),
      first:         stringSchema('First name (EMP-FIRST-NAME)'),
      middleInitial: { type: 'string', maxLength: 1, description: 'Middle initial (EMP-MIDDLE-INIT)' },
    },
  },

  // ── Time Card ─────────────────────────────────────────
  TimeCard: {
    type: 'object',
    description: 'Time card input — replaces COBOL ACCEPT from TIME-CARD-INPUT',
    required: ['employeeId', 'payPeriod', 'totalHours'],
    properties: {
      employeeId:  stringSchema('Employee ID reference'),
      payPeriod:   ref('PayPeriod'),
      totalHours:  numberSchema('Total hours worked this period', ['>= 0', '<= 336']),
    },
  },

  PayPeriod: {
    type: 'object',
    required: ['start', 'end', 'year', 'periodNumber'],
    properties: {
      start:        { type: 'string', format: 'date', description: 'Pay period start date' },
      end:          { type: 'string', format: 'date', description: 'Pay period end date' },
      year:         { type: 'integer', description: 'Calendar year' },
      periodNumber: { type: 'integer', minimum: 1, maximum: 26, description: 'Bi-weekly period number (1–26)' },
    },
  },

  // ── Request ───────────────────────────────────────────
  CalculatePayrollRequest: {
    type: 'object',
    description: 'Full payroll calculation request — combines EMPLOYEE-FILE + TIME-CARD-INPUT + YTD context',
    required: ['employee', 'timeCard', 'ytdGross', 'taxYear'],
    properties: {
      employee:   ref('Employee'),
      timeCard:   ref('TimeCard'),
      ytdGross:   numberSchema('Year-to-date gross before this period (WS-ANNUAL-GROSS-YTD)', ['>= 0']),
      taxYear:    { type: 'integer', description: 'Tax year for bracket lookup (TAX-TABLE-FILE key)' },
    },
  },

  // ── Result schemas ────────────────────────────────────
  GrossPayResult: {
    type: 'object',
    description: 'Output of GrossPayCalculation bounded context',
    required: ['employeeId', 'regularHours', 'overtimeHours', 'regularPay', 'overtimePay', 'grossPay'],
    properties: {
      employeeId:    stringSchema('Employee ID'),
      regularHours:  numberSchema('Hours at regular rate (PAY-REGULAR-HOURS)'),
      overtimeHours: numberSchema('Hours at OT rate (PAY-OVERTIME-HOURS)'),
      regularPay:    numberSchema('Regular earnings'),
      overtimePay:   numberSchema('Overtime earnings'),
      grossPay:      numberSchema('Total gross pay (PAY-GROSS)'),
    },
  },

  TaxResult: {
    type: 'object',
    description: 'Output of TaxCalculation bounded context',
    required: ['employeeId', 'taxableIncome', 'federalTax', 'stateTax', 'socialSecurity', 'medicare', 'totalTax'],
    properties: {
      employeeId:     stringSchema('Employee ID'),
      taxableIncome:  numberSchema('Income after exemptions (WS-TAXABLE-INCOME)'),
      federalTax:     numberSchema('Federal withholding (PAY-FEDERAL-TAX)'),
      stateTax:       numberSchema('State withholding (PAY-STATE-TAX)'),
      socialSecurity: numberSchema('OASDI withholding (PAY-SOCIAL-SEC)'),
      medicare:       numberSchema('Medicare withholding (PAY-MEDICARE)'),
      totalTax:       numberSchema('Sum of all taxes'),
    },
  },

  BenefitsResult: {
    type: 'object',
    description: 'Output of BenefitsDeduction bounded context',
    required: ['employeeId', 'healthDeduction', 'dentalDeduction', 'visionDeduction', 'retirement401kDeduction', 'unionDues', 'totalDeductions'],
    properties: {
      employeeId:              stringSchema('Employee ID'),
      healthDeduction:         numberSchema('Health premium deduction (PAY-HEALTH-DED)'),
      dentalDeduction:         numberSchema('Dental premium deduction (PAY-DENTAL-DED)'),
      visionDeduction:         numberSchema('Vision premium deduction (PAY-VISION-DED)'),
      retirement401kDeduction: numberSchema('401(k) contribution (PAY-401K-DED)'),
      unionDues:               numberSchema('Union dues deduction (PAY-UNION-DUES)'),
      totalDeductions:         numberSchema('Sum of all benefit deductions'),
    },
  },

  PayrollResult: {
    type: 'object',
    description: 'Complete payroll calculation result — replaces PAYROLL-RECORD (PAYFILE)',
    required: ['employeeId', 'payPeriod', 'checkNumber', 'gross', 'tax', 'benefits', 'netPay'],
    properties: {
      employeeId:  stringSchema('Employee ID (PAY-EMP-ID)'),
      payPeriod:   ref('PayPeriod'),
      checkNumber: stringSchema('Sequential check number (PAY-CHECK-NUM)'),
      gross:       ref('GrossPayResult'),
      tax:         ref('TaxResult'),
      benefits:    ref('BenefitsResult'),
      netPay:      numberSchema('Net take-home pay (PAY-NET)', ['>= 0']),
    },
  },

  PayrollCalculatedEvent: {
    type: 'object',
    description: 'Domain event emitted after successful payroll calculation',
    required: ['eventId', 'occurredAt', 'programId', 'payload'],
    properties: {
      eventId:    { type: 'string', format: 'uuid', description: 'Unique event identifier' },
      occurredAt: { type: 'string', format: 'date-time', description: 'Event timestamp (ISO-8601)' },
      programId:  { type: 'string', description: 'Originating program ID (PAYROLL-ENGINE — for traceability)' },
      payload:    ref('PayrollResult'),
    },
  },

  // ── Tax Bracket ───────────────────────────────────────
  TaxBracket: {
    type: 'object',
    description: 'Tax bracket record — maps from TAX-TABLE-FILE (TAX-* fields)',
    required: ['year', 'filingStatus', 'bracketNumber', 'incomeFrom', 'incomeTo', 'rate', 'baseAmount'],
    properties: {
      year:          { type: 'integer', description: 'Tax year (TAX-YEAR)' },
      filingStatus:  enumSchema('Filing status (TAX-FILING-STATUS)', ['S', 'M', 'H']),
      bracketNumber: { type: 'integer', minimum: 1, maximum: 7, description: 'Bracket index (TAX-BRACKET-NUM)' },
      incomeFrom:    numberSchema('Lower income bound (TAX-INCOME-FROM)'),
      incomeTo:      numberSchema('Upper income bound (TAX-INCOME-TO)'),
      rate:          numberSchema('Tax rate % (TAX-RATE)', ['>= 0', '<= 100']),
      baseAmount:    numberSchema('Fixed tax at bracket floor (TAX-BASE-AMOUNT)'),
    },
  },

  // ── Errors ────────────────────────────────────────────
  ErrorResponse: {
    type: 'object',
    required: ['code', 'message'],
    properties: {
      code:       stringSchema('Error code'),
      message:    stringSchema('Human-readable error description'),
      field:      stringSchema('Field that caused the error (for validation errors)'),
      traceId:    { type: 'string', format: 'uuid', description: 'Request trace ID' },
    },
  },
};

// ─── Path definitions ─────────────────────────────────────

function buildPaths(): Record<string, object> {
  return {
    '/payroll/calculate': {
      post: {
        operationId: 'calculatePayroll',
        summary: 'Calculate full gross-to-net payroll for one employee',
        description:
          'Orchestrates GrossPayCalculation → TaxCalculation → BenefitsDeduction → NetPayCalculation. ' +
          'Replaces the full PAYROLL-ENGINE.cbl PROCEDURE DIVISION flow.',
        tags: ['PayrollOutput'],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: ref('CalculatePayrollRequest') } },
        },
        responses: {
          '200': {
            description: 'Payroll calculated successfully',
            content: { 'application/json': { schema: ref('PayrollResult') } },
          },
          '400': { description: 'Validation error', content: { 'application/json': { schema: ref('ErrorResponse') } } },
          '422': { description: 'Business rule violation (e.g. negative net pay)', content: { 'application/json': { schema: ref('ErrorResponse') } } },
          '500': { description: 'Internal error', content: { 'application/json': { schema: ref('ErrorResponse') } } },
        },
      },
    },

    '/payroll/gross': {
      post: {
        operationId: 'calculateGrossPay',
        summary: 'Calculate gross pay only (GrossPayCalculation bounded context)',
        description: 'Replaces paragraphs 2100/2110/2120/2130. Handles SALARIED, HOURLY (with OT), and CONTRACT pay types.',
        tags: ['GrossPayCalculation'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['employee', 'timeCard'],
                properties: {
                  employee: ref('Employee'),
                  timeCard: ref('TimeCard'),
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Gross pay calculated', content: { 'application/json': { schema: ref('GrossPayResult') } } },
          '400': { description: 'Validation error', content: { 'application/json': { schema: ref('ErrorResponse') } } },
        },
      },
    },

    '/payroll/tax': {
      post: {
        operationId: 'calculateTax',
        summary: 'Calculate all taxes (TaxCalculation bounded context)',
        description: 'Replaces paragraphs 2200/2210/2211/2220/2230. Federal progressive + state flat + FICA.',
        tags: ['TaxCalculation'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['employee', 'periodGross', 'ytdGross', 'taxYear'],
                properties: {
                  employee:    ref('Employee'),
                  periodGross: numberSchema('Gross pay this period'),
                  ytdGross:    numberSchema('YTD gross before this period'),
                  taxYear:     { type: 'integer', description: 'Tax year for bracket lookup' },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Tax calculated', content: { 'application/json': { schema: ref('TaxResult') } } },
          '400': { description: 'Validation error', content: { 'application/json': { schema: ref('ErrorResponse') } } },
        },
      },
    },

    '/payroll/benefits': {
      post: {
        operationId: 'calculateBenefits',
        summary: 'Calculate benefit deductions (BenefitsDeduction bounded context)',
        description: 'Replaces paragraphs 2300/2310/2320/2330/2340/2350. Health/dental/vision/401k/union.',
        tags: ['BenefitsDeduction'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['employee', 'periodGross'],
                properties: {
                  employee:    ref('Employee'),
                  periodGross: numberSchema('Gross pay this period (for 401k% calculation)'),
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Benefits calculated', content: { 'application/json': { schema: ref('BenefitsResult') } } },
          '400': { description: 'Validation error', content: { 'application/json': { schema: ref('ErrorResponse') } } },
        },
      },
    },

    '/tax/brackets': {
      get: {
        operationId: 'getTaxBrackets',
        summary: 'List tax brackets for a given year and filing status',
        description: 'Reads from TAX-TABLE-FILE equivalent (TaxBracketRepository). Replaces 2211-LOOKUP-TAX-BRACKET.',
        tags: ['TaxCalculation'],
        parameters: [
          { name: 'year', in: 'query', required: true, schema: { type: 'integer' }, description: 'Tax year' },
          { name: 'filingStatus', in: 'query', required: true, schema: { type: 'string', enum: ['S', 'M', 'H'] }, description: 'Filing status' },
        ],
        responses: {
          '200': {
            description: 'Tax brackets for year+status',
            content: { 'application/json': { schema: { type: 'array', items: ref('TaxBracket') } } },
          },
          '404': { description: 'No brackets found', content: { 'application/json': { schema: ref('ErrorResponse') } } },
        },
      },
    },
  };
}

// ─── Generator ────────────────────────────────────────────

export class OpenApiGenerator {
  generate(_rules: DomainRuleSpec[]): OpenAPISpec {
    const contextTags = [
      { name: 'PayrollOutput', description: 'Full gross-to-net orchestration (replaces PAYROLL-ENGINE main loop)' },
      { name: 'GrossPayCalculation', description: 'Gross pay calculation — salaried, hourly (OT), contract (BC: GrossPayCalculation)' },
      { name: 'TaxCalculation', description: 'Federal progressive tax, state flat tax, FICA/Medicare (BC: TaxCalculation)' },
      { name: 'BenefitsDeduction', description: 'Health/dental/vision/401k/union deductions (BC: BenefitsDeduction)' },
    ];

    return {
      openapi: '3.1.0',
      info: {
        title: 'Payroll Engine API',
        version: '1.0.0',
        description:
          'Cloud-native REST API modernized from PAYROLL-ENGINE.cbl (Legacy Systems Corp, 1987). ' +
          'Implements gross-to-net payroll calculation as decomposed microservices ' +
          'following DDD Bounded Contexts and Clean Architecture.',
        contact: { name: 'COBOL Modernizer Pipeline', email: 'modernization@enterprise.io' },
        license: { name: 'MIT' },
      },
      servers: [
        { url: 'http://localhost:3000', description: 'Local development' },
        { url: 'https://api.payroll.enterprise.io/v1', description: 'Production' },
      ],
      tags: contextTags,
      paths: buildPaths(),
      components: { schemas: COMPONENT_SCHEMAS },
    };
  }

  writeYaml(spec: OpenAPISpec, outputDir: string): string {
    const filePath = path.join(outputDir, 'payroll-api.openapi.yaml');
    fs.writeFileSync(filePath, stringify(spec, { lineWidth: 120 }), 'utf-8');
    return filePath;
  }

  writeJson(spec: OpenAPISpec, outputDir: string): string {
    const filePath = path.join(outputDir, 'payroll-api.openapi.json');
    fs.writeFileSync(filePath, JSON.stringify(spec, null, 2), 'utf-8');
    return filePath;
  }
}
