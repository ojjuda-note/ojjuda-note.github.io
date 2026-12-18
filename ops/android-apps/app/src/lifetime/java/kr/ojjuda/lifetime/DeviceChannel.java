package kr.ojjuda.lifetime;

/** Main-thread state for one verified page. Never reuse a port across navigations. */
final class DeviceChannel {
    interface Transport {
        boolean request();
        boolean hello();
        void later(Runnable task,int delayMs);
    }
    private final Transport transport;
    private boolean verified,loaded,waiting,ready,acknowledged;
    private int epoch,attempt;
    DeviceChannel(Transport transport){this.transport=transport;}
    void reset(){
        epoch++;attempt=0;loaded=waiting=ready=acknowledged=false;
    }
    void validate(boolean ok){
        verified=ok;
        if(!ok){reset();return;}
        connect();
    }
    void loaded(){loaded=true;connect();}
    boolean ready(){return verified&&loaded&&ready;}
    void connected(){
        if(!waiting||!verified||!loaded)return;
        waiting=false;
        ready=true;
        if(!transport.hello())ready=false;
    }
    void acknowledge(){
        if(!ready())return;
        acknowledged=true;attempt=0;epoch++;
    }
    void failed(){
        if(!ready())return;
        ready=acknowledged=false;
        connect();
    }
    private void connect(){
        if(!verified||!loaded||waiting||ready||attempt>=4)return;
        int generation=++epoch;
        int delay=1000<<attempt++;
        waiting=true;
        if(!transport.request())waiting=false;
        transport.later(()->{
            if(epoch!=generation||acknowledged)return;
            // An accepted request can still lose its callback or first message.
            if(attempt<4){waiting=ready=false;connect();}
        },delay);
    }
}
