export const $=id=>document.getElementById(id);
export function el(tag,text,className){
 const node=document.createElement(tag);
 if(text!==undefined)node.textContent=text;
 if(className)node.className=className;
 return node;
}
export function link(label,href,className){
 const a=el('a',label,className);a.href=href;return a;
}
export function sourceLink(label,href){
 const a=link(label,href,'original');a.target='_blank';a.rel='noopener noreferrer';return a;
}
export function photo(src,description){
 const image=new Image();image.src=src;image.alt=description;return image;
}
export async function asset(path){
 const response=await fetch('./assets/'+path);
 if(!response.ok)throw Error(path);
 return response.json();
}
export function fail(message,back){
 const root=$('page');root.replaceChildren(el('h1',message),link('목록으로',back,'action'));
}
