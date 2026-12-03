// Each batch rewrites its entire visible slice before drawing. Replace any range
// left pending by a skipped render with the slice needed for this frame.
export function uploadAttributeRange(attribute, first, count) {
  if (!count) return;
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(first * attribute.itemSize, count * attribute.itemSize);
  attribute.needsUpdate = true;
}

export function finishInstances(mesh, count) {
  mesh.count = count;
  mesh.visible = count > 0;
  if (!mesh.visible) return;
  uploadAttributeRange(mesh.instanceMatrix, 0, count);
  if (mesh.instanceColor) uploadAttributeRange(mesh.instanceColor, 0, count);
}
