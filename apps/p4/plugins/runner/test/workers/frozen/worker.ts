// A worker plugin of the runner's tests (`runner.test.ts`, built by `workerScripts`): its evaluation blocks the worker
// for good, after the worker took its session's lock (and said so) and opened its store, so its start times out.

import { defineFacet } from "@smart-bot/p4/v1";

Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);

export default defineFacet(() => {});
