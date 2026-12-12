import { test } from "node:test";
import assert from "node:assert/strict";
import {
  exitCodeForTestRun,
  readSkippedCount,
} from "../scripts/run-tests.mjs";

const skippedReport = "# tests 2\n# skipped 2\n";
const cleanReport = "# tests 2\n# skipped 0\n";

test("CI fails when the test report shows skipped tests", () => {
  assert.equal(readSkippedCount(skippedReport), 2);
  assert.equal(readSkippedCount(cleanReport), 0);
  assert.equal(readSkippedCount("# skipped 1\n# skipped 0\n"), 0);
  assert.equal(readSkippedCount("ok 1 - example # SKIP\n"), null);

  assert.equal(
    exitCodeForTestRun({ ci: true, tap: skippedReport, testCode: 0 }),
    1,
  );
  assert.equal(
    exitCodeForTestRun({ ci: true, tap: cleanReport, testCode: 0 }),
    0,
  );
  assert.equal(
    exitCodeForTestRun({ ci: false, tap: skippedReport, testCode: 0 }),
    0,
  );
  assert.equal(exitCodeForTestRun({ ci: true, tap: "", testCode: 0 }), 1);
  assert.equal(
    exitCodeForTestRun({ ci: true, tap: cleanReport, testCode: 1 }),
    1,
  );
  assert.equal(
    exitCodeForTestRun({ ci: true, tap: cleanReport, testCode: null }),
    1,
  );
});
