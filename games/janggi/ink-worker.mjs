import {inkArmy} from './ink-battle.mjs?v=20270102-jg29';
import {frameAt} from './cinema-time.mjs?v=20270102-jg29';
let draw;
self.onmessage=({data})=>{
 try{
  if(typeof data!=='number'){
   const {width,height,top,color,film,take,first,step}=data;
   const band=new OffscreenCanvas(width,height),ctx=band.getContext('2d');
   const render=inkArmy(width,color);
   draw=id=>{
    render(ctx,frameAt(film,first+id*step).pose,take,top);
    const frame=band.transferToImageBitmap();
    self.postMessage({id,frame},[frame]);
   };
  }else draw(data);
 }catch{self.postMessage(null);self.close()}
};
