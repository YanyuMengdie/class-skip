import { emptyRoom, uid, type Book, type Room } from './lesson';

export type ReaderSource=Book & {hash:string; page:number; sessionId?:string};

// Reopen a dedicated single-PDF conversation. Never change the selection in
// an unrelated class, even if that class contains a file of the same name.
export async function readerRoom(rooms:Room[],source:ReaderSource,store:ReturnType<typeof classroomStore>){
  const old=rooms.find(r=>r.readerHash===source.hash&&r.docs.length===1);
  const room=old??emptyRoom();
  const id=old?.docs[0].id??uid();
  if(!old||!await store.read(id))await store.add(id,{file:source.file,pages:source.pages});
  const doc={id,name:source.file.name,count:source.pages.length,enabled:true,sessionId:source.sessionId};
  const page=Math.max(1,Math.min(doc.count,source.page));
  return {...room,readerHash:source.hash,docs:[doc],name:room.name||doc.name.replace(/\.pdf$/i,''),
    desk:{...room.desk,primary:id,layout:'read' as const,positions:{[id]:{page,zoom:1}}}};
}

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
