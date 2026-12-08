import type { ParagraphRun } from "@udf-js/core";

export function runLength(run: ParagraphRun): number {
  return run.type === "tab" ? 1 : run.text.length;
}

export function paragraphRunsLength(runs: ParagraphRun[]): number {
  return runs.reduce((sum, run) => sum + runLength(run), 0);
}

export function sliceRuns(runs: ParagraphRun[], start: number, end: number): ParagraphRun[] {
  const result: ParagraphRun[] = [];
  let offset = 0;
  for (const run of runs) {
    const length = runLength(run);
    const runStart = offset;
    const runEnd = offset + length;
    offset = runEnd;
    if (runEnd <= start || runStart >= end) continue;
    if (run.type === "tab") {
      result.push({ type: "tab", text: "\t" });
      continue;
    }
    const localStart = Math.max(0, start - runStart);
    const localEnd = Math.min(length, end - runStart);
    if (localEnd <= localStart) continue;
    const text = run.text.slice(localStart, localEnd);
    if (text) result.push({ ...run, text });
  }
  return result;
}

export function mergeRuns(runs: ParagraphRun[]): ParagraphRun[] {
  const result: ParagraphRun[] = [];
  for (const run of runs) {
    if (run.type === "text" && !run.text) continue;
    const previous = result[result.length - 1];
    if (
      run.type === "text" &&
      previous?.type === "text" &&
      JSON.stringify(previous.marks ?? {}) === JSON.stringify(run.marks ?? {})
    ) {
      previous.text += run.text;
    } else {
      result.push(run.type === "text" ? { ...run, marks: run.marks ? { ...run.marks } : undefined } : { ...run });
    }
  }
  return result;
}

export function spliceRuns(runs: ParagraphRun[], start: number, end: number, replacement: ParagraphRun[]): ParagraphRun[] {
  return mergeRuns([
    ...sliceRuns(runs, 0, start),
    ...replacement,
    ...sliceRuns(runs, end, paragraphRunsLength(runs))
  ]);
}
