/* The island film is a fictional pair of workdays, not a filesystem scan. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(require('./core.js'));
  else root.shelfSample = make(root.ShelfDelta);
})(globalThis, function (S) {
  'use strict';
  return function sample() {
    const a = [], b = [];
    function add(path, prev, now) {
      if (prev != null) a.push({path, bytes: Math.round(prev * 1048576)});
      if (now != null) b.push({path, bytes: Math.round(now * 1048576)});
    }
    function batch(prefix, type, amount, prev, now) {
      let used = 0;
      const total = amount * (amount + 1) / 2;
      for (let i = 1; i <= amount; i++) {
        const end = used + i;
        const split = n => n == null ? null : Math.round(n * end / total) - Math.round(n * used / total);
        add(prefix + String(i).padStart(3, '0') + '.' + type, split(prev), split(now));
        used = end;
      }
    }
    batch('Footage/Day 01/Reel A/A-', 'mov', 11, 4096, 4096);
    batch('Footage/Day 01/Reel B/B-', 'mov', 8, 3072, 3072);
    batch('Footage/Day 02/Dock/Dock-', 'mov', 8, 4224, 4224);
    add('Footage/Day 02/Sunset.mov', null, 896);
    batch('Render cache/Conform/Audio-', 'cfa', 25, 1024, 1024);
    batch('Render cache/Sequence 01/Ferry-', 'mxf', 6, 1024, null);
    batch('Render cache/Sequence 02/Ferry-', 'mxf', 12, null, 3072);
    add('Render cache/Sequence 02/Island master.mxf', null, 2816);
    batch('Proxies/Day 01/A-', 'mov', 19, 2304, 2304);
    batch('Proxies/Day 02/B-', 'mov', 8, 1024, 1024);
    add('Proxies/Day 02/Sunset.mov', null, 256);
    batch('Audio/Interviews/Take-', 'wav', 35, 1536, 1536);
    batch('Audio/Seashore/Field-', 'wav', 14, 512, 512);
    batch('Audio/Music/Bells-', 'wav', 8, 384, 768);
    add('Exports/Rough cut v1.mp4', 3072, 2048);
    batch('Stills/Location notes/Beach-', 'tif', 37, 1024, 1024);
    batch('Stills/Contact sheets/Pier-', 'tif', 5, null, 512);
    batch('Backups/Weekend/Island-', 'zip', 4, 2048, 1024);
    batch('Artwork/Credits/Ink-', 'psd', 8, 640, 768);
    batch('Projects/Editing room/Scene-', 'edit', 12, 256, 384);
    add('Projects/Island Cut.edit', 6, 12);
    add('Projects/Notes.txt', 8, 8);
    batch('Old previews/Preview-', 'mp4', 6, 1536, null);
    return S.project(S.snapshot('Island Cut · 01', a), S.snapshot('Island Cut · 02', b));
  };
});
