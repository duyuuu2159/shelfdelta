'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/core.js');
const V = require('../src/map.js');
const sample = require('../src/sample.js');
const snap = (...entries) => S.snapshot('Root',entries.map(([path,bytes])=>({path,bytes})));
const pair = (a,b) => S.build(snap(...a),snap(...b));
const example = sample();
const tree = S.build(example.before,example.after);

test('the generated film is identical to both example fixtures', () => {
  assert.deepEqual(example.before,require('../examples/before.json'));
  assert.deepEqual(example.after,require('../examples/after.json'));
});
test('film accounting is exact, including disappearing files', () => {
  assert.deepEqual(S.sum([tree.root]),{before:29139927040,size:32904314880,growth:8596226048,
    released:4831838208,delta:3764387840,count:220,previousCount:212,added:20,removed:12,changed:34});
});
test('a folder can grow and shrink concurrently',()=>{
  const n = tree.dirs.get('Render cache');
  assert.deepEqual([n.size,n.growth,n.released,n.delta].map(x=>x/2**30),[6.75,5.75,1,4.75]);
});
test('removed directories are addressable even at zero current size',()=>{
  const n = tree.dirs.get('Old previews');
  assert.equal(n.count,0);assert.equal(n.released,1.5 * 2**30);
  assert.ok(n.children.every(x=>x.state==='removed'));
});
test('swapping snapshots reverses all gains, losses and additions',()=>{
  const r=S.build(example.after,example.before).root;
  assert.deepEqual([r.growth,r.released,r.delta,r.added,r.removed,r.changed],
    [tree.root.released,tree.root.growth,-tree.root.delta,12,20,34]);
});
test('one snapshot does not pretend all files are new',()=>{
  const {root,paired,leaves}=S.build(null,snap(['a/b',4]));
  assert.equal(paired,false);
  assert.deepEqual([root.growth,root.delta,root.added,leaves[0].state],[0,0,0,'current']);
});
test('an empty baseline is different from no baseline',()=>{
  const {root,paired}=pair([],[['empty',0],['new',7]]);
  assert.ok(paired);assert.equal(root.added,2);assert.equal(root.delta,7);
});
test('missing, empty and same-size paths are distinct',()=>{
  const {leaves}=pair([['a',0],['b',0],['d',5]],[['b',0],['c',0],['d',0]]);
  assert.deepEqual(Object.fromEntries(leaves.map(n=>[n.name,n.state])),{a:'removed',b:'same',c:'added',d:'changed'});
});
test('rename is counted as two opposing changes',()=>{
  const {root}=pair([['same',8]],[['Same',8]]);
  assert.deepEqual([root.added,root.removed,root.growth,root.released,root.delta],[1,1,8,8,0]);
});
test('cross-version file to directory transition preserves both entities',()=>{
  const {root,dirs}=pair([['a',22]],[['a/b',11]]);
  assert.equal(root.children.length,2); assert.equal(dirs.get('a').size,11);
  assert.equal(root.delta,-11);assert.equal(root.removed,1);
});
test('directory to file transition keeps old descendants',()=>{
  const {root,dirs}=pair([['x/y/z',123]],[['x',456]]);
  assert.equal(dirs.get('x/y').released,123);assert.equal(root.count,1);assert.equal(root.size,456);
});
test('paths do not use object property lookup',()=>{
  const r=pair([],[['__proto__/constructor',5],['toString',3]]);
  assert.equal(r.dirs.get('__proto__').size,5); assert.equal(r.root.count,2);
});
test('metadata adapters access only relative paths and logical file lengths',()=>{
  const input=new Proxy({webkitRelativePath:'样品 1/镜头/帧',size:99},{
    get(obj,k){assert.ok(Object.hasOwn(obj,k));return obj[k];}
  });
  assert.equal(S.fromFiles([input]).files[0].path,'镜头/帧');
});
test('folder selection rejects multiple roots or missing path support',()=>{
  const f=webkitRelativePath=>({webkitRelativePath,size:1});
  assert.throws(()=>S.fromFiles([f('a/x'),f('b/y')]),/FOLDER/);
  assert.throws(()=>S.fromFiles([f('y')]),/FOLDER/);
  assert.throws(()=>S.fromFiles([]),/COUNT/);
});
test('canonical JSON strips metadata and is detached from input',()=>{
  const f={path:'a',bytes:1,mtime:77};
  const s=S.snapshot('demo',[f]); f.bytes=55;
  assert.deepEqual(s.files,[{path:'a',bytes:1}]);
  assert.equal(S.serialize(s),S.serialize(S.parse('\ufeff'+S.serialize(s))));
});
test('project round trip works with and without a baseline',()=>{
  for(const p of [example,S.project(null,example.after)]) assert.deepEqual(S.parse(S.serialize(p)),p);
});
test('malformed JSON and incompatible versions are rejected',()=>{
  assert.throws(()=>S.parse('{'),/JSON/);
  for(const raw of ['null','[]','{}',JSON.stringify({...example,version:2}),JSON.stringify({...example,after:null})])
    assert.throws(()=>S.parse(raw),/FORMAT/);
});
test('paths are relative and portable with no traversal, empty or control segments',()=>{
  for(const bad of ['','/f','a/','c:/x','a\\b','a/../b','.','a//b','/','a\0b','\t','a\u202Eb','a\ud800','a\u2067b'])
    assert.throws(()=>snap([bad,1]),/PATH/);
});
test('limits apply to components, characters and depth',()=>{
  for(const bad of ['x'.repeat(256),'a/'.repeat(64)+'b',('abcd'.repeat(60)+'/').repeat(5)+'z'])
    assert.throws(()=>snap([bad,1]),/PATH/);
  assert.equal(snap(['a/'.repeat(63)+'b',1]).files.length,1);
});
test('labels cannot be absolute paths or empty values',()=>{
  for(const label of ['',null,'  ','X:/folder','a\\b','\n','x'.repeat(256)]) assert.throws(()=>S.snapshot(label,[]),/LABEL/);
});
test('duplicate paths are rejected even when lengths match',()=>assert.throws(()=>snap(['a',2],['a',2]),/DUPLICATE/));
test('same snapshot file/parent conflict fails in either input order',()=>{
  const rows=[['a',1],['a/b',2]];
  assert.throws(()=>snap(...rows),/CONFLICT/); assert.throws(()=>snap(...rows.reverse()),/CONFLICT/);
});
test('negative, fractional and nonnumeric file sizes are rejected',()=>{
  for(const n of [-1,1.5,'3',NaN,Infinity,null,2**53]) assert.throws(()=>snap(['x',n]),/SIZE/);
});
test('sum must be a safe integer, including the boundary',()=>{
  assert.throws(()=>snap(['a',Number.MAX_SAFE_INTEGER],['b',1]),/TOTAL/);
  assert.equal(snap(['a',Number.MAX_SAFE_INTEGER]).files[0].bytes,Number.MAX_SAFE_INTEGER);
});
test('file count checked before walking records',()=>assert.throws(()=>S.snapshot('x',new Array(S.MAX_FILES+1)),/COUNT/));
test('search terms are ANDed, case-insensitive and scoped to path boundaries',()=>{
  const r=pair([],[['a/folder/Movie.mp4',1],['ab/folder/movie.mp4',2],['a/mOVie.wav',3]]);
  assert.deepEqual(S.search(r,r.dirs.get('a'),'  MP4 MOVIE ').map(x=>x.size),[1]);
  assert.equal(S.search(r,r.root,'movie').length,3);
});
test('path aliases are consistent across both sides and keep the totals',()=>{
  const m=S.mask(example);
  assert.equal(m.before.label,'A');assert.equal(m.after.label,'B');
  assert.doesNotMatch(S.serialize(m),/Island|Footage|Reel|wav/);
  assert.deepEqual(S.sum([S.build(m.before,m.after).root]),S.sum([tree.root]));
  assert.deepEqual(m,S.mask(example));
});
test('single-snapshot mask preserves the repeated-segment structure',()=>{
  const m=S.mask(snap(['apple/apple',10],['berry/apple',9]));
  assert.equal(m.label,'Snapshot');assert.deepEqual(m.files.map(f=>f.path),['1/1','2/1']);
});
test('CSV quotes delimiters, embedded quotes and formula-like prefixes',()=>{
  const s=S.csv(pair([],[['a,"b"',1],[' =f()',2],['+x',3],['-b',4],['@n',5]]));
  assert.ok(s.includes('"a,""b"""'));for(const name of [' =f()','+x','-b','@n'])assert.ok(s.includes('"'+String.fromCharCode(39)+name+'"'));
});
test('CSV distinguishes zero sizes from absent values and unknown comparisons',()=>{
  assert.ok(S.csv(pair([['a',0]],[])).includes('"a",removed,0,,0,0,0\r\n'));
  assert.ok(S.csv(S.build(null,snap(['b',0]))).includes('"b",current,,0,,,\r\n'));
});
test('numeric format uses binary units and signs without negative zero',()=>{
  assert.deepEqual([S.fmt(-1024),S.fmt(1,true),S.fmt(-0,true),S.fmt(2**50)],['−1 KiB','+1 B','0 B','1 PiB']);
});
test('stable size ordering and ties do not reorder inputs',()=>{
  const input=[{size:1,path:'z'},{size:1,path:'a'},{size:2,path:'q'}];
  assert.deepEqual(S.ordered(input,'size').map(n=>n.path),['q','a','z']);assert.equal(input[0].path,'z');
});
test('compaction keeps all positive weights once and groups the small tail',()=>{
  const r=pair([],Array.from({length:80},(_,i)=>['f'+i,i]));
  const list=S.compact(r.leaves,'size',6);
  assert.equal(list.length,6);assert.equal(list.at(-1).kind,'group');
  assert.equal(S.sum(list).size,r.root.size);assert.equal(list.at(-1).children.length,74);
});
test('empty diagrams and invalid geometry are handled explicitly',()=>{
  assert.deepEqual(S.layout([{size:0}],'size',20,20),[]);
  for(const bad of [0,-1,NaN,Infinity,1e7]) assert.throws(()=>S.layout([],'size',bad,20),/LAYOUT/);
  assert.throws(()=>S.compact([],'delta'),/METRIC/);
  assert.throws(()=>S.compact([],'size',1),/LAYOUT/);
});
test('rectangles conserve area and never overlap across aspect ratios',()=>{
  const data=Array.from({length:59},(_,i)=>({size:(59-i)**2}));
  const total=data.reduce((s,n)=>s+n.size,0);
  for(const [w,h] of [[720,500],[193,976],[1000,28],[256,256]]) {
    const boxes=S.layout(data,'size',w,h);
    assert.equal(boxes.length,data.length);
    for(const [i,a] of boxes.entries()) {
      assert.ok(a.x>=0 && a.y>=0 && a.x+a.w<=w+1e-8 && a.y+a.h<=h+1e-8);
      assert.ok(Math.abs(a.w*a.h/(w*h)-a.node.size/total)<1e-10);
      for(const b of boxes.slice(i+1)) assert.ok(Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)<1e-8 ||
        Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)<1e-8);
    }
  }
});
test('tiny areas beside a huge item do not introduce NaN or negative extents',()=>{
  const boxes=S.layout([{size:2**52},{size:1},{size:1}],'size',773,462);
  for(const b of boxes) for(const n of [b.x,b.y,b.w,b.h]) assert.ok(Number.isFinite(n)&&n>=0);
});
test('SVG escapes user-controlled labels and omits active elements in reports',()=>{
  const r=pair([],[['<script>&"\'.txt',7]]);
  for(const svg of [V.report(r),V.view(r.leaves,'size',800,500,false).svg]) {
    assert.ok(svg.includes('&lt;script&gt;&amp;'));assert.doesNotMatch(svg,/<script|NaN|Infinity/);
  }
  assert.doesNotMatch(V.report(r),/tabindex|data-i=/);
});
test('fit preserves Unicode code points under truncation',()=>{
  const value=V.fit('中文🌕'.repeat(30),140,16);
  assert.ok(value.endsWith('…'));assert.doesNotMatch(value,/\p{Cs}/u);
});
test('reports support subfolders and require paired sources for changes',()=>{
  assert.match(V.report(tree,'growth',true,'Render cache'),/增长量   5.75 GiB/);
  assert.throws(()=>V.report(S.build(null,example.after),'growth'),/METRIC/);
  assert.throws(()=>V.report(tree,'size',false,'Unknown'),/METRIC/);
});
test('the 100,000-file limit remains searchable and diagram size stays bounded',()=>{
  const files=Array.from({length:S.MAX_FILES},(_,i)=>({path:'batch/'+i+'.raw',bytes:i}));
  const r=S.build(null,S.snapshot('large',files));
  assert.equal(r.root.size,4999950000);
  assert.equal(S.search(r,r.root,'99999.raw').length,1);
  assert.ok(V.view(r.leaves,'size',720,450,false).list.length<=18);
});
