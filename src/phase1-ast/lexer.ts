// ============================================================
//  phase1-ast/lexer.ts — COBOL tokenizer / lexer
//  Tokenises raw COBOL source into a structured token stream
// ============================================================

export type TokenKind =
  | 'KEYWORD'
  | 'IDENTIFIER'
  | 'PICTURE'
  | 'NUMERIC_LITERAL'
  | 'STRING_LITERAL'
  | 'LEVEL_NUMBER'
  | 'OPERATOR'
  | 'DOT'
  | 'COMMENT'
  | 'BLANK'
  | 'EOF';

export interface Token {
  kind: TokenKind;
  value: string;
  line: number;
  col: number;
}

// COBOL reserved keywords that drive structural parsing
const COBOL_KEYWORDS = new Set([
  'IDENTIFICATION', 'ENVIRONMENT', 'DATA', 'PROCEDURE',
  'DIVISION', 'SECTION', 'PROGRAM-ID', 'AUTHOR',
  'DATE-WRITTEN', 'DATE-COMPILED',
  'CONFIGURATION', 'INPUT-OUTPUT', 'FILE-CONTROL', 'SELECT',
  'ASSIGN', 'TO', 'ORGANIZATION', 'IS', 'INDEXED', 'SEQUENTIAL',
  'RELATIVE', 'ACCESS', 'MODE', 'DYNAMIC', 'RANDOM',
  'RECORD', 'KEY', 'ALTERNATE', 'WITH', 'DUPLICATES',
  'FILE', 'STATUS', 'FD', 'SD', 'LABEL', 'RECORDS', 'ARE',
  'STANDARD', 'CONTAINS', 'CHARACTERS',
  'WORKING-STORAGE', 'LINKAGE',
  'PIC', 'PICTURE', 'VALUE', 'VALUES', 'REDEFINES', 'OCCURS',
  'TIMES', 'DEPENDING', 'ON', 'INDEXED', 'VARYING',
  'MOVE', 'COMPUTE', 'ADD', 'SUBTRACT', 'MULTIPLY', 'DIVIDE',
  'GIVING', 'ROUNDED', 'REMAINDER',
  'IF', 'ELSE', 'END-IF', 'THEN',
  'EVALUATE', 'WHEN', 'OTHER', 'END-EVALUATE', 'TRUE', 'FALSE',
  'PERFORM', 'UNTIL', 'VARYING', 'THRU', 'TIMES', 'END-PERFORM',
  'READ', 'WRITE', 'REWRITE', 'DELETE', 'START', 'OPEN', 'CLOSE',
  'INPUT', 'OUTPUT', 'I-O', 'EXTEND',
  'AT', 'END', 'NOT', 'INVALID', 'END-READ', 'END-WRITE',
  'ACCEPT', 'DISPLAY', 'STOP', 'RUN', 'CALL', 'USING',
  'FUNCTION', 'INSPECT', 'STRING', 'UNSTRING',
  'INITIALIZE', 'SET', 'GO', 'EXIT', 'RETURN',
  'NEXT', 'SENTENCE', 'CONTINUE', 'SPACES', 'SPACE',
  'ZEROS', 'ZEROES', 'ZERO', 'HIGH-VALUES', 'LOW-VALUES',
  'GREATER', 'LESS', 'EQUAL', 'THAN', 'OR', 'AND',
  'NOT', 'NEGATIVE', 'POSITIVE', 'NUMERIC', 'ALPHABETIC',
  'CORR', 'CORRESPONDING', 'FROM', 'BY',
]);

export class CobolLexer {
  private lines: string[];
  private tokens: Token[] = [];

  constructor(source: string) {
    // Normalize line endings
    this.lines = source.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  }

  tokenize(): Token[] {
    for (let lineIdx = 0; lineIdx < this.lines.length; lineIdx++) {
      const raw = this.lines[lineIdx];
      const lineNum = lineIdx + 1;

      // COBOL fixed format: cols 1-6 = sequence, col 7 = indicator
      // Cols 8-72 = content area A+B, cols 73+ = identification
      if (raw.length < 7) continue;

      const indicator = raw.length >= 7 ? raw[6] : ' ';

      // Comment line (col 7 = '*' or '/')
      if (indicator === '*' || indicator === '/') {
        this.tokens.push({
          kind: 'COMMENT',
          value: raw.slice(7).trim(),
          line: lineNum,
          col: 8,
        });
        continue;
      }

      // Content area: columns 7-71 (0-indexed: 7 to 72)
      const content = raw.length > 72 ? raw.slice(7, 72) : raw.slice(7);
      if (content.trim() === '') continue;

      this.tokenizeLine(content, lineNum);
    }

    this.tokens.push({ kind: 'EOF', value: '', line: this.lines.length, col: 0 });
    return this.tokens;
  }

  private tokenizeLine(content: string, line: number): void {
    let i = 0;
    while (i < content.length) {
      // Skip whitespace
      if (/\s/.test(content[i])) { i++; continue; }

      // Period
      if (content[i] === '.') {
        this.tokens.push({ kind: 'DOT', value: '.', line, col: i + 8 });
        i++;
        continue;
      }

      // String literal
      if (content[i] === "'" || content[i] === '"') {
        const quote = content[i];
        let j = i + 1;
        while (j < content.length && content[j] !== quote) j++;
        this.tokens.push({ kind: 'STRING_LITERAL', value: content.slice(i + 1, j), line, col: i + 8 });
        i = j + 1;
        continue;
      }

      // Level number (01, 02 ... 49, 66, 77, 88)
      const levelMatch = content.slice(i).match(/^(\d{1,2})(?=\s)/);
      if (levelMatch && /^(0[1-9]|[1-4][0-9]|66|77|88)$/.test(levelMatch[1])) {
        this.tokens.push({ kind: 'LEVEL_NUMBER', value: levelMatch[1], line, col: i + 8 });
        i += levelMatch[1].length;
        continue;
      }

      // Numeric literal
      const numMatch = content.slice(i).match(/^[-+]?\d+(\.\d+)?(?=[\s.,]|$)/);
      if (numMatch) {
        this.tokens.push({ kind: 'NUMERIC_LITERAL', value: numMatch[0], line, col: i + 8 });
        i += numMatch[0].length;
        continue;
      }

      // Identifier / keyword
      const wordMatch = content.slice(i).match(/^([A-Z0-9][A-Z0-9-]*)/i);
      if (wordMatch) {
        const word = wordMatch[1].toUpperCase();
        const kind: TokenKind = COBOL_KEYWORDS.has(word) ? 'KEYWORD' : 'IDENTIFIER';
        this.tokens.push({ kind, value: word, line, col: i + 8 });
        i += wordMatch[1].length;
        continue;
      }

      // Operators and misc
      if (/[+\-*/=<>()]/.test(content[i])) {
        this.tokens.push({ kind: 'OPERATOR', value: content[i], line, col: i + 8 });
        i++;
        continue;
      }

      i++;
    }
  }
}
