import katex from "katex";
import "katex/dist/katex.min.css";

function renderKatex(tex: string, displayMode: boolean) {
  return {
    __html: katex.renderToString(tex, {
      throwOnError: false,
      displayMode,
      output: "html",
    }),
  };
}

export function MathBlock({ tex, label }: { tex: string; label?: string }) {
  return (
    <div
      role="math"
      aria-label={label ?? tex}
      className="my-4 overflow-x-auto rounded-md bg-studio-canvas px-4 py-3 text-ink [&_.katex]:text-[16px]"
      dangerouslySetInnerHTML={renderKatex(tex, true)}
    />
  );
}

export function InlineMath({ tex }: { tex: string }) {
  return (
    <span
      className="inline-block align-baseline text-ink [&_.katex]:text-[14px]"
      dangerouslySetInnerHTML={renderKatex(tex, false)}
    />
  );
}
