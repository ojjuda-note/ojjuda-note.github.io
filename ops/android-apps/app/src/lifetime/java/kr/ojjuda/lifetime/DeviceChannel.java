package kr.ojjuda.lifetime;

import java.net.URI;
import java.net.URISyntaxException;

/**
 * One main-thread state machine per Custom Tabs session. A verified relationship belongs
 * to the session, not the page. A page/port replacement must invalidate pending reads.
 * Neither a successful IPC return nor a navigation callback proves a port is usable.
 */
final class DeviceChannel {
    interface Transport {
        boolean validate();
        boolean request();
        boolean hello();
        void later(Runnable task,int delayMs);
        void cancel(Runnable task);
        long now();
    }

    private static final int MAX_RETRY_MS=30000, HELLO_WAIT_MS=1800, IDLE_MS=25000;
    private final Transport transport;
    private boolean active,visible,verified,accepted,readySeen,helloSent,acknowledged,navigating;
    private int validationAttempts,channelAttempts,generation;
    private long lastActivity;
    private Runnable timer;

    DeviceChannel(Transport transport){this.transport=transport;}

    /** Accept only the canonical HTTPS origin, with optional default port/root slash. */
    static boolean trustedOrigin(String value){
        if(value==null)return false;
        try{
            URI uri=new URI(value);
            String path=uri.getRawPath();
            return !uri.isOpaque() && "https".equalsIgnoreCase(uri.getScheme())
                && "ojjuda.kr".equalsIgnoreCase(uri.getHost()) && uri.getRawUserInfo()==null
                && (uri.getPort()==-1||uri.getPort()==443)
                && (path==null||path.isEmpty()||"/".equals(path))
                && uri.getRawQuery()==null && uri.getRawFragment()==null;
        }catch(URISyntaxException error){return false;}
    }

    /** A new binding/session may never inherit another session's DAL verification. */
    void start(boolean shown){
        stop();
        active=true;visible=shown;
        kick();
    }
    void stop(){
        cancel();
        active=visible=verified=navigating=false;
        validationAttempts=0;
        resetPage();
    }
    int generation(){return generation;}

    private void resetPage(){
        generation++;
        accepted=readySeen=helloSent=acknowledged=false;
        channelAttempts=0;
        lastActivity=0;
    }

    // A missing FINISHED event cannot block a connection. A lone FINISHED event
    // may be a reload with no STARTED; replace an already usable port in that case.
    void navigationStarted(){
        if(!active)return;
        resetPage();
        navigating=true;
        // Chrome may still deliver a port to the departing page at STARTED.
        // FINISHED normally opens the new port; keep a fallback for lost events.
        if(verified)schedule(1200);else kick();
    }
    void navigationFinished(){
        if(!active)return;
        if(!navigating && acknowledged)resetPage();
        navigating=false;
        if(!acknowledged){
            if(helloSent)schedule(450);
            else kick();
        }
    }
    void navigationFailed(){
        if(!active)return;
        resetPage();
        navigating=false;
        kick();
    }

    void hidden(){
        visible=false;
        // Missing TAB_SHOWN must not permanently strand the channel; retry
        // slowly while hidden and immediately on a normal foreground event.
        schedule(MAX_RETRY_MS);
    }
    void shown(){
        if(!active)return;
        visible=true;
        if(acknowledged && transport.now()-lastActivity>=IDLE_MS)resetPage();
        if(helloSent&&!acknowledged)schedule(HELLO_WAIT_MS);
        else kick();
    }

    void validate(boolean ok){
        if(!active)return;
        if(!ok){
            verified=false;
            resetPage();
            schedule(delay(Math.max(1,validationAttempts)));
            return;
        }
        // A duplicate successful callback must not disrupt a healthy connection.
        if(verified)return;
        verified=true;
        validationAttempts=0;
        kick();
    }

    void connected(){
        if(!active)return;
        // Remember early/late callbacks independently of loading or an individual
        // IPC timeout. No hello/read is allowed until this session is verified AND
        // a request with the pinned source/target origin has been accepted.
        if(acknowledged){
            // A later READY may describe a replacement port from a delayed
            // request. Authenticate it again, discarding old in-flight reads.
            generation++;
            acknowledged=helloSent=false;
        }
        readySeen=true;
        if(verified&&accepted)sendHello();
    }

    boolean ready(){return active&&verified&&accepted&&readySeen&&helloSent;}
    boolean acknowledge(){
        if(!ready())return false;
        lastActivity=transport.now();
        if(!acknowledged){
            acknowledged=true;
            channelAttempts=0;
            schedule(IDLE_MS);
        }
        return true;
    }
    void failed(){
        if(!ready())return;
        resetPage();
        kick();
    }

    private void sendHello(){
        if(!active||!verified||!accepted||!readySeen||acknowledged)return;
        helloSent=transport.hello();
        // Re-request the port after an unsuccessful send or missing ticket reply.
        if(!helloSent){generation++;accepted=readySeen=false;}
        schedule(helloSent?(channelAttempts<=2?HELLO_WAIT_MS:Math.min(10000,delay(channelAttempts))):delay(Math.max(1,channelAttempts)));
    }
    private void kick(){
        cancel();
        if(active){if(visible)attempt();else schedule(MAX_RETRY_MS);}
    }

    private void attempt(){
        if(!active)return;
        if(!verified){
            // A false return, a dropped callback, and a negative DAL result all
            // retry. Only an explicit positive callback allows a channel request.
            validationAttempts=Math.min(validationAttempts+1,16);
            boolean submitted=transport.validate();
            schedule(submitted?Math.max(4000,delay(validationAttempts)):delay(validationAttempts));
            return;
        }
        if(acknowledged){
            long remaining=IDLE_MS-(transport.now()-lastActivity);
            if(remaining>0){schedule((int)remaining);return;}
            // Reload, Chrome process recovery or a silently lost port without a
            // navigation callback: no ticket activity means the port is stale.
            resetPage();
        }
        if(helloSent){
            // Our hello did not produce a ticketed reply. Never reuse this port.
            generation++;
            accepted=readySeen=helloSent=false;
        }
        channelAttempts=Math.min(channelAttempts+1,16);
        boolean submitted=transport.request();
        accepted|=submitted;
        if(accepted&&readySeen){sendHello();return;}
        // An accepted request alone is not success: wait, then keep retrying at
        // a capped interval for as long as the visible TWA session lives.
        schedule(delay(channelAttempts));
    }

    private static int delay(int attempts){
        return Math.min(MAX_RETRY_MS,2000<<Math.min(4,Math.max(0,attempts-1)));
    }
    private void cancel(){
        if(timer!=null){transport.cancel(timer);timer=null;}
    }
    private void schedule(int delayMs){
        cancel();
        if(!active)return;
        if(!visible)delayMs=Math.max(MAX_RETRY_MS,delayMs);
        // The identity check also rejects a cancelled callback that was already
        // dequeued before a navigation, teardown, or replacement.
        Runnable next=new Runnable(){
            @Override public void run(){
                if(timer!=this)return;
                timer=null;
                attempt();
            }
        };
        timer=next;
        transport.later(next,delayMs);
    }
}
