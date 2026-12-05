import test from 'node:test';
import assert from 'node:assert/strict';
import { EXTENSION_TEST_DEFINITIONS } from './extensionTests';

for (const def of EXTENSION_TEST_DEFINITIONS) {
  test(`[${def.suite}] ${def.name}`, async () => {
    await assert.doesNotReject(async () => {
      await def.run();
    });
  });
}
