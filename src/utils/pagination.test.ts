import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPageNumbers, paginateItems } from './pagination';

test('[Paginasi] Menangani array kosong dengan aman', () => {
  const res = paginateItems([], 3, 10);
  assert.deepEqual(res.items, []);
  assert.equal(res.currentPage, 1);
  assert.equal(res.totalPages, 1);
  assert.equal(res.startIndex, 0);
  assert.equal(res.endIndex, 0);
  assert.equal(res.hasPrev, false);
  assert.equal(res.hasNext, false);
});

test('[Paginasi] Memotong item secara akurat pada halaman pertama, tengah, dan terakhir', () => {
  const data = Array.from({ length: 12 }, (_, i) => `dup-${i + 1}`);

  const p1 = paginateItems(data, 1, 5);
  assert.deepEqual(p1.items, ['dup-1', 'dup-2', 'dup-3', 'dup-4', 'dup-5']);
  assert.equal(p1.startIndex, 1);
  assert.equal(p1.endIndex, 5);
  assert.equal(p1.totalPages, 3);
  assert.equal(p1.hasPrev, false);
  assert.equal(p1.hasNext, true);

  const p2 = paginateItems(data, 2, 5);
  assert.deepEqual(p2.items, ['dup-6', 'dup-7', 'dup-8', 'dup-9', 'dup-10']);
  assert.equal(p2.startIndex, 6);
  assert.equal(p2.endIndex, 10);
  assert.equal(p2.hasPrev, true);
  assert.equal(p2.hasNext, true);

  const p3 = paginateItems(data, 3, 5);
  assert.deepEqual(p3.items, ['dup-11', 'dup-12']);
  assert.equal(p3.startIndex, 11);
  assert.equal(p3.endIndex, 12);
  assert.equal(p3.hasPrev, true);
  assert.equal(p3.hasNext, false);
});

test('[Paginasi] Melakukan clamp otomatis jika halaman melebihi batas (misalnya setelah hapus duplikat di halaman terakhir)', () => {
  const data = ['a', 'b', 'c', 'd', 'e'];
  const clampedHigh = paginateItems(data, 99, 3);
  assert.equal(clampedHigh.currentPage, 2);
  assert.deepEqual(clampedHigh.items, ['d', 'e']);

  const clampedLow = paginateItems(data, -4, 3);
  assert.equal(clampedLow.currentPage, 1);
  assert.deepEqual(clampedLow.items, ['a', 'b', 'c']);
});

test('[Paginasi] Membangun urutan nomor halaman dengan ellipsis yang ringkas untuk banyak halaman', () => {
  assert.deepEqual(buildPageNumbers(1, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(buildPageNumbers(1, 12), [1, 2, 'ellipsis', 12]);
  assert.deepEqual(buildPageNumbers(6, 12), [1, 'ellipsis', 5, 6, 7, 'ellipsis', 12]);
  assert.deepEqual(buildPageNumbers(12, 12), [1, 'ellipsis', 11, 12]);
});
