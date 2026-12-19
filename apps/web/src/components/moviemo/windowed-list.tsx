'use client';
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { rowOffsets, visibleRows } from '@/lib/virtual-window';
import styles from './windowed-list.module.css';

function scrollParent(node: HTMLElement): HTMLElement | Window {
  for (let el = node.parentElement; el; el = el.parentElement) {
    // Dialogs mount closed; their computed overflow is not reliable until showModal().
    if (el.tagName === 'DIALOG' || /(auto|scroll)/.test(getComputedStyle(el).overflowY)) return el;
  }
  return window;
}
/** Use the existing scroll container (dialog, page or picker); never fetch on scroll. */
export function WindowedList<T>({ items, itemKey, estimate, renderItem, label }: {
  items: T[]; itemKey: (item:T)=>string; estimate:number;
  renderItem:(item:T,index:number)=>ReactNode; label:string;
}) {
  const root=useRef<HTMLDivElement>(null), scroller=useRef<HTMLElement|Window>(null);
  const lastScrollAt=useRef(0);
  const [heights,setHeights]=useState<ReadonlyMap<string,number>>(()=>new Map());
  const [viewport,setViewport]=useState({top:0,height:600});
  const [focused,setFocused]=useState<string|null>(null);
  const keys=useMemo(()=>items.map(itemKey),[items,itemKey]);
  const indexes=useMemo(()=>new Map(keys.map((key,index)=>[key,index])),[keys]);
  const offsets=useMemo(()=>rowOffsets(keys,heights,estimate),[keys,heights,estimate]);
  const offsetsRef=useRef(offsets), indexesRef=useRef(indexes), viewportRef=useRef(viewport);
  useLayoutEffect(()=>{offsetsRef.current=offsets;indexesRef.current=indexes;viewportRef.current=viewport;},[offsets,indexes,viewport]);
  useLayoutEffect(()=>{
    const node=root.current; if(!node)return;
    const parent=scrollParent(node); scroller.current=parent;
    function update(){
      if(!node)return;
      const top=node.getBoundingClientRect().top;
      const parentTop=parent instanceof HTMLElement?parent.getBoundingClientRect().top+parent.clientTop:0;
      const height=parent instanceof HTMLElement?parent.clientHeight:window.innerHeight;
      const next={top:parentTop-top,height};
      setViewport(old=>old.top===next.top&&old.height===next.height?old:next);
    }
    const onScroll=()=>{lastScrollAt.current=performance.now();update();};
    update(); parent.addEventListener('scroll',onScroll,{passive:true}); window.addEventListener('resize',update);
    const observer=new ResizeObserver(update);observer.observe(node);if(parent instanceof HTMLElement)observer.observe(parent);
    return()=>{parent.removeEventListener('scroll',onScroll);window.removeEventListener('resize',update);observer.disconnect();};
  },[]);
  const measured=useCallback((key:string,height:number)=>{
    const index=indexesRef.current.get(key); if(index===undefined||height<=0)return;
    const oldHeight=offsetsRef.current[index+1]-offsetsRef.current[index];
    if(Math.abs(oldHeight-height)<1)return;
    // Preserve the visible anchor when a previously estimated row above it is measured.
    if(performance.now()-lastScrollAt.current>150 && offsetsRef.current[index+1]<viewportRef.current.top){
      const parent=scroller.current;
      if(parent instanceof HTMLElement)parent.scrollTop+=height-oldHeight;
      else if(parent)window.scrollBy({top:height-oldHeight,behavior:'instant'});
    }
    setHeights(previous=>{if(previous.get(key)===height)return previous;const next=new Map(previous);next.set(key,height);return next;});
  },[]);
  const range=visibleRows(offsets,viewport.top,viewport.height);
  const shown=Array.from({length:range.end-range.start},(_,i)=>range.start+i);
  const focusIndex=focused===null?undefined:indexes.get(focused);
  if(focusIndex!==undefined&&!shown.includes(focusIndex))shown.push(focusIndex);
  shown.sort((a,b)=>a-b);
  return <div ref={root} className={styles.space} style={{height:offsets.at(-1)??0}} role="list" aria-label={label} data-virtual-count={items.length}
    onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setFocused(null);}}>
    {shown.map(index=><MeasuredRow key={keys[index]} rowKey={keys[index]} index={index} count={items.length} top={offsets[index]} onMeasure={measured} onFocus={setFocused}>{renderItem(items[index],index)}</MeasuredRow>)}
  </div>;
}
function MeasuredRow({rowKey,index,count,top,onMeasure,onFocus,children}:{rowKey:string;index:number;count:number;top:number;onMeasure:(key:string,height:number)=>void;onFocus:(key:string)=>void;children:ReactNode}){
  const ref=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{const node=ref.current;if(!node)return;const measure=()=>onMeasure(rowKey,node.getBoundingClientRect().height);measure();const observer=new ResizeObserver(measure);observer.observe(node);return()=>observer.disconnect();},[rowKey,onMeasure]);
  return <div ref={ref} role="listitem" aria-posinset={index+1} aria-setsize={count} className={styles.row} style={{transform:`translateY(${top}px)`}} onFocusCapture={()=>onFocus(rowKey)}>{children}</div>;
}
