import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';
import './style.css';
import { parseSilences, makeActiveSegments } from './timeline.js';
import { hasEvidenceOverlap } from './evidence.js';
const $ = id => document.getElementById(id);
const input = $('video-file'); let ffmpeg = new FFmpeg();
let clips = [], assets = [], outputUrl = null, ffmpegReady = false, busy = false, autoVisualItems = [];
async function execTimed(args,label,timeoutMs=480000){let timer;try{return await Promise.race([ffmpeg.exec(args),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label+' : délai dépassé. Le moteur a été réinitialisé ; réessaie avec des clips plus courts ou en 480p.')),timeoutMs);})]);}catch(e){if(String(e.message).includes('délai dépassé')){try{ffmpeg.terminate();}catch{}ffmpeg=new FFmpeg();ffmpegReady=false;}throw e;}finally{clearTimeout(timer);}}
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
  try{if(file.size>150*1024*1024){URL.revokeObjectURL(url);error('Fichier trop lourd (>150 Mo) : '+file.name+'. Essaie un fichier plus léger.');continue;}const totalBytes=clips.reduce((sum,clip)=>sum+clip.file.size,0);if(totalBytes+file.size>450*1024*1024){error('Limite de sécurité mémoire atteinte : 450 Mo de vidéos au total sur cet appareil. Retire un clip ou utilise des fichiers plus légers pour éviter le blocage du Chromebook.');URL.revokeObjectURL(url);continue;}const duration=await new Promise((resolve,reject)=>{const v=document.createElement('video');v.preload='metadata';v.src=url;v.onloadedmetadata=()=>resolve(v.duration);v.onerror=()=>reject(new Error('Format non lisible : '+file.name));});if(!Number.isFinite(duration)||duration<=0)throw new Error('Durée invalide : '+file.name);clips.push({file,url,duration,in:0,out:duration,speed:1,volume:100});}catch(e){URL.revokeObjectURL(url);error(e.message);}
 }
 renderLists();renderStudio();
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
   await execTimed(['-i',name,'-t','0.05','-f','null','-'],'Lecture des informations vidéo',90000);const probe=logs.join('\n');
   const audio=/Stream #0:\d+[^\n]*Audio:/i.test(probe);let segments=[[c.in,c.out]];
   if($('silence-mode').value==='on'&&audio){logs.length=0;const code=await execTimed(['-i',name,'-vn','-af','silencedetect=noise='+$('threshold').value+'dB:d='+$('silence-duration').value,'-f','null','-'],'Analyse des silences',180000);if(code!==0)throw new Error('Analyse audio impossible : '+c.file.name);segments=intersect([c.in,c.out],makeActiveSegments(c.duration,parseSilences(logs.join('\n'))));}
   prepared.push({name,segments,audio});total+=segments.reduce((s,p)=>s+p[1]-p[0],0);
  }
  const graph=[],concat=[];
  prepared.forEach((c,i)=>{
   const n=c.segments.length;graph.push('['+i+':v]split='+n+c.segments.map((_,j)=>'[v'+i+'_'+j+']').join(''));
   if(c.audio)graph.push('['+i+':a]asplit='+n+c.segments.map((_,j)=>'[a'+i+'_'+j+']').join(''));
   c.segments.forEach(([a,b],j)=>{
    const speed=Number(c.speed||1),vol=Number(c.volume??100)/100,segmentDuration=(b-a)/speed,edgeFade=Math.min(0.12,segmentDuration/4);
    graph.push('[v'+i+'_'+j+']trim=start='+a.toFixed(3)+':end='+b.toFixed(3)+',setpts=PTS-STARTPTS,'+vf()+',setpts=PTS/'+speed+($('fps').value==='original'?'':',fps='+$('fps').value)+',fade=t=in:st=0:d='+edgeFade.toFixed(3)+',fade=t=out:st='+Math.max(0,segmentDuration-edgeFade).toFixed(3)+':d='+edgeFade.toFixed(3)+'[vo'+i+'_'+j+']');
    if(c.audio)graph.push('[a'+i+'_'+j+']atrim=start='+a.toFixed(3)+':end='+b.toFixed(3)+',asetpts=PTS-STARTPTS'+(speed===1?'':',atempo='+speed)+',volume='+vol+',afade=t=in:st=0:d='+edgeFade.toFixed(3)+',afade=t=out:st='+Math.max(0,segmentDuration-edgeFade).toFixed(3)+':d='+edgeFade.toFixed(3)+'[ao'+i+'_'+j+']');
    else graph.push('anullsrc=r=48000:cl=stereo,atrim=duration='+((b-a)/speed).toFixed(3)+'[ao'+i+'_'+j+']');
    concat.push('[vo'+i+'_'+j+'][ao'+i+'_'+j+']');
   });
  });
  graph.push(concat.join('')+'concat=n='+concat.length+':v=1:a=1[basev][outa]');
  // Zooms animés appliqués sur la timeline finale (temps en secondes).
  graph.push('[basev]fade=t=in:st=0:d=0.22,fade=t=out:st='+Math.max(0,total-0.22).toFixed(3)+':d=0.22[basefade]');
  let zoomLabel='basefade';
  const zooms=zoomItems.filter(z=>Number(z.duration)>0&&Number(z.strength)>1);
  if(zooms.length){
   const ratio=$('ratio').value,h=Number($('resolution').value)||720,w=ratio==='9:16'?Math.round(h*9/16):ratio==='1:1'?h:Math.round(h*16/9);
   const outputFps=$('fps').value==='original'?25:Number($('fps').value)||25;
   const expr=zooms.map(z=>{const a=Math.max(0,Number(z.at)||0),b=a+Math.max(.1,Number(z.duration)||1),v=Math.max(1,Math.min(2,Number(z.strength)||1.2));return "if(between(on/"+outputFps+","+a.toFixed(3)+","+b.toFixed(3)+"),"+v.toFixed(3)+",";}).join('');
   const close=')'.repeat(zooms.length);
   graph.push("[basefade]zoompan=z='"+expr+"1"+close+"':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s="+w+"x"+h+":fps="+outputFps+"[zoomed]");
   zoomLabel='zoomed';
  }
  // Titres : images PNG générées dans le navigateur, incrustées au rendu final.
  const titleInputs=[];
  for(let ti=0;ti<titleItems.length;ti++){
   const item=titleItems[ti],canvas=document.createElement('canvas');canvas.width=1280;canvas.height=720;
   const ctx=canvas.getContext('2d');ctx.clearRect(0,0,1280,720);ctx.font='700 '+Math.round(Number(item.size||38)*1.45)+'px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
   const lines=String(item.text||'').split('\\n').slice(0,4),lineH=Math.round(Number(item.size||38)*1.8);
   const y=item.position==='top'?110:item.position==='bottom'?610:360;
   lines.forEach((line,j)=>{const yy=y+(j-(lines.length-1)/2)*lineH;ctx.lineWidth=7;ctx.strokeStyle='rgba(0,0,0,.82)';ctx.strokeText(line,640,yy,1160);ctx.fillStyle=item.color||'#fff';ctx.fillText(line,640,yy,1160);});
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)continue;
   const fileName='title'+ti+'.png';await ffmpeg.writeFile(fileName,new Uint8Array(await blob.arrayBuffer()));titleInputs.push({name:fileName,item});
  }
  const args=[];names.forEach(n=>args.push('-i',n));
  const audioInputs=[];
  for(let ai=0;ai<audioItems.length;ai++){
   const item=audioItems[ai],asset=assets[item.assetIndex];if(!asset||!asset.file.type.startsWith('audio/'))continue;
   const ext=(asset.file.name.split('.').pop()||'mp3').toLowerCase().replace(/[^a-z0-9]/g,'')||'mp3',name='audio'+ai+'.'+ext;
   await ffmpeg.writeFile(name,new Uint8Array(await asset.file.arrayBuffer()));names.push(name);
   const inputIndex=names.length-1;if(item.loop)args.push('-stream_loop','-1');args.push('-i',name);audioInputs.push({inputIndex,item});
  }
  const titleBase=names.length;
  titleInputs.forEach((t,i)=>{args.push('-loop','1','-t',String(Math.max(.1,total)),'-i',t.name);names.push(t.name);});
  let videoLabel=zoomLabel;
  titleInputs.forEach((t,i)=>{const next='vtitle'+i,at=Math.max(0,Number(t.item.at)||0),end=at+Math.max(.1,Number(t.item.duration)||3),inputIndex=titleBase+i;graph.push(`[${videoLabel}][${inputIndex}:v]overlay=0:0:enable='between(t,${at.toFixed(3)},${end.toFixed(3)})'[${next}]`);videoLabel=next;});
  // Images Pixabay sélectionnées par l'IA : incrustation discrète en bas à droite.
  const visualBase=names.length,visualInputs=[];
  for(let vi=0;vi<autoVisualItems.length;vi++){
   const item=autoVisualItems[vi],asset=assets[item.assetIndex];
   if(!asset||(!asset.file.type.startsWith('image/')&&!asset.file.type.startsWith('video/')))continue;
   const ext=(asset.file.name.split('.').pop()||'jpg').toLowerCase().replace(/[^a-z0-9]/g,'')||'jpg',name='visual'+vi+'.'+ext;
   await ffmpeg.writeFile(name,new Uint8Array(await asset.file.arrayBuffer()));
   if(asset.file.type.startsWith('video/'))args.push('-stream_loop','-1','-i',name);
   else args.push('-loop','1','-t',String(Math.max(.1,total)),'-i',name);
   names.push(name);visualInputs.push({inputIndex:names.length-1,item,isVideo:asset.file.type.startsWith('video/')});
  }
  visualInputs.forEach((entry,i)=>{
   const next='vvisual'+i,at=Math.max(0,Number(entry.item.at)||0),end=at+Math.max(.5,Number(entry.item.duration)||3);
   if(entry.isVideo)graph.push('['+entry.inputIndex+':v]trim=duration='+Math.max(.5,Number(entry.item.duration)||3).toFixed(3)+',setpts=PTS-STARTPTS,scale=iw*0.34:-1,format=rgba,colorchannelmixer=aa=0.96[visualsrc'+i+']');
   else graph.push('['+entry.inputIndex+':v]scale=iw*0.34:-1,format=rgba,colorchannelmixer=aa=0.96[visualsrc'+i+']');
   graph.push('['+videoLabel+'][visualsrc'+i+']overlay=W-w-24:H-h-24:enable=\'between(t,'+at.toFixed(3)+','+end.toFixed(3)+')\'['+next+']');videoLabel=next;
  });
  graph.push('[outa]afade=t=in:st=0:d=0.18,afade=t=out:st='+Math.max(0,total-0.25).toFixed(3)+':d=0.25[baseaudiofade]');
  let audioLabel='baseaudiofade';
  audioInputs.forEach((entry,i)=>{const label='music'+i,at=Math.max(0,Number(entry.item.at)||0),dur=Math.max(.1,Number(entry.item.duration)||total),vol=Math.max(0,Math.min(2,Number(entry.item.volume??.35)));const fadeIn=Math.min(.25,dur/4),fadeOut=Math.min(.45,dur/3),fadeStart=Math.max(fadeIn,dur-fadeOut);graph.push('['+entry.inputIndex+':a]atrim=duration='+dur.toFixed(3)+',asetpts=PTS-STARTPTS,volume='+vol+',afade=t=in:st=0:d='+fadeIn.toFixed(3)+',afade=t=out:st='+fadeStart.toFixed(3)+':d='+fadeOut.toFixed(3)+',adelay='+Math.round(at*1000)+'|'+Math.round(at*1000)+'['+label+']');});
  if(audioInputs.length){graph.push('[baseaudiofade]anull[abase0]');const mix=['[abase0]',...audioInputs.map((_,i)=>'[music'+i+']')].join('')+'amix=inputs='+(audioInputs.length+1)+':duration=first:dropout_transition=2[mixed]';graph.push(mix);audioLabel='mixed';}
  args.push('-filter_complex',graph.join(';'),'-map','['+videoLabel+']','-map','['+audioLabel+']','-c:v','libx264','-preset','ultrafast','-crf',$('quality').value,'-threads','1','-pix_fmt','yuv420p','-c:a','aac','-b:a',$('audio-bitrate').value,'-movflags','+faststart',outName);
  ffmpeg.on('progress',onProgress);progress(36,'Encodage vidéo…','Le pourcentage peut rester stable pendant un calcul lourd sur Chromebook. Délai maximal : 8 minutes.');const code=await execTimed(args,'Encodage vidéo',480000);if(code!==0)throw new Error('Rendu impossible. Réduis la résolution ou la durée des clips.');
  progress(97,'Finalisation du MP4…','Lecture du fichier final et préparation du téléchargement.');const data=await ffmpeg.readFile(outName);if(outputUrl)URL.revokeObjectURL(outputUrl);outputUrl=URL.createObjectURL(new Blob([data],{type:'video/mp4'}));$('preview').src=outputUrl;$('download').href=outputUrl;$('stats').textContent=clips.length+' clip(s) assemblé(s) · '+time(total)+' estimées · MP4 H.264 / AAC';$('result').classList.remove('hidden');progress(100,'Montage terminé !','Ton fichier est prêt à être téléchargé.');
 }catch(e){$('progress-wrap').classList.add('hidden');error(e?.message||'Erreur pendant le montage.');}
 finally{ffmpeg.off('log',onLog);ffmpeg.off('progress',onProgress);for(const n of names){try{await ffmpeg.deleteFile(n);}catch{}}for(let ti=0;ti<titleItems.length;ti++){try{await ffmpeg.deleteFile('title'+ti+'.png');}catch{}}try{await ffmpeg.deleteFile(outName);}catch{}busy=false;buttons();}
}
$('start').addEventListener('click',render);buttons();

// --- Interface studio multipiste : prévisualisation, sélection et propriétés ---
let selectedClip=0, selectedAudio=-1, titleItem=null, selectedKind='clip', timelineZoom=8;
let titleItems=[], zoomItems=[], audioItems=[];
const monitor=$('monitor'), overlay=$('title-overlay');
const originalRenderLists=renderLists;
renderLists=function(){originalRenderLists();renderStudio();};
function fmtTime(v){v=Math.max(0,Number(v)||0);return String(Math.floor(v/60)).padStart(2,'0')+':'+String(Math.floor(v%60)).padStart(2,'0');}
function renderStudio(){
 const count=$('clip-count');if(count)count.textContent=clips.length+' média(s)';
 const lane=$('video-track');lane.replaceChildren();
 if(!clips.length){lane.innerHTML='<div class="track-empty">Dépose les clips ici</div>';monitor.removeAttribute('src');$('monitor-empty').classList.remove('hidden');$('preview-label').textContent='Aucun clip sélectionné';}
 clips.forEach((c,i)=>{
  const b=document.createElement('button');b.className='timeline-clip'+(selectedKind==='clip'&&selectedClip===i?' selected':'');b.textContent=c.file.name;b.style.width=Math.max(64,(c.out-c.in)*timelineZoom)+'px';b.draggable=true;b.title=c.file.name+' · '+fmtTime(c.out-c.in);
  b.onclick=()=>selectClip(i);b.ondragstart=e=>{e.dataTransfer.setData('text/plain',String(i));};b.ondragover=e=>e.preventDefault();b.ondrop=e=>{e.preventDefault();const from=Number(e.dataTransfer.getData('text/plain'));if(Number.isInteger(from)&&from!==i&&clips[from]){const moved=clips.splice(from,1)[0];clips.splice(i,0,moved);selectedClip=i;selectedKind='clip';renderLists();}};
  lane.append(b);
 });
 const titleLane=$('title-track');titleLane.replaceChildren();
 if(titleItem&&!titleItems.length)titleItems=[{...titleItem,at:0}];titleItems.forEach((item)=>{const t=document.createElement('button');t.className='timeline-clip title-clip';t.textContent='T · '+(item.text||'Titre');t.style.width=Math.max(70,(item.duration||3)*timelineZoom)+'px';t.style.marginLeft=Math.max(0,(item.at||0)*timelineZoom)+'px';t.onclick=()=>{titleItem=item;selectTitle();};titleLane.append(t);});if(!titleItems.length)titleLane.innerHTML='<div class="track-empty">Ajoute des titres ou génère un plan IA</div>'; const zl=$('zoom-track');if(zl){zl.replaceChildren();zoomItems.forEach(z=>{const b=document.createElement('button');b.className='timeline-clip';b.textContent='ZOOM '+(Number(z.strength)||1.2)+'×';b.style.width=Math.max(50,(z.duration||1)*timelineZoom)+'px';b.style.marginLeft=Math.max(0,(z.at||0)*timelineZoom)+'px';zl.append(b);});if(!zoomItems.length)zl.innerHTML='<div class="track-empty">Aucun zoom</div>';}
 const audio=$('audio-track');audio.replaceChildren();audioItems.forEach((item,i)=>{const b=document.createElement('button');b.className='timeline-clip'+(selectedKind==='audio'&&selectedAudio===i?' selected':'');b.textContent='♫ '+(assets[item.assetIndex]?.file.name||item.description||'Audio à associer');b.style.width=Math.max(80,(item.duration||10)*timelineZoom)+'px';b.style.marginLeft=Math.max(0,(item.at||0)*timelineZoom)+'px';b.onclick=()=>selectAudio(i);audio.append(b);});if(!audioItems.length)audio.innerHTML='<div class="track-empty">Importe un son puis ajoute-le à la piste</div>';
 const duration=clips.reduce((sum,c)=>sum+Math.max(0,c.out-c.in),0);$('timeline-duration').textContent='Durée : '+fmtTime(duration);
 if(selectedKind==='clip'&&clips[selectedClip])updateClipProperties();else if(selectedKind==='title'&&titleItem)updateTitleProperties();else if(selectedKind==='audio'&&audioItems[selectedAudio])updateAudioProperties();else showEmptyProperties();
}
function showEmptyProperties(){$('properties-empty').classList.remove('hidden');$('clip-properties').classList.add('hidden');$('title-properties').classList.add('hidden');$('audio-properties').classList.add('hidden');$('selection-label').textContent='Aucune sélection';}
function selectClip(i){if(!clips[i])return;selectedClip=i;selectedKind='clip';const c=clips[i];monitor.src=c.url;monitor.currentTime=Math.min(c.in,Math.max(0,c.duration-.05));monitor.playbackRate=Number(c.speed||1);$('monitor-empty').classList.add('hidden');$('preview-label').textContent=c.file.name;$('selection-label').textContent='Clip vidéo';$('properties-empty').classList.add('hidden');$('title-properties').classList.add('hidden');$('audio-properties').classList.add('hidden');$('clip-properties').classList.remove('hidden');updateClipProperties();renderStudio();}
function updateClipProperties(){const c=clips[selectedClip];if(!c)return;$('prop-name').value=c.file.name;$('prop-in').value=c.in.toFixed(1);$('prop-out').value=c.out.toFixed(1);$('prop-volume').value=c.volume??100;$('volume-value').textContent=($('prop-volume').value)+'%';$('prop-speed').value=String(c.speed||1);}
function selectTitle(){selectedKind='title';$('selection-label').textContent='Titre graphique';$('properties-empty').classList.add('hidden');$('clip-properties').classList.add('hidden');$('audio-properties').classList.add('hidden');$('title-properties').classList.remove('hidden');updateTitleProperties();renderStudio();}
function selectAudio(i){if(!audioItems[i])return;selectedAudio=i;selectedKind='audio';$('selection-label').textContent='Piste audio';$('properties-empty').classList.add('hidden');$('clip-properties').classList.add('hidden');$('title-properties').classList.add('hidden');$('audio-properties').classList.remove('hidden');updateAudioProperties();renderStudio();}
function updateAudioProperties(){const item=audioItems[selectedAudio];if(!item)return;const asset=assets[item.assetIndex];const picker=$('audio-prop-asset');picker.replaceChildren();const none=document.createElement('option');none.value='-1';none.textContent='Aucun fichier associé';picker.append(none);assets.forEach((a,i)=>{if(!a.file.type.startsWith('audio/'))return;const option=document.createElement('option');option.value=String(i);option.textContent=a.file.name;picker.append(option);});picker.value=String(item.assetIndex??-1);$('audio-prop-name').value=asset?.file.name||item.description||'Audio à associer';$('audio-prop-at').value=Number(item.at||0).toFixed(1);$('audio-prop-duration').value=Number(item.duration||5).toFixed(1);$('audio-prop-volume').value=Math.round(Math.max(0,Math.min(2,Number(item.volume??.35)))*100);$('audio-prop-volume-value').textContent=$('audio-prop-volume').value+'%';}
function updateTitleProperties(){if(!titleItem)return;$('title-text').value=titleItem.text;$('title-size').value=titleItem.size;$('title-color').value=titleItem.color;$('title-position').value=titleItem.position;overlay.textContent=titleItem.text;overlay.style.fontSize=titleItem.size+'px';overlay.style.color=titleItem.color;overlay.classList.remove('hidden','top','bottom');if(titleItem.position!=='center')overlay.classList.add(titleItem.position);}
function showTitle(){if(!titleItem){overlay.classList.add('hidden');return;}overlay.textContent=titleItem.text;overlay.style.fontSize=titleItem.size+'px';overlay.style.color=titleItem.color;overlay.classList.remove('hidden','top','bottom');if(titleItem.position!=='center')overlay.classList.add(titleItem.position);}
$('prop-in').addEventListener('change',()=>{const c=clips[selectedClip];if(!c)return;c.in=Math.max(0,Math.min(c.duration,Number($('prop-in').value)||0));if(c.out<=c.in)c.out=Math.min(c.duration,c.in+.1);renderLists();selectClip(selectedClip);});
$('prop-out').addEventListener('change',()=>{const c=clips[selectedClip];if(!c)return;c.out=Math.max(c.in+.1,Math.min(c.duration,Number($('prop-out').value)||c.duration));renderLists();selectClip(selectedClip);});
$('prop-volume').addEventListener('input',()=>{const c=clips[selectedClip];if(c)c.volume=Number($('prop-volume').value);$('volume-value').textContent=$('prop-volume').value+'%';});
$('prop-speed').addEventListener('change',()=>{const c=clips[selectedClip];if(c){c.speed=Number($('prop-speed').value);monitor.playbackRate=c.speed;}});
$('remove-selected').onclick=()=>{const c=clips[selectedClip];if(!c)return;URL.revokeObjectURL(c.url);clips.splice(selectedClip,1);selectedClip=Math.max(0,selectedClip-1);selectedKind='clip';renderLists();if(clips.length)selectClip(selectedClip);};
$('add-title').onclick=()=>{titleItem={text:'Ton titre',size:38,color:'#ffffff',position:'center',duration:5,at:0};titleItems.push(titleItem);showTitle();selectTitle();renderStudio();}; $('add-zoom').onclick=()=>{const atText=prompt('Début du zoom, en secondes :','0');if(atText===null)return;const durationText=prompt('Durée du zoom, en secondes :','2');if(durationText===null)return;const strengthText=prompt('Intensité du zoom (1 à 2,5) :','1.25');if(strengthText===null)return;const z={at:Math.max(0,Number(atText)||0),duration:Math.max(.1,Number(durationText)||2),strength:Math.max(1,Math.min(2.5,Number(strengthText)||1.25)),reason:'Zoom manuel'};zoomItems.push(z);renderStudio();const item=$('zoom-track').lastElementChild;if(item)item.title='Début '+z.at+' s · durée '+z.duration+' s · zoom '+z.strength+'×';}; let addAudioAfterImport=false;function createAudioTrack(assetIndex){if(!assets[assetIndex]?.file.type.startsWith('audio/'))return;audioItems.push({assetIndex,at:0,duration:Math.min(30,clips.reduce((n,c)=>n+c.out-c.in,0)||30),volume:.35,description:assets[assetIndex].file.name});selectAudio(audioItems.length-1);}
$('add-audio').onclick=()=>{const i=assets.findIndex(a=>a.file.type.startsWith('audio/'));if(i<0){addAudioAfterImport=true;$('asset-files').click();return;}createAudioTrack(i);};
$('audio-prop-asset').addEventListener('change',()=>{const item=audioItems[selectedAudio];if(!item)return;const index=Number($('audio-prop-asset').value);item.assetIndex=Number.isInteger(index)&&index>=0&&assets[index]?.file.type.startsWith('audio/')?index:-1;renderStudio();});
$('audio-prop-at').addEventListener('change',()=>{const item=audioItems[selectedAudio];if(!item)return;item.at=Math.max(0,Number($('audio-prop-at').value)||0);renderStudio();});
$('audio-prop-duration').addEventListener('change',()=>{const item=audioItems[selectedAudio];if(!item)return;item.duration=Math.max(.1,Number($('audio-prop-duration').value)||.1);renderStudio();});
$('audio-prop-volume').addEventListener('input',()=>{const item=audioItems[selectedAudio];if(item)item.volume=Number($('audio-prop-volume').value)/100;$('audio-prop-volume-value').textContent=$('audio-prop-volume').value+'%';});
$('remove-audio').onclick=()=>{if(selectedAudio<0||!audioItems[selectedAudio])return;audioItems.splice(selectedAudio,1);selectedAudio=Math.min(selectedAudio,audioItems.length-1);selectedKind='clip';if(clips.length)selectClip(selectedClip);else showEmptyProperties();renderStudio();};
$('title-text').addEventListener('input',()=>{if(titleItem){titleItem.text=$('title-text').value;showTitle();renderStudio();}});
$('title-size').addEventListener('input',()=>{if(titleItem){titleItem.size=Number($('title-size').value);showTitle();}});
$('title-color').addEventListener('input',()=>{if(titleItem){titleItem.color=$('title-color').value;showTitle();}});
$('title-position').addEventListener('change',()=>{if(titleItem){titleItem.position=$('title-position').value;showTitle();}});
$('remove-title').onclick=()=>{titleItems=titleItems.filter(x=>x!==titleItem);titleItem=null;overlay.classList.add('hidden');selectedKind='clip';if(clips.length)selectClip(selectedClip);else showEmptyProperties();renderStudio();};
$('play-selected').onclick=()=>{if(!monitor.src&&clips.length)selectClip(0);if(monitor.paused)monitor.play().catch(()=>{});else monitor.pause();};
$('monitor').addEventListener('timeupdate',()=>{const c=clips[selectedClip];$('monitor-time').textContent=fmtTime(monitor.currentTime)+' / '+fmtTime(c?.duration||0);});
$('add-media-top').onclick=()=>input.click();
$('export-top').onclick=()=>$('start').click();
$('zoom-in').onclick=()=>{timelineZoom=Math.min(24,timelineZoom+2);$('zoom-value').textContent=Math.round(timelineZoom/8*100)+'%';renderStudio();};
$('zoom-out').onclick=()=>{timelineZoom=Math.max(3,timelineZoom-2);$('zoom-value').textContent=Math.round(timelineZoom/8*100)+'%';renderStudio();};
$('fit-monitor').onclick=()=>{monitor.style.objectFit=monitor.style.objectFit==='contain'?'cover':'contain';};
// Gestionnaire de projets locaux (IndexedDB : métadonnées + fichiers médias)
const PROJECT_DB='montage-ai-projects-v1', PROJECT_STORE='projects';
function openProjectDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open(PROJECT_DB,1);req.onupgradeneeded=()=>req.result.createObjectStore(PROJECT_STORE,{keyPath:'id'});req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>db.close();resolve(db);};req.onerror=()=>reject(req.error);});}
async function projectDB(mode,action){const db=await openProjectDB();return new Promise((resolve,reject)=>{const tx=db.transaction(PROJECT_STORE,mode),store=tx.objectStore(PROJECT_STORE);let req,result;try{req=action(store);if(req){req.onsuccess=()=>{result=req.result;};req.onerror=()=>{};}}catch(e){db.close();reject(e);return;}tx.oncomplete=()=>{db.close();resolve(req?result:true);};tx.onerror=tx.onabort=()=>{db.close();reject(tx.error||req?.error||new Error('Transaction IndexedDB interrompue.'));};});}
function projectSnapshot(){return {version:3,id:activeProjectId,name:activeProjectName,updatedAt:Date.now(),clips:clips.map(c=>({file:c.file,in:c.in,out:c.out,duration:c.duration,speed:c.speed,volume:c.volume})),assets:assets.map(a=>a.file),titles:titleItems,zooms:zoomItems,audio:audioItems,visuals:autoVisualItems,transcript:lastTranscriptSegments,visualFindings:lastVisionFindings,prompt:$('ai-prompt').value,providedScript:$('source-script').value,style:$('ai-style').value,settings:Object.fromEntries(['ratio','resolution','quality','silence-mode','threshold','silence-duration','fps','audio-bitrate'].map(id=>[id,$(id).value]))};}
let activeProjectId='default',activeProjectName='Mon projet';
async function saveCurrentProject(){const snap=projectSnapshot();await projectDB('readwrite',s=>s.put(snap));$('project-status').textContent='· enregistré sur cet appareil';await renderProjectsList();}
function projectId(){return 'p-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);}
async function renderProjectsList(){const box=$('projects-list');if(!box)return;box.replaceChildren();let all=[];try{all=await projectDB('readonly',s=>s.getAll());}catch(e){box.textContent='Stockage indisponible : '+e.message;return;}if(!all.length){box.textContent='Aucun projet enregistré. Clique sur « Nouveau projet ».';return;}all.sort((a,b)=>b.updatedAt-a.updatedAt);all.forEach(p=>{const row=document.createElement('div');row.className='project-row';const info=document.createElement('div');const title=document.createElement('strong');title.textContent=p.name;const meta=document.createElement('small');meta.textContent=(p.clips?.length||0)+' clip(s) · '+new Date(p.updatedAt).toLocaleString('fr-FR')+(p.id===activeProjectId?' · ouvert':'');info.append(title,meta);const actions=document.createElement('div');actions.className='project-row-actions';const open=document.createElement('button');open.textContent='Ouvrir';open.onclick=()=>loadProject(p.id);const del=document.createElement('button');del.textContent='Supprimer';del.onclick=async()=>{if(!confirm('Supprimer définitivement « '+p.name+' » de cet appareil ?'))return;await projectDB('readwrite',s=>s.delete(p.id));if(activeProjectId===p.id){activeProjectId='default';activeProjectName='Mon projet';}renderProjectsList();};actions.append(open,del);row.append(info,actions);box.append(row);});}
async function loadProject(id){const p=await projectDB('readonly',s=>s.get(id));if(!p)return;for(const c of clips)URL.revokeObjectURL(c.url);for(const a of assets)URL.revokeObjectURL(a.url);clips=(p.clips||[]).map(c=>({file:c.file,url:URL.createObjectURL(c.file),duration:c.duration,in:c.in,out:c.out,speed:c.speed||1,volume:c.volume??100}));assets=(p.assets||[]).map(file=>({file,url:URL.createObjectURL(file)}));titleItems=Array.isArray(p.titles)?p.titles:[];titleItem=titleItems[0]||null;zoomItems=Array.isArray(p.zooms)?p.zooms:[];audioItems=Array.isArray(p.audio)?p.audio:[];autoVisualItems=Array.isArray(p.visuals)?p.visuals:[];lastTranscriptSegments=Array.isArray(p.transcript)?p.transcript:[];lastVisionFindings=Array.isArray(p.visualFindings)?p.visualFindings:[];if(typeof p.prompt==='string')$('ai-prompt').value=p.prompt;if(typeof p.providedScript==='string')$('source-script').value=p.providedScript;if(typeof p.style==='string')$('ai-style').value=p.style;selectedClip=0;selectedAudio=-1;selectedKind='clip';activeProjectId=p.id;activeProjectName=p.name||'Projet';Object.entries(p.settings||{}).forEach(([k,v])=>{if($(k))$(k).value=v;});renderAssets();renderLists();renderStudio();if(clips.length)selectClip(0);$('project-status').textContent='· '+activeProjectName;$('projects-panel').classList.add('hidden');}
$('projects-button').onclick=()=>{$('projects-panel').classList.remove('hidden');renderProjectsList();};
$('close-projects').onclick=()=>$('projects-panel').classList.add('hidden');
$('new-project').onclick=async()=>{await saveCurrentProject();clips.forEach(c=>URL.revokeObjectURL(c.url));assets.forEach(a=>URL.revokeObjectURL(a.url));clips=[];assets=[];titleItems=[];titleItem=null;zoomItems=[];audioItems=[];autoVisualItems=[];lastTranscriptSegments=[];lastVisionFindings=[];activeProjectId=projectId();activeProjectName=$('project-name').value.trim()||'Projet sans titre';$('project-name').value='';renderAssets();renderLists();renderStudio();await saveCurrentProject();$('project-status').textContent='· '+activeProjectName;$('projects-panel').classList.add('hidden');};
$('save-project').onclick=async()=>{try{await saveCurrentProject();}catch(e){error('Enregistrement impossible : '+e.message);}};

$('video-track').addEventListener('dragover',e=>e.preventDefault());
$('video-track').addEventListener('drop',e=>{e.preventDefault();const from=Number(e.dataTransfer.getData('text/plain'));if(Number.isInteger(from)&&clips[from]){const moved=clips.splice(from,1)[0];clips.push(moved);selectedClip=clips.length-1;renderLists();selectClip(selectedClip);}});
if(clips.length)selectClip(0);else renderStudio();


// --- Espace de commande Montage IA et bibliothèque de ressources ---
$('open-ai').onclick=()=>{$('ai-workspace').classList.remove('hidden');$('ai-workspace').scrollIntoView({behavior:'smooth',block:'start'});};
$('close-ai').onclick=()=>$('ai-workspace').classList.add('hidden');
function addAssets(fileList){for(const file of [...fileList]){if(assets.some(a=>a.file.name===file.name&&a.file.size===file.size))continue;assets.push({file,url:URL.createObjectURL(file)});}renderAssets();}

// Génération audio locale gratuite : boucle musicale synthétique et bruitages courts.
// Aucun service externe ni fichier protégé n'est utilisé.
async function getAudioDuration(file){
 const url=URL.createObjectURL(file),audio=new Audio();
 try{return await new Promise(resolve=>{
  let settled=false;const done=value=>{if(settled)return;settled=true;audio.removeAttribute('src');audio.load();resolve(value);};
  audio.preload='metadata';audio.onloadedmetadata=()=>done(Number.isFinite(audio.duration)?audio.duration:0);audio.onerror=()=>done(0);audio.src=url;
  setTimeout(()=>done(0),10000);
 });}finally{URL.revokeObjectURL(url);}
}
function makeProceduralWav(kind,seconds,name){
 const rate=22050,frames=Math.max(1,Math.floor(rate*seconds)),buffer=new ArrayBuffer(44+frames*2),view=new DataView(buffer);
 const write=(o,t)=>{for(let i=0;i<t.length;i++)view.setUint8(o+i,t.charCodeAt(i));};
 write(0,'RIFF');view.setUint32(4,36+frames*2,true);write(8,'WAVE');write(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);write(36,'data');view.setUint32(40,frames*2,true);
 const beat=60/100,bar=beat*4;
 for(let i=0;i<frames;i++){
  const t=i/rate,phase=t%bar,step=t%beat;
  let v=0;
  if(kind==='music'){
   const chord=[110,130.81,164.81,196][Math.floor(t/(bar/4))%4];
   v+=.10*Math.sin(2*Math.PI*chord*t)+.055*Math.sin(2*Math.PI*chord*1.5*t);
   v+=.07*Math.sin(2*Math.PI*(55+2*Math.sin(2*Math.PI*.25*t))*t);
   const kick=Math.exp(-step*24)*Math.sin(2*Math.PI*(48+90*Math.exp(-step*35))*step);
   v+=.38*kick;
   const snarePhase=(t%(beat*2))-beat;
   if(snarePhase>=0)v+=.11*Math.sin(2*Math.PI*170*snarePhase)*Math.exp(-snarePhase*18);
   const hat=Math.exp(-step*100)*(Math.sin(2*Math.PI*7100*t)+.4*Math.sin(2*Math.PI*9300*t));
   v+=.035*hat;
  }else{
   const dur=Math.min(1.8,seconds),env=Math.exp(-t*4)*Math.min(1,t*80);
   const f0=kind==='whoosh'?180:kind==='impact'?72:kind==='pop'?640:440;
   const sweep=kind==='whoosh'?t*900:kind==='impact'?-t*100:0;
   v=.35*env*(Math.sin(2*Math.PI*(f0+sweep)*t)+.35*Math.sin(2*Math.PI*(f0*1.51+sweep)*t));
   if(kind==='whoosh')v+=.12*env*(Math.random()*2-1);
  }
  const fade=Math.min(1,i/(rate*.04),(frames-i)/(rate*.04));
  const sample=Math.max(-1,Math.min(1,v*fade*.75));
  view.setInt16(44+i*2,Math.round(sample*32767),true);
 }
 return new File([buffer],name,{type:'audio/wav'});
}
function refreshVisionImages(){
 const picker=$('vision-image');if(!picker)return;const previous=picker.value;picker.replaceChildren();
 const images=assets.map((asset,index)=>({asset,index})).filter(x=>x.asset.file.type.startsWith('image/'));
 if(!images.length){const option=document.createElement('option');option.value='';option.textContent='Importe d’abord une image dans la bibliothèque';picker.append(option);return;}
 images.forEach(({asset,index})=>{const option=document.createElement('option');option.value=String(index);option.textContent=asset.file.name;picker.append(option);});
 if(images.some(x=>String(x.index)===previous))picker.value=previous;
}
$('vision-analyze').onclick=async()=>{
 getWorkerBase();const index=Number($('vision-image').value),asset=assets[index],box=$('vision-result'),button=$('vision-analyze');
 if(!asset||!asset.file.type.startsWith('image/')){box.textContent='Importe une image dans la bibliothèque puis sélectionne-la.';box.classList.remove('hidden');return;}
 const form=new FormData();form.append('file',asset.file,asset.file.name);form.append('question',$('vision-question').value.trim());
 button.disabled=true;button.textContent='Moondream analyse l’image…';box.textContent='Envoi de l’image au Worker Cloudflare…';box.classList.remove('hidden');
 try{const response=await apiFetch(workerBase+'/vision/analyze',{method:'POST',body:form});const data=await readWorkerResponse(response);box.textContent=data.answer+'\\n\\nModèle : '+(data.model||'Moondream');}
 catch(e){box.textContent='Analyse visuelle : '+e.message+'\\nVérifie que la dernière version de cloudflare/worker.js est bien déployée et que le binding AI est actif.';}
 finally{button.disabled=false;button.textContent='Analyser l’image avec Moondream';}
};
async function captureVideoFrame(file,timeSeconds,maxWidth=640){
 const url=URL.createObjectURL(file);const video=document.createElement('video');let canvas=null;
 try{
  video.preload='metadata';video.muted=true;video.playsInline=true;video.src=url;
  await new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=()=>reject(new Error('Vidéo illisible : '+file.name));});
  const target=Math.max(0,Math.min(video.duration-.1,timeSeconds));video.currentTime=target;
  await new Promise((resolve,reject)=>{video.onseeked=resolve;video.onerror=()=>reject(new Error('Impossible d’extraire une image : '+file.name));});
  canvas=document.createElement('canvas');const scale=Math.min(1,maxWidth/video.videoWidth,360/video.videoHeight);
  canvas.width=Math.max(1,Math.round(video.videoWidth*scale));canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
  const context=canvas.getContext('2d',{alpha:false});context.drawImage(video,0,0,canvas.width,canvas.height);
  return await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.58));
 }finally{
  video.pause();video.removeAttribute('src');video.load();if(canvas){canvas.width=1;canvas.height=1;}
  URL.revokeObjectURL(url);
 }
}
async function scanPresentedFrames(file,startSeconds,endSeconds,onProgress){
 const url=URL.createObjectURL(file),video=document.createElement('video'),canvas=document.createElement('canvas');
 canvas.width=160;canvas.height=90;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 let previous=null,processed=0,dropped=0,lastPresented=null,lastEvent=-Infinity;
 const events=[];
 try{
  video.preload='auto';video.muted=true;video.playsInline=true;video.src=url;
  await new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=()=>reject(new Error('Vidéo illisible : '+file.name));});
  const start=Math.max(0,Math.min(video.duration-.05,startSeconds)),end=Math.max(start,Math.min(video.duration,endSeconds));
  video.currentTime=start;
  await new Promise((resolve,reject)=>{video.onseeked=resolve;video.onerror=()=>reject(new Error('Position vidéo inaccessible : '+file.name));});
  if(typeof video.requestVideoFrameCallback!=='function')throw new Error('Ce navigateur ne permet pas le suivi image par image. Utilise Chrome à jour.');
  await video.play();
  await new Promise((resolve,reject)=>{
   let callbackId;
   const timeout=setTimeout(()=>{if(callbackId)video.cancelVideoFrameCallback(callbackId);reject(new Error('Analyse image par image interrompue (délai dépassé).'));},Math.max(120000,(end-start)*1800));
   const finish=()=>{clearTimeout(timeout);if(callbackId)video.cancelVideoFrameCallback(callbackId);resolve();};
   const tick=(_now,meta)=>{
    const t=Number(meta.mediaTime)||0;
    if(t>=end){finish();return;}
    ctx.drawImage(video,0,0,160,90);
    const pixels=ctx.getImageData(0,0,160,90).data;
    if(previous){
     let sum=0;
     for(let p=0;p<pixels.length;p+=4)sum+=Math.abs(pixels[p]-previous[p])+Math.abs(pixels[p+1]-previous[p+1])+Math.abs(pixels[p+2]-previous[p+2]);
     const diff=sum/(160*90*3);
     if(diff>22&&t-lastEvent>0.6){events.push({time_seconds:Number(t.toFixed(2)),change_score:Number(diff.toFixed(1))});lastEvent=t;}
    }
    previous=pixels;processed++;
    const presented=Number(meta.presentedFrames);
    if(lastPresented!==null&&Number.isFinite(presented)&&presented-lastPresented>1)dropped+=presented-lastPresented-1;
    if(Number.isFinite(presented))lastPresented=presented;
    if(processed%30===0)onProgress?.({processed,time:t,events:events.length,dropped});
    if(t>=end-.03){finish();return;}
    callbackId=video.requestVideoFrameCallback(tick);
   };
   callbackId=video.requestVideoFrameCallback(tick);
   video.onended=finish;
  });
  return {frames_processed:processed,frames_dropped:dropped,scene_change_candidates:events.slice(0,160),method:'local-presented-frame-difference-160x90'};
 }finally{
  video.pause();video.removeAttribute('src');video.load();canvas.width=1;canvas.height=1;URL.revokeObjectURL(url);
 }
}
let lastVisionFindings=[];
$('vision-video-analyze').onclick=async()=>{
 getWorkerBase();const button=$('vision-video-analyze'),box=$('vision-video-result');
 if(!clips.length){box.textContent='Ajoute au moins une vidéo à la timeline.';box.classList.remove('hidden');return;}
 button.disabled=true;box.classList.remove('hidden');lastVisionFindings=[];
 const maxFramesPerClip=4;
 const totalFrames=clips.reduce((sum,c)=>sum+Math.min(maxFramesPerClip,Math.max(1,Math.ceil((c.out-c.in)/30))),0);
 let done=0;
 try{
  for(let i=0;i<clips.length;i++){
   const clip=clips[i],start=Math.max(0,Number(clip.in)||0),end=Math.min(clip.duration,Number(clip.out)||clip.duration),duration=Math.max(.1,end-start);
   const count=Math.min(maxFramesPerClip,Math.max(1,Math.ceil(duration/30)));
   for(let f=0;f<count;f++){
    const sourceTime=start+(count===1?duration/2:(f/(count-1))*duration);
    box.textContent='Analyse visuelle multi-images · vidéo '+(i+1)+'/'+clips.length+' · image '+(f+1)+'/'+count+'\\n'+clip.file.name+' à '+sourceTime.toFixed(1)+' s\\nProgression : '+done+'/'+totalFrames;
    const frame=await captureVideoFrame(clip.file,sourceTime);if(!frame)throw new Error('Impossible d’extraire une image de '+clip.file.name);
    const question=$('vision-question').value.trim()||'Décris les personnes, actions, expressions visibles, changements de scène et indices de réaction. Ne déduis pas les paroles ni les émotions invisibles.';
    const form=new FormData();form.append('file',frame,'frame-'+i+'-'+f+'.jpg');form.append('question',question);
    const response=await apiFetch(workerBase+'/vision/analyze',{method:'POST',body:form});const data=await readWorkerResponse(response);
    lastVisionFindings.push({clip_index:i,clip_name:clip.file.name,time_seconds:Number(sourceTime.toFixed(2)),visual_description:data.answer});
    done++;
    box.textContent=lastVisionFindings.map(x=>'Vidéo '+(x.clip_index+1)+' · '+x.clip_name+' · '+x.time_seconds.toFixed(1)+' s\\n'+x.visual_description).join('\\n\\n')+'\\n\\nProgression : '+done+'/'+totalFrames;
   }
  }
  box.textContent='ANALYSE VISUELLE TERMINÉE · '+lastVisionFindings.length+' images analysées\\n\\n'+lastVisionFindings.map(x=>'Vidéo '+(x.clip_index+1)+' · '+x.clip_name+' · '+x.time_seconds.toFixed(1)+' s\\n'+x.visual_description).join('\\n\\n')+'\\n\\nCes images échantillonnées donnent des indices visuels, pas une compréhension continue de chaque seconde.';
 }catch(e){box.textContent='Analyse interrompue : '+e.message+'\\n'+lastVisionFindings.length+' résultat(s) conservé(s). Relance pour terminer; vérifie aussi le quota gratuit Workers AI.';}
 finally{button.disabled=false;}
};
function renderAssets(){refreshVisionImages();const box=$('asset-list');box.replaceChildren();if(!assets.length){box.textContent='Aucun média supplémentaire importé.';return;}assets.forEach((a,i)=>{const row=document.createElement('div');row.className='asset-row';const info=document.createElement('span');info.textContent=(a.file.type.startsWith('audio/')?'♫ ':a.file.type.startsWith('image/')?'▧ ':'▶ ')+a.file.name+' · '+(a.file.size/1048576).toFixed(1)+' Mo';const del=document.createElement('button');del.className='mini-button';del.textContent='Retirer';del.onclick=()=>{URL.revokeObjectURL(a.url);audioItems.forEach(item=>{if(item.assetIndex===i)item.assetIndex=-1;else if(item.assetIndex>i)item.assetIndex--;});assets.splice(i,1);renderAssets();renderStudio();};row.append(info,del);box.append(row);});}
$('asset-files').onchange=e=>{const before=assets.length;addAssets(e.target.files);if(addAudioAfterImport){addAudioAfterImport=false;const added=assets.map((a,i)=>({a,i})).filter(x=>x.i>=before&&x.a.file.type.startsWith('audio/'));if(added.length)added.forEach(x=>createAudioTrack(x.i));else{$('worker-status').textContent='Aucun fichier audio sélectionné.';}}e.target.value='';};
$('asset-folder').onchange=e=>{addAssets(e.target.files);$('asset-list').dataset.folder=(e.target.files?.[0]?.webkitRelativePath||'').split('/')[0]||'Dossier sélectionné';e.target.value='';};
$('prepare-brief').onclick=()=>{const prompt=$('ai-prompt').value.trim();if(!prompt){$('ai-prompt').focus();return;}const media=clips.length+' vidéo(s) principale(s), '+assets.length+' ressource(s) supplémentaire(s)';const lines=['BRIEF MONTAGE AI','Style : '+$('ai-style').value,'Demande : '+prompt,'Médias du projet : '+media,'Ressources : '+assets.map(a=>a.file.name).join(', '),'Note : brief préparé localement. Aucun modèle IA externe n’est encore connecté.'];const box=$('brief-result');box.textContent=lines.join('\\n');box.classList.remove('hidden');const blob=new Blob([lines.join('\\n')],{type:'text/plain'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='brief-montage-ai.txt';a.textContent='Télécharger le brief';a.className='brief-download';box.append(document.createElement('br'),a);};


// --- Génération du plan IA via Cloudflare Workers AI (sans Gemini) ---
let lastTranscriptSegments=[];
let lastEditDecisionList=null;
$('ask-gemini').onclick=async()=>{
 const prompt=$('ai-prompt').value.trim(),button=$('ask-gemini'),box=$('brief-result');
 if(!prompt){$('ai-prompt').focus();return;}
 if(!clips.length){box.textContent='Ajoute au moins une vidéo dans la timeline.';box.classList.remove('hidden');return;}
 getWorkerBase();button.disabled=true;button.textContent='L’IA prépare ton plan…';box.textContent='Génération avec Cloudflare Workers AI…';box.classList.remove('hidden');
 const media=clips.map((c,i)=>({ordre:i+1,nom:c.file.name,duree_secondes:Number((c.out-c.in).toFixed(1)),debut:Number(c.in.toFixed(1)),fin:Number(c.out.toFixed(1))}));
 const resources=assets.map(a=>({nom:a.file.name,type:a.file.type,taille_mo:Number((a.file.size/1048576).toFixed(1))}));
 const providedScript=$('source-script')?.value.trim().slice(0,30000)||'';
 const localVisualScans=[];
 try{
  const response=await apiFetch(workerBase+'/plan/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt,provided_script:providedScript,style:$('ai-style').value,clips:media,resources,transcript:lastTranscriptSegments,visual_findings:lastVisionFindings,visual_scan:localVisualScans})});
  const data=await readWorkerResponse(response);
  let edl=data.plan;
  if(typeof edl==='string'){edl=edl.replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'').trim();edl=JSON.parse(edl);}
  if(!edl||!Array.isArray(edl.cuts)||!Array.isArray(edl.titles)||!Array.isArray(edl.zooms)||!Array.isArray(edl.audio))throw new Error('Plan IA incomplet : pistes cuts/titles/zooms/audio manquantes.');
  edl.cuts=edl.cuts.filter(c=>{const i=Number(c.clip_index),a=Number(c.source_in),b=Number(c.source_out);return Number.isInteger(i)&&i>=0&&i<clips.length&&Number.isFinite(a)&&Number.isFinite(b)&&a>=0&&b>a&&b<=clips[i].duration;});
  edl.titles=edl.titles.filter(x=>Number.isFinite(Number(x.at))&&Number(x.at)>=0&&Number.isFinite(Number(x.duration))&&Number(x.duration)>0&&String(x.text||'').trim());
  edl.zooms=edl.zooms.filter(x=>Number.isFinite(Number(x.at))&&Number(x.at)>=0&&Number.isFinite(Number(x.duration))&&Number(x.duration)>0&&Number(x.strength)>=1&&Number(x.strength)<=2.5);
  edl.audio=edl.audio.filter(x=>Number.isFinite(Number(x.at))&&Number(x.at)>=0&&Number.isFinite(Number(x.duration))&&Number(x.duration)>0);
  if(!edl.cuts.length)throw new Error('Aucune coupe exploitable dans le plan. Vérifie les médias et relance.');
  lastEditDecisionList=edl;
  const safe=(v)=>String(v??'').replace(/[&<>"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));
  box.innerHTML='<b>'+safe(edl.title||'Plan de montage')+'</b><p>Modèle : '+safe(data.model||'Cloudflare Workers AI')+' · Durée cible : '+Math.round(edl.target_duration_seconds||0)+' s · '+edl.cuts.length+' coupes · '+edl.titles.length+' titres · '+edl.zooms.length+' zooms · '+edl.audio.length+' événements audio</p><h4>Découpage vidéo</h4>'+edl.cuts.map((c,i)=>'<p>'+(i+1)+'. Clip '+(Number(c.clip_index)+1)+' — '+Number(c.source_in).toFixed(2)+'s → '+Number(c.source_out).toFixed(2)+'s<br><small>'+safe(c.reason||'')+'</small></p>').join('')+'<h4>Titres / zooms / audio</h4><p>'+edl.titles.length+' titre(s), '+edl.zooms.length+' zoom(s), '+edl.audio.length+' événement(s) audio prévus.</p>'+(edl.notes||[]).map(n=>'<p>• '+safe(n)+'</p>').join('');
  const save=document.createElement('button');save.className='mini-button';save.textContent='Télécharger le plan multipiste (.json)';save.onclick=()=>{const blob=new Blob([JSON.stringify(edl,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='montage-ai-plan-multipiste.json';a.click();URL.revokeObjectURL(url);};box.append(document.createElement('br'),save);
  const apply=document.createElement('button');apply.className='mini-button';apply.textContent='Appliquer le montage à la timeline';apply.onclick=()=>{const source=[...clips],planned=[];edl.cuts.forEach(c=>{const base=source[Number(c.clip_index)];if(base){const a=Math.max(base.in,Number(c.source_in)),b=Math.min(base.out,Number(c.source_out));if(b>a+.05)planned.push({...base,in:a,out:b});}});if(!planned.length){box.append(document.createTextNode(' Aucune coupe valide.'));return;}clips=planned;titleItems=edl.titles.map(t=>({...t,size:t.style==='subtitle'?26:t.style==='meme'?48:38,color:'#ffffff',position:'center'}));zoomItems=edl.zooms.map(z=>({...z}));audioItems=edl.audio.map(a=>({assetIndex:assets.findIndex(x=>x.file.type.startsWith('audio/')&&x.file.name.toLowerCase().includes(String(a.description||'').toLowerCase())),at:Number(a.at)||0,duration:Number(a.duration)||5,volume:Number(a.volume??.25),description:String(a.description||a.type||'Audio suggéré'),type:a.type||'sfx'}));titleItem=titleItems[0]||null;selectedClip=0;selectedKind='clip';renderLists();if(clips.length)selectClip(0);box.append(document.createElement('p'),document.createTextNode('Plan appliqué : '+clips.length+' segments, '+titleItems.length+' titres, '+zoomItems.length+' zooms.'));};box.append(document.createElement('br'),apply);
 }catch(e){box.textContent='Génération IA impossible : '+e.message+'\nVérifie le Worker et le quota gratuit Workers AI. Aucun appel à Gemini n’est effectué.';}
 finally{button.disabled=false;button.textContent='✦ Générer mon plan de montage avec l’IA';}
};


// --- Connexion au relais Cloudflare : ElevenLabs, Whisper et Pexels ---
const DEFAULT_WORKER_URL='https://montage-ai-api.laazy-pro.workers.dev';
let workerBase=DEFAULT_WORKER_URL;
$('worker-url').value=DEFAULT_WORKER_URL;
async function apiFetch(url,options={}){const headers=new Headers(options.headers||{});const token=sessionStorage.getItem('montage_google_session')||'';if(token)headers.set('Authorization','Bearer '+token);return fetch(url,{...options,headers});}
async function readWorkerResponse(response){const raw=await response.text();let data;try{data=JSON.parse(raw);}catch{const preview=raw.replace(/\s+/g,' ').slice(0,160);throw new Error('Réponse non JSON (HTTP '+response.status+') : '+(preview||'vide')+'. Vérifie que l’URL pointe vers le Worker Cloudflare.');}if(!response.ok)throw new Error(data?.error||('Erreur HTTP '+response.status));return data;}
function getWorkerBase(){const entered=$('worker-url').value.trim()||DEFAULT_WORKER_URL;const normalized=(entered.startsWith('https://')||entered.startsWith('http://'))?entered:'https://'+entered;workerBase=normalized.replace(/\/+$/,'');return workerBase;}
let elevenAudioUrl='';
$('save-worker').onclick=()=>{const base=getWorkerBase();$('worker-status').textContent='Adresse du relais enregistrée : '+base;};
$('test-worker').onclick=async()=>{const base=getWorkerBase(),s=$('worker-status');s.textContent='Test en cours…';try{const r=await apiFetch(base+'/health',{headers:{'Accept':'application/json'}});const d=await readWorkerResponse(r);s.textContent='Relais actif — ElevenLabs : '+(d.services?.elevenlabs?'prêt':'clé manquante')+' · Whisper : '+(d.services?.whisper?'prêt':'binding manquant');}catch(e){s.textContent='Connexion impossible : '+e.message;}};
$('eleven-generate').onclick=async()=>{getWorkerBase();const text=$('eleven-text').value.trim(),b=$('eleven-generate');if(!workerBase||!text)return;b.disabled=true;b.textContent='Génération…';try{const r=await apiFetch(workerBase+'/elevenlabs/tts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text})});if(!r.ok){const d=await readWorkerResponse(r);throw new Error(d.error||'Erreur '+r.status);}const blob=await r.blob();if(elevenAudioUrl)URL.revokeObjectURL(elevenAudioUrl);elevenAudioUrl=URL.createObjectURL(blob);$('eleven-audio').src=elevenAudioUrl;$('eleven-audio').classList.remove('hidden');const a=document.createElement('a');a.href=elevenAudioUrl;a.download='voix-off-elevenlabs.mp3';a.textContent='Télécharger la voix off MP3';a.className='brief-download';$('worker-status').append(document.createElement('br'),a);}catch(e){$('worker-status').textContent='ElevenLabs : '+e.message;}finally{b.disabled=false;b.textContent='Générer la voix off MP3';}};
// Recherche et import de médias Pixabay via le Worker (clé conservée côté serveur).
const pixabayButton=$('pixabay-search');
pixabayButton.onclick=async()=>{
 const query=$('pixabay-query').value.trim(),kind=$('pixabay-media').value,status=$('pixabay-status'),results=$('pixabay-results');
 if(!query){status.textContent='Écris un terme de recherche.';return;}
 getWorkerBase();pixabayButton.disabled=true;status.textContent='Recherche Pixabay en cours…';results.replaceChildren();
 try{
  const response=await apiFetch(workerBase+'/pixabay/search?q='+encodeURIComponent(query)+'&media='+encodeURIComponent(kind)+'&per_page=12');
  const data=await readWorkerResponse(response);
  if(!data.results?.length){status.textContent='Aucun résultat trouvé. Essaie un autre terme.';return;}
  status.textContent=data.total+' résultat(s) trouvé(s). Choisis ceux à importer.';
  data.results.forEach(item=>{
   const card=document.createElement('article');card.className='pixabay-card';
   const preview=document.createElement(kind==='video'?'video':'img');
   preview.src=item.preview_url;preview.className='pixabay-preview';
   if(kind==='video'){preview.muted=true;preview.loop=true;preview.playsInline=true;preview.controls=true;}
   else preview.alt=item.title;
   const title=document.createElement('b');title.textContent=item.title||'Média Pixabay';
   const credit=document.createElement('small');credit.textContent='Par '+(item.creator||'Pixabay')+' · Pixabay';
   const source=document.createElement('a');source.href=item.source_url;source.target='_blank';source.rel='noopener noreferrer';source.textContent='Voir la source Pixabay';
   const add=document.createElement('button');add.className='mini-button';add.textContent='＋ Importer dans ma bibliothèque';
   add.onclick=async()=>{
    add.disabled=true;add.textContent='Importation…';
    try{
     const mediaResponse=await apiFetch(workerBase+'/pixabay/download?url='+encodeURIComponent(item.media_url));
     if(!mediaResponse.ok)throw new Error('Téléchargement refusé (HTTP '+mediaResponse.status+').');
     const blob=await mediaResponse.blob();
     const ext=kind==='video'?(blob.type.includes('webm')?'webm':'mp4'):(blob.type.includes('png')?'png':'jpg');
     const file=new File([blob],'Pixabay-'+item.id+'.'+ext,{type:blob.type||(kind==='video'?'video/mp4':'image/jpeg')});
     addAssets([file]);renderAssets();
     const note=document.createElement('small');note.textContent='Importé · Crédit : '+(item.creator||'Pixabay')+' / Pixabay';card.append(note);
     add.textContent='Importé ✓';
    }catch(e){status.textContent='Import impossible : '+e.message;add.disabled=false;add.textContent='Réessayer l’import';}
   };
   card.append(preview,title,credit,source,add);results.append(card);
  });
 }catch(e){status.textContent='Pixabay : '+e.message+' Vérifie le déploiement du Worker et la clé API.';}
 finally{pixabayButton.disabled=false;}
};

// Recherche Pexels retirée : aucune clé externe n'est nécessaire.
$('whisper-run').onclick=async()=>{getWorkerBase();const file=$('whisper-file').files?.[0],box=$('whisper-result'),b=$('whisper-run');if(!workerBase||!file){box.textContent='Choisis un fichier audio.';box.classList.remove('hidden');return;}const form=new FormData();form.append('file',file);b.disabled=true;b.textContent='Transcription Whisper…';box.textContent='Envoi à Cloudflare pour transcription…';box.classList.remove('hidden');try{const r=await apiFetch(workerBase+'/whisper/transcribe',{method:'POST',body:form});const d=await readWorkerResponse(r);lastTranscriptSegments=Array.isArray(d.segments)?d.segments.map(x=>({start:Number(x.start)||0,end:Number(x.end)||0,text:String(x.text||'')})):[];box.textContent=d.text||'Aucune parole détectée.';if(lastTranscriptSegments.length){const times=document.createElement('small');times.textContent=' · '+lastTranscriptSegments.length+' segments horodatés conservés pour le plan IA.';box.append(times);}const add=document.createElement('button');add.className='mini-button';add.textContent='Ajouter au brief';add.onclick=()=>{$('ai-prompt').value+=($('ai-prompt').value?'\n\n':'')+'Transcription : '+d.text;};box.append(document.createElement('br'),add);}catch(e){box.textContent='Whisper : '+e.message;}finally{b.disabled=false;b.textContent='Transcrire avec Whisper';}};


// --- Authentification obligatoire : Google ou e-mail / mot de passe ---
const authGate=$('auth-gate'), authMessage=$('auth-message');
let authMode='login';
function setAuthMessage(message){authMessage.textContent=message||'';}
function renderGoogleSession(user){
 const status=$('auth-status'),login=$('google-login'),logout=$('google-logout');
 if(user){status.textContent='Connecté : '+user.email;login.classList.add('hidden');logout.classList.remove('hidden');authGate.classList.add('hidden');}
 else{status.textContent='Non connecté';login.classList.remove('hidden');logout.classList.add('hidden');authGate.classList.remove('hidden');}
}
function getSessionToken(){return sessionStorage.getItem('montage_google_session')||'';}
function saveAuth(data){sessionStorage.setItem('montage_google_session',data.token);renderGoogleSession(data.user);setAuthMessage('Connexion réussie.');}
async function refreshGoogleSession(){
 const fragment=new URLSearchParams(location.hash.slice(1)),fresh=fragment.get('auth_token');
 if(fresh){sessionStorage.setItem('montage_google_session',fresh);history.replaceState(null,'',location.pathname+location.search);}
 const token=getSessionToken();
 if(!token){renderGoogleSession(null);return;}
 try{const response=await fetch(DEFAULT_WORKER_URL+'/auth/me',{headers:{Authorization:'Bearer '+token}});const data=await readWorkerResponse(response);renderGoogleSession(data.user);}
 catch{sessionStorage.removeItem('montage_google_session');renderGoogleSession(null);}
}
function setAuthMode(mode){
 authMode=mode;
 $('email-auth-submit').textContent=mode==='register'?'Créer mon compte':'Se connecter';
 $('auth-toggle').textContent=mode==='register'?'J’ai déjà un compte':'Créer un compte';
 $('auth-name-wrap').classList.toggle('hidden',mode!=='register');
 $('auth-password').autocomplete=mode==='register'?'new-password':'current-password';
 setAuthMessage('');
}
$('auth-toggle').onclick=()=>setAuthMode(authMode==='login'?'register':'login');
$('gate-google').onclick=$('google-login').onclick=()=>{location.href=DEFAULT_WORKER_URL+'/auth/google/start';};
$('google-logout').onclick=()=>{sessionStorage.removeItem('montage_google_session');renderGoogleSession(null);setAuthMessage('');};
$('email-auth-form').onsubmit=async e=>{
 e.preventDefault();const button=$('email-auth-submit');button.disabled=true;setAuthMessage('Connexion en cours…');
 try{
  const response=await fetch(DEFAULT_WORKER_URL+(authMode==='register'?'/auth/register':'/auth/login'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:$('auth-email').value,password:$('auth-password').value,name:$('auth-name').value})});
  const data=await readWorkerResponse(response);saveAuth(data);$('auth-password').value='';
 }catch(err){setAuthMessage(err.message||'Connexion impossible.');}
 finally{button.disabled=false;}
};
setAuthMode('login');
refreshGoogleSession();


// --- Pipeline automatique : analyse disponible, plan IA, application et export ---
$('auto-edit').addEventListener('click', async () => {
 const button=$('auto-edit'), status=$('auto-edit-status');
 if(busy)return;
 if(!clips.length){status.textContent='Ajoute au moins une vidéo avant de lancer le montage.';status.classList.remove('hidden');return;}
 const base=getWorkerBase();
 button.disabled=true;status.classList.remove('hidden');
 const say=(message)=>{status.textContent=message;progress(2,'Création automatique du montage',message);};
 const sourceClips=[...clips];
 try{
  lastVisionFindings=[];
  const localVisualScans=[];
  // Parcourt chaque image présentée par le décodeur, sans conserver les images en mémoire.
  for(let i=0;i<sourceClips.length;i++){
   const clip=sourceClips[i],start=Math.max(0,Number(clip.in)||0),end=Math.min(clip.duration,Number(clip.out)||clip.duration);
   say('Analyse locale image par image · '+clip.file.name+' · lecture en temps réel');
   const scan=await scanPresentedFrames(clip.file,start,end,p=>say('Analyse locale · '+clip.file.name+' · '+p.processed+' images décodées présentées · '+p.events+' changements possibles · '+p.dropped+' sautées'));
   localVisualScans.push({clip_index:i,clip_name:clip.file.name,...scan});
   lastVisionFindings.push({clip_index:i,clip_name:clip.file.name,visual_description:'Analyse locale de '+scan.frames_processed+' images présentées. '+scan.scene_change_candidates.length+' changements visuels candidats.'});
   // Compréhension sémantique complémentaire des changements les plus marqués.
   const keyframes=[...scan.scene_change_candidates].sort((a,b)=>b.change_score-a.change_score).slice(0,2);
   for(const event of keyframes){
    try{
     say('Moondream · compréhension d’un moment visuel à '+event.time_seconds.toFixed(1)+' s dans '+clip.file.name);
     const frame=await captureVideoFrame(clip.file,event.time_seconds);
     if(!frame)continue;
     const form=new FormData();form.append('file',frame,'image.jpg');
     form.append('question','Décris précisément les personnes, actions, réactions, expressions visibles, cadrage et éléments importants pour un montage de divertissement. Ne déduis pas ce qui est hors champ.');
     const response=await apiFetch(base+'/vision/analyze',{method:'POST',body:form});
     const observation=await readWorkerResponse(response);
     if(observation.answer)lastVisionFindings.push({clip_index:i,clip_name:clip.file.name,time_seconds:event.time_seconds,visual_description:String(observation.answer).slice(0,1200)});
    }catch(visionError){say('Analyse sémantique ignorée pour une image : '+String(visionError.message||visionError).slice(0,120));}
   }
   if(scan.frames_dropped>0)say('Attention : le navigateur a sauté '+scan.frames_dropped+' images pendant '+clip.file.name+'. Le scan couvre les images présentées, pas toutes les images encodées.');
  }
  // Transcrire aussi l'audio intégré aux vidéos : extraction locale en petits blocs MP3,
  // puis Whisper. Un seul fichier temporaire est conservé à la fois dans FFmpeg.
  lastTranscriptSegments=[];
  await loadEngine();
  const audioName='auto-audio-source.mp4',chunkName='auto-audio-chunk.mp3';
  for(let i=0;i<sourceClips.length;i++){
   const clip=sourceClips[i],start=Math.max(0,Number(clip.in)||0),end=Math.min(clip.duration,Number(clip.out)||clip.duration);
   await ffmpeg.writeFile(audioName,new Uint8Array(await clip.file.arrayBuffer()));
   for(let offset=start;offset<end;offset+=300){
    const length=Math.min(300,end-offset);
    say('Extraction audio locale · '+clip.file.name+' · '+Math.floor(offset)+'–'+Math.floor(offset+length)+' s');
    try{
     await execTimed(['-ss',String(offset),'-i',audioName,'-t',String(length),'-vn','-ac','1','-ar','16000','-b:a','32k','-f','mp3',chunkName],'Extraction audio',120000);
     const bytes=await ffmpeg.readFile(chunkName);
     const form=new FormData();form.append('file',new Blob([bytes],{type:'audio/mpeg'}),'transcription.mp3');
     const response=await apiFetch(base+'/whisper/transcribe',{method:'POST',body:form});
     const data=await readWorkerResponse(response);
     if(Array.isArray(data.segments))lastTranscriptSegments.push(...data.segments.map(x=>({clip_index:i,start:(Number(x.start)||0)+offset,end:(Number(x.end)||0)+offset,text:String(x.text||'')})));
    }catch(e){
     if(String(e.message||e).includes('quota')||String(e.message||e).includes('Whisper'))throw e;
     say('Pas de piste audio exploitable dans '+clip.file.name+' pour ce bloc; poursuite de l’analyse.');
    }finally{try{await ffmpeg.deleteFile(chunkName);}catch{}}
   }
   try{await ffmpeg.deleteFile(audioName);}catch{}
  }
  // Les fichiers audio importés restent aussi transcrits s'ils sont courts.
  for(const entry of assets.filter(a=>a.file.type.startsWith('audio/')&&a.file.size<=20*1024*1024)){
   say('Transcription Whisper · '+entry.file.name);
   const form=new FormData();form.append('file',entry.file,entry.file.name);
   const response=await apiFetch(base+'/whisper/transcribe',{method:'POST',body:form});
   const data=await readWorkerResponse(response);
   if(Array.isArray(data.segments))lastTranscriptSegments.push(...data.segments.map(x=>({start:Number(x.start)||0,end:Number(x.end)||0,text:String(x.text||'')})));
  }
  const prompt=$('ai-prompt').value.trim()||'Crée un montage de divertissement YouTube rythmé et cohérent. Garde les meilleures réactions, punchlines et moments forts, respecte le contexte des phrases et évite les coupes arbitraires.';
  const providedScript=$('source-script')?.value.trim().slice(0,30000)||'';
  const media=sourceClips.map((c,i)=>({ordre:i+1,nom:c.file.name,duree_secondes:Number((c.out-c.in).toFixed(2)),debut:Number(c.in.toFixed(2)),fin:Number(c.out.toFixed(2))}));
  const resources=assets.map(a=>({nom:a.file.name,type:a.file.type,taille_mo:Number((a.file.size/1048576).toFixed(1))}));
  say('L’IA construit le découpage, les titres, les zooms et les pistes audio…');
  const response=await apiFetch(base+'/plan/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt,provided_script:providedScript,style:$('ai-style').value,clips:media,resources,transcript:lastTranscriptSegments,visual_findings:lastVisionFindings,visual_scan:localVisualScans})});
  const data=await readWorkerResponse(response);let edl=data.plan;
  if(typeof edl==='string')edl=JSON.parse(edl.replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\s*\x60{3}$/,'').trim());
  if(!edl||!Array.isArray(edl.cuts)||!Array.isArray(edl.titles)||!Array.isArray(edl.zooms)||!Array.isArray(edl.audio))throw new Error('Le plan IA reçu est incomplet.');
  edl.cuts=edl.cuts.filter(c=>{const i=Number(c.clip_index),x=Number(c.source_in),y=Number(c.source_out);return Number.isInteger(i)&&i>=0&&i<sourceClips.length&&Number.isFinite(x)&&Number.isFinite(y)&&x>=sourceClips[i].in&&y<=sourceClips[i].out&&y>x+.1;});
  if(!edl.cuts.length)throw new Error('Le plan IA ne contient aucune coupe valide. Aucun export lancé.');
  // Appliquer les décisions du modèle à la timeline, sans modifier les fichiers sources.
  clips=edl.cuts.map(c=>({...sourceClips[Number(c.clip_index)],in:Number(c.source_in),out:Number(c.source_out)}));
  titleItems=edl.titles.filter(t=>String(t.text||'').trim()&&Number(t.duration)>0).map(t=>({...t,size:t.style==='subtitle'?26:t.style==='meme'?48:38,color:'#ffffff',position:'center'}));
  // Sous-titres horodatés : recale les segments Whisper dans la timeline finale
  // en tenant compte des coupes et de leur ordre. Le texte reste court et lisible.
  let timelineOffset=0,captionCount=0;
  for(const cut of edl.cuts){
   const clipIndex=Number(cut.clip_index),sourceIn=Number(cut.source_in),sourceOut=Number(cut.source_out);
   const duration=sourceOut-sourceIn;
   for(const segment of lastTranscriptSegments){
    if(Number(segment.clip_index)!==clipIndex||captionCount>=120)continue;
    const segStart=Number(segment.start),segEnd=Number(segment.end),start=Math.max(sourceIn,segStart),end=Math.min(sourceOut,segEnd);
    if(!Number.isFinite(start)||!Number.isFinite(end)||end-start<0.18)continue;
    const text=String(segment.text||'').replace(/\s+/g,' ').trim().slice(0,100);
    if(!text)continue;
    titleItems.push({at:timelineOffset+(start-sourceIn),duration:Math.min(4,Math.max(.7,end-start)),text,size:25,color:'#ffffff',position:'bottom',style:'subtitle'});
    captionCount++;
   }
   timelineOffset+=duration;
  }
  zoomItems=edl.zooms.filter(z=>Number(z.duration)>0&&Number(z.strength)>1).map(z=>({...z}));
  const wantsMusic=/musique|music|bande sonore|fond sonore/i.test(prompt);
  const wantsVoice=/voix off|voix-off|narration|voice.?over/i.test(prompt);
  const wantsCaptions=/sous.?titres|sous titres|caption/i.test(prompt);
  // Rechercher puis importer automatiquement les images de coupe demandées par l'IA.
  autoVisualItems=[];
  // Garde-fou éditorial : une illustration externe doit être reliée à une preuve réelle.
  // Les mots du brief ne suffisent pas : il faut un élément dans la transcription ou une observation Moondream horodatée.
  const groundedEvidence=[...lastTranscriptSegments.map(s=>s.text),...lastVisionFindings.filter(v=>Number.isFinite(Number(v.time_seconds))).map(v=>v.visual_description)].join(' ');
  const visualRequests=(Array.isArray(edl.visual_assets)?edl.visual_assets:[]).filter(item=>{
   const supported=hasEvidenceOverlap(item.query,groundedEvidence);
   if(!supported)console.info('Illustration ignorée : aucune preuve contextuelle suffisante.',item.query);
   return supported;
  }).slice(0,3);
  const finalTimelineDuration=edl.cuts.reduce((sum,c)=>sum+Number(c.source_out)-Number(c.source_in),0);

  for(let vi=0;vi<visualRequests.length;vi++){
   const request=visualRequests[vi],query=String(request.query||'').trim().slice(0,90);
   if(!query)continue;
   say('Pixabay · recherche d’une illustration : '+query);
   try{
    // Priorité aux plans vidéo courts; repli sur une image si aucune vidéo légère n'est disponible.
    let candidate=null;
    for(const mediaType of ['video','image']){
     const search=await apiFetch(base+'/pixabay/search?q='+encodeURIComponent(query)+'&media='+mediaType+'&per_page=5');
     const found=await readWorkerResponse(search);candidate=found.results?.find(x=>x.media_url);
     if(candidate)break;
    }
    if(!candidate)continue;
    const media=await apiFetch(base+'/pixabay/download?url='+encodeURIComponent(candidate.media_url));
    if(!media.ok)continue;
    const blob=await media.blob();
    const isImage=blob.type.startsWith('image/'),isVideo=blob.type==='video/mp4'||blob.type==='video/webm';
    if((!isImage&&!isVideo)||blob.size>(isImage?8:25)*1024*1024)continue;
    const ext=isVideo?(blob.type==='video/webm'?'webm':'mp4'):(blob.type.split('/')[1]||'jpg');
    const file=new File([blob],'Pixabay-'+candidate.id+'.'+ext,{type:blob.type});
    addAssets([file]);
    const assetIndex=assets.findIndex(a=>a.file.name===file.name&&a.file.size===file.size);
    if(assetIndex>=0)autoVisualItems.push({assetIndex,media_type:isVideo?'video':'image',at:Number(request.at)||0,duration:Math.min(12,Math.max(2,Number(request.duration)||4)),source_url:candidate.source_url,creator:candidate.creator});
    if(assetIndex>=0&&candidate.creator)titleItems.push({at:Number(request.at)||0,duration:3,text:'Illustration : Pixabay · '+String(candidate.creator).slice(0,40),size:17,color:'#ffffff',position:'bottom',style:'subtitle'});
   }catch(e){console.warn('Import Pixabay ignoré:',e);}
  }
  // Générer réellement la voix off si le modèle a fourni un script exploitable.
  let generatedVoiceIndex=-1;
  let voiceScript=String(edl.voiceover_script||'').trim().slice(0,2500);
  if(!voiceScript&&wantsVoice&&lastTranscriptSegments.length)voiceScript=lastTranscriptSegments.map(x=>String(x.text||'').trim()).filter(Boolean).join(' ').slice(0,2200);
  if(!voiceScript&&wantsVoice&&providedScript)voiceScript=providedScript.slice(0,2200);
  if(voiceScript){
   try{
    say('ElevenLabs génère la voix off…');
    const tts=await apiFetch(base+'/elevenlabs/tts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:voiceScript})});
    if(!tts.ok)await readWorkerResponse(tts);
    const voiceBlob=await tts.blob();
    if(voiceBlob.size){
     const voiceFile=new File([voiceBlob],'Voix-off-MONTAGE-AI.mp3',{type:'audio/mpeg'});
     addAssets([voiceFile]);generatedVoiceIndex=assets.findIndex(a=>a.file.name==='Voix-off-MONTAGE-AI.mp3');
     const voiceDuration=await getAudioDuration(voiceFile);
     let voiceEvent=edl.audio.find(x=>String(x.type||'').toLowerCase()==='voiceover');
     if(!voiceEvent){voiceEvent={type:'voiceover',at:0,duration:voiceDuration||20,description:'Narration ElevenLabs',volume:.9};edl.audio.push(voiceEvent);}
     voiceEvent.duration=voiceDuration>0?voiceDuration:Number(voiceEvent.duration)||20;
     voiceEvent.volume=Math.min(1,Math.max(.65,Number(voiceEvent.volume)||.9));
    }
   }catch(voiceError){say('Voix off indisponible sur ce quota : le montage continue sans narration.');}
  }
  const timelineDuration=edl.cuts.reduce((sum,c)=>sum+Number(c.source_out)-Number(c.source_in),0);
  if(wantsMusic&&!edl.audio.some(x=>String(x.type||'').toLowerCase()==='music'))edl.audio.push({type:'music',at:0,duration:timelineDuration,description:'Musique de fond originale générée localement',volume:.22});
  if(wantsMusic){const musicEvent=edl.audio.find(x=>String(x.type||'').toLowerCase()==='music');if(musicEvent){musicEvent.at=0;musicEvent.duration=timelineDuration;musicEvent.volume=Math.max(.18,Math.min(.28,Number(musicEvent.volume)||.22));}}
  if(generatedVoiceIndex>=0&&wantsCaptions){
   try{
    say('Whisper synchronise les sous-titres de la voix off…');
    const form=new FormData();form.append('file',assets[generatedVoiceIndex].file,assets[generatedVoiceIndex].file.name);
    const response=await apiFetch(base+'/whisper/transcribe',{method:'POST',body:form});const spoken=await readWorkerResponse(response);
    if(Array.isArray(spoken.segments)){for(const seg of spoken.segments){const text=String(seg.text||'').trim(),at=Math.max(0,Number(seg.start)||0),end=Math.max(at+.25,Number(seg.end)||at+1);if(text)titleItems.push({at,duration:Math.min(5,end-at),text:text.slice(0,100),size:25,color:'#ffffff',position:'bottom',style:'subtitle'});}}
   }catch(e){say('Sous-titres de voix off non générés par Whisper : '+String(e.message||e).slice(0,120));}
  }
  const generatedAudioByEvent=new Map();
  for(let ai=0;ai<edl.audio.length;ai++){
   const event=edl.audio[ai],type=String(event.type||'').toLowerCase(),description=String(event.description||type);
   if(type==='music'&&(wantsMusic||!assets.some(a=>a.file.type.startsWith('audio/')&&/music|musique|background|fond sonore/i.test(a.file.name)))){
    say('Création d’une musique originale en local…');
    const file=makeProceduralWav('music',19.2,'MONTAGE-AI-musique-originale-'+ai+'.wav');addAssets([file]);generatedAudioByEvent.set(ai,{assetIndex:assets.findIndex(a=>a.file.name===file.name),loop:true});
   }else if(type==='sfx'){
    const kind=/whoosh|transition|balayage/i.test(description)?'whoosh':/impact|boom|choc/i.test(description)?'impact':/pop|click|notification/i.test(description)?'pop':'tone';
    const file=makeProceduralWav(kind,1.8,'MONTAGE-AI-effet-'+ai+'.wav');addAssets([file]);generatedAudioByEvent.set(ai,{assetIndex:assets.findIndex(a=>a.file.name===file.name),loop:false});
   }
  }
  audioItems=edl.audio.filter(x=>['music','sfx','voiceover'].includes(String(x.type||'').toLowerCase())).map(x=>{const eventIndex=edl.audio.indexOf(x),generated=generatedAudioByEvent.get(eventIndex),type=String(x.type||'').toLowerCase();let assetIndex=type==='voiceover'?generatedVoiceIndex:(generated?.assetIndex??assets.findIndex(a=>a.file.type.startsWith('audio/')&&a.file.name.toLowerCase().includes(String(x.description||'').toLowerCase())));if(type==='music'&&wantsMusic&&generated)assetIndex=generated.assetIndex;return {assetIndex,loop:Boolean(generated?.loop),at:Number(x.at)||0,duration:Number(x.duration)||5,volume:Number(x.volume??(type==='music'?.22:type==='voiceover'?.9:.3)),description:String(x.description||x.type||'Audio suggéré'),type:x.type||'sfx'};}).filter(x=>x.assetIndex>=0);
  titleItem=titleItems[0]||null;selectedClip=0;selectedKind='clip';selectedAudio=-1;
  renderLists();renderStudio();if(clips.length)selectClip(0);
  say('Plan appliqué · '+clips.length+' segments · '+titleItems.length+' titres · '+zoomItems.length+' zooms. Préparation de l’export MP4…');
  // render() gère lui-même le verrou busy, le moteur FFmpeg et le lien de téléchargement.
  await render();
  if(!$('result').classList.contains('hidden'))say('Montage exporté. Prévisualise-le puis télécharge le MP4 dans la section Export.');
  else throw new Error($('error').textContent||'Le rendu MP4 a échoué.');
 }catch(e){status.textContent='Montage automatique interrompu : '+(e?.message||e)+'\nLes quotas gratuits et la mémoire du Chromebook peuvent limiter les longues vidéos. Les fichiers vidéo restent sur ton appareil.';status.classList.remove('hidden');}
 finally{button.disabled=false;}
});
