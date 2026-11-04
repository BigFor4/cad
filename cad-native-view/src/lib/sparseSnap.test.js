import {describe,it,expect} from 'vitest';
import {sparseCurvePoints,sparseSegmentPoints} from '../../public/Three/js/DrawingSparseSnap.mjs';

describe('sparse snaps for tessellated display geometry',()=>{
 it('gives a sampled circle one center and four quadrants',()=>{
  const points=Array.from({length:257},(_,i)=>[3+2*Math.cos(i*Math.PI/128),0,8+2*Math.sin(i*Math.PI/128)]);
  expect(sparseCurvePoints(points,true).map(p=>p.type)).toEqual(['center','quadrant','quadrant','quadrant','quadrant']);
 });
 it('gives a sampled open arc two ends and its path midpoint',()=>{
  const result=sparseCurvePoints(Array.from({length:129},(_,i)=>[Math.cos(i*Math.PI/128),Math.sin(i*Math.PI/128),0]));
  expect(result.filter(p=>p.type==='endpoint')).toHaveLength(2);
  expect(Math.abs(result.find(p=>p.type==='midpoint').point[0])).toBeLessThan(1e-8);
 });
 it('keeps sharp CAD corners and joins segment chains',()=>{
  expect(sparseCurvePoints([[0,0,0],[10,0,0],[10,5,0]]).filter(p=>p.type==='endpoint')).toHaveLength(3);
  const chain=sparseSegmentPoints([{start:[0,0,0],end:[1,0,0]},{start:[1,0,0],end:[2,0,0]}]);
  expect(chain.filter(p=>p.type==='endpoint').map(p=>p.point[0]).sort()).toEqual([0,2]);
 });
});
