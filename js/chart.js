/* MME chord & lirik: parser (chord di atas lirik + ChordPro), transpose, pencocokan section */
const MME_NOTE={C:0,'B#':0,'C#':1,Db:1,D:2,'D#':3,Eb:3,E:4,Fb:4,'E#':5,F:5,'F#':6,Gb:6,G:7,'G#':8,Ab:8,A:9,'A#':10,Bb:10,B:11,Cb:11};
const MME_SH=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'],MME_FL=['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
const MME_CHORD=/^([A-G][#b]?)((?:maj|min|m|dim|aug|sus|add|M|\+|°|ø|\d|\(|\)|#|b|-)*)(?:\/([A-G][#b]?))?$/;
const MME_NEUTRAL=/^(\|+|-+|\/+|x\d+|\d+x|\(x?\d+x?\)|\.+|%|N\.?(?:C\.?)?)$/i;
const MME_SEC='intro|verse|ayat|bait|pre[- ]?chorus|pre[- ]?reff?|chorus|reff?|refrain|bridge|interlude|instrumental|instrumen|musik|outro|ending|coda|tag|vamp|bagian|solo|break';
function mmeIsChord(t){t=t.replace(/^\(|\)$/g,'');return MME_CHORD.test(t)}
function mmeIsChordLine(t){const k=t.split(/\s+/).filter(Boolean);let c=0;for(const x of k){if(mmeIsChord(x))c++;else if(!MME_NEUTRAL.test(x))return false}return c>0}
function mmeClean(n){n=n.replace(/\s*\(?\s*(x\s*\d+|\d+\s*x)\s*\)?\s*$/i,'').replace(/[:\-–]+\s*$/,'').replace(/\s+/g,' ').trim();return n.charAt(0).toUpperCase()+n.slice(1)}
function mmeHeader(t){
  let m=t.match(/^\[([^\]]+)\]\s*:?$/);if(m&&!mmeIsChord(m[1].trim())&&!/\[/.test(m[1]))return{name:mmeClean(m[1])};
  m=t.match(new RegExp('^[\\[(<#*]*\\s*((?:'+MME_SEC+')\\b[^:\\])>]{0,20}?)\\s*[\\])>*]*\\s*[:.]?\\s*$','i'));
  if(m&&!mmeIsChordLine(t))return{name:mmeClean(m[1])};
  m=t.match(new RegExp('^[\\[(<#*]*\\s*((?:'+MME_SEC+')\\b[^:\\])>]{0,20}?)\\s*[\\])>*]*\\s*[:.]\\s*(.+)$','i'));
  if(m&&mmeIsChordLine(m[2].trim()))return{name:mmeClean(m[1]),rest:m[2].trim()};
  return null;
}
function mmeChordOnly(t){if(/\|/.test(t))return mmeBarRow(t);return{co:true,segs:t.split(/\s+/).filter(x=>mmeIsChord(x)).map(c=>({c:c.replace(/^\(|\)$/g,''),l:''}))}}
/* Dua chord yang ditulis menyatu dalam satu bar ("A+Bm", "A,Bm", "A-Bm", "A/Bm") → ["A","Bm"]. Chord sah ("A+", "D/F#", "C-5") dibiarkan. */
function mmePecahChord(x){
  if(mmeIsChord(x)||MME_NEUTRAL.test(x))return null;
  const ok=y=>mmeIsChord(y)||/^%$/.test(y)||/^N\.?(?:C\.?)?$/i.test(y);
  for(const re of [/[+,;&>→]+/,/[+,;&>→\-–]+/,/[+,;&>→\-–\/]+/]){const k=x.split(re).filter(Boolean);if(k.length>1&&k.every(ok))return k}
  return null;
}
/* Rapikan isi tiap kotak baris bar; baris lain tidak disentuh. */
function mmeRapikanBar(t){
  if(!/^\s*\|/.test(t))return t;
  return t.split('|').map(p=>{const k=p.trim().split(/\s+/).filter(Boolean);let ubah=false;
    const out=k.flatMap(x=>{if(k.length>1&&/^[+,;&>→]+$/.test(x)){ubah=true;return[]}const b=mmePecahChord(x.replace(/[,;]+$/,''));if(b){ubah=true;return b}if(/[,;]$/.test(x)&&mmeIsChord(x.replace(/[,;]+$/,''))){ubah=true;return[x.replace(/[,;]+$/,'')]}return[x]});
    return ubah?' '+out.join(' ')+' ':p}).join('|');
}
/* Baris bar: "| D | % | Bm A |" → satu sel per bar; % = ulang bar sebelumnya */
function mmeIsBarLine(t){if(!/^\|/.test(t))return false;const k=t.split(/[\s|]+/).filter(Boolean);return k.some(x=>/^%+$/.test(x)||/^N\.?(?:C\.?)?$/i.test(x)||mmeIsChord(x))&&k.every(x=>/^%+$/.test(x)||MME_NEUTRAL.test(x)||mmeIsChord(x))}
function mmeBarRow(t){const cells=[];for(const part of t.split('|')){const k=part.trim().split(/\s+/).filter(Boolean);if(!k.length)continue;const ch=[];for(const x of k){if(x==='%'||/^%+$/.test(x))ch.push('%');else if(/^N\.?(?:C\.?)?$/i.test(x))ch.push('N.C.');else if(mmeIsChord(x))ch.push(x.replace(/^\(|\)$/g,''))}if(ch.length)cells.push(ch)}
  return{co:true,bar:true,cells,segs:cells.flat().filter(c=>c!=='%').map(c=>({c,l:''}))}}
function mmeInline(raw){
  const parts=raw.split(/\[([^\]]+)\]/),segs=[];
  if(parts[0])segs.push({c:'',l:parts[0]});
  for(let i=1;i<parts.length;i+=2){const c=parts[i].trim();if(mmeIsChord(c))segs.push({c:c.replace(/^\(|\)$/g,''),l:parts[i+1]||''});else if(segs.length)segs[segs.length-1].l+=(parts[i+1]||'');else segs.push({c:'',l:parts[i+1]||''})}
  const co=segs.some(s=>s.c)&&segs.every(s=>!s.l.trim());
  return co?{co:true,segs:segs.filter(s=>s.c).map(s=>({c:s.c,l:''}))}:{segs};
}
function mmeMerge(cl,ly){
  const toks=[],re=/\S+/g;let m;while(m=re.exec(cl)){if(mmeIsChord(m[0]))toks.push([m.index,m[0].replace(/^\(|\)$/g,'')])}
  if(!toks.length)return mmeInline(ly);
  const L=ly.replace(/\s+$/,'').padEnd(toks[toks.length-1][0]+1,' '),segs=[];
  if(toks[0][0]>0)segs.push({c:'',l:L.slice(0,toks[0][0])});
  toks.forEach(([p,c],k)=>{const e=k+1<toks.length?toks[k+1][0]:L.length;segs.push({c,l:L.slice(p,e)})});
  return{segs};
}
/* Linimasa chord per bagian: [{pos (bar ke-, pecahan), c, li (baris), ci (urutan chord di baris)}].
   Baris bar = 1 sel per bar. Chord di baris lain berbagi sisa bar bagian secara rata. */
function mmeLinimasa(block,bars){
  const L=block?block.lines:[];if(!L.length||!bars)return[];
  let pakai=0,nLain=0;for(const l of L){if(l.bar)pakai+=l.cells.length;else nLain+=l.segs.filter(x=>x.c).length}
  const sisa=Math.max(0,bars-pakai),per=nLain?sisa/nLain:0,ev=[];let pos=0,prev=null;
  L.forEach((l,li)=>{if(l.bar){let ci=0;l.cells.forEach(cell=>{const n=cell.length;cell.forEach((c,j)=>{const cc=c==='%'?prev:c;if(cc)ev.push({pos:pos+j/n,c:cc,li,ci,rep:c==='%'});if(c!=='%')prev=c;ci++});pos+=1})}
    else{let ci=0;l.segs.forEach(x=>{if(!x.c)return;ev.push({pos,c:x.c,li,ci});prev=x.c;pos+=per;ci++})}});
  return ev.filter(e=>e.pos<bars+1e-6);
}
function mmeParseChart(txt){
  const out={key:null,blocks:[]},lines=String(txt||'').replace(/\r/g,'').split('\n');let cur=null;
  const push=ln=>{if(!cur){cur={name:'Lagu',lines:[]};out.blocks.push(cur)}cur.lines.push(ln)};
  const open=name=>{cur={name,lines:[]};out.blocks.push(cur)};
  for(let i=0;i<lines.length;i++){
    const raw=mmeRapikanBar(lines[i].replace(/\t/g,'    ')),t=raw.trim();let m;
    if(!t)continue;
    if(m=t.match(/^\{\s*(?:key|k)\s*:\s*([^}]+)\}$/i)){out.key=m[1].trim();continue}
    if(m=t.match(/^(?:key|kunci|nada dasar|do)\s*[:=]\s*([A-G][#b]?m?)\b/i)){out.key=m[1];continue}
    if(m=t.match(/^\{\s*(?:start_of_|so)(chorus|c|verse|v|bridge|b)\s*(?::\s*([^}]*))?\}$/i)){open(mmeClean((m[2]||'').trim()||{chorus:'Chorus',c:'Chorus',verse:'Verse',v:'Verse',bridge:'Bridge',b:'Bridge'}[m[1].toLowerCase()]));continue}
    if(m=t.match(/^\{\s*(?:c|comment|ci|comment_italic)\s*:\s*([^}]+)\}$/i)){const h=mmeHeader(m[1].trim());if(h)open(h.name);continue}
    if(/^\{.*\}$/.test(t))continue;
    if(/^(judul|title|lagu|artis|artist|penyanyi|band|oleh|by|capo|tempo|bpm|birama|album)\s*[:=]/i.test(t))continue;
    const h=mmeHeader(t);
    if(h){open(h.name);if(h.rest)push(mmeChordOnly(h.rest));continue}
    if(mmeIsBarLine(t)){push(mmeBarRow(t));continue}   // | C | Am | % | (juga | N.C. | % |)
    if(mmeIsChordLine(t)){
      if(/\|/.test(t)){push(mmeBarRow(t));continue}
      const nx=lines[i+1];
      if(nx!==undefined&&nx.trim()&&!mmeIsChordLine(nx.trim())&&!mmeHeader(nx.trim())&&!/\[[A-G]/.test(nx)&&!/^\{/.test(nx.trim())){push(mmeMerge(raw,nx.replace(/\t/g,'    ')));i++;continue}
      push(mmeChordOnly(t));continue;
    }
    push(mmeInline(raw.replace(/\s+$/,'')));
  }
  out.blocks=out.blocks.filter(b=>b.lines.length||b.name!=='Lagu');
  if(!out.key){for(const b of out.blocks)for(const l of b.lines)for(const s of l.segs)if(s.c&&!out.key){const m=s.c.match(MME_CHORD);if(m)out.key=m[1]+(/^m(?!aj)/.test(m[2])?'m':'')}}
  return out;
}
function mmeKeyInfo(key){const m=key&&key.match(/^([A-G][#b]?)(m?)/);if(!m||!(m[1] in MME_NOTE))return null;return{pc:MME_NOTE[m[1]],minor:!!m[2]}}
function mmeUseFlat(key,n){const k=mmeKeyInfo(key);if(!k)return false;const maj=((k.minor?k.pc+3:k.pc)+n+120)%12;return[5,10,3,8,1].includes(maj)}
function mmeNoteName(pc,flat){return(flat?MME_FL:MME_SH)[(pc%12+12)%12]}
function mmeTp(ch,n,flat){
  if(!n)return ch;const m=ch.match(MME_CHORD);if(!m||!(m[1] in MME_NOTE))return ch;
  return mmeNoteName(MME_NOTE[m[1]]+n,flat)+m[2]+(m[3]&&m[3] in MME_NOTE?'/'+mmeNoteName(MME_NOTE[m[3]]+n,flat):'');
}
function mmeTpKey(key,n){const k=mmeKeyInfo(key);if(!k)return key||'?';return mmeNoteName(k.pc+n,mmeUseFlat(key,n))+(k.minor?'m':'')}
function mmeCanon(n){return n.toLowerCase().trim().replace(/^(reff?|refrain)\b/,'chorus').replace(/^(ayat|bait)\b/,'verse').replace(/^pre[- ]?(chorus|reff?)\b/,'pre').replace(/^(interlude|instrumen(tal)?|musik)\b/,'inst').replace(/^(ending|coda)\b/,'outro').replace(/\s+/g,' ')}
function mmeFindBlock(chart,name){
  const c=mmeCanon(name),base=c.replace(/\s*\d+$/,''),B=chart.blocks,isi=b=>b.lines.length>0;
  const uji=[b=>mmeCanon(b.name)===c,b=>mmeCanon(b.name)===base,b=>mmeCanon(b.name).replace(/\s*\d+$/,'')===base];
  for(const t of uji){const b=B.find(x=>t(x)&&isi(x));if(b)return b}   // judul ulang tanpa isi ([Verse 2], [Chorus]) memakai isi bagian bernama sama
  for(const t of uji){const b=B.find(t);if(b)return b}
  return null;
}
if(typeof module!=='undefined')module.exports={mmeCanon,mmeHeader,mmeParseChart,mmeTp,mmeTpKey,mmeUseFlat,mmeFindBlock,mmeIsChord,mmeIsChordLine,mmeLinimasa,mmeBarRow,mmeIsBarLine};
