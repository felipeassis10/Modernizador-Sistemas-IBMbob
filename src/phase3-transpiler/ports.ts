// ============================================================
//  phase3-transpiler/ports.ts
//  Hexagonal Architecture Port definitions (interfaces)
//  Inbound ports = Use Case interfaces
//  Outbound ports = Repository / Gateway interfaces
// ============================================================

import {
  CalculatePayrollRequestDTO,
  CalculateGrossRequestDTO,
  CalculateTaxRequestDTO,
  CalculateBenefitsRequestDTO,
  PayrollResultDTO,
  GrossPayResultDTO,
  TaxResultDTO,
  BenefitsResultDTO,
  TaxBracketDTO,
} from '../phase2-ddd/zod-schemas';

// ─── Inbound Ports (Use Cases) ────────────────────────────

export interface ICalculatePayrollUseCase {
  execute(request: CalculatePayrollRequestDTO): Promise<PayrollResultDTO>;
}

export interface ICalculateGrossPayUseCase {
  execute(request: CalculateGrossRequestDTO): Promise<GrossPayResultDTO>;
}

export interface ICalculateTaxUseCase {
  execute(request: CalculateTaxRequestDTO): Promise<TaxResultDTO>;
}

export interface ICalculateBenefitsUseCase {
  execute(request: CalculateBenefitsRequestDTO): Promise<BenefitsResultDTO>;
}

// ─── Outbound Ports (Repositories / Gateways) ────────────

export interface ITaxBracketRepository {
  /** Replaces VSAM random-read on TAX-TABLE-FILE (2211-LOOKUP-TAX-BRACKET) */
  findBracket(year: number, filingStatus: 'S' | 'M' | 'H', taxableIncome: number): Promise<TaxBracketDTO | null>;
  listBrackets(year: number, filingStatus: 'S' | 'M' | 'H'): Promise<TaxBracketDTO[]>;
}

export interface IPayrollEventPublisher {
  /** Replaces WRITE PAYROLL-RECORD to PAYFILE */
  publish(event: {
    eventId: string;
    occurredAt: string;
    programId: string;
    payload: PayrollResultDTO;
  }): Promise<void>;
}

export interface ICheckNumberService {
  /** Replaces sequential WS-CHECK-NUMBER increment */
  nextCheckNumber(): Promise<string>;
}
