// Browser journey, started by run.sh. Invented data only.
const {chromium}=require('playwright');const S=process.env.OUT+'/';
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1280,height:860}});const p=await ctx.newPage();p.setDefaultTimeout(6000);
const errs=[];p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});p.on('pageerror',e=>errs.push('PAGE '+e.message));p.on('dialog',d=>d.accept());
const btn=(n)=>p.getByRole('button',{name:n,exact:true});const F=(n,v)=>p.locator(`[name="${n}"]:visible`).first().fill(v);const Sel=(n,v)=>p.locator(`select[name="${n}"]:visible`).first().selectOption(v);
const crypto=require('crypto');const codes={};
const totp=(k)=>{const A='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let b='';for(const c of k)b+=A.indexOf(c).toString(2).padStart(5,'0');const key=Buffer.from(b.match(/.{8}/g).map(x=>parseInt(x,2)));const m=Buffer.alloc(8);m.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const h=crypto.createHmac('sha1',key).update(m).digest();return String((h.readUInt32BE(h[19]&15)&0x7fffffff)%1e6).padStart(6,'0')};
const login=async(e)=>{if(!codes[e]&&!e.startsWith('admin'))console.log('own pw',await p.evaluate(async e=>{const f=(u,b)=>fetch('/api/ehr/auth/'+u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}).then(async r=>{await r.text();return r.status});const a='demo-password-123',t='demo-password-tmp';return [await f('login',{email:e,password:a}),await f('password',{current:a,next:t}),await f('password',{current:t,next:a}),await f('logout',{})].join()},e));await F('email',e);await F('password','demo-password-123');await btn('Sign in').click();
 if(codes[e]){await F('code',codes[e].pop());await btn('Continue').click()}
 else{const k=(await p.locator('.key').innerText()).replace(/\s/g,'');if(e.startsWith('admin'))await p.screenshot({path:S+'mfa.png',fullPage:true});await F('code',totp(k));await btn('Turn on').click();await p.locator('.codes li').first().waitFor();codes[e]=await p.locator('.codes li').allInnerTexts();if(e.startsWith('admin'))await p.screenshot({path:S+'codes.png'});await btn('I have saved them').click()}
 await p.locator('.top').waitFor()};
try{
await p.goto(process.env.URL+'/ehr');await p.locator('.login form').waitFor();await p.screenshot({path:S+'1.png'});
await login('admin@demo.example');await btn('Staff').click();
for(const[n,r]of[['Dr Demo','physician'],['Dr Second','second'],['Nurse Demo','nurse']]){await F('name',n);await F('email',r+'@demo.example');await Sel('role',r==='second'?'physician':r);await F('licenseNo','DEMO-'+r);await F('password','demo-password-123');await btn('Add').click();await p.getByRole('cell',{name:n}).waitFor()}
await btn('Sign out').click();await p.locator('.login form').waitFor();await login('physician@demo.example');
await btn('Patients').click();await btn('Register patient').click();
await F('givenName','<img src=x onerror=alert(1)>');await F('familyName','Demo');await F('birthDate','1975-03-02');await Sel('sex','male');await btn('Register').click();
await p.getByRole('tab',{name:'Overview'}).waitFor();
await btn('Start a visit').click();await F('reason','Pre-op assessment, gastric sleeve');await btn('Start visit').click();await p.getByText('Pre-op assessment').waitFor();
await btn('Add allergy').click();await F('substance','Penicillin');await Sel('severity','severe');await btn('Add').click();await p.getByText('Allergies: Penicillin').waitFor();
await btn('Add diagnosis').click();await F('icd10','E66.01');await F('description','Morbid obesity');await btn('Add').click();await p.getByText('E66.01').waitFor();
await p.screenshot({path:S+'2.png',fullPage:true});
await p.getByRole('tab',{name:'Vitals'}).click();for(const[k,v]of Object.entries({systolic:'95',diastolic:'60',heartRate:'118',respiratoryRate:'26',spo2:'93',temperature:'38.4',weight:'128',height:'176'}))await F(k,v);await Sel('oxygen','yes');await Sel('consciousness','alert');await btn('Save vitals').click();await p.getByText(/^NEWS2 12/).waitFor();
await p.screenshot({path:S+'3.png',fullPage:true});
await p.getByRole('tab',{name:'Medication'}).click();await F('drugName','Amoxicillin 500 mg');await F('dose','500 mg');await F('frequency','3x daily');await btn('Check and prescribe').click();await p.locator('.alerts').waitFor();await p.screenshot({path:S+'4.png',fullPage:true});
await F('overrideReason','Allergy ruled out by testing');await btn('Check and prescribe').click();await p.getByText('Reason given').waitFor();
await p.getByRole('tab',{name:'Orders'}).click();await F('description','Full blood count');await btn('Order').click();await btn('Enter result').click();
for(const[k,v]of Object.entries({label:'Haemoglobin',value:'6.1',unit:'g/dL',refRange:'13-17',loinc:'718-7'}))await p.locator(`[data-k=${k}]`).fill(v);await p.locator('[data-k=flag]').selectOption('critical');await btn('Save result').click();await btn('Mark as reviewed').waitFor();
await p.getByRole('tab',{name:'Notes'}).click();await btn('New note').click();await F('body','Plan: proceed after cardiology clearance');await btn('Save draft').click();await btn('Save and sign').waitFor();
await btn('My work').click();await p.getByRole('heading',{name:'My work'}).waitFor();await p.screenshot({path:S+'5.png',fullPage:true});
await p.getByRole('button',{name:'Open'}).last().click();await btn('Save and sign').click();await p.getByText('Signed',{exact:true}).first().waitFor();
await p.getByRole('tab',{name:'Implants'}).click();await p.waitForLoadState('networkidle');await p.waitForTimeout(600);await btn('Add product').click();await F('name','Stapler cartridge');await F('manufacturer','Demo Maker');await F('lot','LOT-1');await btn('Add').click();await p.getByRole('cell',{name:'LOT-1'}).waitFor();
await btn('Batch recall').click();await F('lot','lot-1');await btn('Search').click();await p.getByText('1 found').waitFor();
await btn('Patients').click();await p.getByRole('button',{name:'Open'}).first().click();
await p.getByRole('tab',{name:'Background'}).click();
await btn('Add history').click();await F('topic','Mother');await F('detail','Type 2 diabetes');await btn('Add').click();await p.getByText('Family: Mother').waitFor();
await btn('Add procedure').click();await F('description','Sleeve gastrectomy');await Sel('codeSystem','cpt');await F('code','43775');await btn('Add').click();await p.getByText('CPT 43775').waitFor();
await btn('Add vaccination').click();await F('vaccine','Hepatitis B');await F('cvx','45');await F('lot','HB1');await p.locator('[name=givenHere]').check();await btn('Add').click();await p.getByText('given here, lot HB1').waitFor();
await p.screenshot({path:S+'9.png',fullPage:true});
await btn('Entered by mistake').first().click();await F('reason','Wrong patient');await btn('Withdraw entry').click();await p.getByText('Nothing recorded.').waitFor();
await p.getByRole('tab',{name:'Details'}).click();await btn('Add insurance').click();await F('payer','Demo Insurer');await btn('Add').click();await p.getByText('Demo Insurer').waitFor();
await p.getByRole('tab',{name:'Privacy'}).click();await p.locator('[name=vip]').check();await btn('Save').click();await p.locator('.card.row').getByText('VIP').waitFor();await p.screenshot({path:S+'6.png',fullPage:true});
await p.setViewportSize({width:390,height:800});await p.getByRole('tab',{name:'Overview'}).click();await p.waitForTimeout(300);await p.screenshot({path:S+'7.png',fullPage:true});
console.log('mobile overflow',await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth));await p.setViewportSize({width:1280,height:860});
await btn('Sign out').click();await p.locator('.login form').waitFor();await login('second@demo.example');await btn('Patients').click();await p.getByRole('button',{name:'Open'}).first().click();await F('reason','Unconscious in emergency room');await btn('Open with emergency access').click();await p.getByText('Emergency access is active').waitFor();await btn('Sign out').click();await p.locator('.login form').waitFor();
await login('admin@demo.example');await btn('Exchange').click();await p.getByText('No messages yet.').waitFor();await btn('Access log (1 to review)').click();await btn('Review').waitFor();await p.screenshot({path:S+'10.png'});await btn('Review').click();await F('note','Confirmed with ward');await btn('Save review').click();await p.getByText('Reviewed by').waitFor();await Sel('only','emergency');await btn('Filter').click();await p.locator('td .tag.bad').first().waitFor();await btn('Check integrity').click();await p.getByText(/Intact/).waitFor();await p.screenshot({path:S+'8.png'});
console.log('chart journey ok');
await btn('Sign out').click();await p.locator('.login form').waitFor();await login('physician@demo.example');
// Idle: jump the clock of the staff page 14.5 and then 16 minutes
await p.evaluate(()=>{const o=Date.now;Date.now=()=>o()+14.5*60000});await p.getByText('You will be signed out in a minute').waitFor();await p.evaluate(()=>{const o=Date.now;Date.now=()=>o()+2*60000});await p.getByText('nothing happened for a while').waitFor();
console.log('E2E OK');}catch(e){console.log('FAIL',e.message.slice(0,600));await p.screenshot({path:S+'fail.png',fullPage:true})}
console.log('console errors',errs);await b.close()})()
