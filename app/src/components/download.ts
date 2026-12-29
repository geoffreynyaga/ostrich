/** Offers `file` to the person. Nothing leaves the browser. */
export function downloadFile(filename: string, file: Blob): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  // Safari reads the blob after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Offers `value` to the person as a JSON file. */
export const downloadJson = (filename: string, value: unknown): void =>
  downloadFile(
    filename,
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" })
  );
