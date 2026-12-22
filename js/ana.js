/* MME analisis lagu: tempo, beat map, birama, ketukan 1, usulan section. Input: Float32Array mono, sr (disarankan 22050). */
function mmeAnalyze(x,sr,opt){
  opt=opt||{};
  const N=1024,H=256,half=N/2,fps=sr/H,nfr=Math.max(0,Math.floor((x.length-N)/H)+1);
  /* --- FFT radix-2 --- */
  const rev=new Uint32Array(N);for(let i=0,b=Math.log2(N);i<N;i++){let r=0;for(let k=0;k<b;k++)r|=((i>>k)&1)<<(b-1-k);rev[i]=r}
  const cosT=new Float64Array(half),sinT=new Float64Array(half);for(let i=0;i<half;i++){cosT[i]=Math.cos(2*Math.PI*i/N);sinT[i]=-Math.sin(2*Math.PI*i/N)}
  const re=new Float64Array(N),im=new Float64Array(N),win=new Float64Array(N);for(let i=0;i<N;i++)win[i]=0.5-0.5*Math.cos(2*Math.PI*i/N);
  function fft(){for(let i=0;i<N;i++){const j=rev[i];if(j>i){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t}}
    for(let s=2;s<=N;s<<=1){const h=s>>1,st=N/s;for(let i=0;i<N;i+=s)for(let k=0;k<h;k++){const c=cosT[k*st],sn=sinT[k*st],a=i+k,b=a+h,tr=re[b]*c-im[b]*sn,ti=re[b]*sn+im[b]*c;re[b]=re[a]-tr;im[b]=im[a]-ti;re[a]+=tr;im[a]+=ti}}}
  /* --- fitur per frame --- */
  const flux=new Float32Array(nfr),low=new Float32Array(nfr),rms=new Float32Array(nfr),chroma=new Float32Array(nfr*12),band=new Float32Array(nfr*3);
  const pc=new Int8Array(half+1).fill(-1),bk=new Uint8Array(half+1);
  for(let k=1;k<=half;k++){const f=k*sr/N;if(f>80&&f<5000)pc[k]=((Math.round(12*Math.log2(f/440))+9)%12+12)%12;bk[k]=f<250?0:f<2000?1:2}
  const lowK=Math.max(1,Math.floor(150*N/sr));
  let prev=new Float32Array(half+1),cur=new Float32Array(half+1);
  for(let t=0;t<nfr;t++){
    const o=t*H;let e=0;
    for(let i=0;i<N;i++){const v=x[o+i];e+=v*v;re[i]=v*win[i];im[i]=0}
    rms[t]=Math.sqrt(e/N);fft();
    let fl=0,lf=0;
    for(let k=0;k<=half;k++){const m=Math.hypot(re[k],im[k]),l=Math.log1p(100*m);cur[k]=l;const d=l-prev[k];if(d>0){fl+=d;if(k>0&&k<=lowK)lf+=d}
      if(k>0){const p=pc[k];if(p>=0)chroma[t*12+p]+=m;band[t*3+bk[k]]+=m*m}}
    flux[t]=t?fl:0;low[t]=t?lf:0;const tmp=prev;prev=cur;cur=tmp;
  }
  /* --- onset envelope --- */
  const on=new Float32Array(nfr),W=Math.round(fps);let acc=0;
  {const c=new Float64Array(nfr+1);for(let i=0;i<nfr;i++)c[i+1]=c[i]+flux[i];
   for(let i=0;i<nfr;i++){const a=Math.max(0,i-(W>>1)),b=Math.min(nfr,i+(W>>1)+1);on[i]=Math.max(0,flux[i]-(c[b]-c[a])/(b-a))}}
  /* --- area bersuara --- */
  let rmax=0;for(let i=0;i<nfr;i++)if(rms[i]>rmax)rmax=rms[i];
  let fs=0,ls=nfr-1;while(fs<nfr&&rms[fs]<0.02*rmax)fs++;while(ls>0&&rms[ls]<0.02*rmax)ls--;
  const firstSound=fs/fps,lastSound=(ls*H+N)/sr;
  /* --- tempo global (autokorelasi pada bagian aktif) --- */
  const a0=Math.min(ls,fs+Math.round(0.1*(ls-fs))),a1=ls;let mu=0;for(let i=a0;i<a1;i++)mu+=on[i];mu/=Math.max(1,a1-a0);
  const lagMin=Math.floor(60*fps/230),lagMax=Math.ceil(60*fps/38),ac=new Float64Array(lagMax+2);
  for(let l=0;l<=lagMax+1;l++){let s=0;for(let i=a0;i+l<a1;i++)s+=(on[i]-mu)*(on[i+l]-mu);ac[l]=s}
  const ac0=ac[0]||1;for(let l=0;l<ac.length;l++)ac[l]/=ac0;
  const interp=l=>{const a=ac[l-1],b=ac[l],c=ac[l+1],d=a-2*b+c;return d?l+0.5*(a-c)/d:l};
  const acAt=bpm=>{const l=60*fps/bpm,i=Math.floor(l),f=l-i;return ac[i]*(1-f)+ac[i+1]*f};
  let best=-1e9,bl=0;
  for(let l=Math.max(2,Math.floor(60*fps/160));l<=Math.ceil(60*fps/50);l++){if(ac[l]>ac[l-1]&&ac[l]>=ac[l+1]){const bpm=60*fps/l,w=Math.exp(-0.5*(Math.log2(bpm/100)/1)**2),v=ac[l]*w;if(v>best){best=v;bl=l}}}
  if(!bl)bl=Math.round(60*fps/100);
  const pulseLag=opt.pulseBpm?60*fps/Math.min(230,Math.max(35,opt.pulseBpm)):interp(bl),pulseBpm=60*fps/pulseLag;
  const ac3=pulseBpm*3<230?acAt(pulseBpm*3):0,ac2=pulseBpm*2<230?acAt(pulseBpm*2):0,compound=ac3>ac2+0.04&&ac3>0.04;
  /* --- beat tracking DP (ikut tempo yang bergeser) --- */
  let sd=0,mo=0;for(let i=0;i<nfr;i++)mo+=on[i];mo/=nfr||1;for(let i=0;i<nfr;i++)sd+=(on[i]-mo)**2;sd=Math.sqrt(sd/(nfr||1))||1;
  const P=pulseLag,alpha=100,score=new Float64Array(nfr),back=new Int32Array(nfr).fill(-1);
  const g=new Float32Array(nfr);{const r=Math.max(1,Math.round(P/32));for(let i=0;i<nfr;i++){let s=0,ws=0;for(let k=-2*r;k<=2*r;k++){const j=i+k;if(j<0||j>=nfr)continue;const w=Math.exp(-0.5*(k/r)**2);s+=w*on[j];ws+=w}g[i]=s/ws/sd}}
  for(let t=0;t<nfr;t++){
    const lo=Math.max(0,Math.round(t-2*P)),hi=Math.round(t-P/2);let bv=-1e18,ba=-1;
    for(let u=lo;u<=hi;u++){const v=score[u]-alpha*Math.log((t-u)/P)**2;if(v>bv){bv=v;ba=u}}
    score[t]=g[t]+(ba>=0&&bv>0?bv:0);back[t]=ba>=0&&bv>0?ba:-1;
  }
  let endF=Math.min(nfr-1,ls),last=endF;{let m=-1e18;for(let t=Math.max(0,Math.round(endF-P));t<=endF;t++)if(score[t]>m){m=score[t];last=t}}
  const bf=[];for(let t=last;t>=0;t=back[t])bf.push(t);bf.reverse();
  /* perpanjang ke awal file */
  while(bf.length>1&&bf[0]-P>-P*0.5&&bf[0]>P*0.6)bf.unshift(Math.round(bf[0]-(bf[1]-bf[0])));
  /* pukulan baru terbaca saat masuk ke ujung jendela FFT, jadi waktu frame lebih awal ±31 ms dari bunyinya (diukur dengan click sintetis) */
  const GESER=0.66*N/sr;
  let bt=bf.map(f=>f*H/sr+GESER);
  /* haluskan: regresi linear lokal ±4 ketukan */
  const sm=bt.map((_,i)=>{const a=Math.max(0,i-4),b=Math.min(bt.length-1,i+4);let n=0,sx=0,sy=0,sxx=0,sxy=0;for(let j=a;j<=b;j++){n++;sx+=j;sy+=bt[j];sxx+=j*j;sxy+=j*bt[j]}const k=(n*sxy-sx*sy)/(n*sxx-sx*sx||1);return(sy-k*sx)/n+k*i});
  bt=sm;
  /* tempo tetap? */
  const ix=[];for(let i=0;i<bt.length;i++)if(bt[i]>=firstSound&&bt[i]<=lastSound)ix.push(i);
  let lin=null,maxDev=0;
  if(ix.length>8){let n=ix.length,sx=0,sy=0,sxx=0,sxy=0;for(const i of ix){sx+=i;sy+=bt[i];sxx+=i*i;sxy+=i*bt[i]}const k=(n*sxy-sx*sy)/(n*sxx-sx*sx),c=(sy-k*sx)/n;lin={k,c};for(const i of ix)maxDev=Math.max(maxDev,Math.abs(bt[i]-(c+k*i)))}
  let steady=!!lin&&maxDev<0.025,bpmPas=0;
  /* Tempo stabil: garis lurus dari ketukan bisa meleset sedikit (87,92 padahal 88) sehingga click makin lama makin bergeser.
     Cari tempo & fase yang paling menempel ke pukulan di SELURUH lagu, lalu bulatkan bila hasilnya sama baiknya. */
  if(lin&&maxDev<0.5*P/fps){
    const o2=new Float32Array(nfr);{const r=2;for(let i=0;i<nfr;i++){let s=0,w=0;for(let k=-r;k<=r;k++){const j=i+k;if(j<0||j>=nfr)continue;const v=Math.exp(-0.5*(k/1)**2);s+=v*on[j];w+=v}o2[i]=s/w}}
    const i0=ix[0],i1=ix[ix.length-1],nilai=(k,c)=>{let s=0,n=0;for(let i=i0;i<=i1;i++){const f=(c+k*i-GESER)*fps,a=Math.floor(f);if(a<0||a+1>=nfr)continue;s+=o2[a]*(1-f+a)+o2[a+1]*(f-a);n++}return n?s/n:0};
    const tengah=(i0+i1)/2,cari=(k,lebar,langkah)=>{const c0=lin.c+lin.k*tengah-k*tengah;let b=-1,bc=c0;for(let d=-lebar;d<=lebar+1e-9;d+=langkah){const v=nilai(k,c0+d);if(v>b){b=v;bc=c0+d}}return{v:b,c:bc,k}};
    let terbaik=cari(lin.k,0.06,0.003);const rentang=Math.min(0.006,0.12/Math.max(1,i1-i0)/lin.k*2);
    for(let q=-40;q<=40;q++){const r=cari(lin.k*(1+rentang*q/40),0.06,0.003);if(r.v>terbaik.v)terbaik=r}
    const bulat=Math.round(60/terbaik.k);if(Math.abs(60/terbaik.k-bulat)<0.12){const r=cari(60/bulat,0.06,0.003);if(r.v>=terbaik.v*0.97)terbaik=r}
    let ikut=0,n=0;for(const i of ix){const f=(bt[i]-GESER)*fps,a=Math.floor(f);if(a<0||a+1>=nfr)continue;ikut+=o2[a]*(1-f+a)+o2[a+1]*(f-a);n++}ikut=n?ikut/n:0;
    if(terbaik.v>=ikut*(steady?0.9:0.96)){const h=cari(terbaik.k,0.008,0.001),z=h.v>=terbaik.v?h:terbaik;steady=true;lin={k:z.k,c:z.c};bpmPas=60/z.k;maxDev=0}
  }
  if(steady)bt=bt.map((_,i)=>lin.c+lin.k*i);
  /* tempo lokal (untuk info) */
  const segs=[];for(let s=0;s+8<ix.length;s+=Math.max(8,Math.floor(ix.length/6))){const i0=ix[s],i1=ix[Math.min(ix.length-1,s+16)];segs.push(+(60*(i1-i0)/(bt[i1]-bt[i0])).toFixed(1))}
  /* --- fitur per ketukan --- */
  const nb=bt.length,bfr=bt.map(t=>Math.min(nfr-1,Math.max(0,Math.round((t-GESER)*fps))));
  const bC=[],bE=new Float64Array(nb),bL=new Float64Array(nb),bB=[];
  for(let i=0;i<nb;i++){const a=bfr[i],b=i+1<nb?bfr[i+1]:Math.min(nfr,a+Math.round(P));const c=new Float64Array(12),bb=new Float64Array(3);let e=0,n=0;
    for(let t=a;t<Math.max(b,a+1)&&t<nfr;t++){for(let k=0;k<12;k++)c[k]+=chroma[t*12+k];for(let k=0;k<3;k++)bb[k]+=band[t*3+k];e+=rms[t];n++}
    let cs=0;for(let k=0;k<12;k++)cs+=c[k];for(let k=0;k<12;k++)c[k]/=cs||1;bC.push(c);bB.push(bb);bE[i]=Math.log((e/(n||1))+1e-4);
    let lm=0;for(let t=Math.max(0,a-2);t<=Math.min(nfr-1,a+2);t++)lm=Math.max(lm,low[t]);bL[i]=lm}
  const zs=v=>{let m=0,s=0;for(const x of v)m+=x;m/=v.length||1;for(const x of v)s+=(x-m)**2;s=Math.sqrt(s/(v.length||1))||1;return v.map(x=>(x-m)/s)};
  const cf=bC.map((c,i)=>{if(!i)return 0;let s=0;for(let k=0;k<12;k++)s+=Math.abs(c[k]-bC[i-1][k]);return s});
  const beatsPerBar=4;
  const jump=Array.from(bE,(_,i)=>{if(i<beatsPerBar||i+beatsPerBar>nb)return 0;let a=0,b=0;for(let k=0;k<beatsPerBar;k++){a+=bE[i+k];b+=bE[i-1-k]}return Math.max(0,(a-b)/beatsPerBar)});
  const zc=zs(cf),zl=zs(Array.from(bL)),zj=zs(jump);
  let eSorted=Array.from(bE).sort((a,b)=>a-b),eThr=eSorted[Math.floor(eSorted.length*0.3)]||-9;
  const phaseScore=ph=>{let s=0,n=0;for(let i=ph;i<nb;i+=beatsPerBar){if(bE[i]<eThr)continue;s+=zc[i]+0.5*zl[i]+zj[i];n++}return n?s/n:-9};
  const scores=[...Array(beatsPerBar).keys()].map(phaseScore);
  const down=scores.indexOf(Math.max(...scores));
  return{v:2,sr,firstSound,lastSound,duration:x.length/sr,pulseBpm:bpmPas||pulseBpm,compound,steady,maxDev,segs,beats:bt,down,scores,beatFeat:{bC,bE,bB}};
}

/* Bangun bar dari beat map + usulan section */
/* A.potong = indeks ketukan tempat bar baru mulai setelah bar pendek (2/4). Hasil .ketuk = {indeks bar: jumlah ketukan}. */
function mmeBars(A,beatsPerBar,down,shift){
  const geser=(shift||0)+(A.v>=2?0:0.0307);   // analisis versi lama menaruh ketukan 31 ms terlalu awal
  const bt=A.beats.map(t=>t+geser),B=beatsPerBar;
  let d=((down%B)+B)%B;
  const pot=B===4&&A.potong?A.potong.map(q=>q+((down-A.down)%B)):[];
  const starts=[],isi=[];for(let i=d;i<bt.length;){starts.push(i);const q=pot.find(x=>x>i&&x<i+B),nx=q===undefined?i+B:q;isi.push(nx-i);i=nx}
  /* bar penuh dari beat; bar awal sebelum ketukan 1 pertama diekstrapolasi */
  const barT=starts.map(i=>bt[i]),beatIdx=starts.slice(),bd=bt.length>1?(bt[bt.length-1]-bt[0])/(bt.length-1):0.6;
  if(barT.length<2)return null;
  while(barT[0]>Math.max(0.05,A.firstSound-0.05)){const L=isi[0]===B?barT[1]-barT[0]:bd*B;barT.unshift(barT[0]-L);beatIdx.unshift(null);isi.unshift(B)}
  /* buang bar setelah suara habis, sisakan 1 bar ekor */
  while(barT.length>2&&barT[barT.length-2]>A.lastSound)barT.pop();
  if(barT[barT.length-1]<A.lastSound){const L=bd*B;while(barT[barT.length-1]<A.lastSound)barT.push(barT[barT.length-1]+L)}
  const ketuk={};for(let i=0;i<barT.length-1;i++)if(isi[i]&&isi[i]!==B)ketuk[i]=isi[i];
  return{barT,total:barT.length-1,ketuk};
}
function mmeSections(A,bars,B){
  const {bC,bE,bB}=A.beatFeat,bt=A.beats,nb=bt.length,T=bars.total,barT=bars.barT;
  /* fitur per bar */
  const feat=[];const energy=[];
  for(let b=0;b<T;b++){const t0=barT[b],t1=barT[b+1];const c=new Float64Array(12),bb=new Float64Array(3);let e=0,n=0;
    for(let i=0;i<nb;i++){if(bt[i]<t0-0.01||bt[i]>=t1-0.01)continue;for(let k=0;k<12;k++)c[k]+=bC[i][k];for(let k=0;k<3;k++)bb[k]+=bB[i][k];e+=bE[i];n++}
    const bs=bb[0]+bb[1]+bb[2]||1;feat.push([...Array.from(c,v=>v/(n||1)),...Array.from(bb,v=>Math.log(v/bs+1e-6)/6),n?e/n:-9]);energy.push(n?e/n:-9)}
  const D=feat[0]?feat[0].length:0;
  const mu=new Float64Array(D),sd=new Float64Array(D);for(const f of feat)for(let k=0;k<D;k++)mu[k]+=f[k]/T;for(const f of feat)for(let k=0;k<D;k++)sd[k]+=(f[k]-mu[k])**2/T;
  const Z=feat.map(f=>f.map((v,k)=>(v-mu[k])/(Math.sqrt(sd[k])||1)));
  const W=new Float64Array(D).fill(1);W[D-1]=2.5;
  const dist=(a,b)=>{let s=0;for(let k=0;k<D;k++)s+=W[k]*(a[k]-b[k])**2;return Math.sqrt(s)};
  const sim=(i,j)=>Math.exp(-dist(Z[i],Z[j])/4);
  /* novelty checkerboard, kernel 4 bar */
  const K=4,nov=new Float64Array(T);
  for(let i=K;i<=T-K;i++){let s=0;for(let a=-K;a<K;a++)for(let b=-K;b<K;b++){const sg=(a<0)===(b<0)?1:-1;s+=sg*sim(i+a,i+b)}nov[i]=s}
  let m=0,v=0,cnt=0;for(let i=K;i<=T-K;i++){m+=nov[i];cnt++}m/=cnt||1;for(let i=K;i<=T-K;i++)v+=(nov[i]-m)**2;v=Math.sqrt(v/(cnt||1));
  const cand=[];for(let i=K;i<=T-K;i++){if(nov[i]>m+0.4*v&&nov[i]>=nov[i-1]&&nov[i]>=nov[i+1])cand.push(i)}
  cand.sort((a,b)=>nov[b]-nov[a]);
  const bnd=[0];
  const fsBar=barT.findIndex((t,i)=>barT[i+1]>A.firstSound+0.5);
  for(const c of cand){if(bnd.every(x=>Math.abs(x-c)>=4))bnd.push(c)}
  bnd.sort((a,b)=>a-b);
  /* pecah section yang terlalu panjang (>16 bar) jadi blok 8 */
  const out=[];for(let i=0;i<bnd.length;i++){const s=bnd[i],e=i+1<bnd.length?bnd[i+1]:T;let p=s;while(e-p>16){out.push([p,p+8]);p+=8}out.push([p,e])}
  /* label: kelompokkan section yang mirip */
  const mean=([s,e])=>{const r=new Float64Array(D);for(let b=s;b<e;b++)for(let k=0;k<D;k++)r[k]+=Z[b][k]/(e-s);return r};
  const reps=[],labels=[];const means=out.map(mean);
  const all=[];for(let i=0;i<means.length;i++)for(let j=i+1;j<means.length;j++)all.push(dist(means[i],means[j]));all.sort((a,b)=>a-b);
  const thr=all.length?all[Math.floor(all.length*0.25)]:1;
  for(let i=0;i<out.length;i++){let L=-1,bd=1e9;for(let r=0;r<reps.length;r++){const d=dist(means[i],reps[r]);if(d<bd){bd=d;L=r}}if(L<0||bd>thr){reps.push(means[i]);L=reps.length-1}labels.push(L)}
  const eAll=energy.slice().sort((a,b)=>a-b),eMed=eAll[Math.floor(eAll.length/2)];
  const secE=out.map(([s,e])=>{let x=0;for(let b=s;b<e;b++)x+=energy[b];return x/(e-s)});
  const names=out.map((r,i)=>'Bagian '+String.fromCharCode(65+labels[i]));
  if(out.length>2&&secE[0]<eMed-0.4)names[0]='Intro';
  if(out.length>2&&secE[out.length-1]<eMed-0.4)names[out.length-1]='Outro';
  /* urutkan huruf supaya mulai dari A */
  const map={};let nx=0;for(let i=0;i<names.length;i++){if(!names[i].startsWith('Bagian'))continue;const L=names[i].slice(7);if(!(L in map))map[L]=String.fromCharCode(65+nx++);names[i]='Bagian '+map[L]}
  return out.map(([s,e],i)=>({name:names[i],bars:e-s}));
}
if(typeof module!=='undefined')module.exports={mmeAnalyze,mmeBars,mmeSections};
