// ============================================================
//  phase1-ast/business-rule-detector.ts
//  Heuristic engine that flags business rules from paragraphs
// ============================================================

import { Paragraph, BusinessRuleHint } from '../shared/types';
import { v4 as uuid } from 'uuid';

type RulePattern = {
  pattern: RegExp;
  category: BusinessRuleHint['category'];
  description: string;
};

const RULE_PATTERNS: RulePattern[] = [
  {
    pattern: /CALC.*TAX|TAX.*CALC|FEDERAL.*TAX|STATE.*TAX/i,
    category: 'TAX',
    description: 'Tax computation logic — maps to TaxCalculationService',
  },
  {
    pattern: /FICA|SOCIAL.?SEC|MEDICARE/i,
    category: 'FICA',
    description: 'FICA/OASDI payroll tax — SS wage base cap enforcement',
  },
  {
    pattern: /GROSS.*PAY|SALARY.*GROSS|HOURLY.*GROSS|CALC.*GROSS/i,
    category: 'PAYROLL',
    description: 'Gross pay computation — salaried / hourly / contract variants',
  },
  {
    pattern: /BENEFIT|HEALTH|DENTAL|VISION|401K|UNION/i,
    category: 'BENEFITS',
    description: 'Benefits deduction calculation — plan-based rate lookup',
  },
  {
    pattern: /NET.*PAY|CALC.*NET|COMPUTE.*NET/i,
    category: 'PAYROLL',
    description: 'Net pay finalisation — gross minus total deductions',
  },
  {
    pattern: /OVERTIME|OT.*/i,
    category: 'PAYROLL',
    description: 'Overtime calculation — 1.5× rate over threshold hours',
  },
  {
    pattern: /DEDUCTION|DEDUCT/i,
    category: 'DEDUCTION',
    description: 'General deduction aggregation pipeline',
  },
  {
    pattern: /VALIDATION|VALIDATE|STATUS.*CHECK|ERROR/i,
    category: 'VALIDATION',
    description: 'Input validation or error handling guard',
  },
  {
    pattern: /READ.*FILE|WRITE.*FILE|OPEN|CLOSE.*FILE/i,
    category: 'IO',
    description: 'File I/O operation — maps to Repository port in hexagonal arch',
  },
  {
    pattern: /BRACKET|TAX.*LOOK|LOOK.*TAX/i,
    category: 'TAX',
    description: 'Progressive tax bracket lookup — table-driven rate resolution',
  },
];

export class BusinessRuleDetector {
  detect(paragraphs: Paragraph[]): BusinessRuleHint[] {
    const hints: BusinessRuleHint[] = [];

    for (const para of paragraphs) {
      for (const { pattern, category, description } of RULE_PATTERNS) {
        const nameMatch = pattern.test(para.name);
        const stmtMatch = para.statements.some(s => pattern.test(s.raw));

        if (nameMatch || stmtMatch) {
          // Collect data items referenced in this paragraph's statements
          const involved = new Set<string>();
          para.statements.forEach(s => {
            // Extract identifiers that look like WS- or EMP- prefixed names
            const matches = s.raw.match(/\b(WS-[A-Z0-9-]+|EMP-[A-Z0-9-]+|PAY-[A-Z0-9-]+|TAX-[A-Z0-9-]+)\b/g);
            matches?.forEach(m => involved.add(m));
          });

          hints.push({
            ruleId: uuid(),
            paragraph: para.name,
            category,
            description,
            involvedDataItems: [...involved],
            lineStart: para.lineStart,
            lineEnd: para.lineEnd,
            complexity: para.complexity,
          });

          break; // One hint per paragraph per pass to avoid double-matching
        }
      }
    }

    return hints;
  }
}
