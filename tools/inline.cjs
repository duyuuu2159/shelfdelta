'use strict';
const fs=require('node:fs'), path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const out=path.resolve(process.argv[2]||path.join(root,'dist','shelfdelta.html'));
const html=read('index.html')
 .replace(/<link rel="stylesheet" href="(src\/[a-z.]+)">/g,(_,p)=>'<style>\n'+read(p)+'\n</style>')
 .replace(/<script src="(src\/[a-z.]+)"><\/script>/g,(_,p)=>'<script>\n'+read(p).replace(/<\/script/ig,'<\\/script')+'\n</script>')
 .replace('</head>',()=>'\n<!--\n'+read('LICENSE')+'\n-->\n</head>');
if(/(?:href|src)="src\//.test(html)||!html.includes('MIT License'))throw new Error('Incomplete bundle');
fs.mkdirSync(path.dirname(out),{recursive:true});
fs.writeFileSync(out,html,{flag:'wx'});
console.log('Built '+path.basename(out)+' ('+Buffer.byteLength(html)+' bytes).');
