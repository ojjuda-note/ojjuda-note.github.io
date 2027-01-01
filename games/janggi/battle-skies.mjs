// Analytic matte painting for the moving camera. Sky features drift in
// azimuth; runway marks and water caustics stay locked to the world plane.
export const skies=`
float randCell(vec2 id){
 vec3 q=fract(id.xyx*vec3(.1093,.1371,.1173));
 q+=dot(q,q.yzx+31.31);
 return fract((q.x+q.y)*q.z);
}
float freckles(vec2 v,float size){
 vec2 p=vec2(.913,1.)*v*size;
 vec2 cell=floor(p);float f=randCell(cell);
 vec2 gap=fract(p)-vec2(fract(f*61.31),fract(f*109.11))*.62-.19;
 return step(.841,f)*(.41+.55*fract(f*283.3))*(1.-smoothstep(.0,.093,length(gap)));
}
vec3 orbit(vec2 st,float pan){
 vec2 uv=st+vec2(pan*.116,0.);
 vec2 h=uv-vec2(.2,.77);
 float wisp=.45*noise(uv*.035)+.26*noise(uv*.125)+.19*noise(uv*.37)+.1*noise(uv*1.16);
 float gas=exp(-5.9*abs(h.y-.326*h.x-.18*wisp))*(.2+1.33*wisp);
 vec3 c=vec3(.038,.064,.168)+mix(vec3(.113,.172,.35),vec3(.27,.146,.416),wisp)*gas;
 c+=vec3(.55,.81,1.)*(freckles(uv,93.)+.76*freckles(uv,47.));
 // The near arc occludes the sphere. The far arc disappears behind it.
 vec2 q=(uv-vec2(.714,.789))*vec2(.907,1.);
 float r=length(q);
 vec2 e=mat2(.96,-.28,.28,.96)*q;
 float band=length(e*vec2(.97,5.42));
 float belt=(smoothstep(.199,.203,band)-smoothstep(.283,.289,band));
 belt*=.61+.31*sin(band*227.)+.078*sin(band*893.);
 belt+=.71*(1.-smoothstep(.001,.004,abs(band-.296)));
 c+=vec3(.049,.23,.473)*exp(-24.*abs(r-.154));
 if(e.y>0.)c+=belt*vec3(.55,.886,1.);
 if(r<.155){
  vec3 n=vec3(q/.155,sqrt(max(0.,1.-dot(q,q)/.024025)));
  float day=dot(n,vec3(-.71,.62,.31));
  float m=noise(n.xy*.086)+.51*noise(n.xy*.23);
  vec3 sea=mix(vec3(.057,.143,.421),vec3(.186,.562,.772),m*.71);
  sea=mix(sea,vec3(.88,.947,.969),smoothstep(.964,1.31,m));
  c=sea*(.18+smoothstep(-.13,.887,day))+vec3(.032,.039,.11);
  c+=vec3(.321,.72,1.)*pow(1.-n.z,3.)*(.72+.44*day);
 }
 if(e.y<=0.)c+=belt*vec3(.617,.777,.87);
 float flare=length((st-vec2(.145,.72))*vec2(.15,1.));
 return c+vec3(.54,.81,1.)*exp(-129.*flare)*.67;
}
vec3 mountainLake(vec2 st,float x){
 float y=st.y;
 vec3 sky=mix(vec3(.984,.912,.656),vec3(.196,.613,.69),smoothstep(.52,1.,y));
 float moon=length((st-vec2(.272,.835))*vec2(.91,1.));
 sky+=vec3(.86,.721,.392)*exp(-moon*11.);
 sky=mix(vec3(1.,.992,.816),sky,smoothstep(.072,.076,moon));
 for(int i=0;i<4;i++){
  float f=float(i),k=x+.23*f;
  float peak=pow(max(0.,sin(15.*k+f)*.42+.58),2.);
  float line=.6-.133*f+.214*peak+.061*sin(29.*k)+.021*sin(93.*k)+.045*noise(vec2(k*.76,.3*f));
  vec3 base=mix(vec3(.416,.709,.724),vec3(.053,.225,.288),.295*f);
  float mist=clamp(4.26*(line-y),0.,.92);
  base=mix(base,vec3(.85,.94,.859),mist);
  sky=mix(sky,base,1.-smoothstep(line-.004,line+.004,y));
 }
 float vapor=.61*noise(vec2(.21*x,1.427*y))+.38*noise(vec2(.36*x,2.38*y));
 return mix(sky,vec3(.94,.983,.819),.65*smoothstep(.51,.96,vapor));
}
vec3 outpost(vec2 st,float x){
 float y=st.y;
 vec3 c=mix(vec3(.97,.832,.584),vec3(.29,.57,.782),smoothstep(.605,1.,y));
 float d=length((st-vec2(.751,.868))*vec2(.92,1.));
 c+=vec3(.676,.437,.221)*exp(-13.*d);
 c=mix(vec3(1.,.987,.899),c,smoothstep(.04,.046,d));
 vec2 uv=vec2(x,y);
 float cloud=noise(uv*vec2(.133,.412))+.62*noise(uv*vec2(.39,1.24));
 c=mix(c,vec3(.973,.941,.87),.76*smoothstep(.829,1.469,cloud));
 for(int i=0;i<3;i++){
  float k=float(i);
  float block=x*(28.-8.*k)+31.*k;
  float seed=randCell(vec2(floor(block),k));
  float line=.521+.21*seed-k*.119;
  float b=fract(block);
  line+=step(.65,seed)*step(abs(b-.44),.047)*.071;
  float windows=step(.78,fract(y*86.))*step(.51,fract(b*6.));
  vec3 concrete=mix(vec3(.577,.634,.67),vec3(.127,.224,.298),k*.36);
  concrete+=.094*step(.63,b)+.18*windows*seed;
  c=mix(c,concrete,1.-smoothstep(line-.002,line+.002,y));
 }
 return c;
}
vec3 eraSky(vec2 uv){
 float pan=camera.w+focus.x*.003-.541;
 if(finish==2)return orbit(uv,pan);
 if(finish==1)return mountainLake(uv,uv.x+pan*.168);
 if(finish==4)return outpost(uv,uv.x+pan*.142);
 vec3 sky=hills();
 if(finish==3){
  sky=sky*vec3(.99,.693,.63)+vec3(.049,.034,.08);
  float fire=exp(-16.*abs(uv.y-.62))*noise(vec2((uv.x+.1*pan)*.45,uv.y*.24));
  sky+=fire*vec3(.57,.184,.023);
 }
 return sky;
}
vec3 haze(){
 if(finish==2)return vec3(.062,.16,.344);
 if(finish==4)return vec3(.79,.813,.79);
 if(finish==1)return vec3(.741,.91,.874);
 return finish==3?vec3(.83,.47,.267):vec3(.92,.711,.512);
}
vec3 eraFloor(vec3 dust,float grain,vec2 p,float rill,float roll){
 if(finish==0)return dust;
 if(finish==3){
  vec2 q=p/vec2(12.,6.);
  q.x+=.5*floor(q.y);
  vec2 gap=abs(fract(q)-.5);
  float seam=smoothstep(.441,.49,max(gap.x,gap.y));
  return mix(vec3(.217,.164,.173),vec3(.791,.55,.39),grain+.235*randCell(floor(q))-.18*seam);
 }
 if(finish==1){
  float wave=.64*noise(p*vec2(.00083,.0058)+vec2(.006*roll,0.))+.36*rill;
  vec3 jade=mix(vec3(.076,.405,.478),vec3(.8,.976,.863),wave);
  float sparkle=1.-smoothstep(.006,.047,abs(wave-.812));
  return jade+vec3(.413,.383,.216)*sparkle;
 }
 vec2 cell=p/(finish==2?20.:39.);
 vec2 edge=.5-abs(fract(cell)-.5);
 float seam=1.-smoothstep(.012,.03,min(edge.x,edge.y));
 if(finish==2){
  float line=1.-smoothstep(.004,.009,edge.x);
  float lamps=step(.914,randCell(floor(cell)))*step(.33,edge.y)*step(edge.x,.095);
  vec3 metal=vec3(.06,.13,.25)+grain*vec3(.105,.153,.18);
  metal+=.075*randCell(floor(cell))-.045*seam;
  metal+=vec3(.11,.38,.72)*(line+.84*lamps);
  return metal;
 }
 float stripe=1.-smoothstep(.68,1.04,abs(mod(p.x+31.,62.)-31.));
 float dash=stripe*step(7.,mod(p.y,20.));
 vec3 apron=vec3(.192,.202,.227)+grain*vec3(.517,.504,.471);
 apron+=.09*randCell(floor(cell))-.063*seam;
 return mix(apron,vec3(.932,.724,.291),dash*(.274+grain));
}
`;
