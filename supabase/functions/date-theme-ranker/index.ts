// Public site endpoint. Deploy with verify_jwt=false. Only the project's publishable keys are accepted.
import {configuredKeys,createHandler} from './handler.mjs';

declare const Supabase: {ai:{Session:new(name:string)=>{
  run(text:string,options:{mean_pool:boolean;normalize:boolean}):Promise<number[]>
}}};
let model: InstanceType<typeof Supabase.ai.Session> | undefined;
const publicKeys=configuredKeys(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')||'{}');
Deno.serve(createHandler({publicKeys,embed:async(text:string)=>{
  model??=new Supabase.ai.Session('gte-small');
  return await model.run(text,{mean_pool:true,normalize:true});
}}));
