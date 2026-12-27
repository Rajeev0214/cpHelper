chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if(sender.id!==chrome.runtime.id||message?.type!=='panel:read-samples')return;
  reply({url:location.href,samples:PanelSamples.parse(document,location.href)});
});

// A late document_idle injection can outlive the panel's initial polling window.
chrome.runtime.sendMessage({type:'panel:samples-ready'}).catch(()=>{});
