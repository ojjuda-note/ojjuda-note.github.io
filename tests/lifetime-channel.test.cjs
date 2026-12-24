const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=path.join(__dirname,'../ops/android-apps');
test('Android channel verifies canonical origin, recovers from missing callbacks, reloads, failed sends and session replacement',t=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'lifetime-channel-'));
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const file=path.join(tmp,'DeviceChannelCheck.java');
 const source=fs.readFileSync(path.join(root,'app/src/lifetime/java/kr/ojjuda/lifetime/DeviceChannel.java'),'utf8').replace(/^package[^;]+;/,'');
 const harness=fs.readFileSync(path.join(root,'scripts/DeviceChannelCheck.java'),'utf8').replace(/^package[^;]+;/,'');
 // Single-file Java source launcher works with JDK 17+ including a runtime
 // with jdk.compiler but no standalone javac executable.
 const imports=source.match(/^import .*;$/gm)||[];
 fs.writeFileSync(file,imports.join('\n')+'\n'+harness+'\n'+source.replace(/^import .*;$/gm,''));
 assert.equal(execFileSync('java',[file],{encoding:'utf8'}).trim(),'ok');
});
test('Android launcher pins Chrome, uses task-scoped sessions, and resets verification on binder teardown',()=>{
 const source=fs.readFileSync(path.join(root,'app/src/lifetime/java/kr/ojjuda/lifetime/LauncherActivity.java'),'utf8');
 assert.match(source,/client\.newSession\(callback,SessionStore\.makeSessionId\(getTaskId\(\)\)\)/);
 assert.match(source,/session\.requestPostMessageChannel\(ORIGIN,ORIGIN,new Bundle\(\)\)/);
 assert.match(source,/session\.validateRelationship\(CustomTabsService\.RELATION_USE_AS_ORIGIN,ORIGIN,null\)/);
 assert.match(source,/relation!=CustomTabsService\.RELATION_USE_AS_ORIGIN/);
 assert.match(source,/DeviceChannel\.trustedOrigin\(/);
 assert.match(source,/generation==callbackGeneration/);
 assert.match(source,/requestSession==callbackGeneration[\s\S]*requestPage==channel\.generation\(\)/);
 assert.match(source,/message\.startsWith\(ticket\+"\|"\)/);
 assert.doesNotMatch(source,/protected Uri getLaunchingUrl\(\)/,'standard fallback must not add a native ticket');
 assert.match(source,/channel\.stop\(\);\s*session=null;browser=null;/);
 const gradle=fs.readFileSync(path.join(root,'app/build.gradle.kts'),'utf8');
 assert.match(gradle,/if \(app == "lifetime"\) "19" else "5"/);
 assert.match(gradle,/if \(app == "lifetime"\) "2\.0\.10" else "1\.0\.3"/);
 assert.match(gradle,/isMinifyEnabled = false/);
});
