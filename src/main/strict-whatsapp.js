// A text-only operation on an existing direct chat. Runs inside the account queue.
// No navigation, input events, chat selection, scrolling or tab creation.
async function strictPage(a) {
  const held = reason => ({state:'held', reason});
  const C = window.require('WAWebCollections');
  if (window.require('WAWebUserPrefsMeUser').getMaybeMePnUser()?.user !== a.accountPhone)
    return held('account');
  const rows = C.Chat.getModelsArray();
  const isDirect = c => ['lid','c.us'].includes(c.id?.server) && !c.isGroup && !c.isCommunity &&
    !c.isBroadcast && !c.isNewsletter && !c.isAnnounceGrp && !c.isParentGroup && !c.isStatus &&
    'archive' in c && !c.archive;
  const matches = rows.filter(c => isDirect(c) &&
    (c.contact?.phoneNumber?.user || (c.id.server==='c.us' && c.id.user)) === a.chat);
  if (matches.length!==1) return held('existing direct chat unavailable');
  const chat = matches[0];
  const messages = () => chat.msgs.getModelsArray();
  const found = () => messages().some(m => m.id?.fromMe && m.type==='chat' && String(m.body).endsWith(a.reference));
  if (a.action==='relayreceipt') {
    if (found()) return {state:'found'};
    const complete=chat.msgs.msgLoadState?.noEarlierMsgs || messages().some(m=>m.t < a.attempt-2);
    return {state:complete?'absent':'unknown'};
  }
  if (!a.message || a.message.length>700 || !a.message.endsWith(a.reference)) return held('invalid alert');
  if (found()) return {state:'found'};
  // WhatsApp also stores an empty draft as {text:'',timestamp:...}.
  const draft=chat.draftMessage;
  const knownEmpty=draft && typeof draft==='object' && typeof draft.text==='string' &&
    !draft.text.trim() && Object.keys(draft).every(key=>['text','timestamp','$$unknownFieldCount'].includes(key));
  if ((draft && !knownEmpty) || chat.draft || document.querySelector('footer [contenteditable=true]')?.textContent?.trim())
    return held('draft present');
  const cutoff=Date.now()/1000-900;
  let total=0;
  for (const c of rows) {
    if (!Number.isFinite(c.t)) { if(c.t != null) return held('traffic unknown'); continue; }
    if (c.t < cutoff) continue;
    // An excluded chat might account for any number of sends. Never inspect its messages.
    if (!isDirect(c) || !a.covered?.includes(c.id._serialized)) return held('traffic unknown');
    const ms=c.msgs.getModelsArray();
    if (!c.msgs.msgLoadState?.noEarlierMsgs && !ms.some(m=>m.t<cutoff)) return held('traffic unknown');
    if (ms.some(m => !Number.isFinite(m.t) || typeof m.id?.fromMe!=='boolean')) return held('traffic unknown');
    total += ms.filter(m=>m.t>=cutoff && m.id.fromMe).length;
    if (total>=10) return held('school busy');
  }
  // Submit against the exact model we verified, never a selected composer or a display name.
  try {
    await window.require('WAWebSendTextMsgChatAction').sendTextMsgToChat(chat,a.message);
    for(let i=0;i<30;i++){
      if(found()) return {state:'sent',text:'Sent on the existing direct WhatsApp chat.'};
      await new Promise(resolve=>setTimeout(resolve,400));
    }
  } catch {}
  return {state:'uncertain'};
}

module.exports = {strictPage};

