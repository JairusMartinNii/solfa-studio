import {TONICS,DYNAMIC_MARKS,fluteFingering,clarinetFingering,woodwindChart,playbackMeasures,barLabel,jumpProblem,JUMP_TYPES,isTriplet,writtenBeats,TRIPLET_BEATS,canonicalBeats,INSTRUMENTS,validateScore,parseMelody,pitchMidi,solfa,measureInfo,multipleMeasureRests,brassPartials,brassFingering,instrumentReference,repeatSectionsFromMeasureMarkers,scoreToMusicXml,dynamicVelocity,stepPitch,dragPitch,pickTitle,titleFromFilename,withWorkTitle,scalePitches,scaleStartOctaves,detectPitch,frequencyToNote,midiToPitch,keyPrefersFlats,saxFingering,LEGACY_INSTRUMENTS,normalizeRepeatSection,melodyText,measureAt,measureStarts} from './music.js';
import {startUpdates} from './updates.js';
import {readMusicXmlFile} from './mxl.js';
import {createWebReader,isolateBehindSplash,isolatePage,readingWasInterrupted,reloadBeforeDownload,resumeDownload} from './webreader.js';
import {engrave} from './engraving.js';
import {installPdfJsCompatibility} from './vendor/pdfjs/compat.mjs';
const $=id=>document.getElementById(id);
// Restarts a one-shot CSS animation (see the "UI motion" layer in style.css).
const replay=(element,className)=>{if(!element)return;element.classList.remove(className);void element.offsetWidth;element.classList.add(className);};
// Splash video once per session (every cold start of the Android app); tap to skip. Silent, so autoplay is allowed.
(function runSplash(){
  const splash=document.getElementById('splash');if(!splash)return;
  let seen=false;try{seen=sessionStorage.getItem('solfa-splash')==='1';sessionStorage.setItem('solfa-splash','1');}catch{}
  const video=splash.querySelector('video');
  // Reduced motion: no animated splash at all.
  if(seen||!video||matchMedia('(prefers-reduced-motion: reduce)').matches){splash.remove();return;}
  let done=false;const timers=[];
  const finish=async()=>{if(done)return;done=true;timers.forEach(clearTimeout);if(isWeb&&await isolateBehindSplash())return;splash.classList.add('splash-out');setTimeout(()=>{video.pause();video.removeAttribute('src');video.load();splash.remove();},480);};
  const later=(fn,ms)=>timers.push(setTimeout(fn,ms));
  splash.addEventListener('pointerdown',finish,{once:true});
  video.addEventListener('error',()=>later(finish,300));
  later(finish,6500); // never hold the app if the video stalls
  video.addEventListener('ended',()=>later(finish,350),{once:true});
  const playing=video.play();if(playing)playing.catch(()=>later(finish,300));
})();
let score=null, reviewed=false, selected=0, editorOpen=false, reviewFlags=new Set(), image=null, fileData=null, imageMime=null, imageUrl=null, pdfPageCount=0,selectedPdfPage=1,sourceMusicXml=null, sourceMusicXmlFilename='', revision=0, busy=false, playing=false, voices=[], audio=null, source='empty', localOmrAvailable=false, nativeHomr=null, nativePipelineAvailable=false, nativeModelsReady=false, nativeModelDownload=false, rafId=0, playbackMarks=[], playbackEnd=0, playbackIndex=-1, playbackCursor=-1, playbackOrder=[], retimeTimer=0, pendingCropFile=null, cropBitmap=null, cropObjectUrl=null, cropRect=null, cropStageSize=null, cropGesture=null, pitchOctave=4, noteDrag=null;
let repeatSections=[],repeatPick=null,repeatDrag=null;
// Score screen state: notes can only change while Edit is on; zoom 1 shows the whole printed page width.
let editMode=false,undoStack=[],zoom=1,showSolfa=true,readJob=null,scoreScreen='open';
const ZOOM_MAX=4,ZOOM_STEPS=[1,1.5,2,2.5,3,4];
try{const savedZoom=Number(localStorage.getItem('solfa-zoom'));if(savedZoom>=1&&savedZoom<=ZOOM_MAX)zoom=savedZoom;showSolfa=localStorage.getItem('solfa-labels')!=='off';}catch{}
const INSTRUMENT_BY_ID=new Map(INSTRUMENTS.map(instrument=>[instrument.id,instrument]));
const LEGACY_INSTRUMENT_IDS=LEGACY_INSTRUMENTS;
function populateInstrumentSelector(){
  const select=$('instrument');
  select.replaceChildren();
  for(const groupName of [...new Set(INSTRUMENTS.map(item=>item.group))]){
    const group=document.createElement('optgroup');
    group.label=groupName;
    for(const instrument of INSTRUMENTS.filter(item=>item.group===groupName)){
      const option=document.createElement('option');
      option.value=instrument.id;
      option.textContent=instrument.name;
      group.append(option);
    }
    select.append(group);
  }
}
populateInstrumentSelector();
const prettyKey=key=>key.replace('#','♯').replace(/^([A-G])b/,'$1♭');
const prettyPitch=pitch=>pitch.replace('#','♯').replace(/^([A-G])b/,'$1♭');
const midiPitch=midi=>{const names=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];return names[midi%12]+(Math.floor(midi/12)-1);};
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Status messages are announced to screen readers only; errors also show briefly as a notice.
const tell=(text,error=false)=>{const status=$('status');status.textContent=text;status.classList.toggle('error',error);clearTimeout(tell.timer);if(error)tell.timer=setTimeout(()=>status.classList.remove('error'),6000);};
const tellSource=(text,error=false)=>{$('source-status').textContent=text;$('source-status').hidden=!text;$('source-status').classList.toggle('error',error);$('status').textContent='';$('status').classList.remove('error');};
function scoreMeasures(){return score?Math.max(...measureInfo(score.notes,score.meter).map(item=>item.measure)):0;}
function noteValueName(beats){const names={0.25:'Semiquaver',0.5:'Quaver',0.75:'Dotted quaver',1:'Crotchet',1.5:'Dotted crotchet',2:'Minim',3:'Dotted minim',4:'Semibreve',6:'Dotted semibreve',8:'Breve'};return isTriplet(beats)?`Triplet ${names[writtenBeats(beats)].toLowerCase()}`:names[beats]||`${beats} crotchets`;}
// Bars as printed on the score: with a pickup, the short first bar is "Pickup bar" and the next is bar 1.
function barText(measure){return score?.pickup&&measure===1?'Pickup bar':`Bar ${barLabel(score,measure)}`;}
function fullBars(){return scoreMeasures()-(score?.pickup?1:0);}
function addScorePickButton(field,index){const active=repeatPick?.index===index&&repeatPick.field===field;return `<button type="button" class="pick-repeat-endpoint ${active?'active':''}" data-field="${field}" aria-pressed="${active}">Pick on score</button>`;}
function syncRepeatEditor(){
  const count=scoreMeasures(),options=Array.from({length:count},(_,i)=>`<option value="${i+1}">${barText(i+1)}</option>`).join('');
  $('repeat-list').innerHTML=repeatSections.map((section,index)=>`<div class="repeat-card" data-repeat="${index}"><div class="repeat-range"><strong>Repeat ${index+1}</strong><label>From<select data-field="start">${options}</select>${addScorePickButton('start',index)}</label><span>to</span><label><span class="visually-hidden">Repeat ${index+1} through measure</span><select data-field="end">${options}</select>${addScorePickButton('end',index)}</label><button type="button" class="text-button remove-repeat" aria-label="Remove repeat ${index+1}">Remove</button></div><label class="repeat-toggle"><input data-field="hasEndings" type="checkbox" ${section.hasEndings?'checked':''}> Has first and second endings</label>${section.hasEndings?`<div class="repeat-endings"><label>First ending<select data-field="firstStart">${options}</select>${addScorePickButton('firstStart',index)}<span>through</span><select data-field="firstEnd">${options}</select>${addScorePickButton('firstEnd',index)}</label><label>Second ending<select data-field="secondStart">${options}</select>${addScorePickButton('secondStart',index)}<span>through</span><select data-field="secondEnd">${options}</select>${addScorePickButton('secondEnd',index)}</label></div>`:''}</div>`).join('');
  repeatSections.forEach((section,index)=>{const card=$('repeat-list').querySelector(`[data-repeat="${index}"]`);for(const [field,key] of [['start','start'],['end','end'],['firstStart','firstStart'],['firstEnd','firstEnd'],['secondStart','secondStart'],['secondEnd','secondEnd']]){const input=card.querySelector(`[data-field="${field}"]`);if(input&&section[key])input.value=String(section[key]);}});
  $('repeat-help').textContent=repeatPick?'Choose a measure number or note on the score.':repeatSections.length?`${count} measures detected. Use the menus or pick measures on the score.`:'No repeat sections set. Playback will play straight through.';
  const usedThrough=repeatSections.length?Math.max(...repeatSections.map(section=>section.hasEndings?section.secondEnd:section.end)):0;
  $('add-repeat').disabled=!score||count<1||usedThrough>=count;
}
// Offsets are in quarter-note units; show them as counted beats ("Beat 2 &") or, in x/8, quavers.
function beatLabel(offset){
  const eighths=/\/8$/.test(score?.meter||'');
  if(eighths){const q=offset*2,whole=Math.floor(q),rest=q-whole;return `Quaver ${whole+1}${rest?' ½':''}`;}
  const beat=Math.floor(offset),part=offset-beat;return `Beat ${beat+1}${part===.25?' e':part===.5?' &':part===.75?' a':''}`;
}
function syncDynamicsEditor(){
  const markSelect=$('dynamic-mark'),measureSelect=$('dynamic-measure'),positionSelect=$('dynamic-position');
  if(!markSelect.options.length){markSelect.innerHTML=DYNAMIC_MARKS.map(mark=>`<option value="${mark}">${mark}</option>`).join('');if(DYNAMIC_MARKS.includes('mf'))markSelect.value='mf';}
  const count=scoreMeasures(),measureLength=score?Number(score.meter.split('/')[0])*4/Number(score.meter.split('/')[1]):4;
  const keepMeasure=measureSelect.value,keepOffset=positionSelect.value;
  measureSelect.innerHTML=Array.from({length:count},(_,index)=>`<option value="${index+1}">${barText(index+1)}</option>`).join('');if(keepMeasure&&Number(keepMeasure)<=count)measureSelect.value=keepMeasure;
  const offsets=[];for(let offset=0;offset<measureLength;offset+=.25)offsets.push(offset);
  positionSelect.innerHTML=offsets.map(offset=>`<option value="${offset}">${beatLabel(offset)}</option>`).join('');if(offsets.map(String).includes(keepOffset))positionSelect.value=keepOffset;
  const events=score?.dynamics||[];
  $('dynamics-list').innerHTML=events.map((event,index)=>{const {measure,offset}=measureAt(score.notes,score.meter,event.at);return `<div class="repeat-card dynamic-card"><div class="repeat-range"><strong>${esc(event.mark)}</strong><span>${barText(measure)} · ${beatLabel(offset)}</span><button type="button" class="text-button remove-dynamic" data-dynamic="${index}" aria-label="Remove ${esc(event.mark)} at measure ${measure}">Remove</button></div></div>`;}).join('');
  $('add-dynamic').disabled=!score||!count;
  $('dynamics-help').textContent=events.length?'Check each marking against the original score. Dynamics are approximate playback levels.':'No dynamic markings found. Add any that are visible in the source score.';
}
function chooseRepeatMeasure(value){if(!repeatPick)return;const section=repeatSections[repeatPick.index];if(!section)return;remember();section[repeatPick.field]=value;normalizeRepeatSection(section,repeatPick.field,scoreMeasures());repeatPick=null;syncRepeatEditor();render();tell(`Repeat measure set to ${value}. Check the marked range on the score.`);}
// Bars play in repeat and D.C./D.S. order (playbackMeasures in music.js); each bar then plays its notes in order.
function makePlaybackOrder(){
  const info=measureInfo(score.notes,score.meter),count=Math.max(...info.map(item=>item.measure)),byMeasure=Array.from({length:count},()=>[]);
  info.forEach((item,index)=>byMeasure[item.measure-1].push(index));
  return playbackMeasures(count,repeatSections,score.jumps).flatMap(measure=>byMeasure[measure-1]);
}
for(const tonic of TONICS){const option=document.createElement('option');option.value=tonic;option.textContent=tonic.replace('b',String.fromCharCode(0x266d)).replace('#',String.fromCharCode(0x266f));$('tonic').append(option);}

// The staff labels each note with the chosen solfa system, or nothing when Solfa is switched off.
function drawStaff(){
  if(!score)return;
  $('staff').innerHTML=engrave(score,{selected,repeatSections,labels:showSolfa?$('system').value:'none'});
  for(const note of $('staff').querySelectorAll('.staff-note'))if(reviewFlags.has(Number(note.dataset.note)))note.classList.add('needs-review');
  applyZoom();
}
function instrumentName(){return (INSTRUMENT_BY_ID.get($('instrument').value)||INSTRUMENT_BY_ID.get('concert')).name.replace(/\s+—.*$/,'');}
function updateContinueCard(){
  const card=$('continue-card');card.hidden=!score;if(!score)return;
  $('continue-title').textContent=score.title;
  $('continue-meta').textContent=`${scoreMeasures()} bars · ${reviewed?'notes checked':'notes not checked yet'}`;
}
// Pickup: only scores with bars from their source (MusicXML or "|" in the text editor) can mark one.
function syncPickup(){
  const box=$('pickup'),hasBars=Boolean(score&&score.notes.every(n=>Number.isInteger(n.bar))&&scoreMeasures()>1);
  box.checked=Boolean(score?.pickup);box.disabled=!hasBars;
  $('pickup-hint').textContent=hasBars?'A short opening bar (upbeat). Bar numbers then start from the first full bar.':'Separate bars with | in “Edit the melody as text” to mark a pickup.';
}
const JUMP_FIELDS=['at','segno','fine','toCoda','coda'];
function jumpRoute(jumps){
  const target=jumps.type.startsWith('ds')?`the sign (${barText(jumps.segno).toLowerCase()})`:'the start';
  const end=jumps.type.endsWith('fine')?`stops at Fine (end of ${barText(jumps.fine).toLowerCase()})`:jumps.type.endsWith('coda')?`jumps from ${barText(jumps.toCoda).toLowerCase()} to the coda (${barText(jumps.coda).toLowerCase()}) and plays to the end`:`plays to ${barText(jumps.at).toLowerCase()}`;
  return `Plays to the end of ${barText(jumps.at).toLowerCase()}, goes back to ${target}, then ${end}.`;
}
function syncJumpsEditor(){
  const count=scoreMeasures(),jumps=score?.jumps||null,type=jumps?.type||'';
  const options=Array.from({length:count},(_,i)=>`<option value="${i+1}">${barText(i+1)}</option>`).join('');
  $('jump-type').value=type;$('jump-type').disabled=!score;
  for(const field of JUMP_FIELDS){
    const select=$(`jump-${field}`),label=select.closest('label');
    select.innerHTML=options;if(jumps?.[field])select.value=String(jumps[field]);
    label.hidden=!type||(field==='segno'&&!type.startsWith('ds'))||(field==='fine'&&!type.endsWith('fine'))||((field==='toCoda'||field==='coda')&&!type.endsWith('coda'));
  }
  const problem=jumps?jumpProblem(jumps,count):'';
  $('jump-help').textContent=!jumps?'No jumps. Playback runs straight through, with repeats.':problem||jumpRoute(jumps);
  $('jump-help').classList.toggle('error',Boolean(problem));
}
// Sensible starting bars when an instruction is chosen; each can then be moved to match the score.
function setJumps(next){
  remember();
  score=validateScore({...score,jumps:next});
  changed();tell(next?`${JUMP_TYPES[next.type]} set. Check the bars against your score.`:'Jump removed.');
}
function render(){
  if(!score){ $('title').textContent='Your instrument part'; $('score-meta').textContent=''; $('score-empty').hidden=false; $('staff-wrap').hidden=true; $('staff').innerHTML='';$('note-edit').hidden=true;editorOpen=false; $('notes-input').value=''; $('review-banner').hidden=true; $('solfa-hint').textContent='Notes and solfa appear here.'; $('selected-solfa').textContent='—'; $('selected-pitch').textContent='No note selected'; $('note-explanation').textContent='Tap a note to see its solfa and fingering.'; $('brass-staff').innerHTML='<div class="brass-empty"><strong>Choose a note</strong><span>Fingering appears here.</span></div>';syncRepeatEditor();syncDynamicsEditor();syncJumpsEditor();syncPickup();renderInstrument();updateContinueCard(); updateButtons(); return; } $('score-empty').hidden=true;$('staff-wrap').hidden=false;
  $('title').textContent=score.title;$('score-meta').textContent=`${instrumentName()} · ${prettyKey(score.tonic)} ${score.mode} · ${score.meter} · ${fullBars()} bar${fullBars()===1?'':'s'}${score.pickup?' + pickup':''}`;renderInstrument();if(!playing)$('playback-state').textContent=idleText();
  $('score-title').value=score.title;$('tonic').value=score.tonic;$('mode').value=score.mode;$('meter').value=score.meter;$('staff-clef').value=score.clef||'treble';
  $('solfa-hint').textContent=$('system').value==='fixed'?'Fixed do: C is always do. Accidentals stay visible.':'Movable do: '+prettyKey(score.tonic)+' is do. '+(score.mode==='minor'?'Do-based minor uses me, le and te.':'Chromatic notes use altered syllables.');
  $('review-banner').hidden=reviewed;
  const checks=$('warnings').children.length;$('review-count').textContent=checks?`${checks} thing${checks===1?'':'s'} to look at`:'';$('review-banner').classList.toggle('no-details',!checks);
  $('notes-input').value=melodyText(score.notes);
  syncRepeatEditor();syncDynamicsEditor();syncJumpsEditor();syncPickup();
  drawStaff();
  renderSelected();updateContinueCard();save();updateButtons();
}
function renderSelected(){
  const n=score.notes[selected];$('selected-solfa').textContent=n.pitch==='R'?'rest':solfa(n.pitch,score.tonic,$('system').value);$('selected-pitch').textContent=n.pitch==='R'?'Rest':prettyPitch(n.pitch);
  const location=measureInfo(score.notes,score.meter)[selected];
  $('note-explanation').textContent=n.pitch==='R'?`${barText(location.measure)} · ${noteValueName(n.beats).toLowerCase()} rest`:`${barText(location.measure)}, beat ${Math.floor(location.beat+1e-6)} · ${noteValueName(n.beats).toLowerCase()}${n.tie?' · tied to the next note':''}${selected>0&&score.notes[selected-1].tie?' · held from the note before':''}`;
  $('note-edit').hidden=!editorOpen;$('note-edit-label').textContent=`Note ${selected+1} of ${score.notes.length}`;$('note-edit-solfa').textContent=solfa(n.pitch,score.tonic,$('system').value);$('note-edit-pitch').textContent=n.pitch==='R'?'Rest':prettyPitch(n.pitch);$('note-duration').value=String(n.beats);$('note-acc').value=n.pitch==='R'?'':(n.pitch.match(/^[A-G]([#bn]?)/)?.[1]||'');$('note-acc').disabled=n.pitch==='R';const next=score.notes[selected+1],tieable=Boolean(next&&n.pitch!=='R'&&next.pitch!=='R'&&pitchMidi(next.pitch)===pitchMidi(n.pitch));$('note-tie').setAttribute('aria-pressed',String(Boolean(n.tie)));$('note-tie').disabled=!tieable&&!n.tie;$('note-tie').title=tieable||n.tie?'Tie this note to the next note of the same pitch':'Only two notes of the same pitch can be tied';renderPitchPicker();
  renderBrass(n.pitch==='R'?60:pitchMidi(n.pitch),n.pitch!=='R');
  positionNoteEditor();
}
function positionNoteEditor(){
  if(!score||!editorOpen||$('note-edit').hidden)return;
  const editor=$('note-edit'),note=$('staff').querySelector(`.staff-note[data-note="${selected}"]`);
  if(!note)return;
  if(innerWidth<=720){editor.style.left='';editor.style.top='';return;}
  const rect=note.getBoundingClientRect(),width=editor.offsetWidth,height=editor.offsetHeight,pad=12;
  const left=Math.max(pad,Math.min(rect.left+rect.width/2-width/2,innerWidth-width-pad));
  const below=rect.bottom+8,above=rect.top-height-8,top=below+height<=innerHeight-pad?below:Math.max(pad,above);
  editor.style.left=`${left}px`;editor.style.top=`${Math.min(top,innerHeight-height-pad)}px`;
}
function editNote(mutate){
  if(!score)return;
  const before=snapshot(),notes=score.notes.map(n=>({...n}));
  try{mutate(notes);score=validateScore({...score,notes});remember(before);selected=Math.min(selected,notes.length-1);changed();tell('Note edited. Check it against your score before playing the full melody.');selectNote(selected);}catch(error){tell(error.message,true);}
}
// Undo: every change made in Edit mode (and in the settings and marking forms) can be stepped back.
function snapshot(){return score?{score:structuredClone(score),repeatSections:structuredClone(repeatSections),selected}:null;}
function remember(before=snapshot()){if(!before)return;undoStack.push(before);if(undoStack.length>60)undoStack.shift();updateUndo();}
function updateUndo(){$('undo').disabled=!undoStack.length;}
function undo(){
  const last=undoStack.pop();if(!last){updateUndo();return;}
  score={...last.score,title:score?.title||last.score.title};repeatSections=last.repeatSections;selected=Math.min(last.selected,score.notes.length-1);repeatPick=null;
  changed();updateUndo();tell('Last change undone.');
}
function setEditMode(on){
  if(on&&!score)return;
  editMode=on;
  $('workspace').classList.toggle('editing',on);
  $('edit-toggle').setAttribute('aria-pressed',String(on));
  $('edit-bar').hidden=!on;
  if(on){if(playing)stop();closeNotePanel();navigator.vibrate?.(8);}
  else{editorOpen=false;$('note-edit').hidden=true;$('pitch-picker').hidden=true;if(repeatPick){repeatPick=null;syncRepeatEditor();}}
  updateUndo();drawStaff();
}
function openNotePanel(){$('note-panel').classList.add('open');}
function closeNotePanel(){$('note-panel').classList.remove('open');}
// Zoom: 1 fits the printed line width; larger values scale the staff and the page scrolls (sideways only while zoomed in).
function applyZoom(){
  const wrap=$('staff-wrap');
  wrap.style.setProperty('--zoom',String(zoom));wrap.classList.toggle('zoomed',zoom>1.001);
  $('zoom-level').textContent=zoom<=1.001?'Page':`${Math.round(zoom*100)}%`;
  $('zoom-out').disabled=zoom<=1.001;$('zoom-in').disabled=zoom>=ZOOM_MAX-.001;$('zoom-fit').hidden=zoom<=1.001;
}
function setZoom(next,focus){
  next=Math.max(1,Math.min(ZOOM_MAX,next));
  if(Math.abs(next-zoom)<.001)return;
  const wrap=$('staff-wrap'),rect=wrap.getBoundingClientRect();
  // Keep the point under the fingers (or the middle of the visible staff) in place while the scale changes.
  const fx=focus?focus.x-rect.left:Math.min(rect.width,innerWidth-rect.left)/2;
  const fy=focus?focus.y:(Math.max(rect.top,0)+Math.min(rect.bottom,innerHeight))/2;
  const contentX=(wrap.scrollLeft+fx)/zoom,contentY=(fy-rect.top)/zoom;
  zoom=next;applyZoom();
  wrap.scrollLeft=contentX*zoom-fx;
  const moved=wrap.getBoundingClientRect().top+contentY*zoom-fy;if(Math.abs(moved)>1)window.scrollBy(0,moved);
  try{localStorage.setItem('solfa-zoom',String(Math.round(zoom*100)/100));}catch{}
}
function stepZoom(direction){
  const next=direction>0?ZOOM_STEPS.find(step=>step>zoom+.01)??ZOOM_MAX:[...ZOOM_STEPS].reverse().find(step=>step<zoom-.01)??1;
  setZoom(next);
}
// During playback the current note stays in view: the page scrolls down a line, and a zoomed staff scrolls sideways.
function revealNote(index){
  const note=$('staff').querySelector(`.staff-note[data-note="${index}"]`);if(!note)return;
  const wrap=$('staff-wrap'),box=note.getBoundingClientRect(),view=wrap.getBoundingClientRect();
  const smooth=matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
  if(zoom>1.001&&(box.left<view.left+24||box.right>view.right-24))wrap.scrollTo({left:wrap.scrollLeft+box.left-view.left-view.width/3,behavior:smooth});
  const top=($('screen-view').querySelector('.view-toolbar')?.getBoundingClientRect().bottom||0)+12,bottom=innerHeight-($('score-dock').offsetHeight||0)-12;
  if(box.top<top||box.bottom>bottom)window.scrollBy({top:box.top-top-Math.max(0,(bottom-top)/3),behavior:smooth});
}
const PITCH_CLASSES_SHARP=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const PITCH_CLASSES_FLAT=['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
function renderPitchPicker(resetOctave=false){
  const picker=$('pitch-picker'),trigger=$('note-edit-solfa');
  trigger.setAttribute('aria-expanded',String(!picker.hidden));
  if(picker.hidden||!score)return;
  const current=score.notes[selected].pitch;
  if(resetOctave&&current!=='R')pitchOctave=Number(current.slice(-1));
  const octaveButtons=$('pitch-octaves');octaveButtons.replaceChildren();
  for(let octave=0;octave<=8;octave++){const button=document.createElement('button');button.type='button';button.className='octave-choice';button.dataset.octave=String(octave);button.textContent=String(octave);button.setAttribute('aria-pressed',String(octave===pitchOctave));octaveButtons.append(button);}
  const flats=['F','Bb','Eb','Ab','Db','Gb','Cb'].includes(score.tonic);
  const names=flats?PITCH_CLASSES_FLAT:PITCH_CLASSES_SHARP,container=$('pitch-choices');container.replaceChildren();
  for(let i=0;i<12;i++){
    const pitch=`${names[i]}${pitchOctave}`;try{pitchMidi(pitch);}catch{continue;}
    const button=document.createElement('button');button.type='button';button.className='pitch-choice';button.dataset.pitch=pitch;button.setAttribute('aria-pressed',String(current===pitch));
    const name=document.createElement('strong');name.textContent=pitch;const syllable=document.createElement('span');syllable.textContent=solfa(pitch,score.tonic,$('system').value);
    button.append(name,syllable);container.append(button);
  }
}
function renderInstrumentReference(instrument,midi){
  const fingering=fingeringFor(instrument,midi);
  if(fingering)return `${trainerMechanism(fingering,instrument)}<strong class="valve-label">${esc(fingering.instruction)}</strong>`;
  return `<strong class="valve-label">${esc(instrumentReference(instrument,midi).value)}</strong>`;
}
function scorePitchName(midi){return prettyPitch(midiToPitch(midi,keyPrefersFlats(score.tonic,score.mode)));}
function renderBrass(midi,highlight){
  const selectedNote=score.notes[selected],instrumentId=$('instrument').value;
  const instrument=INSTRUMENT_BY_ID.get(instrumentId)||INSTRUMENT_BY_ID.get('concert');
  const semitones=instrument.transposition,fundamental=instrument.fundamental||34;
  const valved=instrument.mechanism==='valved',slide=instrument.mechanism==='slide';
  const partials=brassPartials(fundamental,{from:2,to:16});
  const play=(valved||slide)&&highlight&&selectedNote?.pitch!=='R'?brassFingering(midi,fundamental):null;
  const digits=valved&&play?play.label.split('+').filter(d=>d!=='open'):[];
  const position=play?play.offset+1:0;
  const combination=play?(play.label==='open'?'OPEN':`VALVES ${digits.join(' + ')}`):'';
  const hint=!play?selectedNote.pitch==='R'?'Rests have no fingering — count the beats instead.':`Select a written note to see its reference.`
    :valved?`${play.label==='open'?'Open — no valves pressed':`Press valve${digits.length===1?'':'s'} ${digits.join(' + ')}`} · sounds concert ${scorePitchName(midi+semitones)}.`
    :slide?`Slide position ${position} of 7 sounds concert ${scorePitchName(midi+semitones)}.`
    :`${instrument.name} · written ${scorePitchName(midi)}, concert ${scorePitchName(midi+semitones)}.`;
  const mechanism=valved
    ?`<strong class="valve-label">${combination||'NO VALVE GUIDE'}</strong><div class="valves" role="img" aria-label="Valve positions: ${[1,2,3].map(n=>`valve ${n} ${digits.includes(String(n))?'pressed':'open'}`).join(', ')}">${[1,2,3].map(n=>`<i class="valve-dot ${digits.includes(String(n))?'pressed':''}">${n}</i>`).join('')}</div>`
    :slide?`<div class="slide" aria-label="Slide positions 1 to 7">${[1,2,3,4,5,6,7].map(n=>`<i class="slide-stop ${position===n?'on':''}">${n}</i>`).join('')}</div>`
    :highlight?renderInstrumentReference(instrument,midi):`<strong class="valve-label">${instrument.group.toUpperCase()}</strong><span class="instrument-help">Select a note to see its reference</span>`;
  const reference=`<button class="reference" data-midi="${midi+semitones}"${highlight?'':' disabled'}>${highlight?`Hear ${esc(scorePitchName(midi+semitones))}`:'Rest — no pitch'}</button>`;
  const partialsHtml=(valved||slide)?`<div class="partials">${partials.map(p=>{const active=play?.partial===p.number;return `<button class="partial-chip ${active?'on':''}" data-midi="${p.written+semitones}" aria-label="Play concert ${scorePitchName(p.written+semitones)}; written ${scorePitchName(p.written)}; harmonic partial ${p.number}"><b>${p.number===7?'7~':p.number}</b>${scorePitchName(p.written)}</button>`;}).join('')}</div>`:'';
  $('brass-staff').innerHTML=`<div class="fingering"><div class="fingering-top"><strong>${esc(instrument.name)}</strong>${play?`<span class="partial-tag">partial ${play.partial}</span>`:''}</div><div class="fingering-mech">${mechanism}${reference}</div><p class="fingering-hint">${hint}</p>${partialsHtml}</div>`;
}
function renderInstrument(){const instrument=INSTRUMENT_BY_ID.get($('instrument').value)||INSTRUMENT_BY_ID.get('concert');const steps=instrument.transposition;$('transposition-note').textContent=steps===0?'Concert pitch notation.':`Sounds ${Math.abs(steps)} semitone${Math.abs(steps)===1?'':'s'} ${steps<0?'lower':'higher'} than written.`;}
function updateButtons(){
  const readerMissing=nativePipelineAvailable&&!nativeModelsReady;
  $('local-omr').disabled=!image||busy||nativeModelDownload||!(localOmrAvailable||readerMissing);
  for(const choice of $('pdf-page-choices').children)choice.disabled=busy;
  if(!busy)$('local-omr').textContent=!readerMissing||!image?'Transcribe score':nativeModelDownload?'Downloading score reader…':'Download score reader first';$('edit-toggle').disabled=!score;$('zoom-in').disabled=!score||zoom>=ZOOM_MAX-.001;$('export').disabled=!score;$('export-practice').disabled=!score;
  $('download-transcription').hidden=!sourceMusicXml;$('download-transcription').disabled=!sourceMusicXml;
  $('reader-card').hidden=!readerMissing;$('download-homr-models').hidden=nativeModelDownload;
  $('reader-title').textContent=nativeModelDownload?'Downloading the score reader':readerError?'The download stopped':'Get the score reader';
  $('reader-detail').textContent=nativeModelDownload?'Keep the app open until it finishes.':readerError||'Needed once to read photos and PDFs. Use Wi-Fi if you can.';
  $('download-homr-models').disabled=busy;$('download-homr-models').textContent=`${readerError?'Try again':'Download'} · ${modelsMb} MB`;
  $('model-download-progress').hidden=!nativeModelDownload;
  $('play').disabled=!score||!reviewed||playing||busy;$('stop').disabled=!playing;
}
function showModelProgress(progress){
  const percent=Math.max(0,Math.min(100,Number(progress.percent)||0));
  const bar=$('model-progress');
  bar.value=percent;
  bar.removeAttribute('aria-valuetext');
  const model=progress.model?progress.model.replace(/\.zip$/,'').replaceAll('_',' '):'Models';
  const completed=Number(progress.completed)||0,total=Number(progress.total)||0;
  const stage=progress.state==='validating'?'Checking download…':progress.state==='extracting'?'Preparing model…':progress.state==='verifying'?'Checking models…':`${model} · ${percent}%`;
  const completedMb=Number(progress.completedBytes)?Math.floor(progress.completedBytes/1000000):0;
  const totalMb=Number(progress.totalBytes)?Math.ceil(progress.totalBytes/1000000):0;
  $('model-progress-label').textContent=totalMb?`${stage} · ${completedMb} of ${totalMb} MB`:total?`${stage} · ${completed} of ${total}`:stage;
  bar.setAttribute('aria-valuetext',`${percent}%`);
}
async function readyAudio(){
  // iPhone: without this, the ring/silent switch also mutes playback. The tuner asks for recording as well.
  if(navigator.audioSession)try{navigator.audioSession.type=tuner.starting||tuner.stream?'play-and-record':'playback';}catch{}
  audio ||= new AudioContext();await audio.resume();
}
function dynamicLevelForNote(index){
  let at=0;for(let i=0;i<index;i++)at+=score.notes[i].beats;
  const active=(score.dynamics||[]).filter(event=>event.at<=at+1e-8).at(-1);
  return dynamicVelocity(active?.mark||'mf')/80;
}
function tone(midi,start,duration,level=1){
  const osc=audio.createOscillator(),second=audio.createOscillator(),mix=audio.createGain(),gain=audio.createGain(),filter=audio.createBiquadFilter();
  osc.type='sawtooth';second.type='square';const freq=440*2**((midi-69)/12);osc.frequency.value=freq;second.frequency.value=freq*2;second.detune.value=3;mix.gain.value=.38;filter.type='lowpass';filter.frequency.setValueAtTime(2500,start);filter.frequency.exponentialRampToValueAtTime(800,start+duration*.8);
  gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(.14*level,start+.035);gain.gain.setTargetAtTime(.075*level,start+.06,.13);gain.gain.setTargetAtTime(.001,start+duration,.09);
  osc.connect(mix);second.connect(mix);mix.connect(filter);filter.connect(gain);gain.connect(audio.destination);osc.start(start);second.start(start);osc.stop(start+duration+.32);second.stop(start+duration+.32);voices.push(osc,second);
  osc.onended=()=>{osc.disconnect();second.disconnect();mix.disconnect();filter.disconnect();gain.disconnect();voices=voices.filter(v=>v!==osc&&v!==second);};
}
function stopVoices(){cancelAnimationFrame(rafId);for(const voice of voices){try{voice.stop();}catch{}}voices=[];}
function idleText(){if(!score)return 'Open a score to play it.';const bars=fullBars();return `${bars} bar${bars===1?'':'s'} · plays from ${score.pickup?'the pickup':'bar 1'}${score.jumps?` · ${JUMP_TYPES[score.jumps.type]}`:''}`;}
function stop(){stopVoices();playing=false;$('playback-state').textContent=idleText();updateButtons();}
async function selectNote(index,sound=true,edit=true){
  if(!Number.isInteger(index)||index<0||index>=score.notes.length)return;
  selected=index;editorOpen=edit&&editMode;
  drawStaff();renderSelected();
  if(sound&&!editMode)openNotePanel();
  if(playing)revealNote(index);
  if(sound&&!playing&&score.notes[index].pitch!=='R'){
    try{const instrument=INSTRUMENT_BY_ID.get($('instrument').value)||INSTRUMENT_BY_ID.get('concert');await readyAudio();tone(pitchMidi(score.notes[index].pitch)+instrument.transposition,audio.currentTime,.65,dynamicLevelForNote(index));}
    catch{tell('Audio could not start. Check your browser sound settings and try again.',true);}
  }
}
function playbackTick(){
  if(!playing)return;
  const now=audio.currentTime;
  if(now>=playbackEnd){playing=false;updateButtons();$('playback-state').textContent=`Finished · ${idleText()}`;return;}
  let mark=null;
  for(const m of playbackMarks)if(now>=m.at)mark=m;
  if(mark&&mark.order!==playbackCursor){playbackCursor=mark.order;playbackIndex=mark.i;selectNote(mark.i,false,false);$('playback-state').textContent=`${barText(mark.measure)} · note ${mark.i+1} of ${score.notes.length}`;}
  rafId=requestAnimationFrame(playbackTick);
}
// Highlight timing follows the audio clock, so tempo changes reschedule the remaining notes without stopping playback.
function scheduleFrom(position){
  const unit=60/Number($('tempo').value),start=audio.currentTime+.07;let offset=0;
  playbackMarks=[];
  const noteMeasures=measureInfo(score.notes,score.meter);
  for(let order=position;order<playbackOrder.length;order++){const i=playbackOrder[order],n=score.notes[i],at=start+offset,measure=noteMeasures[i].measure;playbackMarks.push({i,order,measure,at,end:at+Math.max(.06,n.beats*unit-.04)});offset+=n.beats*unit;}
  playbackEnd=start+offset;playbackCursor=position-1;
  const instrument=INSTRUMENT_BY_ID.get($('instrument').value)||INSTRUMENT_BY_ID.get('concert');
  // A tied note sounds once and is held through the notes it is tied to (when they follow it in playback order).
  for(let k=0;k<playbackMarks.length;k++){
    const m=playbackMarks[k];if(score.notes[m.i].pitch==='R')continue;
    const prev=playbackMarks[k-1];if(prev&&score.notes[prev.i].tie&&prev.i+1===m.i)continue;
    let last=m;for(let j=k;score.notes[playbackMarks[j].i].tie&&playbackMarks[j+1]&&playbackMarks[j+1].i===playbackMarks[j].i+1;j++)last=playbackMarks[j+1];
    tone(pitchMidi(score.notes[m.i].pitch)+instrument.transposition,m.at,last.end-m.at,dynamicLevelForNote(m.i));
  }
  if(playbackMarks.length)selectNote(playbackMarks[0].i,false,false);
  rafId=requestAnimationFrame(playbackTick);
}
async function play(){
  if(!score||!reviewed||playing)return;
  try{playbackOrder=makePlaybackOrder();}catch(error){tell(error instanceof Error?error.message:'Check the repeat measures.',true);return;}
  try{await readyAudio();stop();playing=true;updateButtons();scheduleFrom(0);}
  catch{stop();tell('Audio could not start. Check your browser sound settings and try again.',true);}
}
function changed(){stop();revision++;reviewed=false;render();}
// The review gate is not persisted: a restored melody always needs one fresh confirmation before playback.
const STORE_KEY='solfa-studio:v1';
function save(){if(!score)return;try{localStorage.setItem(STORE_KEY,JSON.stringify({version:1,score,source,system:$('system').value,tempo:Number($('tempo').value),instrument:$('instrument').value,repeatSections}));}catch{}}
function restore(){
  try{
    const saved=JSON.parse(localStorage.getItem(STORE_KEY)||'null');
    if(!saved||saved.version!==1||!saved.score)return;
    score=validateScore(saved.score);
    if(Array.isArray(saved.repeatSections))repeatSections=saved.repeatSections.filter(section=>section&&typeof section==='object').map(section=>({...section}));
    else if(saved.repeatSettings?.enabled)repeatSections=[{start:Number(saved.repeatSettings.start)||1,end:Number(saved.repeatSettings.end)||1,hasEndings:[saved.repeatSettings.firstStart,saved.repeatSettings.firstEnd,saved.repeatSettings.secondStart,saved.repeatSettings.secondEnd].every(Number.isFinite),firstStart:saved.repeatSettings.firstStart,firstEnd:saved.repeatSettings.firstEnd,secondStart:saved.repeatSettings.secondStart,secondEnd:saved.repeatSettings.secondEnd}];
    if(['manual','musicxml'].includes(saved.source))source=saved.source;
    if(['movable','fixed'].includes(saved.system))$('system').value=saved.system;
    if(Number.isFinite(saved.tempo)&&saved.tempo>=40&&saved.tempo<=160){$('tempo').value=saved.tempo;$('tempo-value').value=saved.tempo;}
    const restoredInstrument=LEGACY_INSTRUMENT_IDS[saved.instrument]||saved.instrument;
    if(INSTRUMENT_BY_ID.has(restoredInstrument))$('instrument').value=restoredInstrument;
    tell(`Restored “${score.title}” from your last session.`);
  }catch{try{localStorage.removeItem(STORE_KEY);}catch{}}
}
const isIos=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
// iPhones grey out file types they do not know, MusicXML included, so let every file be chosen there.
if(isIos)$('musicxml-file').removeAttribute('accept');
// The hosted web version (scripts/build-web.mjs, used on iPhones) reads scores in the browser.
const isWeb=document.documentElement.dataset.host==='web';
let modelsMb=61,readerError='',guideStep=0,guideSteps=[];
function setUpWebVersion(){
  isolatePage(()=>!$('splash')&&!image&&!busy&&!nativeModelDownload&&currentView==='score'&&scoreScreen==='open'&&!document.querySelector('dialog[open]'));
  if(readingWasInterrupted())tellSource('The last reading stopped because this device ran out of memory. Close other apps and tabs, or crop to fewer lines, then try again.',true);
}
const isNativeAndroid=window.Capacitor?.isNativePlatform?.()&&window.Capacitor?.getPlatform?.()==='android';
let readerCheck=Promise.resolve();
if(isWeb)setUpWebVersion();
if(isNativeAndroid||isWeb){
  nativeHomr=isWeb?createWebReader():window.Capacitor?.Plugins?.HomrNative;
  if(nativeHomr)readerCheck=checkReader();
  else{$('local-omr-status').textContent='Transcription unavailable. Import MusicXML instead.';updateButtons();}
}
function checkReader(){
  return nativeHomr.getStatus().then(status=>{modelsMb=status.downloadMb||modelsMb;nativePipelineAvailable=Boolean(status.available);nativeModelsReady=Boolean(status.modelsReady);localOmrAvailable=nativePipelineAvailable&&nativeModelsReady;$('local-omr-status').textContent=nativePipelineAvailable&&!nativeModelsReady?'The score reader is not on this device yet.':status.message||'Ready to transcribe offline.';updateButtons();}).catch(error=>{$('local-omr-status').textContent=`Could not check transcription: ${error.message||'unknown error'}`;nativePipelineAvailable=false;updateButtons();});
}
if(!isNativeAndroid&&!isWeb)fetch('/api/local-omr/status').then(r=>r.json()).then(status=>{localOmrAvailable=Boolean(status.available);$('local-omr-status').textContent=status.message;updateButtons();}).catch(()=>{$('local-omr-status').textContent='Could not check transcription setup.';});
startUpdates({isNativeAndroid,nativePlugin:window.Capacitor?.Plugins?.HomrNative});
if('serviceWorker' in navigator)addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
// Guess the part's instrument from its name. Low brass use the clef: treble-clef parts are brass-band
// transposing parts, bass-clef parts are concert pitch. Unknown or removed instruments fall back to concert pitch.
function inferInstrumentId(name,clef='treble'){
  const text=String(name||'').toLowerCase().replace(/♭/g,'b').replace(/♯/g,'#'),treble=clef!=='bass';
  if(/piccolo/.test(text))return 'piccolo';
  if(/flute/.test(text))return /alto/.test(text)?'alto-flute':'flute';
  if(/english horn|cor anglais/.test(text))return 'english-horn';
  if(/oboe/.test(text))return 'oboe';
  if(/bass clarinet/.test(text))return 'bass-clarinet-bb';
  if(/clarinet/.test(text))return / in a\b/.test(text)?'clarinet-a':'clarinet-bb';
  if(/contrabassoon/.test(text))return 'contrabassoon';
  if(/bassoon/.test(text))return 'bassoon';
  if(/baritone sax|bari sax/.test(text))return 'baritone-sax-eb';
  if(/tenor sax/.test(text))return 'tenor-sax-bb';
  if(/alto sax/.test(text))return 'alto-sax-eb';
  if(/soprano sax/.test(text))return 'soprano-sax-bb';
  if(/flugelhorn/.test(text))return 'flugelhorn-bb';
  if(/cornet/.test(text))return 'cornet-bb';
  if(/trumpet/.test(text))return 'trumpet-bb';
  if(/french horn|horn in f/.test(text))return 'french-horn-f';
  if(/tenor horn|alto horn|e.?flat horn|eb horn/.test(text))return 'alto-horn-eb';
  if(/euphonium/.test(text))return treble?'euphonium-treble':'euphonium-bass';
  if(/baritone/.test(text))return treble?'baritone-treble':'euphonium-bass';
  if(/bass trombone/.test(text))return 'bass-trombone';
  if(/trombone/.test(text))return treble?'tenor-trombone-treble':'tenor-trombone';
  if(/tuba|e.?flat bass|eb bass|b.?flat bass|bb bass/.test(text)){
    const eFlat=/e.?flat|eb/.test(text);
    if(treble)return eFlat?'tuba-eb-treble':'tuba-bb-treble';
    return eFlat?'tuba-eb':/\bc tuba|tuba in c/.test(text)?'tuba-c':'tuba-bb';
  }
  return 'concert';
}
function acceptImported(imported,label,origin='musicxml'){const {value:scoreValue,warnings=[]}=imported;if(Array.isArray(imported.reviewNotes))reviewFlags=new Set(imported.reviewNotes.filter(index=>Number.isInteger(index)&&index>=0&&index<scoreValue.notes.length));score=validateScore(scoreValue);repeatSections=Array.isArray(imported.repeatSections)?imported.repeatSections.map(section=>({...section})) : [];repeatPick=null;selected=0;editorOpen=false;source=origin;reviewed=false;$('tonic').value=score.tonic;$('mode').value=score.mode;$('meter').value=score.meter;$('instrument').value=inferInstrumentId(score.instrument,score.clef);$('warnings').replaceChildren();for(const text of warnings){const li=document.createElement('li');li.textContent=text;$('warnings').append(li);}undoStack=[];editMode=false;setEditMode(false);closeNotePanel();render();openScoreView();replay($('staff-wrap'),'view-enter');tell(`${label} ready. Review before playing.${repeatSections.length?' Repeats were detected and can be edited.':''}`);}
function downloadMusicXml(xml,filename){
  if(typeof xml!=='string'||!xml.length)throw new Error('No MusicXML transcription is available to download.');
  const blob=new Blob([xml],{type:'application/vnd.recordare.musicxml+xml'}),url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const readAsDataURL=blob=>new Promise((resolve,reject)=>{const fileReader=new FileReader();fileReader.onload=()=>resolve(fileReader.result);fileReader.onerror=()=>reject(new Error('Could not read this file.'));fileReader.readAsDataURL(blob);});
function enhanceCanvasContrast(canvas){
  const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw new Error('This browser could not prepare the score page.');
  const frame=ctx.getImageData(0,0,canvas.width,canvas.height),pixels=frame.data,histogram=new Uint32Array(256);let total=0;
  for(let i=0;i<pixels.length;i+=4){histogram[Math.round(.299*pixels[i]+.587*pixels[i+1]+.114*pixels[i+2])]++;total++;}
  let cumulative=0,low=0,high=255;for(let i=0;i<256;i++){cumulative+=histogram[i];if(cumulative>=total*.015){low=i;break;}}
  cumulative=0;for(let i=255;i>=0;i--){cumulative+=histogram[i];if(cumulative>=total*.015){high=i;break;}}
  if(high-low<24){low=0;high=255;}const scale=255/(high-low);
  for(let i=0;i<pixels.length;i+=4){const gray=Math.round(.299*pixels[i]+.587*pixels[i+1]+.114*pixels[i+2]),value=Math.max(0,Math.min(255,Math.round((gray-low)*scale)));pixels[i]=pixels[i+1]=pixels[i+2]=value;}
  ctx.putImageData(frame,0,0);
}
async function enhanceForLocalOmr(dataUrl,enhance=true){
  const sourceImage=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(new Error('Could not prepare the score photo.'));img.src=dataUrl;});
  const sourcePixels=sourceImage.naturalWidth*sourceImage.naturalHeight,scale=Math.min(2,Math.sqrt((isWeb?8_000_000:18_000_000)/sourcePixels)),canvas=document.createElement('canvas');canvas.width=Math.round(sourceImage.naturalWidth*scale);canvas.height=Math.round(sourceImage.naturalHeight*scale);
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('This browser could not prepare the score photo.');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(sourceImage,0,0,canvas.width,canvas.height);if(enhance)enhanceCanvasContrast(canvas);
  let blob=null;for(const quality of [.94,.88,.82,.76]){blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));if(blob&&blob.size<=4_500_000)break;}if(!blob||blob.size>4_500_000)throw new Error('The prepared photo is too large. Crop to the music area and try again.');return await readAsDataURL(blob);
}
// PDFs saved from notation software carry their text, so the title can be read exactly on every platform.
let pdfTitle='';
async function readPdfTitle(page,viewport){
  const {items}=await page.getTextContent();
  const lines=items.filter(item=>item.str?.trim()).map(item=>{const [,,c,d,x,y]=item.transform,h=Math.hypot(c,d)||item.height,[left,bottom]=viewport.convertToViewportPoint(x,y);return {text:item.str,x:left,y:bottom-h,w:item.width,h};});
  return pickTitle(lines.filter(line=>line.y<viewport.height*.3),viewport.width);
}
async function openPdf(dataUrl){
  installPdfJsCompatibility();
  const pdfjs=await import('./vendor/pdfjs/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/pdf.worker.mjs',import.meta.url).href;
  const encoded=dataUrl.slice(dataUrl.indexOf(',')+1),binary=atob(encoded),sourceBytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)sourceBytes[i]=binary.charCodeAt(i);
  const loadingTask=pdfjs.getDocument({data:sourceBytes,useSystemFonts:true});
  try{return {document:await loadingTask.promise,destroy:()=>loadingTask.destroy()};}
  catch(error){await loadingTask.destroy().catch(()=>{});throw error;}
}
async function renderPdfPage(page,scaleLimit,maxPixels){
  const base=page.getViewport({scale:1}),scale=Math.min(scaleLimit,Math.sqrt(maxPixels/(base.width*base.height))),viewport=page.getViewport({scale});
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(viewport.width));canvas.height=Math.max(1,Math.round(viewport.height));
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('This browser could not prepare a PDF page.');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  await page.render({canvasContext:ctx,viewport,background:'rgb(255,255,255)'}).promise;
  return canvas;
}
async function showPdfPageChoices(dataUrl){
  const source=await openPdf(dataUrl),pdf=source.document;if(pdf.numPages>8){await source.destroy();throw new Error('This PDF has more than 8 pages. Save the relevant pages as a smaller PDF and try again.');}
  try{
    pdfPageCount=pdf.numPages;selectedPdfPage=1;pdfTitle='';const picker=$('pdf-page-picker'),choices=$('pdf-page-choices');choices.replaceChildren();picker.hidden=pdfPageCount<2;
    for(let pageNumber=1;pageNumber<=pdfPageCount;pageNumber++){
      const page=await pdf.getPage(pageNumber),base=page.getViewport({scale:1});if(pageNumber===1)pdfTitle=await readPdfTitle(page,base).catch(()=>'');
      const canvas=await renderPdfPage(page,1.3,320_000),button=document.createElement('button'),preview=document.createElement('img'),label=document.createElement('span');
      button.type='button';button.className='pdf-page-choice';button.dataset.pdfPage=String(pageNumber);button.setAttribute('aria-pressed',String(pageNumber===selectedPdfPage));
      preview.alt='';preview.src=canvas.toDataURL('image/jpeg',.88);label.textContent=`Page ${pageNumber}`;button.append(preview,label);choices.append(button);page.cleanup();canvas.width=canvas.height=1;
    }
  }finally{await source.destroy();}
}
async function preparePdfPageForHomr(dataUrl,pageNumber,enhance=true){
  const source=await openPdf(dataUrl),pdf=source.document;if(pdf.numPages>8){await source.destroy();throw new Error('This PDF has more than 8 pages. Save the relevant pages as a smaller PDF and try again.');}
  if(!Number.isInteger(pageNumber)||pageNumber<1||pageNumber>pdf.numPages){await source.destroy();throw new Error('Choose a page from the uploaded PDF and try again.');}
  let jpeg=null;
  try{
    const page=await pdf.getPage(pageNumber),base=page.getViewport({scale:1});if(pageNumber===1)pdfTitle=await readPdfTitle(page,base).catch(()=>'');
    const canvas=await renderPdfPage(page,Math.min(4,3600/Math.max(base.width,base.height)),12_000_000);if(enhance)enhanceCanvasContrast(canvas);
    for(const quality of [.94,.9,.86,.82]){jpeg=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));if(jpeg&&jpeg.size<=4_500_000)break;}page.cleanup();canvas.width=canvas.height=1;
  }finally{await source.destroy();}
  if(!jpeg)throw new Error(`Could not prepare PDF page ${pageNumber}.`);if(jpeg.size>4_500_000)throw new Error('The selected PDF page is too large to analyze. Save a smaller page or try another PDF.');
  return {data:await readAsDataURL(jpeg),mimeType:'image/jpeg'};
}
async function preparedImage(file){
  const bitmap=await createImageBitmap(file);
  try{
    const longSide=Math.max(bitmap.width,bitmap.height),pixels=bitmap.width*bitmap.height;
    const mustCompress=longSide>5000||pixels>16_000_000||file.size>4_500_000||!['image/png','image/jpeg'].includes(file.type);
    if(!mustCompress)return await readAsDataURL(file);
    let scale=Math.min(1,5000/longSide,Math.sqrt(16_000_000/pixels));
    for(let pass=0;pass<4;pass++,scale*=.88){
      const width=Math.max(1,Math.round(bitmap.width*scale)),height=Math.max(1,Math.round(bitmap.height*scale)),canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
      const ctx=canvas.getContext('2d');if(!ctx)throw new Error('This browser could not prepare the photo. Try another browser or a smaller JPEG.');
      ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);ctx.drawImage(bitmap,0,0,width,height);
      let blob=null;for(const quality of [.92,.86,.8,.74]){blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));if(blob&&blob.size<=4_500_000)break;}
      if(blob&&blob.size<=4_500_000)return await readAsDataURL(blob);
    }
    throw new Error('This photo is too large to prepare without reducing score detail. Crop closer to the music and try again.');
  }finally{bitmap.close();}
}
function clearCrop(){if(cropBitmap)cropBitmap.close();cropBitmap=null;if(cropObjectUrl)URL.revokeObjectURL(cropObjectUrl);cropObjectUrl=null;pendingCropFile=null;cropRect=null;cropStageSize=null;cropGesture=null;}
function drawCropRect(){if(!cropRect)return;const box=$('crop-selection');box.style.left=`${cropRect.x}px`;box.style.top=`${cropRect.y}px`;box.style.width=`${cropRect.width}px`;box.style.height=`${cropRect.height}px`;}
async function chooseImage(file){
  if(!file)return;
  const isPdf=file.type==='application/pdf'||/\.pdf$/i.test(file.name);
  if(isPdf){upload(file);return;}
  clearCrop();
  try{
    const bitmap=await createImageBitmap(file);cropBitmap=bitmap;pendingCropFile=file;cropObjectUrl=URL.createObjectURL(file);$('crop-preview').src=cropObjectUrl;
    const scale=Math.min(Math.max(160,innerWidth-56)/bitmap.width,(innerHeight*.5)/bitmap.height,680/bitmap.width,1),width=Math.max(1,Math.round(bitmap.width*scale)),height=Math.max(1,Math.round(bitmap.height*scale));
    cropStageSize={width,height};$('crop-stage').style.width=`${width}px`;$('crop-stage').style.height=`${height}px`;$('crop-preview').style.width=`${width}px`;$('crop-preview').style.height=`${height}px`;
    cropRect={x:width*.03,y:height*.03,width:width*.94,height:height*.94};drawCropRect();$('crop-dialog').showModal();
  }catch(error){clearCrop();tellSource(/heic|heif/i.test(file.type+' '+file.name)?'This browser cannot open this HEIC photo. Save or share it as a JPEG, then try again.':error.message||'This browser could not open that image.',true);}
}
async function applyCrop(useFull=false){
  const original=pendingCropFile;if(!original)return;
  if(useFull){$('crop-dialog').close();upload(original);return;}
  if(!cropBitmap||!cropRect||!cropStageSize)return;
  const sourceScaleX=cropBitmap.width/cropStageSize.width,sourceScaleY=cropBitmap.height/cropStageSize.height;
  const sx=Math.max(0,Math.round(cropRect.x*sourceScaleX)),sy=Math.max(0,Math.round(cropRect.y*sourceScaleY));
  const sw=Math.min(cropBitmap.width-sx,Math.max(1,Math.round(cropRect.width*sourceScaleX))),sh=Math.min(cropBitmap.height-sy,Math.max(1,Math.round(cropRect.height*sourceScaleY)));
  const scale=Math.min(1,5000/Math.max(sw,sh),Math.sqrt(16_000_000/(sw*sh))),width=Math.max(1,Math.round(sw*scale)),height=Math.max(1,Math.round(sh*scale));
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d');
  if(!ctx){tellSource('This browser could not prepare the crop. Try another browser.',true);return;}
  ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);ctx.drawImage(cropBitmap,sx,sy,sw,sh,0,0,width,height);
  let blob=null;for(const quality of [.92,.86,.8,.74]){blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));if(blob&&blob.size<=4_500_000)break;}
  if(!blob||blob.size>4_500_000){tellSource('This crop is too large to prepare. Try a smaller crop.',true);return;}
  const stem=original.name.replace(/\.[^.]+$/,'').slice(0,90),cropped=new File([blob],`${stem}-crop.jpg`,{type:'image/jpeg',lastModified:Date.now()});
  $('crop-dialog').close();upload(cropped);
}
function cropPointerDown(event){if(!cropRect)return;event.preventDefault();const handle=event.target.closest('[data-handle]')?.dataset.handle||'move';cropGesture={pointerId:event.pointerId,handle,startX:event.clientX,startY:event.clientY,rect:{...cropRect}};$('crop-selection').setPointerCapture(event.pointerId);}
function cropPointerMove(event){
  if(!cropGesture||cropGesture.pointerId!==event.pointerId)return;const dx=event.clientX-cropGesture.startX,dy=event.clientY-cropGesture.startY,r=cropGesture.rect;
  if(cropGesture.handle==='move'){cropRect={...r,x:Math.max(0,Math.min(cropStageSize.width-r.width,r.x+dx)),y:Math.max(0,Math.min(cropStageSize.height-r.height,r.y+dy))};}
  else{let left=r.x,right=r.x+r.width,top=r.y,bottom=r.y+r.height;const minWidth=Math.min(72,cropStageSize.width*.14),minHeight=Math.min(72,cropStageSize.height*.14),h=cropGesture.handle;if(h.includes('w'))left=Math.max(0,Math.min(right-minWidth,left+dx));if(h.includes('e'))right=Math.min(cropStageSize.width,Math.max(left+minWidth,right+dx));if(h.includes('n'))top=Math.max(0,Math.min(bottom-minHeight,top+dy));if(h.includes('s'))bottom=Math.min(cropStageSize.height,Math.max(top+minHeight,bottom+dy));cropRect={x:left,y:top,width:right-left,height:bottom-top};}
  drawCropRect();
}
function cropPointerUp(event){if(cropGesture?.pointerId===event.pointerId)cropGesture=null;}
function clearCropOnClose(){clearCrop();}
async function upload(file){
  if(!file)return;
  const token=++revision;
  try{
    const isPdf=file.type==='application/pdf'||/\.pdf$/i.test(file.name);
    const isImage=file.type.startsWith('image/')||/\.(png|jpe?g|heic|heif|webp)$/i.test(file.name);
    if(!isPdf&&!isImage)throw new Error('Choose a score photo (JPEG or PNG) or a PDF.');
    if(isPdf&&file.size>5_000_000)throw new Error('Choose a PDF smaller than 5 MB.');
    sourceMusicXml=null;sourceMusicXmlFilename='';updateButtons();
    tellSource('Preparing the score on this device…');
    if(isPdf){$('pdf-page-picker').hidden=true;$('pdf-page-choices').replaceChildren();fileData=await readAsDataURL(file);await showPdfPageChoices(fileData);}
    else{pdfPageCount=0;selectedPdfPage=1;$('pdf-page-picker').hidden=true;$('pdf-page-choices').replaceChildren();try{fileData=await preparedImage(file);}catch(error){if(/heic|heif/i.test(file.type+' '+file.name))throw new Error('This browser could not open the HEIC photo. Save or share it as a JPEG, then try again.');throw error;}}
    if(fileData.length>6_700_000)throw new Error('This file is still too large to read. Choose a smaller photo or PDF.');
    image=fileData;imageMime=/^data:([^;]+);/.exec(fileData)[1];
    if(token!==revision)return;stop();if(imageUrl)URL.revokeObjectURL(imageUrl);imageUrl=URL.createObjectURL(file);
    $('source-image').hidden=isPdf;$('source-pdf').hidden=!isPdf;if(isPdf)$('source-pdf').src=imageUrl;else $('source-image').src=imageUrl;
    $('source-name').textContent=file.name;$('source-figure').hidden=false;$('dropzone').hidden=true;
    $('take-photo').hidden=true;
    $('take-photo-loaded').hidden=false;$('replace').hidden=false;
    tellSource(localOmrAvailable?(isPdf&&pdfPageCount>1?'Ready. Tap a page above to transcribe it.':'Ready. Press Transcribe score to read it.'):'Score ready.');updateButtons();
    // Reading waits for the user; on phones, bring the Transcribe button into view so the next step is obvious.
    if(localOmrAvailable||nativePipelineAvailable)$('local-omr').scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  }catch(error){tellSource(error.message,true);}
}
$('upload').addEventListener('change',e=>{chooseImage(e.target.files[0]);e.target.value='';});$('camera-upload').addEventListener('change',e=>{chooseImage(e.target.files[0]);e.target.value='';});$('take-photo').onclick=()=>$('camera-upload').click();$('replace').onclick=()=>$('upload').click();
$('take-photo-loaded').onclick=()=>$('camera-upload').click();
function askToTranscribePdfPage(pageNumber){
  if(busy||!Number.isInteger(pageNumber)||pageNumber<1||pageNumber>pdfPageCount)return;
  selectedPdfPage=pageNumber;
  const choices=$('pdf-page-choices'),button=[...choices.children].find(item=>Number(item.dataset.pdfPage)===pageNumber);
  if(button){for(const choice of choices.children)choice.setAttribute('aria-pressed',String(choice===button));$('pdf-confirm-preview').src=button.querySelector('img').src;}
  $('pdf-page-confirm-title').textContent=`Transcribe page ${pageNumber}?`;
  $('pdf-page-confirm-go').textContent=`Transcribe page ${pageNumber}`;
  const pdf=$('source-pdf');if(imageUrl&&pdf.src)pdf.src=`${imageUrl}#page=${pageNumber}`;
  $('pdf-page-confirm').showModal();
}
$('pdf-page-choices').onclick=event=>{const button=event.target.closest('[data-pdf-page]');if(button)askToTranscribePdfPage(Number(button.dataset.pdfPage));};
$('pdf-page-cancel').onclick=()=>$('pdf-page-confirm').close('cancel');
$('pdf-page-confirm-go').onclick=()=>{$('pdf-page-confirm').close('confirm');if(localOmrAvailable)transcribe();else{$('download-homr-models').onclick();showReaderCard();}};
$('crop-selection').addEventListener('pointerdown',cropPointerDown);$('crop-selection').addEventListener('pointermove',cropPointerMove);$('crop-selection').addEventListener('pointerup',cropPointerUp);$('crop-selection').addEventListener('pointercancel',cropPointerUp);
$('crop-dialog').addEventListener('close',clearCropOnClose);$('crop-apply').onclick=()=>applyCrop();$('crop-full').onclick=()=>applyCrop(true);$('crop-another').onclick=()=>{$('crop-dialog').close();setTimeout(()=>$('upload').click(),0);};
for(const type of ['dragenter','dragover'])$('dropzone').addEventListener(type,e=>{e.preventDefault();$('dropzone').classList.add('dragging');});
for(const type of ['dragleave','drop'])$('dropzone').addEventListener(type,e=>{e.preventDefault();$('dropzone').classList.remove('dragging');if(type==='drop')chooseImage(e.dataTransfer.files[0]);});
// Reading progress moves one stage at a time. The reader reports nothing finer, so there is no invented percentage;
// within a multi-page PDF the middle stage advances page by page.
const READ_STAGES=['Cleaning up the image','Reading notes and rhythm','Building the score and solfa'];
function showReadProgress(stage,{page=0,pages=0}={}){
  const box=$('read-progress');box.hidden=false;$('workspace').classList.add('reading');
  $('read-stage').textContent=READ_STAGES[stage];
  const bar=$('read-bar');bar.setAttribute('aria-valuenow',String(stage));bar.setAttribute('aria-valuetext',`Stage ${stage+1} of 3, ${READ_STAGES[stage].toLowerCase()}`);
  for(const segment of bar.children){const index=Number(segment.dataset.segment);segment.dataset.state=index<stage?'done':index===stage?'active':'';segment.style.setProperty('--fill',index===1&&stage===1&&pages>1?String(page/pages):'');}
  for(const step of $('read-steps').children){const index=Number(step.dataset.step);step.dataset.state=index<stage?'done':index===stage?'active':'';}
  $('read-page').textContent=stage===1&&pages>1?` · page ${page+1} of ${pages}`:'';
}
function hideReadProgress(){$('read-progress').hidden=true;$('workspace').classList.remove('reading');if(readJob)clearInterval(readJob.timer);}
async function transcribe(){
  if(!image||busy||!localOmrAvailable)return;
  const job={cancelled:false,controller:new AbortController(),started:Date.now(),timer:0};readJob=job;
  const tick=()=>{const seconds=Math.floor((Date.now()-job.started)/1000);$('read-elapsed').textContent=`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;};
  tick();job.timer=setInterval(tick,1000);
  busy=true;updateButtons();$('local-omr').textContent='Reading…';tellSource('');showReadProgress(0);
  try{
    const enhance=true,images=imageMime==='application/pdf'?[await preparePdfPageForHomr(fileData,selectedPdfPage,enhance)]:[{data:await enhanceForLocalOmr(fileData,enhance),mimeType:'image/jpeg'}];
    if(job.cancelled)return;
    let result;
    if(nativeHomr){
      const pages=[];
      for(let index=0;index<images.length;index++){
        showReadProgress(1,{page:index,pages:images.length});
        const page=await nativeHomr.transcribe({data:images[index].data,mimeType:images[index].mimeType});
        if(job.cancelled)return;
        pages.push(page.musicXml);
      }
      result={musicXml:combineHomrPages(pages),pageCount:pages.length};
    }else{
      showReadProgress(1,{pages:images.length});
      const signal=AbortSignal.any?AbortSignal.any([job.controller.signal,AbortSignal.timeout(1800000)]):job.controller.signal;
      const response=await fetch('/api/local-omr',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({images}),signal});result=await response.json();
      if(job.cancelled)return;
      if(!response.ok)throw new Error(result.error||'Homr could not read this score.');
    }
    showReadProgress(2);
    await new Promise(resolve=>setTimeout(resolve,120)); // let the last stage paint before parsing
    if(job.cancelled)return;
    const loaded=loadMusicXml(imageMime==='application/pdf'&&pdfTitle?withWorkTitle(result.musicXml,pdfTitle):result.musicXml,'Transcription');if(loaded)tellSource(imageMime==='application/pdf'?`Transcription ready · PDF page ${selectedPdfPage}. Review the score; the complete MusicXML is available to download.`:`Transcription ready${result.pageCount>1?` · ${result.pageCount} pages`:''}. Review the score; the complete MusicXML is available to download.`);
  }catch(error){if(!job.cancelled&&error.recheck)checkReader();if(!job.cancelled){const detail=error.message||'Local Homr could not read this score.',message=/No staffs found|0 staffs/i.test(detail)?`Homr could not detect the clef and staff lines on ${imageMime==='application/pdf'?`PDF page ${selectedPdfPage}`:'this image'}. Choose a page showing the complete music staff, including its clef, or use a clearer scan.`:error.name==='TimeoutError'?'Local Homr timed out. Try a smaller image, another PDF page, or crop to one system.':detail;tellSource(message,true);}}
  finally{if(readJob===job){readJob=null;hideReadProgress();busy=false;$('local-omr').textContent='Transcribe score';updateButtons();}clearInterval(job.timer);}
}
$('local-omr').onclick=()=>{if(!localOmrAvailable){$('download-homr-models').onclick();showReaderCard();return;}if(imageMime==='application/pdf'&&pdfPageCount>1)askToTranscribePdfPage(selectedPdfPage);else transcribe();};
function showReaderCard(){$('reader-card').scrollIntoView({block:'center',behavior:calm()?'instant':'smooth'});}
$('read-cancel').onclick=()=>{const job=readJob;if(!job)return;job.cancelled=true;job.controller.abort();if(isWeb)nativeHomr.cancel();readJob=null;clearInterval(job.timer);hideReadProgress();busy=false;$('local-omr').textContent='Transcribe score';updateButtons();tellSource('Reading cancelled. Choose a file or press Transcribe to try again.');};
$('download-homr-models').onclick=async()=>{
  if(!nativeHomr||nativeModelDownload)return;if(isWeb&&!image&&await reloadBeforeDownload())return;if(nativeModelDownload)return;nativeModelDownload=true;readerError='';$('model-progress').value=0;$('model-progress-label').textContent='Starting download…';tellSource('');updateButtons();
  let progressTimer=0;
  try{
    const download=nativeHomr.downloadModels();
    progressTimer=setInterval(async()=>{
      try{showModelProgress(await nativeHomr.getDownloadProgress());}
      catch(error){clearInterval(progressTimer);progressTimer=0;$('model-progress-label').textContent=`Download continues, but progress is unavailable: ${error.message||'unknown error'}`;}
    },500);
    const status=await download;nativePipelineAvailable=Boolean(status.available);nativeModelsReady=Boolean(status.modelsReady);localOmrAvailable=nativePipelineAvailable&&nativeModelsReady;
    $('local-omr-status').textContent=nativeModelsReady?'Ready to transcribe offline.':'Models are not ready.';
    if(!nativeModelsReady)throw new Error('The model download finished without all required files. Try again on a stable connection.');
    tellSource(image?'Score reader ready. Press Transcribe score to read it.':'Score reader ready. Choose a photo or PDF.');
  }catch(error){
    const offline=/failed to fetch|load failed|network|connection|resolve host|timed? ?out/i.test(error.message);
    if(isWeb)modelsMb=await nativeHomr.getStatus().then(status=>status.downloadMb||modelsMb,()=>modelsMb);
    readerError=offline?'Check your internet connection. The parts you already have are kept.':`${error.message||'Unknown error'}`.replace(/^./,letter=>letter.toUpperCase()).replace(/\.?$/,'.');}
  finally{if(progressTimer)clearInterval(progressTimer);nativeModelDownload=false;updateButtons();if(nativeModelsReady&&image)$('local-omr').scrollIntoView({block:'center',behavior:calm()?'instant':'smooth'});}
};
if(isWeb&&resumeDownload())$('download-homr-models').onclick();
$('musicxml-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;sourceMusicXml=null;sourceMusicXmlFilename='';updateButtons();try{if(file.size>5_000_000)throw new Error('Choose a MusicXML file under 5 MB.');const xml=await readMusicXmlFile(file);loadMusicXml(xml,'MusicXML',file.name);}catch(error){tellSource(error.message,true);}finally{e.target.value='';}};
function loadMusicXml(xml,label,filename=''){
  sourceMusicXml=typeof xml==='string'&&xml.length?xml:null;
  sourceMusicXmlFilename=filename||$('source-name').textContent||'solfa-studio-transcription';
  updateButtons();
  try{
    const imported=musicXmlToScore(xml);
    if(imported.value.title==='Imported instrument part')imported.value.title=titleFromFilename(sourceMusicXmlFilename)||imported.value.title;
    reviewFlags.clear();
    if(label==='Transcription')imported.warnings.push('Check the detected notes, rests, repeats and markings against the source score.');
    acceptImported(imported,label,'musicxml');
    tellSource(`${label} ready. Review the score; the complete MusicXML is available to download.`);
    return true;
  }catch(error){
    score=null;reviewed=false;selected=0;reviewFlags.clear();repeatSections=[];repeatPick=null;source='musicxml';render();
    const availability=sourceMusicXml?'The complete MusicXML is available to download.':'No readable MusicXML was returned.';
    tellSource(`${availability} The practice preview could not interpret it: ${error.message||'unsupported score structure.'}`,true);
    return false;
  }
}
function combineHomrPages(pages){
  if(pages.length===1)return pages[0];
  let ordinal=0;
  const parsed=pages.map((xml,index)=>{
    const partMatch=/<part\s+id=(['"])(.*?)\1[^>]*>/.exec(xml),partEnd=xml.lastIndexOf('</part>');
    if(!partMatch||partEnd<partMatch.index)throw new Error(`Homr returned invalid MusicXML for page ${index+1}.`);
    const partOpeningEnd=partMatch.index+partMatch[0].length,body=xml.slice(partOpeningEnd,partEnd),measures=[...body.matchAll(/<measure\b[^>]*>[\s\S]*?<\/measure>/g)];
    if(!measures.length)throw new Error(`Homr returned no measures for page ${index+1}.`);
    // Each later page starts on a new line even when the reader did not mark a system break there.
    return {xml,partEnd,partOpeningEnd,measures:measures.map((match,measureIndex)=>{let measure=match[0].replace(/(<measure\b[^>]*\bnumber=['"])[^'"]+(['"])/,`$1${++ordinal}$2`);if(index>0&&measureIndex===0&&!/<print\b/.test(measure))measure=measure.replace(/^(<measure\b[^>]*>)/,'$1<print new-system="yes"/>');return measure;})};
  });
  const first=parsed[0];
  return `${first.xml.slice(0,first.partOpeningEnd)}\n${parsed.flatMap(page=>page.measures).join('\n')}\n${first.xml.slice(first.partEnd)}`;
}
function musicXmlToScore(xml){
  const doc=new DOMParser().parseFromString(xml,'application/xml');
  if(doc.querySelector('parsererror'))throw new Error('Could not read this MusicXML file.');
  const warnings=[],parts=[...doc.querySelectorAll('part')];
  if(!parts.length)throw new Error('MusicXML contains no melody part.');
  const names=new Map([...doc.querySelectorAll('part-list score-part')].map(p=>[p.getAttribute('id'),p.querySelector('part-name')?.textContent?.trim()||'Unnamed part']));
  let part=parts[0],partName=names.get(part.getAttribute('id'))||'';
  if(parts.length>1){
    const orchestra=/piccolo|flute|oboe|clarinet|bassoon|sax|trumpet|cornet|flugelhorn|trombone|euphonium|baritone|tuba|horn|timpani|xylophone|marimba|glockenspiel|snare|drum|violin|viola|cello|bass|piano|organ|harp/i;
    const scored=parts.map(p=>{const name=names.get(p.getAttribute('id'))||'',points=orchestra.test(name)?2:0;return {p,name,points};}).sort((a,b)=>b.points-a.points);
    const chosen=scored[0];
    if(chosen.points>0){part=chosen.p;partName=chosen.name;if(chosen.p!==parts[0])warnings.push(`Imported “${partName}” from a file with ${parts.length} parts.`);}
    else warnings.push(`This file has ${parts.length} parts (${[...names.values()].join(', ')}). Imported the first part; for best results export a single-line instrument part.`);
  }
  // Chord members are still one instrument line (often an OMR false positive).
  // The importer retains the first note as a reviewable melody proposal.
  const isMonophonic=partCandidate=>{const voices=new Set(),staves=new Set();for(const note of partCandidate.querySelectorAll('measure note')){const voice=note.querySelector('voice')?.textContent?.trim(),staff=note.querySelector('staff')?.textContent?.trim();if(voice)voices.add(voice);if(staff)staves.add(staff);}return voices.size<=1&&staves.size<=1;};
  const candidates=parts.map(candidate=>({candidate,name:names.get(candidate.getAttribute('id'))||'',mono:isMonophonic(candidate)}));
  if(parts.length>1){const orchestra=/piccolo|flute|oboe|clarinet|bassoon|sax|trumpet|cornet|flugelhorn|trombone|euphonium|baritone|tuba|horn|timpani|xylophone|marimba|glockenspiel|snare|drum|violin|viola|cello|bass|piano|organ|harp/i;const selected=candidates.find(item=>item.mono&&orchestra.test(item.name))||candidates.find(item=>item.mono);if(selected){part=selected.candidate;partName=selected.name;if(part!==parts[0])warnings.push(`Imported ${partName} as the available single-line part from this score.`);}}
  if(!isMonophonic(part))throw new Error('The practice preview supports one voice on one staff.');
  let divisions=1,fifths=null,mode=null,clefSign=null,meterSig=null,keyWarned=false,clefWarned=false,meterWarned=false,measureNo=0,tiedNotes=0,filledGaps=0,omittedChordNotes=0,scorePosition=0,unrecognizedDynamics=0;
  const keyAlterationFor=step=>{
    if(!Number.isFinite(fifths))return 0;
    const order=fifths>0?'FCGDAEB':'BEADGCF',count=Math.min(7,Math.abs(fifths));
    return order.slice(0,count).includes(step)?(fifths>0?1:-1):0;
  };
  const measures=[...part.querySelectorAll('measure')];
  // MusicXML exporters may place a printed score title in the first measure's direction words.
  const firstWords=[...(measures[0]?.querySelectorAll('direction-type words')||[])].map(words=>words.textContent?.trim()||'').filter(Boolean);
  const title=(doc.querySelector('work-title')?.textContent?.trim()||firstWords.sort((a,b)=>b.length-a.length)[0]||'').replace(/\s+/g,' ').trim().slice(0,80)||'Imported instrument part';
  const jumpFound={},codaSigns=[],rawNotes=[],measureQuarters=[],measureNoteRanges=[],repeatMarkers=[],dynamics=[],systemBreaks=[];
  for(const measure of measures){
    measureNo++;
    const firstMeasureNote=rawNotes.length;
    // Keep the printed layout: a new system or page on the source starts a new line on screen.
    if(measureNo>1&&measure.querySelector('print[new-system="yes"],print[new-page="yes"]'))systemBreaks.push(measureNo);
    let currentQuarters=0;
    const leftRepeat=[...measure.querySelectorAll('barline')].some(barline=>(barline.getAttribute('location')==='left'||!barline.hasAttribute('location'))&&Boolean(barline.querySelector('repeat[direction="forward"]')));
    const rightRepeat=[...measure.querySelectorAll('barline')].some(barline=>(barline.getAttribute('location')==='right'||!barline.hasAttribute('location'))&&Boolean(barline.querySelector('repeat[direction="backward"]')));
    const endings=[...measure.querySelectorAll('ending')].map(endingElement=>({number:Number(endingElement.getAttribute('number')?.split(',')[0])||1,type:endingElement.getAttribute('type')==='start'?'start':'stop'}));
    repeatMarkers.push({number:measureNo,forward:leftRepeat,backward:rightRepeat,endings});
    const changedDivisions=Number(measure.querySelector('attributes divisions')?.textContent);if(changedDivisions>0)divisions=changedDivisions;
    const keyEl=measure.querySelector('attributes key');
    if(keyEl){const f=Number(keyEl.querySelector('fifths')?.textContent)||0,m=keyEl.querySelector('mode')?.textContent==='minor'?'minor':'major';if(fifths===null){fifths=f;mode=m;}else if((f!==fifths||m!==mode)&&!keyWarned){warnings.push(`The key changes in measure ${measureNo}; solfa currently uses the first key throughout.`);keyWarned=true;}}
    const clefEl=measure.querySelector('attributes clef');
    if(clefEl){const sign=clefEl.querySelector('sign')?.textContent;if(clefSign===null)clefSign=sign;else if(sign&&sign!==clefSign&&!clefWarned){warnings.push(`The clef changes in measure ${measureNo}; the staff shows the first clef throughout.`);clefWarned=true;}}
    const timeEl=measure.querySelector('attributes time');
    if(timeEl){const b=Number(timeEl.querySelector('beats')?.textContent)||4,bt=Number(timeEl.querySelector('beat-type')?.textContent)||4;if(meterSig===null)meterSig=`${b}/${bt}`;else if(`${b}/${bt}`!==meterSig&&!meterWarned){warnings.push(`The time signature changes in measure ${measureNo}; practice uses the first meter.`);meterWarned=true;}}
    // MusicXML uses <backup> to move to another voice or staff; confirm distinct voices/staves before rejecting.
    const children=[...measure.children];
    const measureVoices=new Set([...measure.querySelectorAll('note voice')].map(node=>node.textContent.trim()).filter(Boolean)),measureStaves=new Set([...measure.querySelectorAll('note staff')].map(node=>node.textContent.trim()).filter(Boolean));
    for(let i=0;i<children.length;i++){
      const element=children[i];
      if(element.nodeName==='direction'){
        const dynamicElement=element.querySelector('direction-type dynamics');
        let mark=dynamicElement?[...dynamicElement.children].map(child=>child.localName.toLowerCase()).find(name=>DYNAMIC_MARKS.includes(name)):null;
        if(!mark&&!dynamicElement){
          const soundDynamics=element.querySelector('sound[dynamics]')?.getAttribute('dynamics'),velocity=soundDynamics==null?NaN:Number(soundDynamics);
          if(Number.isFinite(velocity)&&velocity>=0&&velocity<=127){
            const levels={pppp:12,ppp:20,pp:32,p:48,mp:64,mf:80,f:96,ff:112,fff:120,ffff:127};
            mark=Object.entries(levels).reduce((best,[name,value])=>Math.abs(value-velocity)<Math.abs(levels[best]-velocity)?name:best,'mf');
          }
        }
        if(mark){
          const offset=Number(element.querySelector('offset')?.textContent)||0;
          dynamics.push({at:Math.max(0,scorePosition+currentQuarters+offset/divisions),mark});
        }else if(dynamicElement)unrecognizedDynamics++;
        continue;
      }
      if(element.nodeName==='forward'){
        if(children.slice(i+1).some(later=>later.nodeName==='note')){const gap=Number(element.querySelector('duration')?.textContent)||0;if(gap>0){rawNotes.push({pitch:'R',quarterUnits:gap/divisions,bar:measureNo});filledGaps++;currentQuarters+=gap/divisions;}}
        continue;
      }
      if(element.nodeName==='backup'){
        if((measureVoices.size>1||measureStaves.size>1)&&children.slice(i+1).some(later=>later.nodeName==='note'))throw new Error('This score has multiple voices; select a single-line instrument part.');
        continue;
      }
      if(element.nodeName!=='note')continue;
      const note=element;
      if(note.querySelector('chord')){omittedChordNotes++;continue;}
      if(note.querySelector('grace'))throw new Error('Grace notes need manual rhythm correction before practice.');
      const duration=Number(note.querySelector('duration')?.textContent)||divisions,quarterUnits=duration/divisions;
      let pitch='R';
      if(!note.querySelector('rest')){
        const step=note.querySelector('pitch step')?.textContent,alter=Number(note.querySelector('pitch alter')?.textContent)||0,octave=Number(note.querySelector('pitch octave')?.textContent);
        if(step&&Number.isFinite(octave)){if(Math.abs(alter)>1)throw new Error('This score contains a double accidental the simplified note editor cannot represent yet.');const explicitNatural=note.querySelector('accidental')?.textContent==='natural'||(!alter&&keyAlterationFor(step)!==0);const accidental=alter===1?'#':alter===-1?'b':explicitNatural?'n':'';pitch=`${step}${accidental}${octave}`;}
      }
      const tieStop=Boolean(note.querySelector('tie[type="stop"],notations tied[type="stop"]')),tieStart=Boolean(note.querySelector('tie[type="start"],notations tied[type="start"]'));
      const previous=rawNotes.at(-1);
      // Tied notes stay separate notes joined by a tie, as printed; playback holds them as one sound.
      if(tieStop&&previous&&previous.pitch===pitch&&pitch!=='R'){previous.tie=true;tiedNotes++;}
      rawNotes.push({pitch,quarterUnits,tieStart,bar:measureNo});currentQuarters+=quarterUnits;
    }
    // D.C./D.S., segno, Fine and coda: from <sound> playback attributes, the segno/coda symbols, or their printed words.
    for(const sound of measure.querySelectorAll('sound')){
      if(sound.getAttribute('dacapo')==='yes')jumpFound.dc=measureNo;
      if(sound.hasAttribute('dalsegno'))jumpFound.ds=measureNo;
      if(sound.hasAttribute('segno'))jumpFound.segno??=measureNo;
      if(sound.hasAttribute('fine'))jumpFound.fine=measureNo;
      if(sound.hasAttribute('tocoda'))jumpFound.toCoda=measureNo;
      if(sound.hasAttribute('coda'))jumpFound.coda=measureNo;
    }
    if(measure.querySelector('direction-type segno'))jumpFound.segno??=measureNo;
    if(measure.querySelector('direction-type coda'))codaSigns.push(measureNo);
    for(const node of measure.querySelectorAll('direction-type words')){
      const text=(node.textContent||'').replace(/\s+/g,' ').trim();
      if(/\bD\.\s?C\.|\bda capo\b/i.test(text))jumpFound.dc=measureNo;
      if(/\bD\.\s?S\.|\bdal segno\b/i.test(text))jumpFound.ds=measureNo;
      if(/\bal fine\b/i.test(text))jumpFound.alFine=true;
      if(/\bal coda\b/i.test(text))jumpFound.alCoda=true;
      if(/^fine\.?$/i.test(text))jumpFound.fine=measureNo;
      if(/\bto coda\b/i.test(text))jumpFound.toCoda=measureNo;
      else if(/^coda\.?$/i.test(text))jumpFound.coda=measureNo;
    }
    const multipleRestCount=Number(measure.querySelector('measure-style multiple-rest')?.textContent);
    if(Number.isInteger(multipleRestCount)&&multipleRestCount>0&&rawNotes.length===firstMeasureNote){
      const measureLength=meterSig?Number(meterSig.split('/')[0])*4/Number(meterSig.split('/')[1]):4;
      const expandedRests=multipleMeasureRests(multipleRestCount,measureLength);
      for(let index=0;index<expandedRests.length;index++){
        const rest=expandedRests[index],start=rawNotes.length;
        rawNotes.push({pitch:rest.pitch,quarterUnits:rest.beats,bar:measureNo+index});
        measureQuarters.push(rest.beats);measureNoteRanges.push({start,end:rawNotes.length});
        if(index>0)repeatMarkers.push({number:measureNo+index,forward:false,backward:false,endings:[]});
      }
      measureNo+=multipleRestCount-1;currentQuarters=multipleRestCount*measureLength;
      if(multipleRestCount>1)warnings.push(`A ${multipleRestCount}-measure rest was expanded in the practice preview.`);
    }else{
      if(Number.isInteger(multipleRestCount)&&multipleRestCount>0)warnings.push(`The multiple-measure rest in measure ${measureNo} overlaps other notation; check the practice preview against the complete MusicXML.`);
      measureQuarters.push(currentQuarters);measureNoteRanges.push({start:firstMeasureNote,end:rawNotes.length});
    }
    scorePosition+=currentQuarters;
  }
  const keys=['Cb','Gb','Db','Ab','Eb','Bb','F','C','G','D','A','E','B','F#','C#'];
  const tonic=keys[(fifths??0)+7]||'C',finalMode=mode||'major';
  const meter=['2/4','3/4','4/4','6/8'].includes(meterSig)?meterSig:'4/4';
  // Each note keeps the bar it was written in, so bar numbers match the original score (see normalizeBars in music.js).
  const notes=rawNotes.map(note=>({pitch:note.pitch,beats:durationToSupported(note.quarterUnits),bar:note.bar,...(note.tie?{tie:true}:{})}));
  if(!notes.length)throw new Error('No readable notes were found in MusicXML.');
  if(notes.some(note=>isTriplet(note.beats)))warnings.push('This score has triplets; check each triplet group against the score.');
  if(omittedChordNotes)warnings.push(`${omittedChordNotes} extra chord note${omittedChordNotes===1?' was':'s were'} omitted from the melody proposal. Check every measure against the original; chord notes may be real or an OMR reading error.`);
  if(filledGaps)warnings.push(filledGaps===1?'1 unreadable stretch was filled with a rest; check it against the score.':`${filledGaps} unreadable stretches were filled with rests; check them against the score.`);
  if(dynamics.length)warnings.push(`Detected ${dynamics.length} dynamic marking${dynamics.length===1?'':'s'} (${[...new Set(dynamics.map(item=>item.mark))].join(', ')}); check them against the score.`);
  if(unrecognizedDynamics)warnings.push(`${unrecognizedDynamics} dynamic marking${unrecognizedDynamics===1?' was':'s were'} not recognized and should be checked.`);
  const clef=clefSign==='G'?'treble':clefSign==='F'?'bass':clefSign==='C'?'alto':'unknown';
  const repeatSections=repeatSectionsFromMeasureMarkers(repeatMarkers);
  const expected=meterSig?Number(meterSig.split('/')[0])*4/Number(meterSig.split('/')[1]):null;
  // A pickup: the file marks the first bar implicit or numbers it 0, or the first bar is shorter than the time signature.
  const firstBar=measures[0],pickup=measureQuarters.length>1&&(firstBar?.getAttribute('implicit')==='yes'||firstBar?.getAttribute('number')==='0'||(expected!==null&&measureQuarters[0]>0&&measureQuarters[0]<expected-.02));
  const printed=n=>pickup?(n===1?'the pickup bar':`bar ${n-1}`):`bar ${n}`;
  if(pickup)warnings.push(`The first bar is a pickup (${Math.round(measureQuarters[0]*100)/100} crotchet${measureQuarters[0]===1?'':'s'}), so bar numbers start from the first full bar.`);
  for(const section of repeatSections)if(Number.isInteger(section.inferredStart))warnings.push(`The repeat that ends at ${printed(section.end)} has no readable start sign, so it repeats from ${printed(section.start)}. Check the score and drag its start handle if the repeat begins elsewhere.`);
  let jumps=null;
  const jumpAt=jumpFound.ds??jumpFound.dc;
  if(jumpAt){
    const toCoda=jumpFound.toCoda??(codaSigns.length>1?codaSigns[0]:null),coda=jumpFound.coda??(codaSigns.length>1?codaSigns[1]:codaSigns.find(bar=>bar>jumpAt)??null);
    const ending=jumpFound.alFine||(!jumpFound.alCoda&&jumpFound.fine)?'-fine':jumpFound.alCoda||(toCoda&&coda)?'-coda':'';
    jumps={type:(jumpFound.ds?'ds':'dc')+ending,at:jumpAt,segno:jumpFound.segno??null,fine:jumpFound.fine??null,toCoda,coda};
    warnings.push(`Read “${JUMP_TYPES[jumps.type]}” at the end of ${printed(jumpAt)}. Check where it jumps to before playing.`);
  }
  const offMeasure=expected===null?[]:measureQuarters.map((quarters,index)=>({quarters,index})).filter(({quarters,index})=>Math.abs(quarters-expected)>.02&&index>0&&index<measureQuarters.length-1);
  if(offMeasure.length)warnings.push(offMeasure.length===1?`${printed(offMeasure[0].index+1).replace(/^./,c=>c.toUpperCase())} doesn't add up to ${meterSig}; check its rhythm against the score.`:`${offMeasure.length} measures don't add up to ${meterSig} (for example, ${printed(offMeasure[0].index+1)}); check their rhythm against the score.`);
  const reviewNotes=[...new Set(offMeasure.flatMap(({index})=>{const range=measureNoteRanges[index];return Array.from({length:range.end-range.start},(_,offset)=>range.start+offset);}))];
  // The printed instrument name can appear in the part name or in OCR'd text anywhere on the page; a bass clef with no other evidence points at the concert-pitch trombone/tuba family.
  const searchText=`${partName} ${[...part.querySelectorAll('direction-type words')].map(words=>words.textContent||'').join(' ')}`.toLowerCase().replace(/♭/g,'b').replace(/♯/g,'#');
  const inferredInstrument=searchText.includes('piccolo')?'Piccolo':searchText.includes('alto flute')?'Alto flute in G':searchText.includes('flute')?'Flute':searchText.includes('english horn')?'English horn in F':searchText.includes('oboe')?'Oboe':searchText.includes('bass clarinet')?'Bass clarinet in B♭':searchText.includes('clarinet')?'Clarinet in B♭':searchText.includes('contrabassoon')?'Contrabassoon':searchText.includes('bassoon')?'Bassoon':searchText.includes('baritone sax')?'Baritone saxophone in E♭':searchText.includes('tenor sax')?'Tenor saxophone in B♭':searchText.includes('alto sax')?'Alto saxophone in E♭':searchText.includes('soprano sax')?'Soprano saxophone in B♭':searchText.includes('flugelhorn')?'Flugelhorn in B♭':searchText.includes('trumpet')||searchText.includes('cornet')?'Trumpet in B♭':searchText.includes('eb horn')||searchText.includes('e flat horn')?'Alto horn in E♭':searchText.includes('horn in f')||searchText.includes('french horn')?'French horn in F':searchText.includes('euphonium')||searchText.includes('baritone')?'Euphonium in B♭':searchText.includes('bass trombone')?'Bass trombone':searchText.includes('trombone')?'Tenor trombone':searchText.includes('bb tuba')?'BB♭ tuba':searchText.includes('eb tuba')||searchText.includes('e flat tuba')?'E♭ tuba':searchText.includes('tuba')?'C tuba':searchText.includes('timpani')?'Timpani':searchText.includes('xylophone')?'Xylophone':searchText.includes('marimba')?'Marimba':searchText.includes('glockenspiel')?'Glockenspiel':searchText.includes('violin')?'Violin':searchText.includes('viola')?'Viola':searchText.includes('cello')?'Cello':searchText.includes('double bass')?'Double bass':searchText.includes('piano')?'Piano':searchText.includes('organ')?'Organ':searchText.includes('harp')?'Harp':'unknown';
  const instrument=inferredInstrument!=='unknown'?inferredInstrument:clef==='bass'?'Trombone':'unknown';
  return {value:{title,tonic,mode:finalMode,meter,notes,dynamics,clef,instrument,systemBreaks,pickup,jumps},warnings,reviewNotes,repeatSections};
}
function durationToSupported(value){const allowed=[.25,.5,.75,1,1.5,2,3,4,6,8,...TRIPLET_BEATS],best=allowed.reduce((closest,n)=>Math.abs(n-value)<Math.abs(closest-value)?n:closest,1);if(Math.abs(best-value)>.02)throw new Error(`The score contains an unsupported ${Math.round(value*1000)/1000}-crotchet duration (only triplets are supported as tuplets) that needs manual rhythm correction.`);return best;}
$('confirm').onclick=()=>{reviewed=true;reviewFlags.clear();render();tell('Notes reviewed. You can now listen and practice.');};
// Get started: shown once, and again from Help. It ends with the one thing this device still needs.
// The pages sit side by side in a scroller, so a swipe follows the finger and Next glides to the same place.
const calm=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
let guideGlide=[],guideSettle=0;
const guidePages=()=>[...document.querySelectorAll('.guide-step:not([hidden])')];
function showGuideStep(index){
  guideStep=index;const last=index===guideSteps.length-1,id=guideSteps[index];
  [...$('guide-dots').children].forEach((dot,i)=>dot.classList.toggle('on',i===index));
  guidePages().forEach((page,i)=>{page.inert=i!==index;});
  $('guide-back').classList.toggle('away',!index);$('guide-back').inert=!index;
  $('guide-skip').textContent=id==='reader'?'Later':'Skip';$('guide-skip').classList.toggle('away',last&&id!=='reader');$('guide-skip').inert=last&&id!=='reader';
  const label=id==='reader'?`Download · ${modelsMb} MB`:last?'Start':'Next',text=$('guide-next').firstElementChild;
  if(text.textContent!==label){text.textContent=label;replay(text,'guide-label-in');}
}
// Jump to the new place, then slide the pages in from where they were. Moving them with a transform leaves the work
// to the graphics chip, so it stays smooth on a phone; a second tap carries on from the current position.
function glideToStep(index){
  const scroller=$('guide-steps'),pages=guidePages(),shift=new DOMMatrix(getComputedStyle(pages[0]).transform).m41,from=scroller.scrollLeft-shift,left=index*scroller.clientWidth;
  stopGlide();showGuideStep(index);scroller.style.scrollSnapType='none';scroller.scrollTo({left,behavior:'instant'});
  if(calm()){scroller.style.scrollSnapType='';settleGuide();return;}
  guideGlide=pages.map(page=>page.animate([{transform:`translateX(${left-from}px)`},{transform:'none'}],{duration:420,easing:'cubic-bezier(.22,.8,.24,1)'}));
  const mine=guideGlide;Promise.all(mine.map(animation=>animation.finished)).then(()=>{if(guideGlide===mine){stopGlide();settleGuide();}},()=>{});
}
function stopGlide(){const glide=guideGlide;guideGlide=[];for(const animation of glide)animation.cancel();$('guide-steps').style.scrollSnapType='';}
function settleGuide(){
  clearTimeout(guideSettle);
  guideSettle=setTimeout(()=>{if($('guide-dialog').open&&!guideGlide.length)guidePages()[guideStep]?.querySelector('h2').focus({preventScroll:true});},160);
}
$('guide-steps').addEventListener('scroll',()=>{
  const scroller=$('guide-steps'),index=Math.round(scroller.scrollLeft/scroller.clientWidth);
  if(!guideGlide.length&&index!==guideStep&&guideSteps[index])showGuideStep(index);
  settleGuide();
},{passive:true});
$('guide-steps').addEventListener('pointerdown',stopGlide,{passive:true});
// Dialogs leave as softly as they arrive.
async function closeSoftly(dialog){
  if(!dialog.open||dialog.leaving)return;dialog.leaving=true;
  if(!calm())try{dialog.animate([{opacity:1},{opacity:0}],{duration:180,fill:'forwards',pseudoElement:'::backdrop'});}catch{}
  try{if(!calm())await dialog.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateY(10px)'}],{duration:180,easing:'ease-in',fill:'forwards'}).finished;}catch{}
  dialog.close();dialog.leaving=false;dialog.getAnimations({subtree:true}).filter(animation=>animation.effect.target===dialog).forEach(animation=>animation.cancel());
}
function openGuide(){
  const inSafari=isWeb&&isIos&&navigator.standalone!==true;
  // A Home Screen app keeps its own files, so the download waits until it is opened from there.
  guideSteps=[...(inSafari?['install']:[]),'open','check','practice',...(!inSafari&&nativePipelineAvailable&&!nativeModelsReady&&!nativeModelDownload?['reader']:[])];
  $('help-dialog').close();$('guide-dialog').showModal();
  for(const page of document.querySelectorAll('.guide-step'))page.hidden=!guideSteps.includes(page.dataset.guide);
  $('guide-dots').replaceChildren(...guideSteps.map(()=>document.createElement('i')));$('guide-size').textContent=`${modelsMb} MB`;
  $('guide-steps').scrollTo({left:0,behavior:'instant'});showGuideStep(0);guidePages()[0].querySelector('h2').focus({preventScroll:true});
}
$('guide-next').onclick=async()=>{
  if($('guide-dialog').leaving)return;
  if(guideStep<guideSteps.length-1){glideToStep(guideStep+1);return;}
  const download=guideSteps[guideStep]==='reader';await closeSoftly($('guide-dialog'));
  if(download){$('download-homr-models').onclick();showReaderCard();}
};
$('guide-back').onclick=()=>{if(guideStep)glideToStep(guideStep-1);};
$('guide-skip').onclick=()=>closeSoftly($('guide-dialog'));
$('guide-dialog').addEventListener('close',()=>{guideStep=0;try{localStorage.setItem('solfa-guide','1');}catch{}});
$('open-guide').onclick=openGuide;
readerCheck.finally(()=>{
  let seen=true;try{seen=localStorage.getItem('solfa-guide')==='1';}catch{}
  if(seen||nativeModelDownload)return;
  const timer=setInterval(()=>{if($('splash'))return;clearInterval(timer);if(currentView==='score'&&scoreScreen==='open'&&!document.querySelector('dialog[open]'))openGuide();},200);
});
$('open-help').onclick=()=>{$('help-dialog').showModal();};
$('close-help').onclick=()=>closeSoftly($('help-dialog'));
$('help-done').onclick=()=>closeSoftly($('help-dialog'));
const openTerms=()=>{$('help-dialog').close();$('terms-dialog').showModal();$('terms-dialog').firstElementChild.scrollTop=0;};
$('open-terms').onclick=openTerms;$('open-terms-help').onclick=openTerms;
$('close-terms').onclick=$('terms-done').onclick=()=>closeSoftly($('terms-dialog'));
$('close-license').onclick=()=>{$('license-dialog').close();};
// Licence texts open inside the app: the Android and Windows shells have no separate tab to show them in.
for(const button of document.querySelectorAll('[data-license]'))button.onclick=async()=>{
  const {license,licenseName}=button.dataset,text=$('license-text');
  $('license-heading').textContent=licenseName;text.textContent='Loading…';text.dataset.license=license;$('license-dialog').showModal();
  let body;
  try{const response=await fetch(license);if(!response.ok)throw new Error();body=await response.text();}
  catch{body='This licence text could not be loaded. Close this and try again.';}
  if(text.dataset.license===license){text.textContent=body;$('license-dialog').firstElementChild.scrollTop=0;}
};
$('apply').onclick=()=>{const before=snapshot();try{const next=validateScore({title:'My instrument part',tonic:$('tonic').value,mode:$('mode').value,meter:$('meter').value,clef:'treble',instrument:'concert pitch',...score,notes:parseMelody($('notes-input').value)});score=next;remember(before);source='manual';selected=0;changed();tell('Edits applied. Check the melody, then confirm it for playback.');}catch(error){tell(error.message,true);}};
$('download-transcription').onclick=()=>{if(!sourceMusicXml)return;const base=(sourceMusicXmlFilename||score?.title||'solfa-studio-transcription').replace(/\.(musicxml|xml|pdf|jpe?g|png)$/i,'').replace(/[<>:"/\\|?*]+/g,'-').trim()||'solfa-studio-transcription';try{downloadMusicXml(sourceMusicXml,`${base}.musicxml`);tell('Complete MusicXML downloaded.');}catch(error){tell(error.message,true);}};
$('export').onclick=()=>{if(!score)return;const filename=`${score.title.replace(/[<>:"/\\|?*]+/g,'-').trim()||'solfa-part'}.musicxml`;try{downloadMusicXml(scoreToMusicXml(score,repeatSections),filename);tell('Practice melody MusicXML exported.');}catch(error){tell(error.message,true);}};
const printEscape=value=>String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
$('export-practice').onclick=()=>{
  if(!score)return;
  const instrumentId=$('instrument').value,instrument=INSTRUMENT_BY_ID.get(instrumentId)||INSTRUMENT_BY_ID.get('concert'),locations=measureInfo(score.notes,score.meter);
  const cards=score.notes.map((note,i)=>{
    const loc=locations[i],solfaName=note.pitch==='R'?'Rest':solfa(note.pitch,score.tonic,$('system').value);
    let reference='—';
    if(note.pitch==='R')reference='REST';
    else if(instrument.mechanism==='valved'||instrument.mechanism==='slide'){
      const finger=brassFingering(pitchMidi(note.pitch),instrument.fundamental||34);
      reference=instrument.mechanism==='slide'?`Slide ${finger.offset+1}`:(finger.label==='open'?'Open':'Valves '+finger.label);
    }else{
      const fingering=fingeringFor(instrument,pitchMidi(note.pitch));
      reference=fingering?fingering.instruction:`Concert ${scorePitchName(pitchMidi(note.pitch)+instrument.transposition)}`;
    }
    return `<article class="practice-card ${note.pitch==='R'?'rest':''}"><div class="practice-reference">${printEscape(reference)}</div><div class="practice-solfa">${printEscape(solfaName)}</div><div class="practice-duration">${printEscape(noteValueName(note.beats))}</div><div class="practice-location">m.${loc.measure} · beat ${loc.beat}</div></article>`;
  }).join('');
  const printWindow=window.open('','_blank');
  if(!printWindow){tell('Allow pop-ups to print the fingering sheet.',true);return;}
  printWindow.document.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${printEscape(score.title)} solfa practice sheet</title><style>
@page{size:auto;margin:12mm}body{font-family:Arial,sans-serif;color:#17212b;margin:0}h1{font-size:22px;margin:0 0 4px}.meta{margin:0 0 16px;color:#53616b;font-size:11px}.practice-sheet{display:grid;grid-template-columns:repeat(6,minmax(76px,1fr));gap:8px}.practice-card{break-inside:avoid;min-height:92px;border:1.5px solid #7e919c;border-radius:8px;padding:8px 5px;text-align:center;background:#fff}.practice-card.rest{border-style:dashed;background:#f5f7f8}.practice-reference{min-height:22px;font-size:16px;font-weight:800;color:#1d6b78}.rest .practice-reference{font-size:12px;color:#667680}.practice-solfa{margin-top:3px;font-size:24px;font-weight:800;line-height:1.1}.practice-duration{margin-top:5px;font-size:8px;line-height:1.2;color:#55656e}.practice-location{margin-top:5px;font-size:7px;color:#7b8991}.legend{margin:12px 0 8px;font-size:9px;color:#55656e}@media(max-width:700px){.practice-sheet{grid-template-columns:repeat(4,minmax(70px,1fr))}}@media print{.practice-card{border-width:1px}}
</style></head><body><h1>${printEscape(score.title)}</h1><p class="meta">${printEscape(instrument.name)} · ${printEscape(score.tonic)} ${printEscape(score.mode)} · ${printEscape(score.meter)} · ${printEscape($('system').value==='fixed'?'Fixed do':'Movable do')}</p><p class="legend">Top: fingering / slide position / pitch · Middle: solfa · Small text: duration · Rests show REST.</p><div class="practice-sheet">${cards}</div><script>window.addEventListener('load',()=>setTimeout(()=>window.print(),250));</script></body></html>`);
  printWindow.document.close();
  tell('Print dialog opened. The sheet is arranged with fingering above solfa and duration underneath.');
};
for(const id of ['tonic','mode','meter'])$(id).onchange=()=>{if(score){remember();score={...score,[id]:$(id).value};changed();}};
$('staff-clef').onchange=()=>{if(score){remember();score={...score,clef:$('staff-clef').value};changed();}};
$('system').onchange=()=>{render();};
// A new title does not touch the notes, so it keeps the review and does not interrupt playback.
$('score-title').onchange=()=>{const title=$('score-title').value.replace(/\s+/g,' ').trim().slice(0,80);if(!score||!title||title===score.title){$('score-title').value=score?.title||'';return;}score={...score,title};$('score-title').value=title;$('title').textContent=title;updateContinueCard();save();tell('Title changed.');};
$('score-title').onkeydown=e=>{if(e.key==='Enter')e.currentTarget.blur();};
$('note-edit-close').onclick=()=>{editorOpen=false;$('note-edit').hidden=true;};
$('note-edit-solfa').onclick=()=>{const opening=$('pitch-picker').hidden;$('pitch-picker').hidden=!opening;renderPitchPicker(opening);};
$('pitch-octaves').onclick=e=>{const button=e.target.closest('[data-octave]');if(!button)return;pitchOctave=Number(button.dataset.octave);renderPitchPicker();};
$('pitch-choices').onclick=e=>{const button=e.target.closest('[data-pitch]');if(!button)return;const pitch=button.dataset.pitch;$('pitch-picker').hidden=true;editNote(n=>{n[selected].pitch=pitch;});};
document.addEventListener('pointerdown',e=>{if(!editorOpen||!(e.target instanceof Element)||e.target.closest('#note-edit,.staff-note,.note-card'))return;editorOpen=false;$('note-edit').hidden=true;});
document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;if(editorOpen){if(!$('pitch-picker').hidden){$('pitch-picker').hidden=true;renderPitchPicker();}else{editorOpen=false;$('note-edit').hidden=true;}}else if(editMode&&!document.querySelector('dialog[open]'))setEditMode(false);else if($('note-panel').classList.contains('open'))closeNotePanel();});
$('note-up').onclick=()=>editNote(n=>{n[selected].pitch=stepPitch(n[selected].pitch,1);});
$('note-down').onclick=()=>editNote(n=>{n[selected].pitch=stepPitch(n[selected].pitch,-1);});
$('note-acc').onchange=e=>editNote(n=>{if(n[selected].pitch==='R')return;const m=/^([A-G])[#bn]?([0-8])$/.exec(n[selected].pitch);n[selected].pitch=`${m[1]}${e.target.value}${m[2]}`;});
$('note-duration').onchange=e=>editNote(n=>{n[selected].beats=Number(e.target.value);});
$('note-rest').onclick=()=>editNote(n=>{n[selected].pitch=n[selected].pitch==='R'?'C4':'R';});
$('note-insert').onclick=()=>editNote(n=>{const {tie,...current}=n[selected];n.splice(selected+1,0,current.pitch==='R'?{pitch:'C4',beats:current.beats}:current);});
$('note-tie').onclick=()=>editNote(n=>{if(n[selected].tie)delete n[selected].tie;else n[selected].tie=true;});
$('note-rest-insert').onclick=()=>editNote(n=>{n.splice(selected+1,0,{pitch:'R',beats:n[selected].beats});});
$('note-del').onclick=()=>editNote(n=>{n.splice(selected,1);});
let suppressStaffClick=false;
$('staff').onclick=e=>{
  if(suppressRepeatClick){suppressRepeatClick=false;return;}
  if(suppressStaffClick)return;
  const endpoint=e.target.closest('.repeat-handle');
  if(endpoint&&!editMode)return;
  if(endpoint){repeatPick={index:Number(endpoint.dataset.repeat),field:endpoint.dataset.endpoint};$('repeat-editor').open=true;syncRepeatEditor();tell(`Choose a measure number or note to set Repeat ${repeatPick.index+1} ${repeatPick.field.replace(/([A-Z])/g,' $1').toLowerCase()}.`);return;}
  const measure=e.target.closest('[data-measure]');
  if(repeatPick&&measure){chooseRepeatMeasure(Number(measure.dataset.measure));return;}
  const button=e.target.closest('[data-note]');if(button)selectNote(Number(button.dataset.note));
};
// Repeat handles: drag onto any part of a measure (not only onto a note); the measure under the pointer is highlighted.
let suppressRepeatClick=false;
function measureAtPoint(x,y){
  const boxes=[...$('staff').querySelectorAll('.measure-hit')].map(rect=>({rect,box:rect.getBoundingClientRect()}));
  const inside=boxes.find(({box})=>x>=box.left&&x<=box.right&&y>=box.top&&y<=box.bottom);
  if(inside)return inside.rect;
  const row=boxes.filter(({box})=>y>=box.top-24&&y<=box.bottom+24);
  if(!row.length)return null;
  return row.reduce((best,item)=>Math.abs((item.box.left+item.box.right)/2-x)<Math.abs((best.box.left+best.box.right)/2-x)?item:best).rect;
}
function markRepeatDrop(rect){for(const node of $('staff').querySelectorAll('.measure-hit.repeat-drop'))if(node!==rect)node.classList.remove('repeat-drop');rect?.classList.add('repeat-drop');}
$('staff').addEventListener('pointermove',e=>{
  if(!repeatDrag||e.pointerId!==repeatDrag.pointerId)return;
  if(!repeatDrag.moved&&Math.hypot(e.clientX-repeatDrag.x,e.clientY-repeatDrag.y)<6)return;
  repeatDrag.moved=true;markRepeatDrop(measureAtPoint(e.clientX,e.clientY));
});
$('staff').addEventListener('pointerdown',e=>{
  const repeatHandle=e.target instanceof Element?e.target.closest('.repeat-handle'):null;
  if(repeatHandle&&score&&e.button===0&&editMode){
    repeatDrag={pointerId:e.pointerId,handle:repeatHandle,index:Number(repeatHandle.dataset.repeat),field:repeatHandle.dataset.endpoint,x:e.clientX,y:e.clientY,moved:false};e.preventDefault();
    try{repeatHandle.setPointerCapture(e.pointerId);}catch{}
    repeatHandle.style.cursor='grabbing';
    return;
  }
  const target=e.target instanceof Element?e.target.closest('.staff-note'):null;
  if(!target||!score||e.button!==0||!editMode)return;
  const svg=target.ownerSVGElement,point=svg.createSVGPoint();point.x=e.clientX;point.y=e.clientY;
  const y=point.matrixTransform(svg.getScreenCTM().inverse()).y;
  noteDrag={pointerId:e.pointerId,target,svg,index:Number(target.dataset.note),startY:y,y,dragging:false};
  try{target.setPointerCapture(e.pointerId);}catch{}
});
$('staff').addEventListener('pointermove',e=>{
  if(!noteDrag||e.pointerId!==noteDrag.pointerId)return;
  const point=noteDrag.svg.createSVGPoint();point.x=e.clientX;point.y=e.clientY;
  const y=point.matrixTransform(noteDrag.svg.getScreenCTM().inverse()).y;noteDrag.y=y;
  if(Math.abs(y-noteDrag.startY)>6){noteDrag.dragging=true;noteDrag.target.style.opacity='.55';noteDrag.target.setAttribute('transform',`translate(0 ${y-noteDrag.startY})`);}
});
const finishNoteDrag=(cancel,event)=>{
  if(!noteDrag)return;const drag=noteDrag;noteDrag=null;drag.target.style.opacity='';drag.target.removeAttribute('transform');
  if(cancel||!drag.dragging)return;
  selected=drag.index;editorOpen=true;
  if(event){const point=drag.svg.createSVGPoint();point.x=event.clientX;point.y=event.clientY;drag.y=point.matrixTransform(drag.svg.getScreenCTM().inverse()).y;}
  const original=score.notes[drag.index].pitch;
  if(original!=='R'){
    // Use the distance moved, not where the pointer is: the note may have been grabbed by its stem.
    const pitch=dragPitch(original,(drag.startY-drag.y)/5,score.clef);
    if(pitch===original){render();return;}
    editNote(notes=>{notes[drag.index].pitch=pitch;});return;
  }
  // A rest has no pitch to move from, so it becomes the line or space it is dropped on.
  const clef=score.clef==='bass'?18:score.clef==='alto'?24:30,rowHeight=140,row=Math.max(0,Math.floor(drag.startY/rowHeight));
  const bottom=row*rowHeight+74,y=Math.max(row*rowHeight+14,Math.min(row*rowHeight+110,drag.y));
  const step=Math.round((bottom-y)/5),diatonic=clef+step,letters='CDEFGAB',letter=letters[((diatonic%7)+7)%7],octave=Math.floor(diatonic/7);
  const pitch=`${letter}${octave}`;
  editNote(notes=>{notes[drag.index].pitch=pitch;});
};
$('staff').addEventListener('pointerup',e=>{
  if(repeatDrag&&e.pointerId===repeatDrag.pointerId){
    const drag=repeatDrag;repeatDrag=null;drag.handle.style.cursor='';markRepeatDrop(null);
    if(!drag.moved)return; // a tap falls through to the click handler, which starts "pick on score"
    suppressRepeatClick=true;setTimeout(()=>{suppressRepeatClick=false;},0);
    const hit=measureAtPoint(e.clientX,e.clientY);
    if(!hit){tell('Drop the repeat handle on a measure of the staff.');return;}
    {
      const section=repeatSections[drag.index];
      if(section){remember();section[drag.field]=Number(hit.dataset.measure);normalizeRepeatSection(section,drag.field,scoreMeasures());repeatPick=null;syncRepeatEditor();render();tell(`Repeat endpoint moved to measure ${hit.dataset.measure}.`);}
    }
    return;
  }
  finishNoteDrag(false,e);
});
$('staff').addEventListener('pointercancel',e=>{
  if(repeatDrag&&e.pointerId===repeatDrag.pointerId){repeatDrag.handle.style.cursor='';repeatDrag=null;markRepeatDrop(null);return;}
  finishNoteDrag(true,e);
});
$('staff').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){const endpoint=e.target.closest('.repeat-handle');if(endpoint){e.preventDefault();endpoint.dispatchEvent(new MouseEvent('click',{bubbles:true}));return;}const measure=e.target.closest('[data-measure]');if(measure&&repeatPick){e.preventDefault();chooseRepeatMeasure(Number(measure.dataset.measure));return;}const button=e.target.closest('[data-note]');if(button){e.preventDefault();selectNote(Number(button.dataset.note));}}};
$('staff-wrap').onscroll=positionNoteEditor;window.addEventListener('resize',positionNoteEditor);window.addEventListener('scroll',positionNoteEditor,true);
$('brass-staff').onclick=async e=>{const button=e.target.closest('[data-midi]');if(!button)return;await readyAudio();tone(Number(button.dataset.midi),audio.currentTime,.75);};
$('instrument').onchange=()=>{if(score)render();};
$('play').onclick=play;$('stop').onclick=stop;
$('edit-toggle').onclick=()=>setEditMode(!editMode);
$('edit-done').onclick=()=>setEditMode(false);
$('undo').onclick=undo;
$('note-panel-close').onclick=closeNotePanel;
$('solfa-toggle').setAttribute('aria-pressed',String(showSolfa));
$('solfa-toggle').onclick=()=>{showSolfa=!showSolfa;$('solfa-toggle').setAttribute('aria-pressed',String(showSolfa));try{localStorage.setItem('solfa-labels',showSolfa?'on':'off');}catch{}drawStaff();};
// The note sheet and floating zoom buttons sit just above the play bar, and the side panel just below the toolbar.
if('ResizeObserver' in window){
  const root=document.documentElement.style;
  new ResizeObserver(()=>root.setProperty('--dock-height',`${$('score-dock').offsetHeight}px`)).observe($('score-dock'));
  new ResizeObserver(()=>root.setProperty('--toolbar-height',`${$('screen-view').querySelector('.view-toolbar').offsetHeight}px`)).observe($('screen-view').querySelector('.view-toolbar'));
}
$('zoom-in').onclick=()=>stepZoom(1);$('zoom-out').onclick=()=>stepZoom(-1);$('zoom-fit').onclick=()=>setZoom(1);
// Pinch to zoom on touch screens. The browser still pans with one finger; two fingers zoom the staff, not the page.
{
  const wrap=$('staff-wrap');let pinch=null,frame=0,pending=null;
  const distance=touches=>Math.hypot(touches[0].clientX-touches[1].clientX,touches[0].clientY-touches[1].clientY);
  const middle=touches=>({x:(touches[0].clientX+touches[1].clientX)/2,y:(touches[0].clientY+touches[1].clientY)/2});
  wrap.addEventListener('touchstart',e=>{if(e.touches.length===2){pinch={start:distance(e.touches),zoom};noteDrag=null;}},{passive:true});
  wrap.addEventListener('touchmove',e=>{
    if(!pinch||e.touches.length!==2)return;
    if(e.cancelable)e.preventDefault();
    pending={value:pinch.zoom*distance(e.touches)/pinch.start,focus:middle(e.touches)};
    if(!frame)frame=requestAnimationFrame(()=>{frame=0;if(pending)setZoom(pending.value,pending.focus);pending=null;});
  },{passive:false});
  const endPinch=e=>{if(pinch&&e.touches.length<2){pinch=null;suppressStaffClick=true;setTimeout(()=>{suppressStaffClick=false;},250);}};
  wrap.addEventListener('touchend',endPinch);wrap.addEventListener('touchcancel',endPinch);
  // Ctrl + scroll wheel (and trackpad pinch, which browsers report the same way) zooms on desktop.
  wrap.addEventListener('wheel',e=>{if(!e.ctrlKey||!score)return;e.preventDefault();setZoom(zoom*Math.exp(-e.deltaY*.0025),{x:e.clientX,y:e.clientY});},{passive:false});
  // With a mouse, drag a zoomed staff to move around it (only while viewing, so a drag never moves a note).
  let pan=null;
  wrap.addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse'||e.button!==0||editMode||zoom<=1.001)return;pan={x:e.clientX,y:e.clientY,left:wrap.scrollLeft,moved:false,id:e.pointerId};});
  wrap.addEventListener('pointermove',e=>{if(!pan||e.pointerId!==pan.id)return;const dx=e.clientX-pan.x,dy=e.clientY-pan.y;if(!pan.moved&&Math.hypot(dx,dy)<5)return;if(!pan.moved){pan.moved=true;wrap.classList.add('panning');try{wrap.setPointerCapture(e.pointerId);}catch{}}wrap.scrollLeft=pan.left-dx;window.scrollBy(0,-(e.movementY||0));});
  const endPan=e=>{if(!pan||e.pointerId!==pan.id)return;if(pan.moved){suppressStaffClick=true;setTimeout(()=>{suppressStaffClick=false;},0);}wrap.classList.remove('panning');pan=null;};
  wrap.addEventListener('pointerup',endPan);wrap.addEventListener('pointercancel',endPan);
}
// Keyboard: Space plays or stops, + and − zoom, 0 shows the whole page, E toggles editing, Ctrl/⌘+Z undoes.
document.addEventListener('keydown',e=>{
  if(currentView!=='score'||scoreScreen!=='view'||!score||document.querySelector('dialog[open]'))return;
  if(e.target instanceof Element&&e.target.closest('input,select,textarea,[contenteditable="true"]'))return;
  if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key.toLowerCase()==='z'){if(editMode&&undoStack.length){e.preventDefault();undo();}return;}
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  if(e.key===' '&&!(e.target instanceof Element&&e.target.closest('button,a,summary,[role="button"]'))){e.preventDefault();playing?stop():play();}
  else if(e.key==='+'||e.key==='='){e.preventDefault();stepZoom(1);}
  else if(e.key==='-'||e.key==='_'){e.preventDefault();stepZoom(-1);}
  else if(e.key==='0'){e.preventDefault();setZoom(1);}
  else if(e.key.toLowerCase()==='e'){e.preventDefault();setEditMode(!editMode);}
});
$('add-repeat').onclick=()=>{remember();const count=scoreMeasures(),usedThrough=repeatSections.length?Math.max(...repeatSections.map(section=>section.hasEndings?section.secondEnd:section.end)):0,start=Math.min(count,usedThrough+1);repeatSections.push({start,end:start,hasEndings:false,firstStart:null,firstEnd:null,secondStart:null,secondEnd:null});$('notation-review').open=true;$('repeat-editor').open=true;render();};
$('add-dynamic').onclick=()=>{if(!score)return;const measure=Number($('dynamic-measure').value),offset=Number($('dynamic-position').value),measureLength=Number(score.meter.split('/')[0])*4/Number(score.meter.split('/')[1]),at=(measureStarts(score.notes,score.meter)[measure-1]??(measure-1)*measureLength)+offset,mark=$('dynamic-mark').value;const before=snapshot();try{score=validateScore({...score,dynamics:[...score.dynamics.filter(event=>Math.abs(event.at-at)>1e-8),{at,mark}]});remember(before);changed();$('notation-review').open=true;$('dynamics-editor').open=true;tell(`${mark} added at measure ${measure}. Check its position on the score.`);}catch(error){tell(error.message,true);}};
$('dynamics-list').onclick=e=>{const button=e.target.closest('.remove-dynamic');if(!button)return;const index=Number(button.dataset.dynamic);remember();score=validateScore({...score,dynamics:score.dynamics.filter((_,eventIndex)=>eventIndex!==index)});changed();$('dynamics-editor').open=true;};
$('repeat-list').onchange=e=>{const card=e.target.closest('[data-repeat]');if(!card)return;remember();const index=Number(card.dataset.repeat),section=repeatSections[index],field=e.target.dataset.field;if(field==='hasEndings'){section.hasEndings=e.target.checked;if(section.hasEndings){section.firstStart=section.firstEnd=section.end+1;section.secondStart=section.secondEnd=section.end+2;if(section.secondEnd>scoreMeasures()){section.hasEndings=false;tell('There are not enough measures after this repeat for first and second endings.',true);}}normalizeRepeatSection(section,'end',scoreMeasures());}else if(field){section[field]=Number(e.target.value);normalizeRepeatSection(section,field,scoreMeasures());}render();};
$('repeat-list').onclick=e=>{const pick=e.target.closest('.pick-repeat-endpoint');if(pick){const card=pick.closest('[data-repeat]');repeatPick={index:Number(card.dataset.repeat),field:pick.dataset.field};$('repeat-editor').open=true;syncRepeatEditor();tell(`Choose a measure number or note to set Repeat ${repeatPick.index+1} ${pick.dataset.field.replace(/([A-Z])/g,' $1').toLowerCase()}.`);return;}const button=e.target.closest('.remove-repeat');if(!button)return;remember();const card=button.closest('[data-repeat]'),removed=Number(card.dataset.repeat);repeatSections.splice(removed,1);if(repeatPick){if(repeatPick.index===removed)repeatPick=null;else if(repeatPick.index>removed)repeatPick.index--;}render();};
$('tempo').oninput=()=>{$('tempo-value').value=$('tempo').value;save();
  if(!playing)return;
  clearTimeout(retimeTimer);
  retimeTimer=setTimeout(()=>{if(playing&&audio){stopVoices();scheduleFrom(Math.max(0,playbackCursor));}},150);
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});window.addEventListener('pagehide',()=>{stop();if(imageUrl)URL.revokeObjectURL(imageUrl);audio?.close();});
restore();
render();
// Fingering trainer: pick a brass instrument and a written key, then step through the scale with its fingerings.
const TRAINER_STORE_KEY='solfa-trainer-v1';
const TRAINER_INSTRUMENTS=INSTRUMENTS.filter(item=>(['valved','slide'].includes(item.mechanism)&&Number.isFinite(item.fundamental))||item.mechanism==='sax'||woodwindChart(item));
const TRAINER_NAMES={'trumpet-bb':'Trumpet','cornet-bb':'Cornet','flugelhorn-bb':'Flugelhorn','alto-horn-eb':'Tenor horn','french-horn-f':'Horn in F','baritone-treble':'Baritone (treble)','euphonium-treble':'Euphonium (treble)','euphonium-bass':'Euphonium (bass)','tenor-trombone':'Trombone (bass)','tenor-trombone-treble':'Trombone (treble)','bass-trombone':'Bass trombone','tuba-eb-treble':'E♭ bass (treble)','tuba-bb-treble':'B♭ bass (treble)','tuba-eb':'E♭ tuba (bass)','tuba-bb':'BB♭ tuba (bass)','tuba-c':'C tuba (bass)',piccolo:'Piccolo',flute:'Flute','alto-flute':'Alto flute','clarinet-bb':'B♭ clarinet','clarinet-a':'A clarinet','bass-clarinet-bb':'Bass clarinet','soprano-sax-bb':'Soprano sax','alto-sax-eb':'Alto sax','tenor-sax-bb':'Tenor sax','baritone-sax-eb':'Baritone sax'};
const CONCERT_NAMES={major:['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'],minor:['C','C#','D','Eb','E','F','F#','G','G#','A','Bb','B']};
function concertTonic(){return CONCERT_NAMES[trainer.mode][((pitchMidi(trainer.tonic+'4')+trainerInstrument().transposition)%12+12)%12];}
// Concert pitches follow the concert key's accidentals, so a B♭ trumpet's written C reads B♭, not A♯.
function concertPitch(writtenPitch){
  const midi=pitchMidi(writtenPitch)+trainerInstrument().transposition,key=concertTonic();
  const flats=key.includes('b')||key==='F'||(trainer.mode==='minor'&&['D','G','C'].includes(key));
  return (flats?CONCERT_NAMES.major:['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'])[(midi%12+12)%12]+(Math.floor(midi/12)-1);
}
const trainer={instrument:'trumpet-bb',tonic:'C',mode:'major',span:1,octave:null,index:0,pitches:[],playing:false,timers:[]};
try{const saved=JSON.parse(localStorage.getItem(TRAINER_STORE_KEY)||'null');if(saved&&typeof saved==='object'){
  if(TRAINER_INSTRUMENTS.some(item=>item.id===saved.instrument))trainer.instrument=saved.instrument;
  if(TONICS.includes(saved.tonic))trainer.tonic=saved.tonic;
  if(['major','minor'].includes(saved.mode))trainer.mode=saved.mode;
  if([1,2].includes(saved.span))trainer.span=saved.span;
  if(Number.isInteger(saved.octave))trainer.octave=saved.octave;
}else if(TRAINER_INSTRUMENTS.some(item=>item.id===$('instrument').value))trainer.instrument=$('instrument').value;}catch{}
function saveTrainer(){try{localStorage.setItem(TRAINER_STORE_KEY,JSON.stringify({instrument:trainer.instrument,tonic:trainer.tonic,mode:trainer.mode,span:trainer.span,octave:trainer.octave}));}catch{}}
function trainerInstrument(){return INSTRUMENT_BY_ID.get(trainer.instrument);}
// One fingering shape for every charted instrument: brass valves, trombone slide and saxophone keys.
// Returns null when the instrument has no chart (flute, clarinet, oboe, bassoon) or the note is out of range.
function fingeringFor(instrument,writtenMidi){
  const woodwind=woodwindChart(instrument);
  if(woodwind){
    const chart=woodwind==='flute'?fluteFingering(writtenMidi,{piccolo:instrument.id==='piccolo'}):clarinetFingering(writtenMidi);
    if(!chart)return null;
    const lead=woodwind==='flute'?(chart.thumb?'T':''):`${chart.thumb?'T':''}${chart.register?'R':''}`;
    const short=`${lead}${chart.left.join('')||'–'}|${chart.right.join('')||'–'}${chart.extras.length?' +':''}`;
    return {kind:woodwind,chart,short,instruction:chart.label,detail:woodwind==='flute'?'Flute chart · written pitch':'Clarinet chart · written pitch'};
  }
  if(instrument.mechanism==='sax'){
    const chart=saxFingering(writtenMidi);
    if(!chart)return null;
    const short=`${chart.left.join('')||'–'}|${chart.right.join('')||'–'}${chart.octave?' 8ve':''}${chart.extras.length?' +':''}`;
    return {kind:'sax',chart,short,instruction:chart.label,detail:'Saxophone chart · written pitch'};
  }
  if(!['valved','slide'].includes(instrument.mechanism)||!Number.isFinite(instrument.fundamental))return null;
  const play=brassFingering(writtenMidi,instrument.fundamental);
  if(instrument.mechanism==='slide')return {...play,kind:'slide',short:`Pos ${play.offset+1}`,position:play.offset+1,instruction:`Slide position ${play.offset+1}`,detail:`Harmonic partial ${play.partial}`};
  const valves=play.label.split('+').filter(value=>value!=='open');
  return {...play,kind:'valves',short:play.label,valves,instruction:play.label==='open'?'Open: no valves':`Valve${valves.length===1?'':'s'} ${valves.join(' + ')}`,detail:`Harmonic partial ${play.partial}`};
}
function trainerFingering(pitch){return fingeringFor(trainerInstrument(),pitchMidi(pitch));}
function chipButtons(field,options,current){
  return options.map(option=>`<button type="button" class="chip" role="radio" data-trainer="${field}" data-value="${esc(option.value)}" aria-checked="${String(option.value)===String(current)}"${option.disabled?` disabled title="${esc(option.title||'Not available')}"`:''}>${esc(option.label)}</button>`).join('');
}
function trainerMechanism(fingering,instrument=trainerInstrument()){
  if(fingering.kind==='flute'||fingering.kind==='clarinet'){
    const {chart}=fingering,key=(on,label,title)=>`<i class="sax-key ${on?'pressed':''}" title="${title}">${label}</i>`;
    const back=fingering.kind==='flute'?key(Boolean(chart.thumb),chart.thumb==='Bb'?'B♭':'T','Thumb key'):key(chart.thumb,'T','Thumb hole')+key(chart.register,'Reg','Register key');
    return `<div class="sax-keys woodwind-keys" role="img" aria-label="${esc(fingering.instruction)}"><span>${back}</span><span>${[1,2,3].map(n=>key(chart.left.includes(n),n,'Left '+n)).join('')}</span><span>${[1,2,3].map(n=>key(chart.right.includes(n),n,'Right '+n)).join('')}</span></div>${chart.extras.length?`<small class="woodwind-extras">${chart.extras.map(esc).join(' · ')}</small>`:''}`;
  }
  if(fingering.kind==='sax'){
    const key=(on,label)=>`<i class="sax-key ${on?'pressed':''}" title="${label}">${label.replace(/^[LR]/,'')}</i>`;
    return `<div class="sax-keys" role="img" aria-label="${esc(fingering.instruction)}"><i class="sax-octave ${fingering.chart.octave?'pressed':''}" title="Octave key">8ve</i><span>${[1,2,3].map(n=>key(fingering.chart.left.includes(n),'L'+n)).join('')}</span><span>${[1,2,3].map(n=>key(fingering.chart.right.includes(n),'R'+n)).join('')}</span></div>`;
  }
  if(instrument.mechanism==='slide')return `<div class="slide" role="img" aria-label="Slide position ${fingering.position} of 7">${[1,2,3,4,5,6,7].map(n=>`<i class="slide-stop ${fingering.position===n?'on':''}">${n}</i>`).join('')}</div>`;
  return `<div class="valves" role="img" aria-label="${[1,2,3].map(n=>`valve ${n} ${fingering.valves.includes(String(n))?'pressed':'open'}`).join(', ')}">${[1,2,3].map(n=>`<i class="valve-dot ${fingering.valves.includes(String(n))?'pressed':''}">${n}</i>`).join('')}</div>`;
}
function renderTrainerDetail(){
  const pitch=trainer.pitches[trainer.index];
  if(!pitch){$('trainer-detail').innerHTML='';return;}
  const instrument=trainerInstrument(),fingering=trainerFingering(pitch),concert=concertPitch(pitch);
  $('trainer-detail').innerHTML=`<div class="trainer-detail-note"><span class="trainer-detail-solfa">${esc(solfa(pitch,trainer.tonic,'movable'))}</span><strong>${esc(prettyPitch(pitch))}</strong><small>${instrument.transposition?`sounds ${esc(prettyPitch(concert))}`:'concert pitch'}</small></div><div class="trainer-detail-mech">${trainerMechanism(fingering)}<p><b>${esc(fingering.instruction)}</b><span>${esc(fingering.detail)}</span></p></div><button type="button" class="secondary trainer-hear" data-trainer-hear>Hear ${esc(prettyPitch(concert))}</button>`;
}
function renderTrainer(){
  const instrument=trainerInstrument();
  $('trainer-instruments').innerHTML=chipButtons('instrument',TRAINER_INSTRUMENTS.map(item=>({value:item.id,label:TRAINER_NAMES[item.id]||item.name})),trainer.instrument);
  $('trainer-keys').innerHTML=chipButtons('tonic',TONICS.map(tonic=>{const playable=scaleStartOctaves(instrument,tonic,trainer.mode,1).length>0;return {value:tonic,label:prettyKey(tonic),disabled:!playable,title:`${prettyKey(tonic)} ${trainer.mode} needs double accidentals or falls outside the range`};}),trainer.tonic);
  $('trainer-modes').innerHTML=chipButtons('mode',[{value:'major',label:'Major'},{value:'minor',label:'Natural minor'}],trainer.mode);
  const twoOctaves=scaleStartOctaves(instrument,trainer.tonic,trainer.mode,2);
  if(trainer.span===2&&!twoOctaves.length)trainer.span=1;
  $('trainer-spans').innerHTML=chipButtons('span',[{value:1,label:'1 octave'},{value:2,label:'2 octaves',disabled:!twoOctaves.length,title:'Two octaves of this key do not fit the range'}],trainer.span);
  const octaves=scaleStartOctaves(instrument,trainer.tonic,trainer.mode,trainer.span);
  if(!octaves.includes(trainer.octave))trainer.octave=octaves[0]??null;
  $('trainer-octaves').innerHTML=octaves.length?chipButtons('octave',octaves.map(octave=>({value:octave,label:`From ${prettyPitch(trainer.tonic+octave)}`})),trainer.octave):'';
  $('trainer-octaves').closest('.trainer-field').hidden=octaves.length<2;
  $('trainer-scale-title').textContent=`${prettyKey(trainer.tonic)} ${trainer.mode==='major'?'major':'natural minor'} · ${TRAINER_NAMES[instrument.id]||instrument.name}`;
  $('trainer-concert').textContent=instrument.transposition?`Written key. Sounds in concert ${prettyKey(concertTonic())} ${trainer.mode}.`:'Concert pitch.';
  trainer.pitches=trainer.octave===null?[]:scalePitches(trainer.tonic,trainer.mode,trainer.octave,trainer.span);
  trainer.index=Math.min(trainer.index,Math.max(0,trainer.pitches.length-1));
  const empty=!trainer.pitches.length;
  $('trainer-message').hidden=!empty;
  $('trainer-message').textContent=empty?`${prettyKey(trainer.tonic)} ${trainer.mode} cannot be shown on this instrument: it needs double accidentals or falls outside the range. Try its enharmonic key.`:'';
  $('trainer-staff-wrap').hidden=empty;$('trainer-play').disabled=empty;$('trainer-prev').disabled=empty;$('trainer-next').disabled=empty;
  $('trainer-notes').innerHTML=trainer.pitches.map((pitch,index)=>`<button type="button" class="trainer-note" role="option" data-trainer-note="${index}" aria-selected="${index===trainer.index}"><span>${esc(solfa(pitch,trainer.tonic,'movable'))}</span><strong>${esc(prettyPitch(pitch))}</strong><small>${esc(trainerFingering(pitch).short)}</small></button>`).join('');
  const chartName=woodwindChart(instrument);
  $('trainer-footnote').textContent=chartName?`Standard ${chartName} fingerings by written pitch (basic chart of The Woodwind Fingering Guide). Alternate and trill fingerings are not shown. Use ← and → to step through the scale.`:instrument.mechanism==='sax'?'Standard saxophone fingerings by written pitch: the same chart for soprano, alto, tenor and baritone. Alternate fingerings are not shown. Use ← and → to step through the scale.':'Standard fingerings from the harmonic series. Alternate fingerings, trigger valves and 4th valves are not shown. Use ← and → to step through the scale.';
  renderTrainerStaff();renderTrainerDetail();saveTrainer();
}
function renderTrainerStaff(){
  if(!trainer.pitches.length){$('trainer-staff').innerHTML='';return;}
  const midis=trainer.pitches.map(pitchMidi),middle=(midis[0]+midis.at(-1))/2;
  const clef=trainerInstrument().clef||(middle<57?'bass':'treble');
  // 8 notes fill two 4/4 bars; 15 notes end on a minim so four bars stay complete.
  const notes=trainer.pitches.map((pitch,index)=>({pitch,beats:index===trainer.pitches.length-1&&trainer.pitches.length>8?2:1}));
  $('trainer-staff').innerHTML=engrave(validateScore({title:'Scale',tonic:trainer.tonic,mode:trainer.mode,meter:'4/4',clef,notes}),{selected:trainer.index});
}
function selectTrainerNote(index,{sound=true}={}){
  if(!trainer.pitches.length)return;
  trainer.index=Math.max(0,Math.min(trainer.pitches.length-1,index));
  for(const button of $('trainer-notes').querySelectorAll('[data-trainer-note]'))button.setAttribute('aria-selected',String(Number(button.dataset.trainerNote)===trainer.index));
  $('trainer-notes').querySelector(`[data-trainer-note="${trainer.index}"]`)?.scrollIntoView({block:'nearest',inline:'nearest'});
  renderTrainerStaff();renderTrainerDetail();
  if(sound)playTrainerPitch(trainer.pitches[trainer.index]);
}
async function playTrainerPitch(pitch,duration=.8){
  if(trainer.playing)stopTrainer();
  try{await readyAudio();tone(pitchMidi(pitch)+trainerInstrument().transposition,audio.currentTime,duration);}catch{}
}
function stopTrainer(){
  for(const timer of trainer.timers)clearTimeout(timer);
  trainer.timers=[];
  if(trainer.playing)stopVoices();
  trainer.playing=false;$('trainer-play').textContent='Play scale';
}
async function playTrainerScale(){
  if(trainer.playing){stopTrainer();return;}
  if(!trainer.pitches.length)return;
  if(playing)stop();
  // Mark as playing before the audio context resumes so a second tap stops instead of starting another run.
  trainer.playing=true;$('trainer-play').textContent='Stop';
  await readyAudio();
  if(!trainer.playing)return;
  const beat=60/Number($('trainer-tempo').value),order=[...trainer.pitches.keys(),...[...trainer.pitches.keys()].reverse().slice(1)];
  const start=audio.currentTime+.08,transposition=trainerInstrument().transposition;
  order.forEach((index,step)=>{
    const last=step===order.length-1;
    tone(pitchMidi(trainer.pitches[index])+transposition,start+step*beat,(last?2:1)*beat*.92);
    trainer.timers.push(setTimeout(()=>selectTrainerNote(index,{sound:false}),(start-audio.currentTime+step*beat)*1000));
  });
  trainer.timers.push(setTimeout(()=>{trainer.playing=false;trainer.timers=[];$('trainer-play').textContent='Play scale';},(start-audio.currentTime+(order.length+1)*beat)*1000));
}
$('trainer').addEventListener('click',e=>{
  const chip=e.target.closest('[data-trainer]');
  if(chip&&!chip.disabled){
    const field=chip.dataset.trainer,value=chip.dataset.value;
    stopTrainer();
    trainer[field]=['span','octave'].includes(field)?Number(value):value;
    if(field!=='octave')trainer.index=0;
    renderTrainer();return;
  }
  const note=e.target.closest('[data-trainer-note]');
  if(note){selectTrainerNote(Number(note.dataset.trainerNote));return;}
  if(e.target.closest('[data-trainer-hear]')){playTrainerPitch(trainer.pitches[trainer.index]);return;}
  const staffNote=e.target.closest('#trainer-staff [data-note]');
  if(staffNote)selectTrainerNote(Number(staffNote.dataset.note));
});
$('trainer-play').onclick=()=>playTrainerScale();
$('trainer-prev').onclick=()=>selectTrainerNote(trainer.index-1);
$('trainer-next').onclick=()=>selectTrainerNote(trainer.index+1);
$('trainer-tempo').oninput=e=>{$('trainer-tempo-value').textContent=e.target.value;};
document.addEventListener('keydown',e=>{
  if($('trainer').hidden||e.altKey||e.ctrlKey||e.metaKey||e.target.closest?.('input,select,textarea,dialog'))return;
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();selectTrainerNote(trainer.index+(e.key==='ArrowRight'?1:-1));}
});
// Tuner: listen through the microphone and show the written note, solfa, tuning and fingering for the chosen instrument.
const TUNER_STORE_KEY='solfa-tuner-v1';
const tuner={stream:null,source:null,analyser:null,buffer:null,timer:0,frames:[],quiet:0,held:null,heldFrames:0,logged:null,history:[],cents:0};
(function setupTuner(){
  const select=$('tuner-instrument');
  for(const groupName of [...new Set(INSTRUMENTS.filter(item=>item.mechanism!=='unpitched').map(item=>item.group))]){
    const group=document.createElement('optgroup');group.label=groupName;
    for(const instrument of INSTRUMENTS.filter(item=>item.group===groupName&&item.mechanism!=='unpitched')){const option=document.createElement('option');option.value=instrument.id;option.textContent=instrument.name;group.append(option);}
    select.append(group);
  }
  for(const tonic of TONICS){const option=document.createElement('option');option.value=tonic;option.textContent=prettyKey(tonic);$('tuner-key').append(option);}
  select.value=trainer.instrument;$('tuner-key').value=trainer.tonic;
  try{const saved=JSON.parse(localStorage.getItem(TUNER_STORE_KEY)||'null');if(saved&&typeof saved==='object'){
    if(INSTRUMENT_BY_ID.has(saved.instrument)&&INSTRUMENT_BY_ID.get(saved.instrument).mechanism!=='unpitched')select.value=saved.instrument;
    if(TONICS.includes(saved.key))$('tuner-key').value=saved.key;
    if(['major','minor'].includes(saved.mode))$('tuner-mode').value=saved.mode;
    if(Number.isFinite(saved.a4)&&saved.a4>=415&&saved.a4<=466)$('tuner-a4').value=String(saved.a4);
  }}catch{}
})();
function tunerSettings(){
  const a4=Number($('tuner-a4').value);
  return {instrument:INSTRUMENT_BY_ID.get($('tuner-instrument').value)||INSTRUMENT_BY_ID.get('concert'),key:$('tuner-key').value,mode:$('tuner-mode').value,a4:Number.isFinite(a4)&&a4>=415&&a4<=466?a4:440};
}
function saveTuner(){const {instrument,key,mode,a4}=tunerSettings();try{localStorage.setItem(TUNER_STORE_KEY,JSON.stringify({instrument:instrument.id,key,mode,a4}));}catch{}}
function tunerMessage(text){$('tuner-message').textContent=text;$('tuner-message').hidden=!text;}
function resetTunerDisplay(listening){
  $('tuner-display').dataset.state=listening?'listening':'idle';
  $('tuner-solfa').textContent='—';
  $('tuner-note').textContent=listening?'Listening…':'Tap Start, then play';
  $('tuner-sub').textContent=listening?'Play and hold one note':'Shows the written note for your instrument';
  $('tuner-cents').innerHTML='&nbsp;';
  $('tuner-needle').style.setProperty('--offset','0');
  $('tuner-meter').setAttribute('aria-valuenow','0');
  $('tuner-fingering').hidden=true;
  tuner.frames=[];tuner.held=null;tuner.heldFrames=0;
}
function renderTunerHistory(){
  $('tuner-history').innerHTML=tuner.history.length?tuner.history.map(item=>`<span class="tuner-chip"><b>${esc(item.solfa)}</b>${esc(prettyPitch(item.pitch))}</span>`).join(''):'<span class="helper">Held notes appear here.</span>';
}
function tunerTick(){
  if(!tuner.analyser)return;
  tuner.analyser.getFloatTimeDomainData(tuner.buffer);
  const result=detectPitch(tuner.buffer,audio.sampleRate,{minFrequency:28,maxFrequency:2100});
  if(!result||result.clarity<.8){
    // Keep the last reading briefly so short dips between tonguings do not blank the display.
    if(++tuner.quiet>6&&$('tuner-display').dataset.state!=='listening')resetTunerDisplay(true);
    return;
  }
  tuner.quiet=0;
  const settings=tunerSettings(),reading=frequencyToNote(result.frequency,settings.a4);
  tuner.frames.push(reading.midi);if(tuner.frames.length>5)tuner.frames.shift();
  // The median of recent frames rejects single-frame octave slips.
  const concertMidi=[...tuner.frames].sort((a,b)=>a-b)[tuner.frames.length>>1];
  const cents=concertMidi===reading.midi?reading.cents:Math.max(-50,Math.min(50,Math.round(1200*Math.log2(result.frequency/(settings.a4*2**((concertMidi-69)/12))))));
  tuner.cents=tuner.held===concertMidi?tuner.cents*.6+cents*.4:cents;
  const shown=Math.round(tuner.cents);
  if(tuner.held===concertMidi)tuner.heldFrames++;else{tuner.held=concertMidi;tuner.heldFrames=1;}
  const writtenMidi=concertMidi-settings.instrument.transposition;
  let pitch;try{pitch=midiToPitch(writtenMidi,keyPrefersFlats(settings.key,settings.mode));pitchMidi(pitch);}catch{return;}
  const syllable=solfa(pitch,settings.key,'movable'),inTune=Math.abs(shown)<=5;
  $('tuner-display').dataset.state=inTune?'in-tune':'off';
  $('tuner-solfa').textContent=syllable;
  const shownNote=prettyPitch(pitch);if($('tuner-note').textContent!==shownNote){$('tuner-note').textContent=shownNote;replay($('tuner-note'),'pop');}
  // Concert names follow the concert key: written C major on a B♭ trumpet sounds in B♭ major, so B♭ not A♯.
  const concertKey=CONCERT_NAMES[settings.mode][((pitchMidi(settings.key+'4')+settings.instrument.transposition)%12+12)%12];
  const concertPitchName=midiToPitch(concertMidi,keyPrefersFlats(concertKey,settings.mode));
  $('tuner-sub').textContent=`${settings.instrument.transposition?`Concert ${prettyPitch(concertPitchName)} · `:''}${result.frequency.toFixed(1)} Hz`;
  $('tuner-cents').textContent=inTune?'In tune':`${Math.abs(shown)} cents ${shown>0?'sharp':'flat'}`;
  $('tuner-needle').style.setProperty('--offset',String(Math.max(-50,Math.min(50,shown))/50));
  $('tuner-meter').setAttribute('aria-valuenow',String(shown));
  const fingering=fingeringFor(settings.instrument,writtenMidi);
  if(fingering)$('tuner-fingering').innerHTML=`${trainerMechanism(fingering,settings.instrument)}<p><b>${esc(fingering.instruction)}</b><span>${esc(fingering.detail)}</span></p>`;
  $('tuner-fingering').hidden=!fingering;
  // Log a note once it has been held for about 300 ms.
  if(tuner.heldFrames===6&&tuner.logged!==pitch){
    tuner.logged=pitch;tuner.history.unshift({pitch,solfa:syllable});tuner.history.length=Math.min(tuner.history.length,12);renderTunerHistory();
  }
}
async function startTuner(){
  tunerMessage('');
  if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){
    tunerMessage('The microphone needs a secure page. Open Solfa Studio at http://localhost on this computer, or use the Android app. Wi-Fi previews over http:// cannot use the microphone.');
    return;
  }
  if(playing)stop();stopTrainer();
  $('tuner-toggle').disabled=true;tuner.starting=true;
  try{
    await readyAudio();
    const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
    if(location.hash!=='#tuner'){for(const track of stream.getTracks())track.stop();return;}
    tuner.stream=stream;
    tuner.source=audio.createMediaStreamSource(stream);
    tuner.analyser=audio.createAnalyser();tuner.analyser.fftSize=4096;
    tuner.source.connect(tuner.analyser);
    tuner.buffer=new Float32Array(tuner.analyser.fftSize);
    tuner.quiet=0;tuner.logged=null;resetTunerDisplay(true);
    tuner.timer=setInterval(tunerTick,50);
    $('tuner-toggle').textContent='Stop listening';
  }catch(error){
    stopTuner();
    tunerMessage(error?.name==='NotAllowedError'&&isIos?'Microphone access was blocked. Close and reopen Solfa Studio, tap Start listening, then tap Allow. If it does not ask, check Settings › Apps › Safari › Microphone.':error?.name==='NotAllowedError'?'Microphone access was blocked. Allow the microphone for Solfa Studio in the browser\'s site settings, or in Android Settings › Apps › Solfa Studio › Permissions, then try again.':error?.name==='NotFoundError'?'No microphone was found.':`The microphone could not start: ${error?.message||'unknown error'}.`);
  }finally{tuner.starting=false;$('tuner-toggle').disabled=false;}
}
function stopTuner(){
  clearInterval(tuner.timer);tuner.timer=0;
  try{tuner.source?.disconnect();}catch{}
  for(const track of tuner.stream?.getTracks()||[])track.stop();
  tuner.stream=tuner.source=tuner.analyser=null;
  $('tuner-toggle').textContent='Start listening';
  resetTunerDisplay(false);
}
$('tuner-toggle').onclick=()=>tuner.stream?stopTuner():startTuner();
for(const id of ['tuner-instrument','tuner-key','tuner-mode','tuner-a4'])$(id).addEventListener('change',()=>{saveTuner();tuner.frames=[];tuner.held=null;tuner.logged=null;});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&tuner.stream)stopTuner();});
const VIEWS={score:()=>document.querySelector('.workspace'),trainer:()=>$('trainer'),tuner:()=>$('tuner')};
let currentView=null;
function moveTabIndicator(){
  const nav=document.querySelector('.view-tabs'),tab=nav?.querySelector('[aria-current="page"]');if(!nav||!tab)return;
  let indicator=nav.querySelector('.tab-indicator');
  if(!indicator){indicator=document.createElement('span');indicator.className='tab-indicator';indicator.setAttribute('aria-hidden','true');nav.prepend(indicator);nav.classList.add('has-indicator');}
  indicator.style.width=`${tab.offsetWidth}px`;indicator.style.height=`${tab.offsetHeight}px`;indicator.style.transform=`translate(${tab.offsetLeft}px,${tab.offsetTop}px)`;
}
// The Score tab has two screens: #score (open a score) and #score/view (the score itself). Real history entries,
// so the browser's and Android's back button return from the score to the open screen.
let viewPushedFromOpen=false;
function openScoreView(){if(location.hash==='#score/view')showView();else{viewPushedFromOpen=true;location.hash='#score/view';}}
// "New score" steps back through history when we came from the open screen, so Back does not bounce between the two.
$('back-to-open').addEventListener('click',e=>{if(viewPushedFromOpen&&history.length>1){e.preventDefault();viewPushedFromOpen=false;history.back();}});
$('continue-card').addEventListener('click',e=>{e.preventDefault();openScoreView();});
function showScoreScreen(screen){
  const changed=screen!==scoreScreen;scoreScreen=screen;
  $('workspace').dataset.screen=screen;document.body.dataset.screen=screen;
  $('screen-open').hidden=screen!=='open';$('screen-view').hidden=screen!=='view';
  $('tab-score').href=score?'#score/view':'#score';
  if(screen==='open'){if(playing)stop();if(editMode)setEditMode(false);closeNotePanel();updateContinueCard();}
  if(changed){replay(screen==='open'?$('screen-open'):$('screen-view'),'view-enter');window.scrollTo({top:0});}
  if(screen==='view')requestAnimationFrame(applyZoom);
}
function showView(){
  const [base,sub]=location.hash.slice(1).split('/');
  const view=Object.hasOwn(VIEWS,base)?base:'score';
  const changed=view!==currentView;currentView=view;
  if(view==='score'){
    if(sub==='view'&&!score)history.replaceState(null,'','#score');
    showScoreScreen(sub==='view'&&score?'view':'open');
  }else document.body.dataset.screen='';
  for(const [name,element] of Object.entries(VIEWS)){
    element().hidden=name!==view;
    if(name===view&&changed)replay(element(),'view-enter');
    const tab=$(`tab-${name}`);name===view?tab.setAttribute('aria-current','page'):tab.removeAttribute('aria-current');
  }
  $('status').hidden=view!=='score';
  if(view!=='score'){if(playing)stop();editorOpen=false;$('note-edit').hidden=true;}
  if(view!=='trainer')stopTrainer();
  if(view!=='tuner'&&tuner.stream)stopTuner();
  if(view==='trainer')renderTrainer();
  moveTabIndicator();
}
window.addEventListener('resize',moveTabIndicator);document.fonts?.ready.then(moveTabIndicator);
window.addEventListener('hashchange',showView);
showView();

// Optional browser agent interface. The visible UI remains the source of truth.
if(navigator.modelContext?.registerTool || document.modelContext?.registerTool){
  const context=document.modelContext||navigator.modelContext;
  try{Promise.resolve(context.registerTool({name:'read_current_melody',description:'Read the currently displayed melody, review status and solfa system.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true,untrustedContentHint:true},execute:async()=>({score:structuredClone(score),reviewed,system:$('system').value,source})})).catch(()=>{});}catch{}
}

// Triplet note values in the note editor (three in the time of two).
{
  const group=document.createElement('optgroup');group.label='Triplets';
  for(const beats of TRIPLET_BEATS){const option=document.createElement('option');option.value=String(beats);option.textContent=noteValueName(beats);group.append(option);}
  $('note-duration').append(group);
}
$('pickup').onchange=e=>{if(!score)return;remember();score=validateScore({...score,pickup:e.target.checked});changed();tell(e.target.checked?'First bar marked as a pickup. Bar numbers now start from the first full bar.':'Pickup removed. Bars are numbered from the first bar.');};
$('jump-type').onchange=e=>{
  if(!score)return;
  const type=e.target.value,count=scoreMeasures(),old=score.jumps||{};
  if(!type){setJumps(null);return;}
  const coda=type.endsWith('coda'),at=old.at??(coda?Math.max(1,count-1):count);
  setJumps({type,at,segno:old.segno??1,fine:old.fine??Math.max(1,Math.ceil(at/2)),toCoda:old.toCoda??Math.max(1,Math.ceil(at/2)),coda:old.coda??Math.min(count,at+1)});
};
for(const field of ['at','segno','fine','toCoda','coda'])$(`jump-${field}`).onchange=e=>{if(!score?.jumps)return;setJumps({...score.jumps,[field]:Number(e.target.value)});};
