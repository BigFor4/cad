const fs=require('fs');
const path=require('path');
const assert=require('assert');
const artifactPrefix=process.env.CAD_QA_DOCS_PREFIX||'out/docs';
// QA dependency comes from the existing frontend; it is never used by the converter.
const {chromium}=require(process.env.CAD_QA_PLAYWRIGHT || path.resolve(__dirname,'../../p0323-esti-mate-maintenance-frontend/node_modules/playwright'));
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CAD_QA_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--headless=new']});
 try {
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  page.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:8099/'))external.push(r.url());});
  await page.goto('http://127.0.0.1:8099/docs');
  await page.locator('#service-status').filter({hasText:'SERVICE ONLINE'}).waitFor();
  assert.equal(await page.locator('.operation').count(),10);
  assert.equal(await page.locator('#target option').count(),7);
  assert.equal(await page.locator('#source-format option').count(),7);
  assert((await page.locator('#url-import-plan').innerText()).includes('PLANNING · CHƯA EXECUTE'));
  assert.equal(await page.locator('#url-import-plan button').count(),0);
  assert.equal(JSON.parse(await page.locator('#source-url-example').innerText()).formatForm,'DWG');
  assert.equal(JSON.parse(await page.locator('#source-url-accepted').innerText()).status,'queued');
  assert.equal(JSON.parse(await page.locator('#source-url-completed').innerText()).sourceVersionId.length,32);
  assert.equal(JSON.parse(await page.locator('#source-url-failed').innerText()).error.code,'SOURCE_HASH_MISMATCH');
  assert((await page.locator('#source-url-responses').innerText()).includes('HTTP 503'));
  await page.locator('#getRuntimeCapabilities').click();await page.locator('#execute').click();
  await page.locator('#response-status').filter({hasText:'HTTP 200'}).waitFor();await page.locator('#response').filter({hasText:'original-python'}).waitFor();
  await page.locator('#token').fill('temporary-qa-placeholder');
  assert(!(await page.locator('#curl').innerText()).includes('temporary-qa-placeholder'));
  await page.locator('#token').fill('');
  await page.screenshot({path:artifactPrefix+'-desktop.png',fullPage:true});
  await page.locator('#source-ingestion').screenshot({path:artifactPrefix+'-source-input.png'});
  await page.locator('#source-format').selectOption('THREEJSVIEW');await page.locator('#target').selectOption('DWG');
  let example=JSON.parse(await page.locator('#proposal-example').innerText());assert(example.formatForm==='THREEJSVIEW'&&example.formatTo==='DWG');
  await page.locator('#source-format').selectOption('PDF');await page.locator('#target').selectOption('SVG');
  example=JSON.parse(await page.locator('#proposal-example').innerText());assert(example.formatForm==='PDF'&&example.formatTo==='SVG');
  await page.locator('#search').fill('artifacts');assert.equal(await page.locator('.operation').count(),1);await page.locator('#search').fill('');
  await page.locator('#submitRuntimeRead').click();await page.locator('#file').setInputFiles('E1 - Standard/E1 - Standard/23-1210/TITLE.dwg');await page.locator('#execute').click();
  await page.locator('#response-status').filter({hasText:'HTTP 202'}).waitFor();
  const job=JSON.parse(await page.locator('#response').innerText());
  await page.locator('#getRuntimeJob').click();await page.locator('[data-parameter="jobId"]').fill(job.id);
  let state;
  for(let i=0;i<20;i++){await page.locator('#execute').click();await page.locator('#response-status').filter({hasText:'HTTP 200'}).waitFor();state=JSON.parse(await page.locator('#response').innerText());if(state.status==='succeeded'||state.status==='failed')break;await page.waitForTimeout(500);}
  assert.equal(state.status,'succeeded');
  await page.locator('#getRuntimeArtifact').click();await page.locator('[data-parameter="jobId"]').fill(job.id);await page.locator('[data-parameter="name"]').selectOption('report.json');await page.locator('#execute').click();
  await page.locator('#response-status').filter({hasText:'HTTP 200'}).waitFor();await page.locator('#response').filter({hasText:'objectsTotal'}).waitFor();
  fs.writeFileSync('out/docs-snapshot.json',JSON.stringify({schemaVersion:'threejsview-snapshot-v1',layers:[{id:'L',name:'QA'}],objects:[{id:'line',kind:'Line',layerId:'L',positions:[0,0,0,3,4,0]}]}));
  await page.locator('#uploadDocument').click();await page.locator('#document-format').selectOption('THREEJSVIEW');await page.locator('#file').setInputFiles('out/docs-snapshot.json');await page.locator('#execute').click();
  await page.locator('#response-status').filter({hasText:'HTTP 201'}).waitFor();const document=JSON.parse(await page.locator('#response').innerText());
  const request={sourceVersionId:document.sourceVersionId,formatForm:'THREEJSVIEW',formatTo:'SVG'};
  await page.locator('#runtimePreflight').click();assert.equal(JSON.parse(await page.locator('#json-body').inputValue()).sourceVersionId,document.sourceVersionId);await page.locator('#json-body').fill(JSON.stringify(request));await page.locator('#execute').click();
  await page.locator('#response-status').filter({hasText:'HTTP 200'}).waitFor();assert.equal(JSON.parse(await page.locator('#response').innerText()).ready,true);
  await page.locator('#runtimeConvert').click();await page.locator('#json-body').fill(JSON.stringify(request));await page.locator('#execute').click();await page.locator('#response-status').filter({hasText:'HTTP 202'}).waitFor();const conversion=JSON.parse(await page.locator('#response').innerText());
  await page.locator('#getRuntimeJob').click();await page.locator('[data-parameter="jobId"]').fill(conversion.id);
  for(let i=0;i<20;i++){await page.locator('#execute').click();await page.locator('#response-status').filter({hasText:'HTTP 200'}).waitFor();state=JSON.parse(await page.locator('#response').innerText());if(state.status==='succeeded'||state.status==='failed')break;await page.waitForTimeout(250);}
  assert.equal(state.status,'succeeded');assert.deepEqual(state.artifacts.map(a=>a.name).sort(),['metrics.json','output.svg','report.json']);
  await page.setViewportSize({width:390,height:844});await page.goto('http://127.0.0.1:8099/docs');await page.locator('#service-status').filter({hasText:'SERVICE ONLINE'}).waitFor();
  assert((await page.locator('main').boundingBox()).width<=391);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  await page.locator('#getRuntimeHealth').click();await page.locator('#execute').click();await page.locator('#response-status').filter({hasText:'HTTP 200'}).waitFor();
  await page.screenshot({path:artifactPrefix+'-mobile.png',fullPage:true});
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  const result={url:'http://127.0.0.1:8099/docs',passed:true,viewports:[[1440,900],[390,844]],runtimeOperations:10,registeredSourceKeys:7,registeredTargetKeys:7,formatPairExamplesChecked:['THREEJSVIEW->DWG','PDF->SVG'],uploadJobSucceeded:true,jobId:job.id,conversionUiJobId:conversion.id,documentPreflightConvertUiPassed:true,consoleErrors:errors,externalRequests:external,productionCadViewerTested:false};
  result.sourceContentAndUrlDocsChecked=true;result.urlImportExecuted=false;
  fs.writeFileSync(artifactPrefix+'-browser-result.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
