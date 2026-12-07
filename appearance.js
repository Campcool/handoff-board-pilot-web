/* Apply device-local preferences before the first styled frame. No server state. */
(() => {
 'use strict';
 const key='sgut-board-appearance-v1';
 const root=document.documentElement;
 const palettes=['mist','paper','sage'], modes=['light','dark','system'], views=['collapsed','expanded'];
 const scheme=typeof matchMedia==='function'?matchMedia('(prefers-color-scheme: dark)'):null;
 const prefs={theme:'mist',mode:'light',history:'collapsed'};
 const chromeColors={light:{mist:'#102740',paper:'#42352d',sage:'#163c33'},dark:{mist:'#101f31',paper:'#2d2622',sage:'#102921'}};
 try {
  const saved=JSON.parse(localStorage.getItem(key)||'{}');
  if(palettes.includes(saved?.theme))prefs.theme=saved.theme;
  if(modes.includes(saved?.mode))prefs.mode=saved.mode;
  if(views.includes(saved?.history))prefs.history=saved.history;
 } catch {}
 function apply() {
  const mode=prefs.mode==='system'?(scheme?.matches?'dark':'light'):prefs.mode;
  root.dataset.boardTheme=prefs.theme;
  root.dataset.boardMode=mode;
  document.querySelectorAll('meta[name="theme-color"]').forEach(meta=>{meta.content=chromeColors[mode][prefs.theme]});
 }
 function save(){try{localStorage.setItem(key,JSON.stringify(prefs))}catch{}}
 function change(prop,value,allowed) {
  if(!allowed.includes(value))return;
  prefs[prop]=value;
  apply();
  save();
 }
 apply();
 if(scheme?.addEventListener)scheme.addEventListener('change',()=>{if(prefs.mode==='system')apply()});
 else scheme?.addListener?.(()=>{if(prefs.mode==='system')apply()});
 window.SGUTAppearance=Object.freeze({history:()=>prefs.history});
 document.addEventListener('DOMContentLoaded',()=>{
  const theme=document.getElementById('boardTheme'), history=document.getElementById('historyDisplay');
  theme.value=prefs.theme;
  theme.addEventListener('change',()=>change('theme',theme.value,palettes));
  history.value=prefs.history;
  history.addEventListener('change',()=>{
   change('history',history.value,views);
   document.dispatchEvent(new Event('sgut:history-preference'));
  });
  document.querySelectorAll('input[name="boardMode"]').forEach(radio=>{
   radio.checked=radio.value===prefs.mode;
   radio.addEventListener('change',()=>{if(radio.checked)change('mode',radio.value,modes)});
  });
  apply();
 });
})();
