import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { offlineArticles } from '../scripts/offline-articles.mjs';

test('only public post HTML and its mounted local assets are downloadable', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(),'aw-offline-test-'));
  try {
    for(const dir of ['article','_astro','img']) await fs.mkdir(path.join(directory,dir));
    await fs.writeFile(path.join(directory,'article/index.html'),'<link rel="stylesheet" href="/blog/_astro/app.css"><script src="/blog/_astro/main.js"></script><img src="/blog/img/one.png" srcset="/blog/img/one.png 1x, /blog/img/two.png 2x"><img src="https://external.example/img.png">');
    await fs.writeFile(path.join(directory,'_astro/app.css'),'body{background:url(../img/bg.png)}');
    await fs.writeFile(path.join(directory,'_astro/main.js'),'');
    const deployment={mode:'preview',origin:'https://preview.example',basePath:'/blog/'};
    const entries=[
      {collection:'posts',published:true,indexable:true,path:'/article/',title:'Public'},
      {collection:'posts',published:false,indexable:false,path:'/draft/',title:'Hidden'},
      {collection:'posts',published:true,indexable:false,path:'/unlisted/',title:'Unlisted'},
      {collection:'pages',published:true,indexable:true,path:'/page/',title:'Page'},
    ];
    const articles=await offlineArticles(directory,deployment,entries);
    assert.deepEqual(Object.keys(articles),['/blog/article/']);
    assert.deepEqual(articles['/blog/article/'].assets,[
      '/blog/_astro/app.css','/blog/_astro/main.js','/blog/img/bg.png','/blog/img/one.png','/blog/img/two.png',
    ]);
    assert.equal(articles['/blog/article/'].external,1);
  }finally{await fs.rm(directory,{recursive:true,force:true});}
});
