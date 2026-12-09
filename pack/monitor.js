import { chromium } from 'playwright-core';
export const viewport={width:412,height:830};
export const network={latency:80,downloadThroughput:90*1024,uploadThroughput:35*1024};
export function browserStart() {
  const executablePath=process.env.CHROMIUM_EXECUTABLE||'/ms-playwright/chromium-1194/chrome-linux/chrome';
  return chromium.launch({executablePath,headless:true,args:['--no-sandbox']});
}
export async function observe(browser) {
  const context=await browser.newContext({viewport,isMobile:true,deviceScaleFactor:1,hasTouch:true});
  const page=await context.newPage();
  const cdp=await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
  await cdp.send('Network.emulateNetworkConditions',{offline:false,...network});
  await page.addInitScript(()=>{
    window.brandStats={layout:0,longest:0};
    for(const [name,handler] of [
      ['layout-shift',row=>{if(!row.hadRecentInput)window.brandStats.layout+=row.value;}],
      ['longtask',row=>window.brandStats.longest=Math.max(window.brandStats.longest,row.duration)],
    ]) if(PerformanceObserver.supportedEntryTypes.includes(name)) {
      new PerformanceObserver(list=>list.getEntries().forEach(handler)).observe({type:name,buffered:true});
    }
  });
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  async function ready(view) {
    if(['statement','directory'].includes(view)) {
      await page.locator('body[data-ready="'+view+'"]').waitFor();
    } else {
      await page.waitForFunction(view=>['error',view].includes(document.querySelector('#office')?.dataset.ready),view);
      if(await page.locator('#office[data-ready="error"]').count()) throw Error(await page.locator('#office').innerText());
    }
    if(errors.length) throw Error(errors.join(' / '));
    await page.evaluate(()=>new Promise(requestAnimationFrame));
  }
  async function stats() {
    return page.evaluate(()=>{
      const entries=performance.getEntriesByType('resource').filter(row=>new URL(row.name).pathname.endsWith('.js'))
        .map(row=>({url:new URL(row.name).pathname,bytes:row.transferSize,body:row.encodedBodySize,
          start:Math.round(row.startTime),duration:Math.round(row.duration)}));
      return {bytes:entries.reduce((sum,row)=>sum+row.bytes,0),entries,
        layout:window.brandStats.layout,longest:window.brandStats.longest,
        overflow:document.documentElement.scrollWidth>innerWidth,now:Math.round(performance.now())};
    });
  }
  return {page,context,ready,stats,errors};
}
