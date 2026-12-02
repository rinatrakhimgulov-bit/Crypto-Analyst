// Explicit late-bound transport adapter. Diagnostic mocks replace the same
// browser properties used by the real client, rather than a captured constructor.
export function createBrowserTransportHost(window){
  if(!window||typeof window.WebSocket!=='function')throw new TypeError('BROWSER_TRANSPORT_HOST');
  function WebSocket(...args){return new window.WebSocket(...args);}
  for(const key of ['CONNECTING','OPEN','CLOSING','CLOSED'])Object.defineProperty(WebSocket,key,{get:()=>window.WebSocket[key]});
  return Object.freeze({WebSocket,setTimeout:(...args)=>window.setTimeout(...args),clearTimeout:(...args)=>window.clearTimeout(...args),setInterval:(...args)=>window.setInterval(...args),clearInterval:(...args)=>window.clearInterval(...args)});
}
