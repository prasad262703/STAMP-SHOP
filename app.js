'use strict';
(function(){
const TABS=[['home','होम'],['stock','साठा'],['orders','ऑर्डर'],['customers','ग्राहक'],['settings','सेटिंग']];
const STEPS=['नवीन','डिझाईन','प्रूफ मंजूर','तयार','दिलं'];
const TYPES=['सेल्फ-इंक','लाकडी स्टँप','गोल स्टँप','तारीख स्टँप','इतर'];
const S={tab:'home',items:[],orders:[],shop:{},ready:{items:false,orders:false,shop:false},error:'',filter:'open',q:''};
let db=null;
const downloads={async save({filename,data}){
  const url=URL.createObjectURL(new Blob([data],{type:filename.endsWith('.csv')?'text/csv':filename.endsWith('.json')?'application/json':'text/html'}));
  const a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}};
const $=id=>document.getElementById(id);

function h(tag,attrs,...kids){
  const e=document.createElement(tag);
  for(const k in attrs||{}){const v=attrs[k];if(v===undefined||v===null||v===false)continue;
    if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(k==='class')e.className=v;else if(k==='value')e.value=v;else e.setAttribute(k,v===true?'':v);}
  for(const c of kids.flat()){if(c===null||c===undefined||c===false)continue;e.append(c instanceof Node?c:String(c));}
  return e;
}
const btn=(text,fn,cls,extra)=>h('button',Object.assign({type:'button',class:cls,onclick:fn},extra),text);
const round=n=>Math.round(n*100)/100;
const money=n=>'₹'+round(Number(n)||0).toLocaleString('en-IN');
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const dmy=s=>s?String(s).split('-').reverse().join('/'):'—';
const due=o=>round((Number(o.total)||0)-(Number(o.paid)||0));
const isLow=i=>Number(i.min)>0&&Number(i.qty)<=Number(i.min);
const isOpen=o=>Number(o.status)<4;

let toastTimer;
function toast(msg){const t=$('toast');const d=$('dlg');(d.open?d:document.body).append(t);t.textContent=msg;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{t.hidden=true;},3500);}
function errText(e){return e&&e.code==='missing'?'ही नोंद आता यादीत नाही.':'सेव्ह झालं नाही. उपकरणावरची जागा तपासून पुन्हा प्रयत्न करा.';}
async function write(fn,ok){try{await fn();if(ok)toast(ok);return true;}catch(e){toast(errText(e));return false;}}

function openDialog(title,...body){
  const d=$('dlg');document.body.append($('toast'));
  d.replaceChildren(h('div',{class:'line'},h('h2',null,title),btn('बंद करा',()=>d.close())),...body);
  if(!d.open)d.showModal();d.scrollTop=0;
}
$('dlg').addEventListener('close',()=>document.body.append($('toast')));
/* दोन वेळा दाबल्यावरच काढणे */
function removeBtn(fn){let armed=false;const b=btn('काढून टाका',async()=>{if(!armed){armed=true;b.textContent='नक्की? पुन्हा दाबा';return;}b.disabled=true;await fn();b.disabled=false;},'danger');return b;}
function field(label,id,attrs){const tag=attrs.tag||'input';delete attrs.tag;const i=h(tag,Object.assign({id:id,name:id},attrs));return [h('label',{for:id},label,i),i];}
function formEl(fields,submitText,onSubmit,extra){
  const msg=h('div',{class:'warn',role:'alert'});
  const save=h('button',{type:'submit',class:'primary'},submitText);
  const f=h('form',{novalidate:true},fields,msg,h('div',{class:'acts'},save,extra));
  f.addEventListener('submit',async ev=>{ev.preventDefault();if(save.disabled)return;msg.textContent='';save.disabled=true;const err=await onSubmit();if(err)msg.textContent=err;save.disabled=false;});
  return f;
}

/* साठा */
function itemForm(it){
  const [a,name]=field('मालाचं नाव','i-name',{value:it?it.name:'',maxlength:80});
  const [b,unit]=field('एकक (नग, बाटली, शीट…)','i-unit',{value:it?it.unit:'नग',maxlength:20});
  const [c,qty]=field('सध्याचा साठा','i-qty',{type:'number',min:0,step:'any',inputmode:'decimal',value:it?it.qty:''});
  const [d,min]=field('किमान साठा (यापेक्षा कमी झाल्यास सूचना)','i-min',{type:'number',min:0,step:'any',inputmode:'decimal',value:it?it.min:''});
  openDialog(it?'माल बदला':'नवीन माल',formEl([a,b,c,d],'माल सेव्ह करा',async()=>{
    const q=Number(qty.value||0),m=Number(min.value||0);
    if(!name.value.trim())return 'मालाचं नाव लिहा.';
    if(!(q>=0)||!(m>=0))return 'साठा ० किंवा त्यापेक्षा जास्त असावा.';
    const data={name:name.value.trim(),unit:unit.value.trim()||'नग',qty:q,min:m};
    const ref=it?db.collection('items').doc(it.id):db.collection('items').doc();
    if(await write(()=>ref.set(data),'माल सेव्ह झाला'))$('dlg').close();
  },it&&removeBtn(async()=>{if(await write(()=>db.collection('items').doc(it.id).delete(),'माल काढला'))$('dlg').close();})));
}
function adjust(id,delta){const it=S.items.find(x=>x.id===id);if(!it)return;return write(()=>db.collection('items').doc(id).update({qty:Math.max(0,round(Number(it.qty)+delta))}));}
function bulkForm(it){
  const [a,n]=field('किती ('+it.unit+')','b-qty',{type:'number',min:0,step:'any',inputmode:'decimal'});
  const [b,dir]=field('काय झालं?','b-dir',{tag:'select'});
  dir.append(h('option',{value:'1'},'माल आला (आवक)'),h('option',{value:'-1'},'माल वापरला (जावक)'));
  openDialog(it.name,h('div',{class:'mute'},'सध्या: '+it.qty+' '+it.unit),formEl([b,a],'साठा बदला',async()=>{
    const v=Number(n.value);if(!(v>0))return '० पेक्षा मोठी संख्या लिहा.';
    const cur=S.items.find(x=>x.id===it.id);if(!cur)return 'हा माल आता यादीत नाही.';
    if(Number(dir.value)<0&&v>Number(cur.qty))return 'शिल्लक साठ्यापेक्षा जास्त वापरता येणार नाही.';
    if(await adjust(it.id,v*Number(dir.value)))$('dlg').close();
  }));
}

/* ऑर्डर */
function orderForm(o){
  const [a,name]=field('ग्राहकाचं नाव','o-name',{value:o?o.customer:'',maxlength:80});
  const [b,phone]=field('मोबाईल नंबर (WhatsApp साठी)','o-phone',{type:'tel',inputmode:'numeric',value:o?o.phone:'',maxlength:15});
  const [c,type]=field('स्टँपचा प्रकार','o-type',{tag:'select'});
  TYPES.forEach(t=>type.append(h('option',{value:t},t)));if(o)type.value=o.type;
  const [d,size]=field('साईज','o-size',{value:o?o.size:'',maxlength:40});
  const [e,qty]=field('नग','o-qty',{type:'number',min:1,step:1,inputmode:'numeric',value:o?o.qty:1});
  const [f,text]=field('स्टँपवरचा मजकूर / सूचना','o-text',{tag:'textarea',rows:3,maxlength:1000});if(o)text.value=o.text||'';
  const [g,total]=field('एकूण रक्कम (₹)','o-total',{type:'number',min:0,step:'any',inputmode:'decimal',value:o?o.total:''});
  const [i,paid]=field('आत्तापर्यंत जमा (₹)','o-paid',{type:'number',min:0,step:'any',inputmode:'decimal',value:o?o.paid:''});
  const [j,date]=field('डिलिव्हरी तारीख','o-date',{type:'date',value:o?o.due:today()});
  const [k,status]=field('स्थिती','o-status',{tag:'select'});
  STEPS.forEach((t,n)=>status.append(h('option',{value:n},t)));status.value=o?o.status:0;
  openDialog(o?'ऑर्डर #'+o.no:'नवीन ऑर्डर',formEl([a,b,c,h('div',{class:'two'},d,e),f,h('div',{class:'two'},g,i),j,k],'ऑर्डर सेव्ह करा',async()=>{
    const t=Number(total.value),p=Number(paid.value||0),n=Number(qty.value),ph=phone.value.replace(/\D/g,'');
    if(!name.value.trim())return 'ग्राहकाचं नाव लिहा.';
    if(phone.value.trim()&&ph.length<10)return 'मोबाईल नंबर किमान १० अंकी असावा.';
    if(!Number.isInteger(n)||n<1)return 'नग १ किंवा जास्त असावेत.';
    if(!(t>0))return 'एकूण रक्कम लिहा.';
    if(!(p>=0)||p>t)return 'जमा रक्कम ० ते एकूण रकमेच्या दरम्यान हवी.';
    if(!date.value)return 'डिलिव्हरी तारीख निवडा.';
    const data={no:o?o.no:S.orders.reduce((m,x)=>Math.max(m,Number(x.no)||0),0)+1,created:o?o.created:today(),customer:name.value.trim(),phone:ph,type:type.value,size:size.value.trim(),qty:n,text:text.value.trim(),total:round(t),paid:round(p),due:date.value,status:Number(status.value)};
    const ref=o?db.collection('orders').doc(o.id):db.collection('orders').doc();
    if(await write(()=>ref.set(data),'ऑर्डर सेव्ह झाली'))$('dlg').close();
  },o&&removeBtn(async()=>{if(await write(()=>db.collection('orders').doc(o.id).delete(),'ऑर्डर काढली'))$('dlg').close();})));
}
/* डेटाबेसमध्ये डिलिव्हरी तारीख "due" या नावाने आहे; बाकी रक्कम due() ने काढली जाते */
function payForm(o){
  const [a,amt]=field('आत्ता किती मिळाले? (₹)','p-amt',{type:'number',min:0,step:'any',inputmode:'decimal',value:due(o)});
  openDialog('पैसे जमा · #'+o.no,h('div',{class:'mute'},o.customer+' · बाकी '+money(due(o))),formEl([a],'जमा नोंदवा',async()=>{
    const cur=S.orders.find(x=>x.id===o.id);if(!cur)return 'ही ऑर्डर आता यादीत नाही.';
    const v=round(Number(amt.value));if(!(v>0)||v>due(cur))return 'रक्कम ० पेक्षा जास्त आणि बाकीपेक्षा जास्त नसावी.';
    if(await write(()=>db.collection('orders').doc(o.id).update({paid:round(Number(cur.paid)+v)}),'जमा नोंदवली'))$('dlg').close();
  }));
}
function message(o){
  const shop=S.shop.name||'आमचं दुकान';
  return 'नमस्कार '+o.customer+',\nतुमची ऑर्डर #'+o.no+' ('+o.type+', '+o.qty+' नग)\nस्थिती: '+STEPS[o.status]+(isOpen(o)?'\nडिलिव्हरी: '+dmy(o.due):'')+'\nएकूण: '+money(o.total)+' | बाकी: '+money(due(o))+'\n— '+shop;
}
async function copy(text,area){try{await navigator.clipboard.writeText(text);toast('कॉपी झालं');}catch(e){area.focus();area.select();toast('मजकूर निवडला आहे, कॉपी करा');}}
function messageDialog(o){
  const area=h('textarea',{id:'m-text',rows:8,'aria-label':'ग्राहकासाठी संदेश'});area.value=message(o);
  let ph=String(o.phone||'');if(ph.length===10)ph='91'+ph;
  const link=ph?h('a',{class:'btn',target:'_blank',rel:'noopener',href:'https://wa.me/'+encodeURIComponent(ph)+'?text='+encodeURIComponent(area.value)},'WhatsApp उघडा'):null;
  if(link)area.addEventListener('input',()=>{link.href='https://wa.me/'+encodeURIComponent(ph)+'?text='+encodeURIComponent(area.value);});
  openDialog('ग्राहकाला संदेश',area,h('div',{class:'acts'},btn('संदेश कॉपी करा',()=>copy(area.value,area),'primary'),link),h('div',{class:'mute'},ph?'WhatsApp उघडल्यावर पाठवण्याचं बटण तुम्हीच दाबा.':'या ऑर्डरमध्ये मोबाईल नंबर नाही.'));
}
function billRows(o){
  const rows=[['तपशील',o.type+(o.size?' ('+o.size+')':'')],['नग',String(o.qty)]];
  const rate=Number(S.shop.rate)||0;
  if(S.shop.gstin&&rate>0){const base=round(Number(o.total)/(1+rate/100));const tax=round(Number(o.total)-base);const c=round(tax/2);
    rows.push(['करपात्र रक्कम',money(base)],['CGST '+rate/2+'%',money(c)],['SGST '+rate/2+'%',money(round(tax-c))]);}
  rows.push(['एकूण',money(o.total)],['जमा',money(o.paid)],['बाकी',money(due(o))]);return rows;
}
function billNode(o){
  const s=S.shop;
  return h('div',{class:'bill'},h('h2',null,s.name||'दुकानाचं नाव सेटिंगमध्ये भरा'),s.address&&h('div',null,s.address),s.phone&&h('div',null,'फोन: '+s.phone),s.gstin&&h('div',null,'GSTIN: '+s.gstin),
    h('p',null,'बिल क्र. '+o.no+' · तारीख '+dmy(o.created),h('br'),'ग्राहक: '+o.customer+(o.phone?' ('+o.phone+')':'')),
    h('table',null,h('tbody',null,billRows(o).map(r=>h('tr',null,h('td',null,r[0]),h('td',null,r[1]))))));
}
async function save(filename,data){
  try{await downloads.save({filename:filename,data:data});}catch(e){if(!e||e.code!=='declined')toast('फाईल सेव्ह झाली नाही. थोड्या वेळाने पुन्हा प्रयत्न करा.');}
}
function billDialog(o){
  const node=billNode(o);
  openDialog('बिल',node,btn('प्रिंट करा',()=>{$('printArea').replaceChildren(node.cloneNode(true));window.print();},'primary'),downloads?btn('बिल डाउनलोड करा',()=>save('bill-'+o.no+'.html','<!doctype html><html lang="mr"><meta charset="utf-8"><title>Bill '+Number(o.no)+'</title><style>body{font-family:sans-serif;max-width:480px;margin:24px auto;padding:0 16px}table{width:100%;border-collapse:collapse}td{padding:6px 0;border-bottom:1px solid #ccc}td+td{text-align:right}</style>'+node.innerHTML+'</html>'),'primary'):h('div',{class:'mute'},'इथे डाउनलोड उपलब्ध नाही.'));
}
function orderCard(o){
  const late=isOpen(o)&&o.due<today();
  return h('div',{class:'row'},
    h('div',{class:'line'},h('div',null,h('b',null,'#'+o.no+' '+o.customer)),h('span',{class:'badge'},STEPS[o.status])),
    h('div',{class:'mute'},o.type+(o.size?' · '+o.size:'')+' · '+o.qty+' नग'),
    o.text&&h('div',{class:'mute'},o.text),
    h('div',{class:late?'warn':''},'डिलिव्हरी: '+dmy(o.due)+(late?' (उशीर)':'')),
    h('div',null,'एकूण '+money(o.total)+' · ',h('span',{class:due(o)>0?'warn':''},'बाकी '+money(due(o)))),
    h('div',{class:'acts'},
      isOpen(o)&&btn('पुढे: '+STEPS[Number(o.status)+1],async ev=>{const b=ev.currentTarget;b.disabled=true;if(!await write(()=>db.collection('orders').doc(o.id).update({status:Number(o.status)+1})))b.disabled=false;},'primary'),
      due(o)>0&&btn('पैसे जमा',()=>payForm(o)),btn('संदेश',()=>messageDialog(o)),btn('बिल',()=>billDialog(o)),btn('बदला',()=>orderForm(o))));
}

/* विभाग */
const empty=t=>h('div',{class:'empty'},t);
const stat=(v,l,w)=>h('div',{class:'stat'},h('b',{class:w?'warn':''},v),h('span',{class:'mute'},l));
const vHome=()=>{
  const open=S.orders.filter(isOpen).sort((a,b)=>String(a.due).localeCompare(String(b.due)));
  const low=S.items.filter(isLow);const month=today().slice(0,7);
  return [h('h1',null,S.shop.name||'आजचा आढावा'),
    updateBanner(),
    backupPending()?h('div',{class:'banner line'},h('div',null,'काही बदलांचा Drive वर बॅकअप बाकी आहे.'),info.meta.clientId?btn('बॅकअप घ्या',backupNow,'primary'):btn('बॅकअप सेटिंग',()=>go('settings'))):null,
    !S.items.length&&!S.orders.length?h('div',{class:'row'},h('b',null,'आधीची माहिती आहे का?'),filePicker(),btn('Drive बॅकअपसाठी सेटिंग उघडा',()=>go('settings'))):null,
    h('div',{class:'stats'},stat(open.length,'चालू ऑर्डर'),stat(low.length,'कमी साठा',low.length),stat(money(S.orders.reduce((s,o)=>s+due(o),0)),'येणे बाकी'),stat(money(S.orders.filter(o=>String(o.created).startsWith(month)).reduce((s,o)=>s+Number(o.total),0)),'या महिन्याच्या ऑर्डर')),
    btn('+ नवीन ऑर्डर',()=>orderForm(),'primary'),
    h('h2',null,'पुढच्या डिलिव्हरी'),open.length?open.slice(0,5).map(orderCard):empty('चालू ऑर्डर नाही. "+ नवीन ऑर्डर" दाबून पहिली नोंद करा.'),
    h('h2',null,'कमी साठा'),low.length?low.map(i=>h('div',{class:'banner'},i.name+': '+i.qty+' '+i.unit+' (किमान '+i.min+')')):empty('कमी साठ्याची सूचना नाही. प्रत्येक मालाचा "किमान साठा" भरल्यावर इथे सूचना दिसेल.')];
};
const vStock=()=>[h('div',{class:'line'},h('h1',null,'साठा'),btn('+ नवीन माल',()=>itemForm(),'primary')),
  S.items.length?S.items.slice().sort((a,b)=>a.name.localeCompare(b.name,'mr')).map(i=>h('div',{class:'row'},
    h('div',{class:'line'},h('div',null,h('b',null,i.name),h('div',{class:isLow(i)?'warn':'mute'},isLow(i)?'कमी साठा (किमान '+i.min+' '+i.unit+')':i.unit)),
      h('div',{class:'acts'},btn('−',()=>adjust(i.id,-1),'sq',{'aria-label':i.name+' एक कमी'}),h('span',{class:'qty'},i.qty),btn('+',()=>adjust(i.id,1),'sq primary',{'aria-label':i.name+' एक वाढवा'}))),
    h('div',{class:'acts'},btn('आवक / जावक',()=>bulkForm(i)),btn('बदला',()=>itemForm(i))))):empty('मालाची यादी रिकामी आहे. "+ नवीन माल" दाबून माल जोडा.')];
function orderList(){
  const q=S.q.trim().toLowerCase();
  const list=S.orders.filter(o=>S.filter==='all'||(S.filter==='open'?isOpen(o):S.filter==='done'?!isOpen(o):due(o)>0)).filter(o=>!q||(o.customer+' '+o.phone+' #'+o.no).toLowerCase().includes(q));
  return list.length?list.map(orderCard):[empty(S.orders.length?'या निवडीत ऑर्डर नाही.':'अजून ऑर्डर नाही. "+ नवीन ऑर्डर" दाबा.')];
}
const vOrders=()=>{
  const box=h('div',{style:'display:flex;flex-direction:column;gap:14px'},orderList());
  return [h('div',{class:'line'},h('h1',null,'ऑर्डर'),btn('+ नवीन ऑर्डर',()=>orderForm(),'primary')),
    h('input',{id:'search',type:'search',placeholder:'नाव, मोबाईल किंवा #क्रमांक शोधा','aria-label':'ऑर्डर शोधा',value:S.q,oninput:e=>{S.q=e.target.value;box.replaceChildren(...orderList());}}),
    h('div',{class:'acts'},[['open','चालू'],['due','बाकी'],['done','दिलेल्या'],['all','सर्व']].map(f=>btn(f[1],()=>{S.filter=f[0];render();},S.filter===f[0]?'primary':'',{'aria-pressed':String(S.filter===f[0])}))),box];
};
const vCustomers=()=>{
  const map=new Map();
  S.orders.forEach(o=>{const k=o.phone||o.customer.toLowerCase();const c=map.get(k)||{name:o.customer,phone:o.phone,n:0,total:0,due:0};c.n++;c.total+=Number(o.total);c.due+=due(o);map.set(k,c);});
  const list=[...map.values()].sort((a,b)=>b.due-a.due||a.name.localeCompare(b.name,'mr'));
  return [h('h1',null,'ग्राहक'),list.length?list.map(c=>h('div',{class:'row'},h('div',{class:'line'},h('div',null,h('b',null,c.name),h('div',{class:'mute'},c.phone||'नंबर नाही')),h('span',{class:c.due>0?'warn':'mute'},'बाकी '+money(c.due))),h('div',{class:'mute'},c.n+' ऑर्डर · एकूण '+money(c.total)),
    btn('ऑर्डर पहा',()=>{S.q=c.phone||c.name;S.filter='all';go('orders');}))):empty('ऑर्डर नोंदवल्यावर ग्राहक इथे आपोआप दिसतील.')];
};
function csv(rows){return '﻿'+rows.map(r=>r.map(v=>{let s=String(v===undefined||v===null?'':v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}).join(',')).join('\r\n');}
const vSettings=()=>{
  const s=S.shop;
  const [a,name]=field('दुकानाचं नाव','s-name',{value:s.name||'',maxlength:100});
  const [b,addr]=field('पत्ता','s-address',{value:s.address||'',maxlength:200});
  const [c,phone]=field('दुकानाचा फोन','s-phone',{type:'tel',value:s.phone||'',maxlength:20});
  const [d,gstin]=field('GSTIN (नसेल तर रिकामं ठेवा)','s-gstin',{value:s.gstin||'',maxlength:15});
  const [e,rate]=field('GST दर % (एकूण रकमेत GST धरलेला असतो)','s-rate',{type:'number',min:0,max:50,step:'any',value:s.rate||''});
  return [h('h1',null,'सेटिंग'),updateBanner(),formEl([a,b,c,d,e],'माहिती सेव्ह करा',async()=>{
      const g=gstin.value.trim().toUpperCase(),r=Number(rate.value||0);
      if(g&&g.length!==15)return 'GSTIN १५ अक्षरांचा असतो.';
      if(!(r>=0&&r<=50))return 'GST दर ० ते ५० दरम्यान लिहा.';
      dirty=false;await write(()=>db.doc('settings/shop').set({name:name.value.trim(),address:addr.value.trim(),phone:phone.value.trim(),gstin:g,rate:r}),'माहिती सेव्ह झाली');
    }),
    h('h2',null,'Excel साठी यादी'),
    downloads?h('div',{class:'acts'},
      btn('ऑर्डर डाउनलोड',()=>save('orders-'+today()+'.csv',csv([['क्रमांक','नोंद तारीख','ग्राहक','मोबाईल','प्रकार','साईज','नग','मजकूर','एकूण','जमा','बाकी','डिलिव्हरी','स्थिती']].concat(S.orders.map(o=>[o.no,dmy(o.created),o.customer,o.phone,o.type,o.size,o.qty,o.text,o.total,o.paid,due(o),dmy(o.due),STEPS[o.status]]))))),
      btn('साठा डाउनलोड',()=>save('stock-'+today()+'.csv',csv([['माल','एकक','साठा','किमान']].concat(S.items.map(i=>[i.name,i.unit,i.qty,i.min])))))):h('div',{class:'mute'},'इथे डाउनलोड उपलब्ध नाही.'),
    ...settingsExtra()];
};
const VIEWS={home:vHome,stock:vStock,orders:vOrders,customers:vCustomers,settings:vSettings};
function go(t){S.tab=t;render();window.scrollTo(0,0);}
let dirty=false;
function render(){
  $('nav').replaceChildren(...TABS.map(t=>btn(t[1],()=>{dirty=false;go(t[0]);},'',{'aria-current':S.tab===t[0]?'page':false})));
  const m=$('main');
  if(S.error){m.replaceChildren(h('div',{class:'banner'},S.error));return;}
  if(!(S.ready.items&&S.ready.orders&&S.ready.shop)){m.replaceChildren(h('h1',null,'स्टँप दुकान'),empty('तुमचा साठा आणि ऑर्डर आणत आहे…'));return;}
  const a=document.activeElement;const focus=a&&a.id==='search';
  m.replaceChildren(...[VIEWS[S.tab]()].flat(3).filter(Boolean));
  if(focus&&$('search'))$('search').focus();
}
/* सेटिंग भरत असताना इतर बदलांमुळे फॉर्म पुसला जाऊ नये */
$('main').addEventListener('input',e=>{if(S.tab==='settings'&&e.target.id.startsWith('s-'))dirty=true;});
function changed(){if(!(S.tab==='settings'&&dirty))render();}

/* बॅकअप, अपडेट आणि install */
let info={meta:{},hasUndo:false},version='',waiting=null,installPrompt=null,updateAsked=false,autoTimer=null,busy=false;

const DRIVE_ERRORS={no_client:'आधी Google Client ID भरून सेव्ह करा.',loading:'Google शी जोडणी तयार होत आहे. काही सेकंदांनी पुन्हा दाबा.',offline:'इंटरनेट जोडणी तपासा.',popup:'ब्राउझरने Google ची खिडकी अडवली. pop-up ला परवानगी द्या.',denied:'Google Drive ची परवानगी मिळाली नाही.',expired:'Google ची मुदत संपली. पुन्हा दाबा.',bad_backup:'ही या ॲपची योग्य बॅकअप फाईल नाही. माहिती बदललेली नाही.',empty:'अजून माहिती नाही, म्हणून बॅकअप घेतला नाही.'};
const driveError=e=>DRIVE_ERRORS[e&&e.code]||'हे काम पूर्ण झालं नाही. थोड्या वेळाने पुन्हा प्रयत्न करा.';
const backupPending=()=>(S.items.length||S.orders.length)&&(info.meta.changedAt||0)>(info.meta.backupAt||0);
const when=t=>t?new Date(t).toLocaleString('en-GB'):'अजून नाही';

async function deviceId(){
  if(!info.meta.device){const id=Array.from(crypto.getRandomValues(new Uint8Array(3)),x=>x.toString(16).padStart(2,'0')).join('');await LocalDB.setMeta({device:id});info.meta.device=id;}
  return info.meta.device;
}
async function uploadBackup(){
  const started=Date.now();
  const file=await LocalDB.exportData();
  if(!Object.keys(file.data.items).length&&!Object.keys(file.data.orders).length)throw Object.assign(new Error('empty'),{code:'empty'});
  await Drive.backup('stamp-shop-backup-'+today()+'-'+await deviceId()+'.json',JSON.stringify(file));
  await LocalDB.setMeta({backupAt:started});
}
/* क्लिकवर: आधी Google जोडणी, मग काम */
async function withDrive(work,button){
  if(busy)return;busy=true;if(button)button.disabled=true;
  try{await Drive.connect(info.meta.clientId);await work();}catch(e){toast(driveError(e));}
  busy=false;if(button)button.disabled=false;
}
const backupNow=ev=>withDrive(async()=>{await uploadBackup();toast('Google Drive वर बॅकअप झाला');},ev.currentTarget);
function autoBackup(){
  clearTimeout(autoTimer);
  if(!Drive.connected()||!backupPending())return;
  autoTimer=setTimeout(async()=>{if(busy||!Drive.connected())return;busy=true;try{await uploadBackup();}catch(e){/* होम वरची सूचना कायम राहील */}busy=false;},8000);
}

function confirmImport(file,label){
  let data;try{data=LocalDB.validate(file);}catch(e){toast(driveError(e));return;}
  const yes=btn('हो, या बॅकअपने माहिती बदला',async()=>{yes.disabled=true;try{await LocalDB.importData(file);$('dlg').close();toast('बॅकअपमधील माहिती आणली');}catch(e){toast(driveError(e));yes.disabled=false;}},'danger');
  openDialog('माहिती परत आणायची?',h('p',null,label),
    h('p',null,'बॅकअपमध्ये: '+Object.keys(data.items).length+' प्रकारचा माल, '+Object.keys(data.orders).length+' ऑर्डर'),
    h('p',null,'या उपकरणावर सध्या: '+S.items.length+' प्रकारचा माल, '+S.orders.length+' ऑर्डर'),
    h('div',{class:'banner'},'सध्याची माहिती बदलली जाईल. गरज पडल्यास सेटिंगमधून "शेवटचं रिस्टोअर रद्द करा" वापरता येईल.'),yes);
}
const driveRestore=ev=>withDrive(async()=>{
  const files=await Drive.list();
  openDialog('Drive वरील बॅकअप',...files.length?files.map(f=>btn(when(f.modifiedTime)+' · '+f.name,async()=>{try{confirmImport(await Drive.download(f.id),f.name);}catch(e){toast(driveError(e));}})):[empty('या ॲपने Drive वर घेतलेला बॅकअप सापडला नाही.')]);
},ev.currentTarget);
function filePicker(){
  const input=h('input',{id:'restore-file',type:'file',accept:'.json,application/json','aria-label':'बॅकअप फाईल निवडा'});
  input.addEventListener('change',async()=>{
    const f=input.files[0];if(!f)return;
    if(f.size>20*1024*1024){toast(DRIVE_ERRORS.bad_backup);return;}
    try{confirmImport(JSON.parse(await f.text()),f.name);}catch(e){toast(DRIVE_ERRORS.bad_backup);}
    input.value='';
  });
  return h('label',{for:'restore-file'},'बॅकअप फाईलमधून माहिती आणा',input);
}
const fileBackup=async()=>save('stamp-shop-backup-'+today()+'.json',JSON.stringify(await LocalDB.exportData()));

function applyUpdate(){updateAsked=true;if(waiting)waiting.postMessage('update');else location.reload();}
async function checkUpdate(ev){
  const b=ev.currentTarget;b.disabled=true;
  try{
    const reg=await navigator.serviceWorker.getRegistration();
    if(!reg)throw new Error('none');
    await reg.update();
    if(reg.waiting){waiting=reg.waiting;render();}else if(reg.installing)toast('नवीन आवृत्ती उतरत आहे…');else toast('तुमचं ॲप अद्ययावत आहे');
  }catch(e){toast('अपडेट तपासता आलं नाही. इंटरनेट तपासा.');}
  b.disabled=false;
}
const updateBanner=()=>waiting&&h('div',{class:'banner line'},h('div',null,'ॲपची नवीन आवृत्ती उपलब्ध आहे.'),btn('आत्ता अपडेट करा',applyUpdate,'primary'));

function settingsExtra(){
  const [a,client]=field('Google Client ID','s-client',{value:info.meta.clientId||'',placeholder:'….apps.googleusercontent.com',autocomplete:'off'});
  return [
    h('h2',null,'Google Drive बॅकअप'),
    h('div',{class:'mute'},'शेवटचा बॅकअप: '+when(info.meta.backupAt)),
    formEl([a],'Client ID सेव्ह करा',async()=>{
      const v=client.value.trim();
      if(v&&!v.endsWith('.apps.googleusercontent.com'))return 'Client ID चा शेवट .apps.googleusercontent.com असा असतो.';
      dirty=false;await LocalDB.setMeta({clientId:v});if(v)Drive.load().catch(()=>{});toast('Client ID सेव्ह झाला');
    }),
    h('div',{class:'acts'},btn('Drive वर बॅकअप घ्या',backupNow,'primary'),btn('Drive वरून परत आणा',driveRestore)),
    h('div',{class:'mute'},'Google शी जोडणी असताना (साधारण एक तास) बदल आपोआप Drive वर जातात. त्यानंतर बटण पुन्हा दाबा.'),
    h('h2',null,'फाईल बॅकअप'),
    h('div',{class:'acts'},btn('बॅकअप फाईल डाउनलोड करा',fileBackup)),filePicker(),
    info.hasUndo&&h('div',{class:'acts'},btn('शेवटचं रिस्टोअर रद्द करा',async()=>{await LocalDB.undoImport();toast('आधीची माहिती परत आणली');})),
    h('h2',null,'ॲप'),
    h('div',{class:'mute'},'आवृत्ती: '+(version||'—')),
    h('div',{class:'acts'},'serviceWorker' in navigator&&btn('अपडेट तपासा',checkUpdate),
      installPrompt&&btn('हे ॲप install करा',async()=>{const p=installPrompt;installPrompt=null;p.prompt();await p.userChoice;render();},'primary'))
  ];
}

window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;changed();});

async function startUpdates(){
  if(!('serviceWorker' in navigator))return;
  const had=!!navigator.serviceWorker.controller;
  const askVersion=()=>{const c=navigator.serviceWorker.controller;if(!c)return;const ch=new MessageChannel();ch.port1.onmessage=e=>{version=e.data;changed();};c.postMessage('version',[ch.port2]);};
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(updateAsked){location.reload();return;}if(had){waiting=null;toast('ॲप अपडेट झालं. बंद करून पुन्हा उघडा.');}askVersion();});
  try{
    const reg=await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});
    const found=w=>{if(w&&navigator.serviceWorker.controller){waiting=w;changed();}};
    found(reg.waiting);
    reg.addEventListener('updatefound',()=>{const w=reg.installing;w.addEventListener('statechange',()=>{if(w.state==='installed')found(w);});});
    const check=()=>reg.update().catch(()=>{});
    setInterval(check,3600000);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
    askVersion();
  }catch(e){/* ऑफलाईन सोय नसली तरी ॲप चालेल */}
}

async function start(){
  render();
  db=LocalDB;
  const fail=()=>{S.error='या ब्राउझरमध्ये माहिती साठवता येत नाही. Private/Incognito खिडकी बंद करून पुन्हा उघडा.';render();};
  try{info=await LocalDB.info();}catch(e){fail();return;}
  const list=s=>s.docs.map(d=>Object.assign({},d.data(),{id:d.id}));
  db.collection('items').onSnapshot(s=>{S.items=list(s);S.ready.items=true;changed();},fail);
  db.collection('orders').orderBy('no','desc').onSnapshot(s=>{S.orders=list(s);S.ready.orders=true;changed();},fail);
  db.doc('settings/shop').onSnapshot(s=>{S.shop=s.exists?s.data():{};S.ready.shop=true;changed();},fail);
  LocalDB.watch(async()=>{info=await LocalDB.info();changed();autoBackup();},fail);
  if(info.meta.clientId)Drive.load().catch(()=>{});
  if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});
  startUpdates();
}
start();
})();
