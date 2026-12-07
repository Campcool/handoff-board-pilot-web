'use strict';
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
// Leave all traffic to the network. No records or passwords are cached.
const flowProof=/^[a-f0-9]{64}$/;
function matchesFlowApp(client,scope){
 const url=new URL(client.url);
 return url.origin===scope.origin&&(url.pathname===scope.pathname||url.pathname===scope.pathname+'index.html');
}
self.addEventListener('push',event=>{
 let data={};try{data=event.data.json();}catch{}
 const verify=data.kind==='verify',url=new URL(self.registration.scope);
 if(/^GA-\d{1,10}$/.test(data.id||''))url.searchParams.set('ticket',data.id);
 event.waitUntil(Promise.all([
  (async()=>{
   await self.registration.showNotification('交辦通',{body:verify?'請點擊此通知，回到交辦通完成裝置驗證。':'有一則新通知，請開啟交辦通查看。',tag:verify?'flow-device-verify':undefined,data:{url:url.href,...verify&&{proof:data.proof},...data.kind==='test'&&{receipt:data.receipt}}});
   if(verify&&flowProof.test(data.proof||'')){
    const clients=await self.clients.matchAll({type:'window'});
    for(const client of clients.filter(c=>matchesFlowApp(c,url)))client.postMessage({type:'verify-proof',proof:data.proof});
   }
  })(),
  Number.isSafeInteger(data.count)&&data.count>=0?(data.count?self.navigator.setAppBadge?.(data.count):self.navigator.clearAppBadge?.())?.catch(()=>{}):undefined
 ]));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();const scope=new URL(self.registration.scope),url=new URL(scope);
 const target=new URL(event.notification.data?.url||scope,scope);
 const id=target.searchParams.get('ticket');if(/^GA-\d{1,10}$/.test(id||''))url.searchParams.set('ticket',id);
 const {receipt,proof}=event.notification.data||{};
 event.waitUntil((async()=>{
  const check=flowProof.test(proof||'')?'verify':flowProof.test(receipt||'')?'test':null;
  if(check){
   const clients=await self.clients.matchAll({type:'window'});
   const client=clients.find(c=>matchesFlowApp(c,scope));
   if(client){
    client.postMessage(check==='verify'?{type:'verify-proof',proof,clicked:true}:{type:'test-click',receipt});
    await client.focus();return;
   }
   // A fragment is never sent to the host; the page consumes it immediately.
   url.hash=check==='verify'?'verify-click='+proof:'test-click='+receipt;
  }
  await self.clients.openWindow(url.href);
 })());
});
