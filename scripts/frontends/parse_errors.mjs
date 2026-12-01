// What a tree-sitter parse could not read, counted from the TREE (2026-11-27).
//
// Each frontend's walk counts the ERROR and MISSING nodes it visits. A walk
// follows named children and the node kinds it knows, so an unnamed MISSING
// token (`let x = (1;`) or an ERROR under a node it does not descend into was
// never counted: the file read "0 dropped", was called fully read, and a pass
// over it stood (check_coverage.ts holds a pass only on a file it knows was
// partly read). The frontends now take the larger of their walk's count and
// this one.

/** ERROR and MISSING nodes in a tree, named or not. 0 only for a clean tree. */
export function parseErrorCount(tree) {
  if (!tree.rootNode.hasError) return 0;
  let n = 0;
  const walk = (node) => {
    if (node.isMissing || node.type === "ERROR") n += 1;
    if (!node.hasError && !node.isMissing) return;
    for (let i = 0; i < node.childCount; i++) walk(node.child(i));
  };
  walk(tree.rootNode);
  return n || 1;
}

/** A builder's dropped count, never under the tree's own. */
export const droppedFloor = (walked, tree) => Math.max(walked, parseErrorCount(tree));
