// ============================================================
//  phase3-transpiler/use-cases/calculate-payroll.use-case.ts
//  Primary Use Case: full gross-to-net orchestration
//  Replaces PAYROLL-ENGINE.cbl 2000-PROCESS-EMPLOYEES flow
// ============================================================

import { v4 as uuid } from 'uuid';
import { round2 } from '../utils';
import {
  CalculatePayrollRequestDTO,
  PayrollResultDTO,
} from '../../phase2-ddd/zod-schemas';
import {
  ICalculatePayrollUseCase,
  IPayrollEventPublisher,
  ICheckNumberService,
} from '../ports';
import { GrossPayService }    from '../domain/gross-pay.service';
import { TaxService }         from '../domain/tax.service';
import { BenefitsService }    from '../domain/benefits.service';
import { ITaxBracketRepository } from '../ports';

export class CalculatePayrollUseCase implements ICalculatePayrollUseCase {
  private readonly grossPayService: GrossPayService;
  private readonly taxService: TaxService;
  private readonly benefitsService: BenefitsService;

  constructor(
    taxBracketRepo: ITaxBracketRepository,
    private readonly eventPublisher: IPayrollEventPublisher,
    private readonly checkNumberService: ICheckNumberService,
  ) {
    this.grossPayService  = new GrossPayService();
    this.taxService       = new TaxService(taxBracketRepo);
    this.benefitsService  = new BenefitsService();
  }

  /**
   * COBOL origin: 2000-PROCESS-EMPLOYEES
   *   PERFORM 2100-CALCULATE-GROSS-PAY
   *   PERFORM 2200-CALCULATE-TAXES
   *   PERFORM 2300-CALCULATE-BENEFITS
   *   PERFORM 2400-CALCULATE-NET-PAY
   *   PERFORM 2500-WRITE-PAYROLL-RECORD
   */
  async execute(request: CalculatePayrollRequestDTO): Promise<PayrollResultDTO> {
    const { employee, timeCard, ytdGross, taxYear } = request;

    // Step 1: Gross Pay (BC: GrossPayCalculation)
    const gross = this.grossPayService.calculate(employee, timeCard);

    // Step 2: Taxes (BC: TaxCalculation)
    const tax = await this.taxService.calculate(
      employee,
      gross.grossPay,
      ytdGross,
      taxYear,
    );

    // Step 3: Benefits (BC: BenefitsDeduction)
    const benefits = this.benefitsService.calculate(employee, gross.grossPay);

    // Step 4: Net Pay (2400-CALCULATE-NET-PAY)
    //   COMPUTE WS-NET-PAY-AMT = WS-PERIOD-GROSS - WS-TOTAL-DED
    //   IF WS-NET-PAY-AMT < ZERO MOVE ZERO TO WS-NET-PAY-AMT
    const totalDeductions = round2(tax.totalTax + benefits.totalDeductions);
    const netPay = Math.max(0, round2(gross.grossPay - totalDeductions));

    // Step 5: Get check number (replaces WS-CHECK-NUMBER sequential increment)
    const checkNumber = await this.checkNumberService.nextCheckNumber();

    const result: PayrollResultDTO = {
      employeeId:  employee.id,
      payPeriod:   timeCard.payPeriod,
      checkNumber,
      gross,
      tax,
      benefits,
      netPay,
    };

    // Step 6: Publish event (replaces WRITE PAYROLL-RECORD to PAYFILE)
    await this.eventPublisher.publish({
      eventId:    uuid(),
      occurredAt: new Date().toISOString(),
      programId:  'PAYROLL-ENGINE',
      payload:    result,
    });

    return result;
  }
}
