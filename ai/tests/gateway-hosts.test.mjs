import test from 'node:test';
import assert from 'node:assert/strict';
import {gatewayConfig, createGateway} from '../src/gateway.mjs';

const env={PUBLIC_ORIGIN:'https://site.example',BACKEND_SESSION_URL:'https://site.example/backend/auth/session'};

test('gateway accepts its own Render host next to the website host', () => {
  assert.deepEqual(gatewayConfig(env).hosts,['site.example']);
  assert.deepEqual(gatewayConfig({...env,RENDER_EXTERNAL_HOSTNAME:'esham-ai.onrender.com',GATEWAY_HOSTS:' Other.example ,'}).hosts,['site.example','esham-ai.onrender.com','other.example']);
});

test('health answers any host; other routes still require an allowed host', async () => {
  const config={...gatewayConfig({...env,RENDER_EXTERNAL_HOSTNAME:'esham-ai.onrender.com'})};
  const server=await createGateway({config,loadCatalog:async()=>[],authenticate:async()=>null});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const port=server.address().port;
  const http=await import('node:http');
  const get=(path,host,method='GET',headers={})=>new Promise((resolve,reject)=>{const req=http.request({host:'127.0.0.1',port,path,method,headers:{Host:host,...headers}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});req.on('error',reject);req.end(method==='POST'?JSON.stringify({message:'hi',language:'en'}):undefined);});
  try {
    assert.equal(await get('/health','10.0.0.5:10000'),200);
    assert.equal(await get('/assistant/chat','evil.example','POST',{Origin:'https://site.example','Content-Type':'application/json'}),403);
    assert.equal(await get('/assistant/chat','esham-ai.onrender.com','POST',{Origin:'https://site.example','Content-Type':'application/json'}),200);
  } finally { server.close(); }
});
