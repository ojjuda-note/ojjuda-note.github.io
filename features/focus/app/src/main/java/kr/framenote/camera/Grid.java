package kr.framenote.camera;

import android.content.Context;
import android.graphics.*;
import android.view.View;

final class Grid extends View {
    Food.Frame food;GroupSelfie.Frame group;boolean thirds=true;Guide.Advice advice;Guide.Pose pose;
    boolean referenceAim,referenceFlip;
    int coupleMode=-1,portraitMode=-1;boolean coupleFlipped,portraitFlipped;
    int landscapeMode=-1;
    boolean landscapeFlipped,lowerHorizon;
    private String landscapePathData;
    private Path landscapeSource;
    private final Path landscapePath=new Path();
    private final Matrix landscapeScale=new Matrix();
    ReferenceLook referenceGuide;
    private final DashPathEffect referenceDash;
    void guide(ReferenceLook next,boolean flip){
        if(next==referenceGuide&&flip==referenceFlip)return;
        referenceGuide=next;referenceFlip=flip;referenceAim=next!=null;
        invalidate();
    }
    RectF selectedFace;
    final Paint p=new Paint(1); final Path triangle=new Path();
    Grid(Context c){super(c);float d=getResources().getDisplayMetrics().density;
        referenceDash=new DashPathEffect(new float[]{5*d,3*d},0);setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);}
    protected void onDraw(Canvas c){
        float w=getWidth(),h=getHeight(),d=getResources().getDisplayMetrics().density;
        p.setStyle(Paint.Style.STROKE);p.setStrokeWidth(d*.8f);
        if(thirds){
            View stage=getParent() instanceof View?(View)getParent():null;
            float left=stage==null?0:-getLeft(),top=stage==null?0:-getTop();
            float visibleW=stage==null?w:stage.getWidth(),visibleH=stage==null?h:stage.getHeight();
            p.setColor(0x48ffffff);
            for(int i=1;i<=2;i++){
                float x=left+visibleW*i/3,y=top+visibleH*i/3;
                c.drawLine(x,top,x,top+visibleH,p);c.drawLine(left,y,left+visibleW,y,p);
            }
        }
        boolean chart=landscapeMode>=0&&landscapeMode<LandscapeComposition.MODES.length&&w>0&&h>0;
        if(chart)drawLandscape(c,w,h,d);
        if((coupleMode>=0||portraitMode>=0)&&w>0&&h>0){
            p.setPathEffect(referenceDash);
            for(int person=0;person<(coupleMode>=0?2:1);person++){
                RectF target=coupleMode>=0?CoupleComposition.anchor(coupleMode,person,coupleFlipped)
                        :PortraitComposition.anchor(portraitMode,portraitFlipped);
                float x0=w*target.left,y0=h*target.top,x1=w*target.right,y1=h*target.bottom;
                p.setColor(0x90333936);p.setStrokeWidth(3*d);c.drawOval(x0,y0,x1,y1,p);
                p.setColor(0xe0c9efdf);p.setStrokeWidth(1.4f*d);c.drawOval(x0,y0,x1,y1,p);
            }
            p.setPathEffect(null);
            return;
        }
        if(referenceAim&&referenceGuide!=null&&w>0&&h>0){
            // The same geometry is painted twice for a fine edge on both bright and dark scenes.
            p.setPathEffect(referenceDash);
            p.setStrokeWidth(2.8f*d);p.setColor(0x66333936);drawReference(c,w,h,d);
            p.setStrokeWidth(1.2f*d);p.setColor(0xb5c9efdf);drawReference(c,w,h,d);
            p.setPathEffect(null);
        }
        if(selectedFace!=null){
            p.setColor(Skin.ACCENT);p.setStrokeWidth(2.2f*d);
            RectF b=selectedFace;float z=Math.min(d*10,Math.min(b.width()*w,b.height()*h)*.26f);
            for(int i=0;i<=1;i++)for(int j=0;j<=1;j++){
                float x=(i==0?b.left:b.right)*w,y=(j==0?b.top:b.bottom)*h;
                c.drawLine(x,y,x+(i==0?z:-z),y,p);c.drawLine(x,y,x,y+(j==0?z:-z),p);
            }
        }
        if(food!=null){
            if(thirds){
                float x=w*.5f,y=h*food.focusY,r=9*d;
                p.setStrokeWidth(2.8f*d);p.setColor(0x85303934);c.drawCircle(x,y,r,p);
                p.setStrokeWidth(1.4f*d);p.setColor(0xeddbf2e5);c.drawCircle(x,y,r,p);
            }
            return;
        }
        if(group!=null){
            p.setColor(0xe6c8ecd8);p.setStrokeWidth(1.5f*d);
            for(GroupSelfie.Face f:group.faces){
                RectF b=f.bounds;float left=b.left*w,right=b.right*w,top=b.top*h,bottom=b.bottom*h;
                float z=Math.min(10*d,Math.min(right-left,bottom-top)*.20f);
                for(int ix=0;ix<2;ix++)for(int iy=0;iy<2;iy++){
                    float x=ix==0?left:right,y=iy==0?top:bottom;
                    c.drawLine(x,y,x+(ix==0?z:-z),y,p);c.drawLine(x,y,x,y+(iy==0?z:-z),p);
                }
            }
            return;
        }
        if(pose==null||!pose.person||advice==null)return;
        int id=advice.id;p.setStrokeWidth(d*1.35f);p.setColor(0xbcd2ebda);
        if(thirds&&!chart){
            if(id==3)c.drawLine(w*.5f,0,w*.5f,h,p);
            if(id==11)c.drawLine(0,h*.88f,w,h*.24f,p);
            if(id==10)c.drawRoundRect(w*.23f,h*.08f,w*.77f,h*.93f,5*d,5*d,p);
            if(id==2||id==4){c.drawLine(w*.32f,h*.08f,w*.68f,h*.08f,p);c.drawLine(w*.32f,h*.92f,w*.68f,h*.92f,p);}
            if(id==8&&pose.has(13)&&pose.has(14)){Path a=triangle;a.rewind();a.moveTo(pose.faceX*w,pose.eyeY*h);a.lineTo(pose.p[13][1]*w,pose.p[13][0]*h);a.lineTo(pose.p[14][1]*w,pose.p[14][0]*h);a.close();c.drawPath(a,p);}
        }
        if(thirds&&!chart&&!advice.ready&&Selfie.closePortrait(id)){
            // Show where the eyes should land, leaving the live eye reticle unobstructed.
            boolean horizontal=Math.abs(pose.faceX-advice.aimX)>.13f;
            boolean vertical=pose.eyeY<.24f||pose.eyeY>.50f;
            if(horizontal||vertical){
                float tx=(horizontal?advice.aimX:pose.faceX)*w,ty=(vertical?advice.aimY:pose.eyeY)*h;
                float dx=pose.faceX*w-tx,dy=pose.eyeY*h-ty,len=(float)Math.hypot(dx,dy);
                if(len>22*d){
                    p.setStrokeWidth(1.6f*d);p.setColor(0xefe3f4e9);c.drawCircle(tx,ty,6*d,p);
                    float start=10*d/len,end=Math.min(.64f,33*d/len);
                    c.drawLine(tx+start*dx,ty+start*dy,tx+end*dx,ty+end*dy,p);
                }
            }
        }
        int eye=Portrait.focusEye(pose);
        float x=(eye<0?pose.faceX:pose.p[eye][1])*w,y=(eye<0?pose.eyeY:pose.p[eye][0])*h,r=Math.min(w*.065f,21*d),z=r*.44f;
        p.setColor(advice.ready?Skin.ACCENT:0xf2ffffff);p.setStrokeWidth(1.8f*d);
        for(int a=-1;a<=1;a+=2)for(int b=-1;b<=1;b+=2){c.drawLine(x+a*r,y+b*r,x+a*(r-z),y+b*r,p);c.drawLine(x+a*r,y+b*r,x+a*r,y+b*(r-z),p);}
    }
    private void drawLandscape(Canvas canvas,float width,float height,float density){
        String data=LandscapeComposition.MODES[landscapeMode].path(lowerHorizon);
        if(!data.equals(landscapePathData)){
            landscapeSource=androidx.core.graphics.PathParser.createPathFromPathData(data);
            landscapePathData=data;
        }
        if(landscapeMode==32||landscapeMode==42){
            // Round architectural and portrait frames must stay round on wide screens.
            float span=Math.min(width,height);
            landscapeScale.setScale(span/100f,span/100f);
            landscapeScale.postTranslate((width-span)/2,(height-span)/2);
        }else{
            landscapeScale.setScale((landscapeFlipped?-width:width)/100f,height/100f);
            if(landscapeFlipped)landscapeScale.postTranslate(width,0);
        }
        landscapeSource.transform(landscapeScale,landscapePath);
        p.setPathEffect(referenceDash);
        p.setColor(0x70333936);p.setStrokeWidth(2.7f*density);canvas.drawPath(landscapePath,p);
        p.setColor(0xcac9efdf);p.setStrokeWidth(1.2f*density);canvas.drawPath(landscapePath,p);
        p.setPathEffect(null);
    }

    private void drawReference(Canvas c,float w,float h,float d){
        ReferenceLook look=referenceGuide;
        float ratio=w/h,x=look.targetX(referenceFlip,ratio)*w,y=look.targetY(ratio)*h;
        if(look.kind==ReferenceLook.HORIZON){c.drawLine(.08f*w,y,.92f*w,y,p);return;}
        if(look.outline!=null)look.outline.draw(c,p,w,h,referenceFlip,look.kind==ReferenceLook.LAYOUT);
        if(look.kind!=ReferenceLook.FULL&&look.kind!=ReferenceLook.PORTRAIT)return;
        c.drawCircle(x,y,7*d,p);
        if(look.outline!=null)return;
        // Older recipes contain only eye position and either shoulder width or full height.
        if(look.kind==ReferenceLook.PORTRAIT){
            float half=look.size*w*.5f;
            c.drawLine(x-half,y-4*d,x-half,y+4*d,p);c.drawLine(x+half,y-4*d,x+half,y+4*d,p);
        }else{
            float extent=look.size*h,top=Math.max(0,Math.min(h-extent,y-extent*.08f));
            c.drawLine(x-7*d,top,x+7*d,top,p);c.drawLine(x-7*d,top+extent,x+7*d,top+extent,p);
        }
    }

}
