'use strict';
const {test,after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const S = require('../src/core.js');
const {scan} = require('../tools/shelf.cjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'shelfdelta-'));
after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
const cli=path.resolve(__dirname,'../tools/shelf.cjs');
const example=name=>path.resolve(__dirname,'../examples/'+name+'.json');
const run=(...args)=>spawnSync(process.execPath,[cli,...args],{cwd:tmp,encoding:'utf8',timeout:20000});
function ok(...args) {
  const r=run(...args);
  assert.equal(r.status,0,r.stderr);
  assert.equal(r.stderr,'');
  return r.stdout;
}
function refusal(...args) {
  const r=run(...args);
  assert.equal(r.status,2);
  assert.equal(r.stdout,'');
  assert.ok(r.stderr.startsWith('ShelfDelta: '));
  assert.ok(!r.stderr.includes(tmp));
  return r.stderr;
}
const folder=path.join(tmp,'样片 Folder');
const film=path.join(folder,'Day 1','原片.mov');
const payload=Buffer.from('fictional private content');
fs.mkdirSync(path.dirname(film),{recursive:true});
fs.writeFileSync(film,payload);
fs.writeFileSync(path.join(folder,'zero.bin'),'');
fs.mkdirSync(path.join(folder,'empty folder'));

test('help explains how measurements are collected',()=>assert.match(ok('--help'),/No file contents/));
test('scan is repeatable with spaces, Unicode and empty files',()=>{
  const text=ok('scan',folder);
  assert.equal(text,ok('scan',folder));
  assert.deepEqual(S.parse(text).files,[{path:'Day 1/原片.mov',bytes:payload.length},{path:'zero.bin',bytes:0}]);
  assert.ok(!text.includes('private content'));assert.ok(!text.includes(tmp));
});
test('scanning uses no file-reading API and leaves existing data untouched',()=>{
  const old=fs.readFileSync, before=fs.statSync(film);
  try {
    fs.readFileSync=()=>assert.fail('file contents requested');
    assert.equal(scan(folder).files.length,2);
  } finally {fs.readFileSync=old;}
  assert.deepEqual(fs.readFileSync(film),payload);
  assert.equal(fs.statSync(film).mtimeMs,before.mtimeMs);
});
test('CLI can write a snapshot without leaking any original names',()=>{
  const target=path.join(tmp,'masked.json');
  assert.equal(ok('scan',folder,'--mask','-o',target),'');
  const raw=fs.readFileSync(target,'utf8');
  assert.doesNotMatch(raw,/样片|原片|zero\.bin|Day 1/);
  assert.equal(S.parse(raw).files.length,2);
});
test('existing output is never overwritten, including an input file',()=>{
  const copy=path.join(tmp,'own.json');
  fs.copyFileSync(example('after'),copy);
  const original=fs.readFileSync(copy);
  assert.match(refusal('inspect',copy,'-o',copy),/already exists/);
  assert.deepEqual(fs.readFileSync(copy),original);
});
test('symbolic directory links are rejected both inside and above a scan',()=>{
  const outer=path.join(tmp,'tree');
  fs.mkdirSync(outer);
  const link=path.join(outer,'link');
  fs.symlinkSync(folder,link,process.platform==='win32'?'junction':'dir');
  for(const dir of [outer,link,path.join(link,'Day 1')])refusal('scan',dir);
});
test('missing input, plain file and folder-as-JSON fail cleanly',()=>{
  refusal('scan',path.join(tmp,'missing'));refusal('scan',film);refusal('inspect',folder);
});
test('binary input is not decoded lossily',()=>{
  const f=path.join(tmp,'bad.json');fs.writeFileSync(f,Buffer.from([0xff,0xfe,0x00]));
  refusal('inspect',f);
});
test('failure never creates a partial output',()=>{
  const dest=path.join(tmp,'unused.json');
  refusal('inspect',film,'-o',dest);
  assert.equal(fs.existsSync(dest),false);
});
test('unknown, duplicate and context-specific flags are rejected',()=>{
  for(const args of [['scan',folder,'--mask','--mask'],['inspect',example('after'),'--lang','zh'],
      ['scan',folder,'--format','svg'],['compare',example('before')],['scan',folder,'-o'],['nope']]) refusal(...args);
});
const compare=['compare',example('before'),example('after')];
test('summary exposes changes and the largest current entry',()=>{
  const r=JSON.parse(ok(...compare));
  assert.equal(r.paired,true);assert.equal(r.totals.delta,3764387840);
  assert.equal(r.items[0].path,'Footage');assert.equal(r.items[0].size,12*2**30);
});
test('JSON project reimport reproduces exact summary and CSV',()=>{
  const output=path.join(tmp,'film project.json');
  ok(...compare,'--format','project','-o',output);
  for(const fmt of ['json','csv']) assert.equal(ok('inspect',output,'--format',fmt),ok(...compare,'--format',fmt));
  refusal('compare',output,example('after'));
});
test('joint aliasing preserves net and growth statistics',()=>{
  const result=ok(...compare,'--mask');
  assert.doesNotMatch(result,/Island|Footage|Reel/);
  assert.deepEqual(JSON.parse(result).totals,JSON.parse(ok(...compare)).totals);
});
test('report metric and language are effective',()=>{
  const svg=ok(...compare,'--format','svg','--lang','zh','--metric','released');
  assert.match(svg,/缩减量   4.5 GiB/);assert.match(svg,/Old previews/);
  refusal('inspect',example('after'),'--format','svg','--metric','released');
});
test('single HTML is deterministic, embeds the license and refuses overwrite',()=>{
  const tool=path.join(__dirname,'../tools/inline.cjs');
  const build=name=>spawnSync(process.execPath,[tool,path.join(tmp,name)],{cwd:tmp,encoding:'utf8'});
  for(const n of ['a.html','b.html'])assert.equal(build(n).status,0);
  const read=n=>fs.readFileSync(path.join(tmp,n),'utf8');
  assert.equal(read('a.html'),read('b.html'));assert.match(read('a.html'),/MIT License/);
  assert.doesNotMatch(read('a.html'),/<script src=|<link rel="stylesheet"/);
  assert.notEqual(build('a.html').status,0);
});
