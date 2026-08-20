// ============================================================
//  phase1-ast/dependency-graph.ts
//  Builds a typed call-graph and dependency graph from the AST
// ============================================================

import {
  Paragraph, DependencyGraph, DependencyEdge, CallChain, FileDescriptor,
} from '../shared/types';

export class DependencyGraphBuilder {
  private paragraphs: Paragraph[];
  private fileDescriptors: FileDescriptor[];
  private graph: DependencyGraph;

  constructor(paragraphs: Paragraph[], fileDescriptors: FileDescriptor[]) {
    this.paragraphs = paragraphs;
    this.fileDescriptors = fileDescriptors;
    this.graph = {
      nodes: [],
      edges: [],
      roots: [],
      entryPoint: '',
      callChains: [],
    };
  }

  build(): DependencyGraph {
    this.buildNodes();
    this.buildCallEdges();
    this.buildFileIOEdges();
    this.resolveCalledBy();
    this.findRoots();
    this.buildCallChains();
    return this.graph;
  }

  private buildNodes(): void {
    this.graph.nodes = this.paragraphs.map(p => p.name);

    // Add file nodes
    this.fileDescriptors.forEach(fd => {
      if (!this.graph.nodes.includes(fd.name)) {
        this.graph.nodes.push(fd.name);
      }
    });
  }

  private buildCallEdges(): void {
    this.paragraphs.forEach(para => {
      para.calls
        .filter(Boolean)
        .forEach(target => {
          const edge: DependencyEdge = {
            from: para.name,
            to: target,
            type: 'PERFORM',
            lineNumber: para.lineStart,
          };
          // Avoid duplicates
          const exists = this.graph.edges.some(e => e.from === edge.from && e.to === edge.to && e.type === edge.type);
          if (!exists) this.graph.edges.push(edge);
        });

      // Detect CALL statements (external program calls)
      para.statements
        .filter(s => s.verb === 'CALL')
        .forEach(s => {
          this.graph.edges.push({
            from: para.name,
            to: s.operands[0] ?? 'UNKNOWN',
            type: 'CALL',
            lineNumber: s.lineNumber,
          });
        });
    });
  }

  private buildFileIOEdges(): void {
    this.paragraphs.forEach(para => {
      para.statements
        .filter(s => s.verb === 'READ' || s.verb === 'WRITE')
        .forEach(s => {
          // Extract file name from READ/WRITE statement operands
          const fileOperand = s.operands[0] ?? s.raw.split(' ')[1] ?? 'UNKNOWN';
          const matchingFd = this.fileDescriptors.find(fd =>
            fd.record?.name === fileOperand || fd.name === fileOperand
          );
          const target = matchingFd?.name ?? fileOperand;

          this.graph.edges.push({
            from: para.name,
            to: target,
            type: s.verb === 'READ' ? 'FILE_IO' : 'FILE_IO',
            lineNumber: s.lineNumber,
          });
        });
    });
  }

  private resolveCalledBy(): void {
    // Build reverse mapping
    const calledByMap = new Map<string, Set<string>>();
    this.graph.edges
      .filter(e => e.type === 'PERFORM')
      .forEach(e => {
        if (!calledByMap.has(e.to)) calledByMap.set(e.to, new Set());
        calledByMap.get(e.to)!.add(e.from);
      });

    this.paragraphs.forEach(para => {
      para.calledBy = [...(calledByMap.get(para.name) ?? [])];
    });
  }

  private findRoots(): void {
    // Roots = paragraphs not called by any other paragraph
    const calledSet = new Set(
      this.graph.edges.filter(e => e.type === 'PERFORM').map(e => e.to)
    );
    this.graph.roots = this.paragraphs
      .filter(p => !calledSet.has(p.name))
      .map(p => p.name);

    // Entry point is typically the first paragraph or 0000-MAIN / MAIN-CONTROL
    const mainCandidates = this.paragraphs.filter(p =>
      p.name.includes('MAIN') || p.name.includes('0000') || p.name.match(/^[A-Z0-9]{4}-MAIN/)
    );
    this.graph.entryPoint = mainCandidates[0]?.name ?? this.paragraphs[0]?.name ?? '';
  }

  private buildCallChains(): void {
    if (!this.graph.entryPoint) return;

    const visited = new Set<string>();
    const chains: CallChain[] = [];

    const dfs = (node: string, path: string[], depth: number) => {
      if (visited.has(node) || depth > 20) return;
      visited.add(node);
      const current = [...path, node];

      const children = this.graph.edges
        .filter(e => e.from === node && e.type === 'PERFORM')
        .map(e => e.to);

      if (children.length === 0) {
        chains.push({ path: current, depth: current.length });
      } else {
        children.forEach(child => dfs(child, current, depth + 1));
      }

      visited.delete(node); // allow different paths
    };

    dfs(this.graph.entryPoint, [], 0);
    // Sort by depth descending, keep top 20
    this.graph.callChains = chains.sort((a, b) => b.depth - a.depth).slice(0, 20);
  }
}
