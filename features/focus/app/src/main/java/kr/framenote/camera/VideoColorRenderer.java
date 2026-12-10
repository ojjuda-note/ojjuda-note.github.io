package kr.framenote.camera;

import android.content.Context;
import android.graphics.SurfaceTexture;
import android.opengl.EGL14;
import android.opengl.EGLConfig;
import android.opengl.EGLContext;
import android.opengl.EGLDisplay;
import android.opengl.EGLExt;
import android.opengl.EGLSurface;
import android.opengl.GLES11Ext;
import android.os.Handler;
import android.util.Size;
import android.view.Surface;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;

import static android.opengl.GLES20.*;

/** A single SDR camera texture feeds the preview and the encoder on the camera thread. */
final class VideoColorRenderer {
    private static final int W = VideoMeterReadback.WIDTH, H = VideoMeterReadback.HEIGHT;
    private static final String VERTEX =
            "attribute vec2 position;\n" +
            "#ifdef GL_FRAGMENT_PRECISION_HIGH\nvarying highp vec2 uv; uniform highp vec4 crop;\n#else\nvarying mediump vec2 uv; uniform mediump vec4 crop;\n#endif\n" +
            "void main(){ gl_Position=vec4(position,0.,1.); uv=(position*.5+.5)*crop.zw+crop.xy; }";
    private final FloatBuffer quad = ByteBuffer.allocateDirect(8*4).order(ByteOrder.nativeOrder()).asFloatBuffer();
    private final ByteBuffer sample = ByteBuffer.allocateDirect(W*H*4);
    interface Meter { boolean sample(ByteBuffer rgba,int pixels,long capturedAtMs); }
    private final Meter meter;
    private final VideoColor color = new VideoColor();
    private android.content.SharedPreferences preferences;
    private android.content.SharedPreferences.OnSharedPreferenceChangeListener recipesChanged;
    private final float[] matrix = new float[16];
    private final int[] viewport = new int[2];
    private final Runnable failure;
    private final Size sourceSize, movieSize;
    private final float sourceAspect, movieAspect;
    private final float[] textureCrop = new float[4];
    private EGLDisplay display = EGL14.EGL_NO_DISPLAY;
    private EGLContext context = EGL14.EGL_NO_CONTEXT;
    private EGLSurface preview = EGL14.EGL_NO_SURFACE, encoder = EGL14.EGL_NO_SURFACE;
    private EGLConfig config;
    private SurfaceTexture cameraTexture;
    Surface input;
    private int program, position, crop, grade, saturation, meterOnly, framebuffer, external;
    private long capturedAtMs, lastSample, lastFrame, firstEncodedStamp, encoderStart;
    private boolean closed, es3, discardPending;
    private final VideoMeterReadback readback=new VideoMeterReadback();

    static VideoColorRenderer open(Context app, Handler worker, Surface output, Size sourceSize,
                                   Size movieSize, Meter meter, Runnable failure)
            throws IOException {
        VideoColorRenderer r = initialize(app,worker,output,sourceSize,movieSize,meter,failure,true);
        try {
            r.preferences=CommunityLearning.preferences(app);
            r.recipesChanged=(prefs,key)->{
                if(CommunityLearning.CACHE.equals(key)||CommunityLearning.FETCHED.equals(key)||
                        CommunityLearning.USE.equals(key)||ReferenceAlbum.AUTO.equals(key))
                    worker.post(()->{if(!r.closed)r.color.setCommunityRecipes(CommunityLearning.cached(prefs,System.currentTimeMillis()));});
            };
            r.preferences.registerOnSharedPreferenceChangeListener(r.recipesChanged);
            r.color.setCommunityRecipes(CommunityLearning.cached(r.preferences,System.currentTimeMillis()));
            return r;
        } catch (RuntimeException e) {
            r.close();
            throw e;
        }
    }

    private static VideoColorRenderer initialize(Context app,Handler worker,Surface output,Size source,
                                                 Size movie,Meter meter,Runnable failure,boolean allowEs3) throws IOException {
        VideoColorRenderer renderer=new VideoColorRenderer(source,movie,meter,failure);
        try{
            renderer.init(app,worker,output,allowEs3);
            return renderer;
        }catch(RuntimeException|IOException problem){
            renderer.close();
            // An ES3 context can lack the exact external-image shader or recordable surface
            // combination the device supports in ES2. Retry the original graded pipeline.
            if(renderer.es3)return initialize(app,worker,output,source,movie,meter,failure,false);
            throw problem;
        }
    }

    private VideoColorRenderer(Size sourceSize, Size movieSize, Meter meter, Runnable failure) {
        this.sourceSize = sourceSize;
        this.movieSize = movieSize;
        sourceAspect = sourceSize.getWidth() / (float)sourceSize.getHeight();
        movieAspect = movieSize.getWidth() / (float)movieSize.getHeight();
        this.failure = failure;
        this.meter = meter;
        quad.put(new float[]{-1,-1,1,-1,-1,1,1,1}).position(0);
    }

    private void init(Context app, Handler worker, Surface output, boolean allowEs3) throws IOException {
        display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY);
        int[] count = new int[1];
        check(display != EGL14.EGL_NO_DISPLAY && EGL14.eglInitialize(display,count,0,count,0));
        int[] attributes = {EGL14.EGL_RED_SIZE,8,EGL14.EGL_GREEN_SIZE,8,EGL14.EGL_BLUE_SIZE,8,
                EGL14.EGL_ALPHA_SIZE,0,EGL14.EGL_RENDERABLE_TYPE,EGL14.EGL_OPENGL_ES2_BIT,
                EGL14.EGL_SURFACE_TYPE,EGL14.EGL_WINDOW_BIT,0x3142,1,EGL14.EGL_NONE}; // EGL_RECORDABLE_ANDROID
        EGLConfig[] configs = new EGLConfig[1];
        check(EGL14.eglChooseConfig(display,attributes,0,configs,0,1,count,0) && count[0] > 0);
        config = configs[0];
        if(allowEs3&&EGL14.eglGetConfigAttrib(display,config,EGL14.EGL_RENDERABLE_TYPE,count,0)
                &&(count[0]&0x40)!=0){ // EGL_OPENGL_ES3_BIT
            context=EGL14.eglCreateContext(display,config,EGL14.EGL_NO_CONTEXT,
                    new int[]{EGL14.EGL_CONTEXT_CLIENT_VERSION,3,EGL14.EGL_NONE},0);
            es3=context!=EGL14.EGL_NO_CONTEXT;
        }
        if(!es3)context = EGL14.eglCreateContext(display,config,EGL14.EGL_NO_CONTEXT,
                new int[]{EGL14.EGL_CONTEXT_CLIENT_VERSION,2,EGL14.EGL_NONE},0);
        check(context != EGL14.EGL_NO_CONTEXT);
        preview = window(output);
        current(preview);
        if((long)movieSize.getWidth()*movieSize.getHeight()>1920L*1080){
            int[] textureLimit=new int[1],viewportLimit=new int[2];
            glGetIntegerv(GL_MAX_TEXTURE_SIZE,textureLimit,0);
            glGetIntegerv(GL_MAX_VIEWPORT_DIMS,viewportLimit,0);
            check(Math.max(sourceSize.getWidth(),sourceSize.getHeight())<=textureLimit[0]
                    &&movieSize.getWidth()<=viewportLimit[0]&&movieSize.getHeight()<=viewportLimit[1]);
        }
        EGL14.eglSwapInterval(display,0);
        StringBuilder fragment = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(app.getAssets().open("video_color.frag"),"UTF-8"))) {
            String line;
            while ((line=reader.readLine()) != null) fragment.append(line).append('\n');
        }
        program = glCreateProgram();
        int vertex = shader(GL_VERTEX_SHADER,VERTEX), pixel = shader(GL_FRAGMENT_SHADER,fragment.toString());
        glAttachShader(program,vertex); glAttachShader(program,pixel); glLinkProgram(program);
        glDeleteShader(vertex); glDeleteShader(pixel);
        glGetProgramiv(program,GL_LINK_STATUS,count,0);
        if (count[0] == 0) throw new IllegalStateException(glGetProgramInfoLog(program));
        glUseProgram(program);
        position=glGetAttribLocation(program,"position"); crop=glGetUniformLocation(program,"crop");
        grade=glGetUniformLocation(program,"grade");
        saturation=glGetUniformLocation(program,"saturation");
        meterOnly=glGetUniformLocation(program,"meterOnly");
        // Offsets are in physical input texels even when the output is cropped or scaled.
        glUniform2f(glGetUniformLocation(program,"sourceTexel"),
                1f/sourceSize.getWidth(),1f/sourceSize.getHeight());
        glUniform1i(glGetUniformLocation(program,"cameraImage"),0);
        glEnableVertexAttribArray(position);
        if(es3){
            int[] vertices=new int[1];
            glGenBuffers(1,vertices,0);glBindBuffer(GL_ARRAY_BUFFER,vertices[0]);
            glBufferData(GL_ARRAY_BUFFER,quad.capacity()*4,quad,GL_STATIC_DRAW);
            glVertexAttribPointer(position,2,GL_FLOAT,false,0,0);
            glBindBuffer(GL_ARRAY_BUFFER,0);
        }else glVertexAttribPointer(position,2,GL_FLOAT,false,0,quad);

        int[] names = new int[2];
        glGenTextures(2,names,0);
        external = names[0];
        glBindTexture(GL_TEXTURE_2D,names[1]); parameters(GL_TEXTURE_2D);
        glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA,W,H,0,GL_RGBA,GL_UNSIGNED_BYTE,null);
        int[] fbo = new int[1];
        glGenFramebuffers(1,fbo,0); framebuffer=fbo[0];
        glBindFramebuffer(GL_FRAMEBUFFER,framebuffer);
        glFramebufferTexture2D(GL_FRAMEBUFFER,GL_COLOR_ATTACHMENT0,GL_TEXTURE_2D,names[1],0);
        check(glCheckFramebufferStatus(GL_FRAMEBUFFER)==GL_FRAMEBUFFER_COMPLETE);
        glBindFramebuffer(GL_FRAMEBUFFER,0);
        glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES,external); parameters(GLES11Ext.GL_TEXTURE_EXTERNAL_OES);
        check(glGetError()==GL_NO_ERROR);
        if(es3)readback.open();
        cameraTexture = new SurfaceTexture(external);
        cameraTexture.setDefaultBufferSize(sourceSize.getWidth(),sourceSize.getHeight());
        input = new Surface(cameraTexture);
        cameraTexture.setOnFrameAvailableListener(texture -> onFrame(),worker);
    }

    private static void parameters(int target) {
        glTexParameteri(target,GL_TEXTURE_MIN_FILTER,GL_LINEAR); glTexParameteri(target,GL_TEXTURE_MAG_FILTER,GL_LINEAR);
        glTexParameteri(target,GL_TEXTURE_WRAP_S,GL_CLAMP_TO_EDGE); glTexParameteri(target,GL_TEXTURE_WRAP_T,GL_CLAMP_TO_EDGE);
    }

    private static int shader(int type, String code) {
        int id=glCreateShader(type);
        glShaderSource(id,code); glCompileShader(id);
        int[] status = new int[1];
        glGetShaderiv(id,GL_COMPILE_STATUS,status,0);
        if (status[0]==0) throw new IllegalStateException(glGetShaderInfoLog(id));
        return id;
    }

    private EGLSurface window(Surface target) {
        EGLSurface result = EGL14.eglCreateWindowSurface(display,config,target,new int[]{EGL14.EGL_NONE},0);
        check(result != EGL14.EGL_NO_SURFACE);
        return result;
    }
    private void current(EGLSurface target) { check(EGL14.eglMakeCurrent(display,target,target,context)); }
    private static void check(boolean ok) {
        if (!ok) throw new IllegalStateException("Video GPU error 0x"+Integer.toHexString(EGL14.eglGetError()));
    }

    void inheritGrade(VideoColorRenderer previewRenderer){
        if(previewRenderer!=null)color.inherit(previewRenderer.color);
    }

    void attachEncoder(Surface target) {
        encoder=window(target);
        firstEncodedStamp=0;
    }
    void detachEncoder() {
        if (encoder != EGL14.EGL_NO_SURFACE) {
            EGL14.eglMakeCurrent(display,preview,preview,context);
            EGL14.eglDestroySurface(display,encoder);
            encoder=EGL14.EGL_NO_SURFACE;
        }
    }

    void invalidateMeter(){discardPending=readback.pending();}

    private void onFrame() {
        if (closed) return;
        try {
            current(preview);
            cameraTexture.updateTexImage();
            long stamp=cameraTexture.getTimestamp();
            if (stamp<=lastFrame) return;
            lastFrame=stamp;
            cameraTexture.getTransformMatrix(matrix);
            cameraCrop(matrix,sourceAspect,movieAspect,textureCrop);
            glUniform4fv(crop,1,textureCrop,0);
            long nowNs=android.os.SystemClock.elapsedRealtimeNanos();
            if(readback.pending()){
                if(readback.collect(nowNs,sample)){
                    if(!discardPending)analyzeSample();
                    discardPending=false;
                }
                else if(!readback.available())lastSample=0;
            }
            if (!readback.pending() && (lastSample==0 || stamp-lastSample>=VideoColor.SAMPLE_NS)) {
                glBindFramebuffer(GL_FRAMEBUFFER,framebuffer);
                glUniform1i(meterOnly,1);
                draw(W,H);
                capturedAtMs=nowNs/1_000_000L;
                // Seed the first frame immediately. Later samples transfer while the
                // GPU renders the movie and preview, and are collected on a later frame.
                if(lastSample==0||!readback.submit(nowNs)){
                    sample.clear();glReadPixels(0,0,W,H,GL_RGBA,GL_UNSIGNED_BYTE,sample);
                    analyzeSample();
                }
                lastSample=stamp;
                glBindFramebuffer(GL_FRAMEBUFFER,0);
            }
            color.advance(stamp);
            glUniform1i(meterOnly,0);
            glUniform4fv(grade,1,color.current,0);
            glUniform1f(saturation,color.current[VideoColor.SATURATION]);
            if (encoder != EGL14.EGL_NO_SURFACE) {
                current(encoder);
                draw(movieSize.getWidth(),movieSize.getHeight());
                if (firstEncodedStamp==0) {
                    firstEncodedStamp=stamp;
                    encoderStart=System.nanoTime();
                }
                check(EGLExt.eglPresentationTimeANDROID(display,encoder,encoderStart+(stamp-firstEncodedStamp)));
                check(EGL14.eglSwapBuffers(display,encoder));
                current(preview);
            }
            check(EGL14.eglQuerySurface(display,preview,EGL14.EGL_WIDTH,viewport,0));
            check(EGL14.eglQuerySurface(display,preview,EGL14.EGL_HEIGHT,viewport,1));
            draw(viewport[0],viewport[1]);
            check(EGL14.eglSwapBuffers(display,preview));
        } catch (RuntimeException e) {
            android.util.Log.w("OjjudaFocus","Video colour pipeline interrupted",e);
            failure.run();
        }
    }

    private void analyzeSample(){
        boolean nightShow=meter.sample(sample,W*H,capturedAtMs);
        color.measure(sample,W*H,nightShow);
    }

    // The camera producer can crop its buffers. When the two streams have different
    // aspects, crop again about the centre so preview, metering and MP4 agree.
    static void cameraCrop(float[] matrix, float sourceAspect, float movieAspect, float[] out) {
        float width = Math.abs(matrix[0]) + Math.abs(matrix[4]);
        float height = Math.abs(matrix[1]) + Math.abs(matrix[5]);
        float left = matrix[12] + Math.min(0,matrix[0]) + Math.min(0,matrix[4]);
        float top = matrix[13] + Math.max(0,matrix[1]) + Math.max(0,matrix[5]);
        float keptWidth = width * Math.min(1f, movieAspect / sourceAspect);
        float keptHeight = height * Math.min(1f, sourceAspect / movieAspect);
        out[0] = left + (width - keptWidth) * .5f;
        out[1] = top - (height - keptHeight) * .5f;
        out[2] = keptWidth;
        out[3] = -keptHeight;
    }

    private void draw(int w, int h) {
        glViewport(0,0,w,h);
        glDrawArrays(GL_TRIANGLE_STRIP,0,4);
    }

    void close() {
        closed=true;
        if(preferences!=null&&recipesChanged!=null)preferences.unregisterOnSharedPreferenceChangeListener(recipesChanged);
        if (cameraTexture!=null) cameraTexture.setOnFrameAvailableListener(null);
        if (input!=null) input.release();
        if (cameraTexture!=null) cameraTexture.release();
        if (display != EGL14.EGL_NO_DISPLAY) {
            EGL14.eglMakeCurrent(display,EGL14.EGL_NO_SURFACE,EGL14.EGL_NO_SURFACE,EGL14.EGL_NO_CONTEXT);
            if (encoder!=EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(display,encoder);
            if (preview!=EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(display,preview);
            if (context!=EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(display,context);
            EGL14.eglTerminate(display); EGL14.eglReleaseThread();
        }
    }
}
