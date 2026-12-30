/** Names joined with commas, then any full sentences after them. */
export function listed(items: string[]): string {
  const isSentence = (item: string) => item.endsWith(".");
  const names = items.filter((item) => !isSentence(item)).join(", ");
  const sentences = items.filter(isSentence).join(" ");
  return names && sentences ? `${names}. ${sentences}` : names || sentences;
}
