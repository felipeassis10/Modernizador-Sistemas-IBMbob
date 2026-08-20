// ============================================================
//  phase3-transpiler/http/app.ts
//  Express application factory (replaces PAYROLL-ENGINE main)
//  COBOL origin: 0000-MAIN-CONTROL + 1000-INITIALIZATION
// ============================================================

import express from 'express';
import { createPayrollRouter, createTaxRouter } from './payroll.controller';

export function createApp(): express.Application {
  const app = express();

  app.use(express.json());

  // Health check (replaces 1000-INITIALIZATION file-open check)
  app.get('/health', (_req, res) => {
    res.json({ status: 'UP', programId: 'PAYROLL-ENGINE', version: '1.0.0' });
  });

  app.use('/payroll', createPayrollRouter());
  app.use('/tax',     createTaxRouter());

  return app;
}
