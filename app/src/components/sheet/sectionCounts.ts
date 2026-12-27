interface RowState {
  error: string | null;
  estimate: boolean;
}

/** The counts a closed section shows, from the state of its rows. */
export const sectionCounts = (rows: readonly RowState[]) => ({
  unresolved: rows.filter(({ error }) => error).length,
  provisional: rows.filter(({ error, estimate }) => estimate && !error).length,
});
