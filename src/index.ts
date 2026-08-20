// ============================================================
//  src/index.ts — Main entry point (starts the HTTP server)
// ============================================================

import { createApp } from './phase3-transpiler/http/app';

const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;
const app  = createApp();

app.listen(PORT, () => {
  console.log(`\nPAYROLL-ENGINE microservice running on http://localhost:${PORT}`);
  console.log('Transpiled from: PAYROLL-ENGINE.cbl (Legacy Systems Corp, 1987)\n');
});
