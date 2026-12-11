const assert=require('node:assert/strict');
const {strictPage}=require('../src/main/strict-whatsapp');
const account='15555550101', recipient='15555550102', reference='Ref 000000000012';
const t=Math.floor(Date.now()/1000);
const existing=[{t:t-1000,id:{fromMe:false},body:'fixture',type:'chat'}];
const chat={id:{server:'c.us',user:recipient,_serialized:recipient+'@c.us'},t,archive:false,
  msgs:{getModelsArray:()=>existing}};
let rows=[chat], calls=0;
global.document={querySelector:()=>null};
global.window={require(n){
  if(n==='WAWebCollections')return {Chat:{getModelsArray:()=>rows}};
  if(n==='WAWebUserPrefsMeUser')return {getMaybeMePnUser:()=>({user:account})};
  if(n==='WAWebSendTextMsgChatAction')return {sendTextMsgToChat(c,body){
    assert.equal(c,chat); calls++; existing.push({type:'chat',id:{fromMe:true},t,body});
  }};
  throw Error('Unexpected module');
}};
const a={accountPhone:account,chat:recipient,action:'send',message:'Fixture '+reference,reference,covered:[chat.id._serialized]};
(async()=>{
  assert.equal((await strictPage({...a,accountPhone:'different'})).state,'held');
  assert.equal((await strictPage({...a,chat:'absent'})).state,'held');
  rows.push({id:{server:'g.us'},t,get msgs(){throw Error('Group content touched')}});
  assert.equal((await strictPage(a)).state,'held'); rows.pop();
  chat.archive=true;assert.equal((await strictPage(a)).state,'held');chat.archive=false;
  chat.draft='unsent';assert.equal((await strictPage(a)).state,'held');delete chat.draft;
  chat.draftMessage={text:'',timestamp:0};
  assert.equal(calls,0);assert.equal((await strictPage(a)).state,'sent');assert.equal(calls,1);
  assert.equal((await strictPage({...a,action:'relayreceipt'})).state,'found');
  assert.equal((await strictPage(a)).state,'found'); assert.equal(calls,1);
  console.log('Strict Cue: account, recipient, groups, archive, draft, direct send, receipt and duplicate checks passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});

