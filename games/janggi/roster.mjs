// A snapshot of a real position. No previous turns, names or account data.
const order=['K','R','C','H','E','A','P'];
const names=['궁','차','포','마','상','사','졸'];

function sideTable({id,name,score,letters,remaining,lost},other){
 const pieces=order.map((p,i)=>{
  const label=i===6&&id==='h'?'병':names[i];
  return '<th scope="col"><span aria-hidden="true">'+letters[p]+'</span>'+label+'</th>';
 }).join('');
 function counts(title,list){
  return '<tr><th scope="row">'+title+'</th>'+order.map(p=>{
   const n=list.filter(key=>key.toUpperCase()===p).length;
   return n?'<td>'+n+'</td>':'<td class="jg-none">0</td>';
  }).join('')+'</tr>';
 }
 return '<section data-side="'+id+'"><h3>'+name+' · 남은 말 '+remaining.length+'개 <span>'+score+'점</span></h3>'+
  '<table aria-label="'+name+' 기물 수"><thead><tr><th scope="col">'+name+'</th>'+pieces+
  '</tr></thead><tbody>'+counts('남음',remaining)+counts(other.name+(other.id==='h'?'이':'가')+' 잡음',lost)+'</tbody></table></section>';
}

export function roster(root,[near,far]){
 const dialog=document.createElement('dialog');
 dialog.className='jg-lesson jg-roster';
 dialog.setAttribute('aria-label','기물 현황');
 dialog.innerHTML='<header><strong>기물 현황</strong><button type="button" class="btn">닫기</button></header>'+
   sideTable(near,far)+sideTable(far,near)+
   '<p>차 13점 · 포 7점 · 마 5점 · 상과 사 3점 · 졸과 병 2점</p>'+
   '<p>빨강 한의 점수에는 후수 보정 1.5점이 포함돼요.</p>';
 dialog.querySelector('button').onclick=()=>dialog.close();
 dialog.onclose=()=>dialog.remove();
 // Removed with the position on a capture, undo, new match or disconnect.
 root.append(dialog);
 dialog.showModal();
}
