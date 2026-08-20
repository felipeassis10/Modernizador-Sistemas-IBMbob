// ============================================================
//  phase1-ast/parser.ts — COBOL structural parser
//  Builds a typed AST from the COBOL token stream
// ============================================================

import { v4 as uuid } from 'uuid';
import {
  ASTNode, ASTNodeType, DataItem, CobolDataType,
  FileDescriptor, Paragraph, Statement, ConditionName,
  CallType,
} from '../shared/types';
import { Token, CobolLexer } from './lexer';

// ─── Utility helpers ─────────────────────────────────────

function makeNode(
  type: ASTNodeType,
  name: string,
  lineStart: number,
  lineEnd: number,
  raw: string,
  meta: Record<string, unknown> = {}
): ASTNode {
  return { id: uuid(), type, name, lineStart, lineEnd, raw, children: [], metadata: meta };
}

function parsePicture(pic: string): {
  dataType: CobolDataType;
  byteLength: number;
  decimalPlaces: number;
  isSigned: boolean;
} {
  const upper = pic.toUpperCase().replace(/\((\d+)\)/g, (_, n) => '1'.repeat(Number(n)));
  const isSigned = upper.startsWith('S');
  const stripped = upper.replace(/^S/, '');

  let dataType: CobolDataType = 'ALPHANUMERIC';
  let byteLength = 0;
  let decimalPlaces = 0;

  if (/^9+V?9*$/.test(stripped)) {
    dataType = 'NUMERIC';
    const parts = stripped.split('V');
    byteLength = parts[0].length + (parts[1]?.length ?? 0);
    decimalPlaces = parts[1]?.length ?? 0;
  } else if (/^X+$/.test(stripped)) {
    dataType = 'ALPHANUMERIC';
    byteLength = stripped.length;
  } else if (/^A+$/.test(stripped)) {
    dataType = 'ALPHABETIC';
    byteLength = stripped.length;
  } else if (/^[9ZB$,.*+\-CR/]+$/.test(stripped)) {
    dataType = 'NUMERIC_EDITED';
    byteLength = stripped.length;
  } else if (/^[XAB9Z,.*+\-/]+$/.test(stripped)) {
    dataType = 'ALPHANUMERIC_EDITED';
    byteLength = stripped.length;
  }

  return { dataType, byteLength, decimalPlaces, isSigned };
}

// ─── Parser class ─────────────────────────────────────────

export class CobolParser {
  private tokens: Token[];
  private pos = 0;

  // Collected artefacts
  public programId = 'UNKNOWN';
  public author = 'UNKNOWN';
  public dateWritten = 'UNKNOWN';
  public fileDescriptors: FileDescriptor[] = [];
  public workingStorageItems: DataItem[] = [];
  public paragraphs: Paragraph[] = [];
  public ast!: ASTNode;

  constructor(source: string) {
    const lexer = new CobolLexer(source);
    this.tokens = lexer.tokenize().filter(t => t.kind !== 'COMMENT' && t.kind !== 'BLANK');
  }

  // ─── Token navigation ─────────────────────────────────

  private peek(offset = 0): Token {
    const idx = this.pos + offset;
    return this.tokens[idx] ?? { kind: 'EOF', value: '', line: 0, col: 0 };
  }

  private consume(): Token {
    return this.tokens[this.pos++] ?? { kind: 'EOF', value: '', line: 0, col: 0 };
  }

  private match(...values: string[]): boolean {
    return values.some(v => this.peek().value.toUpperCase() === v.toUpperCase());
  }

  private consumeUntilDot(): string[] {
    const parts: string[] = [];
    while (this.peek().kind !== 'DOT' && this.peek().kind !== 'EOF') {
      parts.push(this.consume().value);
    }
    if (this.peek().kind === 'DOT') this.consume(); // eat dot
    return parts;
  }

  // ─── Entry point ──────────────────────────────────────

  parse(): ASTNode {
    const root = makeNode('PROGRAM', 'ROOT', 1, this.tokens[this.tokens.length - 1]?.line ?? 1, '');
    this.ast = root;

    while (this.peek().kind !== 'EOF') {
      const tok = this.peek();

      if (tok.value === 'IDENTIFICATION' && this.peek(1).value === 'DIVISION') {
        root.children.push(this.parseIdentificationDivision());
      } else if (tok.value === 'ENVIRONMENT' && this.peek(1).value === 'DIVISION') {
        root.children.push(this.parseEnvironmentDivision());
      } else if (tok.value === 'DATA' && this.peek(1).value === 'DIVISION') {
        root.children.push(this.parseDataDivision());
      } else if (tok.value === 'PROCEDURE' && this.peek(1).value === 'DIVISION') {
        root.children.push(this.parseProcedureDivision());
      } else {
        this.consume();
      }
    }

    return root;
  }

  // ─── IDENTIFICATION DIVISION ──────────────────────────

  private parseIdentificationDivision(): ASTNode {
    const lineStart = this.peek().line;
    this.consume(); // IDENTIFICATION
    this.consume(); // DIVISION
    if (this.peek().kind === 'DOT') this.consume();

    const node = makeNode('DIVISION', 'IDENTIFICATION', lineStart, lineStart, 'IDENTIFICATION DIVISION');

    while (this.peek().kind !== 'EOF' && !this.match('ENVIRONMENT', 'DATA', 'PROCEDURE')) {
      const key = this.peek().value.toUpperCase();
      this.consume();
      if (this.peek().kind === 'DOT') this.consume();

      if (key === 'PROGRAM-ID') {
        this.programId = this.peek().value;
        this.consume();
        if (this.peek().kind === 'DOT') this.consume();
        node.children.push(makeNode('SECTION', 'PROGRAM-ID', this.peek().line, this.peek().line, this.programId, { programId: this.programId }));
      } else if (key === 'AUTHOR') {
        const parts = this.consumeUntilDot();
        this.author = parts.join(' ');
      } else if (key === 'DATE-WRITTEN') {
        const parts = this.consumeUntilDot();
        this.dateWritten = parts.join(' ');
      }
    }

    return node;
  }

  // ─── ENVIRONMENT DIVISION ─────────────────────────────

  private parseEnvironmentDivision(): ASTNode {
    const lineStart = this.peek().line;
    this.consume(); // ENVIRONMENT
    this.consume(); // DIVISION
    if (this.peek().kind === 'DOT') this.consume();

    const node = makeNode('DIVISION', 'ENVIRONMENT', lineStart, lineStart, 'ENVIRONMENT DIVISION');

    while (this.peek().kind !== 'EOF' && !this.match('DATA', 'PROCEDURE')) {
      if (this.peek().value === 'SELECT') {
        const fd = this.parseSelectClause();
        if (fd) {
          this.fileDescriptors.push(fd);
          node.children.push(makeNode('FILE_DESCRIPTOR', fd.name, fd.lineNumber, fd.lineNumber, `SELECT ${fd.name}`, { fd }));
        }
      } else {
        this.consume();
      }
    }

    return node;
  }

  private parseSelectClause(): FileDescriptor | null {
    const lineNum = this.peek().line;
    this.consume(); // SELECT

    const name = this.peek().value;
    this.consume();

    const fd: FileDescriptor = {
      name,
      assignTo: '',
      organization: 'UNKNOWN',
      accessMode: 'UNKNOWN',
      alternateKeys: [],
      lineNumber: lineNum,
    };

    // Parse until next SELECT or end of FILE-CONTROL
    while (
      this.peek().kind !== 'EOF' &&
      !this.peek().value.match(/^(SELECT|DATA|PROCEDURE)$/)
    ) {
      const tok = this.consume();
      switch (tok.value.toUpperCase()) {
        case 'ASSIGN':
          this.consume(); // TO
          fd.assignTo = this.peek().value;
          this.consume();
          break;
        case 'ORGANIZATION':
          this.consume(); // IS
          fd.organization = this.peek().value as FileDescriptor['organization'];
          this.consume();
          break;
        case 'ACCESS':
          this.consume(); // MODE
          this.consume(); // IS
          fd.accessMode = this.peek().value as FileDescriptor['accessMode'];
          this.consume();
          break;
        case 'RECORD':
          if (this.peek().value === 'KEY') {
            this.consume(); // KEY
            this.consume(); // IS
            fd.recordKey = this.peek().value;
            this.consume();
          }
          break;
        case 'ALTERNATE':
          if (this.peek().value === 'RECORD') {
            this.consume(); // RECORD
            this.consume(); // KEY
            this.consume(); // IS
            fd.alternateKeys.push(this.peek().value);
            this.consume();
          }
          break;
        case 'FILE':
          if (this.peek().value === 'STATUS') {
            this.consume(); // STATUS
            this.consume(); // IS
            fd.fileStatus = this.peek().value;
            this.consume();
          }
          break;
      }

      if (this.peek().kind === 'DOT') {
        this.consume();
        break;
      }
    }

    return fd;
  }

  // ─── DATA DIVISION ────────────────────────────────────

  private parseDataDivision(): ASTNode {
    const lineStart = this.peek().line;
    this.consume(); // DATA
    this.consume(); // DIVISION
    if (this.peek().kind === 'DOT') this.consume();

    const node = makeNode('DIVISION', 'DATA', lineStart, lineStart, 'DATA DIVISION');

    while (this.peek().kind !== 'EOF' && !this.match('PROCEDURE')) {
      if (this.peek().value === 'FILE' && this.peek(1).value === 'SECTION') {
        node.children.push(this.parseFileSection());
      } else if (this.peek().value === 'WORKING-STORAGE' && this.peek(1).value === 'SECTION') {
        node.children.push(this.parseWorkingStorageSection());
      } else {
        this.consume();
      }
    }

    return node;
  }

  private parseFileSection(): ASTNode {
    const lineStart = this.peek().line;
    this.consume(); // FILE
    this.consume(); // SECTION
    if (this.peek().kind === 'DOT') this.consume();

    const node = makeNode('SECTION', 'FILE_SECTION', lineStart, lineStart, 'FILE SECTION');

    while (
      this.peek().kind !== 'EOF' &&
      !this.match('WORKING-STORAGE', 'PROCEDURE', 'LINKAGE')
    ) {
      if (this.peek().value === 'FD' || this.peek().value === 'SD') {
        this.consume(); // FD/SD
        const fdName = this.peek().value;
        this.consume();
        // skip FD clauses until we hit a level number
        while (
          this.peek().kind !== 'LEVEL_NUMBER' &&
          !this.match('FD', 'SD', 'WORKING-STORAGE', 'PROCEDURE') &&
          this.peek().kind !== 'EOF'
        ) {
          if (this.peek().kind === 'DOT') this.consume();
          else this.consume();
        }

        // Parse record structure (01 level)
        if (this.peek().kind === 'LEVEL_NUMBER' && this.peek().value === '01') {
          const record = this.parseDataItem('FILE');
          if (record) {
            // Associate record with matching FD
            const matchingFd = this.fileDescriptors.find(f => f.name === fdName);
            if (matchingFd) matchingFd.record = record;
            node.children.push(makeNode('DATA_ITEM', record.name, record.lineNumber, record.lineNumber, '', { item: record }));
          }
        }
      } else {
        this.consume();
      }
    }

    return node;
  }

  private parseWorkingStorageSection(): ASTNode {
    const lineStart = this.peek().line;
    this.consume(); // WORKING-STORAGE
    this.consume(); // SECTION
    if (this.peek().kind === 'DOT') this.consume();

    const node = makeNode('SECTION', 'WORKING_STORAGE', lineStart, lineStart, 'WORKING-STORAGE SECTION');

    while (
      this.peek().kind !== 'EOF' &&
      !this.match('PROCEDURE', 'LINKAGE')
    ) {
      if (this.peek().kind === 'LEVEL_NUMBER' && this.peek().value === '01') {
        const item = this.parseDataItem('WORKING_STORAGE');
        if (item) {
          this.workingStorageItems.push(item);
          node.children.push(makeNode('DATA_ITEM', item.name, item.lineNumber, item.lineNumber, '', { item }));
        }
      } else if (this.peek().kind === 'LEVEL_NUMBER' && this.peek().value === '77') {
        const item = this.parseDataItem('WORKING_STORAGE');
        if (item) {
          this.workingStorageItems.push(item);
          node.children.push(makeNode('DATA_ITEM', item.name, item.lineNumber, item.lineNumber, '', { item }));
        }
      } else {
        this.consume();
      }
    }

    return node;
  }

  private parseDataItem(section: DataItem['section']): DataItem | null {
    if (this.peek().kind !== 'LEVEL_NUMBER') return null;

    const levelToken = this.consume();
    const level = parseInt(levelToken.value, 10);
    const lineNumber = levelToken.line;

    if (this.peek().kind === 'EOF') return null;
    const name = this.consume().value;

    const item: DataItem = {
      level,
      name,
      dataType: 'GROUP',
      isGroup: true,
      children: [],
      conditionNames: [],
      lineNumber,
      section,
    };

    // Parse data item clauses on same logical line (until DOT)
    let rawPic: string | null = null;

    while (this.peek().kind !== 'DOT' && this.peek().kind !== 'EOF') {
      const tok = this.consume();

      switch (tok.value.toUpperCase()) {
        case 'PIC':
        case 'PICTURE': {
          if (this.peek().value === 'IS') this.consume();
          rawPic = this.peek().value;
          this.consume();
          break;
        }
        case 'VALUE': {
          if (this.peek().value === 'IS') this.consume();
          item.value = this.peek().value;
          this.consume();
          break;
        }
        case 'REDEFINES': {
          item.redefines = this.peek().value;
          this.consume();
          break;
        }
        case 'OCCURS': {
          item.occurs = parseInt(this.peek().value, 10);
          this.consume();
          break;
        }
      }
    }

    if (this.peek().kind === 'DOT') this.consume(); // eat dot

    if (rawPic) {
      const picInfo = parsePicture(rawPic);
      item.picture = rawPic;
      item.dataType = picInfo.dataType;
      item.byteLength = picInfo.byteLength;
      item.decimalPlaces = picInfo.decimalPlaces;
      item.isSigned = picInfo.isSigned;
      item.isGroup = false;
    }

    // Recursively collect child items (level > current level)
    while (
      this.peek().kind === 'LEVEL_NUMBER' &&
      parseInt(this.peek().value, 10) > level
    ) {
      const childLevel = parseInt(this.peek().value, 10);

      if (childLevel === 88) {
        // Condition name
        const cn = this.parseConditionName(lineNumber);
        if (cn) item.conditionNames.push(cn);
      } else {
        const child = this.parseDataItem(section);
        if (child) item.children.push(child);
      }
    }

    return item;
  }

  private parseConditionName(parentLine: number): ConditionName | null {
    if (this.peek().kind !== 'LEVEL_NUMBER' || this.peek().value !== '88') return null;

    const tok = this.consume(); // 88
    const name = this.consume().value;
    const lineNumber = tok.line || parentLine;

    // Consume until DOT
    let value = '';
    while (this.peek().kind !== 'DOT' && this.peek().kind !== 'EOF') {
      const t = this.consume();
      if (t.value === 'VALUE' || t.value === 'VALUES' || t.value === 'IS') continue;
      value = t.value;
    }
    if (this.peek().kind === 'DOT') this.consume();

    return { level: 88, name, value, lineNumber };
  }

  // ─── PROCEDURE DIVISION ───────────────────────────────

  private parseProcedureDivision(): ASTNode {
    const lineStart = this.peek().line;
    this.consume(); // PROCEDURE
    this.consume(); // DIVISION
    if (this.peek().kind === 'DOT') this.consume();

    const node = makeNode('DIVISION', 'PROCEDURE', lineStart, lineStart, 'PROCEDURE DIVISION');

    // Pre-scan: collect all paragraph names so the statement parser
    // knows when a new paragraph begins without consuming look-ahead tokens.
    const paragraphNames = this.prescanParagraphNames();

    while (this.peek().kind !== 'EOF') {
      const para = this.parseParagraph(paragraphNames);
      if (para) {
        this.paragraphs.push(para);
        const paraNode = makeNode(
          'PARAGRAPH',
          para.name,
          para.lineStart,
          para.lineEnd,
          para.name,
          { calls: para.calls, complexity: para.complexity }
        );
        para.statements.forEach(s => {
          paraNode.children.push(
            makeNode('STATEMENT', s.verb, s.lineNumber, s.lineNumber, s.raw, { verb: s.verb, operands: s.operands })
          );
        });
        node.children.push(paraNode);
      }
    }

    return node;
  }

  /**
   * Lookahead pass: scan remaining tokens from current position
   * to identify all IDENTIFIER.DOT pairs that represent paragraph headers.
   * Returns a Set of those names so statement parsing can use it as a
   * sentinel without consuming tokens.
   */
  private prescanParagraphNames(): Set<string> {
    const names = new Set<string>();
    // These are not paragraph names, they are COBOL keywords that can precede a DOT
    const notParagraphs = new Set([
      'END-IF', 'END-EVALUATE', 'END-PERFORM', 'END-READ', 'END-WRITE',
      'END-CALL', 'END-DIVIDE', 'END-MULTIPLY', 'END-SUBTRACT', 'END-ADD',
      'END-COMPUTE', 'END-STRING', 'RUN', 'STOP', 'STANDARD', 'CHARACTERS',
      'DUPLICATES', 'SENTENCE', 'CONTINUE', 'EXIT', 'SECTION', 'DIVISION',
    ]);

    for (let i = this.pos; i < this.tokens.length - 1; i++) {
      const cur = this.tokens[i];
      const nxt = this.tokens[i + 1];
      if (
        nxt.kind === 'DOT' &&
        (cur.kind === 'IDENTIFIER' || cur.kind === 'KEYWORD') &&
        !notParagraphs.has(cur.value.toUpperCase()) &&
        /^[A-Z0-9][A-Z0-9-]*$/.test(cur.value.toUpperCase())
      ) {
        names.add(cur.value.toUpperCase());
      }
    }
    return names;
  }

  private parseParagraph(paragraphNames: Set<string>): Paragraph | null {
    if (this.peek().kind === 'EOF') return null;

    // A paragraph header is: IDENTIFIER followed by DOT
    if (
      (this.peek().kind === 'IDENTIFIER' || this.peek().kind === 'KEYWORD') &&
      this.peek(1).kind === 'DOT'
    ) {
      const nameTok = this.consume();
      const name = nameTok.value.toUpperCase();
      this.consume(); // DOT

      const para: Paragraph = {
        name,
        lineStart: nameTok.line,
        lineEnd: 0,
        statements: [],
        calledBy: [],
        calls: [],
        complexity: 1,
      };

      // Collect statements until next paragraph header or EOF
      while (this.peek().kind !== 'EOF') {
        // Next paragraph boundary: an identifier that is a known paragraph name
        // followed by a DOT — but NOT an END-* terminator
        const isNextParagraph =
          (this.peek().kind === 'IDENTIFIER' || this.peek().kind === 'KEYWORD') &&
          this.peek(1).kind === 'DOT' &&
          paragraphNames.has(this.peek().value.toUpperCase()) &&
          this.peek().value.toUpperCase() !== name;

        if (isNextParagraph) break;

        const stmt = this.parseStatement();
        if (stmt) {
          para.statements.push(stmt);

          if (stmt.verb === 'PERFORM') {
            // Simple PERFORM <paragraph-name>
            const target = stmt.raw.replace(/^PERFORM\s+/i, '').split(/\s+/)[0];
            if (target && !/^(VARYING|UNTIL|TIMES|THRU|THROUGH)$/i.test(target)) {
              para.calls.push(target.toUpperCase());
            }
          }

          if (stmt.verb === 'EVALUATE') {
            // Extract all PERFORM calls inside WHEN clauses of the EVALUATE block
            const evalPerforms = stmt.raw.matchAll(/PERFORM\s+([A-Z0-9][A-Z0-9-]*)/gi);
            for (const m of evalPerforms) {
              para.calls.push(m[1].toUpperCase());
            }
          }

          if (stmt.verb === 'IF' || stmt.verb === 'EVALUATE' || stmt.verb === 'PERFORM') {
            para.complexity++;
          }
          if (stmt.verb === 'COMPUTE') para.complexity++;
        }
      }

      para.lineEnd = this.peek().line;
      return para;
    }

    // Skip unknown token
    this.consume();
    return null;
  }

  private parseStatement(): Statement | null {
    const tok = this.peek();
    if (tok.kind === 'EOF') return null;

    const verbMap: Record<string, CallType> = {
      PERFORM: 'PERFORM', CALL: 'CALL', READ: 'READ', WRITE: 'WRITE',
      EVALUATE: 'EVALUATE', IF: 'IF', COMPUTE: 'COMPUTE', MOVE: 'MOVE',
      ADD: 'ADD', SUBTRACT: 'SUBTRACT', MULTIPLY: 'MULTIPLY', DIVIDE: 'DIVIDE',
      ACCEPT: 'ACCEPT', DISPLAY: 'DISPLAY',
    };

    // Tokens that can start a new standalone statement (terminates current)
    const statementStarters = new Set([
      'PERFORM', 'MOVE', 'COMPUTE', 'ADD', 'SUBTRACT', 'MULTIPLY', 'DIVIDE',
      'IF', 'EVALUATE', 'READ', 'WRITE', 'REWRITE', 'DELETE', 'START',
      'OPEN', 'CLOSE', 'ACCEPT', 'DISPLAY', 'CALL', 'STOP', 'EXIT',
      'INITIALIZE', 'SET', 'INSPECT', 'STRING', 'UNSTRING', 'GO',
    ]);

    const verbKey = tok.value.toUpperCase();
    if (verbMap[verbKey]) {
      const verb = verbMap[verbKey];
      const lineNumber = tok.line;
      const raw: string[] = [];

      // For PERFORM: detect if it is an inline block (has UNTIL/TIMES/VARYING)
      // or a simple paragraph call (terminates before next verb or DOT)
      let depth = 0;
      let isBlock = false; // will become true for IF/EVALUATE/PERFORM UNTIL/etc.
      let firstToken = true;

      while (this.peek().kind !== 'EOF') {
        const t = this.peek();
        const val = t.value.toUpperCase();

        // Explicit terminator via END-* at current depth
        if (val.startsWith('END-') && depth === 0) {
          raw.push(this.consume().value);
          break;
        }

        // DOT terminates at depth 0
        if (t.kind === 'DOT' && depth === 0) {
          this.consume(); // eat the dot
          break;
        }

        // If this is the first token (the verb itself), consume and continue
        if (firstToken) {
          raw.push(this.consume().value);
          firstToken = false;
          continue;
        }

        // Block-opening keywords that require END-* matching
        if (val === 'UNTIL' || val === 'VARYING' || val === 'TIMES') {
          isBlock = true;
        }
        if ((val === 'IF' || val === 'EVALUATE') && depth === 0) {
          isBlock = true;
          depth++;
          raw.push(this.consume().value);
          continue;
        }
        if (val === 'PERFORM' && depth > 0) {
          // Nested PERFORM inside an IF/EVALUATE block — track depth via END-PERFORM
          raw.push(this.consume().value);
          continue;
        }

        // A new statement verb encountered at depth 0 without a dot:
        // This means the COBOL source uses implicit sentence boundaries.
        // Only break if this is NOT a block-style statement still open.
        if (
          depth === 0 &&
          !isBlock &&
          statementStarters.has(val) &&
          raw.length > 1 // we already have at least the verb + one operand
        ) {
          break; // leave the next verb for the next parseStatement call
        }

        // Depth tracking for IF/EVALUATE blocks
        if (val === 'IF' || val === 'EVALUATE') depth++;
        if (val.startsWith('END-')) depth = Math.max(0, depth - 1);

        raw.push(this.consume().value);
      }

      // Extract meaningful operands
      const operands: string[] = [];
      for (let i = 0; i < raw.length; i++) {
        const prev = raw[i - 1]?.toUpperCase();
        if (prev === 'PERFORM' || prev === 'CALL' || prev === 'FROM') {
          const candidate = raw[i];
          if (candidate && !/^(UNTIL|TIMES|VARYING|THRU|THROUGH)$/i.test(candidate)) {
            operands.push(candidate);
          }
        }
      }

      return { verb, raw: raw.join(' '), lineNumber, operands };
    }

    this.consume();
    return null;
  }
}
