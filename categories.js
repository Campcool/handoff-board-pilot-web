'use strict';
const SGUT_CATEGORIES = (() => {
 const groups = [
  ['general','總務',[['transport','交通車'],['cleaning','清潔'],['garden','園藝'],['guard','駐衛保全'],['vehicle','公務車'],['fire','消防巡檢'],['meeting','會議室'],['water','飲水設備'],['ritual','祭祀'],['service','設備保養'],['contract','合約續約'],['general_other','其他總務']]],
  ['access','門禁',[['access_rights','卡片與權限'],['access_device','讀卡機與門鎖'],['access_other','其他門禁']]],
  ['phone','電話',[['phone_ext','分機申請與異動'],['phone_fault','話機與線路故障'],['phone_other','其他電話']]],
  ['cctv','監控',[['cctv_camera','攝影機異常'],['cctv_recording','錄影與回放'],['cctv_other','其他監控']]],
 ];
 const index = new Map(groups.flatMap(([key,name,leaves])=>leaves.map(([id,label])=>[id,{key,name,label}])));
 const isValid = value => typeof value==='string' && index.has(value);
 const label = value => {
  const item=index.get(value);
  return item ? item.name+'／'+item.label : '未分類';
 };
 const matches = (value,filter) => !filter || (filter==='unclassified' ? !isValid(value) :
  filter.startsWith('group:') ? index.get(value)?.key===filter.slice(6) : value===filter);
 return {groups,isValid,label,matches};
})();
