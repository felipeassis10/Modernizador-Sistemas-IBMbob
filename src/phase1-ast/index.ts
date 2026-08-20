// ============================================================
//  phase1-ast/index.ts — CLI entry point for Phase 1
// ============================================================

import * as path from 'path';
import { CobolAnalyzer } from './analyzer';
import { ReportGenerator } from './report-generator';

const args = process.argv.slice(2);
const targetFile = args.find(a => !a.startsWith('--')) ?? 'cobol-samples/PAYROLL-ENGINE.cbl';
const generateReport = args.includes('--report') || args.includes('--json');

const analyzer = new CobolAnalyzer();
const reporter = new ReportGenerator();

console.log(`\nAnalyzing: ${path.resolve(targetFile)}`);

try {
  const result = analyzer.analyze(targetFile);
  reporter.printConsoleReport(result);

  if (generateReport) {
    const outputPath = reporter.saveJsonReport(result, 'reports');
    console.log(`JSON report saved to: ${outputPath}\n`);
  }

  process.exit(result.errors.filter(e => e.severity === 'FATAL').length > 0 ? 1 : 0);
} catch (err) {
  console.error('Analysis failed:', err instanceof Error ? err.message : err);
  process.exit(1);
}
