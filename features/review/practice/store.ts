import { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { auth, db, getUserSessions } from '@/services/firebase';
import { localList, localPut, localPutMany, localDelete } from '@/services/localWorkspace';
import { watchLibraryMetadata } from '@/services/libraryArchiveService';
import type { WorkspaceUser } from '@/services/workspaceUser';
import type { CloudSession } from '@/types';
import { notebook, type Round, type Source } from './model';

export function librarySources(rows: CloudSession[]): Source[] {
  const index = new Map(rows.map(row=>[row.id,row]));
  return rows.filter(s=>s.type!=='folder').map(s=>{
    const path: string[] = [];
    const seen = new Set<string>();
    let parent = s.parentId;
    while (parent && !seen.has(parent)) {
      seen.add(parent);
      const folder = index.get(parent);
      if (!folder) break;
      path.unshift(folder.customTitle || folder.fileName);
      parent = folder.parentId;
    }
    return {id:s.id, session:s, name:s.customTitle || s.fileName, url:s.fileUrl, course:path.join(' / ') || '未分组'};
  });
}

// A durable outbox for writes made before the Firestore client comes online.
// Each answer gets its own key so an older acknowledgement cannot clear a later edit.
type Change = {key:string; id:string; patch:Partial<Round>};
function merge(before: Round | undefined, next: Round) {
  return {...next, answers:{...before?.answers,...next.answers}};
}
// The classroom is lazy-mounted inside the dashboard. Reuse the existing
// workspace writer, including its outbox and in-memory mistake counters.
const workspaceWriters = new Map<string,(round:Round)=>Promise<void>>();
export async function savePracticeRound(uid:string,round:Round) {
  const write=workspaceWriters.get(uid);
  if(!write)throw Error('当前工作区的错题本尚未就绪。');
  return write(round);
}
export function usePractice(user: WorkspaceUser) {
  const uid = user.uid;
  const bucket = 'practice-v1-'+uid;
  const [data,setData] = useState<{uid:string; rows:Record<string,Round>}>({uid,rows:{}});
  const [library,setLibrary] = useState<{uid:string; sources:Source[]}>({uid,sources:[]});
  const [warning,setWarning] = useState('');
  const [pending,setPending] = useState(0);
  const [offline,setOffline] = useState(false);
  function apply(rows:Round[]) {
    setData(prev=>{
      if (prev.uid!==uid) return prev;
      const next = {...prev.rows};
      for (const row of rows) next[row.id] = merge(next[row.id],row);
      return {uid,rows:next};
    });
  }
  async function send({key,id,patch}:Change) {
    if (auth.currentUser?.uid!==uid) return;
    try {
      const ref = doc(db,'users',uid,'practiceRounds',id);
      await setDoc(ref,patch,{merge:true});
      await localDelete(bucket+'-outbox',key);
      if (auth.currentUser?.uid===uid) setPending(n=>Math.max(0,n-1));
    } catch {
      if (auth.currentUser?.uid===uid) setWarning('云端同步失败，已保存在本机，下次打开会重试。');
    }
  }
  useEffect(()=>{
    return watchLibraryMetadata(user,rows=>setLibrary({uid,sources:librarySources(rows)}),
      ()=>setWarning('资料库暂时无法连接，部分原文可能无法打开。'));
  },[uid]);
  useEffect(()=>{
    let alive = true;
    setData({uid,rows:{}}); setWarning(''); setPending(0); setOffline(false);
    const load = async ()=>{
      const stored = await localList<Round>(bucket);
      if (!alive) return;
      apply(stored);
      if (uid==='local') return;
      const changes = await localList<Change>(bucket+'-outbox');
      if (!alive) return;
      setPending(changes.length);
      for (const change of changes.sort((a,b)=>Number(!!b.patch.items)-Number(!!a.patch.items))) void send(change);
    };
    void load().catch(()=>{if (alive) setWarning('读取本机练习失败，请检查浏览器存储权限。');});
    const stop = uid==='local' ? undefined : onSnapshot(collection(db,'users',uid,'practiceRounds'),{includeMetadataChanges:true}, snap=>{
      if (!alive || auth.currentUser?.uid!==uid) return;
      setOffline(snap.metadata.fromCache);
      const rows = snap.docChanges().map(c=>({answers:{},...c.doc.data()} as Round)).filter(r=>Array.isArray(r.items));
      apply(rows);
      for (const r of rows) void localPut(bucket,r.id,r).catch(()=>{if (alive) setWarning('本机缓存写入失败。');});
    },()=>{if (alive) setWarning('无法读取云端练习，当前显示本机记录。');});
    return ()=>{alive=false; stop?.();};
  },[uid]);
  async function save(round:Round,answer?:number) {
    if (uid==='local') {
      await localPut(bucket,round.id,round);
      apply([round]);
      return;
    }
    // Merging an empty Firestore map clears existing answers on replay.
    const {answers,...base}=round;
    const patch=answer==null ? (Object.keys(answers).length ? round : base) : {answers:{[answer]:answers[answer]}};
    const change:Change = {key:round.id+'-'+(answer ?? 'start'), id:round.id, patch};
    await localPutMany([{bucket,id:round.id,value:round},{bucket:bucket+'-outbox',id:change.key,value:change}]);
    apply([round]);
    setPending(n=>n+1);
    void send(change);
  }
  useEffect(()=>{
    workspaceWriters.set(uid,save);
    return ()=>{if(workspaceWriters.get(uid)===save)workspaceWriters.delete(uid);};
  },[uid]);
  const rounds = useMemo(()=>data.uid===uid ? Object.values(data.rows).sort((a,b)=>b.createdAt-a.createdAt) : [],[data,uid]);
  const mistakes = useMemo(()=>notebook(rounds),[rounds]);
  const counts = useMemo(()=>{
    const map = new Map<string,number>();
    for (const m of mistakes) if (m.stage<2) {
      for (const id of [m.q.docId,'']) map.set(id,(map.get(id) || 0)+1);
    }
    return map;
  },[mistakes]);
  const count = (id='')=>counts.get(id) ?? 0;
  function refreshLocalLibrary() {
    if (uid==='local') void getUserSessions(user).then(rows=>setLibrary({uid,sources:librarySources(rows)}))
      .catch(()=>setWarning('无法刷新本机资料库。'));
  }
  const status = warning || (uid==='local' ? '本机自动保存' : pending || offline ? '本机已保存 · 待同步' : '云端同步已开启');
  return {rounds,mistakes,count,save,status,refreshLocalLibrary,sources:library.uid===uid ? library.sources : []};
}
