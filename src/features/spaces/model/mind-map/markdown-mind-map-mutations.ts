import {
  MIND_MAP_ROOT_ID,
  type MindMapBranch,
  type MindMapDocument,
  type MindMapDropPosition,
} from "./mind-map-document";

function clampHeadingLevel(level: number): number {
  return Math.min(6, Math.max(1, level));
}

function nextBranchId(doc: MindMapDocument): string {
  let maxIndex = -1;
  const walk = (branches: readonly MindMapBranch[]) => {
    for (const branch of branches) {
      const match = /^md-branch-(\d+)$/u.exec(branch.id);
      if (match) maxIndex = Math.max(maxIndex, Number.parseInt(match[1] ?? "-1", 10));
      maxIndex = Math.max(maxIndex, branch.headingIndex);
      walk(branch.children);
    }
  };
  walk(doc.branches);
  return `md-branch-${maxIndex + 1}`;
}

function createEmptyBranch(id: string, title: string, level: number): MindMapBranch {
  return {
    id,
    title: title.trim() || "New branch",
    level: clampHeadingLevel(level),
    body: "",
    bodyExcerpt: "",
    headingIndex: -1,
    citationIndices: [],
    staleCitationCount: 0,
    hasUncitedProse: false,
    children: [],
  };
}

function relevelBranch(branch: MindMapBranch, targetLevel: number): MindMapBranch {
  const level = clampHeadingLevel(targetLevel);
  return {
    ...branch,
    level,
    children: branch.children.map((child) => relevelBranch(child, level + 1)),
  };
}

function mapBranches(
  branches: readonly MindMapBranch[],
  transform: (branch: MindMapBranch) => MindMapBranch,
): MindMapBranch[] {
  return branches.map((branch) => {
    const transformed = transform(branch);
    return { ...transformed, children: mapBranches(transformed.children, transform) };
  });
}

function detachBranch(
  branches: readonly MindMapBranch[],
  branchId: string,
): { readonly removed?: MindMapBranch; readonly remaining: MindMapBranch[] } {
  let removed: MindMapBranch | undefined;
  const remaining: MindMapBranch[] = [];
  for (const branch of branches) {
    if (branch.id === branchId) {
      removed = branch;
      continue;
    }
    const nested = detachBranch(branch.children, branchId);
    if (nested.removed) removed = nested.removed;
    remaining.push({ ...branch, children: nested.remaining });
  }
  return removed ? { removed, remaining } : { remaining };
}

function containsBranch(branch: MindMapBranch, candidateId: string): boolean {
  if (branch.id === candidateId) return true;
  return branch.children.some((child) => containsBranch(child, candidateId));
}

export function renameMindMapBranch(
  doc: MindMapDocument,
  branchId: string,
  nextTitle: string,
): MindMapDocument {
  const trimmed = nextTitle.trim();
  if (!trimmed) return doc;
  if (branchId === MIND_MAP_ROOT_ID) return { ...doc, title: trimmed };
  return {
    ...doc,
    branches: mapBranches(doc.branches, (branch) =>
      branch.id === branchId ? { ...branch, title: trimmed } : branch,
    ),
  };
}

export function deleteMindMapBranch(doc: MindMapDocument, branchId: string): MindMapDocument {
  if (branchId === MIND_MAP_ROOT_ID) return doc;
  return { ...doc, branches: detachBranch(doc.branches, branchId).remaining };
}

export function insertMindMapChildBranch(
  doc: MindMapDocument,
  parentId: string,
  title: string,
): { readonly doc: MindMapDocument; readonly branchId: string } {
  const branchId = nextBranchId(doc);
  if (parentId === MIND_MAP_ROOT_ID) {
    const baseLevel = doc.branches[0]?.level ?? 2;
    const child = createEmptyBranch(branchId, title, baseLevel);
    return { doc: { ...doc, branches: [...doc.branches, child] }, branchId };
  }
  const branches = mapBranches(doc.branches, (branch) =>
    branch.id === parentId
      ? { ...branch, children: [...branch.children, createEmptyBranch(branchId, title, branch.level + 1)] }
      : branch,
  );
  return { doc: { ...doc, branches }, branchId };
}

function insertSiblingInList(
  branches: readonly MindMapBranch[],
  siblingId: string,
  newBranchId: string,
  title: string,
): { readonly inserted: boolean; readonly list: MindMapBranch[] } {
  let inserted = false;
  const list: MindMapBranch[] = [];
  for (const branch of branches) {
    const nested = insertSiblingInList(branch.children, siblingId, newBranchId, title);
    if (nested.inserted) inserted = true;
    list.push({ ...branch, children: nested.list });
    if (branch.id === siblingId) {
      list.push(createEmptyBranch(newBranchId, title, branch.level));
      inserted = true;
    }
  }
  return { inserted, list };
}

export function insertMindMapSiblingBranch(
  doc: MindMapDocument,
  branchId: string,
  title: string,
): { readonly doc: MindMapDocument; readonly branchId: string } {
  if (branchId === MIND_MAP_ROOT_ID) return insertMindMapChildBranch(doc, MIND_MAP_ROOT_ID, title);
  const newBranchId = nextBranchId(doc);
  const { inserted, list } = insertSiblingInList(doc.branches, branchId, newBranchId, title);
  if (!inserted) return insertMindMapChildBranch(doc, MIND_MAP_ROOT_ID, title);
  return { doc: { ...doc, branches: list }, branchId: newBranchId };
}

function insertMovedBranch(
  branches: readonly MindMapBranch[],
  targetId: string,
  position: MindMapDropPosition,
  moving: MindMapBranch,
): MindMapBranch[] {
  const result: MindMapBranch[] = [];
  for (const branch of branches) {
    const nextChildren = insertMovedBranch(branch.children, targetId, position, moving);
    if (branch.id !== targetId) {
      result.push({ ...branch, children: nextChildren });
      continue;
    }
    if (position === "before") {
      result.push(relevelBranch(moving, branch.level), { ...branch, children: nextChildren });
    } else if (position === "after") {
      result.push({ ...branch, children: nextChildren }, relevelBranch(moving, branch.level));
    } else {
      result.push({ ...branch, children: [...nextChildren, relevelBranch(moving, branch.level + 1)] });
    }
  }
  return result;
}

export function moveMindMapBranch(
  doc: MindMapDocument,
  sourceId: string,
  targetId: string,
  position: MindMapDropPosition,
): MindMapDocument {
  if (sourceId === MIND_MAP_ROOT_ID || sourceId === targetId) return doc;
  const detached = detachBranch(doc.branches, sourceId);
  if (!detached.removed) return doc;
  if (targetId === MIND_MAP_ROOT_ID) {
    const baseLevel = detached.remaining[0]?.level ?? 2;
    return { ...doc, branches: [...detached.remaining, relevelBranch(detached.removed, baseLevel)] };
  }
  if (containsBranch(detached.removed, targetId)) return doc;
  return { ...doc, branches: insertMovedBranch(detached.remaining, targetId, position, detached.removed) };
}
