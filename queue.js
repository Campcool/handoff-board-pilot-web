'use strict';
const SGUT_QUEUE = (() => {
 const deadline = (ticket, today, nowTime='') => ticket.status === 'done' ? '' :
  ticket.due < today || (ticket.due===today && nowTime && ticket.schedule?.dueTime && nowTime>ticket.schedule.dueTime) ? 'late' : ticket.due === today ? 'soon' : '';
 const qualifies = (ticket, key, today, nowTime) => {
  if (key === 'all') return true;
  if (key === 'late' || key === 'soon') return deadline(ticket, today, nowTime) === key;
  if (key === 'working') return ['active','blocked'].includes(ticket.status);
  if (key === 'change') return ticket.status !== 'done' && Boolean(ticket.change);
  return ticket.status === key;
 };
 const qval = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase('zh-TW').trim();
 const band = (ticket, today, nowTime) => {
  if (ticket.status === 'done') return 3;
  const due = deadline(ticket, today, nowTime);
  return due === 'late' ? 0 : due === 'soon' ? 1 : 2;
 };
 const nextAction = ticket => ticket.change ? 0 : ({review:1,blocked:2,new:3,active:4}[ticket.status] ?? 5);
 const staffLane=t=>t.status==='done'?2:t.status==='review'?1:0;
 function filterAndSort(rows, key, query, today, nowTime, role='dispatch') {
  const keyword = qval(query);
  return rows.filter(t => qualifies(t, key, today, nowTime) &&
    (!keyword || [t.id, t.title, t.owner, ...(t.log ?? []).map(entry => entry.note)]
      .some(value => qval(value).includes(keyword))))
   .sort((a,b) => (role==='staff'?staffLane(a)-staffLane(b):0) || band(a,today,nowTime)-band(b,today,nowTime) || nextAction(a)-nextAction(b) ||
    a.due.localeCompare(b.due) || b.id.localeCompare(a.id, 'en', {numeric:true}));
 }
 function drawersFor(role,counts){
  const order=['dispatch','lead','reviewer'].includes(role)?['review','new','working']:['new','working','review'];
  return order.flatMap(key=>counts?.[key]>0?[{key,count:counts[key]}]:[]);
 }
 return {deadline, qualifies, qval, filterAndSort, drawersFor};
})();
