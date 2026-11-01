'use strict';
const $ = id => document.getElementById(id);
let selected, operations = [], lastDocumentId=null, refreshCapabilities=()=>{}, accountMode=false;
function operationLabel(operation) {
 const path=operation.path;
 const key=operation['x-websocket']?'events':path.endsWith('/login')?'login':path.endsWith('/logout')?'logout':path.endsWith('/active')?'active':path.endsWith('/rebuild')?'rebuild':path.endsWith('/downloads')?'download':path.endsWith('/complete-upload')?'verify':path==='/v1/conversions'?'convert':operation.method;
 return tr(key);
}
const artifactNames = ['drawing.json','layers.json','blocks.json','inserts.json','report.json','preview.svg','output.svg','output.dxf','output.dwg','output.pdf','view.cadview','metrics.json'];
function resolvePath() {
  let path = selected.path;
  for (const input of $('parameters').querySelectorAll('[data-parameter]')) path = path.replace(`{${input.dataset.parameter}}`, encodeURIComponent(input.value.trim()));
  if (selected.method === 'post'&&selected.path==='/v1/drawings') path += `?svg=${$('svg').checked}`;
  if (selected.method === 'post'&&selected.path==='/v1/documents') path += `?formatForm=${$('document-format').value}`;
  return path;
}
function updateCurl() {
  if (!selected) return;
  if(selected['x-websocket']){$('curl').textContent="new WebSocket(location.origin.replace(/^http/, 'ws') + '/v1/events')";return;}
  const tokenHeader = accountMode ? ' -b cookies.txt -c cookies.txt -H "X-CAD-Request: 1"' : selected.path.startsWith('/v1/') ? ' -H "Authorization: Bearer $CAD_API_TOKEN"' : '';
  const json=Boolean(selected.requestBody?.content?.['application/json']);
  $('curl').textContent = `curl -X ${selected.method.toUpperCase()} '${location.origin}${resolvePath()}'${tokenHeader}` + (selected.method === 'post' ? json ? " -H 'Content-Type: application/json' --data-binary '@request.json'" : " -H 'Content-Type: application/octet-stream' --data-binary '@source-file'" : '');
}
function selectOperation(operation) {
  selected = operation;
  $('execute').disabled=Boolean(operation['x-websocket']);
  $('response').textContent=operation['x-websocket']?tr('eventsInfo'):'';
  $('selected-title').textContent = operationLabel(operation);
  $('selected-route').textContent = `${operation.method.toUpperCase()} ${operation.path}`;
  $('parameters').replaceChildren();
  for (const parameter of operation.parameters || []) {
    if (parameter.in !== 'path') continue;
    const label = document.createElement('label'); label.textContent = parameter.name;
    const input = parameter.name === 'name' ? document.createElement('select') : document.createElement('input');
    input.dataset.parameter = parameter.name;
    if (parameter.name === 'name') for (const value of artifactNames) { const option = document.createElement('option'); option.value=value; option.textContent=value; input.append(option); }
    else input.placeholder = parameter.name;
    input.addEventListener('input', updateCurl); label.append(input); $('parameters').append(label);
  }
  const json=Boolean(operation.requestBody?.content?.['application/json']);
  $('upload-options').hidden = operation.method !== 'post'||json;
  $('json-options').hidden=!json;
  $('document-format-label').hidden=operation.path!=='/v1/documents';
  $('svg-label').hidden=operation.path!=='/v1/drawings';
  if(json){const example={...operation.requestBody.content['application/json'].example};if(lastDocumentId)example.sourceVersionId=lastDocumentId;$('json-body').value=JSON.stringify(example,null,2);}
  for (const card of document.querySelectorAll('.operation')) card.classList.toggle('active', card.dataset.id === operation.operationId);
  updateCurl();
}
function showOperations() {
  const query = $('search').value.toLowerCase(); $('operations').replaceChildren(); $('navigation').replaceChildren();
  for (const operation of operations.filter(op => `${op.path} ${operationLabel(op)}`.toLowerCase().includes(query))) {
    const card = document.createElement('button'); card.type='button'; card.className='operation'; card.id=operation.operationId; card.dataset.id=operation.operationId;
    const method = document.createElement('span'); method.className=`method ${operation.method}`; method.textContent=operation.method.toUpperCase();
    const path = document.createElement('code'); path.className='route'; path.textContent=operation.path;
    const description = document.createElement('p'); description.textContent=operationLabel(operation);
    card.append(method,path,description); card.addEventListener('click',()=>selectOperation(operation)); $('operations').append(card);
    const link = document.createElement('a'); link.href=`#${operation.operationId}`; link.textContent=`${operation.method.toUpperCase()} ${operation.path}`; link.addEventListener('click',()=>selectOperation(operation)); $('navigation').append(link);
  }
}
async function execute() {
  if (!selected) return;
  const path=resolvePath();
  if (path.includes('{}') || [...$('parameters').querySelectorAll('input')].some(input=>!input.value.trim())) { $('response').textContent=tr('parameters'); return; }
  const headers={'X-CAD-Request':'1'}; if ($('token').value) headers.Authorization=`Bearer ${$('token').value}`;
  const options={method:selected.method.toUpperCase(),headers,credentials:'include'};
  if (selected.method==='post') {
    if(selected.requestBody?.content?.['application/json']){try{JSON.parse($('json-body').value);}catch{$('response').textContent=tr('invalid');return;}headers['Content-Type']='application/json';options.body=$('json-body').value;}
    else{if (!$('file').files[0]) { $('response').textContent=tr('choose'); return; } headers['Content-Type']='application/octet-stream'; options.body=$('file').files[0];}
  }
  const controller=new AbortController(); options.signal=controller.signal; const timeout=setTimeout(()=>controller.abort(),30000);
  $('execute').disabled=true; $('response-status').textContent=tr('sending');
  try {
    const response=await fetch(path,options); $('response-status').textContent=`HTTP ${response.status}`;
    const reader=response.body.getReader(); let length=0, truncated=false; const chunks=[];
    while (true) { const {done,value}=await reader.read(); if(done) break; const available=65536-length; chunks.push(value.slice(0,available)); length+=Math.min(value.length,available); if(value.length>available || length===65536) {truncated=true;await reader.cancel();break;} }
    const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    let text=new TextDecoder().decode(bytes);if(!truncated){try{const parsed=JSON.parse(text);if(selected.path==='/v1/documents'&&response.ok)lastDocumentId=parsed.sourceVersionId;if(selected.path==='/v1/capabilities'&&response.ok)refreshCapabilities(parsed);text=JSON.stringify(parsed,null,2);}catch{}}
    $('response').textContent=text+(truncated?'\n… '+tr('preview'):'');
  } catch(error) { $('response-status').textContent=tr('failed'); $('response').textContent=error.message; }
  finally {clearTimeout(timeout);$('execute').disabled=false;}
}
async function init() {
  try {
    let [runtime,proposal,capability]=await Promise.all([fetch('/openapi.json').then(r=>r.json()),fetch('/openapi-proposal.json').then(r=>r.json()),fetch('/v1/capabilities').then(r=>r.ok?r.json():{})]);
    accountMode=capability.storage==='minio';
    if(accountMode)runtime=await fetch('/openapi-account.json').then(r=>r.json());
    for(const form of ['SVG','PDF']){const option=document.createElement('option');option.textContent=form;$('document-format').append(option);}
    refreshCapabilities=value=>{Object.assign(capability,value);$('target').dispatchEvent(new Event('change'));};
    for(const [path,methods] of Object.entries(runtime.paths)) for(const [method,op] of Object.entries(methods)) if(['get','post','delete'].includes(method)) operations.push({...op,path,method});
    showOperations();selectOperation(operations[0]);
    const urlImport=proposal.paths['/v1/documents/from-url'].post;
    $('source-content-example').textContent="curl -X POST '"+location.origin+"/v1/documents?formatForm=DWG' -H 'Content-Type: application/octet-stream' "+(accountMode?"-b cookies.txt -H 'X-CAD-Request: 1'":"-H 'Authorization: Bearer $CAD_API_TOKEN'")+" --data-binary '@drawing.dwg'";
    $('source-url-example').textContent=JSON.stringify(urlImport.requestBody.content['application/json'].example,null,2);
    $('source-url-accepted').textContent=JSON.stringify(urlImport.responses['202'].content['application/json'].example,null,2);
    $('source-url-completed').textContent=JSON.stringify(urlImport['x-poll'].examples.succeeded,null,2);
    $('source-url-failed').textContent=JSON.stringify(urlImport['x-poll'].examples.failed,null,2);
    $('source-url-responses').textContent='';
    const schema=proposal.paths['/v1/conversions'].post.requestBody.content['application/json'].schema;
    const keys=schema.properties.formatTo.enum;
    for(const key of keys){const span=document.createElement('span');span.textContent=key;$('target-keys').append(span);const option=document.createElement('option');option.value=key;option.textContent=key;$('target').append(option);}
    for(const key of schema.properties.formatForm.enum){const option=document.createElement('option');option.value=key;option.textContent=key;$('source-format').append(option);}
    function example(){const key=$('target').value,source=$('source-format').value;$('proposal-example').textContent=JSON.stringify({sourceVersionId:lastDocumentId||'server-issued-version-id',formatForm:source,formatTo:key,targetOptions:capability.conversionProfiles?.[key]?{profile:capability.conversionProfiles[key]}:{}},null,2);const ready=capability.sourceReaders?.includes(source)&&capability.targetWriters?.includes(key);$('pair-status').textContent=ready?tr('partial'):tr('planned');$('pair-status').classList.toggle('live',Boolean(ready));}
    $('source-format').value='THREEJSVIEW';$('target').value='DWG';$('target').addEventListener('change',example);$('source-format').addEventListener('change',example);example();
    const health=await fetch('/healthz');$('service-status').textContent=health.ok?tr('online'):tr('offline');$('service-status').classList.toggle('live',health.ok);
  }catch(error){$('response').textContent=error.message;$('service-status').textContent=tr('failed');}
}
$('search').addEventListener('input',showOperations);$('execute').addEventListener('click',execute);$('svg').addEventListener('change',updateCurl);$('document-format').addEventListener('change',updateCurl);init();

window.addEventListener('docs-language',()=>{showOperations();if(selected)selectOperation(selected);$('target').dispatchEvent(new Event('change'));fetch('/healthz').then(r=>{$('service-status').textContent=tr(r.ok?'online':'offline')}).catch(()=>{$('service-status').textContent=tr('offline')});});
