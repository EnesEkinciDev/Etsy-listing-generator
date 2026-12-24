// Tanıtım sayfasındaki figürler: kanatlı zafer, miğferli savaşçı, kedi, Anubis, baykuş (işaretli mesafe alanı + stüdyo ışığı).
// Dış model veya fotoğraf kullanmaz. Üretim sırasında çalışmaz; çıktılar public/brand/ altında depodadır. Yeniden üretmek için:
//   g++ -O3 -march=native -ffast-math -fopenmp scripts/figures/render.cpp -o /tmp/figures
//   /tmp/figures SAHNE EN BOY ÖRNEK GÖRÜNEN_YÜKSEKLİK X_MERKEZİ Y_MERKEZİ > çıktı.raw   (RGBA, saydam zemin)
//   pantheon.webp       row   2400 1067 2 7   -2.3 1.0
//   pantheon-tall.webp  group 1100 1360 2 8.6 0.15 0.95
//   empty-plinth.webp   empty 1800 900  2 5   -0.9 0.7
//   figure-warrior.webp 1 720 880 2 3.7 0 1.5 | figure-owl.webp 4 … 1.0 | figure-anubis.webp 3 … 1.55
// Ham çıktı #111214 zemine yayılıp WebP (kalite 84) olarak kaydedilir. Sahne yerleşimi: scenes.inc
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>
#include <algorithm>
#include <string>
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

static inline V rotY(V p,F a){F c=cosf(a),s=sinf(a);return v(c*p.x-s*p.z,p.y,s*p.x+c*p.z);}
static inline F box(V p,V c,V b,F r){V q=p-c;F x=fabsf(q.x)-b.x+r,y=fabsf(q.y)-b.y+r,z=fabsf(q.z)-b.z+r;V m=v(max(x,0.f),max(y,0.f),max(z,0.f));return min(max(x,max(y,z)),0.f)+len(m)-r;}
static inline F cyl(V p,F y0,F y1,F r,F e){F a=sqrtf(p.x*p.x+p.z*p.z)-r+e,b=fabsf(p.y-(y0+y1)*.5f)-(y1-y0)*.5f+e;return min(max(a,b),0.f)+sqrtf(max(a,0.f)*max(a,0.f)+max(b,0.f)*max(b,0.f))-e;}
static inline F rings(F t){return .5f+.5f*cosf(t*6.2832f);}
// malzeme: 0 ana yüzey, 1 altın/ikinci renk, 2 kaide
static F nike(V p,int*m){V q=v(p.x,p.y-2.72f,p.z);F d=body(q);V w=q;w.x=fabsf(w.x);d=smin(d,wing(w),.04f);F b=base(q);
 if(q.y<-2.72f)b=max(b,.0f+(-2.73f-q.y));if(m)*m=b<d?2:0;return min(d,b);}
static F socle(V p){F a=cyl(p,0,.13f,.46f,.02f),b=cyl(p,.12f,.2f,.36f,.03f);F c=cone(p,v(0,.18f,0),v(0,.62f,0),.2f,.26f);return smin(min(a,b),c,.05f);}
static F bustBody(V p,F w){V m=v(fabsf(p.x),p.y,p.z);F d=ell(p,v(0,.98f,-.03f),v(w*.86f,.62f,.40f));
 d=smin(d,cone(m,v(.12f,1.27f,-.06f),v(w*.74f,1.12f,-.06f),.20f,.235f),.16f);
 d=smax(d,m.x-w*.90f+.10f*(1.2f-p.y),.035f); // kol kesiti
 F q=m.x/w;F cut=.50f+.62f*q*q+.12f*fabsf(p.z)-p.y;d=smax(d,cut,.03f);return d;}
static F warrior(V p,int*m){V a=v(fabsf(p.x),p.y,p.z);F d=bustBody(p,.86f);
 // zırh göğsü
 F pec=len(v((a.x-.26f)*.9f,(p.y-1.02f)*1.15f,p.z-.14f))-.31f;d=smin(d,smax(pec,.64f-p.y,.03f),.08f);
 F nk=cone(p,v(0,1.2f,-.03f),v(0,1.75f,.02f),.27f,.24f);d=smin(d,nk,.1f);
 F yoke=fabsf(sqrtf(p.x*p.x*.72f+(p.z+.02f)*(p.z+.02f))-.40f)-.035f;F yk=max(yoke,fabsf(p.y-1.36f+.35f*a.x*a.x-.06f*p.z)-.10f);d=smin(d,yk,.03f);
 // kukuleta
 F h=ell(p,v(0,2.16f,-.04f),v(.45f,.53f,.56f));
 F low=ell(p,v(0,1.84f,-.0f),v(.45f,.80f,.56f));F line=1.50f-.20f*ss(.0f,.5f,p.z)+.10f*ss(-.1f,-.6f,p.z)*0+.10f*ss(.35f,.0f,fabsf(p.z-.05f));low=smax(low,line-p.y,.02f);h=smin(h,low,.12f);
 F flare=ell(p,v(0,1.56f,-.42f),v(.40f,.16f,.30f));h=smin(h,flare,.12f);
 F hOut=h;
 // göz ve yüz açıklığı (T)
 F ex=(a.x-.205f),ey=p.y-2.03f-.18f*ex;F eye=sqrtf(ex*ex/(.150f*.150f)+ey*ey/(.074f*.074f));eye=(eye-1)*.068f;
 F slit=max(a.x-(.050f+.05f*ss(1.75f,1.3f,p.y)),p.y-1.93f);F open=smin(eye,slit,.05f);
 F front=.08f-p.z;F cutd=max(open,front);
 F rim=max(fabsf(open-.030f)-.020f,fabsf(hOut)-.020f);rim=max(rim,front);
 h=smax(h,-cutd,.015f);h=smin(h,rim,.02f);
 F inner=ell(p,v(0,1.92f,-.04f),v(.34f,.60f,.42f));h=min(h,inner);
 F nose=max(max(fabsf(p.x)-(.030f+.018f*ss(2.1f,1.75f,p.y)),fabsf(p.y-1.97f)-.22f),max(hOut-.03f,-.06f-hOut));h=min(h,nose);
 // alın kabartması
 F brow=max(fabsf(p.y-2.24f-.10f*cosf(a.x*7))-.022f,fabsf(hOut)-.024f);brow=max(brow,.05f-p.z);h=smin(h,brow,.02f);
 d=min(d,h);
 // sorguç
 F cy=p.y-2.05f,cz=p.z+.06f,r=sqrtf(cy*cy+cz*cz),an=atan2f(cz,cy);// 0 tepe, + ön
 F lim=max(an-1.02f,-2.35f-an)*r;F tall=.34f+.05f*cosf(an+.3f);F mid=.54f+tall*.5f;
 F ridge=.0045f*sinf(an*64+3*sinf(r*7))+.004f*sinf(an*29+r*8);
 F cr=max(max(fabsf(r-mid)-tall*.5f-ridge*.8f,fabsf(p.x)-.085f+.05f*ss(.7f,1.f,r)-ridge*1.6f),lim);
 F hold=max(max(fabsf(r-.64f)-.055f,fabsf(p.x)-.05f),lim+.03f);d=min(d,min(cr*.8f,hold));
 F s=socle(p);d=smin(d,s,.03f);if(m)*m=s<=d+.002f&&p.y<.5f?2:cr*.8f<=d+.001f?1:0;return d*.8f;}
static F cat(V p,int*mm){V m=v(fabsf(p.x),p.y,p.z);F hn=ell(m,v(.27f,.56f,-.30f),v(.30f,.50f,.52f));
 F d=smin(cone(p,v(0,.50f,-.38f),v(0,1.45f,-.02f),.42f,.29f),hn,.12f);
 d=smin(d,ell(p,v(0,1.35f,.06f),v(.30f,.42f,.27f)),.12f);
 F leg=smin(cone(m,v(.15f,1.25f,.10f),v(.147f,.50f,.29f),.155f,.095f),cone(m,v(.147f,.50f,.29f),v(.15f,.12f,.33f),.092f,.085f),.02f);
 d=smin(d,leg,.07f);d=smin(d,ell(m,v(.15f,.08f,.43f),v(.10f,.085f,.17f)),.05f);
 F hp=ell(m,v(.36f,.09f,.10f),v(.11f,.09f,.27f));d=smin(d,hp,.06f);
 F nk=cone(p,v(0,1.5f,.03f),v(0,2.08f,.10f),.25f,.165f);d=smin(d,nk,.10f);
 V h=v(m.x,p.y,p.z);F hd=ell(h,v(0,2.24f,.15f),v(.245f,.215f,.26f));hd=smin(hd,ell(h,v(.12f,2.17f,.24f),v(.12f,.11f,.15f)),.08f);
 F mz=ell(h,v(0,2.145f,.40f),v(.105f,.078f,.10f));hd=smin(hd,mz,.09f);
 F br=cone(h,v(0,2.32f,.36f),v(0,2.19f,.475f),.045f,.030f);hd=smin(hd,br,.06f);
 // göz
 V e=h-v(.125f,2.255f,.365f);F el=sqrtf((e.x*e.x)/(.062f*.062f)+((e.y-.35f*e.x)*(e.y-.35f*e.x))/(.030f*.030f));hd+=.010f*ss(.35f,.0f,fabsf(el-1.15f));
 // kulak
 V a=v(.150f,2.36f,.10f),b=v(.235f,2.83f,.06f);V pa=h-a,ba=b-a;F t=cl(dot(pa,ba)/dot(ba,ba));V o=pa-ba*t;F w=.135f*powf(1-t,.75f)+.012f;F er=(sqrtf(o.x*o.x+o.y*o.y*.6f+o.z*o.z*3.2f)-w)*.6f;
 F in=(sqrtf(o.x*o.x+o.y*o.y*.6f+(o.z-.075f)*(o.z-.075f)*1.6f)-w*.78f)*.7f;er=smax(er,-in,.015f);hd=smin(hd,er,.045f);
 d=smin(d,hd,.07f);
 // kuyruk
 F tl=1e9;V pr=v(.05f,.12f,-.85f);for(int i=1;i<=9;i++){F s=i/9.f;F an=mix(-1.5f,1.05f,s);V c=v(cosf(an)*.60f,.085f,sinf(an)*.80f-.10f);tl=min(tl,cone(p,pr,c,.085f-.03f*(s-.11f),.085f-.03f*s));pr=c;}
 d=smin(d,tl,.03f);
 // geniş yaka: altın
 V ax=norm(v(0,1,.42f));F al=dot(p-v(0,1.72f,.06f),ax);F band=max(fabsf(al+.02f)-.17f,d-.022f);F rg=.007f*rings(al*17);band-=rg;
 F ear=1e9;{V c=p-v(.30f,2.42f,.10f);F q=sqrtf(c.x*c.x+c.y*c.y)-.075f;ear=sqrtf(q*q+c.z*c.z)-.014f;}
 F g=min(band,ear);F pl=box(p,v(0,-.09f,-.12f),v(.66f,.10f,.92f),.015f);F r=min(min(d,g),pl);if(mm)*mm=pl<=r?2:g<=r+.0005f?1:0;return r*.75f;}
static F anubis(V p,int*mm){V m=v(fabsf(p.x),p.y,p.z);F d=bustBody(p,.88f);
 F cr=sqrtf(p.x*p.x*.9f+(p.y-1.44f)*(p.y-1.44f)*1.15f+p.z*p.z*.55f);F col=max(cr-.60f,d-.030f);col-=.007f*rings(cr*12.f);
 F nk=cone(p,v(0,1.2f,-.03f),v(0,1.85f,.0f),.24f,.21f);d=smin(d,nk,.08f);
 F hd=ell(p,v(0,2.08f,.03f),v(.255f,.255f,.32f));
 F sn=cone(p,v(0,2.04f,.22f),v(0,1.93f,.80f),.165f,.072f);{F fl=ell(p,v(0,2.0f,.50f),v(.135f,.125f,.42f));sn=smin(sn,fl,.05f);}hd=smin(hd,sn,.10f);
 hd=smin(hd,ell(p,v(0,1.955f,.855f),v(.055f,.045f,.045f)),.03f);
 F mouth=fabsf(p.y-(1.955f-.19f*(p.z-.3f)))-.004f;hd+=.012f*ss(.016f,.0f,mouth)*ss(.32f,.45f,p.z);
 V e=m-v(.17f,2.12f,.27f);F el=sqrtf((e.z+.5f*e.x)*(e.z+.5f*e.x)/(.085f*.085f)+(e.y-.12f*e.z)*(e.y-.12f*e.z)/(.034f*.034f));hd-=.012f*ss(.4f,.0f,fabsf(el-1.2f));
 V a=v(.14f,2.24f,-.02f),b=v(.205f,3.02f,-.04f);V pa=m-a,ba=b-a;F t=cl(dot(pa,ba)/dot(ba,ba));V o=pa-ba*t;F w=.135f*powf(1-t,.62f)*(1+.35f*t)+.010f;F er=(sqrtf(o.x*o.x+o.y*o.y*.5f+o.z*o.z*2.8f)-w)*.6f;
 F in=(sqrtf(o.x*o.x+o.y*o.y*.5f+(o.z-.080f)*(o.z-.080f)*1.4f)-w*.80f)*.7f;er=smax(er,-in,.015f);
 // peruk
 F wg=ell(p,v(0,2.03f,-.13f),v(.40f,.40f,.36f));wg=smin(wg,cone(p,v(0,1.9f,-.20f),v(0,1.25f,-.30f),.33f,.30f),.1f);
 F lp=box(m,v(.305f,1.44f,.20f),v(.125f,.52f,.085f),.06f);F lp2=cone(m,v(.33f,2.05f,-.05f),v(.315f,1.78f,.18f),.12f,.12f);wg=smin(wg,smin(lp,lp2,.08f),.07f);
 F face=ell(p,v(0,2.02f,.32f),v(.27f,.30f,.34f));wg=smax(wg,-face,.03f);
 F sp=p.y*13.f+(p.z<.12f?-p.z*3:0);F st=rings(sp);F wigd=wg-.010f*ss(.35f,.65f,st);
 F r=min(min(d,min(hd,er)),min(wigd,col));F s=socle(p);r=smin(r,s,.02f);
 if(mm){*mm=0;if(s<=r+.002f&&p.y<.55f)*mm=2;else if(col<=r+.0008f)*mm=rings(cr*6.f+.25f)>.28f?1:0;else if(wigd<=r+.0008f&&st>.5f)*mm=1;}
 return r*.72f;}
static F owl(V p,int*mm){V m=v(fabsf(p.x),p.y,p.z);F d=ell(p,v(0,1.02f,-.02f),v(.56f,.82f,.50f));
 F hd=ell(p,v(0,1.82f,.06f),v(.52f,.40f,.43f));d=smin(d,hd,.14f);
 // yüz diskleri
 V c=m-v(.205f,1.86f,.40f);V n=norm(v(.30f,.02f,1));F h=dot(c,n);V o=c-n*h;F r=len(o);F disc=max(r-.235f,fabsf(h)-.055f);disc+=.035f*ss(.23f,.0f,r)-.008f*rings(atan2f(o.y,o.x)*22/6.2832f)*ss(.09f,.16f,r);d=smin(d,disc,.035f);
 F eye=len(c-n*.015f)-.092f;d=min(d,eye);F ring=fabsf(r-.105f)-.014f;d=smin(d,max(ring,fabsf(h-.045f)-.03f),.015f);
 F bk=cone(p,v(0,1.84f,.47f),v(0,1.67f,.575f),.055f,.018f);d=smin(d,bk,.03f);
 F tuft=cone(m,v(.27f,2.08f,.16f),v(.41f,2.36f,.12f),.105f,.018f);d=smin(d,tuft,.07f);
 F brow=cone(m,v(.03f,1.98f,.47f),v(.33f,2.12f,.30f),.040f,.045f);d=smin(d,brow,.05f);
 // göğüs tüyleri: pul dizisi
 if(d<.12f){F y=p.y*7.5f;int row=floorf(y);F an=atan2f(p.x,p.z)*6.2f+(row&1)*.5f;F fx=an-floorf(an)-.5f,fy=y-row;F sc=ss(.0f,.16f,fy-1.15f*fx*fx*1.6f);F mk=ss(1.55f,1.42f,p.y)*ss(.32f,.45f,p.y)*ss(-.1f,.15f,p.z);d-=.022f*(sc*(1-.6f*fy))*mk;}
 // kanat
 F wg=ell(m,v(.50f,.98f,-.10f),v(.15f,.70f,.40f));V w=m-v(.5f,1.5f,-.02f);F ln=.030f;
 F u=(-w.y+.45f*w.z),vv=(w.z+.35f*w.y);F ro=u*5.2f;int ri=floorf(ro);F fz=vv*8+(ri&1)*.5f;F fx=fz-floorf(fz)-.5f,fy=ro-ri;wg-=ln*(1-fy+1.2f*fx*fx)*ss(.02f,.25f,u)*.8f;d=smin(d,wg,.03f);
 F tl=box(p,v(0,.42f,-.52f),v(.20f,.40f,.06f),.04f);d=smin(d,tl,.08f);
 for(int i=-1;i<=1;i++)d=smin(d,cone(m,v(.20f,.22f,.18f),v(.20f+i*.09f,.05f,.46f),.07f,.045f),.03f);
 // katman izi (PLA)
 d-=.0030f*fabsf(sinf(p.y*3.14159f*31));
 F pl=box(p,v(0,-.14f,.0f),v(.62f,.15f,.60f),.02f);F q=min(d,pl);if(mm)*mm=pl<=q?2:(eye<=d+.012f?1:0);return q*.62f;}
struct Fig{int k;V p;F yaw,s;F pw,ph;int ma,mb;};static vector<Fig> sc;static F floorY=0;
static inline F fd(const Fig&f,V p,int*m){V q=rotY(p-f.p,f.yaw)*(1/f.s);F d;
 // sınır kutusu
 F bb=f.k==0?box(q,v(0,2.75f,-.9f),v(3.0f,2.9f,2.1f),0):box(q,v(0,1.55f,-.05f),v(1.25f,1.75f,1.15f),0);if(f.k==9)return 1e9;if(bb>.35f)return bb*f.s;
 d=f.k==0?nike(q,m):f.k==1?warrior(q,m):f.k==2?cat(q,m):f.k==3?anubis(q,m):owl(q,m);return d*f.s;}
static inline F ped(const Fig&f,V p){if(f.ph<=0)return 1e9;V c=f.p;F h=f.ph*.5f;V q=rotY(p-c,f.yaw);F y0=f.k==4?-.29f*f.s:f.k==2?-.19f*f.s:0;return box(q,v(0,y0-h,0),v(f.pw,h,f.pw*.92f),.012f);}
static F map(V p){F d=1e9;for(auto&f:sc){d=min(d,fd(f,p,0));d=min(d,ped(f,p));}return d;}
struct Mat{V c;F spec,gl,sp2;};
static Mat mats[]={{v(.70f,.69f,.665f),.20f,38,0},{v(.055f,.057f,.062f),.55f,60,0},{v(.62f,.40f,.17f),1.0f,34,1},{v(.40f,.42f,.45f),.12f,20,0},{v(.42f,.25f,.13f),1.0f,30,1},{v(.115f,.115f,.118f),.05f,20,0},{v(.80f,.785f,.755f),.2f,38,0}};
static Mat matAt(V p){F d=1e9;int id=5;for(auto&f:sc){int m=0;F e=fd(f,p,&m);if(e<d){d=e;id=m==1?f.mb:m==2?(f.ma==6||f.ma==0?0:f.ma):f.ma;if(m==2&&f.k!=0)id=f.ma;}F q=ped(f,p);if(q<d){d=q;id=5;}}return mats[id];}
static V nrm(V p,F e=.0016f){V a=v(1,-1,-1),b=v(-1,-1,1),c=v(-1,1,-1),d=v(1,1,1);return norm(a*map(p+a*e)+b*map(p+b*e)+c*map(p+c*e)+d*map(p+d*e));}
static F march(V o,V d,F tm){F t=0;for(int i=0;i<300;i++){F h=map(o+d*t);if(h<.0008f){for(int k=0;k<3;k++)t+=map(o+d*t);return t;}t+=h;if(t>tm)break;}return -1;}
static F shad(V o,V d,F k,F tm){F r=1,t=.02f;for(int i=0;i<140&&t<tm;i++){F h=map(o+d*t);if(h<.0006f)return 0;r=min(r,k*h/t);t+=cl(h*.75f,.012f,.30f);}r=cl((r-.04f)*1.45f);return r*r*(3-2*r);}
// kullanım: sahne W H AA odak merkezX merkezY > rgba
int main(int c,char**a){string S=a[1];int W=atoi(a[2]),H=atoi(a[3]),AA=atoi(a[4]);F zoom=atof(a[5]),cx=atof(a[6]),cy=atof(a[7]);setup();
 auto add=[&](int k,F x,F y,F z,F yaw,F s,F pw,int ma,int mb){sc.push_back({k,v(x,y,z),yaw,s,pw,y+1.f+3.f,ma,mb});};
 #include "scenes.inc"
 F R=26,ph=.045f;V ta=v(cx,cy,0);V ro=ta+v(0,sinf(ph),cosf(ph))*R;V f=norm(ta-ro),r=norm(cross(f,v(0,1,0))),u=cross(r,f);F fl=R/zoom; // zoom: dikeyde görünen birim
 V L1=norm(r*-.80f+u*.78f-f*.55f),L2=norm(r*1.0f+u*.30f+f*.50f),L3=norm(r*-.65f+u*.55f+f*.85f);
 vector<float> im(W*H*4);
 #pragma omp parallel for schedule(dynamic,4)
 for(int y=0;y<H;y++)for(int x=0;x<W;x++){F s[4]={0,0,0,0};for(int q=0;q<AA*AA;q++){F X=(x+(q%AA+.5f)/AA-W*.5f)/H,Y=-(y+(q/AA+.5f)/AA-H*.5f)/H;V d=norm(f*fl+r*X+u*Y);V o=ro+d*(R-6);F t=march(o,d,12);if(t<0)continue;
   V p=o+d*t,n=nrm(p);F ao=1,scl=1,oc=0;for(int i=1;i<=6;i++){F h=.018f*i*i;oc+=(h-map(p+n*h))*scl;scl*=.62f;}ao=cl(1-1.7f*oc);ao*=ao;
   Mat M=matAt(p);V po=p+n*.005f;F l1=max(0.f,dot(n,L1));if(l1>0)l1*=shad(po,L1,11,8);F l2=max(0.f,dot(n,L2));if(l2>0)l2*=shad(po,L2,9,8);F l3=max(0.f,dot(n,L3));if(l3>0)l3*=shad(po,L3,9,8);
   F sky=.5f+.5f*n.y;auto hs=[&](V L,F g){return powf(max(0.f,dot(n,norm(L-d))),g);};F fr=powf(1-cl(-dot(n,d)),4);
   F al=1+.10f*(noise(p*3)-.5f)+.05f*(noise(p*17)-.5f);F wrap=max(0.f,(dot(n,L1)+.35f)/1.35f)*.10f*ao;
   F df=al*(1.38f*l1+.42f*l2+.20f*l3+(.03f+.07f*sky)*ao+wrap);F g=M.spec*(1.1f*hs(L1,M.gl)*l1+.9f*hs(L2,M.gl*.7f)*l2+.7f*hs(L3,M.gl*.6f)*l3+.16f*fr*ao);
   V rf=d-n*(2*dot(d,n));F env=M.sp2*(.30f*ss(-.2f,.9f,rf.y)+.25f*ss(.3f,.95f,-rf.x))*ao;
   V co=M.sp2>0?M.c*(df*.55f+g*2.2f+env*1.5f):M.c*df+v(1,1,1)*g*.55f;co=co+v(.55f,.72f,1)*(.022f*ao*(1-l1))*(M.c.x<.1f?.5f:1);
   F fade=ss(cy-zoom*.5f,cy-zoom*.5f+zoom*.13f,p.y);co=co*fade;
   s[0]+=co.x;s[1]+=co.y;s[2]+=co.z;s[3]+=fade;}
  int i=(y*W+x)*4;F n=AA*AA;for(int k=0;k<4;k++)im[i+k]=s[k]/n;}
 vector<unsigned char> o(W*H*4);for(int i=0;i<W*H;i++){F al=im[i*4+3];for(int k=0;k<3;k++){F q=al>0?im[i*4+k]/al:0;q*=.92f;q=(q*(2.51f*q+.03f))/(q*(2.43f*q+.59f)+.14f);o[i*4+k]=(unsigned char)(255*powf(cl(q),1/2.2f)+.5f);}o[i*4+3]=(unsigned char)(255*cl(al)+.5f);}
 fwrite(o.data(),1,o.size(),stdout);}
