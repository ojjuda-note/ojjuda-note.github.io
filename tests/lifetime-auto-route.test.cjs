const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const read=name=>fs.readFileSync('ops/android-apps/app/src/lifetime/java/kr/ojjuda/lifetime/'+name+'.java','utf8');
const recording=read('recording/Recording');
const access=read('recording/WalkAccess');
test('location is opt-in, with precise permission and activity-only recovery',()=>{
 assert.match(access,/getBoolean\(ROUTE,false\)/);
 assert.match(access,/routeEnabled\(c\)&&Recording.alertsEnabled\(c\)[\s\S]*ACCESS_FINE_LOCATION/);
 assert.match(access,/if\(c instanceof android.app.Activity\)ensureRoute/);
 assert.doesNotMatch(read('recording/WalkBootReceiver'),/PathService|ensureRoute/);
 assert.match(read('LauncherActivity'),/setNegativeButton\("나중에",\(d,w\)->finishRoute\(false\)/);
 assert.match(recording,/intent==null \|\| !WalkAccess.routeAllowed/);
 assert.match(read('recording/TrackingActivity'),/WalkAccess.route\(this,false\);stopService/);
});
test('one recording notification, independent controls and survivor refresh',()=>{
 assert.match(recording,/int code=NOTICE;/);
 assert.match(recording,/notify\(NOTICE,/);
 assert.match(recording,/if\(walk\)b.addAction\(stopAction\(true\)\)/);
 assert.match(recording,/if\(gps\)b.addAction\(stopAction\(false\)\)/);
 assert.match(recording,/if\(walk\)WalkAccess.pause\(this\);else WalkAccess.route\(this,false\)/);
 assert.match(recording,/remaining\?STOP_FOREGROUND_DETACH:STOP_FOREGROUND_REMOVE/);
 assert.match(recording,/if\(remaining\)refreshShared/);
});
test('compact notice shows steps and kilometres without a second line',()=>{
 assert.match(recording,/setContentTitle\(stepSummaryTitle\(this\)\)/);
 assert.doesNotMatch(recording,/setContentText|탭하면|측정 중/);
 assert.ok(recording.includes('"%,d걸음 · %.2f km",n,n*strideCm(c)/100000.0'));
});

test('ongoing recording uses a new badge-free channel without overriding a blocked legacy channel',()=>{
 assert.match(recording,/LEGACY_CHANNEL="lifetime_recordings_v1"/);
 assert.match(recording,/CHANNEL="lifetime_recordings_v2"/);
 assert.match(recording,/if\(ch==null\)ch=m\.getNotificationChannel\(LEGACY_CHANNEL\);[\s\S]*?IMPORTANCE_NONE\)return false/);
 assert.match(recording,/if\(m\.getNotificationChannel\(CHANNEL\)!=null\)return;/);
 assert.match(recording,/if\(legacy!=null && legacy\.getImportance\(\)==NotificationManager\.IMPORTANCE_NONE\)return;/);
 assert.match(recording,/new NotificationChannel\(CHANNEL,[\s\S]*?legacy\.getImportance\(\)\);[\s\S]*?ch\.setShowBadge\(false\);[\s\S]*?m\.createNotificationChannel\(ch\);/);
 assert.match(recording,/ch\.setSound\(legacy\.getSound\(\),legacy\.getAudioAttributes\(\)\)/);
 assert.match(recording,/ch\.enableVibration\(legacy\.shouldVibrate\(\)\)/);
 assert.doesNotMatch(recording,/deleteNotificationChannel\(/);
 assert.match(recording,/ensureRecordingChannel\(m\);[\s\S]*?if\(!alertsEnabled\(this\)\)/);
 assert.match(recording,/new Notification\.Builder\(this,CHANNEL\)/);
 assert.match(recording,/\.setOngoing\(true\)\.setOnlyAlertOnce\(true\)/);
});
