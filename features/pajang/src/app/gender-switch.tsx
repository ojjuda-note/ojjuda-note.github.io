import {useId, useRef, useState, type PointerEvent} from "react";

export type Gender = "male"|"all"|"female";
const genderOptions = [
  {value:"male", label:"남성의 선택"},
  {value:"all", label:"성별 전체"},
  {value:"female", label:"여성의 선택"},
] as const;

export default function GenderSwitch({value,onChange}:{value:Gender;onChange:(next:Gender)=>void}) {
  const groupName="answer-gender-"+useId();
  const start=useRef<{id:number;x:number;y:number;dragging:boolean}|null>(null);
  const suppressClick=useRef(false);
  const [preview,setPreview]=useState<Gender|null>(null);
  const lit=preview??value;
  function position(e:PointerEvent<HTMLDivElement>):Gender {
    const rect=e.currentTarget.getBoundingClientRect();
    const index=Math.max(0,Math.min(2,Math.floor((e.clientX-rect.left)/rect.width*3)));
    return genderOptions[index].value;
  }
  function cancel(){start.current=null;setPreview(null);}
  return <div className="answer-genders" data-position={lit} role="radiogroup" aria-label="선택한 사람의 성별"
    onPointerDown={e=>{
      if (!e.isPrimary||e.button!==0) return;
      suppressClick.current=false;start.current={id:e.pointerId,x:e.clientX,y:e.clientY,dragging:false};
    }}
    onPointerMove={e=>{
      const p=start.current;if (!p||p.id!==e.pointerId) return;
      if (!p.dragging) {
        const dx=Math.abs(e.clientX-p.x),dy=Math.abs(e.clientY-p.y);
        if (dy>6 && dy>dx){cancel();return;}
        if (dx<6) return;
        p.dragging=true;e.currentTarget.setPointerCapture(e.pointerId);
      }
      setPreview(position(e));
    }}
    onPointerUp={e=>{
      const p=start.current;if (!p||p.id!==e.pointerId) return;
      if (p.dragging) {
        const next=position(e);suppressClick.current=true;
        e.currentTarget.querySelector<HTMLInputElement>('input[value="'+next+'"]')?.focus({preventScroll:true});
        onChange(next);
      }
      cancel();
    }}
    onPointerCancel={cancel} onLostPointerCapture={e=>{if(e.target===e.currentTarget)cancel();}}
    onClickCapture={e=>{if(e.detail && suppressClick.current){e.preventDefault();e.stopPropagation();suppressClick.current=false;}}}>
    {genderOptions.map(option=><label key={option.value} className={"answer-gender "+option.value} data-lit={lit===option.value}>
      <input type="radio" name={groupName} value={option.value} aria-label={option.label}
        checked={value===option.value} onChange={()=>onChange(option.value)}/><span aria-hidden="true"/><small className="answer-gender-label">{option.value==="male"?"남성":option.value==="female"?"여성":"전체"}</small>
    </label>)}
  </div>;
}
