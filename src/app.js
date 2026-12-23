/* ShelfDelta | Offline browser controller. Data lives only in this page. */
(() => {
  'use strict';
  const S = window.ShelfDelta, V = window.ShelfView;
  const $ = id => document.getElementById(id);
  const all = sel => document.querySelectorAll(sel);
  const languageKey = 'shelfdelta.language';
  function preferredChinese() {
    try {
      const saved = localStorage.getItem(languageKey);
      if (saved === 'zh') return true;
      if (saved === 'en') return false;
    } catch (_) {
      // File URLs, private browsing and storage policies may disable local storage.
    }
    return navigator.language.toLowerCase().startsWith('zh');
  }
  const linkedLocale = new URLSearchParams(location.search).get('lang')?.toLowerCase();
  const linkedLanguage = ['zh', 'zh-cn', 'zh-hans'].includes(linkedLocale) ? 'zh'
    : linkedLocale === 'en' ? 'en' : null;
  let zh = linkedLanguage ? linkedLanguage === 'zh' : preferredChinese();
  const tr = (en, cn) => zh ? cn : en;
  const words = {
    open:['Import','导入'], export:['Export','导出'], scan:['Open folder','选择目录'],
    guide:['How it works','使用说明'], sub:['Storage overview','目录概览'], sample:['Sample data','示例数据'],
    swap:['Swap snapshots','交换前后快照'], total:['Current size','当前占用'], net:['Net change','净变化'],
    size:['Size','占用'], growth:['Growth','增长'], released:['Shrinkage','缩减'], items:['Breakdown','明细'],
    prev:['Previous page','上一页'], next:['Next page','下一页'], close:['Close','关闭'],
    local:['Local only. No uploads or cleanup. Sizes are logical bytes.','仅在本机统计逻辑字节数，不上传、不清理。'],
    restore:['Reset to sample','恢复示例'], before:['Baseline','基线'], after:['Current','当前'],
    search:['Search paths','搜索路径'], name:['Name','名称'], path:['Path','路径'],
    current:['Current','当前'], same:['Unchanged size','大小相同'], added:['Added','新增'], removed:['Removed','移除'], changed:['Resized','大小变动'],
    none:['No matching entries','没有匹配的项目'], entire:['All folders','全部目录']
  };
  const t = key => tr(...words[key]);
  function element(tag, value, cls) {
    const node = document.createElement(tag);
    if (value != null) node.textContent = value;
    if (cls) node.className = cls;
    return node;
  }
  function button(label, fn, cls) {
    const el = element('button', label, cls);
    el.type = 'button';
    el.onclick = fn;
    return el;
  }
  function label(el, text) {
    el.title = text;
    el.setAttribute('aria-label', text);
  }
  const write = (id, value) => { $(id).textContent = value; };
  const number = n => n.toLocaleString(zh ? 'zh-CN' : 'en-US');
  const bytes = n => number(n) + ' B';
  let p, tree, base, sample, metric, page, rows, group, matches, hoverText;
  let revision = 0, filePaths;
  const pageSize = 10;
  const modal = $('modal');
  function dialog(title, ...nodes) {
    write('title',title);
    $('body').replaceChildren(...nodes);
    if (!modal.open) modal.showModal();
    $('dismiss').focus();
  }
  function option(id, title, desc, fn) {
    const el = button(title, fn, 'option');
    el.id = id;
    if (desc) el.append(element('small', desc));
    return el;
  }
  const note = text => element('p',text,'note');
  const para = text => element('p',text);
  $('dismiss').onclick = () => modal.close();
  function error(e) {
    const errors = {
      LENGTH: ['The input or output is too large. Try a smaller directory.', '输入或输出过大，请尝试较小的目录。'],
      COUNT: ['Select a nonempty folder with up to 100,000 files and 125,000 folders.', '请选择非空目录，最多 10 万个文件、12.5 万个子目录。'],
      FOLDER: ['This browser did not supply relative paths. Import a CLI snapshot instead.', '浏览器未提供相对路径，请用命令行生成快照后导入。'],
      PATH: ['A path is unsupported or too long.', '存在不支持或过长的路径。'],
      DUPLICATE: ['A path occurs more than once.', '路径重复。'],
      CONFLICT: ['A path is both a file and a directory.', '同一路径同时是文件和目录。'],
      BASE: ['A baseline must be a single snapshot.', '基线必须是单份快照。'],
      JSON: ['Invalid JSON.', '不是有效的 JSON。']
    };
    const reason = errors[e.code] || ['Check the ShelfDelta format, labels and byte counts.', '请检查 ShelfDelta 格式、名称和字节数。'];
    dialog(tr('Could not complete that action','操作未完成'), para(tr(...reason)), note(tr('Your view has not changed.','已保留原来的视图。')));
  }
  function install(data, demo=false) {
    const checked = S.build(data.before, data.after);
    revision++;
    filePaths = new Set(checked.leaves.map(f=>f.path));
    p = data; tree = checked; sample = demo;
    metric = 'size';
    modal.close();
    translate();
    openPath('');
  }
  function translate() {
    document.documentElement.lang = zh ? 'zh-CN' : 'en';
    document.title = 'ShelfDelta · ' + t('sub');
    all('[data-t]').forEach(n => {n.textContent = t(n.dataset.t);});
    all('[data-tip]').forEach(n => label(n,t(n.dataset.tip)));
    write('lang',tr('中文','English'));
    label($('find'),t('search'));
    $('find').placeholder = t('search');
    $('path').setAttribute('aria-label',t('path'));
    document.querySelector('.modes').setAttribute('aria-label',tr('Map by','面积依据'));
    $('sample').hidden = !sample;
    for (const id of ['reverse','deltaBlock','changeBlock','netName']) $(id).hidden = !tree.paired;
    document.querySelector('aside').classList.toggle('single',!tree.paired);
    for (const [id,key] of [['baseline','before'],['current','after']]) {
      const text = p[key] ? t(key)+' · '+p[key].label : tr('+ Add baseline','＋ 添加基线');
      write(id,text);
      label($(id),text+' — '+t('open'));
    }
  }
  function stats() {
    const r = tree.root;
    write('heading',sample?'Island Cut':r.name);
    for (const [id,key] of [['size','size'],['delta','delta'],['grew','growth'],['shrank','released']]) {
      write(id,S.fmt(r[key],id==='delta'));
      $(id).title = bytes(r[key]);
    }
    $('delta').classList.toggle('negative',r.delta<0);
    write('count',number(r.count)+tr(r.count===1?' file':' files',' 个文件'));
    write('changeCount',number(r.added+r.removed+r.changed)+tr(' paths affected',' 条路径变动'));
    $('changeCount').title = ['added','removed','changed'].map(k=>t(k)+' '+r[k]).join(' · ');
  }
  function openPath(path, focus=false) {
    base = tree.dirs.get(path);
    group = null;
    $('find').value = '';
    refresh();
    if (focus) $('path').lastElementChild.focus({preventScroll:true});
  }
  function breadcrumb() {
    const nav = $('path');
    const names = [tr('Overview','总览'), ...(base.path?base.path.split('/'):[])];
    const parts = names.map((name,i) => {
      const dest = names.slice(1,i+1).join('/');
      const btn = button(name,()=>openPath(dest,true));
      btn.title = name;
      return btn;
    });
    if (group) parts.push(button(V.nameFor(group,zh),()=>{group=null;refresh();}));
    nav.replaceChildren();
    parts.forEach((b,i)=>{
      if (i) nav.append(element('span','›','chevron'));
      nav.append(b);
    });
    parts.at(-1).setAttribute('aria-current','location');
    nav.scrollLeft = nav.scrollWidth;
  }
  function details(n) {
    const item = (title,value) => {
      const el = element('div',null,'fileData');
      el.append(element('b',title),element('span',value));
      return el;
    };
    const info = [para(n.path), item(tr('Status','状态'),t(n.state))];
    if (tree.paired) info.push(item(t('before'),n.previousCount?bytes(n.before):'—'));
    info.push(item(t('after'),n.count?bytes(n.size):'—'));
    if (tree.paired) info.push(item(t('net'),(n.delta>0?'+':'')+bytes(n.delta)));
    info.push(button(tr('Show containing folder','进入所在目录'),()=>{
      modal.close();
      openPath(n.path.split('/').slice(0,-1).join('/'),true);
    }));
    dialog(n.name,...info);
  }
  function choose(n) {
    if (n.kind==='file') return details(n);
    if (n.kind==='folder') return openPath(n.path,true);
    // Other is a subset of the current list, not a synthetic path.
    group = n;
    rows = n.children;
    page = 0;
    breadcrumb();
    draw();
    $('path').lastElementChild.focus({preventScroll:true});
  }
  function highlight(index,on) {
    if (index<0) return;
    document.querySelectorAll('[data-i="'+index+'"],[data-chip="'+index+'"]').forEach(el=>el.classList.toggle('lit',on));
    const n = matches.list[index];
    if (n) write('scope',on ? (n.path||V.nameFor(n,zh))+' · '+bytes(n[metric]) : hoverText);
  }
  function link(el,n,i) {
    el.onclick = () => choose(n);
    el.onfocus = el.onpointerenter = () => highlight(i,true);
    el.onblur = el.onpointerleave = () => highlight(i,false);
  }
  function table() {
    const start = page*pageSize, end = Math.min(start+pageSize, rows.length);
    const small = matches.list.findIndex(n=>n.kind==='group');
    const list = $('list');
    list.replaceChildren();
    for (let j=start;j<end;j++) {
      const n = rows[j], k = matches.list.indexOf(n);
      const i = k<0 && n[metric]>0 ? small : k;
      const btn = element('button',null,'row');
      const nm = element('span',null,'nm');
      const name = $('find').value.trim() ? n.path : n.name;
      nm.append(element('i'),element('span', name+(n.kind==='folder' && filePaths.has(n.path)?'/':'')));
      btn.title = n.path+' · '+bytes(n[metric])+(n.state?' · '+t(n.state):'');
      btn.dataset.chip = String(i);
      if (i>=0) btn.style.setProperty('--chip',V.col(matches.list[i],i)[0]);
      btn.append(nm,element('span',S.fmt(n[metric]),'value'));
      if (tree.paired) btn.append(element('span',n.delta ? S.fmt(n.delta,true) : '—','dif '+(n.delta>0?'positive':n.delta<0?'negative':'')));
      btn.setAttribute('aria-label',(n.kind==='folder'?tr('Folder: ','目录：'):tr('File: ','文件：'))+btn.title);
      btn.style.setProperty('--row-height',(100/pageSize)+'%');
      link(btn,n,i);
      list.append(btn);
    }
    if (!rows.length) list.append(element('p',t('none'),'none'));
    list.scrollTop=0;
    $('prev').disabled = page===0;
    $('next').disabled = end===rows.length;
    write('position',(rows.length?number(start+1)+'–'+number(end):'0')+' / '+number(rows.length));
  }
  function draw() {
    const map = $('map');
    matches = V.view(rows,metric,Math.max(1,map.clientWidth),Math.max(1,map.clientHeight),zh);
    const total = S.sum(rows)[metric];
    const help = tr('Select a tile to explore.','点选色块查看明细。');
    hoverText = V.metricName(metric,zh)+' · '+S.fmt(total)+'   ·   '+(total?help:tr('Zero values stay in the list.','零值项目保留在明细中。'));
    write('scope',hoverText);
    if (!matches.list.length) map.replaceChildren(element('p',rows.length?tr('Nothing to map for this metric','本项指标下没有非零数据'):t('none'),'none'));
    else {
      // Geometry contains only numeric attributes, constant styles and XML-escaped labels.
      map.innerHTML = matches.svg;
      map.querySelectorAll('[data-i]').forEach(g=>{
        const i = Number(g.dataset.i);
        link(g,matches.list[i],i);
        g.onkeydown = e=>{
          if (e.key==='Enter'||e.key===' ') {e.preventDefault();choose(matches.list[i]);}
        };
      });
    }
    table();
  }
  function refresh() {
    stats();
    breadcrumb();
    all('[data-mode]').forEach(b=>{
      b.setAttribute('aria-pressed',String(metric===b.dataset.mode));
      b.disabled = !tree.paired && b.dataset.mode!=='size';
    });
    const q = $('find').value.trim();
    rows = S.ordered(group ? group.children : q ? S.search(tree,base,q) : base.children,metric);
    page=0;
    write('listName',t(q?'path':'name'));
    write('sort',t(metric)+' ↓');
    $('restore').hidden = sample && !base.path && !q && !group && metric==='size' && p.before.label.endsWith('01');
    draw();
  }
  $('find').oninput = () => {group=null;refresh();};
  $('prev').onclick = () => {page--;table();};
  $('next').onclick = () => {page++;table();};
  all('[data-mode]').forEach(b=>b.onclick=()=>{metric=b.dataset.mode;group=null;refresh();});
  $('lang').onclick=()=>{
    zh=!zh;
    try { localStorage.setItem(languageKey,zh?'zh':'en'); } catch (_) {}
    translate();
    refresh();
  };
  $('reverse').onclick=()=>install(S.project(p.after,p.before),sample);
  $('restore').onclick=()=>{
    if (sample) return install(window.shelfSample(),true);
    dialog(t('restore'),para(tr('Replace this view? Export your project first to keep a copy.','确定替换当前视图？如要保留，请先导出工程。')),
      button(t('restore'),()=>install(window.shelfSample(),true),'primary'));
  };
  $('guide').onclick = $('sample').onclick = () => dialog(t('guide'),
    para(tr('Island Cut is fictional. Open a folder to start fresh. Export a snapshot, then import it as a baseline after the folder changes.','Island Cut 是虚构示例。选择目录后导出当前快照。等目录有变化，再次选择目录，并把旧快照导入为基线。')),
    para(tr('Tiles show the chosen metric in the current folder. Click a folder to go deeper, a breadcrumb to return, or a file for exact bytes. Search matches all words in a relative path. The top totals always cover the full project.','色块面积对应所选指标。点击目录逐层查看，点击路径返回，点击文件查看精确字节数。搜索匹配相对路径中的全部关键词。顶部始终统计整个工程。')),
    para(tr('Growth and shrinkage sum per-file differences separately. Paths are case-sensitive. A rename counts as removal plus addition; equal sizes do not prove identical content.','增长与缩减按文件路径分别累加。路径区分大小写，重命名算移除再新增；大小相同不代表内容相同。')),
    note(tr('Logical lengths do not measure allocated or safely reclaimable disk space. This page never deletes files. Export to keep your work before closing.','逻辑字节数不代表实际占盘或可安全清理的空间。本页不会删除文件。关闭前请导出需要保留的工程。')));
  function read(id, accept) {
    const input = $(id), rev = ++revision;
    input.value = '';
    input.onchange = async () => {
      if (!input.files.length) return;
      // Resetting the picker also clears the live FileList. Keep the selected File objects.
      const files = Array.from(input.files);
      input.value = '';
      try {
        let data;
        if (id==='directory') data=S.fromFiles(files);
        else {
          if (files[0].size>S.MAX_JSON) throw {code:'LENGTH'};
          data=S.parse(new TextDecoder('utf-8',{fatal:true}).decode(await files[0].arrayBuffer()));
        }
        if (revision===rev) accept(data);
      } catch (e) { if (revision===rev) error(e); }
    };
    input.click();
  }
  const baseline = () => read('json', data=>{
    if (data.format!=='shelfdelta/snapshot') throw {code:'BASE'};
    install(S.project(data,p.after));
  });
  const current = () => read('json',data=>install(data.format==='shelfdelta/project'?data:S.project(null,data)));
  $('baseline').onclick = baseline;
  $('current').onclick = current;
  $('load').onclick = () => dialog(t('open'),
    option('importCurrent',tr('Open a snapshot or project','打开快照或工程'),tr('Replace this view with a ShelfDelta JSON file.','用 ShelfDelta JSON 替换当前视图。'),current),
    option('importBase',tr('Add or replace baseline','添加或更换基线'),tr('Compare a single saved snapshot against the current one.','将单份旧快照与当前快照比较。'),baseline),
    option('importAfter',tr('Compare with a newer snapshot','对比更新的快照'),tr('Use current as the baseline, then load a single snapshot.','使用当前快照作为基线，选择单份新快照。'),()=>read('json',data=>install(S.project(p.after,data)))),
    ...(tree.paired?[button(tr('Remove baseline from this view','在视图中移除基线'),()=>install(S.project(null,p.after)))]:[]));
  $('scan').onclick = () => dialog(t('scan'),
    para(tr('Choose a trusted folder. Only its name, relative file paths and logical sizes are used. No file contents are read. No uploads, changes or deletions.','请选择可信目录。只使用目录名、文件相对路径和逻辑长度，不读文件正文，不上传、不修改也不删除。')),
    note(tr('The browser may call this an upload. Processing stays local. Up to 100,000 files. Empty folders are not listed.','浏览器可能显示「上传」确认，实际仅在本机处理。最多 10 万个文件，不列出空目录。')),
    option('choose',tr('Open as current','作为当前目录打开'),tr('Start a new view without a baseline.','替换当前视图，不带基线。'),()=>read('directory',s=>install(S.project(null,s)))),
    ...(!sample?[option('rescan',tr('Compare against current','与当前快照比较'),p.after.label,()=>read('directory',s=>install(S.project(p.after,s))))]:[]));
  function download(name,mime,make) {
    try {
      const data = make();
      const a = element('a');
      a.href=URL.createObjectURL(new Blob([data],{type:mime+';charset=utf-8'}));
      a.download=name;
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
      modal.close();
    } catch(e) {error(e);}
  }
  $('export').onclick = () => {
    const json = (name,make)=>()=>download(name+'.json','application/json',make);
    dialog(t('export'),
      option('snapshot',tr('Current snapshot · JSON','当前快照 · JSON'),tr('Use later as a baseline.','留作下次比较的基线。'),json('snapshot',()=>S.serialize(p.after))),
      option('project',tr('Full project · JSON','完整工程 · JSON'),tr('All available snapshots with original names.','包含全部快照和原始名称。'),json('project',()=>S.serialize(p))),
      option('masked',tr('Aliased project · JSON','别名工程 · JSON'),tr('Names replaced; sizes and structure remain. Not anonymous.','替换名称，仍保留大小和结构，不能保证匿名。'),json('masked',()=>S.serialize(S.mask(p)))),
      option('csv',tr('All files · CSV','全部文件 · CSV'),tr('Exact byte counts, including removed paths.','保留精确字节数，含已移除的路径。'),()=>download('files.csv','text/csv',()=>S.csv(tree))),
      option('report',tr('Folder report · SVG','目录报告 · SVG'),(base.path||tree.root.name)+' · '+t(metric)+tr(' · ignores search',' · 忽略搜索'),()=>download('report.svg','image/svg+xml',()=>V.report(tree,metric,zh,base.path))),
      note(tr('Except for aliases, exports can contain original paths. Review before sharing.','除别名工程外，导出内容可能包含原始路径。分享前请检查。')));
  };
  install(window.shelfSample(),true);
  new ResizeObserver(draw).observe($('map'));
})();
