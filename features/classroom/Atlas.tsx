import React,{useEffect,useMemo,useRef,useState} from 'react';
import {
  Background,Handle,MarkerType,MiniMap,Position,ReactFlow,ReactFlowProvider,SelectionMode,
  useReactFlow,useStore,ViewportPortal,type Node,type NodeProps,type OnNodeDrag
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Brain,Check,ChevronDown,ChevronUp,ClipboardList,Eye,EyeOff,Focus,GripHorizontal,
  Group,Highlighter,Layers,Link2,Lock,LockOpen,Maximize,Minus,MoreHorizontal,
  Pencil,Plus,Scan,StickyNote,Table2,Trash2,Ungroup,X
} from 'lucide-react';
import type {Block,Cite,Room} from './lesson';
import {Card} from './Board';
import {atlasCommand,atlasMove,atlasPatch,category,connect,heading,lenses,members,positions,
  type AtlasState,type Link,type Positions,type Stroke} from './atlasModel';
import './atlas.css';

type Props={
  room:Room;reveal:number;update:(b:Block)=>void;open:(c:Cite)=>void;ask:(b:Block)=>void;
  change:(edit:(r:Room)=>Room,silent?:boolean)=>void;
  onAction:(action:'merge'|'quiz'|'flashcard'|'explain',ids:string[])=>void;
};
type AtlasNode=Node<Pick<Props,'ask'|'open'|'update'>&{
  b:Block;focus:boolean;folded:boolean;masked:boolean;tag:string;note?:string;
  group?:number;select:()=>void;fold:()=>void;unmask:()=>void;zoom:()=>void;edit:()=>void;
},'atlas'>;
type Panel='layers'|'more'|'note'|'link'|'practice'|'delete'|'ink'|'clear';
const colors=['#196751','#bd4c27','#4362af','#e9ad2b'];

function answerKey(text:string){return text.normalize('NFKC').toLowerCase().replace(/[\s，,。.!！*；;、]/g,'');}

// A cloze prompt uses a copy of the rendered rows. Answers and guesses never
// replace the source material or alter the learner's recorded test history.
function Recall({b,finish}:{b:Block;finish:()=>void}){
  const [col,setCol]=useState(b.rows[0]?.length===1?0:1),[check,setCheck]=useState(false);
  const [draft,setDraft]=useState<Record<number,string>>({});
  const table=b.kind==='table',matrix=table||b.kind==='map'||b.kind==='flow';
  const header=table?b.rows[0]:['线索','含义'];
  const rows=matrix?(table?b.rows.slice(1):b.rows):[];
  const score=rows.filter((r,i)=>r[col]&&answerKey(draft[i]??'')===answerKey(r[col])).length;
  return <section className="ca-recall nodrag nowheel nopan">
    <h3>{heading(b)}</h3>
    {rows.length?<><label>遮住哪一列 <select value={col} onChange={e=>{setCol(+e.target.value);setDraft({});setCheck(false);}}>
      {header.map((v,i)=><option key={i} value={i}>{v}</option>)}</select></label>
      {rows.map((row,i)=><label key={i}>{row.filter((_,j)=>j!==col).join(' · ')}
        <input value={draft[i]??''} placeholder="凭记忆补全…" onChange={e=>{setCheck(false);setDraft({...draft,[i]:e.target.value});}}/>
        {check&&<span>{answerKey(draft[i]??'')===answerKey(row[col]??'')?'✓ ':''}{row[col]}</span>}
      </label>)}
      {check&&<p>文字相符 {score} / {rows.length} · 不同表达请对照原文判断</p>}
      <button className="cr-solid" onClick={()=>{if(check)setDraft({});setCheck(!check);}}>{check?'再练一次':'核对原文'}</button>
    </>:<textarea aria-label="我的回忆" placeholder="先回忆一个要点，再展开对照。" rows={3}/>}
    <button onClick={finish}>展开原板书</button>
  </section>;
}

function Tile({data:d,selected}:NodeProps<AtlasNode>){
  const tiny=useStore(s=>s.transform[2]<.46);
  return <div className={'ca-tile'+(selected?' active':'')}>
    <Handle type="target" position={Position.Left} aria-label="连线终点"/>
    <div className="ca-grab">
      <button className="nodrag" aria-pressed={selected} title="加入或移出多选" aria-label={'选择 '+heading(d.b)} onClick={e=>{e.stopPropagation();d.select();}}>
        <span className="ca-box">{selected&&<Check size={12}/>}</span>
      </button>
      {d.b.locked?<Lock size={14}/>:<GripHorizontal size={16}/>}
      <span>{d.group?'组 '+d.group+' · ':''}{d.tag||'板书'}</span>
      <button className="nodrag" aria-label="批注" title="批注" onClick={d.edit}><StickyNote size={15}/></button>
      <button className="nodrag" aria-label="聚焦这一块" title="聚焦这一块" onClick={d.zoom}><Focus size={15}/></button>
      <button className="nodrag" aria-label={d.folded?'展开':'折叠'} title={d.folded?'展开':'折叠'} onClick={d.fold}>
        {d.folded?<ChevronDown size={16}/>:<ChevronUp size={16}/>}
      </button>
    </div>
    {(d.folded||tiny)&&<button className={'ca-summary nodrag'+(tiny?' overview':'')} onClick={()=>{if(d.folded)d.fold();d.zoom();}}>
      {heading(d.b)}</button>}
    {d.masked?<div hidden={tiny||d.folded}><Recall b={d.b} finish={d.unmask}/></div>:
      <div hidden={tiny||d.folded} className="ca-body nodrag nowheel nopan">
        <Card b={d.b} active={d.focus} update={d.update} ask={d.ask} open={d.open}/>
      </div>}
    {d.note&&!d.masked&&!tiny&&<button className="ca-note nodrag nowheel" onClick={d.edit}><StickyNote size={15}/>{d.note}</button>}
    <Handle type="source" position={Position.Right} aria-label="连线起点"/>
  </div>;
}
const nodeTypes={atlas:Tile};
const ids=(nodes:AtlasNode[])=>nodes.map(n=>n.id);
const same=(a:string[],b:string[])=>a.length===b.length&&a.every((k,i)=>k===b[i]);
const visibleLink=(a:Link,b:Link)=>a.source===b.source&&a.target===b.target;
const titleOf=(r:Room,k:string)=>{const b=r.board.find(n=>n.id===k);return b?heading(b):'';};

function Stage({room,reveal,change,update,ask,open,onAction}:Props){
  const flow=useReactFlow<AtlasNode>();
  const state:AtlasState=room.atlas??{},lens=state.lens??'map';
  const [panel,setPanel]=useState<Panel>(),[box,setBox]=useState(false);
  const [mini,setMini]=useState(true);
  const [color,setColor]=useState(colors[0]),[ink,setInk]=useState<Stroke>();
  const [noteId,setNoteId]=useState(''),[text,setText]=useState('');
  const [edge,setEdge]=useState<Link>(),[test,setTest]=useState<Link[]>([]),[checked,setChecked]=useState(false);
  const originalEdge=useRef<Link|undefined>(undefined);
  const [move,setMove]=useState<Positions>({}),[over,setOver]=useState('');
  const visible=room.board.filter(b=>!state.hidden?.includes(b.id));
  const live=visible.map(b=>b.id),selected=state.selected?.filter(k=>live.includes(k))??[];
  const links=(state.links??[]).filter(e=>live.includes(e.source)&&live.includes(e.target));
  const drill=state.exercise==='reconnect';
  const coords=useMemo(()=>positions(room),[room.board,lens,state.spots]);
  const spot={...coords,...move};
  const canLock=selected.some(k=>room.board.find(b=>b.id===k&&!b.locked));
  const drawing=panel==='ink';
  const grouped=selected.some(k=>state.groups?.some(g=>g.includes(k)));
  const numLinks=test.filter(t=>links.some(e=>visibleLink(t,e))).length;
  useEffect(()=>{setTest([]);setChecked(false);},[state.exercise]);
  function patch(p:Partial<AtlasState>,silent=false){change(r=>atlasPatch(r,p),silent);}
  function select(next:string[]){if(!same(next,selected))patch({selected:next},true);}
  function run(cmd:string,keys?:string[]){
    setPanel(undefined);setBox(false);
    change(r=>atlasCommand(r,cmd,keys));
  }
  function exercise(cmd:string){
    run(cmd,selected.length?selected:live);
    if(cmd==='recall'&&live.length)fit([selected[0]??live[0]]);
  }
  function fit(keys:string[]=[]){
    const animate=!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    void flow.fitView({nodes:keys.length?keys.map(id=>({id})):undefined,padding:.09,duration:animate?260:0,maxZoom:keys.length===1?1.42:1.16,minZoom:.03});
  }
  const last=useRef({reveal,revision:state.revision,live});
  useEffect(()=>{
    const previous=last.current;
    const reset=state.revision!==previous.revision;
    const jump=reveal!==previous.reveal;
    last.current={reveal,revision:state.revision,live};
    if(!reset&&!jump)return;
    let targets:string[]=[];
    if(!reset&&room.focus&&live.includes(room.focus)){
      targets=[room.focus];
      const fresh=!previous.live.includes(room.focus);
      const focused=visible.find(b=>b.id===room.focus);
      if(fresh&&!focused?.study&&!focused?.originals&&flow.getZoom()&&window.innerWidth>=880){
        const related=links.filter(l=>l.target===room.focus).map(l=>l.source);
        const anchor=related.at(-1)??(live.length<=3?previous.live.at(-1):undefined);
        if(anchor&&spot[anchor]&&Math.abs(spot[anchor].x-spot[room.focus].x)<550&&Math.abs(spot[anchor].y-spot[room.focus].y)<610){
          targets.push(anchor);
        }
      }
    }
    const timer=setTimeout(()=>fit(targets),90);
    return ()=>clearTimeout(timer);
  },[state.revision,reveal]);
  function showPanel(p:Panel){setPanel(panel===p?undefined:p);setBox(false);}
  function edit(k:string){setNoteId(k);setText(state.notes?.[k]??'');setPanel('note');}
  function link(a:string,b:string){
    if(a===b)return;
    if(drill){
      setTest(t=>t.some(e=>e.source===a&&e.target===b)?t.filter(e=>e.source!==a||e.target!==b):connect({links:t},a,b,'?'));
      setChecked(false);return;
    }
    const e=links.find(l=>l.source===a&&l.target===b)??{source:a,target:b,label:''};
    originalEdge.current=e;setEdge(e);setText(e.label);setPanel('link');
  }
  function action(op:Parameters<Props['onAction']>[0]){
    setPanel(undefined);onAction(op,selected.length?selected:live);
  }
  const nodes=visible.map((b):AtlasNode=>{
    const {id}=b,folded=!!state.folded?.includes(id);
    const group=(state.groups?.findIndex(g=>g.includes(id))??-1)+1;
    return {type:'atlas',id,position:spot[id],selected:selected.includes(id),
      className:over===id?'ca-target':'',draggable:!b.locked,dragHandle:'.ca-grab',
      style:{width:b.study||b.kind==='table'?476:402},
      data:{b,focus:room.focus===id,folded,masked:state.exercise==='recall'&&!!state.masked?.includes(id),
        group,tag:category(b,lens)||b.cite?.name||'板书 '+(live.indexOf(id)+1),
        open,update,ask,note:state.notes?.[id],
        select:()=>select(selected.includes(id)?selected.filter(k=>k!==id):[...selected,id]),
        zoom:()=>fit([id]),fold:()=>run(folded?'expand':'fold',[id]),edit:()=>edit(id),
        unmask:()=>patch({masked:state.masked?.filter(k=>k!==id)})}
    };
  });
  const edges=(drill?test:links).map(e=>{
    const correct=links.find(l=>visibleLink(l,e));
    const stroke=checked&&drill&&!correct?'#b4522d':'#427461';
    return {...e,id:e.source+'_'+e.target,type:'smoothstep',label:drill?(checked?correct?'✓ '+correct.label:'再试试':'?'):e.label,
      markerEnd:{type:MarkerType.ArrowClosed,color:stroke,width:17,height:17},style:{stroke,strokeWidth:2},
      labelStyle:{fill:stroke,fontSize:14},labelBgStyle:{fill:'#fff9e6'},labelBgPadding:[8,4] as [number,number]};
  });
  const drag=(end:boolean):OnNodeDrag<AtlasNode>=>(e,node,items)=>{
    if(!node)return;
    const moving=members(state,items.length?ids(items):[node.id]).filter(id=>room.board.some(b=>b.id===id&&!b.locked));
    const dx=node.position.x-coords[node.id].x,dy=node.position.y-coords[node.id].y;
    const preview:Positions={};
    for(const id of moving)preview[id]={x:coords[id].x+dx,y:coords[id].y+dy};
    const point='touches' in e?(e as unknown as TouchEvent).changedTouches[0]:e;
    const cursor=point&&flow.screenToFlowPosition({x:point.clientX,y:point.clientY});
    const target=cursor&&moving.length===1&&nodes.find(n=>{
      if(n.id===node.id||n.data.b.locked||members(state,[node.id]).includes(n.id))return false;
      const a=coords[n.id],size=flow.getNode(n.id)?.measured;
      return cursor.x>a.x+8&&cursor.x<a.x+(size?.width??400)-8&&cursor.y>a.y&&cursor.y<a.y+(size?.height??120);
    });
    if(!end){setMove(preview);setOver(target?target.id:'');return;}
    setMove({});setOver('');
    if(target){run('group',[target.id,node.id]);return;}
    if(dx||dy)change(r=>atlasMove(r,preview));
  };
  const strokes=ink?[...state.strokes??[],ink]:state.strokes??[];
  const point=(e:React.PointerEvent)=>flow.screenToFlowPosition({x:e.clientX,y:e.clientY});
  const zoom=useStore(s=>Math.round(s.transform[2]*100));
  const name=(key:string)=>titleOf(room,key).slice(0,36);
  return <div className="ca-shell">
    <div className="ca-tools">
      <select aria-label="白板视角" value={lens} onChange={e=>run(e.target.value)}>
        {Object.entries(lenses).map(([k,v])=><option key={k} value={k}>{v}</option>)}
      </select>
      <button onClick={()=>{setPanel(undefined);setBox(!box);}} aria-pressed={box} title="框选多块，也可按住 Shift 拖动"><Scan size={15}/>框选</button>
      <button onClick={()=>showPanel('ink')} aria-pressed={drawing}><Pencil size={15}/>画笔</button>
      <button onClick={()=>showPanel('practice')} aria-pressed={panel==='practice'}><Brain size={15}/>回忆</button>
      <button onClick={()=>showPanel('layers')} aria-pressed={panel==='layers'} title="图层目录、隐藏与恢复"><Layers size={15}/>图层{state.hidden?.length?' '+state.hidden.length:''}</button>
    </div>
    {!!state.exercise&&<div className="ca-task">
      {drill?<><span>{!links.length?'先连接两块板书，之后可在这里练习。':checked?'连对 '+numLinks+' / '+links.length+'，多连 '+(test.length-numLinks):'从右端拖向左端，补回 '+links.length+' 条连线'}</span>
        <button disabled={!links.length} onClick={()=>setChecked(true)}>核对</button>
        <button onClick={()=>{setTest([]);setChecked(false);}}>重练</button></>:<span>补全空白 · 表格支持选择遮住的列</span>}
      <button onClick={()=>run('finish')}>看原图</button>
    </div>}
    {drawing&&<div className="ca-task">
      {colors.map((c,i)=><button key={c} aria-label={['绿笔','红笔','蓝笔','荧光笔'][i]} aria-pressed={color===c} onClick={()=>setColor(c)}>
        {i===3?<Highlighter color={c} size={17}/>:<span className="ca-dot" style={{background:c}}/>}</button>)}
      <button disabled={!strokes.length} onClick={()=>patch({strokes:strokes.slice(0,-1)})}>撤一笔</button>
      <button disabled={!strokes.length} onClick={()=>setPanel('clear')}>清除</button>
      <button className="cr-solid" onClick={()=>setPanel(undefined)}>完成</button>
    </div>}
    <div className="ca-stage">
      <ReactFlow<AtlasNode> nodes={nodes} nodeTypes={nodeTypes} edges={edges}
        defaultViewport={state.viewport} fitView={!state.viewport} fitViewOptions={{nodes:room.focus&&live.includes(room.focus)?[{id:room.focus}]:undefined,maxZoom:1.12,padding:.06}}
        minZoom={.03} maxZoom={2.6} selectionMode={SelectionMode.Partial}
        panOnDrag={!box} selectionOnDrag={box} deleteKeyCode={null}
        onNodeDrag={drag(false)} onNodeDragStop={drag(true)}
        onNodesChange={changes=>{
          const next=new Set(selected);
          for(const c of changes)if(c.type==='select'){
            if(c.selected)next.add(c.id);else next.delete(c.id);
          }
          if(!same([...next],selected))select([...next]);
        }}
        onNodeDoubleClick={(_,n)=>fit([n.id])}
        onConnect={c=>link(c.source,c.target)}
        onEdgeClick={(_,e)=>link(e.source,e.target)}
        onMoveEnd={(_,viewport)=>{if(viewport.zoom>0)patch({viewport},true);}}>
        <Background gap={18} color="#becab9"/>
        {mini&&!drawing&&nodes.length>=5&&zoom<70&&<MiniMap<AtlasNode>
          ariaLabel="白板小地图" pannable zoomable position="top-right" style={{width:114,height:78}}
          nodeColor={n=>n.selected?'#235c48':'#98b49f'} bgColor="#fffef9"
          maskColor="#eef3ea85" maskStrokeColor="#537b66" onNodeClick={(_,n)=>fit([n.id])}/>}
        <ViewportPortal>
          <svg className="ca-strokes" width="1" height="1" aria-label="手写批注">
            {strokes.map((p,i)=>{
              const base=p.anchor?spot[p.anchor]:{x:0,y:0};
              if(!base||(p.anchor&&!live.includes(p.anchor))||(p.lens&&p.lens!==lens))return null;
              const highlight=p.color===colors[3];
              return <polyline key={i} transform={'translate('+base.x+','+base.y+')'} fill="none" strokeLinecap="round" strokeLinejoin="round"
                opacity={highlight?.36:1} strokeWidth={highlight?18:3} stroke={p.color} points={p.points.join(' ')}/>;
            })}
          </svg>
        </ViewportPortal>
      </ReactFlow>
      {drawing&&<div className="ca-draw" onPointerDown={e=>{
        if(e.button!==0||!e.isPrimary)return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const p=point(e),anchor=flow.getIntersectingNodes({x:p.x,y:p.y,width:1,height:1}).at(-1)?.id;
        const origin=anchor?spot[anchor]:{x:0,y:0};
        setInk({color,anchor,lens:anchor?undefined:lens,points:[p.x-origin.x,p.y-origin.y]});
      }} onPointerMove={e=>{
        if(!ink||!e.currentTarget.hasPointerCapture(e.pointerId))return;
        const p=point(e),base=ink.anchor?spot[ink.anchor]:{x:0,y:0};
        if(!base)return;
        const x=Math.round(p.x-base.x),y=Math.round(p.y-base.y);
        if(Math.hypot(x-ink.points.at(-2)!,y-ink.points.at(-1)!)<1.5)return;
        setInk({...ink,points:[...ink.points,x,y]});
      }} onLostPointerCapture={()=>{
        if(ink&&ink.points.length>2)patch({strokes:[...state.strokes??[],ink]});
        setInk(undefined);
      }}/>}
      {!nodes.length&&<div className="ca-blank">{room.board.length?<button className="cr-solid" onClick={()=>run('show')}>显示全部板书</button>:<span>添加便签，或在对话里请老师画出知识关系</span>}</div>}
      {over&&<div className="ca-snap">松开成组 · 一起移动</div>}
      {!drawing&&<div className="ca-zoom">
        <button title="缩小" aria-label="缩小白板" onClick={()=>void flow.zoomOut()}><Minus size={14}/></button>
        <button title="恢复实际大小" onClick={()=>void flow.zoomTo(1)}>{zoom}%</button>
        <button title="放大" aria-label="放大白板" onClick={()=>void flow.zoomIn()}><Plus size={14}/></button>
        <button title="查看全局" onClick={()=>fit()}><Maximize size={14}/>全局</button>
        {!!selected.length&&<button onClick={()=>fit(selected)}>聚焦</button>}
      </div>}
    </div>
    <div className="ca-actions">
      <button title="选择可见板书或取消选择" onClick={()=>select(selected.length?[]:live)}>{selected.length?'已选 '+selected.length+' ×':'全选'}</button>
      {selected.length>1&&<button onClick={()=>run(grouped?'ungroup':'group',selected)}>{grouped?<Ungroup size={14}/>:<Group size={14}/>}{grouped?'解组':'成组'}</button>}
      {selected.length===2&&<button onClick={()=>link(selected[0],selected[1])}><Link2 size={14}/>连线</button>}
      <button disabled={!live.length} onClick={()=>action('merge')}><Table2 size={14}/>合表</button>
      <button disabled={!live.length} onClick={()=>action('quiz')}><ClipboardList size={14}/>测验</button>
      <button disabled={!live.length} onClick={()=>action('flashcard')}><Layers size={14}/>闪卡</button>
      <button aria-label="更多白板操作" title="更多白板操作" aria-pressed={panel==='more'} onClick={()=>showPanel('more')}><MoreHorizontal size={18}/></button>
    </div>
    {panel&&!drawing&&<div className={'ca-pop '+(panel==='more'?'below':'')} role="dialog" aria-label="白板工具">
      <header><b>{({more:'整理板书',practice:'主动回忆',layers:'图层与定位',link:'编辑连线',note:'我的批注',delete:'移除板书',clear:'清除手写'})[panel]}</b>
        <button aria-label="关闭白板工具" onClick={()=>setPanel(undefined)}><X size={16}/></button></header>
      {panel==='layers'&&<>
        <div className="ca-tools"><button onClick={()=>run('show')}>全部显示</button><button onClick={()=>run('expand')}>全部展开</button>
          <button onClick={()=>run('fold',live)}>全部折叠</button></div>
        {room.board.map((b,i)=>{
          const hide=state.hidden?.includes(b.id);
          return <div key={b.id} className="ca-layer">
            <button aria-pressed={selected.includes(b.id)} disabled={hide} aria-label={'多选第 '+(i+1)+' 块'} onClick={()=>select(selected.includes(b.id)?selected.filter(k=>k!==b.id):[...selected,b.id])}>
              <span className="ca-box">{selected.includes(b.id)&&<Check size={12}/>}</span></button>
            <button onClick={()=>{if(hide)run('show',[b.id]);else setPanel(undefined);setTimeout(()=>fit([b.id]),150);}}>{i+1} · {heading(b)}</button>
            <button aria-label={(hide?'显示':'隐藏')+heading(b)} onClick={()=>change(r=>atlasCommand(r,hide?'show':'hide',[b.id]))}>{hide?<EyeOff size={15}/>:<Eye size={15}/>}</button>
          </div>;
        })}
      </>}
      {panel==='more'&&<div className="ca-tools">
        <button disabled={!selected.length} onClick={()=>run('focus',selected)}>只看选中</button>
        <button onClick={()=>run('show')}>显示全部</button>
        <button onClick={()=>run('arrange')}>自动排版</button>
        {nodes.length>=5&&<button onClick={()=>{setMini(!mini);setPanel(undefined);}}>{mini?'关闭小地图':'缩小时显示小地图'}</button>}
        <button disabled={!selected.length} onClick={()=>action('explain')}>请老师讲解</button>
        <button disabled={!selected.length} onClick={()=>edit(selected[0])}><StickyNote size={15}/>批注</button>
        <button disabled={!selected.length} onClick={()=>run(canLock?'lock':'unlock',selected)}>{canLock?<Lock size={14}/>:<LockOpen size={14}/>}{canLock?'锁定':'解锁'}</button>
        <button disabled={!selected.length} onClick={()=>run('hide',selected)}><EyeOff size={15}/>隐藏</button>
        {grouped&&<button onClick={()=>run('ungroup',selected)}>解除分组</button>}
        <button disabled={!canLock} onClick={()=>setPanel('delete')}><Trash2 size={15}/>删除</button>
      </div>}
      {panel==='practice'&&<div className="ca-tools">
        <button disabled={!live.length} onClick={()=>exercise('recall')}>遮住内容 · 补全表格</button>
        <button disabled={!links.length} onClick={()=>exercise('reconnect')}>重连关系 · {links.length}</button>
        <small>{links.length?'按箭头方向重新连接，再对照原图。':'先选两块板书，点「连线」建立关系。'}</small>
      </div>}
      {panel==='note'&&<form onSubmit={e=>{e.preventDefault();patch({notes:{...state.notes,[noteId]:text.trim()}});setPanel(undefined);}}>
        <small>{name(noteId)}</small>
        <textarea autoFocus aria-label="批注内容" placeholder="记录你的理解，跟随板书移动…" rows={3} maxLength={600} value={text} onChange={e=>setText(e.target.value)}/>
        <button type="submit" className="cr-solid">保存批注</button>
      </form>}
      {panel==='link'&&edge&&<form onSubmit={e=>{
        e.preventDefault();
        const old=originalEdge.current;
        const remaining=state.links?.filter(item=>!old||!visibleLink(old,item));
        patch({links:connect({links:remaining},edge.source,edge.target,text)});
        setPanel(undefined);
      }}>
        <small>{name(edge.source)} → {name(edge.target)}</small>
        <input autoFocus value={text} aria-label="关系名称" placeholder="例如，对比、前提、实验支持" maxLength={42} onChange={e=>setText(e.target.value)}/>
        <button className="cr-solid" type="submit">保存连线</button>
        <button type="button" onClick={()=>setEdge({...edge,source:edge.target,target:edge.source})}>反向</button>
        {links.some(l=>visibleLink(l,edge))&&<button type="button" onClick={()=>{patch({links:state.links?.filter(e=>!visibleLink(e,edge))});setPanel(undefined);}}>删除连线</button>}
      </form>}
      {panel==='delete'&&<><p>将删除选中板书和关联的练习进度。锁定的板书和已放进我的讲义的练习会保留。可以撤销。</p><button className="cr-solid" onClick={()=>run('delete',selected)}>确认删除</button></>}
      {panel==='clear'&&<><p>清除本课堂的全部手写批注？</p><button className="cr-solid" onClick={()=>{patch({strokes:[]});setPanel(undefined);}}>确认清除</button></>}
    </div>}
  </div>;
}

export function Atlas(props:Props){
  return <ReactFlowProvider key={props.room.id}><Stage {...props}/></ReactFlowProvider>;
}
