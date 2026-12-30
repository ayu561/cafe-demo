import {applyTheme,pagePaths,designDefaults} from './design.js';
import { downloadReceipt } from './receipt.js';
const app=document.querySelector('#app'),toastEl=document.querySelector('#toast');
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const state={cafe:null,menu:[],guest:null,user:null,admin:null,cart:{},category:'All',adminTab:'overview',qr:null,events:null,modal:null,entry:null};
const money=amount=>new Intl.NumberFormat('en-IN',{style:'currency',currency:state.cafe?.currency||'INR',maximumFractionDigits:2,minimumFractionDigits:0}).format(amount/100);
const requestId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
let toastTimer,busy=false,refreshTimer;
function toast(message,error=false){toastEl.textContent=message;toastEl.className=error?'show error':'show';clearTimeout(toastTimer);toastTimer=setTimeout(()=>toastEl.className='',4000);}
function adminUrl(path,slot=sessionStorage.getItem('adminSlot')){
  const url=new URL(path,location.origin);
  url.searchParams.set('slot',slot);
  return url.pathname+url.search;
}
async function api(path,method='GET',data,slot){
  const url=path.startsWith('/api/admin/') ? adminUrl(path,slot) : path;
  const response=await fetch(url,{method,headers:{'Content-Type':'application/json'},...(data!==undefined?{body:JSON.stringify(data)}:{})});
  const result=await response.json();
  if(!response.ok){const error=new Error(result.error||'Something went wrong.');error.status=response.status;throw error;}
  return result;
}
function navigate(path){if(phoneLayout())window.scrollTo(0,0);history.pushState({},'',path);state.category='All';renderRoute();}
function button(text,action,cls='btn primary',extra=''){return `<button class="${cls}" data-action="${action}" ${extra}>${text}</button>`;}
const icon=(s)=>`<span class="icon" aria-hidden="true">${s}</span>`;

const edit=(key,fallback='')=>`<span data-edit="${key}">${esc(state.cafe[key]||fallback)}</span>`;
const logo=()=>`<a href="/" class="brand" data-nav>${state.cafe.logo?`<img class="custom-logo" data-edit="logo" src="${esc(state.cafe.logo)}" alt="">`:`<span data-edit="logo" class="brand-mark">${esc(state.cafe.name.charAt(0).toLowerCase())}</span>`}<span>${edit('name')}<small>${edit('signature')}</small></span></a>`;
const phoneLayout=()=>matchMedia('(max-width:650px)').matches;
const glyphs={
  nav:'M4 6H22M4 13H22M4 20H22',
  pin:'M13 23S5 15 5 10a8 8 0 1 1 16 0c0 5-8 13-8 13ZM16 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  cup:'M3 10h16v2a8 8 0 0 1-16 0ZM19 11h2a3 3 0 1 1 0 6h-3M3 23h17M8 7c-3-2 2-3 0-5m5 5c-3-2 2-3 0-5',
  clock:'M23 13a10 10 0 1 1-20 0 10 10 0 1 1 20 0M13 7v6l4 2',
  bell:'M2 19h22M4 19a9 9 0 0 1 18 0M13 10V7M11 6h4M6 22h14',
  receipt:'M5 3h16v20l-4-2-4 2-4-2-4 2ZM9 8h8M9 12h8M9 16h4',
  bottle:'M10 3h6v4l3 5v10a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V12l3-5ZM10 7h6M7 13h12M7 19h12',
  water:'M5 4h16l-2 18H7ZM6 11q3-2 7 0t7 0',
  napkin:'M3 11h20v11H3ZM7 11l3-8q6 5 10 1l-2 7M10 15h6'
};
const phoneIcon=id=>`<svg class="phone-icon" aria-hidden="true" viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${glyphs[id]}"/></svg>`;

// Small, palette-aware illustrations for the phone menu. Unknown products use their category.
function dishArt(item){
  const name=item.name.toLowerCase(),category=item.category.toLowerCase();
  const type=/croissant/.test(name)?'croissant':/brownie|cake/.test(name)?'cake':
    /pizza/.test(name)?'pizza':/burger/.test(name)?'burger':/toast/.test(name)?'toast':
    /hot chocolate/.test(name)?'coffee':/iced|cold brew/.test(name)||category==='drinks'?'iced':category==='bakery'?'croissant':
    category==='coffee'||/chocolate|latte|tea|espresso/.test(name)?'coffee':'dish';
  const art={
    coffee:`<ellipse cx="31" cy="48" rx="25" ry="6" fill="#fff5dc"/><path fill="#fff6e3" d="M46 25c19-4 14 15-3 15v-5c10 0 13-9 3-6Z"/><path fill="#ffeac7" d="M10 24h38q0 25-19 25T10 24Z"/><ellipse cx="29" cy="24" rx="19" ry="7" fill="#fffaed"/><ellipse cx="29" cy="25" rx="15" ry="5" fill="#b46634"/><path fill="#fff1cd" stroke="none" d="M29 29C7 22 27 20 29 24c3-4 22-2 0 5"/><path d="M21 14c-6-5 4-6 0-11m9 9c-3-3 4-5 1-9M16 34q1 6 6 9"/>`,
    iced:`<path fill="#fff5db" d="M14 15h36l-5 42H19Z"/><path fill="${name.includes('tea')?'#eda542':'#bf7646'}" d="M16 24h32l-2 20-27-4Z"/><path fill="#f8d697" d="M18 35q6 6 14 3t15 0l-2 19H19Z"/><path fill="none" stroke-width="3" d="M36 30 42 7l12-4M19 51h26"/><path fill="#ffefcb" d="m19 23 9-3 3 9-10 3Zm12 5 8-3 3 8-8 3Z"/>`,
    croissant:`<path fill="#dc903e" d="M5 49q1-22 18-27l3 12Q13 56 5 49Zm54 0q-1-22-18-27l-3 12q13 22 21 15Z"/><path fill="#f7bb58" d="M11 31q1-13 14-13l4 19-8 4Zm42 0q-1-13-14-13l-4 19 8 4Z"/><path fill="#f4ab46" d="M20 17q12-7 24 0l-6 20H26Z"/><path d="M26 19q7-3 12-1M16 28l4-6m-9 14-2 6m39-14-4-6m9 14 2 6"/>`,
    burger:`<path fill="#f5b453" d="M7 27C10 1 54 1 57 27Zm1 18h48q0 10-9 10H17q-9 0-9-10Z"/><rect x="6" y="34" width="52" height="11" rx="5" fill="#995335"/><path fill="#ffcc56" d="m10 33 30 10 15-10Z"/><path fill="#95ae5c" d="M8 27h48q8 11-6 6t-11 0-12 0-12 0-7-6Z"/><path d="m19 20 2-1m7-3 2-1m3 7 2-1m7-3 2 1"/>`,
    pizza:`<path fill="#ffce6f" d="M7 49 30 9q19 5 26 25Z"/><path fill="#df9447" d="M27 13q16 4 25 24c5 4 10-1 6-7Q48 11 31 6q-7-1-4 7Z"/><circle fill="#d76546" cx="31" cy="24" r="5"/><circle fill="#d76546" cx="24" cy="37" r="4"/><path fill="#92a958" d="M34 35q1-8 8-5-2 8-8 5Z"/>`,
    toast:`<path fill="#cc8242" d="M11 24Q1 7 28 8t21 16l7 25-37 8Z"/><path fill="#ffe5a6" d="M15 23Q6 10 28 12t17 11l6 22-30 7Z"/><path fill="#9eb356" d="M17 28q2-11 19-10l5 6 3 14-19 7Z"/><path d="m21 32 17-9M24 37l17-9M27 41l15-8"/>`,
    cake:`<path fill="#955333" d="m6 24 35-12 17 14v17L24 54 6 41Z"/><path fill="#c68155" d="m6 24 35-12 17 14-34 12Z"/><path d="M24 38v16M15 25l7 2 5-6 6 2 7-5m-8 13 6-4 6 1m-13 14 6-1m6-3 7-2"/>`,
    dish:`<path fill="#ffdd92" d="M7 42a25 25 0 0 1 50 0Z"/><path d="M4 43h56M12 50h40M32 17v-5m-4 0h8M16 34q3-7 10-9"/>`
  };
  return `<svg class="dish-art" aria-hidden="true" viewBox="0 0 64 64" stroke="#573b2c" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round">${art[type]}</svg>`;
}

function publicNav(){return `<header class="public-nav"><div class="shell nav-inner">${logo()}<button class="mobile-toggle" type="button" aria-label="Open navigation" aria-expanded="false" aria-controls="site-links">${phoneIcon("nav")}</button><nav id="site-links"><a data-nav href="/" class="${location.pathname==='/'?'active':''}">Home</a><a data-nav href="/menu" class="${location.pathname==='/menu'?'active':''}">Menu</a><a data-nav href="/about" class="${location.pathname==='/about'?'active':''}">Our story</a><a data-nav href="/contact" class="${location.pathname==='/contact'?'active':''}">Visit us</a></nav><a class="btn outline small" data-nav href="/contact">${phoneIcon("pin")}Find us <span>↗</span></a></div></header>`;}
function publicFooter(){return `<footer class="public-footer"><div class="shell footer-grid"><div>${logo()}<p>${edit('description')}</p></div><div><h4>Visit</h4><p>${edit('address')}<br>${edit('hours')}</p></div><div><h4>Explore</h4><a href="/menu" data-nav>Menu</a><a href="/about" data-nav>Our story</a><a href="/admin/login" data-nav>Staff login ↗</a></div></div><div class="shell footnote">© ${new Date().getFullYear()} ${esc(state.cafe.name)}.</div></footer>`;}
// Keep the selected photo in this edit dialog until Save changes succeeds.
function photoControl(item){
  return `<div class="photo-field">
    <div class="photo-preview">${item.photo?`<img src="${esc(item.photo)}" alt="Menu photo preview">`:'<span aria-hidden="true">+</span>'}</div>
    <div><strong>Menu photo</strong><small>Optional · JPG, PNG or WebP up to 12 MB</small>
      <div class="photo-tools">
        <label class="btn outline small"><input type="file" id="menu-photo" accept="image/jpeg,image/png,image/webp"><span>${item.photo?'Replace photo':'Upload photo'}</span></label>
        <button type="button" data-action="remove-photo" ${item.photo?'':'hidden'}>Remove</button>
      </div>
      <div class="photo-note" role="status"></div>
    </div>
  </div>`;
}
function setMenuPhoto(field,photo){
  state.modal.photo=photo;
  const preview=field.querySelector('.photo-preview');
  if(photo){
    const img=new Image();
    img.alt='Menu photo preview';
    img.src=photo;
    preview.replaceChildren(img);
  }else preview.innerHTML='<span aria-hidden="true">+</span>';
  field.querySelector('label span').textContent=photo?'Replace photo':'Upload photo';
  field.querySelector('button').hidden=!photo;
  field.querySelector('.photo-note').textContent='';
}
async function prepareMenuPhoto(file){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Choose a JPG, PNG or WebP photo.');
  if(file.size>12000000)throw Error('Choose a photo smaller than 12 MB.');
  let bitmap;
  try{
    bitmap=await createImageBitmap(file);
    const canvas=document.createElement('canvas');
    const ctx=canvas.getContext('2d');
    for(const max of [960,720,480]){
      const scale=Math.min(1,max/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));
      canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      ctx.fillStyle='white';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const data=canvas.toDataURL('image/jpeg',0.84);
      if(data.startsWith('data:image/jpeg;base64,')&&data.length<333300)return data;
    }
  }catch{throw Error('This photo could not be opened. Try another image.')}
  finally{bitmap?.close()}
  throw Error('Choose a smaller photo.');
}
document.addEventListener('change',async event=>{
  const input=event.target;
  if(input.id!=='menu-photo'||!input.files.length)return;
  const field=input.closest('.photo-field'),modal=state.modal;
  const save=input.form.querySelector('button[type=submit]');
  const remove=field.querySelector('button');
  const note=field.querySelector('.photo-note');
  note.textContent='Preparing photo…';
  input.disabled=save.disabled=remove.disabled=modal.preparing=true;
  try{
    const photo=await prepareMenuPhoto(input.files[0]);
    if(state.modal===modal)setMenuPhoto(field,photo);
  }catch(e){note.textContent=e.message}
  finally{
    input.value='';
    input.disabled=save.disabled=remove.disabled=modal.preparing=false;
  }
});
document.addEventListener('error',event=>{
  if(event.target.classList?.contains('dish-photo'))event.target.remove();
},true);

function menuCard(item,ordering=false){const qty=state.cart[item.id]||0;return `<article class="menu-card">${item.photo?`<img class="dish-photo" loading="lazy" src="${esc(item.photo)}" alt="">`:""}${dishArt(item)}<div class="menu-top"><span class="category-label">${esc(item.category)}</span><span class="price">${money(item.price)}</span></div><h3>${esc(item.name)}</h3><p>${esc(item.description)}</p>${ordering?`<div class="item-actions">${qty?`<div class="stepper"><button aria-label="Remove one" data-action="minus" data-id="${item.id}">−</button><b>${qty}</b><button aria-label="Add one" data-action="plus" data-id="${item.id}">+</button></div>`:`<button class="btn small outline" data-action="plus" data-id="${item.id}">+ Add</button>`}</div>`:''}</article>`;}
function filters(items){return `<div class="filter-row">${['All',...new Set(items.map(i=>i.category))].map(c=>`<button data-action="filter" aria-pressed="${state.category===c}" data-category="${esc(c)}" class="chip ${state.category===c?'selected':''}">${esc(c)}</button>`).join('')}</div>`;}
function publicPage(path){
  const render={
    menu:()=>`<section class="shell page-intro"><p class="eyebrow">${edit('name')} · MENU</p><h1>${edit('menuTitle')}</h1><p>${edit('menuNote')}</p>${filters(state.menu)}<div class="menu-grid">${state.menu.filter(i=>state.category==='All'||i.category===state.category).map(i=>menuCard(i)).join('')}</div></section>`,
    story:()=>`<section class="shell story-page"><div><p class="eyebrow">OUR STORY</p><h1>${edit('storyTitle')}</h1><p class="lead">${edit('description')}</p><p>${edit('story')}</p><a class="btn primary" href="/menu" data-nav>Explore our menu ↗</a></div><div class="story-image" data-edit="hero" style="background-image:url('${esc(state.cafe.hero)}')"></div></section>`,
    contact:()=>`<section class="shell page-intro"><p class="eyebrow">VISIT US</p><h1>${edit('contactTitle')}</h1><p>${edit('contactNote')}</p><div class="contact-grid"><article><span class="contact-icon">⌖</span><h3>Location</h3><p>${edit('address')}</p></article><article><span class="contact-icon">◷</span><h3>Opening hours</h3><p>${edit('hours')}</p></article><article><span class="contact-icon">✉</span><h3>Say hello</h3><p><a href="tel:${esc(state.cafe.phone)}">${edit('phone')}</a><br><a href="mailto:${esc(state.cafe.email)}">${edit('email')}</a></p></article></div></section>`,
    hero:()=>`<section class="hero shell"><div class="hero-copy"><p class="eyebrow"><span class="tiny-dot"></span> ${edit('intro')}</p><h1>${edit('headline')}<br><em>${edit('headlineEmphasis')}</em></h1><p>${edit('description')}</p><div class="hero-buttons"><a class="btn primary" href="/menu" data-nav>${edit('menuButton')} <span>↗</span></a><a class="text-link" href="/contact" data-nav>Come visit us →</a></div><div class="hero-hours">${phoneIcon("clock")}<span class="tiny-dot"></span> ${edit('hours')}</div></div><div class="hero-photo" data-edit="hero" style="background-image:url('${esc(state.cafe.hero)}')"><div class="photo-label"><span>☕</span>${phoneIcon("cup")}<div><strong>${edit('photoTitle')}</strong><small>${edit('photoNote')}</small></div></div></div></section>`,
    featured:()=>`<section class="feature-section"><div class="shell"><div class="section-heading"><div><p class="eyebrow">CROWD FAVOURITES</p><h2>${edit('favorites','A taste of '+state.cafe.name.replace(/ Café$/i,'')+'.')}</h2></div><a href="/menu" data-nav class="text-link">View full menu →</a></div><div class="menu-grid featured">${state.menu.filter(i=>i.featured).slice(0,3).map(i=>menuCard(i)).join('')}</div></div></section>`,
    visit:()=>`<section class="shell visit-strip"><div><p class="eyebrow">GOOD FOOD, GOOD COMPANY</p><h2>${edit('visitTitle')}</h2><p>${edit('address')} · ${esc(state.cafe.hours)}</p></div><a href="/contact" data-nav class="btn primary">Plan your visit ↗</a></section>`,
    note:()=>`<section class="extra note"><div class="shell"><h2>${edit('noteTitle')}</h2><p>${edit('noteText')}</p></div></section>`,
    spotlight:()=>`<section class="extra spotlight"><div class="shell"><h2>${edit('spotTitle')}</h2><p>${edit('spotText')}</p></div></section>`
  };
  const content=state.cafe.layouts[path].map(id=>render[id]().replace('<section ','<section data-section="'+id+'" ')).join('');
  app.innerHTML=publicNav()+content+publicFooter();
}
function orderHeader(){return `<header class="order-header"><div class="order-shell header-row">${logo()}${state.guest?`<div class="table-tag">Table ${esc(state.guest.table)} <span>·</span> ${esc(state.guest.name)}</div>`:''}</div></header>`;}
function orderNav(active){return `<nav class="order-tabs"><a data-nav href="/order/menu" class="${active==='menu'?'on':''}">Menu</a><a data-nav href="/order/service" class="${active==='service'?'on':''}">Service</a><a data-nav href="/order/visit" class="${active==='visit'?'on':''}">Your visit</a></nav>`;}
function billOption(guest){
  if(guest.state==='requested')return '<div class="notice">Your bill request has been sent to staff.</div>';
  if(!guest.canRequestBill)return '';
  return `<div class="visit-option"><span>${phoneIcon("receipt")}▤</span><div><h3>Request your bill</h3>
    <p>Let our team know when you’re ready.</p></div>
    ${button('Request','request-bill','btn primary small')}</div>`;
}

function customerBill({bill,table,state:visitState}){
  const paid=visitState==='paid';
  return `<article class="panel guest-bill">
    <div class="ticket-top"><p class="eyebrow">TABLE ${esc(table)}</p><span>Bill #${bill.id}</span></div>
    ${paid?`<div role="status" class="paid-message">
      <span class="pill paid">✓ Payment received</span>
      <h1>Thank you!</h1>
      <p>We hope you enjoyed your visit to ${esc(state.cafe.name)}.</p>
    </div>`:'<h1>Your bill</h1>'}
    <ul>${bill.items.map(item=>`
      <li><div><strong>${esc(item.name)}</strong>
        <small>${item.quantity} × ${money(item.price)}</small></div>
        <b>${money(item.total)}</b></li>`).join('')}
    </ul>
    <div class="total-row"><span>${paid?'Total paid':'Total due'}</span><strong>${money(bill.total)}</strong></div>
    ${paid?`<p class="muted">Paid via ${esc(bill.method)}</p>
      ${button('Download bill as PDF ↓','download-bill','btn primary full')}`:
      '<p class="muted">Please pay the café staff. To order more, ask them to reopen your bill.</p>'}
  </article>`;
}

// Check for new bill revisions on every guest screen, including other phones.
let checkingBill=false;
async function syncBilling(){
  const guest=state.guest;
  const page=location.pathname.split('/')[2];
  const onVisit=()=>guest && state.guest===guest && location.pathname==='/order/'+page
    && ['visit','cart','menu','service'].includes(page);
  if(checkingBill || document.hidden || !onVisit() || guest.state==='paid')return;
  checkingBill=true;
  try{
    const bill=guest.state==='generated'&&guest.bill?.id;
    const billing=await api('/api/guest/billing'+(bill?'?bill='+bill:''));
    if(billing.unchanged)return;
    if(!onVisit() || busy)return;
    if(guest.state!==billing.state || guest.canRequestBill!==billing.canRequestBill || guest.bill?.id!==billing.bill?.id){
      const redraw=page==='visit' || guest.bill || billing.bill;
      Object.assign(guest,billing,{bill:billing.bill});
      if(redraw)orderPage(page);
    }
  }catch(error){
    if(!onVisit())return;
    if(error.status===401){
      state.guest=null;
      orderPage('blocked');
    }else if(page==='visit' && guest.canRequestBill){
      guest.canRequestBill=false;
      orderPage('visit');
    }
  }finally{checkingBill=false;}
}
// Keep local updates fast. On Vercel slow menu checks while the customer browses.
function scheduleBilling(){
  const settling=state.guest?.state==='generated'||location.pathname==='/order/visit';
  const delay=state.poll?(settling?3000:5000):2000;
  setTimeout(()=>{syncBilling();scheduleBilling()},delay);
}
scheduleBilling();
document.addEventListener('visibilitychange',syncBilling);
function orderPage(page){
  if(page==='entry'){
    app.innerHTML=orderHeader()+`<main class="order-shell entry"><div class="entry-photo" style="background-image:url('${esc(state.cafe.hero)}')"></div><div class="entry-card"><p class="eyebrow">WELCOME IN</p><h1>Make yourself<br><em>at home.</em></h1><p>Tell us where you're sitting to get started.</p><form id="guest-form"><label>Your name<input name="name" placeholder="e.g. Anil" maxlength="50" required autocomplete="name"></label><label>Table number<select name="table" required><option value="">Choose your table</option>${state.entry.tables.map(t=>`<option>${esc(t.number)}</option>`).join('')}</select></label><button class="btn primary full">Browse the menu →</button></form><p class="fine-print">Dine-in ordering at ${esc(state.cafe.name)}.</p></div></main>`;return;
  }
  if(page==='blocked'){app.innerHTML=orderHeader()+`<main class="order-shell entry"><div class="entry-card"><p class="eyebrow">DINE-IN MENU</p><h1>Scan your table QR.</h1><p>Use the café's QR code to begin a new order.</p><a class="btn outline" href="/" data-nav>Back to café</a></div></main>`;return;}
  if(state.guest.bill){
    app.innerHTML=orderHeader()+'<main class="order-shell ordering">'+customerBill(state.guest)+'</main>';
    window.scrollTo(0,0);
    return;
  }
  const locked=state.guest.state==='generated';
  let main='';
  if(page==='menu'){
    const cartItems=Object.entries(state.cart).filter(([id,n])=>n>0&&state.menu.some(i=>i.id===Number(id)));
    const count=cartItems.reduce((s,[,n])=>s+n,0),total=cartItems.reduce((s,[id,n])=>s+state.menu.find(i=>i.id===Number(id)).price*n,0);
    main=`<p class="eyebrow">FRESH FROM OUR KITCHEN</p><h1>What's tasting good?</h1><p class="muted">Choose your favourites and we'll bring them to your table.</p>${filters(state.menu)}<div class="menu-grid order-grid">${state.menu.filter(i=>state.category==='All'||state.category===i.category).map(i=>menuCard(i,!locked)).join('')}</div>${count&&!locked?`<div class="sticky-cart"><div><strong>${count} item${count!==1?'s':''}</strong><span>${money(total)}</span></div><a data-nav href="/order/cart" class="btn primary">View cart →</a></div>`:''}`;
  }else if(page==='cart'){
    const lines=Object.entries(state.cart).map(([id,n])=>({item:state.menu.find(i=>i.id===Number(id)),n})).filter(x=>x.item&&x.n>0);
    main=`<a class="back-link" data-nav href="/order/menu">← Back to menu</a><h1>Your order.</h1><div class="panel cart-panel">${lines.length?lines.map(({item,n})=>`<div class="cart-line"><div><strong>${esc(item.name)}</strong><small>${money(item.price)} each</small></div><div class="stepper"><button data-action="minus" data-id="${item.id}">−</button><b>${n}</b><button data-action="plus" data-id="${item.id}">+</button></div><strong>${money(item.price*n)}</strong></div>`).join(''):'<p>Your cart is empty.</p>'}<div class="total-row"><span>Order total</span><strong>${money(lines.reduce((s,x)=>s+x.item.price*x.n,0))}</strong></div>${lines.length&&!locked?button('Send order to café →','place-order','btn primary full'):'<a data-nav href="/order/menu" class="btn outline full">Browse menu</a>'}</div>`;
  }else if(page==='service'){
    main=`<p class="eyebrow">HERE TO HELP</p><h1>Need something?</h1><p class="muted">Send a request and our team will be with you.</p><div class="service-grid">${state.guest.services.map(s=>`<article class="service-card"><div class="service-symbol">${phoneIcon(/bottl/i.test(s.name)?'bottle':/water/i.test(s.name)?'water':/napkin/i.test(s.name)?'napkin':'bell')}${s.price?'◉':'✦'}</div><div><h3>${esc(s.name)}</h3><p>${esc(s.description)}</p><span class="service-price">${s.price?money(s.price):'Complimentary'}</span></div>${!locked?button('Request','request-service','btn outline small',`data-id="${s.id}"`):''}</article>`).join('')}</div>`;
  }else{
    main=`<p class="eyebrow">YOUR TABLE</p><h1>Enjoy your visit.</h1><p class="muted">What can we help you with next?</p><div class="visit-options"><a data-nav href="/order/menu" class="visit-option"><span>${phoneIcon("cup")}☕</span><div><h3>Order more</h3><p>Explore the café menu.</p></div><b>→</b></a><a data-nav href="/order/service" class="visit-option"><span>${phoneIcon("bell")}✦</span><div><h3>Request service</h3><p>Water, napkins and staff assistance.</p></div><b>→</b></a>${billOption(state.guest)}</div>`;
  }
  app.innerHTML=orderHeader()+`<main class="order-shell ordering">${orderNav(page)}${locked?'<div class="notice">Your bill has been generated. Please ask staff if you would like to order more.</div>':''}${main}</main>`;
}
const statuses=['New','Accepted','Preparing','Ready','Served','Canceled'];
function statusPill(s){return `<span class="pill ${String(s).toLowerCase()}">${esc(s)}</span>`;}
function loginPage(){
  const access=state.portfolio
    ? `<h1>Staff login</h1><p class="notice" role="status">Sign-in isn’t available on this site yet. Please contact the café owner.</p>`
    : `<h1>Welcome back.</h1><p class="muted">Sign in to your café's dashboard.</p><form id="login-form"><label>Email<input name="email" type="email" autocomplete="username" required placeholder="you@cafe.com"></label><label>Password<input name="password" type="password" autocomplete="current-password" required placeholder="Enter password"></label><button class="btn primary full">Sign in →</button></form>`;
  app.innerHTML=`<div class="login-screen"><div class="login-side">${logo()}<div><p class="eyebrow">CAFÉ OPERATIONS</p><h1>Make every<br>visit special.</h1><p>Orders, requests and bills. All together.</p></div></div><main class="login-body"><a data-nav href="/" class="back-link">← Back to website</a><div><p class="eyebrow">STAFF ACCESS</p>${access}</div></main></div>`;}
const ownerTabs=['reports','menu','settings'];
const tabs=[['overview','⌂','Overview'],['orders','▤','Orders'],['tables','▦','Tables'],['requests','♧','Service requests'],['bills','▧','Bills'],['reports','▥','Reports'],['menu','☷','Menu'],['settings','⚙','Café settings']];
let reportFilter={period:'week'};
function reportView(report){
  const {totals,days,from,to,period}=report;
  const dateLabel=day=>new Date(day).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  const periods=[['today','Today'],['week','Last 7 days'],['month','Last 30 days'],['all','All time']];
  const metrics=[
    ['Orders received',totals.orders,totals.canceled+' canceled'],
    ['Revenue',money(totals.revenue),'Payments received'],
    ['Paid bills',totals.bills,'Table visits settled'],
    ['Average bill',totals.bills?money(Math.round(totals.revenue/totals.bills)):'—','Per paid bill']
  ];
  const methods=[['Cash',totals.cash],['UPI',totals.upi],['Card',totals.card]];
  const peak=days.reduce((max,row)=>Math.max(max,row.revenue),1);
  return `<section class="reports">
    <div class="report-controls">
      <div class="filter-row">${periods.map(([key,label])=>`
        <button class="chip ${period===key?'selected':''}" aria-pressed="${period===key}" data-action="period" data-period="${key}">${label}</button>`).join('')}</div>
      <form id="report-dates">
        <label>From<input type="date" name="from" required value="${from}"></label>
        <label>To<input type="date" name="to" required value="${to}"></label>
        <button class="btn primary small">Apply</button>
      </form>
    </div>
    <p class="report-range">${dateLabel(from)}${from===to?'':' – '+dateLabel(to)} · ${esc(state.cafe.timeZone)}</p>
    <div class="stats">${metrics.map(([label,value,note])=>`
      <article class="stat"><div><span>${label}</span><strong>${value}</strong><small>${note}</small></div></article>`).join('')}</div>
    <div class="panel padded payment-summary">
      <h2>Payment methods</h2>
      ${methods.map(([name,value])=>`<div><span>${name}</span><strong>${money(value)}</strong></div>`).join('')}
    </div>
    <h2 class="dashboard-h2">Daily breakdown</h2>
    ${days.length?`<div class="panel table-scroll"><table>
      <thead><tr><th>Date</th><th>Orders received</th><th>Canceled</th><th>Paid bills</th><th>Revenue</th></tr></thead>
      <tbody>${days.map(day=>`<tr>
        <td>${dateLabel(day.day)}</td><td>${day.orders}</td><td>${day.canceled}</td><td>${day.bills}</td>
        <td><div class="revenue-cell"><span class="revenue-track"><i style="width:${100*day.revenue/peak}%"></i></span><b>${money(day.revenue)}</b></div></td>
      </tr>`).join('')}</tbody></table></div>`:empty('No activity in this period','Try a different date range to see orders and payments.')}
    <p class="report-note">Each submitted order counts once, including cancellations. Revenue includes paid service items and is recorded on the payment date. Only days with activity appear here.</p>
  </section>`;
}
function orderCard(o){const next=statuses[statuses.indexOf(o.status)+1];return `<article class="order-ticket"><div class="ticket-top"><div><span class="table-no">TABLE ${esc(o.table_number)}</span><h3>#${o.id} · ${esc(o.guest)}</h3></div>${statusPill(o.status)}</div><div class="ticket-lines">${o.items.map(i=>`<div><span>${i.quantity} × ${esc(i.name)}</span><b>${money(i.price*i.quantity)}</b></div>`).join('')}</div><div class="ticket-bottom"><strong>${money(o.items.reduce((s,i)=>s+i.quantity*i.price,0))}</strong><div>${next&&next!=='Canceled'?button(next==='Accepted'?'Accept order':next==='Preparing'?'Start preparing':next==='Ready'?'Mark ready':'Mark served','order-status','btn primary small',`data-id="${o.id}" data-status="${next}"`):''}${o.status!=='Canceled'?button('Cancel','order-status','btn subtle small',`data-id="${o.id}" data-status="Canceled"`):''}</div></div></article>`;}
function requestCard(r){return `<article class="request-row"><div><span class="table-no">TABLE ${esc(r.table_number)} · ${esc(r.guest)}</span><h3>${r.quantity} × ${esc(r.name)}</h3><p>${r.price?money(r.price*r.quantity):'Complimentary'}</p></div>${statusPill(r.status)}<div>${r.status==='Pending'?button('Complete','request-status','btn primary small',`data-id="${r.id}" data-status="Completed"`):''}${r.status!=='Canceled'?button('Cancel','request-status','btn subtle small',`data-id="${r.id}" data-status="Canceled"`):''}</div></article>`;}
function visitCard(v){return `<article class="visit-card"><div class="ticket-top"><div><span class="table-no">ACTIVE TABLE</span><h2>Table ${esc(v.table_number)}</h2></div>${statusPill(v.state==='requested'?'Bill requested':v.state==='generated'?'Bill generated':'Open')}</div><div class="visit-total"><span>Running total</span><strong>${money(v.total)}</strong></div><div class="visit-actions">${v.state==='generated'?button('View bill','view-bill','btn primary small',`data-id="${v.bill_id}"`)+button('Reopen','visit-action','btn outline small',`data-id="${v.id}" data-kind="reopen"`):button('Generate bill','visit-action','btn primary small',`data-id="${v.id}" data-kind="generate"`)+button('Close empty','visit-action','btn subtle small',`data-id="${v.id}" data-kind="close"`)}</div></article>`;}
const empty=(title,desc)=>`<div class="empty"><span>✳</span><h3>${title}</h3><p>${desc}</p></div>`;
function adminPage(){
  const d=state.admin;if(!d)return;
  let inner='',heading='',sub='';
  const active=d.orders.filter(o=>!['Served','Canceled'].includes(o.status)),pending=d.requests.filter(r=>r.status==='Pending'),billReq=d.visits.filter(v=>v.state==='requested');
  if(state.adminTab==='overview'){
    heading='Overview';sub='Here’s what’s happening in the café.';
    inner=`<div class="stats">${[['Active tables',d.visits.length,'▦'],['Open orders',active.length,'▤'],['Service requests',pending.length,'♧'],['Bill requests',billReq.length,'▧']].map(([name,n,ic])=>`<div class="stat"><div><span>${name}</span><strong>${n}</strong></div><span class="stat-icon">${ic}</span></div>`).join('')}</div><div class="dashboard-section"><div class="section-heading"><h2>Incoming orders</h2><button data-action="tab" data-tab="orders" class="text-link">All orders →</button></div><div class="ticket-grid">${active.length?active.slice(0,6).map(orderCard).join(''):empty('All caught up','New orders will appear here as customers place them.')}</div></div><div class="dashboard-section"><div class="section-heading"><h2>Tables</h2><button data-action="tab" data-tab="tables" class="text-link">All tables →</button></div><div class="ticket-grid">${d.visits.length?d.visits.map(visitCard).join(''):empty('No active visits','Table visits begin when a guest scans the QR code.')}</div></div>`;
  }else if(state.adminTab==='orders'){
    heading='Orders';sub='Manage everything coming from the customer menu.';
    inner=`<div class="ticket-grid">${d.orders.length?d.orders.map(orderCard).join(''):empty('No orders yet','Orders will appear here in real time.')}</div>`;
  }else if(state.adminTab==='tables'){
    heading='Tables';sub='View active visits and generate one bill per table.';
    inner=`<div class="ticket-grid">${d.visits.length?d.visits.map(visitCard).join(''):empty('No active visits','New guests will appear as they begin ordering.')}</div>`;
  }else if(state.adminTab==='requests'){
    heading='Service requests';sub='Water, napkins and anything your guests need.';
    inner=`<div class="request-list">${d.requests.length?d.requests.map(requestCard).join(''):empty('No service requests','Listen for new customer requests here.')}</div>`;
  }else if(state.adminTab==='bills'){
    heading='Bills';sub='Generate, print and record payments for each table.';
    inner=`<div class="ticket-grid">${d.visits.filter(v=>v.state==='requested'||v.state==='generated').map(visitCard).join('')}</div><h2 class="dashboard-h2">Bill history</h2><div class="panel table-scroll">${d.bills.length?`<table><thead><tr><th>Bill</th><th>Table</th><th>Amount</th><th>Status</th><th>Payment</th><th></th></tr></thead><tbody>${d.bills.map(b=>`<tr><td>#${b.id}</td><td>${esc(b.table_number)}</td><td>${money(b.total)}</td><td>${statusPill(b.state)}</td><td>${esc(b.method||'—')}</td><td>${button('View','view-bill','btn outline small',`data-id="${b.id}"`)}</td></tr>`).join('')}</tbody></table>`:empty('No bills yet','Generate a table bill to start your history.')}</div>`;
  }else if(state.adminTab==='reports'&&state.user.role==='owner'){
    heading='Reports';
    sub='Orders and revenue across all tables.';
    inner=reportView(d.report);
  }else if(state.adminTab==='menu'&&state.user.role==='owner'){
    heading='Menu';sub='Manage your café menu, availability and prices.';
    inner=`<div class="section-heading"><h2>Menu items</h2>${button('+ New item','edit-item','btn primary',`data-kind="menu"`)}</div><div class="panel table-scroll"><table class="owner-menu"><thead><tr><th>Item</th><th>Category</th><th>Price</th><th>Available</th><th></th></tr></thead><tbody>${d.menu.map(i=>`<tr><td><div class="owner-item">${i.photo?`<img class="dish-photo" src="${esc(i.photo)}" loading="lazy" alt="">`:""}${dishArt(i)}<div><strong>${esc(i.name)}</strong><small>${esc(i.description)}</small></div></div></td><td>${esc(i.category)}</td><td>${money(i.price)}</td><td>${statusPill(i.available?'Available':'Unavailable')}</td><td>${button('Edit','edit-item','btn outline small',`data-kind="menu" data-id="${i.id}"`)}</td></tr>`).join('')}</tbody></table></div>`;
  }else if(state.adminTab==='settings'&&state.user.role==='owner'){
    heading='Café settings';sub='Manage the shared ordering QR code, tables and service options.';
    inner=`<div class="settings-grid"><section class="panel padded"><p class="eyebrow">ORDERING ACCESS</p><h2>Shared QR code</h2><p>Place the same code on every table. Guests choose their table number.</p><div class="qr-card"><img src="${adminUrl('/api/admin/qr.svg')}" alt="Café ordering QR code"><strong>Scan to order</strong><span>${esc(state.cafe.name)}</span></div><p class="qr-link">${esc(state.qr?.link||'Loading…')}</p><div class="inline-actions"><a class="btn primary small" href="${adminUrl('/api/admin/qr.svg')}" download="cafe-order-qr.svg">Download QR</a>${state.qr?`<a class="btn outline small" href="${esc(state.qr.link)}" target="_blank" rel="noopener">Open ordering ↗</a>`:''}${button('Rotate code','rotate-qr','btn subtle small')}</div></section><section class="panel padded"><div class="section-heading"><h2>Table numbers</h2>${button('+ Add','edit-item','btn primary small','data-kind="tables"')}</div><div class="table-list">${d.tables.map(t=>`<div><span>Table ${esc(t.number)}</span>${statusPill(t.enabled?'Available':'Unavailable')}${button('Edit','edit-item','btn outline small',`data-kind="tables" data-id="${t.id}"`)}</div>`).join('')}</div></section></div><section class="dashboard-section"><div class="section-heading"><h2>Service options</h2>${button('+ Add service','edit-item','btn primary small','data-kind="services"')}</div><div class="panel table-scroll"><table><thead><tr><th>Service</th><th>Price</th><th>Status</th><th></th></tr></thead><tbody>${d.services.map(s=>`<tr><td><strong>${esc(s.name)}</strong><small>${esc(s.description)}</small></td><td>${s.price?money(s.price):'Free'}</td><td>${statusPill(s.available?'Available':'Unavailable')}</td><td>${button('Edit','edit-item','btn outline small',`data-kind="services" data-id="${s.id}"`)}</td></tr>`).join('')}</tbody></table></div></section>`;
  }
  app.innerHTML=`<div class="admin-layout"><aside class="sidebar">${logo()}<p class="sidebar-label">CAFE WORKSPACE</p><nav>${tabs.filter(t=>!ownerTabs.includes(t[0])||state.user.role==='owner').map(([id,ic,label])=>`<button data-action="tab" data-tab="${id}" class="${state.adminTab===id?'selected':''}">${icon(ic)}${label}${id==='orders'&&active.length?`<b>${active.length}</b>`:''}${id==='requests'&&pending.length?`<b>${pending.length}</b>`:''}</button>`).join('')}</nav><a class="back-link" style="margin:14px 10px" href="/admin/login" target="_blank" rel="noopener">Open another account ↗</a><div class="sidebar-bottom"><div class="avatar">${esc(state.user.role==='owner'?'O':'S')}</div><div><strong>${esc(state.user.name)}</strong><small>${esc(state.user.role)}</small></div><button aria-label="Sign out" data-action="logout" class="signout">↪</button></div></aside><main class="admin-main"><header class="admin-top"><div><span class="eyebrow">CAFÉ MANAGEMENT</span><h1>${heading}</h1><p>${sub}</p></div><span class="live"><span class="tiny-dot"></span> Live</span></header>${inner}</main></div>${state.modal?modalHtml():''}`;
  if(phoneLayout()){
    const selected=app.querySelector('.sidebar nav .selected');
    if(selected){
      const nav=selected.parentElement;
      nav.scrollLeft+=selected.getBoundingClientRect().left-nav.getBoundingClientRect().left-(nav.clientWidth-selected.offsetWidth)/2;
    }
  }
}
function modalHtml(){
  const m=state.modal;
  if(m.type==='bill'){
    const b=m.bill;
    return `<div class="overlay"><section class="modal bill-modal"><div class="modal-header"><h2>Bill #${b.id}</h2>${button('×','close-modal','icon-button')}</div><div class="receipt"><h2>${esc(state.cafe.name)}</h2><p>${edit('address')}</p><hr><div class="receipt-meta"><span>Table ${esc(b.table_number)}</span><span>Bill #${b.id} · rev ${b.revision}</span></div><div class="receipt-meta"><span>${esc(b.generated_at)}</span>${statusPill(b.state)}</div><table><thead><tr><th>Item</th><th>Qty</th><th>Total</th></tr></thead><tbody>${b.items.map(i=>`<tr><td>${esc(i.name)}</td><td>${i.quantity}</td><td>${money(i.total)}</td></tr>`).join('')}</tbody></table><div class="total-row"><span>Total</span><strong>${money(b.total)}</strong></div>${b.method?`<p>Paid via ${esc(b.method)}</p>`:''}<p class="receipt-thanks">Thank you for visiting!</p></div><div class="inline-actions">${button('Print bill','print-bill','btn outline')}${b.state==='generated'?button('Reopen bill','visit-action','btn subtle',`data-id="${b.visit_id}" data-kind="reopen"`):''}</div>${b.state==='generated'?`<form id="pay-form"><label>Payment method<select name="method"><option>Cash</option><option>UPI</option><option>Card</option></select></label><button class="btn primary full">Mark as paid · ${money(b.total)}</button></form>`:''}</section></div>`;
  }
  const i=m.item||{},table=m.kind==='tables';
  return `<div class="overlay"><section class="modal"><div class="modal-header"><h2>${m.item?'Edit':'Add'} ${table?'table':m.kind==='menu'?'menu item':'service'}</h2>${button('×','close-modal','icon-button')}</div><form id="edit-form">${m.kind==="menu"?photoControl(i):""}${table?`<label>Table number<input name="number" value="${esc(i.number||'')}" required maxlength="12"></label>`:`<label>Name<input name="name" value="${esc(i.name||'')}" required maxlength="80"></label>${m.kind==='menu'?`<label>Category<input name="category" value="${esc(i.category||'')}" required maxlength="40"></label>`:''}<label>Description<textarea name="description" maxlength="300">${esc(i.description||'')}</textarea></label><label>Price<input type="number" name="price" min="0" step="0.01" value="${(i.price||0)/100}" required></label>`}<label class="checkbox"><input type="checkbox" name="available" ${(table?i.enabled:i.available)!==0?'checked':''}> Available</label><button type="submit" class="btn primary full">Save changes</button></form></section></div>`;
}
let refreshVersion=0;
function clearAdmin(){
  reportFilter={period:'week'};
  refreshVersion++;
  clearTimeout(refreshTimer);
  state.events?.close();
  sessionStorage.removeItem('adminSlot');
  Object.assign(state,{user:null,admin:null,modal:null,qr:null,events:null,adminTab:'overview'});
}
async function refreshAdmin(background=false){
  if(!state.user || !location.pathname.startsWith('/admin')) return;
  const version=++refreshVersion;
  try {
    const view=state.adminTab;
    const previous=state.admin;
    const query=new URLSearchParams({view});
    if(previous?.view===view){
      if(background&&previous.revision)query.set('since',previous.revision);
      if(view==='bills'&&previous.bills)query.set('history',previous.history);
    }
    const data=await api('/api/admin/data?'+query);
    if(data.unchanged)return;
    data.view=view;
    if(view==='bills'&&!data.bills)data.bills=previous.bills;
    const user=data.user;
    if(version!==refreshVersion || !state.user || !location.pathname.startsWith('/admin')) return;
    if(user.role==='owner' && ((view==='menu'&&!Array.isArray(data.menu))||(view==='settings'&&![data.tables,data.services].every(Array.isArray)))){
      throw new Error('The account changed while loading. Please refresh the dashboard.');
    }
    if(user.role!==state.user.role || (state.user.id && state.user.id!==user.id)){
      state.modal=null;
      state.qr=null;
      state.adminTab='overview';
      toast('Account changed. Signed in as '+user.name+'.');
    }
    if(user.role==='owner' && state.adminTab==='reports'){
      const params=new URLSearchParams(reportFilter);
      data.filter=params.toString();
      data.report=previous?.report&&previous.reportKey===data.reportKey&&previous.filter===data.filter
        ?previous.report:await api('/api/admin/reports?'+params);
      if(version!==refreshVersion || !state.user || !location.pathname.startsWith('/admin'))return;
    }
    state.user=user;
    state.admin=data;
    if(data.menu)state.menu=data.menu.filter(item=>item.available);
    if(user.role!=='owner' && ownerTabs.includes(state.adminTab)) state.adminTab='overview';
    if(user.role==='owner' && state.adminTab==='settings' && !state.qr){
      const qr=await api('/api/admin/qr');
      if(version!==refreshVersion || !state.user) return;
      state.qr=qr;
    }
    if(!state.modal)adminPage();
  } catch(error) {
    if(version!==refreshVersion) return;
    if(error.status!==401) throw error;
    clearAdmin();
    loginPage();
  }
}
window.addEventListener('focus',()=>refreshAdmin().catch(error=>toast(error.message,true)));
function connectEvents(){
  if(state.events)return;
  if(state.poll){
    let pending=false;
    const timer=setInterval(async()=>{
      if(!state.user||document.hidden||pending||state.modal||busy)return;
      pending=true;
      try{await refreshAdmin(true)}catch{}finally{pending=false}
    },4500);
    state.events={close:()=>clearInterval(timer)};
    return;
  }
  state.events=new EventSource(adminUrl('/api/admin/events'));
  state.events.addEventListener('update',()=>{clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>refreshAdmin().catch(()=>{}),150);});
  state.events.onopen=()=>refreshAdmin().catch(()=>{});
}
async function renderRoute(){
  const path=location.pathname;
  const firstLoad=!state.cafe;
  try {
    if(!state.cafe){const data=await api('/api/cafe');state.cafe=designDefaults(data.config);applyTheme(state.cafe);state.menu=data.menu;state.poll=data.poll;state.portfolio=data.portfolio;document.title=state.cafe.name;}
    if(path.startsWith('/admin')){
      if(state.portfolio||!sessionStorage.getItem('adminSlot')){loginPage();return;}
      if(!state.user){
        try{state.user=await api('/api/admin/me');}
        catch(error){
          if(error.status!==401)throw error;
          clearAdmin();
          loginPage();
          return;
        }
      }
      if(path!=='/admin'){history.replaceState({},'','/admin');}
      await refreshAdmin();if(state.user)connectEvents();return;
    }
    if(state.events){state.events.close();state.events=null;}
    if(path.startsWith('/order')){
      const key=new URLSearchParams(location.search).get('key');
      if(path==='/order'&&key){
        try{const data=await api('/api/guest/entry?key='+encodeURIComponent(key));state.entry={...data,key};orderPage('entry');}catch{orderPage('blocked');}return;
      }
      try{state.guest=await api('/api/guest');}catch{state.guest=null;orderPage('blocked');return;}
      if(!firstLoad&&(path==='/order/menu'||path==='/order/cart')){state.menu=(await api('/api/cafe')).menu;}
      orderPage(path.split('/')[2]||'menu');return;
    }
    publicPage(Object.hasOwn(state.cafe.layouts,path)?path:"/");
  }catch(error){app.innerHTML=`<div class="entry-card error-box"><h2>Could not load the café.</h2><p>${esc(error.message)}</p><button data-action="reload" class="btn primary">Try again</button></div>`;}
}

function setPhoneNav(open){
  const toggle=document.querySelector('.mobile-toggle');
  if(!toggle)return;
  toggle.setAttribute('aria-expanded',String(open));
  toggle.setAttribute('aria-label',open?'Close navigation':'Open navigation');
}
document.addEventListener('click',event=>{
  const toggle=event.target.closest('.mobile-toggle');
  if(toggle)setPhoneNav(toggle.getAttribute('aria-expanded')!=='true');
  else if(document.querySelector('.mobile-toggle[aria-expanded=true]'))setPhoneNav(false);
});
document.addEventListener('keydown',event=>{
  const toggle=document.querySelector('.mobile-toggle[aria-expanded="true"]');
  if(toggle&&event.key==='Escape'){setPhoneNav(false);toggle.focus()}
});
function alignPhoneMenu(){
  if(!phoneLayout())return;
  const strip=document.querySelector('.filter-row');
  const selected=strip?.querySelector('.selected');
  if(!selected)return;
  strip.scrollLeft=selected.offsetLeft-(strip.clientWidth-selected.offsetWidth)/2;
}
async function act(el){
  if(el.dataset.action==='download-bill' && state.guest?.state==='paid'){
    downloadReceipt(state.cafe,state.guest,money);
    return;
  }
  if(el.dataset.action==='period'){
    reportFilter={period:el.dataset.period};
    await refreshAdmin();
    return;
  }
  const {action,id,kind,status,tab}=el.dataset;
  if(action==='filter'){
    const top=el.closest('.filter-row').getBoundingClientRect().top;
    state.category=el.dataset.category;
    location.pathname.startsWith('/order')?orderPage('menu'):publicPage(location.pathname);
    if(phoneLayout()){
      const strip=document.querySelector('.filter-row');
      if(strip&&top<=(document.querySelector('.order-tabs')?.offsetHeight||0)+1){
        window.scrollBy(0,strip.parentElement.querySelector('.menu-grid').getBoundingClientRect().top-top-strip.offsetHeight);
      }
      alignPhoneMenu();
    }
    return;
  }
  if(action==='plus'||action==='minus'){state.cart[id]=Math.max(0,Math.min(30,(state.cart[id]||0)+(action==='plus'?1:-1)));orderPage(location.pathname.endsWith('cart')?'cart':'menu');alignPhoneMenu();return;}
  if(action==='tab'){state.adminTab=tab;state.modal=null;await refreshAdmin();if(phoneLayout())window.scrollTo(0,0);return;}
  if(action==='close-modal'){state.modal=null;adminPage();return;}
  if(action==='reload'){location.reload();return;}
  if(action==='print-bill'){window.print();return;}
  if(action==='remove-photo'){
    setMenuPhoto(el.closest('.photo-field'),null);
    return;
  }
  if(action==='edit-item'){state.modal={type:'edit',kind,item:id?state.admin[kind].find(i=>i.id===Number(id)):null};adminPage();return;}
  if(action==='view-bill'){state.modal={type:'bill',bill:await api('/api/admin/bills/'+id)};adminPage();return;}
  if(action==='logout'){
    await api('/api/admin/logout','POST',{});
    clearAdmin();
    navigate('/admin/login');
    return;
  }
  if(action==='place-order'){
    const items=Object.entries(state.cart).filter(([,n])=>n>0).map(([i,quantity])=>({id:Number(i),quantity}));
    state.orderKey ||= requestId();
    await api('/api/orders','POST',{items,requestId:state.orderKey});state.cart={};state.orderKey=null;toast('Order sent! Our team will take care of it.');navigate('/order/visit');return;
  }
  if(action==='request-service'){await api('/api/service-requests','POST',{id:Number(id),quantity:1,requestId:requestId()});toast('Service request sent.');return;}
  if(action==='request-bill'){
    state.guest.canRequestBill=false;
    orderPage('visit');
    await api('/api/bill-requests','POST',{});
    state.guest.state='requested';
    if(location.pathname==='/order/visit')orderPage('visit');
    toast('Bill request sent to staff.');
    return;
  }
  if(action==='order-status'){if(status==='Canceled'&&!confirm('Cancel this order?'))return;await api('/api/admin/orders/'+id,'PATCH',{status});toast('Order updated.');await refreshAdmin();return;}
  if(action==='request-status'){if(status==='Canceled'&&!confirm('Cancel this request?'))return;await api('/api/admin/requests/'+id,'PATCH',{status});toast('Request updated.');await refreshAdmin();return;}
  if(action==='visit-action'){if(kind==='close'&&!confirm('Close this empty table visit?'))return;const result=await api(`/api/admin/visits/${id}/${kind}`,'POST',{});state.modal=kind==='generate'?{type:'bill',bill:result}:null;await refreshAdmin();adminPage();toast(kind==='generate'?'Bill generated.':kind==='reopen'?'Bill reopened.':'Visit closed.');return;}
  if(action==='rotate-qr'){if(!confirm('Create a new ordering QR code? Existing printed codes will stop opening new visits.'))return;state.qr=await api('/api/admin/qr/rotate','POST',{});adminPage();toast('New QR code generated.');}
}
document.addEventListener('click',async event=>{
  const nav=event.target.closest('[data-nav]');
  if(nav&&event.button===0&&!event.ctrlKey&&!event.metaKey){event.preventDefault();navigate(nav.getAttribute('href'));return;}
  const el=event.target.closest('[data-action]');
  if(!el||busy)return;
  busy=true;
  try{await act(el);}catch(error){toast(error.message,true);}finally{busy=false;}
});
document.addEventListener('submit',async event=>{
  event.preventDefault();
  if(busy)return;busy=true;
  const form=event.target,data=Object.fromEntries(new FormData(form));
  const submit=form.querySelector('button[type="submit"],button:not([type])');if(submit)submit.disabled=true;
  try{
    if(form.id==='guest-form'){await api('/api/guest/session','POST',{...data,key:state.entry.key});state.cart={};state.orderKey=null;navigate('/order/menu');}
    if(form.id==='report-dates'){
      if(data.from>data.to)throw new Error('The start date must come before or on the end date.');
      reportFilter={period:'custom',from:data.from,to:data.to};
      await refreshAdmin();
    }
    if(form.id==='login-form'){
      const slot=requestId();
      const user=await api('/api/admin/login','POST',data,slot);
      sessionStorage.setItem('adminSlot',slot);
      state.user=user;
      state.adminTab='overview';
      navigate('/admin');
    }
    if(form.id==='pay-form'){const bill=state.modal.bill;state.modal={type:'bill',bill:await api(`/api/admin/visits/${bill.visit_id}/pay`,'POST',data)};await refreshAdmin();adminPage();toast('Payment recorded and table closed.');}
    if(form.id==='edit-form'){
      const m=state.modal;
      if(m.preparing)throw Error('Please wait for the photo to finish.');
      if(m.kind==='menu'&&m.photo!==undefined)data.photo=m.photo;
      data.available=Boolean(data.available);data.enabled=data.available;if(m.kind!=='tables')data.price=Math.round(Number(data.price)*100);
      await api('/api/admin/'+m.kind+(m.item?'/'+m.item.id:''),m.item?'PATCH':'POST',data);

      state.modal=null;await refreshAdmin();toast('Saved successfully.');
    }
  }catch(error){toast(error.message,true);}finally{busy=false;if(submit)submit.disabled=false;}
});
window.addEventListener('popstate',renderRoute);

if(parent!==window && new URLSearchParams(location.search).has('studioPreview')){
  document.documentElement.classList.add('preview');
  const send=data=>parent.postMessage(data,location.origin);
  document.addEventListener('click',event=>{
    const target=event.target.closest('[data-edit],a');
    if(!target)return;
    if(target.matches('a[href="/admin/login"]')){
      event.stopImmediatePropagation();
      target.target='_blank';
      target.rel='noopener';
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if(target.dataset.edit)send({edit:target.dataset.edit});
    else if(Object.values(pagePaths).includes(target.pathname))send({path:target.pathname});
  },true);
  window.addEventListener('message',event=>{
    if(event.source!==parent||event.origin!==location.origin)return;
    const {config,path,scrollSection}=event.data;
    if(scrollSection){
      Array.from(document.querySelectorAll('[data-section]')).find(el=>el.dataset.section===scrollSection)?.scrollIntoView({behavior:'smooth'});
      return;
    }
    if(!config||!Object.values(pagePaths).includes(path))return;
    state.cafe=config;
    applyTheme(config);
    if(location.pathname!==path){
      state.category='All';
      history.replaceState({},'',path+'?studioPreview');
      window.scrollTo(0,0);
    }
    publicPage(path);
  });
  renderRoute().then(()=>send({ready:true}));
}else renderRoute();


