/**
 * Runs async tasks one after the other in call order: a task starts once the task before it has
 * settled, its own rejection reaches its own caller alone and never holds the chain. The editor's
 * undo and redo go through one chain (controller.tsx): the filmstrip's snackbar Undo after a
 * delete of several slides calls undo once per slide in one synchronous loop, and a fast double
 * Cmd+Z does the same, so two undos ran side by side and the second stepped its inverse against
 * the first's write still in flight, read nothing left and refused ("already changed"), which
 * brought one slide of two back (the row `slides.delete.two-selected-key-undo` on the memory tier,
 * red since the fix round 2's clock records; the ship step's third attempt).
 */
export function serialChain(): <T>(task: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve();
  let queued = 0;
  const settle = () => {
    queued -= 1;
  };
  return <T>(task: () => Promise<T>): Promise<T> => {
    /* an idle chain starts the task in the caller's task, not a microtask later: a Cmd+Z then
       commits inside the keydown, whose discrete priority renders the result in the next frame
       (docs/REBUILD.md 2.4 E7; a microtask's update took the default lane and painted a frame
       late, 0 of 12 in the next frame) */
    let next: Promise<T>;
    if (queued === 0) {
      try {
        next = task();
      } catch (error) {
        next = Promise.reject(error instanceof Error ? error : new Error(String(error)));
      }
    } else next = tail.then(task, task);
    queued += 1;
    tail = next.then(settle, settle);
    return next;
  };
}
