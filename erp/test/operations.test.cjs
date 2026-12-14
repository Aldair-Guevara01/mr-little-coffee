const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const source=fs.readFileSync(path.join(__dirname,'../src/components/operations.tsx'),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
const exportsObject={};
new Function('exports','require',js)(exportsObject,specifier=>specifier==='../integration'?{}:require(specifier));
test('CSV quotes cells, preserves commas/newlines and neutralizes spreadsheet formulas',()=>{
  const csv=exportsObject.csvText([['=HYPERLINK("bad")',' +SUM(1,2)','@cmd','-10','normal, text','two\nlines',42]]);
  assert.ok(csv.startsWith('\uFEFF'));assert.match(csv,/"'=HYPERLINK\(""bad""\)"/);assert.match(csv,/"' \+SUM\(1,2\)"/);assert.match(csv,/"'@cmd"/);assert.match(csv,/"'-10"/);assert.match(csv,/"normal, text"/);assert.match(csv,/"two\nlines"/);assert.ok(csv.endsWith('"42"'));
});
test('event editor represents UTC instants as El Salvador wall time across day boundaries',()=>{
  assert.equal(exportsObject.localDateTime('2030-02-11T01:30:00.000Z'),'2030-02-10T19:30');
  assert.equal(exportsObject.localDateTime('2030-02-11T06:00:00.000Z'),'2030-02-11T00:00');
});
test('pagination clamps the visible page after records disappear',()=>{
  assert.deepEqual(exportsObject.pageRows([1,2,3],9,2),[3]);assert.deepEqual(exportsObject.pageRows([],4),[]);
});
test('report range accepts 366 inclusive days and rejects impossible or reversed dates',()=>{
  assert.equal(exportsObject.reportRangeError('2028-01-01','2028-12-31'),'');
  assert.equal(exportsObject.reportRangeError('2028-02-29','2028-02-29'),'');
  assert.match(exportsObject.reportRangeError('2028-01-01','2029-01-01'),/366/);
  assert.match(exportsObject.reportRangeError('2027-02-29','2027-03-01'),/válidas/);
  assert.match(exportsObject.reportRangeError('2028-05-12','2028-05-11'),/posterior/);
  assert.match(exportsObject.reportRangeError('','2028-05-11'),/válidas/);
});
