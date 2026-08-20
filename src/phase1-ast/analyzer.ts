// ============================================================
//  phase1-ast/analyzer.ts — Orchestrates the full Phase 1 pipeline
//  Lexer → Parser → Dependency Graph → Business Rules → Metrics
// ============================================================

import * as fs from 'fs';
import { CobolParser } from './parser';
import { DependencyGraphBuilder } from './dependency-graph';
import { BusinessRuleDetector } from './business-rule-detector';
import { MetricsCalculator } from './metrics-calculator';
import {
  CobolAnalysisResult, AnalysisError, AnalysisWarning,
} from '../shared/types';

export class CobolAnalyzer {
  private ruleDetector = new BusinessRuleDetector();
  private metricsCalc = new MetricsCalculator();

  analyze(filePath: string): CobolAnalysisResult {
    if (!fs.existsSync(filePath)) {
      throw new Error(`COBOL source file not found: ${filePath}`);
    }

    const source = fs.readFileSync(filePath, 'utf-8');
    const lines = source.split('\n');
    const totalLines = lines.length;

    // Count comment lines (col 7 = '*' or '/' in fixed format)
    const commentLines = lines.filter(l => l.length >= 7 && (l[6] === '*' || l[6] === '/')).length;
    const codeLines = totalLines - commentLines - lines.filter(l => l.trim() === '').length;

    // ── Phase 1a: Parse AST ─────────────────────────────
    const parser = new CobolParser(source);
    const ast = parser.parse();

    // ── Phase 1b: Build Dependency Graph ─────────────────
    const graphBuilder = new DependencyGraphBuilder(parser.paragraphs, parser.fileDescriptors);
    const dependencyGraph = graphBuilder.build();

    // ── Phase 1c: Detect Business Rules ───────────────────
    const businessRules = this.ruleDetector.detect(parser.paragraphs);

    // ── Phase 1d: Compute Metrics ─────────────────────────
    const metrics = this.metricsCalc.calculate(
      parser.paragraphs,
      parser.workingStorageItems,
      parser.fileDescriptors,
      totalLines,
      commentLines
    );

    // ── Phase 1e: Validate & emit warnings ────────────────
    const errors: AnalysisError[] = [];
    const warnings: AnalysisWarning[] = [];

    if (!ast.children.find(n => n.name === 'PROCEDURE')) {
      errors.push({
        code: 'E001',
        message: 'PROCEDURE DIVISION not found — cannot extract business logic.',
        severity: 'FATAL',
      });
    }

    if (parser.paragraphs.length === 0) {
      warnings.push({ code: 'W001', message: 'No paragraphs detected in PROCEDURE DIVISION.' });
    }

    if (metrics.cyclomaticComplexity > 80) {
      warnings.push({
        code: 'W002',
        message: `High cyclomatic complexity (${metrics.cyclomaticComplexity}) — consider decomposing before transpilation.`,
      });
    }

    parser.paragraphs.forEach(p => {
      if (p.calledBy.length === 0 && p.name !== dependencyGraph.entryPoint) {
        warnings.push({
          code: 'W003',
          message: `Dead paragraph detected: ${p.name} is never called.`,
          lineNumber: p.lineStart,
        });
      }
    });

    return {
      programId: parser.programId,
      author: parser.author,
      dateWritten: parser.dateWritten,
      sourceFile: filePath,
      totalLines,
      commentLines,
      codeLines,
      divisions: {
        identification: !!ast.children.find(n => n.name === 'IDENTIFICATION'),
        environment: !!ast.children.find(n => n.name === 'ENVIRONMENT'),
        data: !!ast.children.find(n => n.name === 'DATA'),
        procedure: !!ast.children.find(n => n.name === 'PROCEDURE'),
      },
      fileDescriptors: parser.fileDescriptors,
      workingStorageItems: parser.workingStorageItems,
      paragraphs: parser.paragraphs,
      dependencyGraph,
      ast,
      metrics,
      businessRules,
      errors,
      warnings,
    };
  }
}
