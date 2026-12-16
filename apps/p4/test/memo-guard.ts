// `test/testing.test.ts`'s child process: the harness's exit check when a kept page base's input changed during the
// process. The memo's answer is stubbed (a test never edits the checkout, by the contract the check guards): the
// process must end with exit code 1, naming the file.

import { BuildMemo } from "@smart-bot/chord/surfaces";
import "@smart-bot/p4/v1/testing";

BuildMemo.prototype.changedInputs = () => ["/checkout/apps/p4/src/page.tsx"];
