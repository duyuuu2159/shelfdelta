/* ShelfDelta core · MIT. No runtime dependencies or filesystem access. */
(function (root, make) {
  'use strict';
  const lib = make();
  if (typeof module === 'object' && module.exports) module.exports = lib;
  else root.ShelfDelta = lib;
})(globalThis, function () {
  'use strict';
  const MAX_FILES = 100000, MAX_FOLDERS = 125000, MAX_CHARS = 8000000;
  const MAX_JSON = 64 * 1024 * 1024;
  const metrics = ['size', 'growth', 'released'];
  const compareText = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  const requireValue = (ok, code) => {
    if (!ok) throw Object.assign(new Error(code), {code});
  };
  const safe = v => typeof v === 'string' && v.length > 0 &&
    !/[\p{Cc}\p{Cs}\u202A-\u202E\u2066-\u2069\uFFFE\uFFFF]/u.test(v);
  function checkPath(path) {
    requireValue(safe(path) && path.length <= 1024 && !/[\\:]/.test(path), 'PATH');
    const parts = path.split('/');
    requireValue(parts.length <= 64 && parts.every(s => s && s !== '.' && s !== '..' && s.length <= 255), 'PATH');
    return parts;
  }

  function snapshot(label, files) {
    requireValue(safe(label) && label.trim() && label.length <= 255 && !/[\\/:]/.test(label), 'LABEL');
    requireValue(Array.isArray(files) && files.length <= MAX_FILES, 'COUNT');
    const paths = new Set(), folders = new Set();
    let total = 0, chars = 0;
    const copy = [];
    for (const item of files) {
      requireValue(item && typeof item === 'object', 'FORMAT');
      const {path, bytes} = item;
      const parts = checkPath(path);
      requireValue((chars += path.length) <= MAX_CHARS, 'LENGTH');
      requireValue(Number.isSafeInteger(bytes) && bytes >= 0, 'SIZE');
      requireValue(Number.isSafeInteger(total += bytes), 'TOTAL');
      requireValue(!paths.has(path), 'DUPLICATE');
      requireValue(!folders.has(path), 'CONFLICT');
      let parent = '';
      for (const p of parts.slice(0, -1)) {
        parent = parent ? parent + '/' + p : p;
        requireValue(!paths.has(parent), 'CONFLICT');
        folders.add(parent);
        requireValue(folders.size <= MAX_FOLDERS, 'COUNT');
      }
      paths.add(path);
      copy.push({path, bytes: bytes || 0});
    }
    copy.sort((a, b) => compareText(a.path, b.path));
    return {format: 'shelfdelta/snapshot', version: 1, label, files: copy};
  }

  function fromFiles(files) {
    requireValue(files && files.length > 0 && files.length <= MAX_FILES, 'COUNT');
    let label = '';
    const rows = [];
    for (const file of files) {
      const raw = file.webkitRelativePath;
      requireValue(typeof raw === 'string' && raw.includes('/'), 'FOLDER');
      const i = raw.indexOf('/'), root = raw.slice(0, i);
      requireValue(i > 0 && (!label || label === root), 'FOLDER');
      label = root;
      // Deliberately read only path and length, never file contents or timestamps.
      rows.push({path: raw.slice(i + 1), bytes: file.size});
    }
    return snapshot(label, rows);
  }

  function normalize(obj) {
    requireValue(obj && obj.version === 1 && obj.format === 'shelfdelta/snapshot', 'FORMAT');
    return snapshot(obj.label, obj.files);
  }
  function project(before, after) {
    return {format: 'shelfdelta/project', version: 1, before: before === null ? null : normalize(before), after: normalize(after)};
  }
  function parse(text) {
    requireValue(typeof text === 'string' && text.length <= MAX_JSON, 'LENGTH');
    let obj;
    try { obj = JSON.parse(text.replace(/^\uFEFF/, '')); }
    catch { requireValue(false, 'JSON'); }
    if (obj && obj.version === 1 && obj.format === 'shelfdelta/project') return project(obj.before, obj.after);
    return normalize(obj);
  }
  function serialize(value) {
    const checked = parse(JSON.stringify(value));
    const text = JSON.stringify(checked) + '\n';
    requireValue(new TextEncoder().encode(text).length <= MAX_JSON, 'LENGTH');
    return text;
  }
  function mask(value) {
    // Assign aliases over the union, never separately for before and after.
    const data = parse(JSON.stringify(value));
    const paired = data.format === 'shelfdelta/project';
    const snapshots = paired ? [data.before, data.after].filter(Boolean) : [data];
    const aliases = new Map();
    for (const s of snapshots) {
      for (const f of s.files) for (const part of f.path.split('/')) aliases.set(part, '');
    }
    let seq = 0;
    for (const k of Array.from(aliases.keys()).sort(compareText)) aliases.set(k, (++seq).toString(36));
    const apply = (s, label) => {
      if (!s) return null;
      return snapshot(label, s.files.map(f => ({
        path: f.path.split('/').map(k => aliases.get(k)).join('/'), bytes: f.bytes
      })));
    };
    return paired ? project(apply(data.before, 'A'), apply(data.after, 'B')) : apply(data, 'Snapshot');
  }
  function stats() {
    return {before: 0, size: 0, growth: 0, released: 0, delta: 0, count: 0, previousCount: 0, added: 0, removed: 0, changed: 0};
  }
  const keys = Object.keys(stats());
  function sum(items) {
    const out = stats();
    for (const x of items) for (const k of keys) out[k] += x[k];
    return out;
  }
  function folder(path, name) {
    return {path, name, kind: 'folder', children: new Map(), ...stats()};
  }
  function build(before, after) {
    const p = project(before, after);
    const paired = p.before !== null;
    const old = new Map((p.before?.files || []).map(f => [f.path, f.bytes]));
    const root = folder('', p.after.label);
    const dirs = new Map([['', root]]), leaves = [];
    function add(path, a, b) {
      let parent = root;
      const parts = path.split('/'), name = parts.pop();
      for (const component of parts) {
        const key = 'd:' + component;
        let child = parent.children.get(key);
        if (!child) {
          const subpath = parent.path ? parent.path + '/' + component : component;
          child = folder(subpath, component);
          parent.children.set(key, child);
          dirs.set(subpath, child);
        }
        parent = child;
      }
      const size = b ?? 0, before = a ?? 0, delta = paired ? size - before : 0;
      const added = Number(paired && a == null);
      const removed = Number(b == null);
      const changed = Number(paired && !added && !removed && delta !== 0);
      const leaf = {
        path, name, kind: 'file', before, size, delta, count: Number(b != null), previousCount: Number(a != null),
        growth: Math.max(0, delta), released: Math.max(0, -delta), added, removed, changed,
        state: !paired ? 'current' : added ? 'added' : removed ? 'removed' : changed ? 'changed' : 'same'
      };
      leaves.push(leaf);
      // A file can become a folder or vice versa between snapshots.
      parent.children.set('f:' + name, leaf);
    }
    for (const f of p.after.files) {
      add(f.path, old.get(f.path), f.bytes);
      old.delete(f.path);
    }
    for (const [path, bytes] of old) add(path, bytes, null);
    function finish(node) {
      node.children = Array.from(node.children.values());
      for (const c of node.children) if (c.kind === 'folder') finish(c);
      Object.assign(node, sum(node.children));
    }
    finish(root);
    return {root, dirs, leaves, paired};
  }
  function ordered(nodes, metric) {
    requireValue(metrics.includes(metric), 'METRIC');
    return [...nodes].sort((a, b) => b[metric] - a[metric] || compareText(a.path, b.path) || compareText(a.kind, b.kind));
  }
  function search(tree, base, query) {
    const key = base.path ? base.path + '/' : '';
    const terms = query.trim().toLowerCase().split(/\s+/);
    return tree.leaves.filter(f => f.path.startsWith(key) && terms.every(t => f.path.toLowerCase().includes(t)));
  }
  function compact(nodes, metric, cap = 18, minShare = .004) {
    requireValue(Number.isInteger(cap) && cap >= 2 && minShare >= 0 && minShare <= 1, 'LAYOUT');
    const live = ordered(nodes, metric).filter(n => n[metric] > 0);
    if (!live.length) return [];
    const total = live.reduce((a, n) => a + n[metric], 0);
    let n = live.findIndex(node => node[metric] / total < minShare);
    if (n < 0) n = live.length;
    n = Math.max(1, Math.min(n, live.length > cap ? cap - 1 : live.length));
    if (n === live.length || (n === live.length - 1 && live.length <= cap)) return live;
    const rest = live.slice(n);
    return live.slice(0, n).concat({name: '', path: '', kind: 'group', children: rest, ...sum(rest)});
  }

  // Greedy squarified treemap, with a final residual strip to absorb float error.
  function layout(nodes, metric, width, height) {
    requireValue(metrics.includes(metric), 'METRIC');
    requireValue([width, height].every(n => Number.isFinite(n) && n > 0 && n <= 1e6), 'LAYOUT');
    const data = nodes.filter(n => n[metric] > 0);
    if (!data.length) return [];
    const total = data.reduce((s, n) => s + n[metric], 0);
    requireValue(Number.isSafeInteger(total), 'TOTAL');
    let x = 0, y = 0, w = width, h = height, i = 0;
    const boxes = [], scale = w * h / total;
    const areas = data.map(n => n[metric] * scale);
    while (i < data.length) {
      const vertical = w >= h, span = vertical ? h : w;
      let sum = 0, lo = Infinity, hi = 0, cost = Infinity, j = i;
      while (j < data.length) {
        const a = areas[j], next = sum + a;
        const aMin = Math.min(lo, a), aMax = Math.max(hi, a);
        const t = next * next / (span * span);
        const c = Math.max(aMax / t, t / aMin);
        if (j !== i && c > cost) break;
        cost = c; lo = aMin; hi = aMax; sum = next; j++;
      }
      const extent = vertical ? w : h;
      const strip = j === data.length ? extent : Math.min(extent, sum / span);
      let pos = 0;
      for (let k = i; k < j; k++) {
        const len = Math.max(0, k === j - 1 ? span - pos : areas[k] / sum * span);
        boxes.push({node: data[k], x: vertical ? x : x + pos, y: vertical ? y + pos : y,
          w: vertical ? strip : len, h: vertical ? len : strip});
        pos += len;
      }
      if (vertical) { x += strip; w -= strip; }
      else { y += strip; h -= strip; }
      i = j;
    }
    return boxes;
  }
  function fmt(n, sign = false) {
    const value = Math.abs(n);
    const units = ['B','KiB','MiB','GiB','TiB','PiB'];
    let i = 0;
    while (i < units.length - 1 && value >= 1024 ** (i+1)) i++;
    const amount = value / 1024 ** i;
    return (n < 0 ? '−' : sign && n > 0 ? '+' : '') + Number(amount.toFixed(i === 0 ? 0 : amount < 10 ? 2 : 1)) + ' ' + units[i];
  }
  function csv(tree) {
    const header = ['path','status','before_bytes','current_bytes','growth_bytes','released_bytes','net_bytes'];
    function field(text) {
      const safe = /^\s*[=+\-@]/.test(text) ? "'" + text : text;
      return '"' + safe.replaceAll('"', '""') + '"';
    }
    const lines = [header.join(',')];
    for (const f of ordered(tree.leaves, 'size')) {
      lines.push([field(f.path), f.state, f.previousCount ? f.before : '', f.count ? f.size : '',
        ...(tree.paired ? [f.growth, f.released, f.delta] : ['', '', ''])].join(','));
    }
    return lines.join('\r\n') + '\r\n';
  }
  return Object.freeze({snapshot, fromFiles, normalize, project, parse, serialize, mask, build, sum, ordered, search,
    compact, layout, fmt, csv, metrics: Object.freeze(metrics), MAX_FILES, MAX_FOLDERS, MAX_JSON, MAX_CHARS});
});
