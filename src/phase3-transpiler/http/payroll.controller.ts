// ============================================================
//  phase3-transpiler/http/payroll.controller.ts
//  Express HTTP adapter — inbound port implementation
//  Maps HTTP requests → use cases → HTTP responses
// ============================================================

import { Router, Request, Response, NextFunction } from 'express';
import {
  CalculatePayrollRequestSchema,
  CalculateGrossRequestSchema,
  CalculateTaxRequestSchema,
  CalculateBenefitsRequestSchema,
} from '../../phase2-ddd/zod-schemas';
import { GrossPayService }          from '../domain/gross-pay.service';
import { TaxService }               from '../domain/tax.service';
import { BenefitsService }          from '../domain/benefits.service';
import { CalculatePayrollUseCase }  from '../use-cases/calculate-payroll.use-case';
import { InMemoryTaxBracketRepository } from '../adapters/in-memory-tax-bracket.repository';
import { InMemoryPayrollEventPublisher, InMemoryCheckNumberService } from '../adapters/in-memory.adapters';

// ─── Dependency wiring (replaces COBOL OPEN file statements)

const taxBracketRepo    = new InMemoryTaxBracketRepository();
const eventPublisher    = new InMemoryPayrollEventPublisher();
const checkNumberSvc    = new InMemoryCheckNumberService();
const payrollUseCase    = new CalculatePayrollUseCase(taxBracketRepo, eventPublisher, checkNumberSvc);
const grossPayService   = new GrossPayService();
const taxService        = new TaxService(taxBracketRepo);
const benefitsService   = new BenefitsService();

// ─── Error handler ────────────────────────────────────────

function handleError(err: unknown, res: Response): void {
  if (err instanceof Error) {
    res.status(422).json({ code: 'BUSINESS_RULE_VIOLATION', message: err.message });
  } else {
    res.status(500).json({ code: 'INTERNAL_ERROR', message: 'Unexpected error' });
  }
}

function zodError(err: unknown, res: Response): boolean {
  if (err && typeof err === 'object' && 'errors' in err) {
    res.status(400).json({ code: 'VALIDATION_ERROR', message: 'Request validation failed', errors: (err as { errors: unknown }).errors });
    return true;
  }
  return false;
}

// ─── Router ───────────────────────────────────────────────

export function createPayrollRouter(): Router {
  const router = Router();

  /**
   * POST /payroll/calculate
   * Full gross-to-net calculation — replaces entire PAYROLL-ENGINE flow
   */
  router.post('/calculate', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = CalculatePayrollRequestSchema.safeParse(req.body);
      if (!parsed.success) { zodError(parsed.error, res); return; }
      const result = await payrollUseCase.execute(parsed.data);
      res.status(200).json(result);
    } catch (err) {
      if (!zodError(err, res)) handleError(err, res);
    }
    next;
  });

  /**
   * POST /payroll/gross
   * GrossPayCalculation bounded context
   */
  router.post('/gross', async (req: Request, res: Response, _next: NextFunction) => {
    try {
      const parsed = CalculateGrossRequestSchema.safeParse(req.body);
      if (!parsed.success) { zodError(parsed.error, res); return; }
      const result = grossPayService.calculate(parsed.data.employee, parsed.data.timeCard);
      res.status(200).json(result);
    } catch (err) {
      handleError(err, res);
    }
  });

  /**
   * POST /payroll/tax
   * TaxCalculation bounded context
   */
  router.post('/tax', async (req: Request, res: Response, _next: NextFunction) => {
    try {
      const parsed = CalculateTaxRequestSchema.safeParse(req.body);
      if (!parsed.success) { zodError(parsed.error, res); return; }
      const result = await taxService.calculate(
        parsed.data.employee,
        parsed.data.periodGross,
        parsed.data.ytdGross,
        parsed.data.taxYear,
      );
      res.status(200).json(result);
    } catch (err) {
      handleError(err, res);
    }
  });

  /**
   * POST /payroll/benefits
   * BenefitsDeduction bounded context
   */
  router.post('/benefits', async (req: Request, res: Response, _next: NextFunction) => {
    try {
      const parsed = CalculateBenefitsRequestSchema.safeParse(req.body);
      if (!parsed.success) { zodError(parsed.error, res); return; }
      const result = benefitsService.calculate(parsed.data.employee, parsed.data.periodGross);
      res.status(200).json(result);
    } catch (err) {
      handleError(err, res);
    }
  });

  return router;
}

/**
 * GET /tax/brackets
 * Tax bracket read model
 */
export function createTaxRouter(): Router {
  const router = Router();
  router.get('/brackets', async (req: Request, res: Response, _next: NextFunction) => {
    try {
      const { year, filingStatus } = req.query;
      if (!year || !filingStatus) {
        res.status(400).json({ code: 'MISSING_PARAMS', message: 'year and filingStatus are required' });
        return;
      }
      const brackets = await taxService.listBrackets(
        Number(year),
        filingStatus as 'S' | 'M' | 'H',
      );
      res.status(200).json(brackets);
    } catch (err) {
      handleError(err, res);
    }
  });
  return router;
}

/** Expose the in-memory event publisher for testing */
export function getEventPublisher(): InMemoryPayrollEventPublisher {
  return eventPublisher;
}
