import type * as PageTree from 'fumadocs-core/page-tree';

/**
 * The docs' page tree as plain data, and its pages in the sidebar's order (docs/POLISH-2.md 5.2).
 * No import of the content: the browser's modules (the navigation, the docs miss) read the tree
 * the layout hands them, never source.ts and its collection.
 */

/**
 * The page tree without fumadocs' bookkeeping: no `$id`, no `$ref` and none of the symbol keys
 * the loader writes on each node, so the layout hands the shell, a client component, plain
 * props that carry only what the navigation draws. Names and descriptions are the frontmatter's
 * and `meta.json`'s strings.
 */
export function plainTree(root: PageTree.Root): PageTree.Root {
  return { name: text(root.name), children: root.children.map(plainNode) };
}

function plainItem(item: PageTree.Item): PageTree.Item {
  return {
    type: 'page',
    name: text(item.name),
    url: item.url,
    ...(item.description === undefined ? {} : { description: text(item.description) }),
    ...(item.external === undefined ? {} : { external: item.external }),
  };
}

function plainNode(node: PageTree.Node): PageTree.Node {
  if (node.type === 'page') return plainItem(node);
  if (node.type === 'separator')
    return node.name === undefined
      ? { type: 'separator' }
      : { type: 'separator', name: text(node.name) };
  return {
    type: 'folder',
    name: text(node.name),
    ...(node.defaultOpen === undefined ? {} : { defaultOpen: node.defaultOpen }),
    ...(node.index === undefined ? {} : { index: plainItem(node.index) }),
    children: node.children.map(plainNode),
  };
}

/** A name or a description as the words it holds. */
export function text(value: unknown): string {
  return typeof value === 'string' ? value : String(value ?? '');
}

/** Every page of the tree in the sidebar's order (a folder's index before its pages), each once. */
export function treeItems(root: PageTree.Root): PageTree.Item[] {
  const out: PageTree.Item[] = [];
  const seen = new Set<string>();
  const add = (item: PageTree.Item | undefined): void => {
    if (item === undefined || seen.has(item.url)) return;
    seen.add(item.url);
    out.push(item);
  };
  const visit = (nodes: readonly PageTree.Node[]): void => {
    for (const node of nodes) {
      if (node.type === 'page') add(node);
      else if (node.type === 'folder') {
        add(node.index);
        visit(node.children);
      }
    }
  };
  visit(root.children);
  return out;
}
