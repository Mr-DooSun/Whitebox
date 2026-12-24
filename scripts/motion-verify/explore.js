#!/usr/bin/env node
'use strict';
// Developer aid: launch one invisible app and run a scratch function against it.
//   node scripts/motion-verify/explore.js <checkout> <file.js> [run-dir] [--reduced] [--light]
// <file.js> exports async ({ app, page, ws, pause }) => {}.
const path = require('path');
const { launchApp, workspaceApi, pause } = require('./lib/harness');
(async () => {
  const [checkout, file, runDir] = process.argv.slice(2).filter(a => !a.startsWith('--'));
  const app = await launchApp({ checkout, runDir: path.resolve(runDir || '/tmp/wbmv/x/run'), reduced: process.argv.includes('--reduced'), theme: process.argv.includes('--light') ? 'light' : 'dark' });
  try { await require(path.resolve(file))({ app, page: app.page, ws: workspaceApi(app.page), pause }); }
  catch (error) { console.error('ERR', error); }
  console.log('cleanup', JSON.stringify(await app.close()));
})();
