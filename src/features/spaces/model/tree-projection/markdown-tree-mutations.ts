import type { TreeDropPosition } from "../../../../shared/ui/tree-projection-geometry";
import type { MarkdownTreeBranch, MarkdownTreeDocument } from "./markdown-tree-parser";

function containsBranchId(branch: MarkdownTreeBranch, id: string): boolean {
  return branch.id === id || branch.children.some((child) => containsBranchId(child, id));
}

function removeBranch(
  branches: readonly MarkdownTreeBranch[],
  targetId: string,
): { readonly removed?: MarkdownTreeBranch | undefined; readonly remaining: MarkdownTreeBranch[] } {
  let removed: MarkdownTreeBranch | undefined;
  const remaining: MarkdownTreeBranch[] = [];
  for (const branch of branches) {
    if (branch.id === targetId) {
      removed = branch;
      continue;
    }
    const nested = removeBranch(branch.children, targetId);
    if (nested.removed) {
      removed = nested.removed;
      remaining.push({ ...branch, children: nested.remaining });
    } else {
      remaining.push(branch);
    }
  }
  return { removed, remaining };
}

function relevelBranch(branch: MarkdownTreeBranch, level: number): MarkdownTreeBranch {
  const clamped = Math.min(6, Math.max(1, level));
  return {
    ...branch,
    level: clamped,
    children: branch.children.map((child) => relevelBranch(child, clamped + 1)),
  };
}

interface RelativeInsertRequest {
  readonly targetId: string;
  readonly nodeToInsert: MarkdownTreeBranch;
  readonly position: TreeDropPosition;
  readonly parentLevel: number;
}

function insertRelativeToTarget(
  branches: readonly MarkdownTreeBranch[],
  request: RelativeInsertRequest,
): { readonly inserted: boolean; readonly branches: MarkdownTreeBranch[] } {
  let inserted = false;
  const next: MarkdownTreeBranch[] = [];
  for (const branch of branches) {
    if (branch.id === request.targetId) {
      inserted = true;
      if (request.position === "before") {
        next.push(relevelBranch(request.nodeToInsert, request.parentLevel + 1), branch);
      } else if (request.position === "after") {
        next.push(branch, relevelBranch(request.nodeToInsert, request.parentLevel + 1));
      } else {
        next.push({
          ...branch,
          children: [...branch.children, relevelBranch(request.nodeToInsert, branch.level + 1)],
        });
      }
      continue;
    }
    const nested = insertRelativeToTarget(branch.children, { ...request, parentLevel: branch.level });
    if (nested.inserted) {
      inserted = true;
      next.push({ ...branch, children: nested.branches });
    } else {
      next.push(branch);
    }
  }
  return { inserted, branches: next };
}

function nextHeadingIndex(doc: MarkdownTreeDocument): number {
  let maxIndex = -1;
  const visit = (list: readonly MarkdownTreeBranch[]) => {
    for (const branch of list) {
      maxIndex = Math.max(maxIndex, branch.headingIndex);
      visit(branch.children);
    }
  };
  visit(doc.branches);
  return maxIndex + 1;
}

function createEmptyBranch(doc: MarkdownTreeDocument, title: string): MarkdownTreeBranch {
  const index = nextHeadingIndex(doc);
  return {
    id: `md-branch-${index}`,
    title: title.trim() || "New Section",
    level: 1,
    body: "",
    headingIndex: index,
    citationIndices: [],
    staleCitationCount: 0,
    hasUncitedProse: false,
    children: [],
  };
}

export function moveMarkdownBranch(
  doc: MarkdownTreeDocument,
  sourceId: string,
  targetId: string,
  position: TreeDropPosition,
): MarkdownTreeDocument {
  if (sourceId === targetId) return doc;
  const { removed, remaining } = removeBranch(doc.branches, sourceId);
  if (!removed || containsBranchId(removed, targetId)) return doc;
  if (targetId === "__root__") {
    return { ...doc, branches: [...remaining, relevelBranch(removed, 1)] };
  }
  const inserted = insertRelativeToTarget(remaining, {
    targetId,
    nodeToInsert: removed,
    position,
    parentLevel: 0,
  });
  return inserted.inserted ? { ...doc, branches: inserted.branches } : doc;
}

export function insertMarkdownChildBranch(
  doc: MarkdownTreeDocument,
  parentId: string,
  title: string,
): { readonly doc: MarkdownTreeDocument; readonly branchId: string } {
  const newBranch = createEmptyBranch(doc, title);
  if (parentId === "__root__") {
    return { branchId: newBranch.id, doc: { ...doc, branches: [...doc.branches, newBranch] } };
  }
  const inserted = insertRelativeToTarget(doc.branches, {
    targetId: parentId,
    nodeToInsert: newBranch,
    position: "inside",
    parentLevel: 0,
  });
  return {
    branchId: newBranch.id,
    doc: inserted.inserted ? { ...doc, branches: inserted.branches } : doc,
  };
}

export function insertMarkdownSiblingBranch(
  doc: MarkdownTreeDocument,
  siblingId: string,
  title: string,
): { readonly doc: MarkdownTreeDocument; readonly branchId: string } {
  if (siblingId === "__root__") return insertMarkdownChildBranch(doc, "__root__", title);
  const newBranch = createEmptyBranch(doc, title);
  const inserted = insertRelativeToTarget(doc.branches, {
    targetId: siblingId,
    nodeToInsert: newBranch,
    position: "after",
    parentLevel: 0,
  });
  return {
    branchId: newBranch.id,
    doc: inserted.inserted ? { ...doc, branches: inserted.branches } : doc,
  };
}

function mapBranches(
  branches: readonly MarkdownTreeBranch[],
  mapper: (branch: MarkdownTreeBranch) => MarkdownTreeBranch,
): MarkdownTreeBranch[] {
  return branches.map((branch) => {
    const mapped = mapper(branch);
    return { ...mapped, children: mapBranches(mapped.children, mapper) };
  });
}

export function renameMarkdownBranch(
  doc: MarkdownTreeDocument,
  branchId: string,
  nextTitle: string,
): MarkdownTreeDocument {
  const trimmed = nextTitle.trim();
  if (!trimmed) return doc;
  if (branchId === "__root__") return { ...doc, title: trimmed };
  return {
    ...doc,
    branches: mapBranches(doc.branches, (branch) =>
      branch.id === branchId ? { ...branch, title: trimmed } : branch,
    ),
  };
}

export function deleteMarkdownBranch(doc: MarkdownTreeDocument, branchId: string): MarkdownTreeDocument {
  if (branchId === "__root__") return doc;
  return { ...doc, branches: removeBranch(doc.branches, branchId).remaining };
}
