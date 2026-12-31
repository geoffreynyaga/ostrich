import { screen, within } from "@testing-library/react";

const shownText = (node: Element) => {
  const copy = node.cloneNode(true) as Element;
  copy.querySelectorAll("button, [aria-hidden=true]").forEach((n) => n.remove());
  return copy.textContent!.trim();
};

/** The text a list of results shows for one label. */
export function readingOf(label: string): string {
  const term = screen
    .getAllByRole("term")
    .find((node) => shownText(node) === label);
  if (!term) throw new Error(`No result is labelled ${label}.`);
  const value = within(term.closest("dl")!)
    .getAllByRole("definition")
    .find(
      (node) =>
        term.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING
    );
  return value!.textContent!;
}

/** The first number in a text, without its thousands separators. */
export const numberIn = (text: string) =>
  Number(
    /[-−]?[\d,]*\.?\d+/.exec(text)![0].replace("−", "-").replace(/,/g, "")
  );

/**
 * The number shown for a value another sheet owns. Those rows have no term and
 * definition roles, so this reads the first number shown after the label.
 */
export function carriedNumber(label: string): number {
  let row: Element = screen.getByRole("button", {
    name: `Help for ${label}`,
    hidden: true,
  });
  while (!/\d/.test(shownText(row))) row = row.parentElement!;
  return numberIn(shownText(row));
}

/** The text in one table cell, found by its row and column names. */
export function cellOf(row: string | RegExp, column: string | RegExp): string {
  const header = screen.getByRole<HTMLTableCellElement>("columnheader", {
    name: column,
  });
  const line = within(header.closest("table")!).getByText(row).closest("tr")!;
  return line.cells[header.cellIndex].textContent!;
}

/** Page text that names a workbook or one of its cells outside a tooltip. */
export function visibleProvenance(page: Element): string[] {
  const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
  const found: string[] = [];
  while (walker.nextNode())
    if (/workbook|\b[A-Z]{1,2}\d+\b/i.test(walker.currentNode.textContent!))
      found.push(walker.currentNode.textContent!);
  return found;
}
