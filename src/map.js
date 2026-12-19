/* SVG views are generated from numeric geometry, never a screenshot or external asset. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(require('./core.js'));
  else root.ShelfView = make(root.ShelfDelta);
})(globalThis, function (S) {
  'use strict';
  const ink = '#182b2a';
  const palette = [
    ['#186057','#ffffff'], ['#ffac79','#362012'], ['#adcbff','#132b4e'],
    ['#f5d96f','#342911'], ['#90daba','#0a3d32'], ['#c8c1f5','#261c4b'],
    ['#ee9190','#431b20'], ['#97d7e1','#18333d'], ['#d4e49e','#314020'],
    ['#d8c8bc','#2c2720'], ['#7ea3d0','#112332'], ['#e7a4cd','#481935']
  ];
  const col = (node,i) => node.kind === 'group' ? ['#dfe6e3', ink] : palette[i % palette.length];
  const escape = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[c]);
  const round = n => Number(n.toFixed(3));
  const metricName = (metric, zh) => ({size: zh ? '当前占用' : 'Current size', growth: zh ? '增长量' : 'Growth',
    released: zh ? '缩减量' : 'Shrinkage'})[metric];
  const nameFor = (n, zh) => n.kind === 'group' ? (zh ? '其他 ' + n.children.length + ' 项' : 'Other ' + n.children.length) : n.name;
  function fit(str, width, size) {
    const units = c => /[il ,.:;'!|]/.test(c) ? .4 : /[MW@%]/.test(c) ? 1 : /[\x20-\x7e]/.test(c) ? .68 : 1.12;
    let cost = 0, clipped = '';
    for (const c of str) {
      if (cost + units(c) <= width / size - 1.1) clipped += c;
      cost += units(c);
      if (cost > width / size) return clipped ? clipped + '…' : '';
    }
    return str;
  }
  function text(x,y,s,size,weight=500,extra='') {
    return '<text x="'+round(x)+'" y="'+round(y)+'" font-size="'+size+'" font-weight="'+weight+'" '+extra+'>'+escape(s)+'</text>';
  }
  function icon(kind,x,y,size) {
    const path = kind === 'folder' ? 'M2 6Q2 4 4 4H9L12 7H20Q22 7 22 9V18Q22 20 20 20H4Q2 20 2 18ZM2 10H22'
      : kind === 'file' ? 'M5 2H14L19 7V22H5ZM14 2V8H19M9 13H15M9 17H13' : 'M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z';
    return '<path d="'+path+'" transform="translate('+x+' '+y+') scale('+round(size/24)+')" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>';
  }
  function geometry(boxes, metric, zh, interactive) {
    const total = boxes.reduce((s,b)=>s+b.node[metric],0);
    return boxes.map((b,i)=>{
      const n = b.node, name = nameFor(n,zh);
      const w = Math.max(0,b.w-3), h = Math.max(0,b.h-3);
      if (w <= .1 || h <= .1) return '';
      const [bg,fg] = col(n,i);
      const pad = w > 240 && h > 170 ? 22 : w > 134 && h > 94 ? 14 : 8;
      const large = w > 238 && h > 178, medium = w > 152 && h > 110;
      const pct = Math.round(n[metric]/total*1000)/10;
      const amount = S.fmt(n[metric]);
      const legend = name + ' · ' + amount + ' · ' + pct + '%';
      const attrs = interactive ? ' data-i="'+i+'" tabindex="0" role="button" aria-label="'+escape(legend)+'"' : '';
      const content = ['<g transform="translate('+round(b.x+1.5)+' '+round(b.y+1.5)+')" color="'+fg+'" fill="'+fg+'"'+attrs+'>',
        '<title>'+escape(legend)+'</title>',
        '<rect width="'+round(w)+'" height="'+round(h)+'" rx="'+Math.min(9,Math.floor(Math.min(w,h)/6))+'" fill="'+bg+'"/>'];
      const room = w-pad*2;
      if (large || medium) {
        const fs = large ? 23 : 17, is = large ? 24 : 19;
        content.push(icon(n.kind,pad,pad,is));
        if (large && n.kind !== 'file') {
          const meta = zh ? n.children.length+' 项' : n.children.length+(n.children.length===1?' item':' items');
          content.push(text(w-pad,pad+17,meta,13,540,'text-anchor="end" opacity=".9"'));
        }
        const y = pad + is + (large ? 37 : 28);
        content.push(text(pad,y,fit(name,room,fs),fs,660));
        const info = amount + '  ·  ' + pct + '%', small = large ? 16 : 13;
        content.push(text(pad,y+(large?28:21),fit(info,room,small)===info?info:amount,small,520,'opacity=".96"'));
        // A one-level strip: each segment is weighted by a direct child.
        if (h-y > 142 && w > 215 && n.children?.length > 1) {
          const sub = S.compact(n.children,metric,5,.035);
          const grid = S.layout(sub,metric,room,h-y-pad-45);
          for(const item of grid) {
            if(item.w<4 || item.h<4)continue;
            const px=pad+item.x,py=y+45+item.y;
            content.push('<rect x="'+round(px)+'" y="'+round(py)+'" width="'+round(item.w-3)+'" height="'+round(item.h-3)+'" rx="5" opacity=".115"/>');
            const label=fit(nameFor(item.node,zh),item.w-24,13);
            if(label && item.h>38)content.push(text(px+11,py+23,label,13,640));
            if(label && item.h>61 && item.w>107)content.push(text(px+11,py+43,S.fmt(item.node[metric]),12,500,'opacity=".92"'));
          }
        } else if (h-y > 69 && n.children?.length > 1) {
          const parts = S.compact(n.children,metric,24,.012);
          let offset = pad;
          content.push('<g opacity=".42">');
          for (const p of parts) {
            const width = room*p[metric]/n[metric];
            if (width > 2) content.push('<rect x="'+round(offset)+'" y="'+round(h-pad-8)+'" width="'+round(width-2)+'" height="8" rx="2"/>');
            offset += width;
          }
          content.push('</g>');
        }
      } else if (w > 35 && h >= 22) {
        const f = w > 114 && h > 55 ? 15 : 12;
        const withAmount = h > 47 && fit(amount,room,12) === amount;
        const label = fit(name,room,f);
        content.push(text(pad,withAmount?Math.min(pad,9)+f:h/2+f*.34,label,f,640));
        if (withAmount) content.push(text(pad,Math.min(pad,9)+f+18,amount,12,500));
      }
      content.push('</g>');
      return content.join('');
    }).join('');
  }
  const font = 'system-ui,Segoe UI,Arial,sans-serif';
  function view(nodes,metric,width,height,zh,interactive=true) {
    const list = S.compact(nodes,metric,width < 480 ? 10 : 18,width < 480 ? .014 : .006);
    const boxes = S.layout(list,metric,width,height);
    const label = metricName(metric,zh);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+width+' '+height+'" width="'+width+
      '" height="'+height+'" role="group" aria-label="'+escape(label)+'" font-family="'+font+'">'+geometry(boxes,metric,zh,interactive)+'</svg>';
    return {list, boxes, svg};
  }
  function report(tree,metric='size',zh=false,path='') {
    const base = tree.dirs.get(path);
    if (!base || (!tree.paired && metric !== 'size')) throw new Error('METRIC');
    const width=1440,height=860, label = metricName(metric,zh);
    const shown = S.compact(base.children,metric,13,.009);
    const boxes = S.layout(shown,metric,928,610);
    const title = tree.root.name + (path ? ' / ' + path : '');
    const subtitle = label+'   '+S.fmt(base[metric]) + (tree.paired ? (zh?'      净变化   ':'      Net change   ')+S.fmt(base.delta,true) : '');
    const rows = shown.map((n,i)=>{
      const y = 216+i*44;
      return '<rect x="1018" y="'+(y-13)+'" width="14" height="14" rx="3" fill="'+col(n,i)[0]+'"/>'+
        text(1046,y,fit(nameFor(n,zh),236,16),16)+text(1394,y,S.fmt(n[metric]),16,620,'text-anchor="end"');
    }).join('');
    const none = zh?'当前视图没有非零项目。':'No nonzero items in this view.';
    const detail = zh ? '按文件的逻辑字节数统计。增长与缩减分开累加，不代表磁盘实际可回收空间。'
      : 'Logical file sizes. Growth and shrinkage are summed separately; neither measures recoverable disk space.';
    return '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'" role="img" font-family="'+font+'" fill="'+ink+'">'+
      '<title>'+escape(title+' · '+label)+'</title><desc>'+escape(detail)+'</desc><rect width="1440" height="860" fill="#fff"/>'+
      text(42,70,fit(title,1050,36),36,680)+text(44,114,subtitle,21)+text(1396,64,'ShelfDelta',27,720,'text-anchor="end"')+
      '<path d="M44 148H1396" stroke="'+ink+'" stroke-width="2"/><g transform="translate(42 174)">'+
      (boxes.length?geometry(boxes,metric,zh,false):text(0,70,none,20))+'</g>'+rows+
      text(44,824,detail,16,450,'fill="#526564"')+'</svg>\n';
  }
  return {view, report, metricName, nameFor, col, fit, escape, icon};
});
