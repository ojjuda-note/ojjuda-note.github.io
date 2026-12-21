package kr.ojjuda.lifetime;

/** Deterministic JVM checks, independent of Android SDK, binder, or real health data. */
final class DeviceChannelCheck implements DeviceChannel.Transport {
    int validations,requests,hellos,delay;
    boolean validationAccepted=true,requestAccepted=true,helloAccepted=true;
    long time;
    Runnable pending;
    final DeviceChannel channel=new DeviceChannel(this);

    public boolean validate(){validations++;return validationAccepted;}
    public boolean request(){requests++;return requestAccepted;}
    public boolean hello(){hellos++;return helloAccepted;}
    public void later(Runnable task,int delayMs){
        check(pending==null,"at most one timer");
        check(delayMs>0&&delayMs<=30000,"bounded retry interval");
        pending=task;delay=delayMs;
    }
    public void cancel(Runnable task){if(pending==task)pending=null;}
    public long now(){return time;}
    void tick(){
        check(pending!=null,"retry remains scheduled");
        Runnable run=pending;
        pending=null;time+=delay;run.run();
    }
    static void check(boolean ok,String detail){if(!ok)throw new AssertionError(detail);}

    static void origins(){
        for(String good:new String[]{"https://ojjuda.kr","https://ojjuda.kr/","HTTPS://OJJUDA.KR:443/"})
            check(DeviceChannel.trustedOrigin(good),"trusted "+good);
        for(String bad:new String[]{null,"null","https://ojjuda.kr.evil.test","https://evil.test@ojjuda.kr",
            "https://ojjuda.kr@evil.test","https://ojjuda.kr:444","http://ojjuda.kr","https://ojjuda.kr/lifetime/",
            "https://ojjuda.kr/?q=1","https://ojjuda.kr/#x","https://ojjuda.kr.","https://ojjuda.kr%2fevil.test",
            "https:ojjuda.kr","android-app://kr.ojjuda.lifetime","file:///","https://","https://ojjuda.kr:bad"})
            check(!DeviceChannel.trustedOrigin(bad),"reject wrong/opaque origin");
    }
    static void callbackOrder(){
        // Both validation/FINISHED orders, omitted navigation callbacks, and
        // early READY are safe: the handshake cannot precede a verified request.
        for(int order=0;order<4;order++){
            DeviceChannelCheck t=new DeviceChannelCheck();DeviceChannel c=t.channel;
            c.start(true);
            if(order==0)c.navigationFinished();
            if(order==1)c.navigationStarted();
            if(order==2)c.connected();
            check(t.requests==0&&t.hellos==0&&!c.ready(),"no unverified channel");
            c.validate(true);
            if(order==1)c.navigationFinished();
            if(order!=2)c.connected();
            check(t.requests>=1&&t.hellos==1&&c.ready(),"ready regardless of order or missing navigation");
            check(c.acknowledge(),"ticket can acknowledge verified port");
            c.validate(true);
            check(c.ready(),"duplicate validation cannot reset");
        }
    }
    static void timeouts(){
        DeviceChannelCheck t=new DeviceChannelCheck();DeviceChannel c=t.channel;
        t.validationAccepted=false;c.start(true);
        check(t.delay==2000,"rejected validate retries promptly");
        t.tick();t.validationAccepted=true;
        for(int i=0;i<9;i++)t.tick();
        check(t.validations==11&&t.requests==0&&!c.ready(),"validation missing callback retries indefinitely, fail closed");
        c.validate(false);t.tick();
        check(!c.ready()&&t.requests==0,"negative DAL still fail closed");
        c.validate(true);
        t.requestAccepted=false;
        for(int i=0;i<10;i++)t.tick();
        check(t.requests==11&&t.hellos==0,"rejected request remains retryable");
        t.requestAccepted=true;
        for(int i=0;i<10;i++)t.tick();
        check(t.requests==21&&!c.ready(),"accepted requests with lost callback still retry");
        t.helloAccepted=false;c.connected();
        check(!c.ready(),"failed hello cannot authenticate");
        t.helloAccepted=true;t.tick();c.connected();
        check(c.ready(),"new port after failed hello");
        int requests=t.requests;
        t.tick(); // No ticket reply despite a successful hello.
        check(t.requests==requests+1&&!c.ready(),"no reply replaces port");
        c.connected();c.acknowledge();
        check(c.ready(),"recovery after delayed port");
        int before=c.generation();
        c.connected();
        check(c.generation()>before&&c.ready(),"late READY reauthenticates replacement");
        c.acknowledge();c.failed();
        check(!c.ready(),"failed response invalidates old port");
        c.connected();check(c.ready(),"failed response reconnects");
    }
    static void lifecycle(){
        DeviceChannelCheck t=new DeviceChannelCheck();DeviceChannel c=t.channel;
        c.start(true);c.validate(true);c.connected();c.acknowledge();
        Runnable stale=t.pending;int old=c.generation();
        c.navigationStarted();
        check(!c.ready()&&c.generation()>old,"navigation invalidates old reads");
        int requests=t.requests;stale.run();check(t.requests==requests,"cancelled retry cannot run");
        check(t.delay<=1500,"missing FINISHED has a short fallback");
        c.navigationFinished();
        check(t.requests==requests+1,"request a port for the new document");
        c.connected();c.acknowledge();check(c.ready(),"reload reconnect");
        c.navigationStarted();t.tick();c.connected();
        check(t.delay<2500,"unanswered hello retries before the web timeout");
        c.navigationFinished();
        check(t.delay<=500,"early port must not strand the loaded document");
        t.tick();c.connected();check(c.acknowledge(),"fresh port after lost early hello");
        c.navigationFinished();check(!c.ready(),"FINISHED without STARTED invalidates connected page");
        c.connected();c.acknowledge();
        old=c.generation();t.tick();
        check(c.generation()>old&&!c.ready(),"silent lost port watchdog");
        c.connected();c.acknowledge();c.hidden();
        check(t.delay==30000,"hidden retry slows instead of permanently stopping");
        t.tick();check(!c.ready(),"hidden/dropped tab event recovers");
        c.shown();c.connected();c.acknowledge();check(c.ready(),"foreground recovery");
        c.navigationFailed();check(!c.ready(),"aborted navigation clears state");
        c.connected();c.acknowledge();
        c.validate(false);check(!c.ready(),"revoked validation blocks immediately");
        int before=t.requests;c.connected();
        check(t.requests==before&&!c.ready(),"late READY after revoke never allows data");
        c.stop();stale=t.pending;c.start(true);
        check(stale==null&&t.requests==before&&!c.ready(),"new session does not inherit verification");
        c.validate(true);c.connected();check(c.ready(),"new session can verify independently");
        stale=t.pending;c.stop();stale.run();
        check(!c.ready()&&t.pending==null,"teardown cancels pending timer");
    }
    public static void main(String[] args){
        origins();callbackOrder();timeouts();lifecycle();
        System.out.println("ok");
    }
}
