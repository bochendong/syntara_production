export type Side = 'left' | 'right';
export type WordGroups = {
  left: string;
  right: string;
  rights: string[];
  restore: boolean;
  picker?: Side;
  focus?: Side;
};
// The split button always opens the workspace, even with other tabs available.
// Only a direct drop or the tab context menu supplies a second document.
export function startGroup(
  active: string,
  restore: boolean,
  document?: string,
  side: Side = 'right',
): WordGroups {
  if (!document) return { left: active, right: '', rights: [], restore, picker: 'right' };
  const left = side === 'left' ? document : active;
  const right = side === 'left' ? active : document;
  return { left, right, rights: [right], restore };
}
export function otherSide(side: Side) {
  return side === 'left' ? 'right' : 'left';
}
export function sideOf(group: WordGroups, id: string): Side {
  return group.rights.includes(id) ? 'right' : 'left';
}

// A document owns one editor. Opening a visible document focuses it rather
// than creating a competing copy or replacing the opposite pane.
export function placeTab(group: WordGroups, id: string, side: Side): WordGroups {
  if (group[otherSide(side)] === id) return group.right ? { ...group, picker: undefined } : group;
  const rights = group.rights.filter((item) => item !== id);
  if (side === 'right') rights.push(id);
  return {
    ...group,
    [side]: id,
    rights,
    picker: !group.right && side === 'left' ? 'right' : undefined,
  };
}
export function reconcileGroup(group: WordGroups, ids: string[]): WordGroups | null {
  const left = ids.includes(group.left) ? group.left : ids.find((id) => !group.rights.includes(id));
  if (!group.right && group.picker === 'right') {
    if (!left) return null;
    return left === group.left ? group : { ...group, left };
  }
  const right = ids.includes(group.right)
    ? group.right
    : ids.find((id) => group.rights.includes(id));
  if (!left || !right) return null;
  const rights = group.rights.filter((id) => ids.includes(id));
  return left === group.left && right === group.right && rights.length === group.rights.length
    ? group
    : { ...group, left, right, rights };
}
export function swapGroup(group: WordGroups, ids: string[]): WordGroups {
  return {
    ...group,
    left: group.right,
    right: group.left,
    rights: ids.filter((id) => !group.rights.includes(id)),
    picker: undefined,
  };
}
