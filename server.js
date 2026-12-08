import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import handler from './api/parties.js';
import patchHandler from './api/patches.js';

const paths = {
  '/':['index.html','text/html; charset=utf-8'],
  '/style.css':['style.css','text/css; charset=utf-8'],
  '/app.js':['app.js','text/javascript; charset=utf-8'],
  '/patches':['patches.html','text/html; charset=utf-8'],
  '/patches.js':['patches.js','text/javascript; charset=utf-8'],
  '/patch-snapshot.json':['patch-snapshot.json','application/json; charset=utf-8']
};
createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path === '/api/patches') {
    await patchHandler(req,res);
    return;
  }
  if (path === '/api/parties') {
    if (req.method === 'POST') {
      try {
        let data = '';
        for await (const chunk of req) {
          data += chunk;
          if (data.length > 8192) throw new Error();
        }
        req.body = JSON.parse(data);
      } catch {
        res.writeHead(400).end();
        return;
      }
    }
    await handler(req,res);
    return;
  }
  const file = Object.hasOwn(paths,path) && paths[path];
  if (!file) {
    res.writeHead(404).end();
    return;
  }
  try {
    const content = await readFile(new URL('./public/'+file[0],import.meta.url));
    res.writeHead(200,{'Content-Type':file[1]}).end(content);
  } catch {
    res.writeHead(500).end();
  }
}).listen(Number(process.env.PORT || 3000),'0.0.0.0');
