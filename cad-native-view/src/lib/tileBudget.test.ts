import { describe, it, expect } from 'vitest';
import { selectDetailTiles } from './tileBudget';
const tile = (name: string, count: number, expandedBytes?: number) => ({ tile: { name, count, expandedBytes } });
describe('visible drawing detail budgets', () => {
 it('loads all small overlapping text regions instead of hiding everything after the fourth', () => {
  const candidates=Array.from({length:12},(_,i)=>tile('text-'+i,200));
  expect(selectDetailTiles(candidates,new Map())).toHaveLength(12);
 });
 it('keeps large geometry bounded by both entity count and expanded bytes', () => {
  expect(selectDetailTiles(Array.from({length:10},(_,i)=>tile('legacy-'+i,6000)),new Map())).toHaveLength(4);
  expect(selectDetailTiles([tile('a',6000,80*1024*1024),tile('b',6000,80*1024*1024)],new Map())).toHaveLength(1);
 });
 it('uses the measured packet expansion on the next camera update', () => {
  const candidates=[tile('large',100),tile('small',100)];
  expect(selectDetailTiles(candidates,new Map([['large',160*1024*1024]]))).toEqual([candidates[1]]);
 });
});
