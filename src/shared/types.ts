// ============================================================
//  shared/types.ts — Cross-phase canonical type definitions
// ============================================================

export type CobolDataType =
  | 'NUMERIC'
  | 'ALPHANUMERIC'
  | 'ALPHABETIC'
  | 'NUMERIC_EDITED'
  | 'ALPHANUMERIC_EDITED'
  | 'GROUP'
  | 'CONDITION_NAME';

export type CobolSection =
  | 'IDENTIFICATION_DIVISION'
  | 'ENVIRONMENT_DIVISION'
  | 'DATA_DIVISION'
  | 'PROCEDURE_DIVISION'
  | 'FILE_SECTION'
  | 'WORKING_STORAGE_SECTION'
  | 'LINKAGE_SECTION';

export type CallType = 'PERFORM' | 'CALL' | 'READ' | 'WRITE' | 'EVALUATE' | 'IF' | 'COMPUTE' | 'MOVE' | 'ADD' | 'SUBTRACT' | 'MULTIPLY' | 'DIVIDE' | 'ACCEPT' | 'DISPLAY';

// ─── AST Node types ───────────────────────────────────────

export interface ASTNode {
  id: string;
  type: ASTNodeType;
  name: string;
  lineStart: number;
  lineEnd: number;
  raw: string;
  children: ASTNode[];
  metadata: Record<string, unknown>;
}

export type ASTNodeType =
  | 'PROGRAM'
  | 'DIVISION'
  | 'SECTION'
  | 'PARAGRAPH'
  | 'DATA_ITEM'
  | 'CONDITION_NAME'
  | 'FILE_DESCRIPTOR'
  | 'STATEMENT'
  | 'PERFORM'
  | 'EVALUATE'
  | 'IF_STATEMENT'
  | 'COMPUTE'
  | 'MOVE'
  | 'READ'
  | 'WRITE'
  | 'CALL'
  | 'ACCEPT'
  | 'DISPLAY';

// ─── Data model types ─────────────────────────────────────

export interface DataItem {
  level: number;
  name: string;
  picture?: string;
  dataType: CobolDataType;
  isGroup: boolean;
  occurs?: number;
  value?: string;
  redefines?: string;
  children: DataItem[];
  conditionNames: ConditionName[];
  lineNumber: number;
  byteLength?: number;
  isSigned?: boolean;
  decimalPlaces?: number;
  section: 'FILE' | 'WORKING_STORAGE' | 'LINKAGE';
}

export interface ConditionName {
  level: number;
  name: string;
  value: string;
  lineNumber: number;
}

// ─── Paragraph / Procedure model ──────────────────────────

export interface Paragraph {
  name: string;
  lineStart: number;
  lineEnd: number;
  statements: Statement[];
  calledBy: string[];
  calls: string[];
  complexity: number;
}

export interface Statement {
  verb: CallType;
  raw: string;
  lineNumber: number;
  operands: string[];
}

// ─── File descriptor model ────────────────────────────────

export interface FileDescriptor {
  name: string;
  assignTo: string;
  organization: 'INDEXED' | 'SEQUENTIAL' | 'RELATIVE' | 'UNKNOWN';
  accessMode: 'SEQUENTIAL' | 'RANDOM' | 'DYNAMIC' | 'UNKNOWN';
  recordKey?: string;
  alternateKeys: string[];
  fileStatus?: string;
  recordLength?: number;
  record?: DataItem;
  lineNumber: number;
}

// ─── Dependency graph ─────────────────────────────────────

export interface DependencyEdge {
  from: string;
  to: string;
  type: 'PERFORM' | 'CALL' | 'FILE_IO' | 'DATA_READ' | 'DATA_WRITE';
  lineNumber: number;
}

export interface DependencyGraph {
  nodes: string[];
  edges: DependencyEdge[];
  roots: string[];
  entryPoint: string;
  callChains: CallChain[];
}

export interface CallChain {
  path: string[];
  depth: number;
}

// ─── Full analysis result ─────────────────────────────────

export interface CobolAnalysisResult {
  programId: string;
  author: string;
  dateWritten: string;
  sourceFile: string;
  totalLines: number;
  commentLines: number;
  codeLines: number;
  divisions: {
    identification: boolean;
    environment: boolean;
    data: boolean;
    procedure: boolean;
  };
  fileDescriptors: FileDescriptor[];
  workingStorageItems: DataItem[];
  paragraphs: Paragraph[];
  dependencyGraph: DependencyGraph;
  ast: ASTNode;
  metrics: CodeMetrics;
  businessRules: BusinessRuleHint[];
  errors: AnalysisError[];
  warnings: AnalysisWarning[];
}

export interface CodeMetrics {
  cyclomaticComplexity: number;
  linesOfCode: number;
  paragraphCount: number;
  dataItemCount: number;
  fileCount: number;
  computeStatements: number;
  conditionalBranches: number;
  performDepth: number;
  avgParagraphLength: number;
}

export interface BusinessRuleHint {
  ruleId: string;
  paragraph: string;
  category: 'TAX' | 'BENEFITS' | 'PAYROLL' | 'VALIDATION' | 'IO' | 'CONTROL_FLOW' | 'FICA' | 'DEDUCTION';
  description: string;
  involvedDataItems: string[];
  lineStart: number;
  lineEnd: number;
  complexity: number;
}

export interface AnalysisError {
  code: string;
  message: string;
  lineNumber?: number;
  severity: 'FATAL' | 'ERROR';
}

export interface AnalysisWarning {
  code: string;
  message: string;
  lineNumber?: number;
}
