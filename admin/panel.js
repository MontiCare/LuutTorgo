'use strict';
const $ = id => document.getElementById(id);
const statusNames = {new:'Шинэ',working:'Холбогдож байна',done:'Дууссан',closed:'Хаасан'};
const when = new Intl.DateTimeFormat('mn-MN',{timeZone:'Asia/Ulaanbaatar',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
let posts=[], archived=false, editing=null, pending=null, cursor=null, inboxVersion=0, previewUrl='', postsVersion=0;
function el(tag, text, cls) {
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  if(cls)node.className=cls;
  return node;
}
function button(text,fn,iconName) {
  const b=el('button',text);b.type='button';b.onclick=fn;
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  const use=document.createElementNS(svg.namespaceURI,'use');
  svg.setAttribute('class','ui-icon');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
  use.setAttribute('href','#lt-'+iconName);svg.append(use);b.prepend(svg);
  return b;
}
function showLogin() {
  inboxVersion++;postsVersion++;
  for(const d of document.querySelectorAll('dialog[open]'))d.close();
  $('studio').hidden=true;$('logout').hidden=true;$('entry').hidden=false;
  $('posts').replaceChildren();$('inbox').replaceChildren();posts=[];editing=null;
  $('loginForm').elements.password.value='';$('loginForm').elements.user.focus();
}
function notice(message) { $('feedback').textContent=message; }
async function api(action, body, query={}) {
  const params=new URLSearchParams({action,...query});
  let response,data;
  try {
    response=await fetch('/api/cms'+(body?'':'?'+params),body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,action})}:{cache:'no-store'});
    data=await response.json();
  }catch{throw Error('Сервертэй холбогдож чадсангүй. Дахин оролдоно уу.');}
  if(!response.ok){
    if(response.status===401 && action!=='login')showLogin();
    throw Object.assign(Error(data.error||'Үйлдэл амжилтгүй боллоо.'),{status:response.status});
  }
  return data;
}
function enter(data) {
  posts=data.posts;$('entry').hidden=true;$('studio').hidden=false;$('logout').hidden=false;tab(false);
}
async function loadPosts() {
  const version=++postsVersion;
  const data=await api('posts');
  if(version===postsVersion){posts=data.posts;showPosts();}
}
$('loginForm').onsubmit=async e=>{
  e.preventDefault();const f=e.currentTarget,b=f.querySelector('button');b.disabled=true;$('loginError').textContent='';
  try{await api('login',{user:f.elements.user.value.trim(),password:f.elements.password.value});f.elements.password.value='';enter(await api('posts'));}
  catch(err){$('loginError').textContent=err.message;}finally{b.disabled=false;}
};
$('logout').onclick=async()=>{try{await api('logout',{});showLogin();$('loginError').textContent='Системээс гарлаа.';}catch(e){notice(e.message);}};
function tab(inbox) {
  $('postSection').hidden=inbox;$('inboxSection').hidden=!inbox;$('newPost').hidden=inbox;
  $('postTab').toggleAttribute('aria-current',!inbox);$('inboxTab').toggleAttribute('aria-current',inbox);
  (inbox?$('inboxTab'):$('postTab')).setAttribute('aria-current','page');notice('');
  if(inbox)loadInbox();else showPosts();
}
$('postTab').onclick=()=>{tab(false);loadPosts().catch(e=>notice(e.message));};$('inboxTab').onclick=()=>tab(true);
function updateKpis(){
  const live=posts.filter(p=>!p.archived).length;
  const archivedCount=posts.filter(p=>p.archived).length;
  if($('kpiLive'))$('kpiLive').textContent=String(live);
  if($('kpiArchive'))$('kpiArchive').textContent=String(archivedCount);
  if($('kpiTotal'))$('kpiTotal').textContent=String(posts.length);
}
function showPosts(){
  updateKpis();
  const list=$('posts');list.replaceChildren();
  $('live').textContent='Нийтэлсэн · '+posts.filter(p=>!p.archived).length;
  $('archive').textContent='Архив · '+posts.filter(p=>p.archived).length;
  $('live').setAttribute('aria-pressed',String(!archived));$('archive').setAttribute('aria-pressed',String(archived));
  const q=$('search').value.trim().toLocaleLowerCase('mn');
  const filtered=posts.filter(p=>p.archived===archived&&p.title.toLocaleLowerCase('mn').includes(q));
  $('postCount').textContent=filtered.length+' нийтлэл';
  if(!filtered.length)list.append(el('div',q?'Хайлтад тохирох нийтлэл алга.':archived?'Архивласан нийтлэл алга.':'Нийтэлсэн материал алга.','empty'));
  for(const p of filtered){
    const row=el('article',null,'row'),img=el('img'),copy=el('div'),controls=el('div',null,'row-controls');
    img.src=p.img;img.alt='';img.loading='lazy';copy.append(el('span',p.group,'meta'),el('h3',p.title));
    controls.append(button('Засах',()=>openEditor(p),'pencil'),button(archived?'Сэргээх':'Архивлах',async e=>{
      if(archived){await setArchive(p,false,e.currentTarget);return;}
      pending=p;$('confirmText').textContent='«'+p.title+'» нүүр хуудаснаас хасагдана. Архиваас сэргээх боломжтой.';
      $('confirm').showModal();$('keep').focus();
    },archived?'archive-restore':'archive'));
    row.append(img,copy,el('div',p.price==null?'Үнэ лавлах':p.price.toLocaleString('mn-MN')+' ₮','money'),controls);list.append(row);
  }
}
async function setArchive(p,value,b){
  if(b.disabled)return;
  b.disabled=true;
  try{
    let current=p, result=null;
    for(let attempt=0;attempt<2;attempt++){
      try{result=await api('archive',{id:current.id,rev:current.rev,archived:value});break;}
      catch(err){
        if(err.status!==409||attempt!==0)throw err;
        await loadPosts();
        current=posts.find(item=>item.id===p.id);
        if(!current)throw Error('Нийтлэл олдсонгүй. Жагсаалтыг шинэчлэн шалгана уу.');
        if(current.archived===value){result={post:current};break;}
      }
    }
    postsVersion++;
    posts=posts.map(item=>item.id===p.id?result.post:item);
    showPosts();
    notice(value?'Нийтлэлийг архивлалаа.':'Нийтлэлийг нүүр хуудсанд сэргээж нийтэллээ.');
  }catch(err){
    notice(err.message);
    await loadPosts().catch(()=>{});
  }finally{
    b.disabled=false;
    if($('confirm').open)$('confirm').close();
    pending=null;
  }
}
$('confirmArchive').onclick=e=>setArchive(pending,true,e.currentTarget);$('keep').onclick=()=>$('confirm').close();
$('refreshPosts').onclick=()=>loadPosts().then(()=>notice('Жагсаалтыг шинэчиллээ.')).catch(e=>notice(e.message));
$('live').onclick=()=>{archived=false;showPosts();};$('archive').onclick=()=>{archived=true;showPosts();};$('search').oninput=showPosts;
function releasePreview(){if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl='';}
function closeEditor(){if(!$('save').disabled)$('editor').close();}
$('editor').onclose=releasePreview;$('editor').oncancel=e=>{if($('save').disabled)e.preventDefault();};
$('cancel').onclick=closeEditor;$('back').onclick=closeEditor;
function openEditor(p) {
  clearConflicts();editing=p||{id:crypto.randomUUID(),rev:0};const f=$('postForm');f.reset();releasePreview();
  $('editorTitle').textContent=p?'Нийтлэл засах':'Шинэ нийтлэл';$('save').textContent=p?'Хадгалах':'Нийтлэх';$('file').required=!p;
  for(const k of ['title','description','body','price','cat'])if(p)f.elements[k].value=p[k]??'';
  $('imageSize').textContent='';$('preview').hidden=!p;if(p)$('preview').src=p.img;else $('preview').removeAttribute('src');
  $('editError').textContent='';$('editor').showModal();f.elements.title.focus();
}
$('newPost').onclick=()=>openEditor(null);
const preview = $('preview');
preview.onload = () => {
  $('imageSize').textContent = preview.naturalWidth + ' × ' + preview.naturalHeight + ' пиксел';
};
preview.onerror = () => {
  $('imageSize').textContent = '';
  if (previewUrl) $('editError').textContent = 'Зургийг уншиж чадсангүй. JPG, PNG эсвэл WebP зураг сонгоно уу.';
};
$('file').onchange = () => {
  releasePreview();
  const input = $('file'), file = input.files[0];
  $('editError').textContent = '';
  $('imageSize').textContent = '';
  if (file) {
    const supported = file.type ? ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) : /\.(jpe?g|png|webp)$/i.test(file.name);
    if (supported) previewUrl = URL.createObjectURL(file);
    else {
      input.value = '';
      $('editError').textContent = 'JPG, PNG эсвэл WebP зураг сонгоно уу.';
    }
  }
  const src = previewUrl || editing?.img;
  preview.hidden = !src;
  if (src) preview.src = src;
  else preview.removeAttribute('src');
};
function encodeCanvas(canvas, quality) {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob);
    else reject(Error('Зургийг боловсруулах боломжгүй байна.'));
  }, 'image/webp', quality));
}
function readImageData(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(Error('Зургийг уншиж чадсангүй.'));
    reader.readAsDataURL(blob);
  });
}
async function compress(file) {
  const url = URL.createObjectURL(file);
  const image = new Image(), canvas = document.createElement('canvas');
  try {
    image.src = url;
    try { await image.decode(); }
    catch { throw Error('Зургийг уншиж чадсангүй. JPG, PNG эсвэл WebP зураг сонгоно уу.'); }
    const longest = Math.max(image.naturalWidth, image.naturalHeight);
    let edge = Math.min(4096, longest);
    // Leave space for base64 and the post fields in the JSON request.
    const byteBudget = 2700000;
    while (edge >= 1) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * edge / longest));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * edge / longest));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.88, 0.7]) {
        const blob = await encodeCanvas(canvas, quality);
        if (blob.size <= byteBudget) return await readImageData(blob);
        if (blob.type === 'image/png') break;
      }
      edge = Math.floor(edge * 0.75);
    }
    throw Error('Зургийг боловсруулах боломжгүй байна.');
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = canvas.height = 0;
  }
}
const editFields = {title:'Гарчиг', description:'Товч тайлбар', body:'Үндсэн текст', price:'Үнэ', cat:'Ангилал'};
function clearConflicts() {
  $('editConflicts').replaceChildren();
  $('editConflicts').hidden=true;
}
function useCurrentImage(post) {
  releasePreview();
  $('file').value='';
  $('file').required=false;
  preview.src=post.img;
  preview.hidden=false;
}
function reviewConflict(current) {
  const panel=$('editConflicts'), form=$('postForm');
  clearConflicts();
  function choose(field, remote) {
    const label=el('label', field==='img'?'Нийтлэлийн зураг':editFields[field]);
    if (field==='img') {
      const img=el('img');img.src=remote;img.alt='Серверт хадгалагдсан зураг';label.append(img);
    } else {
      const value=field==='cat'?Array.from(form.elements.cat.options).find(o=>o.value===remote)?.text:remote;
      label.append(el('span','Серверт хадгалагдсан утга · '+(value||'Хоосон')));
    }
    const select=el('select');
    for (const [key,caption] of [['','Хувилбараа сонгоно уу'],['mine','Миний засварыг ашиглах'],['server','Серверт хадгалагдсан хувилбарыг ашиглах']]) {
      const option=el('option',caption);option.value=key;select.append(option);
    }
    select.required=true;
    select.onchange=()=>{
      if(select.value==='server'){
        if(field==='img')useCurrentImage(current);
        else form.elements[field].value=remote;
      }
      if(select.value){label.remove();if(!panel.childElementCount)panel.hidden=true;}
    };
    label.append(select);panel.append(label);panel.hidden=false;
  }
  for(const key of Object.keys(editFields)){
    const field=form.elements[key], old=String(editing[key]??''), latest=String(current[key]??'');
    if(field.value===old)field.value=latest;
    else if(latest!==old && field.value!==latest)choose(key,latest);
  }
  if(current.img!==editing.img){
    if($('file').files.length)choose('img',current.img);
    else useCurrentImage(current);
  }
  editing=current;
  $('editError').textContent=panel.hidden?'Сүүлийн өөрчлөлтийг нэгтгэлээ. Мэдээллээ шалгаад дахин хадгална уу.':'Ижил талбарыг хоёр цонхонд зассан байна. Хэрэглэх хувилбараа сонгоод хадгална уу.';
}
$('postForm').onsubmit=async e=>{
  e.preventDefault();const f=e.currentTarget,b=$('save');if(b.disabled)return;
  b.disabled=true;$('editError').textContent='Хадгалж байна…';
  try{
    const file=$('file').files[0];
    const values=Object.fromEntries(new FormData(f));
    const {post}=await api('save',{...values,price:values.price===''?null:Number(values.price),image:file?await compress(file):null,id:editing.id,rev:editing.rev});
    postsVersion++;posts=posts.some(x=>x.id===post.id)?posts.map(x=>x.id===post.id?post:x):[post,...posts];archived=post.archived;$('search').value='';
    $('editor').close();showPosts();notice(post.archived?'Архивласан нийтлэлийн өөрчлөлтийг хадгаллаа.':'Нийтлэлийг нүүр хуудсанд хадгаллаа.');
  }catch(err){
    $('editError').textContent=err.message;
    if(err.status===409){
      try {
        await loadPosts();
        const current=posts.find(p=>p.id===editing?.id);
        if(current && $('editor').open)reviewConflict(current);
      } catch(refreshError){$('editError').textContent=refreshError.message;}
    }
  }
  finally{b.disabled=false;}
};
function inquiry(r){
  const item=el('details',null,'inquiry'),summary=el('summary'),label=el('div'),badge=el('span',statusNames[r.status],'badge '+r.status);
  label.append(el('h3',r.name),el('span',when.format(new Date(r.created))+' · '+r.service,'meta'));summary.append(label,badge);item.append(summary);
  const dl=el('dl');
  for(const [k,v] of [['Утас',r.phone],['Хэрэгтэй хугацаа',r.timing],['Сонгосон бараа',r.items],['Тайлбар',r.details]])if(v){
    const dd=el('dd',v);if(k==='Утас'){const a=el('a',v);a.href='tel:'+v.replace(/[^+0-9]/g,'');dd.replaceChildren(a);}
    dl.append(el('dt',k),dd);
  }
  const field=el('label','Хүсэлтийн төлөв'),select=el('select');
  for(const [value,text] of Object.entries(statusNames)){const o=el('option',text);o.value=value;select.append(o);}
  select.value=r.status;select.onchange=async()=>{
    select.disabled=true;
    try{const {row}=await api('status',{id:r.id,status:select.value,rev:r.rev});r=row;badge.textContent=statusNames[r.status];badge.className='badge '+r.status;notice('Хүсэлтийн төлөв хадгалагдлаа.');}
    catch(err){select.value=r.status;if(err.status===409)await loadInbox();notice(err.message);}
    finally{select.disabled=false;}
  };
  field.append(select);item.append(dl,field);return item;
}
async function loadInbox(append=false){
  const version=++inboxVersion,box=$('inbox');$('more').disabled=true;
  if(!append){cursor=null;box.replaceChildren(el('p','Уншиж байна…','meta'));$('more').hidden=true;}
  try{
    const data=await api('inquiries',null,{date:$('date').value,...(append&&cursor?{cursor}:{})});
    if(version!==inboxVersion)return;
    if(!append)box.replaceChildren();
    if(!data.rows.length && !box.children.length)box.append(el('div',$('date').value?'Энэ өдөр хүсэлт ирээгүй байна.':'Одоогоор хүсэлт ирээгүй байна.','empty'));
    data.rows.forEach(r=>box.append(inquiry(r)));cursor=data.cursor;$('more').hidden=!cursor;
  }catch(err){if(version===inboxVersion){if(!append)box.replaceChildren();notice(err.message);}}
  finally{if(version===inboxVersion)$('more').disabled=false;}
}
$('date').onchange=()=>loadInbox();$('allDates').onclick=()=>{$('date').value='';loadInbox();};$('refresh').onclick=()=>loadInbox();$('more').onclick=()=>loadInbox(true);
api('posts').then(enter).catch(e=>{if(e.status!==401)$('loginError').textContent=e.message;});
