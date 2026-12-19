#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const S = require('../src/core.js');
const V = require('../src/map.js');
const help = [
  'ShelfDelta · read-only local directory measurements',
  '  shelfdelta scan <directory> [-o <snapshot.json>] [--mask]',
  '  shelfdelta compare <before.json> <after.json> [--format json|csv|svg|project]',
  '                     [--metric size|growth|released] [--lang en|zh] [--mask] [-o <file>]',
  '  shelfdelta inspect <snapshot-or-project.json> [same options as compare]',
  'Refuses existing outputs, symbolic links, special files and unreadable entries.',
  'Use --mask with compare to keep aliases consistent across both inputs.',
  'Scans trusted, stable directories only. No file contents are read during scan.'
].join('\n');

function scan(input) {
  const root = path.resolve(input);
  const stat = fs.lstatSync(root);
  if (!stat.isDirectory() || stat.isSymbolicLink() || !path.basename(root)) throw new Error('DIRECTORY');
  // Do not silently change an identity if any ancestor redirects through a symlink.
  let parent = path.dirname(root);
  while (parent !== path.dirname(parent)) {
    if (fs.lstatSync(parent).isSymbolicLink()) throw new Error('LINK');
    parent = path.dirname(parent);
  }
  const files = [], todo = [['', root]];
  let chars = 0, dirs = 0;
  while (todo.length) {
    const [prefix, dir] = todo.pop();
    const handle = fs.opendirSync(dir, {encoding: 'buffer'});
    try {
      for (let item; (item = handle.readSync()); ) {
        const name = Buffer.isBuffer(item.name) ? new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(item.name) : item.name;
        const file = path.join(dir, name), relative = prefix + name;
        if (relative.length > 1024 || relative.split('/').length > 64) throw new Error('PATH');
        const meta = fs.lstatSync(file);
        if (meta.isSymbolicLink()) throw new Error('LINK');
        if (meta.isDirectory()) {
          if (++dirs > S.MAX_FOLDERS) throw new Error('COUNT');
          todo.push([relative + '/', file]);
        } else if (meta.isFile()) {
          if (files.length >= S.MAX_FILES || (chars += relative.length) > S.MAX_CHARS) throw new Error('COUNT');
          files.push({path: relative, bytes: meta.size});
        } else throw new Error('SPECIAL');
      }
    } finally {handle.closeSync();}
  }
  return S.snapshot(path.basename(root), files);
}
function load(name) {
  const f = fs.lstatSync(name);
  if (!f.isFile() || f.size > S.MAX_JSON) throw new Error('LENGTH');
  const bytes = fs.readFileSync(name);
  return S.parse(new TextDecoder('utf8', {fatal: true}).decode(bytes));
}
function options(args, command) {
  const opt = {}, allowed = command === 'scan' ? ['-o', '--mask'] : ['--lang', '--format', '--metric', '--mask', '-o'];
  while (args.length) {
    const key = args.shift();
    if (!allowed.includes(key) || Object.hasOwn(opt, key)) throw new Error('OPTIONS');
    const value = key === '--mask' ? true : args.shift();
    if (!value || String(value).startsWith('-')) throw new Error('OPTIONS');
    opt[key] = value;
  }
  const language = opt['--lang'] || 'en', metric = opt['--metric'] || 'size', format = opt['--format'] || 'json';
  if (!['en', 'zh'].includes(language) || !S.metrics.includes(metric) ||
      !['json','csv','svg','project'].includes(format)) throw new Error('OPTIONS');
  if (format !== 'svg' && (opt['--lang'] || opt['--metric'])) throw new Error('OPTIONS');
  return {output: opt['-o'], mask: opt['--mask'], zh: language === 'zh', metric, format};
}
function run(args) {
  const command = args.shift();
  if (command === '--help' || command === '-h') return console.log(help);
  if (!['scan', 'compare', 'inspect'].includes(command)) throw new Error('OPTIONS');
  const inputs = args.splice(0, command === 'compare' ? 2 : 1);
  if (inputs.length !== (command === 'compare' ? 2 : 1) || inputs.some(s => s.startsWith('-'))) throw new Error('OPTIONS');
  const opts = options(args, command);
  let data = command === 'scan' ? scan(inputs[0]) : command === 'inspect' ? load(inputs[0]) :
    S.project(...inputs.map(load));
  if (opts.mask) data = S.mask(data);
  let out;
  if (command === 'scan') out = S.serialize(data);
  else {
    const p = data.format === 'shelfdelta/project' ? data : S.project(null, data);
    const tree = S.build(p.before, p.after);
    if (opts.format === 'csv') out = S.csv(tree);
    else if (opts.format === 'svg') out = V.report(tree, opts.metric, opts.zh);
    else if (opts.format === 'project') out = S.serialize(p);
    else out = JSON.stringify({format:'shelfdelta/summary',version:1,paired:tree.paired,
      label:tree.root.name,totals:S.sum([tree.root]),items:S.ordered(tree.root.children,'size').map(n=>({
        path:n.path,kind:n.kind,...S.sum([n])
      }))}, null, 2) + '\n';
  }
  if (opts.output) fs.writeFileSync(opts.output, out, {flag:'wx'});
  else process.stdout.write(out);
}
if (require.main === module) {
  try {run(process.argv.slice(2));}
  catch (e) {
    const reason = e.code || e.message;
    const labels = {
      DIRECTORY:'Choose a folder below the volume root.', LINK:'Link encountered; choose a directory without links.',
      SPECIAL:'Only regular files and folders are supported.', OPTIONS:'Invalid arguments. Run shelfdelta --help.',
      EEXIST:'Output already exists.', ENOENT:'Input or output directory not found.',
      EACCES:'Permission denied. No partial result was used.', EPERM:'Permission denied.',
      PATH:'An entry has an unsupported path.', COUNT:'The selected folder exceeds the scan limit.',
      LENGTH:'Input too large or not a regular file.', METRIC:'Growth and shrinkage require two snapshots.',
      FORMAT:'Expected ShelfDelta data. Compare requires two single snapshots.',
      DUPLICATE:'A path occurs twice.', JSON:'Malformed JSON.', SIZE:'Invalid byte count.', TOTAL:'Total too large.'
    };
    console.error('ShelfDelta: '+(Object.hasOwn(labels,reason)?labels[reason]:'Cannot process this input safely.'));
    process.exitCode = 2;
  }
}
module.exports = {scan, load};
