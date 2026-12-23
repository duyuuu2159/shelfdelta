'use strict';
// Optional offline acceptance test. No network, no real user directory and no app internals.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..');
const out = path.resolve(process.env.QA_OUT || path.join(root,'.qa','browser'));
const entry = path.resolve(process.env.STUDIO_PATH || path.join(root,'index.html'));
const file = name => path.join(out,name);
const get = name => fs.readFileSync(file(name),'utf8');
const sample = name => path.join(root,'examples',name+'.json');
const widths = [1440,1366,1280,1120,1024,960,820,768,480,390,360,320];

async function main() {
  fs.mkdirSync(out,{recursive:true});
  const browser = await chromium.launch({executablePath:process.env.BROWSER_EXE,headless:true});
  const errors = [], network = [], checks = [];
  try {
    const page = await browser.newPage({locale:'zh-CN', hasTouch:true, offline:true,
      viewport:{width:1440,height:920}, acceptDownloads:true});
    page.setDefaultTimeout(7000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {if (['warning','error'].includes(m.type())) errors.push(m.text());});
    page.on('request', r => {if (!/^(file|blob|data):/.test(r.url())) network.push(r.url());});
    page.on('requestfailed', r => errors.push(r.url()));
    const el = selector => page.locator(selector);
    const read = selector => el(selector).textContent();
    const click = selector => el(selector).click();
    const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const shot = async name => {
      await page.mouse.move(0,0);
      await settle();
      await page.screenshot({path:file(name+'.png'),fullPage:true,animations:'disabled'});
    };
    const download = async (id, name) => {
      await click('#export');
      const [d] = await Promise.all([page.waitForEvent('download'),click('#'+id)]);
      await d.saveAs(file(name));
      assert.ok(fs.statSync(file(name)).size > 0);
    };
    const choose = async (id, source, expectError=false) => {
      await click(id.startsWith('import') ? '#load' : '#scan');
      const [picker] = await Promise.all([page.waitForEvent('filechooser'),click('#'+id)]);
      await picker.setFiles(source);
      await page.waitForFunction(() => !document.querySelector('#modal').open ||
        document.querySelector('#title').textContent === '操作未完成');
      assert.equal(await el('#modal').isVisible(), expectError, await read('#body'));
      if (expectError) await click('#dismiss');
    };
    const url = pathToFileURL(entry).href;
    await page.goto(url);
    assert.equal(page.url(),url);
    assert.equal(await page.title(),'ShelfDelta · 目录概览');
    assert.equal(await read('#heading'),'Island Cut');
    assert.equal(await read('#size'),'30.6 GiB');
    assert.equal(await read('#delta'),'+3.51 GiB');
    assert.equal(await read('#count'),'220 个文件');
    assert.equal(await read('#changeCount'),'66 条路径变动');
    assert.ok(await el('#map g[data-i]').count() >= 5);
    await shot('desktop-zh');
    await click('#lang');
    assert.equal(await read('#count'),'220 files');
    await shot('desktop');
    await page.reload();
    assert.equal(await page.title(),'ShelfDelta · Storage overview');
    assert.equal(await read('#count'),'220 files');
    await click('#lang');
    assert.equal(await read('#count'),'220 个文件');
    await page.reload();
    assert.equal(await page.title(),'ShelfDelta · 目录概览');
    assert.equal(await read('#count'),'220 个文件');
    checks.push('Explicit language choice survives reload without saving project data');
    await click('#lang');
    await click('#guide');
    assert.match(await read('#body'),/never deletes/);
    await page.keyboard.press('Escape');
    await click('#lang');
    checks.push('Bilingual overview, sample totals and help');
    await el('#map g[data-i]').first().press('Enter');
    assert.equal(await el('#path button').last().textContent(),'Footage');
    await el('#map g[data-i]').first().press('Space');
    assert.equal(await el('#path button').count(),3);
    await el('#path button').first().click();
    await click('[data-mode=released]');
    assert.match(await el('#list .row').first().textContent(),/Old previews/);
    await click('[data-mode=size]');
    await el('#find').fill('mov');
    const initial = await read('#position');
    await click('#next');
    assert.match(await read('#position'),/^11–20/);
    await click('#prev');
    assert.equal(await read('#position'),initial);
    await el('#list .row').first().click();
    assert.match(await read('#title'),/\.mov$/);
    assert.equal(await el('#body .fileData').count(),4);
    await click('#dismiss');
    await el('#find').fill('Day 02 Sunset.mov');
    assert.equal(await el('#list .row').count(),2);
    await el('#list .row').first().click();
    await click('#body button');
    assert.equal(await el('#path button').last().textContent(),'Day 02');
    await el('#find').fill('nonexistent-token');
    assert.match(await read('#list'),/没有匹配/);
    await click('#restore');
    checks.push('Keyboard drill-down, breadcrumb, metrics, search, pagination and file details');
    await click('[data-mode=growth]');
    assert.match(await el('#list .row').first().textContent(),/Render cache.*5\.75 GiB/);
    for (const [id,name] of Object.entries({snapshot:'snapshot.json',project:'project.json',
      masked:'masked.json',csv:'files.csv',report:'report.svg'})) await download(id,name);
    assert.deepEqual(JSON.parse(get('snapshot.json')),JSON.parse(fs.readFileSync(sample('after'),'utf8')));
    assert.equal(JSON.parse(get('masked.json')).after.label,'B');
    assert.doesNotMatch(get('masked.json'),/Island|Footage|\.mov/);
    assert.match(get('report.svg'),/增长/);
    assert.equal(get('files.csv').trim().split('\n').length,233);
    checks.push('Five exported files, masked project and 232 CSV paths');
    await choose('importCurrent',{name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{')},true);
    assert.equal(await el('[data-mode=growth]').getAttribute('aria-pressed'),'true');
    assert.equal(await read('#delta'),'+3.51 GiB');
    await choose('importCurrent',file('snapshot.json'));
    assert.ok(await el('#reverse').isHidden());
    assert.ok(await el('[data-mode=released]').isDisabled());
    await choose('importBase',file('project.json'),true);
    assert.ok(await el('#reverse').isHidden());
    await choose('importBase',sample('before'));
    assert.equal(await read('#delta'),'+3.51 GiB');
    await click('#reverse');
    assert.equal(await read('#delta'),'−3.51 GiB');
    assert.equal(await read('#count'),'212 个文件');
    await choose('importAfter',sample('after'));
    await download('project','pair.json');
    assert.equal(get('pair.json'),get('project.json'));
    await choose('importCurrent',file('project.json'));
    await download('project','reopened.json');
    assert.equal(get('reopened.json'),get('project.json'));
    await choose('importCurrent',file('masked.json'));
    assert.equal(await read('#delta'),'+3.51 GiB');
    checks.push('Invalid imports preserve view, swap, compare, project round trip and aliases');
    const sandbox = fs.mkdtempSync(file('测试 文件夹-'));
    fs.mkdirSync(path.join(sandbox,'clips'));
    fs.writeFileSync(path.join(sandbox,'clips','拍摄.bin'),Buffer.alloc(617));
    fs.writeFileSync(path.join(sandbox,'empty.txt'),'');
    await choose('choose',sandbox);
    assert.equal(await read('#size'),'617 B');
    assert.equal(await read('#count'),'2 个文件');
    await download('snapshot','folder.json');
    assert.deepEqual(JSON.parse(get('folder.json')).files,[
      {path:'clips/拍摄.bin',bytes:617},{path:'empty.txt',bytes:0}
    ]);
    fs.writeFileSync(path.join(sandbox,'second.bin'),Buffer.alloc(23));
    await choose('rescan',sandbox);
    assert.equal(await read('#delta'),'+23 B');
    await click('#restore');
    await click('#dismiss');
    assert.equal(await read('#delta'),'+23 B');
    await click('#restore');
    await click('#body .primary');
    assert.equal(await read('#heading'),'Island Cut');
    checks.push('Temporary folder, rescan, empty file and reset confirmation');
    for (const width of widths) {
      await page.setViewportSize({width,height:width===320?568:844});
      await settle();
      const overflow = await page.evaluate(() => ['html','header','main','#map','aside'].filter(selector => {
        const e = document.querySelector(selector);
        return e.scrollWidth > e.clientWidth + 1;
      }));
      assert.deepEqual(overflow,[],'Horizontal overflow at '+width+': '+overflow.join(', '));
      if (width===390) await shot('mobile-zh');
    }
    await el('[data-mode=growth]').tap();
    await el('#list .row').first().tap();
    assert.equal(await el('#path button').last().textContent(),'Render cache');
    await el('#export').tap();
    assert.ok(await el('#modal').isVisible());
    await el('#dismiss').tap();
    checks.push('Responsive layouts and touch controls');
    assert.deepEqual(errors,[]);
    assert.deepEqual(network,[]);
    const report = {checks,offline:true,widths,errors,network};
    fs.writeFileSync(file('browser-report.json'),JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify(report));
  } finally {
    await browser.close();
  }
}
main().catch(e => {console.error(e);process.exitCode=1;});
