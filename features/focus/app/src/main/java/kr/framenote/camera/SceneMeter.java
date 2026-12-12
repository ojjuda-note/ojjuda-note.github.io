package kr.framenote.camera;

import android.graphics.ColorMatrix;
import android.graphics.ColorMatrixColorFilter;

/** Small, spatially distributed measurements of the unfiltered camera image. */
final class SceneMeter {
    static final class Reading {
        final float clippedColor;
        final int red, blue, saturation, lift;
        final int meanLight, meanChroma;
        final boolean ordinaryLight;
        Reading(float clippedColor,int red,int blue,int saturation,int lift,int meanLight,int meanChroma,boolean ordinaryLight){
            this.clippedColor=clippedColor;this.red=red;this.blue=blue;this.saturation=saturation;this.lift=lift;
            this.meanLight=meanLight;this.meanChroma=meanChroma;this.ordinaryLight=ordinaryLight;
        }
        int key(){return (((red+8)*17+blue+8)*21+saturation+10)*15+lift+7;}
        Reading forScene(Guide.Light light,int pose){
            if (light != null && light.aiShadowLift > 0 && meanLight >= 10 && meanLight <= 76
                    && clippedColor < .015f && pose != 14 && !light.holiday)
                return new Reading(clippedColor,red,blue,saturation,light.aiShadowLift,meanLight,meanChroma,ordinaryLight);
            if(!ordinaryLight)return this;
            EditorialTone bounds=EditorialTone.forScene(light,pose);
            if(bounds==null)return this;
            int shift=bounds.lightAdjustment(meanLight,meanChroma);
            int chroma=bounds.chromaAdjustment(meanChroma);
            // Metering already reduces channel clipping. A learned style must not reverse that.
            int sat=saturation<0?Math.min(saturation,chroma):chroma<0?chroma:Math.max(saturation,chroma);
            if(shift==0&&sat==saturation)return this;
            return new Reading(clippedColor,red,blue,sat,shift,meanLight,meanChroma,true);
        }

        ColorMatrixColorFilter apply(ColorMatrixColorFilter look) {
            if(red==0 && blue==0 && saturation==0 && lift==0)return look;
            // Compensate green to keep the luminance of a neutral patch constant.
            float r=red*.005f, b=blue*.005f;
            float g=-(.2126f*r+.0722f*b)/.7152f;
            ColorMatrix matrix=new ColorMatrix(new float[]{
                1+r,0,0,0,0, 0,1+g,0,0,0, 0,0,1+b,0,0, 0,0,0,1,0});
            ColorMatrix sat=new ColorMatrix();
            sat.setSaturation(1+saturation*.01f); matrix.postConcat(sat);
            if(lift!=0){
                // Raise shadows towards white or lower highlights towards black without clipping either end.
                float slope=1-Math.abs(lift)/255f,offset=Math.max(0,lift);
                matrix.postConcat(new ColorMatrix(new float[]{slope,0,0,0,offset,0,slope,0,0,offset,0,0,slope,0,offset,0,0,0,1,0}));
            }
            if(look!=null){ColorMatrix finish=new ColorMatrix();look.getColorMatrix(finish);matrix.postConcat(finish);}
            return new ColorMatrixColorFilter(matrix);
        }
    }

    static Reading measure(int[] pixels,int width,int height) {
        int count=0, clipped=0, vivid=0, colorful=0, midtones=0, warm=0;
        int[] mutedHues=new int[3];
        int[] redHistogram=new int[33], blueHistogram=new int[33];
        int[] tileVotes=new int[16]; int neutrals=0, darkNeutral=0, lightNeutral=0;
        int lightSum=0,chromaSum=0,white=0,black=0;
        int dx=Math.max(1,width/40), dy=Math.max(1,height/40);
        for(int y=dy/2;y<height;y+=dy)for(int x=dx/2;x<width;x+=dx) {
            int c=pixels[y*width+x],r=(c>>16)&255,g=(c>>8)&255,b=c&255;
            int high=Math.max(r,Math.max(g,b)),low=Math.min(r,Math.min(g,b)),range=high-low;
            int lum=(54*r+183*g+19*b+128)>>8;
            count++;lightSum+=lum;chromaSum+=range;
            if(lum>=245)white++;
            if(lum<=15)black++;
            if(high>=251 && range>=42 && low<205)clipped++;
            if(lum<45||lum>220)continue;
            midtones++; if(range>105)vivid++; if(range>26)colorful++;
            if(range>=18 && range<=72)mutedHues[high==r?0:high==g?1:2]++;
            if(r-g>15 && r-b>30)warm++;
            if(g<55 || range>g*.15f || range>24)continue;
            int rg=Math.max(-16,Math.min(16,Math.round((r-g)*100f/g)));
            int bg=Math.max(-16,Math.min(16,Math.round((b-g)*100f/g)));
            redHistogram[rg+16]++; blueHistogram[bg+16]++; neutrals++;
            tileVotes[(y*4/height)*4+x*4/width]++;
            if(lum<128)darkNeutral++;else lightNeutral++;
        }
        int tiles=0; for(int n:tileVotes)if(n>=Math.max(2,count/300))tiles++;
        int red=0, blue=0, saturation=0;
        if(tiles>=6 && neutrals>=count/8 && Math.min(darkNeutral,lightNeutral)>=neutrals/8
                && midtones>=count/3 && warm*4<midtones) {
            red=correction(redHistogram,neutrals); blue=correction(blueHistogram,neutrals);
        }
        if(midtones>count/2 && warm*4<midtones && colorful*4>midtones){
            if(vivid*4>midtones || clipped*50>count)saturation=-3;
            else if(vivid*50<midtones && colorful*2>midtones)saturation=2;
        }
        int n=Math.max(1,count),meanLight=Math.round(lightSum/(float)n),meanChroma=Math.round(chromaSum/(float)n);
        boolean ordinary=count>0&&meanLight>=63&&meanLight<=193&&white*20<count&&black*5<count
                &&clipped*30<count&&midtones*2>=count;
        if(ordinary && warm*4<midtones && vivid*50<midtones && clipped*100<count){
            int families=0,muted=0;
            for(int votes:mutedHues){
                if(votes*12>midtones)families++;
                muted+=votes;
            }
            // A mix of subdued colours can take a lift. One-colour walls and skin keep their hue.
            if(families>=2 && muted*2>midtones)
                saturation=Math.max(saturation, Math.round(7f*muted/midtones));
        }
        return new Reading(clipped/(float)n,red,blue,saturation,0,meanLight,meanChroma,ordinary);
    }

    private static int correction(int[] histogram,int count) {
        int sum=0,lo=-1,mid=-1,hi=0;
        for(int i=0;i<histogram.length;i++){
            sum+=histogram[i];
            if(lo<0 && sum*4>=count)lo=i;
            if(mid<0 && sum*2>=count)mid=i;
            if(sum*4>=count*3){hi=i;break;}
        }
        // A mixed illuminant or inconsistent neutral evidence should retain the device AWB.
        if(hi-lo>5 || Math.abs(mid-16)<3)return 0;
        return Math.max(-6,Math.min(6,Math.round(-(mid-16)*.68f)));
    }

    static int generalEv(Guide.Light l,int current,float step) {
        if(!l.samplesAvailable || step<=0)return current;
        float color=l.meter==null?0:l.meter.clippedColor;
        int limit=Math.max(1,Math.round(.67f/step));
        if((l.clipped>.026f && (l.mean<.78f || l.darkArea>.10f) || color>.045f) && l.mean>.22f)
            return Math.max(-limit,current-1);
        if(l.clipped<.008f && color<.012f && l.hot<.035f && current<0)return current+1;
        return current;
    }

    /** Predict the ISO required at each real f-stop to maintain the scene's motion budget. */
    static float aperture(float[] stops,float widest,float actual,long time,int iso,
                          int shutterRate,int isoBudget,float previous) {
        if(stops==null || actual<=0 || time<=0 || iso<=0 || shutterRate<=0)return widest;
        float choice=widest;
        for(float stop:stops){
            if(stop<=choice || stop>4f)continue;
            double ratio=stop/actual;
            double required=iso*(time/1e9)*shutterRate*ratio*ratio;
            // Separate the entry and exit thresholds to avoid cycling between f-stops.
            if(required <= isoBudget*(stop<=previous?1.12:.86))choice=stop;
        }
        return choice;
    }
}
