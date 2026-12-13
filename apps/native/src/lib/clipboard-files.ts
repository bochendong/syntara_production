export function clipboardFiles(data: DataTransfer): File[] {
  if (data.files.length) return Array.from(data.files);
  return Array.from(data.items).flatMap((item) => {
    const file = item.kind === 'file' && item.getAsFile();
    return file ? [file] : [];
  });
}
