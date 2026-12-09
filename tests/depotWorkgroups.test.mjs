import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDepotWorkgroups } from '../lib/depotWorkgroups.ts';

test('depot report uses distinct row keys without exposing national IDs', () => {
  const head = { workgroup_status: 'หัวหน้า', depot_name: 'Depot A', division: '1' };
  const workgroups = buildDepotWorkgroups([
    { ...head, national_id: 'synthetic-national-id-1', tech_id: 'T001', full_name: 'Demo 1' },
    { ...head, national_id: 'synthetic-national-id-2', tech_id: 'T001', full_name: 'Demo 2' },
  ], (cbm) => cbm).workgroups;

  assert.equal(new Set(workgroups.map(({ id }) => id)).size, 2);
  assert.doesNotMatch(JSON.stringify(workgroups), /synthetic-national-id/);
});
