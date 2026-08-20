// ============================================================
//  phase2-ddd/index.ts — Phase 2 CLI entry point
//  Runs full DDD extraction, generates OpenAPI + Zod schemas
// ============================================================

import * as path from 'path';
import * as fs from 'fs';
import chalk from 'chalk';
import { CobolAnalyzer } from '../phase1-ast/analyzer';
import { RuleExtractor, DomainRuleSpec } from './rule-extractor';
import { OpenApiGenerator } from './openapi-generator';
import type { BoundedContext } from './domain-model';

const args = process.argv.slice(2);
const targetFile = args.find(a => !a.startsWith('--')) ?? 'cobol-samples/PAYROLL-ENGINE.cbl';

const analyzer     = new CobolAnalyzer();
const extractor    = new RuleExtractor();
const openApiGen   = new OpenApiGenerator();

// ─── Ensure output dirs ───────────────────────────────────

fs.mkdirSync('reports', { recursive: true });

// ─── Step 1: Phase 1 analysis ─────────────────────────────

console.log(`\n${chalk.bold.white('╔══════════════════════════════════════════════════════════╗')}`);
console.log(chalk.bold.white('║  COBOL MODERNIZER — Phase 2: DDD Extraction & OpenAPI     ║'));
console.log(chalk.bold.white('╚══════════════════════════════════════════════════════════╝'));
console.log(`\n${chalk.cyan('▸ Step 1: Running Phase 1 static analysis...')}`);

const analysis = analyzer.analyze(targetFile);
console.log(`  ${chalk.green('✔')} Analyzed ${analysis.paragraphs.length} paragraphs, ${analysis.workingStorageItems.length} WS groups`);

// ─── Step 2: DDD Rule Extraction ──────────────────────────

console.log(`\n${chalk.cyan('▸ Step 2: Extracting Domain Rules (DDD)...')}`);
const rules = extractor.extract(analysis);
console.log(`  ${chalk.green('✔')} Extracted ${rules.length} domain rule specifications\n`);

const hr = chalk.gray('─'.repeat(72));

// Group by bounded context
const byContext = new Map<BoundedContext, DomainRuleSpec[]>();
rules.forEach(r => {
  const list = byContext.get(r.boundedContext) ?? [];
  list.push(r);
  byContext.set(r.boundedContext, list);
});

byContext.forEach((contextRules, context) => {
  console.log(`${chalk.bold.yellow('● Bounded Context:')} ${chalk.bold.white(context)}`);
  console.log(hr);

  contextRules.forEach(rule => {
    console.log(`\n  ${chalk.cyan('◈')} ${chalk.bold(rule.aggregateName)}.${chalk.white(rule.serviceMethod)}()`);
    console.log(`    ${chalk.gray('COBOL:')} ${chalk.blue(rule.cobolParagraph)} (L${rule.cobolOrigin.lineStart}–${rule.cobolOrigin.lineEnd}, CC=${rule.cobolOrigin.complexity})`);
    console.log(`    ${chalk.gray('Desc :')} ${rule.description}`);

    if (rule.businessLogic) {
      console.log(`    ${chalk.gray('Logic:')}`);
      rule.businessLogic.split('\n').forEach(line =>
        console.log(`      ${chalk.white(line)}`)
      );
    }

    if (rule.invariants.length > 0) {
      console.log(`    ${chalk.gray('Invariants:')}`);
      rule.invariants.forEach(inv =>
        console.log(`      ${chalk.gray('•')} ${inv}`)
      );
    }

    if (rule.edgeCases.length > 0) {
      console.log(`    ${chalk.gray('Edge Cases:')}`);
      rule.edgeCases.forEach(ec =>
        console.log(`      ${chalk.yellow('⚡')} ${ec.scenario}: ${chalk.gray(ec.expectedBehavior)}`)
      );
    }

    if (rule.inputs.length > 0) {
      const inputStr = rule.inputs.map(i => `${chalk.white(i.name)}: ${chalk.gray(i.type)}`).join(', ');
      console.log(`    ${chalk.gray('Inputs :')} ${inputStr}`);
    }
    if (rule.outputs.length > 0) {
      const outStr = rule.outputs.map(o => `${chalk.white(o.name)}: ${chalk.gray(o.type)}`).join(', ');
      console.log(`    ${chalk.gray('Outputs:')} ${outStr}`);
    }
  });
  console.log('');
});

// ─── Step 3: Generate OpenAPI ─────────────────────────────

console.log(chalk.cyan('▸ Step 3: Generating OpenAPI 3.1 specification...'));
const spec = openApiGen.generate(rules);

const yamlPath = openApiGen.writeYaml(spec, 'reports');
const jsonPath = openApiGen.writeJson(spec, 'reports');
const routeCount = Object.keys(spec.paths).length;
const schemaCount = Object.keys(spec.components.schemas).length;

console.log(`  ${chalk.green('✔')} OpenAPI YAML → ${chalk.white(yamlPath)}`);
console.log(`  ${chalk.green('✔')} OpenAPI JSON → ${chalk.white(jsonPath)}`);
console.log(`  ${chalk.gray('Routes  :')} ${routeCount} endpoints across 4 bounded contexts`);
console.log(`  ${chalk.gray('Schemas :')} ${schemaCount} component schemas`);

// ─── Step 4: Domain Rule JSON report ─────────────────────

const rulesReportPath = path.join('reports', 'phase2-domain-rules.json');
fs.writeFileSync(rulesReportPath, JSON.stringify(rules, null, 2), 'utf-8');
console.log(`  ${chalk.green('✔')} Domain rules JSON → ${chalk.white(rulesReportPath)}`);

// ─── Step 5: Summary ──────────────────────────────────────

console.log(`\n${chalk.bold.white('╔══════ Phase 2 Summary ════════════════════════════════════╗')}`);
console.log(chalk.bold.white(`║  Bounded Contexts : ${String(byContext.size).padEnd(37)}║`));
console.log(chalk.bold.white(`║  Domain Rules     : ${String(rules.length).padEnd(37)}║`));
console.log(chalk.bold.white(`║  API Endpoints    : ${String(routeCount).padEnd(37)}║`));
console.log(chalk.bold.white(`║  DTO Schemas      : ${String(schemaCount).padEnd(37)}║`));
console.log(chalk.bold.white('╚══════════════════════════════════════════════════════════╝\n'));
