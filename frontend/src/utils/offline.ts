// Device-only encrypted offline cache and expense outbox.
// A generation manifest is committed only after all encrypted chunks are written.
import {Platform} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import {api,ApiError} from './api';
type Queued={id:string;payload:any;state:'pending'|'conflict';error?:string};
const prefix=(uid:string,key:string)=>'sw2.'+uid.replace(/[^A-Za-z0-9_.-]/g,'_')+'.'+key;
let serial:Promise<any>=Promise.resolve();
function locked<T>(work:()=>Promise<T>):Promise<T>{
  const result=serial.then(work,work);serial=result.catch(()=>{});return result;
}
async function read<T>(key:string,fallback:T):Promise<T>{
  if(Platform.OS==='web')return fallback;
  const manifest=await SecureStore.getItemAsync(key);
  if(!manifest)return fallback;
  const {generation,count}=JSON.parse(manifest);
  let data='';
  for(let i=0;i<count;i++){const part=await SecureStore.getItemAsync(key+'.'+generation+'.'+i);if(part===null)throw new Error('Offline storage could not be read');data+=part;}
  return JSON.parse(data);
}
async function write(key:string,value:any){
  if(Platform.OS==='web')return;
  const data=JSON.stringify(value);
  if(data.length>120000)throw new Error('Offline storage limit reached; synchronize before adding more');
  const old=await SecureStore.getItemAsync(key);
  const generation=Crypto.randomUUID();
  const chunks=Array.from({length:Math.ceil(data.length/400)},(_,i)=>data.slice(i*400,(i+1)*400));
  const opts={keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY};
  try{
    for(let i=0;i<chunks.length;i++)await SecureStore.setItemAsync(key+'.'+generation+'.'+i,chunks[i],opts);
    await SecureStore.setItemAsync(key,JSON.stringify({generation,count:chunks.length}),opts);
  }catch(e){for(let i=0;i<chunks.length;i++)await SecureStore.deleteItemAsync(key+'.'+generation+'.'+i).catch(()=>{});throw e;}
  if(old){const previous=JSON.parse(old);for(let i=0;i<previous.count;i++)await SecureStore.deleteItemAsync(key+'.'+previous.generation+'.'+i).catch(()=>{});}
}
export const cacheGroups=(uid:string,groups:any[])=>locked(()=>write(prefix(uid,'groups'),groups.map(g=>({group_id:g.group_id,name:g.name,kind:g.kind,archived:g.archived,created_by:g.created_by,members:g.members.map((m:any)=>({user_id:m.user_id,name:m.name,inactive:m.inactive}))}))));
export const cachedGroups=(uid:string)=>locked(()=>read<any[]>(prefix(uid,'groups'),[]));
export const pendingExpenses=(uid:string)=>locked(()=>read<Queued[]>(prefix(uid,'outbox'),[]));
export const discardExpense=(uid:string,id:string)=>locked(async()=>{const key=prefix(uid,'outbox');await write(key,(await read<Queued[]>(key,[])).filter(x=>x.id!==id));});
export const clearOffline=(uid:string)=>locked(async()=>{await write(prefix(uid,'outbox'),[]);await write(prefix(uid,'groups'),[]);});
export function operationId(){return Crypto.randomUUID();}
export async function saveExpense(uid:string,payload:any){
  const id=payload.operation_id || operationId();
  const body={...payload,operation_id:id,expected_user_id:uid};
  if(Platform.OS==='web'){await api.post('/api/expenses',body);return 'saved';}
  return locked(async()=>{
    const key=prefix(uid,'outbox');
    let rows=await read<Queued[]>(key,[]);
    if(rows.length>=50)throw new Error('Synchronize or discard pending expenses first');
    const previous=rows.find(x=>x.id===id);
    if(previous&&JSON.stringify(previous.payload)!==JSON.stringify(body))throw new Error('This operation is already pending with different data. Review the outbox before creating a replacement.');
    if(!previous){rows.push({id,payload:body,state:'pending'});await write(key,rows);}
    try{await api.post('/api/expenses',body);await write(key,rows.filter(x=>x.id!==id));return 'saved';}
    catch(e:any){
      if(e instanceof ApiError && e.status>=400 && e.status<500 && ![401,408,429].includes(e.status)){
        await write(key,rows.map(x=>x.id===id?{...x,state:'conflict',error:e.message}:x));throw e;
      }
      return 'queued';
    }
  });
}
export function syncExpenses(uid:string){return locked(async()=>{
  const key=prefix(uid,'outbox');let rows=await read<Queued[]>(key,[]);
  for(const row of [...rows]){
    if(row.state==='conflict')continue;
    try{await api.post('/api/expenses',row.payload);rows=rows.filter(x=>x.id!==row.id);await write(key,rows);}
    catch(e:any){if(e instanceof ApiError&&e.status>=400&&e.status<500&&![401,408,429].includes(e.status)){rows=rows.map(x=>x.id===row.id?{...x,state:'conflict',error:e.message}:x);await write(key,rows);}else break;}
  }
  return rows;
});}
