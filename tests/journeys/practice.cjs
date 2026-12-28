// Browser journey, started by run.sh. Invented data only.
const {chromium}=require('playwright');const S=process.env.OUT+'/';const U=process.env.URL;
const src=require('fs').readFileSync(__dirname+'/chart.cjs','utf8');
(async()=>{const b=await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
const errs=[];const mk=async(o,who)=>{const c=await b.newContext({locale:'de-DE',timezoneId:'Asia/Dubai',permissions:['camera','microphone','clipboard-read','clipboard-write'],...o});const p=await c.newPage();p.setDefaultTimeout(9000);p.on('console',m=>{if(m.type()==='error')errs.push(who+' '+m.text())});p.on('pageerror',e=>errs.push(who+' PAGE '+e.message));p.on('dialog',d=>{console.log('  dialog:',d.message().slice(0,110));d.accept()});return p};
const p=await mk({viewport:{width:1280,height:860}},'STAFF'),q=await mk({viewport:{width:390,height:820}},'PATIENT');
const btn=(n,x=p)=>x.getByRole('button',{name:n,exact:true});const F=(n,v,x=p)=>x.locator(`[name="${n}"]:visible`).first().fill(v);const Sel=(n,v,x=p)=>x.locator(`select[name="${n}"]:visible`).first().selectOption(v);
const crypto=require('crypto');const codes={};
const totp=(k)=>{const A='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let b='';for(const c of k)b+=A.indexOf(c).toString(2).padStart(5,'0');const key=Buffer.from(b.match(/.{8}/g).map(x=>parseInt(x,2)));const m=Buffer.alloc(8);m.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const h=crypto.createHmac('sha1',key).update(m).digest();return String((h.readUInt32BE(h[19]&15)&0x7fffffff)%1e6).padStart(6,'0')};
const login=async(e)=>{if(!codes[e]&&!e.startsWith('admin'))console.log('own pw',await p.evaluate(async e=>{const f=(u,b)=>fetch('/api/ehr/auth/'+u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}).then(async r=>{await r.text();return r.status});const a='demo-password-123',t='demo-password-tmp';return [await f('login',{email:e,password:a}),await f('password',{current:a,next:t}),await f('password',{current:t,next:a}),await f('logout',{})].join()},e));await F('email',e);await F('password','demo-password-123');await btn('Anmelden').click();
 if(codes[e]){await F('code',codes[e].pop());await btn('Weiter').click()}else{const k=(await p.locator('.key').innerText()).replace(/\s/g,'');await F('code',totp(k));await btn('Einschalten').click();await p.locator('.codes li').first().waitFor();codes[e]=await p.locator('.codes li').allInnerTexts();await btn('Ich habe sie gesichert').click()}await p.locator('.top').waitFor()};
const shot=(n,x=p)=>x.screenshot({path:S+'n-'+n+'.png',fullPage:true});
try{
await q.goto(U+'/booking');await q.getByText('noch nicht geöffnet').waitFor();
await p.goto(U+'/ehr');await login('admin@demo.example');await btn('Team').click();
await F('name','Dr. Demo');await F('email','physician@demo.example');await Sel('role','physician');await F('licenseNo','D1');await F('password','demo-password-123');await btn('Hinzufügen').click();await p.getByRole('cell',{name:'Dr. Demo'}).waitFor();
await p.locator('select[aria-label="Öffentliches Profil von Dr. Demo"]').selectOption('dr-metwalli');await p.getByText('Gespeichert').waitFor();await shot('team');
await btn('Sprechzeiten und Terminarten').click();const d=p.locator('details').filter({hasText:'Metwalli'}).first();await d.locator('summary').click();await btn('Montag bis Freitag, 9–12 und 14–17 Uhr einsetzen',d).click();await btn('Sprechzeiten speichern',d).click();await p.getByText('Online buchbar',{exact:true}).first().waitFor();await shot('setup');
console.log('setup ok');
// patient books an on-site visit
await q.goto(U+'/booking');await q.locator('input[name=type]').first().check();await q.locator('input[name=doctor]').first().check();await q.locator('.slot').first().waitFor();await shot('book1',q);
await q.locator('.slot').nth(42).click();await F('patientName','Greta <b>Gast</b>',q);await F('patientEmail','greta@demo.example',q);await F('patientPhone','+49 170 0',q);await F('notes','Frage zur Narbe',q);await shot('book2',q);await btn('Termin anfragen',q).click();
await q.getByText('Ihre Anfrage liegt der Praxis vor').waitFor();const link=await q.locator('#manage-link').getAttribute('href');
await btn('Fragebogen ausfüllen',q).click();await F('medication','Ramipril 5 mg',q);await Sel('anticoagulants','Nein',q);await q.locator('[name=consent]').check();console.log('quest overflow',await q.evaluate(()=>[document.documentElement.scrollWidth-innerWidth,[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,4).map(e=>e.tagName+'.'+e.className+' '+e.innerText?.slice(0,30))]));await shot('quest',q);await btn('Antworten senden',q).click();await btn('Fragebogen: beantwortet, ändern',q).waitFor();
const dl=q.waitForEvent('download');await btn('In den Kalender',q).click();const ics=require('fs').readFileSync(await (await dl).path(),'utf8');console.log('ics',ics.match(/DTSTART.*|SUMMARY.*|TRIGGER.*/g).join(' | '));
await btn('Verschieben',q).click();await q.locator('.slot').nth(45).click();await q.getByText('Termin verschoben').waitFor();
// waiting list
await q.goto(U+'/booking?doctor=dr-metwalli&type=video');await q.locator('.slot').first().waitFor();await q.locator('summary').click();await F('patientName','Willi Warte',q);await F('patientEmail','w@demo.example',q);await F('patientPhone','+49 1',q);await btn('Auf die Warteliste',q).click();await q.getByText('Sie stehen auf der Warteliste').waitFor();
console.log('patient booking ok');
await btn('Abmelden').click();await p.locator('.login form').waitFor();await login('physician@demo.example');await btn('Kalender').click();await btn('Neue Anfragen (1)').click();await p.getByText('Greta <b>Gast</b>').waitFor();await p.locator('summary',{hasText:'Fragebogen'}).click();await p.getByText('Ramipril 5 mg').waitFor();await shot('requests');
await btn('Akte').click();await btn('Neue Akte anlegen').click();await F('birthDate','1980-05-10');await Sel('sex','female');await btn('Anlegen').click();await p.locator('summary',{hasText:'beantwortet'}).waitFor();await shot('chart');
await btn('Kalender').click();await btn('Neue Anfragen (1)').click();await btn('Akte öffnen').waitFor();await btn('Bestätigen').click();await btn('Neue Anfragen (0)').waitFor();
// video appointment for today, booked by staff
await btn('Tag').click();await p.locator('button[aria-pressed=true]',{hasText:'Tag'}).waitFor();await btn('Neuer Termin').click();await p.locator('.times select').first().waitFor();await p.locator('select[name=visitTypeId]').selectOption({label:'Videosprechstunde, 20 min, Video'});await F('patientName','Vera Video');
const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',dateStyle:'short'}).format(Date.now());await F('date',today);await F('time','23:15');await shot('newbooking');await btn('Termin eintragen').click();
const text=await p.locator('main p.pre').first().innerText();console.log(text.replace(/=.*/,'=…'));const vlink=text.match(/http\S+/)[0];await shot('day');
await btn('Video').click();await p.getByText('Niemand wartet.').waitFor();await shot('vempty');
await q.goto(vlink);await q.getByRole('link',{name:'Zum Video-Wartezimmer'}).click();await q.locator('[name=consent]').check();await shot('vjoin',q);await btn('Ins Wartezimmer',q).click();await q.getByText('Sie sind als Nächstes dran').waitFor();await q.waitForTimeout(600);await shot('vwait',q);
await btn('Annehmen').waitFor({timeout:12000});await shot('vqueue');await btn('Annehmen').click();
await Promise.all([p,q].map(x=>x.getByText('Verbunden, Ende-zu-Ende verschlüsselt').waitFor({timeout:20000})));
await q.waitForTimeout(1500);const num=async x=>(await x.locator('.call .mute').first().innerText());const [n1,n2]=[await num(p),await num(q)];console.log('safety',n1,n1===n2);
const size=x=>x.evaluate(()=>{const v=document.querySelector('.remote');return [v.videoWidth,v.videoHeight,v.currentTime>0,v.srcObject.getTracks().map(t=>t.kind).sort().join()]});console.log('remote video',await size(p),await size(q));
await q.locator('.chat input').fill('Hallo <i>Praxis</i>');await btn('Senden',q).click();await p.getByText('Hallo <i>Praxis</i>').waitFor();await shot('vcall');await shot('vcallp',q);
await btn('Mikrofon aus',q).click();await btn('Mikrofon an',q).waitFor();
// patient reloads in the middle of the call and comes back
await q.reload();await q.getByText('Verbunden, Ende-zu-Ende').waitFor({timeout:25000});await p.waitForTimeout(500);await p.getByText('Verbunden, Ende-zu-Ende').waitFor();console.log('rejoin ok');
// chart next to the call
await btn('Akten').click();await p.locator('.call.mini').waitFor();await p.getByRole('button',{name:'Öffnen'}).first().click();await p.getByRole('tab',{name:'Briefe'}).click();await shot('vmini');
console.log('video while in chart',await size(p));
await p.locator('.mini').getByRole('button',{name:'Gespräch beenden'}).click();await q.getByText('Das Gespräch ist beendet').waitFor({timeout:12000});await p.getByText('Niemand wartet.').waitFor();
// walk-in through the personal link
await btn('Ohne Termin annehmen').click();await p.getByText('Auch ohne Termin erreichbar').waitFor();await q.goto(U+'/video?doctor=dr-metwalli&lang=ar');await q.locator('[name=name]').waitFor();await shot('var',q);console.log('ar dir',await q.evaluate(()=>document.documentElement.dir+' overflow '+(document.documentElement.scrollWidth-innerWidth)));
await q.locator('select.lang').selectOption('de');await btn('Ins Wartezimmer',q).waitFor();await F('name','Lauf Kunde',q);await F('phone','1',q);await F('reason','Schwellung',q);await q.locator('[name=consent]').check();await btn('Ins Wartezimmer',q).click();await q.getByText('Sie sind als Nächstes dran').waitFor();await p.getByText('Schwellung').waitFor({timeout:12000});await btn('Wartezimmer verlassen',q).click();await p.getByText('Niemand wartet.').waitFor({timeout:12000});
console.log('video ok');
// waiting list, text module, letter
await btn('Warteliste').click();await p.getByText('Willi Warte').waitFor();await btn('Termin vergeben').click();await p.locator('.times select').first().waitFor();const o=await p.locator('.times select option').nth(1).getAttribute('value');await p.locator('.times select').first().selectOption(o);await shot('wait');await btn('Termin eintragen').click();await p.getByText('Niemand wartet auf einen Termin').waitFor();console.log('clipboard',(await p.evaluate(()=>navigator.clipboard.readText())).split('\n')[0]);
await btn('Textbausteine').click();await F('shortcut','reizlos');await F('body','Die Wunde ist reizlos.');await btn('Speichern').click();await p.getByText('#reizlos').waitFor();
await btn('Akten').click();await p.getByRole('button',{name:'Öffnen'}).first().click();await p.getByRole('tab',{name:'Briefe'}).click();await btn('Neuer Brief').click();await F('recipient','Dr. Muster\nMusterweg 1');const body=p.locator('[name=body]');await body.focus();await p.keyboard.press('Control+End');await p.keyboard.type('\n#reizlos ');console.log('module:',(await body.inputValue()).endsWith('Die Wunde ist reizlos.'));await shot('letter');await btn('Brief abschließen').click();await btn('Drucken oder als PDF speichern').waitFor();
await p.evaluate(()=>{window.print=()=>{}});await btn('Drucken oder als PDF speichern').click();await p.pdf({path:S+'letter.pdf',format:'A4'});
await p.setViewportSize({width:390,height:820});await p.evaluate(()=>document.querySelector('.letter')?.remove());await btn('Menü').click();await btn('Kalender').click();await btn('Woche').click();await p.waitForTimeout(400);await shot('mweek');console.log('staff mobile overflow',await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth));
// guest link again, english
await q.goto(link.replace('/account','/account?lang=en'));await q.getByText('Confirmed',{exact:true}).waitFor();await shot('guest',q);
console.log('PRACTICE OK')}catch(e){console.log('FAIL',e.message.slice(0,700));await shot('fail');await shot('failp',q)}
console.log('console errors',errs);await b.close()})()
