package kr.framenote.camera;

import android.graphics.RectF;

/** Requires independent observations before showing or switching a portrait or pair guide. */
final class CoupleGuide {
    int active=-1;
    private int candidate=-1;
    private long lastEvidence;
    boolean aligned,flipped;

    void reset(){active=candidate=-1;aligned=flipped=false;lastEvidence=0;}
    void observe(int choice,RectF a,RectF b,boolean mirror,long stamp){
        if(!confirm(choice,a!=null&&b!=null,mirror,stamp))return;
        RectF left=a.centerX()<=b.centerX()?a:b,right=left==a?b:a;
        RectF first=CoupleComposition.anchor(active,0,flipped),second=CoupleComposition.anchor(active,1,flipped);
        RectF targetLeft=first.centerX()<=second.centerX()?first:second;
        aligned=fits(left,targetLeft)&&fits(right,targetLeft==first?second:first);
    }
    void observePortrait(int choice,RectF head,boolean mirror,long stamp){
        if(confirm(choice,head!=null,mirror,stamp))aligned=fits(head,PortraitComposition.anchor(active,flipped));
    }
    private boolean confirm(int choice,boolean measured,boolean mirror,long stamp){
        if(choice<0||!measured){reset();return false;}
        if(lastEvidence!=0&&(stamp<=lastEvidence||stamp-lastEvidence>4500)){
            if(stamp==lastEvidence)return false;
            reset();
        }
        lastEvidence=stamp;
        int vote=2*choice+(mirror?1:0);
        if(vote==candidate){active=choice;flipped=mirror;}
        candidate=vote;
        if(active<0||choice!=active||mirror!=flipped){aligned=false;return false;}
        return true;
    }
    boolean recent(long now){return lastEvidence!=0&&now>=lastEvidence&&now-lastEvidence<=950;}
    private static boolean fits(RectF actual,RectF target){
        return Math.abs(actual.centerX()-target.centerX())<=Math.max(.075f,target.width()*.55f)
                &&Math.abs(actual.centerY()-target.centerY())<=Math.max(.07f,target.height()*.5f)
                &&actual.width()>=target.width()*.52f&&actual.width()<=target.width()*1.9f;
    }
}
