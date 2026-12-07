'use strict';
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
// Leave all traffic to the network. No records or passwords are cached.
self.addEventListener('push',event=>{
 let data={};try{data=event.data.json();}catch{}
 const verify=data.kind==='verify',url=new URL(self.registration.scope);
 if(/^GA-\d{1,10}$/.test(data.id||''))url.searchParams.set('ticket',data.id);
 event.waitUntil(Promise.all([
  self.registration.showNotification('交辦通',{body:verify?'請回到交辦通完成裝置驗證。':'有一則新通知，請開啟交辦通查看。',tag:verify?'flow-device-verify':undefined,data:{url:url.href,...verify&&{proof:data.proof},...data.kind==='test'&&{receipt:data.receipt}}}),
  Number.isSafeInteger(data.count)&&data.count>=0?(data.count?self.navigator.setAppBadge?.(data.count):self.navigator.clearAppBadge?.())?.catch(()=>{}):undefined
 ]));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();const scope=new URL(self.registration.scope),url=new URL(scope);
 const target=new URL(event.notification.data?.url||scope,scope);
 const id=target.searchParams.get('ticket');if(/^GA-\d{1,10}$/.test(id||''))url.searchParams.set('ticket',id);
 const receipt=event.notification.data?.receipt;
 event.waitUntil((async()=>{
  if(/^[a-f0-9]{64}$/.test(receipt||'')){
   const clients=await self.clients.matchAll({type:'window'});
   const client=clients.find(c=>new URL(c.url).origin===scope.origin&&new URL(c.url).pathname===scope.pathname);
   if(client){client.postMessage({type:'test-click',receipt});await client.focus();return;}
   url.hash='test-click='+receipt;
  }
  await self.clients.openWindow(url.href);
 })());
});
