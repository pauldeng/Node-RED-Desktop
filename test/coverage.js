// `npm run coverage`: Node records the app and the workers, and recordPages() records the pages of the app.
// Then this file makes the report. Node's own report loses data when many processes ran the same file.
import fs from 'node:fs';
import path from 'node:path';
import { SourceMap } from 'node:module';
import { fileURLToPath } from 'node:url';

export async function recordPages(port, exited) {
  const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const socket = new WebSocket(webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  const pages = new Map(); // session -> its last coverage
  let last = 0;
  const send = (method, params, sessionId) => socket.send(JSON.stringify({ id: ++last, method, params, sessionId }));

  socket.onmessage = ({ data }) => {
    const { method, params, sessionId, result } = JSON.parse(data);
    if (method === 'Target.attachedToTarget') {
      send('Profiler.enable', {}, params.sessionId);
      send('Profiler.startPreciseCoverage', { callCount: true, detailed: true }, params.sessionId);
      send('Runtime.runIfWaitingForDebugger', {}, params.sessionId);
      if (params.targetInfo.type === 'page') pages.set(params.sessionId, []);
    }
    const scripts = Array.isArray(result?.result) ? result.result.filter(({ url }) => url.includes('/dist/assets/') && fs.existsSync(`${fileURLToPath(url)}.map`)) : [];
    if (scripts.length) pages.set(sessionId, scripts);
  };
  // The page must wait for the recorder, or the code of its start is not counted.
  send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
  const timer = setInterval(() => { for (const page of pages.keys()) send('Profiler.getBestEffortCoverage', {}, page); }, 500);

  exited.then(() => {
    clearInterval(timer);
    for (const [page, result] of pages) {
      if (result.length) fs.writeFileSync(path.join(process.env.NODE_V8_COVERAGE, `page-${page}.json`), JSON.stringify({ result }));
    }
  });
}

// A line ran if one process ran it. Only lines with code count: no template, style, import, comment or line with only brackets.
function report(folder) {
  const ran = {}; // file -> the lines that ran
  const maps = {};
  for (const name of fs.readdirSync(folder)) {
    for (const { url, functions } of JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8')).result) {
      if (!url.startsWith('file:')) continue;
      const file = path.relative('.', fileURLToPath(url));
      if (!/^(electron|dist)\//.test(file)) continue;
      const text = fs.readFileSync(file, 'utf8');
      if (file.startsWith('dist')) maps[file] ??= new SourceMap(JSON.parse(fs.readFileSync(`${file}.map`, 'utf8')));

      const active = new Uint8Array(text.length); // the inner ranges come after the outer ranges
      for (const { ranges } of functions) for (const { startOffset, endOffset, count } of ranges) active.fill(count > 0 ? 1 : 0, startOffset, endOffset);

      let offset = 0;
      for (const [index, line] of text.split('\n').entries()) {
        for (const { index: column } of line.matchAll(/\w+/g)) {
          if (!active[offset + column]) continue;
          const { originalSource, originalLine } = maps[file]?.findEntry(index, column) ?? { originalSource: file, originalLine: index };
          if (originalSource) (ran[path.relative('.', maps[file] ? path.resolve(path.dirname(file), originalSource) : file)] ??= new Set()).add(originalLine + 1);
        }
        offset += line.length + 1;
      }
    }
  }

  const all = { electron: [0, 0], src: [0, 0] };
  for (const file of fs.globSync(['electron/**/*.js', 'src/**/*.{js,vue}']).sort()) {
    let inScript = !file.endsWith('.vue'), inComment = false;
    const code = [];
    for (const [index, line] of fs.readFileSync(file, 'utf8').split('\n').map(line => line.trim()).entries()) {
      if (/^<\/?script/.test(line)) { inScript = line[1] !== '/'; continue; }
      if (line.startsWith('/*')) inComment = true;
      if (inScript && !inComment && /\w/.test(line) && !/^(\/\/|import )/.test(line)) code.push(index + 1);
      if (line.includes('*/')) inComment = false;
    }
    if (!code.length) continue;
    const missed = code.filter(line => !ran[file]?.has(line));
    const sum = all[file.split('/')[0]];
    sum[0] += code.length - missed.length;
    sum[1] += code.length;
    console.log(`${String(Math.round(100 * (1 - missed.length / code.length))).padStart(4)} %  ${file}  ${missed.length ? `not run: ${missed.join(' ')}` : ''}`);
  }
  for (const [name, [run, total]] of Object.entries(all)) console.log(`${name}: ${(100 * run / total).toFixed(1)} % of ${total} lines`);
}

if (import.meta.main) report(process.argv[2]);
