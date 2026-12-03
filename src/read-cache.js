export function createReadCache({ttl=15000,max=512,stale=60000,now=Date.now}={}){
 const values=new Map(),pending=new Map();let version=0;
 function invalidate(prefixes){version++;if(!prefixes){values.clear();pending.clear();return;}for(const key of values.keys())if(prefixes.some(p=>key.startsWith(p)))values.delete(key);for(const key of pending.keys())if(prefixes.some(p=>key.startsWith(p)))pending.delete(key);}
 async function read(key,loader,{fresh=false,staleWhileRevalidate=false}={}){
  if(!fresh&&staleWhileRevalidate){const old=values.get(key);if(old&&old.until<=now()&&old.until+stale>now()){if(!pending.has(key))void read(key,loader).catch(()=>{});return structuredClone(old.value);}}
  const entry=values.get(key);
  if(!fresh&&entry&&entry.until>now())return structuredClone(entry.value);
  if(!fresh&&pending.has(key))return structuredClone(await pending.get(key));
  const started=version;
  const task=Promise.resolve().then(loader).then(value=>{
   if(started===version){if(values.size>=max)values.delete(values.keys().next().value);values.set(key,{value:structuredClone(value),until:now()+ttl});}
   return value;
  });
  if(!fresh)pending.set(key,task);
  try{return structuredClone(await task);}finally{if(pending.get(key)===task)pending.delete(key);}
 }
 return {read,invalidate};
}
