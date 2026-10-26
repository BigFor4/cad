import { expect, test } from '@playwright/test';

test.use({trace:'off',screenshot:'off'});
test('progress uses the socket, terminal notices deduplicate, and reconnect recovers pending jobs',async({page})=>{
  const id='a'.repeat(32);let socket;let reads=0;
  await page.addInitScript(()=>localStorage.setItem('cad-native-view.locale','en'));
  await page.route('**/cad-api/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/auth/me'))return route.fulfill({json:{id:'notification-qa',name:'QA',email:'qa@example.com',verified:true}});
    if(path.endsWith('/v1/jobs/'+id)){reads++;return route.fulfill({json:{id,status:'succeeded',generation:2}})}
    return route.fulfill({json:{items:[],total:0,page:1,pages:1}});
  });
  await page.routeWebSocket('**/v1/events',connection=>{socket=connection;connection.send(JSON.stringify({type:'ready'}))});
  await page.goto('/files',{waitUntil:'domcontentloaded'});
  await expect(page.getByRole('heading',{name:'Drawing library',exact:true})).toBeVisible();
  await expect.poll(()=>Boolean(socket)).toBe(true);
  const progress={phase:'compiling',stage:'display',completed:10,total:100,percent:10,resumable:true,updatedAt:'2026-10-27T00:00:00Z'};
  const send=(status,generation=2)=>socket.send(JSON.stringify({type:'job.updated',jobId:id,status,generation,revision:2,progressRevision:2,progress}));
  for(let i=0;i<20;i++)send('running');
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem('cad.jobs.pending.notification-qa'))).toContain(id);
  expect(reads).toBe(0);
  socket.send(JSON.stringify({type:'job.updated',jobId:id,status:'failed',generation:2,revision:1}));
  await page.waitForTimeout(50);await expect(page.locator('.conversion-notice')).toHaveCount(0);
  // A fresh ready snapshot recovers completion missed during a disconnect.
  socket.send(JSON.stringify({type:'ready'}));
  await expect(page.getByText('Drawing conversion complete.',{exact:true})).toBeVisible();
  expect(reads).toBe(1);
  send('succeeded');send('succeeded');send('succeeded',1);
  await page.waitForTimeout(100);
  await expect(page.locator('.conversion-notice')).toHaveCount(1);
  send('running',3);send('failed',3);
  await expect(page.getByText('Drawing conversion failed. See the library for details.',{exact:true})).toBeVisible();
  await expect(page.locator('.conversion-notice')).toHaveCount(2);
});
