'use strict';
const SGUT_CYCLE = (() => {
 const names={once:'單次指定日期',weekly:'每週',fortnight:'每兩週',monthly:'每月',quarterly:'每三個月',semiannual:'每半年',annual:'每年',lunar:'農曆初二、十六'};
 const steps={monthly:1,quarterly:3,semiannual:6,annual:12};
 const zone='Asia/Taipei';
 const lunar=new Intl.DateTimeFormat('zh-TW-u-ca-chinese',{month:'numeric',day:'numeric',timeZone:zone});
 const localDate=new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:zone});
 const localTime=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:zone});
 const date=d=>localDate.format(d);
 const time=d=>localTime.format(d);
 const parse=s=>new Date(s+'T04:00:00Z');
 const valid=s=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(+parse(s))&&parse(s).toISOString().slice(0,10)===s;
 const add=(s,n)=>new Date(+parse(s)+n*86400000).toISOString().slice(0,10);
 const diff=(a,b)=>Math.round((+parse(a)-+parse(b))/86400000);
 function monthAdd(s,n){
  const [y,m,d]=s.split('-').map(Number);
  const target=new Date(Date.UTC(y,m-1+n,1));
  target.setUTCDate(Math.min(d,new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate()));
  return target.toISOString().slice(0,10);
 }
 function next(kind,anchor,from,includeLeap=false){
  if(!valid(anchor)||!valid(from)||!Object.hasOwn(names,kind))return '';
  if(from<anchor)from=anchor;
  if(kind==='once')return from===anchor?anchor:'';
  if(kind==='weekly'||kind==='fortnight'){const s=kind==='weekly'?7:14;return add(anchor,Math.ceil(diff(from,anchor)/s)*s);}
  if(kind==='lunar'){
   for(let i=0;i<65;i++){const k=add(from,i);const f=Object.fromEntries(lunar.formatToParts(parse(k)).map(p=>[p.type,p.value]));
    if((includeLeap||!/[閏闰]|bis/i.test(f.month))&&['2','16'].includes(f.day))return k;}
   return '';
  }
  const [y,m]=anchor.split('-').map(Number),[fy,fm]=from.split('-').map(Number),s=steps[kind];
  let cycle=Math.max(0,Math.floor(((fy-y)*12+fm-m)/s));
  const guess=monthAdd(anchor,cycle*s);
  return guess>=from?guess:monthAdd(anchor,(cycle+1)*s);
 }
 function afterComplete(kind,completed){
  if(!valid(completed))return '';
  if(kind==='weekly'||kind==='fortnight')return add(completed,kind==='weekly'?7:14);
  return steps[kind]?monthAdd(completed,steps[kind]):'';
 }
 return {names,date,time,valid,add,next,afterComplete};
})();
