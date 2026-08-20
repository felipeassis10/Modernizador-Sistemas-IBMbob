// ============================================================
//  phase1-ast/report-generator.ts
//  Renders the Phase 1 analysis report to ANSI console + JSON
// ============================================================

import * as fs from 'fs';
import * as path from 'path';
import chalk from 'chalk';
import { CobolAnalysisResult, DataItem } from '../shared/types';

export class ReportGenerator {
  printConsoleReport(result: CobolAnalysisResult): void {
    const hr = chalk.gray('─'.repeat(72));
    const section = (title: string) =>
      `\n${chalk.bold.cyan('▸ ' + title)}\n${hr}`;

    console.log('\n' + chalk.bold.white('╔══════════════════════════════════════════════════════════╗'));
    console.log(chalk.bold.white('║  COBOL MODERNIZER — Phase 1: Static Analysis Report      ║'));
    console.log(chalk.bold.white('╚══════════════════════════════════════════════════════════╝'));

    // ── Program Metadata ─────────────────────────────────
    console.log(section('PROGRAM METADATA'));
    console.log(`  ${chalk.yellow('Program ID  :')} ${chalk.white(result.programId)}`);
    console.log(`  ${chalk.yellow('Author      :')} ${chalk.white(result.author)}`);
    console.log(`  ${chalk.yellow('Date Written:')} ${chalk.white(result.dateWritten)}`);
    console.log(`  ${chalk.yellow('Source File :')} ${chalk.white(result.sourceFile)}`);
    console.log(`  ${chalk.yellow('Total Lines :')} ${chalk.white(result.totalLines.toString())} (${result.commentLines} comments, ${result.codeLines} code)`);

    // ── Divisions ─────────────────────────────────────────
    console.log(section('DIVISION INVENTORY'));
    const divs = result.divisions;
    (['identification', 'environment', 'data', 'procedure'] as const).forEach(d => {
      const present = divs[d];
      console.log(`  ${present ? chalk.green('✔') : chalk.red('✘')} ${d.toUpperCase()} DIVISION`);
    });

    // ── File Descriptors ──────────────────────────────────
    console.log(section(`FILE DESCRIPTORS (${result.fileDescriptors.length})`));
    result.fileDescriptors.forEach(fd => {
      console.log(`  ${chalk.magenta('◈')} ${chalk.white(fd.name)}`);
      console.log(`    ${chalk.gray('Assign:')} ${fd.assignTo}  ${chalk.gray('Org:')} ${fd.organization}  ${chalk.gray('Access:')} ${fd.accessMode}`);
      if (fd.recordKey) console.log(`    ${chalk.gray('Record Key:')} ${fd.recordKey}`);
      if (fd.alternateKeys.length) console.log(`    ${chalk.gray('Alt Keys:')} ${fd.alternateKeys.join(', ')}`);
      if (fd.fileStatus) console.log(`    ${chalk.gray('File Status Var:')} ${fd.fileStatus}`);
    });

    // ── Working Storage ───────────────────────────────────
    console.log(section(`WORKING-STORAGE SECTION (${result.workingStorageItems.length} groups)`));
    result.workingStorageItems.forEach(item => {
      const childInfo = item.isGroup ? chalk.gray(` [GROUP: ${item.children.length} children]`) : '';
      const pic = item.picture ? chalk.gray(` PIC ${item.picture}`) : '';
      const val = item.value ? chalk.gray(` VALUE=${item.value}`) : '';
      console.log(`  ${chalk.yellow('01')} ${chalk.white(item.name)}${pic}${val}${childInfo}`);
      if (item.isGroup && item.children.length > 0) {
        this.printDataChildren(item.children, 4);
      }
    });

    // ── Procedure Division ────────────────────────────────
    console.log(section(`PROCEDURE DIVISION (${result.paragraphs.length} paragraphs)`));
    result.paragraphs.forEach(p => {
      const stmtCount = p.statements.length;
      const callStr = p.calls.filter(Boolean).join(' → ');
      const cc = p.complexity;
      const ccColor = cc > 10 ? chalk.red : cc > 5 ? chalk.yellow : chalk.green;
      console.log(
        `  ${chalk.cyan(p.name.padEnd(36))} ` +
        `stmts:${chalk.white(String(stmtCount).padStart(3))} ` +
        `CC:${ccColor(String(cc).padStart(3))} ` +
        `L${p.lineStart}-${p.lineEnd}`
      );
      if (p.calls.filter(Boolean).length > 0) {
        console.log(`    ${chalk.gray('→ PERFORM:')} ${chalk.blue(callStr)}`);
      }
    });

    // ── Dependency Graph ──────────────────────────────────
    console.log(section('DEPENDENCY GRAPH'));
    console.log(`  ${chalk.yellow('Entry Point:')} ${chalk.white(result.dependencyGraph.entryPoint)}`);
    console.log(`  ${chalk.yellow('Root Nodes  :')} ${result.dependencyGraph.roots.join(', ')}`);
    console.log(`  ${chalk.yellow('Total Nodes :')} ${result.dependencyGraph.nodes.length}`);
    console.log(`  ${chalk.yellow('Total Edges :')} ${result.dependencyGraph.edges.length}`);

    console.log(`\n  ${chalk.cyan('Top Call Chains (longest first):')}`);
    result.dependencyGraph.callChains.slice(0, 8).forEach((chain, i) => {
      console.log(`  ${chalk.gray(String(i + 1).padStart(2) + '.')} ${chain.path.map(p => chalk.white(p)).join(chalk.gray(' → '))} ${chalk.gray(`(depth: ${chain.depth})`)}`);
    });

    // ── Business Rules ────────────────────────────────────
    console.log(section(`DETECTED BUSINESS RULES (${result.businessRules.length})`));
    const byCategory = new Map<string, typeof result.businessRules>();
    result.businessRules.forEach(r => {
      const list = byCategory.get(r.category) ?? [];
      list.push(r);
      byCategory.set(r.category, list);
    });

    byCategory.forEach((rules, category) => {
      console.log(`\n  ${chalk.bold.yellow('● ' + category)}`);
      rules.forEach(r => {
        console.log(`    ${chalk.white(r.paragraph.padEnd(36))} ${chalk.gray(r.description)}`);
        if (r.involvedDataItems.length > 0) {
          console.log(`    ${chalk.gray('  data items:')} ${r.involvedDataItems.slice(0, 6).join(', ')}`);
        }
      });
    });

    // ── Code Metrics ──────────────────────────────────────
    console.log(section('CODE METRICS'));
    const m = result.metrics;
    console.log(`  ${chalk.yellow('Cyclomatic Complexity :')} ${m.cyclomaticComplexity > 50 ? chalk.red(m.cyclomaticComplexity) : chalk.green(m.cyclomaticComplexity)}`);
    console.log(`  ${chalk.yellow('Lines of Code         :')} ${m.linesOfCode}`);
    console.log(`  ${chalk.yellow('Paragraph Count       :')} ${m.paragraphCount}`);
    console.log(`  ${chalk.yellow('Data Item Count       :')} ${m.dataItemCount}`);
    console.log(`  ${chalk.yellow('File Descriptors      :')} ${m.fileCount}`);
    console.log(`  ${chalk.yellow('COMPUTE Statements    :')} ${m.computeStatements}`);
    console.log(`  ${chalk.yellow('Conditional Branches  :')} ${m.conditionalBranches}`);
    console.log(`  ${chalk.yellow('Max PERFORM Depth     :')} ${m.performDepth}`);
    console.log(`  ${chalk.yellow('Avg Paragraph Length  :')} ${m.avgParagraphLength} lines`);

    // ── Errors / Warnings ─────────────────────────────────
    if (result.errors.length > 0) {
      console.log(section(`ERRORS (${result.errors.length})`));
      result.errors.forEach(e => console.log(`  ${chalk.red('✘')} [${e.code}] ${e.message}`));
    }
    if (result.warnings.length > 0) {
      console.log(section(`WARNINGS (${result.warnings.length})`));
      result.warnings.forEach(w => console.log(`  ${chalk.yellow('⚠')} [${w.code}] ${w.message}`));
    }

    console.log('\n' + hr + '\n');
  }

  private printDataChildren(items: DataItem[], indent: number): void {
    const pad = ' '.repeat(indent);
    for (const item of items.slice(0, 12)) {
      const pic = item.picture ? chalk.gray(` PIC ${item.picture}`) : '';
      const grp = item.isGroup ? chalk.gray(' [G]') : '';
      console.log(`${pad}${chalk.gray(String(item.level).padStart(2))} ${chalk.white(item.name)}${pic}${grp}`);
      if (item.conditionNames.length > 0) {
        item.conditionNames.forEach(cn => {
          console.log(`${pad}  ${chalk.gray('88')} ${chalk.blue(cn.name)} ${chalk.gray(`VALUE ${cn.value}`)}`);
        });
      }
    }
    if (items.length > 12) {
      console.log(`${pad}${chalk.gray(`... and ${items.length - 12} more`)}`);
    }
  }

  saveJsonReport(result: CobolAnalysisResult, outputDir: string): string {
    const filename = `phase1-analysis-${result.programId}.json`;
    const outputPath = path.join(outputDir, filename);
    // Exclude raw AST from JSON to keep it readable; keep all structured data
    const report = { ...result, ast: `[AST omitted — ${result.ast.children.length} division nodes]` };
    fs.writeFileSync(outputPath, JSON.stringify(report, null, 2), 'utf-8');
    return outputPath;
  }
}
