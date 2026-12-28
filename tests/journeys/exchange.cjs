// Browser journey, started by run.sh. Invented data only.
const {chromium}=require('playwright');const S=process.env.OUT+'/';const U=process.env.URL;
const src=require('fs').readFileSync(__dirname+'/chart.cjs','utf8');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||undefined,headless:false,args:['--headless=new','--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
const errs=[];const mk=async(o,who)=>{const c=await b.newContext({locale:'de-DE',timezoneId:'Asia/Dubai',permissions:['camera','microphone','clipboard-read','clipboard-write'],...o});const p=await c.newPage();p.setDefaultTimeout(9000);p.on('console',m=>{if(m.type()==='error')errs.push(who+' '+m.text())});p.on('pageerror',e=>errs.push(who+' PAGE '+e.message));p.on('dialog',d=>{console.log('  dialog:',d.message().slice(0,110));d.accept()});return p};
const p=await mk({viewport:{width:1280,height:860}},'STAFF'),q=await mk({viewport:{width:390,height:820}},'PATIENT');
p.on("dialog",d=>{console.log("dialog:",d.message());if(!d._h)d.accept().catch(()=>{})});
const btn=(n,x=p)=>x.getByRole('button',{name:n,exact:true});const F=(n,v,x=p)=>x.locator(`[name="${n}"]:visible`).first().fill(v);const Sel=(n,v,x=p)=>x.locator(`select[name="${n}"]:visible`).first().selectOption(v);
const crypto=require('crypto');const codes={};
const totp=(k)=>{const A='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let b='';for(const c of k)b+=A.indexOf(c).toString(2).padStart(5,'0');const key=Buffer.from(b.match(/.{8}/g).map(x=>parseInt(x,2)));const m=Buffer.alloc(8);m.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const h=crypto.createHmac('sha1',key).update(m).digest();return String((h.readUInt32BE(h[19]&15)&0x7fffffff)%1e6).padStart(6,'0')};
const login=async(e)=>{if(!codes[e]&&!e.startsWith('admin'))console.log('own pw',await p.evaluate(async e=>{const f=(u,b)=>fetch('/api/ehr/auth/'+u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}).then(async r=>{await r.text();return r.status});const a='demo-password-123',t='demo-password-tmp';return [await f('login',{email:e,password:a}),await f('password',{current:a,next:t}),await f('password',{current:t,next:a}),await f('logout',{})].join()},e));await F('email',e);await F('password','demo-password-123');await btn('Anmelden').click();
 if(codes[e]){await F('code',codes[e].pop());await btn('Weiter').click()}else{const k=(await p.locator('.key').innerText()).replace(/\s/g,'');await F('code',totp(k));await btn('Einschalten').click();await p.locator('.codes li').first().waitFor();codes[e]=await p.locator('.codes li').allInnerTexts();await btn('Ich habe sie gesichert').click()}await p.locator('.top').waitFor()};
const shot=(n,x=p)=>x.screenshot({path:S+'n-'+n+'.png',fullPage:true});
try{
await p.goto(U+'/ehr');await login('admin@demo.example');await btn('Team').click();
await F('name','Dr. Demo');await F('email','physician@demo.example');await Sel('role','physician');await F('licenseNo','D1');await F('password','demo-password-123');await btn('Hinzufügen').click();await p.getByRole('cell',{name:'Dr. Demo'}).waitFor();
const crumb=async(t)=>{await p.getByRole('tab',{name:t}).click();await p.waitForTimeout(600)};
await btn('Abmelden').click();await p.locator('.login form').waitFor();await login('physician@demo.example');
await p.evaluate(async()=>{await fetch('/api/ehr/patients',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({givenName:'Greta',familyName:'Beispiel',birthDate:'1980-02-01',sex:'female',phone:'+49 30 1'})})});
await btn('Akten').click();await p.locator('input[type=search]').first().fill('Beispiel');await p.waitForTimeout(900);await btn('Öffnen').first().click();
await crumb('Andere Systeme');await p.locator('input[type=file]').setInputFiles(__dirname+'/files/bundle.json');await btn('Datei einlesen').click();await p.getByText('Gefunden in FHIR').waitFor();await shot('found');
const save=btn('Ausgewählte Einträge übernehmen');await save.click();await p.getByText('Bitte „ICD-10-Code“ ausfüllen').waitFor();
await p.getByLabel('ICD-10-Code').last().fill('M25.56');await p.locator('.item input[type=date]').first().fill('1999-07-01');await save.click();await p.getByText('6 Einträge übernommen').waitFor();console.log('taken over');
await crumb('Übersicht');await p.getByText('(Quelle: FHIR)').first().waitFor();await shot('overview');
await crumb('Medikation');await p.getByText('5 mg abends').waitFor();await btn('Medikament eintragen').click();await F('name','Zink');await F('source','Patientin');await btn('Hinzufügen').click();await p.getByText('Quelle: Patientin').waitFor();await shot('medicines');
if(process.env.OPENEHR_URL){await crumb('Andere Systeme');await btn('Jetzt senden').click();await p.getByText(/Zusammenfassung gesendet|hat sich nichts geändert/).waitFor();await p.getByText(/Version \d/).waitFor();console.log('openEHR sent')}
if(process.env.FHIR_URL){await p.getByRole('button',{name:/^In .* suchen$/}).click();await btn('Einträge anzeigen').first().click();await p.getByText('Gefunden in OpenEMR').waitFor();console.log('server read')}
await crumb('Andere Systeme');await p.waitForTimeout(500);await shot('systems');
await p.setViewportSize({width:390,height:820});await p.waitForTimeout(300);await shot('phone');console.log('overflow',await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth));await p.setViewportSize({width:1280,height:860});
await btn('Abmelden').click();await p.locator('.login form').waitFor();await login('admin@demo.example');await btn('System').click();await p.waitForTimeout(700);await shot('status');
console.log('EXCHANGE OK')}catch(e){console.log('FAIL',e.message.slice(0,500));await shot('fail')}
console.log('errors',errs);await b.close()})();
