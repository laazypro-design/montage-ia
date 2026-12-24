import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';
import './style.css';
import { parseSilences, makeActiveSegments } from './timeline.js';
const $ = id => document.getElementById(id);
const input = $('video-file'), ffmpeg = new FFmpeg();
let clips = [], outputUrl = null, ffmpegReady = false, busy = false;
function error(message){$('error').textContent=message;$('error').classList.remove('hidden');}
function progress(p,t,d){p=Math.max(0,Math.min(100,Number.isFinite(p)?p:0));$('progress-wrap').classList.remove('hidden');$('progress-bar').style.width=p+'%';$('progress-percent').textContent=Math.round(p)+'%';$('progress-title').textContent=t;$('progress-detail').textContent=d;}
function time(s){return Number.isFinite(s)?Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0'):'—';}
function buttons(){$('clip-count').textContent=clips.length+' clip(s)';$('start').disabled=busy||!clips.length;}
function renderLists(){
 const library=$('file-list'),editor=$('editor-list');library.replaceChildren();editor.replaceChildren();
 if(!clips.length)editor.innerHTML='<div class="empty-editor">Ajoute des vidéos pour construire ta timeline.</div>';
 clips.forEach((c,i)=>{
  const row=document.createElement('div');row.className='clip-row';
  const info=document.createElement('div');info.className='clip-info';
  const title=document.createElement('b');title.textContent=(i+1)+'. '+c.file.name;
  const sub=document.createElement('small');sub.textContent=time(c.duration)+' · '+(c.file.size/1048576).toFixed(1)+' Mo';info.append(title,sub);row.append(info);
  const actions=document.createElement('div');actions.className='clip-actions';
  [['↑',-1],['↓',1],['Retirer',0]].forEach(([label,move])=>{const b=document.createElement('button');b.className='mini-button';b.textContent=label;b.disabled=(move===-1&&i===0)||(move===1&&i===clips.length-1);b.onclick=()=>{if(move===0){clips.splice(i,1);URL.revokeObjectURL(c.url);}else{[clips[i],clips[i+move]]=[clips[i+move],clips[i]];}renderLists();buttons();};actions.append(b);});row.append(actions);library.append(row);
  const edit=document.createElement('div');edit.className='edit-clip';const h=document.createElement('b');h.textContent=(i+1)+'. '+c.file.name;edit.append(h);
  const fields=document.createElement('div');fields.className='trim-fields';
  [['in','Début (secondes)'],['out','Fin (secondes)']].forEach(([key,label])=>{const l=document.createElement('label');l.textContent=label;const n=document.createElement('input');n.type='number';n.min='0';n.max=String(c.duration);n.step='.1';n.value=c[key].toFixed(1);n.onchange=()=>{const v=Number(n.value);if(!Number.isFinite(v))return;c[key]=Math.max(0,Math.min(c.duration,v));if(c.out<=c.in)c.out=Math.min(c.duration,c.in+.1);renderLists();};l.append(n);fields.append(l);});edit.append(fields);editor.append(edit);
 });
 buttons();
}
async function addFiles(files){
 if(busy)return;$('error').classList.add('hidden');
 for(const file of [...files]){
  if(!(file.type.startsWith('video/')||/\.(mp4|mov|webm|mkv|m4v)$/i.test(file.name)))continue;
  const url=URL.createObjectURL(file);
  try{const duration=await new Promise((resolve,reject)=>{const v=document.createElement('video');v.preload='metadata';v.src=url;v.onloadedmetadata=()=>resolve(v.duration);v.onerror=()=>reject(new Error('Format non lisible : '+file.name));});if(!Number.isFinite(duration)||duration<=0)throw new Error('Durée invalide : '+file.name);clips.push({file,url,duration,in:0,out:duration});}catch(e){URL.revokeObjectURL(url);error(e.message);}
 }
 renderLists();
}
input.onchange=()=>{addFiles(input.files);input.value='';};
const dz=$('dropzone');['dragenter','dragover'].forEach(n=>dz.addEventListener(n,e=>{e.preventDefault();dz.classList.add('drag');}));['dragleave','drop'].forEach(n=>dz.addEventListener(n,e=>{e.preventDefault();dz.classList.remove('drag');}));dz.addEventListener('drop',e=>addFiles(e.dataTransfer.files));
async function loadEngine(){if(ffmpegReady)return;progress(3,'Chargement du moteur vidéo…','Téléchargement initial de FFmpeg WebAssembly (~30 Mo).');const base=import.meta.env.BASE_URL+'ffmpeg/';await ffmpeg.load({coreURL:await toBlobURL(base+'ffmpeg-core.js','text/javascript'),wasmURL:await toBlobURL(base+'ffmpeg-core.wasm','application/wasm')});ffmpegReady=true;}
function vf(){const ratio=$('ratio').value,h=Number($('resolution').value);if(ratio==='original')return 'scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1';const w=ratio==='9:16'?h*9/16:ratio==='1:1'?h:h*16/9;return 'scale='+Math.round(w)+':'+h+':force_original_aspect_ratio=decrease,pad='+Math.round(w)+':'+h+':(ow-iw)/2:(oh-ih)/2,setsar=1';}
function intersect(base,parts){const out=[];for(const [a,b] of parts){const x=Math.max(base[0],a),y=Math.min(base[1],b);if(y-x>.12)out.push([x,y]);}return out.length?out:[base];}
async function render(){
 if(busy||!clips.length)return;busy=true;buttons();$('error').classList.add('hidden');$('result').classList.add('hidden');
 const logs=[],onLog=({message})=>logs.push(message),onProgress=({progress:p})=>progress(35+Math.max(0,Math.min(1,p||0))*60,'Rendu du montage…','Encodage des clips dans l’ordre de la timeline.');
 const names=[],outName='montage-ai.mp4';ffmpeg.on('log',onLog);
 try{
  await loadEngine();const prepared=[];let total=0;
  for(let i=0;i<clips.length;i++){
   const c=clips[i];if(c.out<=c.in)throw new Error('La fin doit être après le début : '+c.file.name);
   const ext=(c.file.name.split('.').pop()||'mp4').toLowerCase().replace(/[^a-z0-9]/g,'')||'mp4',name='clip'+i+'.'+ext;names.push(name);
   progress(8+i/clips.length*20,'Préparation des clips…','Chargement de '+c.file.name);
   await ffmpeg.writeFile(name,new Uint8Array(await c.file.arrayBuffer()));logs.length=0;
   await ffmpeg.exec(['-i',name,'-t','0.05','-f','null','-']);const probe=logs.join('\n');
   const audio=/Stream #0:\d+[^\n]*Audio:/i.test(probe);let segments=[[c.in,c.out]];
   if($('silence-mode').value==='on'&&audio){logs.length=0;const code=await ffmpeg.exec(['-i',name,'-vn','-af','silencedetect=noise='+$('threshold').value+'dB:d='+$('silence-duration').value,'-f','null','-']);if(code!==0)throw new Error('Analyse audio impossible : '+c.file.name);segments=intersect([c.in,c.out],makeActiveSegments(c.duration,parseSilences(logs.join('\n'))));}
   prepared.push({name,segments,audio});total+=segments.reduce((s,p)=>s+p[1]-p[0],0);
  }
  const graph=[],concat=[];
  prepared.forEach((c,i)=>{
   const n=c.segments.length;graph.push('['+i+':v]split='+n+c.segments.map((_,j)=>'[v'+i+'_'+j+']').join(''));
   if(c.audio)graph.push('['+i+':a]asplit='+n+c.segments.map((_,j)=>'[a'+i+'_'+j+']').join(''));
   c.segments.forEach(([a,b],j)=>{
    graph.push('[v'+i+'_'+j+']trim=start='+a.toFixed(3)+':end='+b.toFixed(3)+',setpts=PTS-STARTPTS,'+vf()+($('fps').value==='original'?'':',fps='+$('fps').value)+'[vo'+i+'_'+j+']');
    if(c.audio)graph.push('[a'+i+'_'+j+']atrim=start='+a.toFixed(3)+':end='+b.toFixed(3)+',asetpts=PTS-STARTPTS[ao'+i+'_'+j+']');
    else graph.push('anullsrc=r=48000:cl=stereo,atrim=duration='+(b-a).toFixed(3)+'[ao'+i+'_'+j+']');
    concat.push('[vo'+i+'_'+j+'][ao'+i+'_'+j+']');
   });
  });
  graph.push(concat.join('')+'concat=n='+concat.length+':v=1:a=1[outv][outa]');
  const args=[];names.forEach(n=>args.push('-i',n));args.push('-filter_complex',graph.join(';'),'-map','[outv]','-map','[outa]','-c:v','libx264','-preset','ultrafast','-crf',$('quality').value,'-threads','1','-pix_fmt','yuv420p','-c:a','aac','-b:a',$('audio-bitrate').value,'-movflags','+faststart',outName);
  ffmpeg.on('progress',onProgress);const code=await ffmpeg.exec(args);if(code!==0)throw new Error('Rendu impossible. Réduis la résolution ou la durée des clips.');
  progress(97,'Préparation de ton export…','Création du MP4.');const data=await ffmpeg.readFile(outName);if(outputUrl)URL.revokeObjectURL(outputUrl);outputUrl=URL.createObjectURL(new Blob([data],{type:'video/mp4'}));$('preview').src=outputUrl;$('download').href=outputUrl;$('stats').textContent=clips.length+' clip(s) assemblé(s) · '+time(total)+' estimées · MP4 H.264 / AAC';$('result').classList.remove('hidden');progress(100,'Montage terminé !','Ton fichier est prêt à être téléchargé.');
 }catch(e){$('progress-wrap').classList.add('hidden');error(e?.message||'Erreur pendant le montage.');}
 finally{ffmpeg.off('log',onLog);ffmpeg.off('progress',onProgress);for(const n of names){try{await ffmpeg.deleteFile(n);}catch{}}try{await ffmpeg.deleteFile(outName);}catch{}busy=false;buttons();}
}
$('start').addEventListener('click',render);buttons();