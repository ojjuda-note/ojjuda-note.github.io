const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
test('Android channel waits for verification, retries lost messages and cancels stale retries',t=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'lifetime-channel-'));
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const file=path.join(tmp,'Check.java');
 const source=fs.readFileSync(path.join(__dirname,'../ops/android-apps/app/src/lifetime/java/kr/ojjuda/lifetime/DeviceChannel.java'),'utf8');
 fs.writeFileSync(file,`class Check implements DeviceChannel.Transport {
  int calls,hellos;
  Runnable pending;
  public boolean request(){return ++calls!=1;}
  public boolean hello(){return ++hellos!=1;}
  public void later(Runnable task,int delayMs){pending=task;}
  static void check(boolean ok){if(!ok)throw new AssertionError();}
  public static void main(String[] args){
   Check t=new Check(); DeviceChannel c=new DeviceChannel(t);
   c.loaded();check(t.calls==0);c.validate(true);check(t.calls==1);
   t.pending.run();check(t.calls==2);c.connected();check(!c.ready());
   t.pending.run();c.connected();check(c.ready());
   t.pending.run();check(t.calls==4);c.connected();c.acknowledge();
   t.pending.run();check(t.calls==4&&c.ready());
   c.failed();check(!c.ready()&&t.calls==5);
   Runnable stale=t.pending;c.reset();stale.run();c.connected();check(!c.ready()&&t.calls==5);
   c.loaded();check(t.calls==6);c.validate(false);t.pending.run();check(!c.ready()&&t.calls==6);
   c.validate(true);c.loaded();for(int i=0;i<10;i++)t.pending.run();
   check(t.calls==10);System.out.println("ok");
  }
 }`+source.replace(/^package[^;]+;/,''));
 assert.equal(execFileSync('java',[file],{encoding:'utf8'}).trim(),'ok');
});
