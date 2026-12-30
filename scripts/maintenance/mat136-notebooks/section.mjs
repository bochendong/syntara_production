function md(markdown) {
  return markdown.trim().replace(/\n{3,}/g, '\n\n');
}

export function section(title, summary, markdown) {
  return { title, summary, markdown: md(markdown) };
}
