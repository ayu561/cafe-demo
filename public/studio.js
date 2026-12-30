import {colors,palettes,fields,pagePaths,sections,fonts} from './design.js';
const $=selector=>document.querySelector(selector);
const frame=$('iframe'), page=$('#page'), password=$('#password');
let saved,draft,dirty=false,mobile=false,ready=false;
async function api(action='',body){
  let res,data;
  try{
    res=await fetch('/api/studio'+action,body?{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
    }:{});
    data=await res.json();
  }catch{
    const uncertain=action==='/deployment'&&body?.action!=='test';
    throw Error('Lost contact with local Café Studio. Reopen Studio and sign in again. If it stays offline, run Open Cafe Studio.cmd.'+
      (uncertain?' Test the connection and check live accounts before repeating any changes.':''));
  }
  if(res.status===401&&action==='/deployment'){
    throw Error('Studio signed out. Refresh the page, sign in again and test the connection.');
  }
  if(!res.ok)throw Error(data.error||'Please try again.');
  return data;
}
function status(text,error=false){
  $('#status').textContent=text;
  $('#status').classList.toggle('error',error);
}
function resize(){
  const {clientWidth:w,clientHeight:h}=$('#canvas');
  const width=mobile?390:Math.max(1200,w);
  const scale=Math.min(1,w/width);
  if(scale)Object.assign(frame.style,{width:width+'px',height:h/scale+'px',transform:'scale('+scale+')'});
}
new ResizeObserver(resize).observe($('#canvas'));
for(const mode of ['mobile','desktop'])$('#'+mode).onclick=()=>{
  mobile=mode==='mobile';
  $('#mobile').ariaPressed=String(mobile);
  $('#desktop').ariaPressed=String(!mobile);
  resize();
};
for(const [title,path] of Object.entries(pagePaths))page.add(new Option(title,path));
function preview(){
  if(ready)frame.contentWindow.postMessage({config:draft,path:page.value},location.origin);
}
page.onchange=()=>{renderRows();preview()};
for(const key of ['headingFont','bodyFont']){
  const select=$('#'+key);
  for(const [name,font] of Object.entries(fonts)){
    const option=new Option(name,name);
    option.style.fontFamily=font;
    select.add(option);
  }
  select.onchange=()=>{
    draft[key]=select.value;
    select.style.fontFamily=fonts[select.value];
    changed();
  };
}
function move(from,to){
  const list=draft.layouts[page.value];
  if(!Number.isInteger(from)||from<0||from>=list.length||from===to)return;
  const [id]=list.splice(from,1);
  if(to!==null)list.splice(to,0,id);
  renderRows();
  changed();
}
function renderRows(){
  const list=draft.layouts[page.value];
  const rows=$('#rows'), picker=$('#sectionType');
  rows.replaceChildren();
  picker.replaceChildren();
  for(const [key,label] of Object.entries(sections)){
    if(!list.includes(key))picker.add(new Option(label,key));
  }
  picker.parentElement.hidden=!picker.length;
  list.forEach((id,index)=>{
    const row=document.createElement('div');
    row.className='row';
    row.innerHTML='<b aria-hidden="true">⠿</b><span>'+sections[id]+'</span>';
    for(const [icon,name,to,disabled] of [
      ['↑','Move up',index-1,!index],['↓','Move down',index+1,index===list.length-1],['×','Remove',null,list.length===1]
    ]){
      const button=document.createElement('button');
      button.textContent=icon;
      button.title=disabled&&to===null?'Add another section before removing this one':name+' · '+sections[id];
      button.setAttribute('aria-label',button.title);
      button.disabled=disabled;
      button.onclick=()=>move(index,to);
      row.append(button);
    }
    row.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0||e.target.closest('button'))return;
      e.preventDefault();
      row.setPointerCapture(e.pointerId);
      const clear=()=>{
        row.classList.remove('dragging');
        row.style.transform='';
        rows.querySelectorAll('.over').forEach(el=>el.classList.remove('over'));
        row.onpointermove=row.onpointerup=row.onlostpointercapture=null;
      };
      const scrollStart=$("aside").scrollTop;
      const positions=Array.from(rows.children,el=>{
        const rect=el.getBoundingClientRect();
        return rect.top+rect.height/2;
      });
      let target=index;
      const track=event=>{
        const delta=event.clientY-e.clientY+$("aside").scrollTop-scrollStart;
        const center=positions[index]+delta;
        target=positions.reduce((best,y,i)=>Math.abs(y-center)<Math.abs(positions[best]-center)?i:best,index);
        row.classList.add('dragging');
        row.style.transform='translateY('+delta+'px)';
        Array.from(rows.children).forEach((el,i)=>el.classList.toggle('over',i===target&&target!==index));
      };
      row.onpointermove=track;
      row.onlostpointercapture=clear;
      row.onpointerup=event=>{
        track(event);
        clear();
        move(index,target);
      };
    };
    rows.append(row);
  });
}
$('#add').onclick=()=>{
  const id=$('#sectionType').value;
  if(!id)return;
  draft.layouts[page.value].push(id);
  renderRows();
  changed();
  frame.contentWindow.postMessage({scrollSection:id},location.origin);
};
$('#download').onclick=async()=>{
  if(dirty){
    if(!confirm('Save your changes and download the updated website?'))return;
    await $('#save').onclick();
    if(dirty)return;
  }
  busy(true);
  status('Preparing project…');
  try{
    const response=await fetch('/api/studio/export?revision='+saved.revision);
    if(!response.ok)throw Error((await response.json()).error);
    const link=document.createElement('a');
    link.href=URL.createObjectURL(await response.blob());
    link.download='cafe-website.zip';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    status('ZIP ready · See README for Vercel setup');
  }catch(e){status(e.message,true)}
  finally{busy(false)}
};
window.addEventListener('message',event=>{
  if(event.source!==frame.contentWindow||event.origin!==location.origin||!draft)return;
  const {ready:loaded,edit,path}=event.data;
  if(loaded)ready=true;
  if(path){page.value=path;renderRows()}
  if(loaded||path)preview();
  if(edit){
    const input=document.getElementById('field-'+edit);
    if(!input)return;
    input.closest('details').open=true;
    input.focus({preventScroll:true});
    input.scrollIntoView({block:'center'});
    if(input.type!=='file')input.select();
  }
});
function changed(){
  dirty=true;
  $('#save').disabled=$('#revert').disabled=false;
  status('Unsaved changes');
  preview();
}
function syncTheme(){
  for(const [key,value] of Object.entries(draft.theme)){
    $('#color-'+key).value=$('#hex-'+key).value=value;
  }
  for(const button of $('#presets').children){
    button.ariaPressed=String(Object.keys(colors).every((key,i)=>draft.theme[key]===palettes[button.title][i]));
  }
}
for(const [name,values] of Object.entries(palettes)){
  const button=document.createElement('button');
  button.title=name;
  button.innerHTML=`<span>${values.map(c=>`<i style="background:${c}"></i>`).join('')}</span>${name}`;
  button.onclick=()=>{
    Object.keys(colors).forEach((key,i)=>draft.theme[key]=values[i]);
    syncTheme();
    changed();
  };
  $('#presets').append(button);
}
for(const [key,title] of Object.entries(colors)){
  const label=document.createElement('label');
  label.htmlFor='color-'+key;
  label.innerHTML=`${title}<input type="color" id="color-${key}"><input aria-label="${title} hex" id="hex-${key}" maxlength="7">`;
  $('#colors').append(label);
  const hex=$('#hex-'+key);
  label.oninput=event=>{
    const value=event.target.value;
    if(!/^#[a-f\d]{6}$/i.test(value))return;
    draft.theme[key]=value.toLowerCase();
    syncTheme();
    changed();
  };
  hex.onblur=syncTheme;
}
function busy(active){
  $('aside').inert=active;
  $('#save').disabled=$('#revert').disabled=active||!dirty;
  $('#download').disabled=$('#logout').disabled=active;
}
async function upload(input,key){
  const file=input.files[0];
  if(!file)return;
  busy(true);
  try{
    const bitmap=await createImageBitmap(file);
    const scale=Math.min(1,(key==='logo'?400:1800)/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    bitmap.close();
    draft[key]=canvas.toDataURL('image/webp',0.86);
    changed();
  }catch{status('Choose a JPG, PNG or WebP image.',true)}
  finally{input.value='';busy(false)}
}
for(const [group,items] of Object.entries(fields)){
  const details=document.createElement('details');
  details.innerHTML=`<summary>${group}</summary>`;
  $('#groups').append(details);
  details.querySelector('summary').onclick=()=>{
    if(!details.open&&pagePaths[group]){
      page.value=pagePaths[group];renderRows();
      preview();
    }
  };
  if(group==='Brand'||group==='Home'){
    const key=group==='Brand'?'logo':'hero';
    details.insertAdjacentHTML('beforeend',`<label>${key==='logo'?'Logo':'Main photo'}<input type="file" id="field-${key}" accept="image/jpeg,image/png,image/webp"></label><button>Restore original ${key==='logo'?'logo':'photo'}</button>`);
    $('#field-'+key).onchange=e=>upload(e.target,key);
    details.querySelector('button').onclick=()=>{draft[key]=saved.defaults[key];changed()};
  }
  for(const [key,title] of Object.entries(items)){
    const label=document.createElement('label');
    label.textContent=title;
    const input=document.createElement(['story','description','menuNote','contactNote'].includes(key)?'textarea':'input');
    input.maxLength=2000;
    if(key==='favorites')input.placeholder='Automatic from café name';
    input.id='field-'+key;
    input.oninput=()=>{draft[key]=input.value;changed()};
    label.append(input);
    details.append(label);
  }
}
function reset(){
  draft=structuredClone(saved.config);
  renderRows();
  for(const key of ['headingFont','bodyFont']){
    $('#'+key).value=draft[key];
    $('#'+key).style.fontFamily=fonts[draft[key]];
  }
  for(const group of Object.values(fields)){
    for(const key of Object.keys(group))$('#field-'+key).value=draft[key];
  }
  syncTheme();
  dirty=false;
  busy(false);
  status('All changes saved');
  preview();
}
$('#revert').onclick=reset;
$('#save').onclick=async()=>{
  busy(true);
  status('Saving…');
  try{
    saved=await api('/save',{config:draft,revision:saved.revision});
    reset();
  }catch(e){status(e.message,true)}
  finally{busy(false)}
};
window.onbeforeunload=e=>{if(dirty)e.preventDefault()};
$('#logout').onclick=async()=>{
  if(dirty&&!confirm('Discard unsaved changes and sign out?'))return;
  try{await api('/logout',{});dirty=false;location.reload()}
  catch(e){status(e.message,true)}
};
function start(data){
  saved=data;
  password.value='';
  $('#gate').hidden=true;
  $('#editor').hidden=false;
  reset();
  frame.src='/?studioPreview';
}
try{
  const data=await api();
  if(data.signedIn)start(data);
  else{
    const button=$('form button');
    $('#hint').textContent=data.setup?'Create a password with at least 10 characters to set up your local website editor.':'Sign in to edit your website on this computer.';
    if(data.setup){
      button.textContent='Create password & open editor';
      password.autocomplete='new-password';
    }
    button.disabled=false;
    $('form').onsubmit=async e=>{
      e.preventDefault();
      button.disabled=true;
      try{start(await api('/login',{password:password.value,setup:data.setup}))}
      catch(e){$('[role=alert]').textContent=e.message}
      finally{button.disabled=false}
    };
  }
}catch(e){$('#hint').textContent=e.message}



const accountDialog=$('#account-dialog'), accountForm=$('#account-form');
const accountList=$('#account-list'), feedback=$('#account-feedback');
const email=$('#account-email'), nextPassword=$('#account-new');
const repeatPassword=$('#account-repeat'), studioPassword=$('#account-verify');
let accounts=[],selectedAccount=null,accountPending=false;

function accountMessage(message,error=false){
  feedback.textContent=message;
  feedback.classList.toggle('error',error);
}
function accountLock(pending){
  accountPending=pending;
  $('#account-add').inert=accountList.inert=accountForm.inert=pending;
  $('#account-close').disabled=pending;
}
function selectAccount(account){
  selectedAccount=account;
  accountForm.reset();
  accountForm.hidden=false;
  email.value=account.email;
  const creating=account.id===undefined;
  nextPassword.required=repeatPassword.required=creating;
  nextPassword.placeholder=creating?'At least 10 characters':'Leave blank to keep the current password';
  $('#repeat-label').hidden=!creating;
  $('#account-save').textContent=creating?'Create '+account.role+' account':'Save '+account.role+' login';
  $('#account-impact').textContent=creating
    ?(account.role==='owner'?'Owners can access reports, menu and café settings as well as staff tools.':'Staff can manage orders, tables, service requests and bills.')
    :'Saving signs this '+account.role+' out on all devices. Other accounts stay signed in.';
  for(const button of $('#account-add').children)
    button.setAttribute('aria-pressed',String(creating&&button.dataset.role===account.role));
  accountList.replaceChildren();
  for(const item of accounts){
    const choice=document.createElement('button');
    choice.type='button';
    choice.setAttribute('aria-pressed',String(item.id===account.id));
    const title=document.createElement('strong'),address=document.createElement('span');
    title.textContent=item.role==='owner'?'Owner':'Staff';
    address.textContent=item.email;
    choice.append(title,address);
    choice.onclick=()=>{
      if(item.id===selectedAccount.id)return;
      if((email.value!==selectedAccount.email||nextPassword.value)&&!confirm('Discard unsaved login changes?'))return;
      accountMessage('');
      selectAccount(item);
    };
    accountList.append(choice);
  }
}
for(const button of $('#account-add').children){
  button.onclick=()=>{
    if(accountPending||!selectedAccount)return;
    if((email.value!==selectedAccount.email||nextPassword.value)&&!confirm('Discard unsaved login changes?'))return;
    accountMessage('');
    selectAccount({role:button.dataset.role,email:''});
    email.focus();
  };
}
$('#accounts').onclick=async()=>{
  accountDialog.showModal();
  accountMessage('Loading accounts…');
  accountLock(true);
  try{
    accounts=await api('/accounts');
    $('#account-add').hidden=false;
    selectAccount(accounts[0]||{role:'owner',email:''});
    accountMessage('');
  }catch(e){accountMessage(e.message,true)}
  finally{accountLock(false)}
};
nextPassword.oninput=()=>{
  repeatPassword.required=nextPassword.required||Boolean(nextPassword.value);
  $('#repeat-label').hidden=!repeatPassword.required;
  if(!nextPassword.value)repeatPassword.value='';
};
accountForm.oninput=()=>accountMessage('');
accountForm.onsubmit=async event=>{
  event.preventDefault();
  if(!selectedAccount||accountPending)return;
  if(nextPassword.value!==repeatPassword.value){
    accountMessage('The new passwords do not match.',true);
    repeatPassword.focus();
    return;
  }
  const {id,version,role}=selectedAccount;
  accountLock(true);
  accountMessage('Saving login…');
  try{
    const creating=id===undefined,address=email.value.trim().toLowerCase();
    accounts=await api('/accounts',{...(creating?{action:'create',role}:{id,version}),email:address,password:nextPassword.value,studioPassword:studioPassword.value});
    selectAccount(accounts.find(item=>creating?item.email===address:item.id===id));
    accountMessage((role==='owner'?'Owner':'Staff')+(creating?' account created. Use the local login link above.':' login updated. Sign in again with the new details.'));
  }catch(e){accountMessage(e.message,true)}
  finally{
    studioPassword.value='';
    accountLock(false);
    feedback.scrollIntoView({block:'nearest'});
  }
};
$('#account-close').onclick=()=>accountDialog.close();
accountDialog.oncancel=event=>{if(accountPending)event.preventDefault()};
accountDialog.onclose=()=>{
  $('#account-add').hidden=true;
  accountForm.reset();
  accountForm.hidden=true;
  accountList.replaceChildren();
  accounts=[];
  selectedAccount=null;
  accountMessage('');
};

const deployDialog=$('#deployment'),connectForm=$('#connect-form'),publishForm=$('#publish-accounts');
const dbUrl=$('#db-url'),dbToken=$('#db-token'),deployPass=$('#deploy-password');
const choices=$('#deploy-choices'),impact=$('#deploy-impact'),applyButton=$('#deploy-apply');
let deploying=false;
function deployMessage(message='',error=false){
  $('#deploy-feedback').textContent=message;
  $('#deploy-feedback').classList.toggle('error',error);
}
function disconnect(){
  connectForm.reset();publishForm.reset();
  dbToken.value=dbUrl.value=deployPass.value='';
  choices.replaceChildren();
  $('#connected').hidden=true;
  connectForm.hidden=false;
  $('#live-accounts').textContent=$('#db-name').textContent='';
  deployMessage();
}
$('#deploy').onclick=()=>{disconnect();deployDialog.showModal()};
$('#deploy-close').onclick=()=>{disconnect();deployDialog.close()};
$('#disconnect').onclick=disconnect;
deployDialog.oncancel=e=>{if(deploying)e.preventDefault()};
deployDialog.onclose=disconnect;
$('#deploy-download').onclick=()=>{deployDialog.close();$('#download').click()};
function choose(title,items){
  const label=document.createElement('label'),select=document.createElement('select');
  label.textContent=title;label.append(select);choices.append(label);
  select.required=true;
  for(const item of items)select.add(new Option(item.label,item.value));
  return select;
}
function showConnection({local,initialized,accounts:live}){
  connectForm.hidden=true;
  $('#connected').hidden=false;
  $('#db-name').textContent=dbUrl.value.trim();
  $('#db-status').textContent=initialized?'Live accounts':'Initialize this café';
  $('#live-accounts').textContent=initialized?live.map(a=>a.role+' · '+a.email).join('\n'):'Choose one local owner and one staff member. Replace any default passwords in Accounts first.';
  choices.replaceChildren();
  const options=rows=>rows.map(a=>({label:a.email,value:a.id}));
  const owners=local.filter(a=>a.role==='owner'),staff=local.filter(a=>a.role==='staff');
  publishForm.hidden=!local.length||(!initialized&&(!owners.length||!staff.length));
  if(publishForm.hidden){$('#live-accounts').textContent+='\nCreate missing logins in Accounts first.';return}
  if(!initialized){
    const owner=choose('Owner login',options(owners)),worker=choose('Staff login',options(staff));
    impact.textContent='Creates these logins with their current passwords and copies your menu, tables and services. Local orders and reports stay here.';
    applyButton.textContent='Initialize live café';
    publishForm.onsubmit=e=>{e.preventDefault();publish({action:'initialize',owner:Number(owner.value),staff:Number(worker.value)},'Create this café in '+dbUrl.value.trim()+' with the selected accounts?')};
  }else{
    const source=choose('Local login to publish',local.map(a=>({label:a.role+' · '+a.email,value:a.id})));
    const target=choose('Live destination',[]);
    function current(){return local.find(a=>a.id===Number(source.value))}
    function explain(){
      const existing=live.find(a=>a.id===Number(target.value));
      impact.textContent=existing?'Replaces '+existing.email+' with the selected email and password. Signs that user out. Orders and payments stay intact.':'Adds the selected local login without changing existing users.';
      applyButton.textContent=existing?'Update live '+current().role:'Add live '+current().role;
    }
    function destinations(){
      const user=current();
      target.replaceChildren(new Option('Add a new '+user.role+' account','add'));
      for(const a of live.filter(a=>a.role===user.role)){
        target.add(new Option('Update '+a.email,a.id));
        if(a.email===user.email)target.value=String(a.id);
      }
      explain();
    }
    source.onchange=destinations;target.onchange=explain;destinations();
    publishForm.onsubmit=e=>{
      e.preventDefault();
      const user=current(),existing=live.find(a=>a.id===Number(target.value));
      publish({action:existing?'update':'add',role:user.role,source:user.id,target:existing?.id,previous:existing?.email},
        (existing?'Replace the login for '+existing.email+' with ':'Add ')+user.email+' ('+user.role+') on '+dbUrl.value.trim()+'?');
    };
  }
}
async function publish(input,confirmation){
  if(deploying||(confirmation&&!confirm(confirmation)))return;
  deploying=true;
  for(const el of deployDialog.querySelectorAll('input,button,select'))el.disabled=true;
  deployMessage(input.action==='test'?'Testing connection…':'Applying live changes…');
  try{
    const result=await api('/deployment',{...input,url:dbUrl.value.trim(),authToken:dbToken.value.trim(),studioPassword:deployPass.value});
    showConnection(result);
    deployMessage(input.action==='test'?'Connection verified. No changes made.':input.action==='initialize'?'Database initialized. Download and deploy the website ZIP.':'Live login saved. No redeployment needed for this account change.');
    deployDialog.scrollTop=0;
  }catch(error){deployMessage(error.message,true);$('#deploy-feedback').scrollIntoView({block:'nearest'})}
  finally{
    deployPass.value='';
    for(const el of deployDialog.querySelectorAll('input,button,select'))el.disabled=false;
    deploying=false;
  }
}
connectForm.onsubmit=e=>{e.preventDefault();publish({action:'test'})};


