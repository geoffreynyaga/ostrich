import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import ts from "typescript";

const root = resolve(__dirname, "..");
const local = (file: string) => relative(root, file).replaceAll("\\", "/");

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(path);
    return /\.[jt]sx?$/.test(entry.name) ? [path] : [];
  });
}

export const sourceFiles = walk(root).map(local);
export const moduleName = (path: string) =>
  path.replace(/\.[jt]sx?$/, "").replace(/\/index$/, "");

export function imports(path: string) {
  const file = join(root, path);
  const source = readFileSync(file, "utf8");
  return ts.preProcessFile(source, true, true).importedFiles
    .filter(({ fileName }) => fileName.startsWith("."))
    .map(({ fileName }) => moduleName(local(resolve(dirname(file), fileName))));
}
