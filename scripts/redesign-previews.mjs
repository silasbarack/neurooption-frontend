import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

// Browser-only fixtures. The shipped app never imports this script. No trade,
// deposit, withdrawal, authentication, or profile mutation is sent to a server.
const baseURL = (process.env.QA_BASE_URL || 'http://127.0.0.1:4173').replace(/\/$/, '');
const origin = new URL(baseURL).origin;
const artifactDir = process.env.QA_ARTIFACT_DIR || 'redesign-previews';
const widths = [1920, 1440, 1366, 1280, 1024, 768, 430, 412, 390, 375, 360];
const results = [];
const user = {id:'qa-synthetic-user', fullName:'QA Trader', email:'qa@example.invalid', role:'USER', status:'ACTIVE', kycStatus:'NOT_SUBMITTED'};
const account = {
  ...user, accountNumber:'QA-00001', phone:null, verified:false,
  memberSince:'2026-01-01T00:00:00.000Z',
  profile:{completion:40,checklist:[{key:'email',label:'Verify email',done:true},{key:'kyc',label:'Verify identity',done:false}]},
  real:{currency:'KES',balance:9876.54,locked:0},
  demo:{currency:'USD',balance:10000},
};
const quoteSeeds = [
  ['EUR/USD OTC','Euro / US Dollar','Currencies',5,1.08543,0.23,92],
  ['GBP/USD OTC','British Pound / US Dollar','Currencies',5,1.24561,-0.11,87],
  ['BTC/USD OTC','Bitcoin / US Dollar','Cryptocurrencies',2,68432.1,1.42,85],
  ['ETH/USD OTC','Ethereum / US Dollar','Cryptocurrencies',2,3842.21,0.63,85],
  ['USD/JPY OTC','US Dollar / Japanese Yen','Currencies',3,148.321,-0.21,82],
  ['AUD/USD OTC','Australian Dollar / US Dollar','Currencies',5,0.66312,0.18,80],
  ['Gold OTC','Gold','Commodities',2,2657.84,0.42,80],
  ['US 500 OTC','US 500','Indices',1,5862.4,0.38,80],
  ['WTI Oil OTC','WTI Crude Oil','Commodities',2,71.84,-0.21,79],
  ['Tesla OTC','Tesla','Stocks',2,249.38,1.18,78],
  ['Apple OTC','Apple','Stocks',2,182.16,-0.12,78],
  ['US100 OTC','US Tech 100','Indices',1,19421.5,0.27,80],
  ['EUR/GBP OTC','Euro / British Pound','Currencies',5,0.85921,0.09,76],
];
const quotes = quoteSeeds.map(([symbol,label,category,precision,price,changePercent,payout]) => ({symbol,label,category,precision,price,changePercent,payout}));
const assets = quotes.map(q => ({symbol:q.symbol,label:q.label,displayName:q.label,category:q.category,basePrice:q.price,precision:q.precision,payoutBoost:q.payout-80,payout:q.payout,isActive:true,market:'OTC',volatility:0.001}));
const protectedPaths = ['/trading','/profile','/finance','/social-trading','/achievements'];
const routes = [
  {path:'/',auth:false,heading:/trade|trading/i},
  {path:'/markets',auth:false,heading:/markets/i},
  {path:'/trading',auth:true},
  {path:'/profile',auth:true,heading:/my account/i},
  {path:'/finance',auth:true,heading:/deposit|finance/i},
  {path:'/social-trading',auth:true,heading:/social trading/i},
  {path:'/achievements',auth:true,heading:/achievements|level/i},
];

await mkdir(artifactDir,{recursive:true});
let ready = false;
for (let attempt=0; attempt<30; attempt++) {
  try { ready = (await fetch(baseURL,{signal:AbortSignal.timeout(5000)})).ok; } catch {}
  if (ready) break;
  await new Promise(resolve => setTimeout(resolve,1000));
}
assert.ok(ready,'QA_BASE_URL did not become available: '+baseURL);
const browser = await chromium.launch({executablePath:process.env.QA_CHROMIUM || undefined,args:['--no-sandbox']});

function fixtureCandles(url) {
  const symbol = url.searchParams.get('asset') || url.searchParams.get('symbol') || 'EUR/USD OTC';
  const asset = assets.find(item => item.symbol === symbol) || assets[0];
  const lastTime = Math.floor(Date.now()/60000)*60000;
  return Array.from({length:160},(_,index) => {
    const open = asset.basePrice*(1+Math.sin(index/11)*0.0009);
    const close = open+asset.basePrice*Math.sin(index/3)*0.00015;
    return {time:lastTime-(159-index)*60000,open,close,high:Math.max(open,close)+asset.basePrice*0.0002,low:Math.min(open,close)-asset.basePrice*0.0002};
  });
}

async function makeContext(options) {
  const width = options.width || 390;
  const context = await browser.newContext({viewport:{width,height:options.height || (width>=1024?900:844)},deviceScaleFactor:1,reducedMotion:'reduce',serviceWorkers:'block'});
  const telemetry = {pageErrors:[],consoleErrors:[],fixtureHits:[],mutations:[],unexpectedRequests:[],externalRequestsBlocked:0};
  await context.addInitScript(({auth,user,admin}) => {
    if(admin) sessionStorage.setItem('neurooption_admin_session','preview-only-admin-token');
    const label=document.createElement('div'); label.textContent='ISOLATED DESIGN PREVIEW · SYNTHETIC DATA'; label.style.cssText='position:fixed;top:83px;right:5px;background:#17283b;color:#fff;font:10px Arial;padding:4px 7px;z-index:99999;pointer-events:none;border:1px solid #4b6c85;border-radius:3px'; document.addEventListener('DOMContentLoaded',()=>document.body.append(label));
    if (auth) {
      // Exercise the app's supported sessionStorage token path.
      sessionStorage.setItem('neurooption_token','qa-synthetic-token-not-a-live-credential');
      localStorage.setItem('neurooption_user',JSON.stringify(user));
    }
  },{auth:options.auth !== false,user,admin:options.admin});
  // Closing intercepted sockets prevents connections to real backend transports.
  await context.routeWebSocket('**/*',socket => socket.close());
  await context.route('**/*',async route => {
    const request = route.request();
    const url = new URL(request.url());
    const endpoint = url.pathname.replace(/^\/api(?=\/)/,'');
    const method = request.method();
    const headers = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type, Authorization, Accept','Access-Control-Allow-Methods':'GET, HEAD, OPTIONS'};
    const fulfill = (body,status=200) => route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(body)});
    const isAPI = /^\/(?:account|finance|payments|market-data|market|trading-engine|wallet|auth|users|admin|support)\//.test(endpoint);
    if (url.pathname.includes('/socket.io/')) return fulfill({message:'Sockets isolated by QA'},503);
    if (isAPI && method === 'OPTIONS') return route.fulfill({status:204,headers});
    if (isAPI && !['GET','HEAD','OPTIONS'].includes(method)) {
      telemetry.mutations.push(method+' '+url.href);
      return fulfill({message:'QA blocks every backend mutation'},405);
    }
    if (isAPI && method === 'GET') {
      telemetry.fixtureHits.push(endpoint);
      if (endpoint === '/admin/session') return fulfill({admin:{id:'preview-admin',fullName:'Preview Administrator',email:'preview@example.invalid',role:'SUPER_ADMIN'},permissions:['overview','users','userStatus','kyc','finance','trading','support','emails','audit','team']});
      if (endpoint === '/admin/console/overview') return fulfill({generatedAt:new Date().toISOString(),users:{total:1248,new24h:18,new7d:96,byStatus:{ACTIVE:1040,PENDING_KYC:180,SUSPENDED:18,LOCKED:10}},queues:{kycPending:12,ticketsOpen:8,newsletterSubscribers:420,depositsPending:{count:4,amount:12000},withdrawalsPending:{count:3,amount:18500}},money7d:{deposits:{count:34,amount:142000},withdrawals:{count:20,amount:91000},currency:'KES'},trading24h:{trades:240,openTrades:12,volumeUsd:1300,winRate:null},signups14d:Array.from({length:14},(_,i)=>({day:new Date(Date.now()-(13-i)*86400000).toISOString(),signups:8+(i*7)%19})),recentActivity:[]});
      if (endpoint === '/support/tickets') return fulfill([]);
      if (endpoint === '/auth/recaptcha-config') return fulfill({enabled:false,siteKey:'',version:'v2'});
      if (endpoint === '/account/me') return fulfill(account);
      if (endpoint === '/finance/me') return fulfill({wallet:account.real,mpesa:{configured:Boolean(options.mpesaConfigured),environment:'sandbox',minAmount:1,maxAmount:100000},transactions:[]});
      if (endpoint === '/market-data/quotes') {
        if (options.payout === 'unavailable') return fulfill({message:'Quote feed unavailable in this QA scenario'},503);
        const data = options.payout === 'invalid' ? quotes.map(quote=>({...quote,payout:999})) : quotes;
        return fulfill({serverTime:new Date().toISOString(),quotes:data});
      }
      if (endpoint === '/market-data/payouts') {
        if (options.payout === 'unavailable') return fulfill({message:'Payout feed unavailable in this QA scenario'},503);
        const payouts = quotes.map(quote=>({symbol:quote.symbol,assetId:quote.symbol,payoutPercent:options.payout === 'invalid' ? 999 : quote.payout,version:1,marketType:'OTC',category:quote.category,updatedAt:new Date().toISOString()}));
        return fulfill({serverTime:new Date().toISOString(),expiryAdjustments:[{maxSeconds:15,adjustPercent:-3},{maxSeconds:30,adjustPercent:-2},{minSeconds:300,adjustPercent:1}],bounds:{minPercent:20,maxPercent:92},payouts});
      }
      if (endpoint === '/market-data/assets' || endpoint === '/market/assets') return fulfill({assets});
      if (endpoint === '/market-data/candles') {
        if (options.candles === 'unavailable') return fulfill({message:'Market unavailable in this QA scenario'},503);
        return fulfill({candles:fixtureCandles(url)});
      }
      if (endpoint === '/trading-engine/wallet') {
        if (options.wallet === 'unavailable') return fulfill({message:'Wallet unavailable in this QA scenario'},503);
        const balance = options.wallet === 'invalid' ? 'invalid-balance' : 1234.56;
        return fulfill({userId:user.id,accountType:url.searchParams.get('accountType') || 'QT Demo',currency:url.searchParams.get('currency') || 'USD',balanceUsd:balance,balance,updatedAt:new Date().toISOString()});
      }
      if (['/trading-engine/trades/open','/trading-engine/trades/history','/trading-engine/open','/trading-engine/history','/wallet/transactions'].includes(endpoint)) return fulfill([]);
      if (endpoint === '/market-data/stream') return fulfill({message:'SSE isolated; historical fixture is authoritative'},503);
      telemetry.unexpectedRequests.push(method+' '+url.href);
      return fulfill({message:'Missing read-only QA fixture'},503);
    }
    if (url.origin === origin && ['GET','HEAD'].includes(method)) return route.continue();
    if (['xhr','fetch','eventsource'].includes(request.resourceType())) telemetry.unexpectedRequests.push(method+' '+url.href);
    telemetry.externalRequestsBlocked++;
    return route.abort('blockedbyclient');
  });
  const page = await context.newPage();
  if (process.env.QA_SCENARIO_FILTER) await page.addInitScript(() => {
    window.__qaFocusEvents=[];
    const original=HTMLElement.prototype.focus;
    HTMLElement.prototype.focus=function(options){
      const entry={label:this.getAttribute('aria-label'),visibility:getComputedStyle(this).visibility,inertAncestor:this.closest('[inert]')?.className,connected:this.isConnected};
      original.call(this,options);
      entry.accepted=document.activeElement===this;
      window.__qaFocusEvents.push(entry);
      window.__qaFocusEvents=window.__qaFocusEvents.slice(-40);
    };
  });
  page.setDefaultTimeout(8000);
  page.on('pageerror',error => telemetry.pageErrors.push(error.message));
  page.on('console',message => {if (message.type() === 'error') telemetry.consoleErrors.push(message.text());});
  return {context,page,telemetry};
}

async function settle(page) {
  await page.locator('body').waitFor({state:'visible'});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => !document.getElementById('app-splash') || document.getElementById('app-splash').classList.contains('is-hidden'));
  await page.waitForTimeout(180);
}


const shots=[
 ['01-home-desktop','/',1920,1080,false],['02-trading-desktop','/trading',1920,1080,true],['03-trading-mobile','/trading',390,844,true],['04-finance-deposit','/finance',1920,1080,true],['04b-finance-withdrawal','/finance?tab=withdraw',1920,1080,true],['05-account','/profile',1920,1080,true],['06-login','/login',1920,1080,false],['06b-registration','/register',1920,1080,false],['07-admin','/admin',1920,1080,false,true],['08-home-mobile','/',390,844,false],['09-social','/social-trading',1920,1080,true],['10-settings','/settings',1920,1080,true],['11-support','/support',1920,1080,true]];
for (const [name,route,width,height,auth,admin] of shots){
 const {context,page,telemetry}=await makeContext({width,height,auth,admin,mpesaConfigured:true});
 await page.goto(baseURL+route,{waitUntil:'domcontentloaded'}); await settle(page); await page.locator(({ '/trading':'.nt-page', '/finance':'.fin', '/profile':'.ac', '/login':'.au-card', '/register':'.au-card', '/admin':'.nx-shell', '/social-trading':'.neo-shell', '/settings':'.neo-shell', '/support':'.neo-shell' })[route.split('?')[0]] || '.ho').first().waitFor({state:'visible',timeout:45000}); await page.waitForTimeout(1200);
 const info=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth,title:document.title,body:document.body.innerText.slice(0,260)}));
 await page.screenshot({path:path.join(artifactDir,name+'.png'),animations:'disabled'});
 results.push({name,route,info,telemetry}); console.log(name,JSON.stringify(info),telemetry.pageErrors);
 if(name==='02-trading-desktop'){
   try { const collapse=page.getByRole('button',{name:'Collapse navigation'}); await collapse.click({timeout:20000}); await page.getByRole('button',{name:'Expand navigation'}).click({timeout:20000}); await page.getByRole('button',{name:'Select trading asset'}).click({timeout:20000}); await page.getByRole('button',{name:'Close',exact:true}).first().click({timeout:20000}); } catch(error) { results.at(-1).interactionError=error.message; }
 }
 await context.close();
}
await writeFile(path.join(artifactDir,'preview-results.json'),JSON.stringify(results,null,2));
await browser.close();
