import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {apps,reports,html} from './fixtures.mjs';
const host=await build({entryPoints:['tests/host.jsx'],bundle:true,write:false,define:{'process.env.NODE_ENV':'"production"'}});
const bundle=await readFile('dist/webapp/main.js');
createServer((req,res)=>{
    const u=new URL(req.url,'http://localhost');
    if(u.pathname==='/host.js'){res.setHeader('Content-Type','text/javascript');res.end(host.outputFiles[0].text);}
    else if(u.pathname==='/plugin.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle);}
    else if(u.pathname.endsWith('/apps')){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({apps}));}
    else if(u.pathname.endsWith('/reports')){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({app:apps.find(a=>a.key===u.searchParams.get('app')),reports:u.searchParams.get('app')==='another'?[]:reports,checked:Date.now(),truncated:false}));}
    else{res.setHeader('Content-Type','text/html');res.end(html.replace('</body>','<script src="/host.js"></script><script src="/plugin.js"></script><script>document.getElementById("open").click()</script></body>'));}
}).listen(5201,'127.0.0.1',()=>console.log('Deployments fixture preview: http://localhost:5201'));
