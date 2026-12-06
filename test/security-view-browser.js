'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const express = require('express');
const pug = require('pug');
const { chromium } = require('playwright-core');

const repo = process.cwd();
process.chdir(process.env.FISPATCH_FIXTURE);
const repoName = 'Repo<&"One';
const revisionNode = 'abc<&"';
const revisionParent = "def<&'";
const errorText = 'failed <img id="injected"> & "quoted"';
const model = {
  ip: '127.0.0.1',
  date: 'fixture-time',
  settings: '{"fixture":"<img id=\\"injected\\">"}',
  reposData: {
    [repoName]: {
      hidden: false,
      settings: { withDistrib: false },
      branches: ['main<&"'],
      branchesMetadata: { 'main<&"': { color: 'red' } },
      revisions: [{ node: revisionNode, parent1: revisionParent, branch: 'main', rev: 1, desc: 'description <img id="injected">', color: 'blue' }]
    }
  },
  files: [{ name: 'bundle<&.zip', size: '10M' }],
  queue: [
    { id: 'task<&1', status: 'done', type: 'makePatch', taskName: 'fixture-task', taskDate: 'today', taskCreator: 'tester', taskStatus: 'done', result: '/file<&.zip' },
    { id: 'task2', status: 'error', taskName: 'failed-task', taskDate: 'today', taskCreator: 'tester', taskStatus: 'failed', result: errorText }
  ]
};
const app = express();
app.get('/', (req, res) => res.type('html').send(pug.renderFile(path.join(repo, 'views/index.pug'), model)));
app.get('/js/bootstrap-waitingfor/bootstrap-waitingfor.js', (req, res) => res.sendFile(require.resolve('bootstrap-waitingfor')));
app.use('/vendor', express.static(process.env.FISPATCH_VENDOR));
app.use(express.static(path.join(repo, 'public')));

(async () => {
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  let browser;
  try {
    browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
    const page = await browser.newPage();
    const errors = [];
    const responses = new Map();
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => {
      const url = new URL(response.url());
      if (url.hostname === '127.0.0.1') responses.set(url.pathname, response.status());
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'load' });
    const dom = await page.evaluate(() => {
      const row = document.querySelector('.repoRow');
      const branch = row.querySelector('.formBranch');
      const start = row.querySelector('.formStartRev');
      const end = row.querySelector('.formEndRev');
      const queue = document.querySelectorAll('#queue tbody tr');
      const file = document.querySelector('#downloadsContainer .fileLink');
      return {
        repoValue: row.querySelector('.selectRepo').value,
        repoText: row.querySelector('.repoName').textContent,
        branchId: branch.id,
        branchValue: branch.options[1].value,
        branchColor: branch.options[1].style.backgroundColor,
        startId: start.id,
        startValue: start.options[1].value,
        endId: end.id,
        endValue: end.options[1].value,
        revisionText: start.options[1].textContent,
        queueId: queue[0].getAttribute('data-id'),
        queueStatus: queue[0].getAttribute('data-status'),
        queueHref: queue[0].querySelector('a').getAttribute('href'),
        errorTitle: queue[1].querySelector('a.error').title,
        downloadHref: file.getAttribute('href'),
        downloadText: file.textContent,
        settings: document.querySelector('#formSettings').value,
        injected: document.querySelectorAll('#injected').length,
        patchButton: !!document.querySelector('#buttonPatchDownload'),
        time: document.querySelector('#serverTime').textContent
      };
    });
    assert.deepEqual(dom, {
      repoValue: repoName, repoText: repoName,
      branchId: 'formBranch' + repoName, branchValue: 'main<&"', branchColor: 'red',
      startId: 'formStartRev' + repoName, startValue: revisionNode + ';' + revisionParent,
      endId: 'formEndRev' + repoName, endValue: revisionNode + ';' + revisionParent,
      revisionText: '[main] 1 description <img id="injected">',
      queueId: 'task<&1', queueStatus: 'done', queueHref: '/file<&.zip', errorTitle: errorText,
      downloadHref: '/shared/bundle<&.zip', downloadText: 'bundle<&.zip',
      settings: model.settings, injected: 0, patchButton: true, time: 'Время на сервере: fixture-time'
    });
    for (const asset of ['/css/main.css', '/js/main.js', '/js/controller.js', '/js/bootstrap-waitingfor/bootstrap-waitingfor.js', '/vendor/jquery/dist/jquery.min.js', '/vendor/bootstrap/dist/js/bootstrap.min.js', '/vendor/bootstrap-select/bootstrap-select.min.js']) {
      assert.equal(responses.get(asset), 200, `asset ${asset} was not served`);
    }
    assert.deepEqual(errors, []);
    console.log('Actual browser DOM and application assets validated. Missing optional assets:', [...responses].filter(([, status]) => status >= 400));
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
