// ============================================================
//  phase1-ast/metrics-calculator.ts
//  Computes software quality metrics from parsed artefacts
// ============================================================

import { Paragraph, DataItem, FileDescriptor, CodeMetrics } from '../shared/types';

export class MetricsCalculator {
  calculate(
    paragraphs: Paragraph[],
    workingStorage: DataItem[],
    fileDescriptors: FileDescriptor[],
    totalLines: number,
    commentLines: number
  ): CodeMetrics {
    const totalCC = paragraphs.reduce((sum, p) => sum + p.complexity, 0);
    const dataItemCount = this.countDataItems(workingStorage);

    const computeStatements = paragraphs.reduce(
      (sum, p) => sum + p.statements.filter(s => s.verb === 'COMPUTE').length,
      0
    );
    const conditionalBranches = paragraphs.reduce(
      (sum, p) => sum + p.statements.filter(s => s.verb === 'IF' || s.verb === 'EVALUATE').length,
      0
    );

    const performDepth = this.computeMaxPerformDepth(paragraphs);

    const avgParagraphLength = paragraphs.length > 0
      ? paragraphs.reduce((sum, p) => sum + (p.lineEnd - p.lineStart), 0) / paragraphs.length
      : 0;

    return {
      cyclomaticComplexity: totalCC,
      linesOfCode: totalLines - commentLines,
      paragraphCount: paragraphs.length,
      dataItemCount,
      fileCount: fileDescriptors.length,
      computeStatements,
      conditionalBranches,
      performDepth,
      avgParagraphLength: Math.round(avgParagraphLength * 10) / 10,
    };
  }

  private countDataItems(items: DataItem[], depth = 0): number {
    let count = 0;
    for (const item of items) {
      count++;
      if (item.children.length > 0) {
        count += this.countDataItems(item.children, depth + 1);
      }
      count += item.conditionNames.length;
    }
    return count;
  }

  private computeMaxPerformDepth(paragraphs: Paragraph[]): number {
    const callMap = new Map<string, string[]>();
    paragraphs.forEach(p => callMap.set(p.name, p.calls.filter(Boolean)));

    let maxDepth = 0;

    const dfs = (node: string, visited: Set<string>, depth: number) => {
      if (visited.has(node)) return;
      visited.add(node);
      maxDepth = Math.max(maxDepth, depth);
      const children = callMap.get(node) ?? [];
      for (const child of children) {
        dfs(child, new Set(visited), depth + 1);
      }
    };

    const mainPara = paragraphs.find(p => p.name.includes('MAIN') || p.name.includes('0000'));
    if (mainPara) {
      dfs(mainPara.name, new Set(), 0);
    }

    return maxDepth;
  }
}
