// ============================================================
//  phase3-transpiler/adapters/in-memory-tax-bracket.repository.ts
//  In-memory adapter (test double) for ITaxBracketRepository
//  Production would swap this for a DB/Redis adapter
// ============================================================

import { TaxBracketDTO } from '../../phase2-ddd/zod-schemas';
import { ITaxBracketRepository } from '../ports';

// US Federal 2024 tax brackets — replaces TAX-TABLE-FILE VSAM data
// Source: IRS Revenue Procedure 2023-34
const TAX_BRACKETS_2024: TaxBracketDTO[] = [
  // ── Single (S) ──────────────────────────────────────────
  { year: 2024, filingStatus: 'S', bracketNumber: 1, incomeFrom: 0,       incomeTo: 11600.99,  rate: 10.0000, baseAmount: 0 },
  { year: 2024, filingStatus: 'S', bracketNumber: 2, incomeFrom: 11601,   incomeTo: 47150.99,  rate: 12.0000, baseAmount: 1160.00 },
  { year: 2024, filingStatus: 'S', bracketNumber: 3, incomeFrom: 47151,   incomeTo: 100525.99, rate: 22.0000, baseAmount: 5426.00 },
  { year: 2024, filingStatus: 'S', bracketNumber: 4, incomeFrom: 100526,  incomeTo: 191950.99, rate: 24.0000, baseAmount: 17168.50 },
  { year: 2024, filingStatus: 'S', bracketNumber: 5, incomeFrom: 191951,  incomeTo: 243725.99, rate: 32.0000, baseAmount: 39110.50 },
  { year: 2024, filingStatus: 'S', bracketNumber: 6, incomeFrom: 243726,  incomeTo: 609350.99, rate: 35.0000, baseAmount: 55678.50 },
  { year: 2024, filingStatus: 'S', bracketNumber: 7, incomeFrom: 609351,  incomeTo: 999999999, rate: 37.0000, baseAmount: 183647.25 },
  // ── Married (M) ─────────────────────────────────────────
  { year: 2024, filingStatus: 'M', bracketNumber: 1, incomeFrom: 0,       incomeTo: 23200.99,  rate: 10.0000, baseAmount: 0 },
  { year: 2024, filingStatus: 'M', bracketNumber: 2, incomeFrom: 23201,   incomeTo: 94300.99,  rate: 12.0000, baseAmount: 2320.00 },
  { year: 2024, filingStatus: 'M', bracketNumber: 3, incomeFrom: 94301,   incomeTo: 201050.99, rate: 22.0000, baseAmount: 10852.00 },
  { year: 2024, filingStatus: 'M', bracketNumber: 4, incomeFrom: 201051,  incomeTo: 383900.99, rate: 24.0000, baseAmount: 34337.00 },
  { year: 2024, filingStatus: 'M', bracketNumber: 5, incomeFrom: 383901,  incomeTo: 487450.99, rate: 32.0000, baseAmount: 78221.00 },
  { year: 2024, filingStatus: 'M', bracketNumber: 6, incomeFrom: 487451,  incomeTo: 731200.99, rate: 35.0000, baseAmount: 111357.00 },
  { year: 2024, filingStatus: 'M', bracketNumber: 7, incomeFrom: 731201,  incomeTo: 999999999, rate: 37.0000, baseAmount: 196669.50 },
  // ── Head of Household (H) ───────────────────────────────
  { year: 2024, filingStatus: 'H', bracketNumber: 1, incomeFrom: 0,       incomeTo: 16550.99,  rate: 10.0000, baseAmount: 0 },
  { year: 2024, filingStatus: 'H', bracketNumber: 2, incomeFrom: 16551,   incomeTo: 63100.99,  rate: 12.0000, baseAmount: 1655.00 },
  { year: 2024, filingStatus: 'H', bracketNumber: 3, incomeFrom: 63101,   incomeTo: 100500.99, rate: 22.0000, baseAmount: 7241.00 },
  { year: 2024, filingStatus: 'H', bracketNumber: 4, incomeFrom: 100501,  incomeTo: 191950.99, rate: 24.0000, baseAmount: 15469.00 },
  { year: 2024, filingStatus: 'H', bracketNumber: 5, incomeFrom: 191951,  incomeTo: 243700.99, rate: 32.0000, baseAmount: 37417.00 },
  { year: 2024, filingStatus: 'H', bracketNumber: 6, incomeFrom: 243701,  incomeTo: 609350.99, rate: 35.0000, baseAmount: 53977.00 },
  { year: 2024, filingStatus: 'H', bracketNumber: 7, incomeFrom: 609351,  incomeTo: 999999999, rate: 37.0000, baseAmount: 181954.50 },
];

export class InMemoryTaxBracketRepository implements ITaxBracketRepository {
  async findBracket(
    year: number,
    filingStatus: 'S' | 'M' | 'H',
    taxableIncome: number,
  ): Promise<TaxBracketDTO | null> {
    const brackets = TAX_BRACKETS_2024.filter(
      b => b.year === year && b.filingStatus === filingStatus
    ).sort((a, b) => a.bracketNumber - b.bracketNumber);

    // Find the bracket where incomeFrom <= taxableIncome <= incomeTo
    // (mirrors the COBOL PERFORM-UNTIL loop)
    for (const bracket of brackets) {
      if (taxableIncome >= bracket.incomeFrom && taxableIncome <= bracket.incomeTo) {
        return bracket;
      }
    }
    // Fallback to the highest bracket if income exceeds all defined ranges
    return brackets[brackets.length - 1] ?? null;
  }

  async listBrackets(year: number, filingStatus: 'S' | 'M' | 'H'): Promise<TaxBracketDTO[]> {
    return TAX_BRACKETS_2024.filter(
      b => b.year === year && b.filingStatus === filingStatus
    ).sort((a, b) => a.bracketNumber - b.bracketNumber);
  }
}
