> **Development has moved.** [Open the maintained project](https://github.com/duyuuu2159/duyu-offline/tree/main/apps/shelfdelta). This repository preserves the original versions and history.

# ShelfDelta

[简体中文](README.zh-CN.md) · [Example snapshots](examples/) · [MIT](LICENSE)

**Which folder grew the most?** It may not be the largest one. ShelfDelta compares two local folder snapshots and sizes each tile by **current size**, **growth** or **shrinkage**. Drill down to the files behind a change. No uploads, background scans or automatic cleanup.

![ShelfDelta’s interactive treemap and file breakdown for the fictional Island Cut edit](docs/desktop.png)

**Language links.** Open `shelfdelta.html?lang=zh-CN` or append `?lang=en` to the editor URL to choose the initial UI language. Without a recognised value the usual default applies. The language switch stays available.

## Try it without scanning anything

Open [index.html](index.html) in a modern browser with `src/` beside it. No installation, server or network connection is needed. The interface follows your browser language; use the header to switch between English and 简体中文. Your explicit choice is remembered locally after reload. Only that display preference is stored—the snapshots and project data remain in page memory unless you export them.

The opening view uses **Island Cut**, a fictional film project. **Size** shows that `Footage` is largest at 12 GiB. Choose **Growth** and `Render cache` leads instead. Open that folder, then switch between **Growth** and **Shrinkage**: `Sequence 02` added 5.75 GiB while `Sequence 01` lost 1 GiB. A net change of +4.75 GiB hides that distinction.

Select a file for exact bytes or use the breadcrumbs to go back. Search matches **all** space-separated words anywhere in a file’s relative path, ignoring case, within the current folder. Try `day sunset` from **Overview**. Small tiles may be grouped under **Other**; zero values remain in the list. The top totals always describe the entire project.

## Measure your own folder

1. Choose **Open folder → Open as current** and select a trusted, nonempty folder. The browser may call this an “upload.” ShelfDelta processes the selection locally.
2. Choose **Export → Current snapshot · JSON**. Save it **outside** the folder so the next scan won’t count it.
3. Later, open the same folder as current and choose **Import → Add or replace baseline** to load the old snapshot. If the original view is still open, **Open folder → Compare against current** does both steps in one pass.
4. Choose **Export → Full project · JSON** to keep both snapshots. **Import → Open a snapshot or project** restores the data. The page keeps your work in memory only; export before reloading or closing.

If folder selection is unavailable, use the CLI below and import its JSON. To compare two saved snapshots in the browser, open the older one and choose **Import → Compare with a newer snapshot**.

## Command line

Use Node.js 20+ from the project directory. No package installation is required. The installed command is `shelfdelta`; the examples run the same CLI from source.

```sh
node tools/shelf.cjs compare examples/before.json examples/after.json
node tools/shelf.cjs compare examples/before.json examples/after.json --format project -o edit.local.json
node tools/shelf.cjs inspect edit.local.json --format svg --metric growth --lang en -o growth.svg
node tools/shelf.cjs inspect edit.local.json --format csv -o files.csv
```

The first command compares [before](examples/before.json) and [after](examples/after.json). Expect 212 → 220 files, with **20 added**, **12 removed** and **34 resized**.

| Baseline (B) | Current (B) | Growth (B) | Shrinkage (B) | Net (B) |
| ---: | ---: | ---: | ---: | ---: |
| 29,139,927,040 | 32,904,314,880 | 8,596,226,048 | 4,831,838,208 | +3,764,387,840 |

For a real comparison, replace `./my-folder` with your folder and run the second scan **after** it changes:

```sh
node tools/shelf.cjs scan "./my-folder" -o before.local.json
node tools/shelf.cjs scan "./my-folder" -o after.local.json
node tools/shelf.cjs compare before.local.json after.local.json --mask --format project -o share.local.json
```

- `scan` records a single snapshot. Use a stable folder below the volume root. The CLI stops on symbolic links, special files or traversal errors rather than silently skipping them.
- `compare` requires two single snapshots, older first. `inspect` accepts one snapshot or project. Both print a JSON summary by default. Use `-o` for a **new** file in an existing directory; otherwise output goes to stdout. Invalid inputs or existing targets report an error on stderr and exit with code 2.
- Only `--format svg` accepts `--metric size|growth|released` and `--lang en|zh`. Defaults: `size`, `en`. Growth and shrinkage (`released`) require a pair. The CLI reports the root; the browser reports the open folder, ignoring search.

## Data and privacy

A scan uses the folder name, relative paths and logical file lengths, **not file contents**. Import reads the selected JSON. ShelfDelta never deletes scanned files. Ordinary exports can reveal original names and paths.

| Output | What it contains |
| --- | --- |
| Snapshot | A single UTF-8 JSON inventory, suitable as a future baseline. |
| Project | `shelfdelta/project` version 1, with `before` (snapshot or `null`) and `after` (snapshot). |
| Aliased project | Replaced labels and path components. Structure, repeated names as matching aliases and exact sizes remain observable. |
| CSV | Every file, including removed paths. Blank sizes mean absent; `0` means an empty file. Formula-like paths get a leading apostrophe. |
| SVG | Static 1440 × 860 report. |
| CLI summary | `shelfdelta/summary`: totals and top-level entries. Use `--format project`, **not** the default summary, to reopen a comparison. |

Minimal snapshot:

```json
{"format":"shelfdelta/snapshot","version":1,"label":"Edit","files":[{"path":"Audio/intro.wav","bytes":4096}]}
```

**Mask the pair together.** Use **Aliased project** or `compare --mask --format project` on the two originals. Independently masked scans can assign different aliases to the same name. Masking does not guarantee anonymity. Review exports before sharing or committing them.

## Interpretation and limits

- Paths match exactly, **including case**. A rename counts as removal plus addition. Equal sizes do not prove equal contents. Growth adds the positive per-path differences; shrinkage adds the magnitudes of negative ones. Net = growth − shrinkage.
- Logical bytes are not disk allocation or safely reclaimable space. Hard-linked paths count separately. Empty directories have no snapshot entries. Browser scans cover only the files the picker supplies.
- Per snapshot: 100,000 files, 125,000 subfolders and 8,000,000 UTF-16 code units across paths. Use unique relative paths with `/`, up to 1,024 code units and 64 components of up to 255 each. No empty components, `.`, `..`, backslashes, colons or control characters. File lengths and totals must be nonnegative safe integers. Snapshot and project JSON files are limited to 64 MiB each.

## Build and test

```sh
npm test
npm run portable
npm pack --dry-run
```

The standalone `dist/shelfdelta.html` embeds the styles, scripts, sample and MIT notice. The builder refuses to overwrite it. For another copy, run `node tools/inline.cjs dist/another.html` with a new name.

The GitHub Actions workflow (`.github/workflows/test.yml`) runs the core and CLI tests, portable build, SVG export and package dry run on Windows and Ubuntu with Node 20, 22 and 24. Optional browser checks: make `playwright-core` available to Node, set `BROWSER_EXE` to a Chromium or Edge executable, then run `npm run browser`. `STUDIO_PATH` defaults to `index.html`; set it to `dist/shelfdelta.html` to test the standalone build. Use a dedicated `QA_OUT` directory (default `.qa/browser`).
