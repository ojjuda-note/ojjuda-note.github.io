package kr.framenote.camera;

import android.speech.tts.TextToSpeech;
import android.view.HapticFeedbackConstants;
import android.view.View;
import java.util.Locale;

/** Deliberate, spaced cues keep small frame-to-frame changes silent. */
final class FramingFeedback {
    private final MainActivity camera;
    private TextToSpeech speech;
    private boolean haptic, voiceReady;
    private String candidate, delivered;
    private long since,lastCue=-10000;
    FramingFeedback(MainActivity camera){this.camera=camera;}
    void configure(boolean voice,boolean vibrate){
        haptic=vibrate;
        if(voice && speech==null){
            speech=new TextToSpeech(camera.getApplicationContext(),status->camera.main.post(()->{
                if(speech==null || status!=TextToSpeech.SUCCESS)return;
                voiceReady=speech.setLanguage(Locale.KOREAN)>=TextToSpeech.LANG_AVAILABLE;
                if(voiceReady)speech.setSpeechRate(1.04f);
            }));
        }else if(!voice && speech!=null){speech.stop();speech.shutdown();speech=null;voiceReady=false;}
    }
    void update(MotionCoach.Move move,boolean ready,long now,View view){
        if(!haptic && speech==null)return;
        String next=ready?"구도가 맞아요":move==null?null:move.label;
        if(!java.util.Objects.equals(next,candidate)){candidate=next;since=now;}
        if(next==null){if(now-since>1200)delivered=null;return;}
        if(now-since<(ready?350:550) || now-lastCue<(ready?1300:3000) || next.equals(delivered))return;
        if(ready && haptic)view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK);
        if(voiceReady)speech.speak(next,TextToSpeech.QUEUE_FLUSH,null,"focus-framing");
        delivered=next;lastCue=now;
    }
    void pause(){candidate=delivered=null;lastCue=-10000;if(speech!=null)speech.stop();}
    void close(){pause();configure(false,false);}
}
