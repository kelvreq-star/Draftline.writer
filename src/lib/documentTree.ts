import type { WritingDocument } from '../types/writing';

export interface DocumentTreeNode {
  doc: WritingDocument;
  level: 1 | 2 | 3;
  children: DocumentTreeNode[];
  branchWords: number;
  descendantCount: number;
}

export interface DocumentPathInfo {
  level: 1 | 2 | 3;
  level1: WritingDocument | null;
  level2: WritingDocument | null;
  level3: WritingDocument | null;
}

function compareDocsForTabs(a: WritingDocument, b: WritingDocument): number {
  const orderA = typeof a.sortOrder === 'number' ? a.sortOrder : 0;
  const orderB = typeof b.sortOrder === 'number' ? b.sortOrder : 0;
  if (orderA !== orderB) return orderA - orderB;
  const createdA = a.createdAt?.toMillis?.() ?? 0;
  const createdB = b.createdAt?.toMillis?.() ?? 0;
  if (createdA !== createdB) return createdA - createdB;
  return a.title.localeCompare(b.title);
}

export function buildDocumentTree(docs: WritingDocument[]): {
  roots: DocumentTreeNode[];
  nodeMap: Record<string, DocumentTreeNode>;
  pathMap: Record<string, DocumentPathInfo>;
} {
  const sorted = [...docs].sort(compareDocsForTabs);
  const byId: Record<string, WritingDocument> = {};
  for (const d of sorted) {
    byId[d.id] = d;
  }

  // Group children safely, promoting orphans or >3-level items so nothing is hidden
  const childrenByParent: Record<string, WritingDocument[]> = { '': [] };
  for (const d of sorted) {
    childrenByParent[d.id] = [];
  }

  const getDepthInById = (docItem: WritingDocument): number => {
    let depth = 1;
    let current: WritingDocument | undefined = docItem;
    const seen = new Set<string>([docItem.id]);
    while (current?.parentId && byId[current.parentId] && !seen.has(current.parentId)) {
      seen.add(current.parentId);
      current = byId[current.parentId];
      depth += 1;
      if (depth >= 4) break;
    }
    return depth;
  };

  for (const d of sorted) {
    const rawParent = d.parentId && d.parentId !== d.id && byId[d.parentId] ? d.parentId : '';
    if (!rawParent) {
      childrenByParent[''].push(d);
      continue;
    }
    const depth = getDepthInById(d);
    if (depth <= 3) {
      childrenByParent[rawParent].push(d);
    } else {
      // Clamp level > 3 safely back under its level-2 parent
      const parentDoc = byId[rawParent];
      const clampedParent =
        parentDoc?.parentId && byId[parentDoc.parentId] ? parentDoc.parentId : '';
      childrenByParent[clampedParent].push(d);
    }
  }

  const nodeMap: Record<string, DocumentTreeNode> = {};
  const pathMap: Record<string, DocumentPathInfo> = {};

  const buildNode = (
    docItem: WritingDocument,
    level: 1 | 2 | 3,
    ancestors: { level1: WritingDocument | null; level2: WritingDocument | null }
  ): DocumentTreeNode => {
    const nextAncestors = {
      level1: level === 1 ? docItem : ancestors.level1,
      level2: level === 2 ? docItem : ancestors.level2,
    };

    const childDocs = level < 3 ? childrenByParent[docItem.id] ?? [] : [];
    const childLevel = (level + 1) as 2 | 3;
    const children = childDocs.map((child) => buildNode(child, childLevel, nextAncestors));

    const branchWords =
      (docItem.wordCount || 0) + children.reduce((sum, ch) => sum + ch.branchWords, 0);
    const descendantCount =
      children.length + children.reduce((sum, ch) => sum + ch.descendantCount, 0);

    const node: DocumentTreeNode = {
      doc: docItem,
      level,
      children,
      branchWords,
      descendantCount,
    };
    nodeMap[docItem.id] = node;
    pathMap[docItem.id] = {
      level,
      level1: level === 1 ? docItem : ancestors.level1,
      level2: level === 2 ? docItem : level === 3 ? ancestors.level2 : null,
      level3: level === 3 ? docItem : null,
    };
    return node;
  };

  const roots = (childrenByParent[''] ?? []).map((rootDoc) =>
    buildNode(rootDoc, 1, { level1: null, level2: null })
  );

  return { roots, nodeMap, pathMap };
}

export function getDescendantDocumentIds(rootId: string, docs: WritingDocument[]): string[] {
  const childrenMap: Record<string, string[]> = {};
  for (const d of docs) {
    const p = d.parentId || '';
    if (!childrenMap[p]) childrenMap[p] = [];
    childrenMap[p].push(d.id);
  }
  const result: string[] = [];
  const visited = new Set<string>([rootId]);
  const queue = [...(childrenMap[rootId] ?? [])];
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current)) continue;
    visited.add(current);
    result.push(current);
    for (const nextId of childrenMap[current] ?? []) {
      if (!visited.has(nextId)) queue.push(nextId);
    }
  }
  return result;
}

export function getSubtreeHeight(docId: string, nodeMap: Record<string, DocumentTreeNode>): number {
  const node = nodeMap[docId];
  if (!node || node.children.length === 0) return 1;
  return 1 + Math.max(...node.children.map((ch) => getSubtreeHeight(ch.doc.id, nodeMap)));
}

export function getAllowedParentOptions(
  docId: string,
  docs: WritingDocument[],
  nodeMap: Record<string, DocumentTreeNode>
): Array<{ id: string; label: string; level: 1 | 2 }> {
  const subtreeHeight = getSubtreeHeight(docId, nodeMap);
  if (subtreeHeight >= 3) {
    // Already spans 3 levels internally; must stay at Level 1
    return [];
  }
  const descendants = new Set(getDescendantDocumentIds(docId, docs));
  descendants.add(docId);

  const options: Array<{ id: string; label: string; level: 1 | 2 }> = [];
  const maxParentLevel = 3 - subtreeHeight; // 2 if leaf, 1 if has children
  for (const d of docs) {
    if (descendants.has(d.id)) continue;
    const node = nodeMap[d.id];
    if (!node || node.level > maxParentLevel) continue;
    const prefix = node.level === 2 ? '  ↳ ' : '';
    options.push({
      id: d.id,
      label: `${prefix}${d.title}`,
      level: node.level as 1 | 2,
    });
  }
  return options;
}
