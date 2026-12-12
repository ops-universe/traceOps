import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {saveTraces} from '../src/storage.mjs';

const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));

function makeTrace(id, rootEnd, childEnd) {
  const traceId = id.repeat(32);
  const rootId = '1'.repeat(16);
  return {
    version: 1,
    traceId,
    spans: [
      {traceId, spanId: rootId, parentSpanId: null, name: 'root', startMs: 0, endMs: rootEnd, status: 'ok'},
      {traceId, spanId: '2'.repeat(16), parentSpanId: rootId, name: 'child', startMs: 10, endMs: childEnd, status: 'ok'},
    ],
  };
}

for (const [label, rootEnd, childEnd, expectedDelta] of [
  ['an unchanged trace pair', 100, 40, 0],
  ['an overall duration increase of 30 ms', 130, 40, 30],
  ['a child-span timing change only', 100, 70, 0],
]) {
  test(`compare CLI reports the contracted deltas for ${label}`, async () => {
    const directory = await mkdtemp(join(tmpdir(), 'traceops-compare-'));
    try {
      const file = join(directory, 'synthetic.jsonl');
      const before = makeTrace('a', 100, 40);
      const after = makeTrace('b', rootEnd, childEnd);
      await saveTraces(file, [before, after]);
      const result = execFileSync(
        process.execPath,
        [cli, 'compare', file, before.traceId, after.traceId],
        {encoding: 'utf8'},
      );
      assert.deepEqual(JSON.parse(result), {
        before: before.traceId,
        after: after.traceId,
        durationDeltaMs: expectedDelta,
        failedSpanDelta: 0,
        spanCountDelta: 0,
      });
    } finally {
      await rm(directory, {recursive: true, force: true});
    }
  });
}
