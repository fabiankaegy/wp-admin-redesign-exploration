/**
 * Pure helpers for the site menu tree. Every function returns a new tree.
 *
 * A node is what the server resolved (`uid`, `type`, `id` or `key`, `label`, `kind`, …) with its
 * `children`. Only `uid`, `type`, `id`, `key`, `label`, `url` and `children` are sent back: the
 * server resolves the rest again.
 */

/** A new client key. */
export const newUid = () =>
	window.crypto?.randomUUID?.() ?? `uid-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

/** The tree as the REST route stores it. */
export const toStored = (nodes) =>
	nodes.map(({ uid, type, id, key, label, url, children }) => ({
		uid,
		type,
		...(type === 'page' ? { id } : {}),
		...(type === 'dynamic' ? { key } : {}),
		...(type === 'link' ? { label, url } : {}),
		...(type === 'folder' ? { label } : {}),
		children: toStored(children ?? []),
	}));

/** Find a node, with its sibling list and index. */
export const find = (nodes, uid, parent = null) => {
	for (let index = 0; index < nodes.length; index++) {
		const node = nodes[index];
		if (node.uid === uid) {
			return { node, siblings: nodes, index, parent };
		}
		const found = find(node.children ?? [], uid, node);
		if (found) {
			return found;
		}
	}
	return null;
};

/** Whether `uid` is `ancestorUid` or sits somewhere under it. */
export const isWithin = (nodes, ancestorUid, uid) => {
	const ancestor = find(nodes, ancestorUid);
	return !!ancestor && (ancestorUid === uid || !!find(ancestor.node.children ?? [], uid));
};

/** Remove a node. Returns `[tree, node]`. */
export const remove = (nodes, uid) => {
	let removed = null;
	const walk = (list) =>
		list.reduce((out, node) => {
			if (node.uid === uid) {
				removed = node;
				return out;
			}
			out.push({ ...node, children: walk(node.children ?? []) });
			return out;
		}, []);
	const tree = walk(nodes);
	return [tree, removed];
};

/** Replace a node with its children (used when what it points at goes away). */
export const unwrap = (nodes, uid) =>
	nodes.flatMap((node) =>
		node.uid === uid ? unwrap(node.children ?? [], uid) : [{ ...node, children: unwrap(node.children ?? [], uid) }],
	);

/** Change one node. */
export const update = (nodes, uid, changes) =>
	nodes.map((node) =>
		node.uid === uid ? { ...node, ...changes } : { ...node, children: update(node.children ?? [], uid, changes) },
	);

/**
 * Insert a node relative to a target: `before` or `after` it, or `inside` it as its last child.
 * With no target, it goes at the end of the top level.
 */
export const insert = (nodes, node, targetUid, position) => {
	if (!targetUid) {
		return [...nodes, node];
	}
	return nodes.flatMap((current) => {
		if (current.uid === targetUid) {
			if (position === 'before') {
				return [node, current];
			}
			if (position === 'after') {
				return [current, node];
			}
			return [{ ...current, children: [...(current.children ?? []), node] }];
		}
		return [{ ...current, children: insert(current.children ?? [], node, targetUid, position) }];
	});
};

/** Move a node to a new place. A move into itself or its own submenu is ignored. */
export const move = (nodes, uid, targetUid, position) => {
	if (targetUid && isWithin(nodes, uid, targetUid)) {
		return nodes;
	}
	const [tree, node] = remove(nodes, uid);
	return node ? insert(tree, node, targetUid, position) : nodes;
};

/** Swap a node with its previous (-1) or next (+1) sibling. */
export const shift = (nodes, uid, offset) => {
	const found = find(nodes, uid);
	if (!found) {
		return nodes;
	}
	const target = found.siblings[found.index + offset];
	return target ? move(nodes, uid, target.uid, offset < 0 ? 'before' : 'after') : nodes;
};

/**
 * The tree as rows, depth-first. Each row knows its level and, for the hierarchy lines, which of
 * its ancestors still have siblings below it.
 */
export const flatten = (nodes, level = 0, rails = []) =>
	nodes.flatMap((node, index) => {
		const isLast = index === nodes.length - 1;
		return [
			{ node, level, isLast, rails, isFirst: index === 0, siblingCount: nodes.length, index },
			...flatten(node.children ?? [], level + 1, [...rails, !isLast]),
		];
	});
