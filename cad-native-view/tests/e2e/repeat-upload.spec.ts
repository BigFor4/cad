import {expect, test} from '@playwright/test';

test('library accepts another upload while the previous conversion is queued, including the same file and retry after failure', async ({page}) => {
  let uploads=0, queued=0;
  await page.addInitScript(()=>localStorage.setItem('cad-native-view.locale','en'));
  await page.routeWebSocket('**/v1/events',socket=>socket.send(JSON.stringify({type:'ready'})));
  await page.route('**/cad-api/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/auth/me')) return route.fulfill({json:{id:'upload-qa',name:'QA',email:'qa@example.com',verified:true}});
    if(path.endsWith('/v1/drawings/uploads')) {
      uploads++;
      if(uploads===3) return route.fulfill({status:500,json:{error:{code:'UPLOAD_FAILED'}}});
      const id=String(uploads).repeat(32);
      return route.fulfill({json:{drawing:{id},uploadUrl:new URL('/qa-upload/'+id,route.request().url()).href}});
    }
    if(path.endsWith('/complete-upload')) return route.fulfill({json:{sourceVersionId:path.split('/').at(-2),formatForm:'DWG'}});
    if(path.endsWith('/conversions')) { queued++;return route.fulfill({json:{id:'a'.repeat(32),status:'queued',generation:0}}); }
    return route.fulfill({json:{items:[],total:0,pageSize:20}});
  });
  await page.route('**/qa-upload/**',route=>route.fulfill({status:200,body:''}));
  await page.goto('/files');
  const button=page.getByRole('button',{name:'Upload new drawing',exact:true});
  await expect(button).toBeVisible();
  const file={name:'drawing.dwg',mimeType:'application/octet-stream',buffer:Buffer.from('drawing fixture')};
  for(let attempt=1;attempt<=4;attempt++) {
    const chooser=page.waitForEvent('filechooser');
    await button.click();
    await (await chooser).setFiles(file);
    await expect.poll(()=>uploads).toBe(attempt);
    if(attempt===3) await expect(page.getByRole('alert')).toBeVisible();
    else await expect.poll(()=>queued).toBe(attempt>3?attempt-1:attempt);
    await expect(page.locator('.uploading-row')).toHaveCount(0);
    await expect(page).toHaveURL(/\/files$/);
  }
});

