import * as ort from './runtime/ort.wasm.min.mjs';
ort.env.wasm.numThreads=1;
ort.env.wasm.proxy=false;
ort.env.wasm.wasmPaths=new URL('./runtime/',import.meta.url).href;
let session;
self.onmessage=async({data})=>{
  try{
    if(!session){
      self.postMessage({phase:'model'});
      session=await ort.InferenceSession.create(new URL('./runtime/migan.onnx',import.meta.url).href,{executionProviders:['wasm'],graphOptimizationLevel:'all'});
    }
    self.postMessage({phase:'run'});
    const n=512*512,original=new Uint8Array(data.pixels),mask=new Uint8Array(data.mask),planar=new Uint8Array(n*3);
    for(let i=0;i<n;i++){planar[i]=original[i*4];planar[n+i]=original[i*4+1];planar[2*n+i]=original[i*4+2];}
    const img=new ort.Tensor('uint8',planar,[1,3,512,512]),holes=new ort.Tensor('uint8',mask,[1,1,512,512]);
    let result;
    try{
      result=await session.run({image:img,mask:holes});const output=result.result.data;
      for(let i=0;i<n;i++){original[i*4]=output[i];original[i*4+1]=output[i+n];original[i*4+2]=output[i+2*n];}
      self.postMessage({pixels:original.buffer},[original.buffer]);
    }finally{img.dispose();holes.dispose();result?.result.dispose();}
  }catch(error){self.postMessage({error:String(error?.message||error)});}
};
