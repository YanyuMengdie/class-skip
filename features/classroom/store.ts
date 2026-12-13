import type { Book, Room } from './lesson';

let db:Promise<IDBDatabase>|undefined;
function open() {
  return db??=new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open('class-skip-classroom',1);
    req.onupgradeneeded=()=>{req.result.createObjectStore('rooms');req.result.createObjectStore('books');};
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
}
async function access<T>(name:string,write:boolean,run:(store:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
  const database=await open();
  return new Promise((resolve,reject)=>{
    const tx=database.transaction(name,write?'readwrite':'readonly');
    const req=run(tx.objectStore(name));
    tx.oncomplete=()=>resolve(req.result);
    tx.onabort=()=>reject(tx.error);
  });
}
export function classroomStore(owner:string) {
  const prefix=JSON.stringify(owner)+'/';
  return {
    list:async()=> (await access<Room[]>('rooms',false,s=>s.getAll(IDBKeyRange.bound(prefix,prefix+'\uffff')))).sort((a,b)=>b.updated-a.updated),
    save:(room:Room)=>access('rooms',true,s=>s.put(room,prefix+room.id)),
    add:(id:string,book:Book)=>access('books',true,s=>s.put(book,prefix+id)),
    read:(id:string)=>access<Book|undefined>('books',false,s=>s.get(prefix+id)),
    remove:async(room:Room)=>{
      const database=await open();
      return new Promise<void>((resolve,reject)=>{
        const tx=database.transaction(['rooms','books'],'readwrite');
        tx.objectStore('rooms').delete(prefix+room.id);
        room.docs.forEach(d=>tx.objectStore('books').delete(prefix+d.id));
        tx.oncomplete=()=>resolve();
        tx.onabort=()=>reject(tx.error);
      });
    }
  };
}
