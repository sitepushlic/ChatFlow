"use strict";
const sound=document.getElementById('alert');
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
 if(m?.target!=='chatflow-offscreen-audio'||m.type!=='attention-sound'||sender.id!==chrome.runtime.id||sender.tab)return;
 try{sound.currentTime=0;Promise.resolve(sound.play()).then(()=>reply({ok:true}),()=>reply({ok:false}));return true;}catch{reply({ok:false});}
});
