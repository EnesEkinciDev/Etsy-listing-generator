// Tanıtım sayfasındaki kanatlı zafer heykeli (işaretli mesafe alanı + stüdyo ışığı). Dış model veya fotoğraf kullanmaz.
// Üretim sırasında çalışmaz; çıktı public/brand/statue*.webp olarak depodadır. Yeniden üretmek için:
//   g++ -O3 -march=native -ffast-math -fopenmp scripts/statue/render.cpp -o /tmp/statue
//   /tmp/statue EN BOY ÖRNEK DÖNÜŞ ODAK X_MERKEZİ MALZEME 0 HEDEF_Y > çıktı.raw   (RGBA, saydam zemin)
//   statue.webp        1800 1620 2 -0.72 1.78 0.62
//   statue-detail.webp 1000 1222 2 -0.72 3.1 0.56 0 0 0.75
//   statue-wing.webp   1800 720 2 -0.72 4.2 0.78 0 0 1.2
// Ham çıktı #111214 zemine yayılıp WebP (kalite 84) olarak kaydedilir.
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>
#include <algorithm>
using namespace std; typedef float F;
struct V{F x,y,z;}; 
static inline V v(F a,F b,F c){return{a,b,c};}
static inline V operator+(V a,V b){return{a.x+b.x,a.y+b.y,a.z+b.z};}
static inline V operator-(V a,V b){return{a.x-b.x,a.y-b.y,a.z-b.z};}
static inline V operator*(V a,F s){return{a.x*s,a.y*s,a.z*s};}
static inline F dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}
static inline F len(V a){return sqrtf(dot(a,a));}
static inline V norm(V a){return a*(1/len(a));}
static inline V cross(V a,V b){return{a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}
static inline F cl(F x,F a=0,F b=1){return x<a?a:x>b?b:x;}
static inline F mix(F a,F b,F t){return a+(b-a)*t;}
static inline F ss(F a,F b,F x){F t=cl((x-a)/(b-a));return t*t*(3-2*t);}
static inline F smin(F a,F b,F k){F h=cl(.5f+.5f*(b-a)/k);return mix(b,a,h)-k*h*(1-h);}
static inline F smax(F a,F b,F k){return -smin(-a,-b,k);}
static inline F cone(V p,V a,V b,F ra,F rb){V pa=p-a,ba=b-a;F h=cl(dot(pa,ba)/dot(ba,ba));return len(pa-ba*h)-mix(ra,rb,h);}
static inline F ell(V p,V c,V r){V q=p-c;V a{q.x/r.x,q.y/r.y,q.z/r.z};F k=len(a);V b{a.x/r.x,a.y/r.y,a.z/r.z};return k*(k-1)/max(len(b),1e-4f);}
static F hsh(int x,int y,int z){unsigned h=x*374761393u+y*668265263u+z*2147483647u;h=(h^(h>>13))*1274126177u;return((h^(h>>16))&0xffff)/65535.f;}
static F noise(V p){int X=floorf(p.x),Y=floorf(p.y),Z=floorf(p.z);F x=p.x-X,y=p.y-Y,z=p.z-Z;x=x*x*(3-2*x);y=y*y*(3-2*y);z=z*z*(3-2*z);
 auto g=[&](int a,int b,int c){return hsh(X+a,Y+b,Z+c);};
 return mix(mix(mix(g(0,0,0),g(1,0,0),x),mix(g(0,1,0),g(1,1,0),x),y),mix(mix(g(0,0,1),g(1,0,1),x),mix(g(0,1,1),g(1,1,1),x),y),z);}
// keskin sırtlı, yumuşak çukurlu kumaş kıvrımı
static inline F fold(F t){F s=.5f+.5f*sinf(t);return 1-powf(1-s,1.7f)*1.f;}
struct Feather{F bu,bv,tu,tv,w,off;};static vector<Feather> fe;
static V WO,WU,WV,WN;
static void setup(){WO=v(.17f,1.02f,-.2f);WU=norm(v(.60f,.80f,-.52f));V up=v(-.42f,.30f,-.45f);WN=norm(cross(WU,up));WV=cross(WN,WU);
 // u: kanat açıklığı, v: tüy yönü (negatif = arkaya/aşağı)
 for(int i=0;i<13;i++){F t=i/12.f;F bu=mix(.18f,1.72f,t),bv=.12f+.34f*sinf(t*2.5f);F ang=mix(-1.75f,-.02f,powf(t,1.35f));F L=mix(.95f,1.95f,powf(t,.75f));fe.push_back({bu,bv,bu+cosf(ang)*L,bv+sinf(ang)*L,mix(.175f,.15f,t),-.030f+.004f*i});}
 for(int i=0;i<12;i++){F t=i/11.f;F bu=mix(.14f,1.7f,t),bv=.14f+.35f*sinf(t*2.5f);F ang=mix(-1.7f,-.1f,powf(t,1.35f));F L=mix(.55f,1.05f,t);fe.push_back({bu,bv,bu+cosf(ang)*L,bv+sinf(ang)*L,.185f,.012f+.004f*i});}
 for(int i=0;i<12;i++){F t=i/11.f;F bu=mix(.12f,1.66f,t),bv=.17f+.35f*sinf(t*2.5f);F ang=mix(-1.6f,-.2f,powf(t,1.35f));F L=mix(.26f,.46f,t);fe.push_back({bu,bv,bu+cosf(ang)*L,bv+sinf(ang)*L,.175f,.040f+.003f*i});}}
static F wing(V p){V q=p-WO;F u=dot(q,WU),w=dot(q,WV),n=dot(q,WN);
 F bb=max(max(fabsf(u-1.7f)-2.3f,fabsf(w-.0f)-1.75f),fabsf(n)-.5f);if(bb>.25f)return bb;
 n+=.16f*(u-.9f)*(u-.9f)-.1f; // içbükey açıklık
 F d=1e9;for(auto&f:fe){F dx=f.tu-f.bu,dy=f.tv-f.bv,L2=dx*dx+dy*dy,px=u-f.bu,py=w-f.bv;F h=cl((px*dx+py*dy)/L2);F ex=px-dx*h,ey=py-dy*h;F L=sqrtf(L2);F side=(px*dy-py*dx)/L;
  F wd=f.w*(0.55f+.6f*sinf(h*2.35f+.35f))*(h>.86f?sqrtf(max(0.f,1-powf((h-.86f)/.16f,2))):1);
  F r2=sqrtf(ex*ex+ey*ey)-wd; F th=(.019f*(1-.62f*cl(fabsf(side)/.13f))+.0006f*sinf((fabsf(side)*1.5f+h*L)*150.f+2*sinf(h*9+f.bu*20))*ss(.012f,.03f,fabsf(side)))*(1-.62f*h*h*h)+.012f*ss(.016f,.0f,fabsf(side))*(1-h);
  F dz=fabsf(n-f.off-.03f*h)-th;F a=max(r2,0.f),b=max(dz,0.f);F e=min(max(r2,dz),0.f)+sqrtf(a*a+b*b)-.004f;d=min(d,e);}
 // ön kenar kemiği
 F lead=1e9;V a=v(-.05f,.0f,0);for(int i=1;i<=6;i++){F t=i/6.f;V b=v(1.72f*t,.14f+.36f*sinf(t*2.5f),0.02f);lead=min(lead,cone(v(u,w,n),a,b,mix(.15f,.055f,(i-1)/6.f),mix(.15f,.055f,t)));a=b;}
 lead+=.006f*sinf(u*46)*sinf(w*46+u*20);
 return smin(d,lead,.05f)*.8f;}
static F base(V p){V q=p-v(-.05f,-2.55f,-.36f);F a=max(max(fabsf(q.x)*.94f+fabsf(q.z)*.3f-.80f,fabsf(q.z)-1.08f),fabsf(q.y)-.17f);
 V s=p-v(-.05f,-2.93f,-.36f);F b=max(max(fabsf(s.x)-1.05f,fabsf(s.z)-1.26f),fabsf(s.y)-.2f)-.012f;
 a+= .018f*noise(p*7)+.03f*noise(p*2.6f);return min(a*.8f,b);}
static F body(V p){
 if(p.y<-2.9f)return 1e3;
 // öne eğik gövde
 V q=p;F lean=.10f;q.z-=lean*(p.y);q.x+=.05f*sinf(p.y*1.3f);
 F hips=ell(q,v(0,-.02f,-.02f),v(.43f,.42f,.35f));
 F waist=ell(q,v(0,.45f,.0f),v(.315f,.5f,.25f));
 F chest=ell(q,v(0,.93f,-.01f),v(.40f,.44f,.285f));
 F d=smin(hips,waist,.16f);d=smin(d,chest,.14f);
 V m=v(fabsf(q.x),q.y,q.z);
 d=smin(d,len(m-v(.165f,.98f,.205f))-.145f,.09f);
 d=smin(d,cone(m,v(.10f,1.22f,-.03f),v(.40f,1.17f,-.05f),.15f,.145f),.13f);
 F neck=cone(q,v(0,1.2f,-.02f),v(0,1.62f,.03f),.15f,.122f);
 F cut=dot(q-v(0,1.50f,.02f),norm(v(.25f,1,.18f)))+.02f*noise(q*14)-.01f;neck=smax(neck,cut,.02f);
 d=smin(d,neck,.09f);
 F armR=cone(q,v(.41f,1.15f,-.05f),v(.66f,.80f,-.12f),.135f,.115f);armR=smax(armR,dot(q-v(.57f,.93f,-.1f),norm(v(.58f,-.8f,-.1f)))+.02f*noise(q*13),.02f);
 F armL=cone(q,v(-.41f,1.15f,-.05f),v(-.70f,.98f,-.2f),.135f,.115f);armL=smax(armL,dot(q-v(-.54f,1.07f,-.1f),norm(v(-.85f,-.5f,-.2f)))+.02f*noise(q*12+v(3,1,2)),.02f);
 d=smin(d,min(armR,armL),.05f);
 // bacaklar
 F lr=smin(cone(p,v(.17f,-.15f,.02f),v(.27f,-1.15f,.40f),.26f,.175f),cone(p,v(.27f,-1.15f,.40f),v(.24f,-2.2f,.28f),.17f,.115f),.07f);
 F ll=smin(cone(p,v(-.18f,-.15f,-.04f),v(-.26f,-1.2f,-.06f),.26f,.17f),cone(p,v(-.26f,-1.2f,-.06f),v(-.32f,-2.25f,-.5f),.17f,.12f),.07f);
 F legs=min(lr,ll);
 // etek: bacakları saran, arkaya savrulan kumaş
 F t=cl((.15f-p.y)/2.5f);V c=v(-.02f-.10f*t,p.y,-.02f-.46f*t*t);F rx=mix(.40f,.66f,powf(t,1.15f)),rz=mix(.33f,.98f,powf(t,1.2f));
 V e=p-c;F ang=atan2f(e.x/rx,e.z/rz);F rr=sqrtf(e.x*e.x/(rx*rx)+e.z*e.z/(rz*rz));F sk=(rr-1)*min(rx,rz)*.85f;
 sk=smax(sk,p.y-.28f,.1f);sk=smax(sk,-2.42f-p.y,.03f);
 F skirt=smin(sk+.05f+.05f*t,legs-.02f,.20f);
 // kıvrımlar
 F wv=noise(v(p.x*1.4f,p.y*.8f,p.z*1.4f));
 F f1=fold(ang*11+t*5.5f*sinf(ang*1.0f+.6f)+wv*4.5f);F f2=fold(ang*23-t*4+wv*9+1.3f);
 F tight=ss(.0f,.16f,legs); // dizde kumaş gergin
 F amp=mix(.018f,.095f,ss(.05f,.95f,t))*mix(.28f,1,tight);
 skirt-=amp*(f1-.55f)+amp*.32f*(f2-.5f);
 // gövdedeki ince khiton: çapraz ve dikey ince kıvrım
 F w2=noise(q*2.1f);F up=ss(1.32f,1.05f,q.y)*ss(-.1f,.25f,q.y);
 F f3=fold(q.x*30+sinf(q.y*3.2f+q.x*3)*3.4f+w2*7);F f4=fold((q.y-1.9f*sqrtf(q.x*q.x+.012f))*40+w2*7);
 F mm=ss(.44f,.62f,q.y);
 F front=d-up*(.026f*(f3-.4f)*(1-mm*.25f)+.017f*mm*(f4-.4f))-.012f*up;
 F belt=max(fabsf(q.y-.60f+.03f*sinf(q.x*5))-.035f,d-.026f);front=smin(front,belt,.03f);
 // belde kıvrılan manto
 F roll=1e9;{V a=v(.46f,.10f,.02f);for(int i=1;i<=7;i++){F s=i/7.f;F an=mix(-.15f,3.3f,s);V b=v(cosf(an)*.45f,.10f-.22f*sinf(an*.9f)*.9f-.12f*s,.36f*sinf(an)+.03f);roll=min(roll,cone(p,a,b,.085f,.085f));a=b;}roll-=.03f*(fold(ang*7+p.y*34+wv*8)-.5f);}
 F D=smin(front,skirt,.07f);D=smin(D,roll,.06f);
 return D*.62f;}
static F map(V p){F d=body(p);V m=p;m.x=fabsf(m.x);d=smin(d,wing(m),.04f);d=min(d,base(p));return d;}
static V nrm(V p,F e=.0016f){V a=v(1,-1,-1),b=v(-1,-1,1),c=v(-1,1,-1),d=v(1,1,1);return norm(a*map(p+a*e)+b*map(p+b*e)+c*map(p+c*e)+d*map(p+d*e));}
static F march(V o,V d,F tm){F t=0;for(int i=0;i<260;i++){F h=map(o+d*t);if(h<.0007f*(1+t*.1f)){for(int k=0;k<4;k++)t+=map(o+d*t);return t;}t+=h;if(t>tm)break;}return -1;}
static F shad(V o,V d,F k,F tm=5){F r=1,t=.02f;for(int i=0;i<150&&t<tm;i++){F h=map(o+d*t);if(h<.0006f)return 0;r=min(r,k*h/t);t+=cl(h*.7f,.01f,.12f);}r=cl((r-.04f)*1.45f);return r*r*(3-2*r);}
int main(int c,char**a){int W=atoi(a[1]),H=atoi(a[2]),AA=atoi(a[3]);F yaw=atof(a[4]);setup();int mt=c>7?atoi(a[7]):0;
 V ta=v(.0f,c>9?atof(a[9]):-.02f,-.45f);F R=11.5f,ph=.03f;V ro=ta+v(sinf(yaw)*cosf(ph),sinf(ph),cosf(yaw)*cosf(ph))*R;V f=norm(ta-ro),r=norm(cross(f,v(0,1,0))),u=cross(r,f);F fl=atof(a[5]);
 vector<float> im(W*H*4);V k1=norm(cross(v(0,1,0),f));
 V L1=norm(r*-.95f+u*.75f-f*.42f),L2=norm(r*1.0f+u*.25f+f*.55f),L3=norm(r*-.5f+u*.6f+f*.9f);
 #pragma omp parallel for schedule(dynamic,4)
 for(int y=0;y<H;y++)for(int x=0;x<W;x++){F s[4]={0,0,0,0};for(int q=0;q<AA*AA;q++){F X=(x+(q%AA+.5f)/AA-W*atof(a[6]))/H,Y=-(y+(q/AA+.5f)/AA-H*.5f)/H;V d=norm(f*fl+r*X+u*Y);V o=ro+d*(R-4.2f);F t=march(o,d,8.5f);if(t<0)continue;
   V p=o+d*t,n=nrm(p);F ao=1,sc=1,oc=0;for(int i=1;i<=6;i++){F h=.018f*i*i;oc+=(h-map(p+n*h))*sc;sc*=.62f;}ao=cl(1-1.9f*oc);ao*=ao;
   V po=p+n*.004f;F l1=max(0.f,dot(n,L1));if(l1>0)l1*=shad(po,L1,11);F l2=max(0.f,dot(n,L2));if(l2>0)l2*=shad(po,L2,9);F l3=max(0.f,dot(n,L3));if(l3>0)l3*=shad(po,L3,9);
   F sky=.5f+.5f*n.y;V hv=norm(L1-d);F sp=powf(max(0.f,dot(n,hv)),38)*l1;V h2=norm(L2-d);F s2=powf(max(0.f,dot(n,h2)),26)*l2;F fr=powf(1-cl(-dot(n,d)),4);
   F al=.80f+.10f*(noise(p*3)-.5f)+.05f*(noise(p*17)-.5f);F vein=fabsf(noise(p*1.7f+v(0,noise(p*4)*.9f,0))-.5f);al-=.10f*ss(.02f,.0f,vein);
   F wrap=max(0.f,(dot(n,L1)+.35f)/1.35f)*.10f*ao;
   F bs=p.y<-2.36f&&base(p)<.004f?.40f:1; if(p.y<-2.72f)bs=.13f;
   F lit=al*bs*(1.34f*l1+.32f*l2+.12f*l3+(.025f+.06f*sky)*ao+wrap)+(.22f*sp+.12f*s2+.05f*fr*ao);
   F fade=1; V tn=mt==1?v(.42f,.44f,.47f):mt==2?v(.50f,.30f,.15f):v(1,.985f,.955f);if(p.y<-2.36f&&base(p)<.004f)tn=mt?v(.35f,.35f,.36f):tn;F spx=mt==2?(1.3f*sp+.8f*s2+.12f*fr*ao):mt==1?(.25f*sp+.12f*s2):0;V co=v(lit*tn.x+spx*(mt==2?1.f:1),lit*tn.y+spx*(mt==2?.68f:1),lit*tn.z+spx*(mt==2?.40f:1))+v(.55f,.72f,1)*(.028f*ao*(1-l1)*bs);
   s[0]+=co.x*fade;s[1]+=co.y*fade;s[2]+=co.z*fade;s[3]+=1;}
  int i=(y*W+x)*4;F n=AA*AA;for(int k=0;k<4;k++)im[i+k]=s[k]/n;}
 vector<unsigned char> o(W*H*4);for(int i=0;i<W*H;i++){F al=im[i*4+3];for(int k=0;k<3;k++){F c=al>0?im[i*4+k]/al:0;c*=.92f;c=(c*(2.51f*c+.03f))/(c*(2.43f*c+.59f)+.14f);o[i*4+k]=(unsigned char)(255*powf(cl(c),1/2.2f)+.5f);}o[i*4+3]=(unsigned char)(255*al+.5f);}
 fwrite(o.data(),1,o.size(),stdout);}
