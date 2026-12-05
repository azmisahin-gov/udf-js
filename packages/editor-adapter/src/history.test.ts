import { describe, expect, it } from "vitest";
import { createEditorHistory } from "./history.js";

interface State {
  value: number;
}

describe("createEditorHistory", () => {
  it("undoes and redoes recorded snapshots", () => {
    const history = createEditorHistory<State>();
    const current: State = { value: 1 };

    history.checkpoint(current);
    current.value = 2;
    history.checkpoint(current);
    current.value = 3;

    expect(history.canUndo()).toBe(true);
    expect(history.canRedo()).toBe(false);

    const previous = history.undo(current);
    expect(previous).toEqual({ value: 2 });
    expect(history.canRedo()).toBe(true);

    const restored = history.redo(previous!);
    expect(restored).toEqual({ value: 3 });
  });

  it("returns undefined when there is nothing to undo or redo", () => {
    const history = createEditorHistory<State>();
    expect(history.undo({ value: 0 })).toBeUndefined();
    expect(history.redo({ value: 0 })).toBeUndefined();
  });

  it("captures deep snapshots rather than live references", () => {
    const history = createEditorHistory<{ nested: State }>();
    const current = { nested: { value: 1 } };

    history.checkpoint(current);
    current.nested.value = 99;

    expect(history.undo(current)).toEqual({ nested: { value: 1 } });
  });

  it("coalesces consecutive edits that share a key inside the window", () => {
    const history = createEditorHistory<State>();
    const current: State = { value: 0 };

    history.checkpoint(current, { coalesceKey: "paragraph-1", now: 1000 });
    current.value = 1;
    history.checkpoint(current, { coalesceKey: "paragraph-1", now: 1200 });
    current.value = 2;
    history.checkpoint(current, { coalesceKey: "paragraph-1", now: 1400 });

    expect(history.undoDepth()).toBe(1);
    expect(history.undo(current)).toEqual({ value: 0 });
  });

  it("starts a new snapshot for a different key or an expired window", () => {
    const history = createEditorHistory<State>({ coalesceWindowMs: 500 });
    const current: State = { value: 0 };

    history.checkpoint(current, { coalesceKey: "paragraph-1", now: 1000 });
    current.value = 1;
    history.checkpoint(current, { coalesceKey: "paragraph-2", now: 1100 });
    current.value = 2;
    history.checkpoint(current, { coalesceKey: "paragraph-2", now: 2000 });

    expect(history.undoDepth()).toBe(3);
  });

  it("clears the redo stack when a new checkpoint is recorded", () => {
    const history = createEditorHistory<State>();
    const current: State = { value: 1 };

    history.checkpoint(current);
    current.value = 2;
    const previous = history.undo(current)!;
    expect(history.canRedo()).toBe(true);

    history.checkpoint(previous);
    expect(history.canRedo()).toBe(false);
  });

  it("trims the oldest snapshots to the configured limit", () => {
    const history = createEditorHistory<State>({ limit: 2 });
    const current: State = { value: 0 };

    history.checkpoint(current);
    current.value = 1;
    history.checkpoint(current);
    current.value = 2;
    history.checkpoint(current);
    current.value = 3;

    expect(history.undoDepth()).toBe(2);
    expect(history.undo(current)).toEqual({ value: 2 });
    expect(history.undo({ value: 2 })).toEqual({ value: 1 });
    expect(history.canUndo()).toBe(false);
  });

  it("resets both stacks", () => {
    const history = createEditorHistory<State>();
    history.checkpoint({ value: 1 });
    history.undo({ value: 2 });

    history.reset();
    expect(history.canUndo()).toBe(false);
    expect(history.canRedo()).toBe(false);
  });
});
