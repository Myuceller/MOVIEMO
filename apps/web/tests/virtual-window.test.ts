import assert from 'node:assert/strict';
import test from 'node:test';
import { rowOffsets, visibleRows } from '../src/lib/virtual-window';
test('large lists render a bounded viewport with overscan, including jumps to the end',()=>{
 for(const count of [318,2000,5000]){
  const offsets=rowOffsets(Array.from({length:count},(_,i)=>String(i)),new Map(),76);
  assert.equal(offsets.at(-1),count*76);
  for(const top of [0,76*150,count*76-360]){
   const range=visibleRows(offsets,top,360);
   assert.ok(range.end-range.start<=18);
   assert.ok(offsets[range.start]<=Math.max(0,top));
   assert.ok(offsets[range.end]>=Math.min(count*76,top+360));
  }
  assert.equal(visibleRows(offsets,count*76-360,360).end,count);
 }
});
test('variable row heights follow movie identity across reorder and deletion',()=>{
 const heights=new Map([['a',220],['b',180]]);
 assert.deepEqual(rowOffsets(['b','a','c'],heights,150),[0,180,400,550]);
 assert.deepEqual(rowOffsets(['a','c'],heights,150),[0,220,370]);
 assert.deepEqual(visibleRows([0],0,360),{start:0,end:0});
 assert.deepEqual(visibleRows([0,76],10000,360),{start:0,end:1});
});
