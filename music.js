export const TONICS = ['C','G','D','A','E','B','F#','C#','F','Bb','Eb','Ab','Db','Gb','Cb'];
export const DYNAMIC_MARKS = ['pppp','ppp','pp','p','mp','mf','f','ff','fff','ffff','sf','sfp','sfpp','sfz','sffz','fp','pf','rfz','fz','n'];
// Brass and woodwinds only. `fundamental` is the written pitch of a brass instrument's open pedal tone
// (concert fundamental minus transposition), so fingerings follow the part as written.
// Low brass appear twice: treble-clef transposing parts (brass bands) and bass-clef concert parts (orchestra, concert band).
export const INSTRUMENTS = [
  {id:'concert',group:'General',name:'Concert pitch (no transposition)',transposition:0,mechanism:'none',clef:'treble'},
  {id:'trumpet-bb',group:'Brass',name:'Trumpet in B♭',transposition:-2,mechanism:'valved',fundamental:48,clef:'treble'},
  {id:'cornet-bb',group:'Brass',name:'Cornet in B♭',transposition:-2,mechanism:'valved',fundamental:48,clef:'treble'},
  {id:'flugelhorn-bb',group:'Brass',name:'Flugelhorn in B♭',transposition:-2,mechanism:'valved',fundamental:48,clef:'treble'},
  {id:'alto-horn-eb',group:'Brass',name:'Tenor (alto) horn in E♭',transposition:-9,mechanism:'valved',fundamental:48,clef:'treble'},
  {id:'french-horn-f',group:'Brass',name:'French horn in F',transposition:-7,mechanism:'valved',fundamental:36,clef:'treble'},
  {id:'baritone-treble',group:'Brass',name:'Baritone — treble clef in B♭',transposition:-14,mechanism:'valved',fundamental:48,clef:'treble'},
  {id:'euphonium-treble',group:'Brass',name:'Euphonium — treble clef in B♭',transposition:-14,mechanism:'valved',fundamental:48,clef:'treble'},
  {id:'euphonium-bass',group:'Brass',name:'Euphonium — bass clef (concert pitch)',transposition:0,mechanism:'valved',fundamental:34,clef:'bass'},
  {id:'tenor-trombone',group:'Brass',name:'Tenor trombone — bass clef (concert pitch)',transposition:0,mechanism:'slide',fundamental:34,clef:'bass'},
  {id:'tenor-trombone-treble',group:'Brass',name:'Tenor trombone — treble clef in B♭',transposition:-14,mechanism:'slide',fundamental:48,clef:'treble'},
  {id:'bass-trombone',group:'Brass',name:'Bass trombone — bass clef (concert pitch)',transposition:0,mechanism:'slide',fundamental:34,clef:'bass'},
  {id:'tuba-eb-treble',group:'Brass',name:'E♭ bass (tuba) — treble clef',transposition:-21,mechanism:'valved',fundamental:48,clef:'treble'},
  {id:'tuba-bb-treble',group:'Brass',name:'B♭ bass (tuba) — treble clef',transposition:-26,mechanism:'valved',fundamental:48,clef:'treble'},
  {id:'tuba-eb',group:'Brass',name:'E♭ tuba — bass clef (concert pitch)',transposition:0,mechanism:'valved',fundamental:27,clef:'bass'},
  {id:'tuba-bb',group:'Brass',name:'BB♭ tuba — bass clef (concert pitch)',transposition:0,mechanism:'valved',fundamental:22,clef:'bass'},
  {id:'tuba-c',group:'Brass',name:'C tuba — bass clef (concert pitch)',transposition:0,mechanism:'valved',fundamental:24,clef:'bass'},
  {id:'piccolo',group:'Woodwinds',name:'Piccolo',transposition:12,mechanism:'keyed',clef:'treble'},
  {id:'flute',group:'Woodwinds',name:'Flute',transposition:0,mechanism:'keyed',clef:'treble'},
  {id:'alto-flute',group:'Woodwinds',name:'Alto flute in G',transposition:-5,mechanism:'keyed',clef:'treble'},
  {id:'oboe',group:'Woodwinds',name:'Oboe',transposition:0,mechanism:'keyed',clef:'treble'},
  {id:'english-horn',group:'Woodwinds',name:'English horn in F',transposition:-7,mechanism:'keyed',clef:'treble'},
  {id:'clarinet-bb',group:'Woodwinds',name:'Clarinet in B♭',transposition:-2,mechanism:'keyed',clef:'treble'},
  {id:'clarinet-a',group:'Woodwinds',name:'Clarinet in A',transposition:-3,mechanism:'keyed',clef:'treble'},
  {id:'bass-clarinet-bb',group:'Woodwinds',name:'Bass clarinet in B♭',transposition:-14,mechanism:'keyed',clef:'treble'},
  {id:'bassoon',group:'Woodwinds',name:'Bassoon',transposition:0,mechanism:'keyed',clef:'bass'},
  {id:'contrabassoon',group:'Woodwinds',name:'Contrabassoon',transposition:-12,mechanism:'keyed',clef:'bass'},
  {id:'soprano-sax-bb',group:'Woodwinds',name:'Soprano saxophone in B♭',transposition:-2,mechanism:'sax',clef:'treble'},
  {id:'alto-sax-eb',group:'Woodwinds',name:'Alto saxophone in E♭',transposition:-9,mechanism:'sax',clef:'treble'},
  {id:'tenor-sax-bb',group:'Woodwinds',name:'Tenor saxophone in B♭',transposition:-14,mechanism:'sax',clef:'treble'},
  {id:'baritone-sax-eb',group:'Woodwinds',name:'Baritone saxophone in E♭',transposition:-21,mechanism:'sax',clef:'treble'}
];
// Earlier saved sessions may name instruments that were renamed or removed.
export const LEGACY_INSTRUMENTS={Bb:'trumpet-bb',Eb:'alto-horn-eb',F:'french-horn-f','euphonium-bb':'euphonium-treble','baritone-bb':'baritone-treble'};
const NATURAL = {C:0,D:2,E:4,F:5,G:7,A:9,B:11};
const LETTERS = 'CDEFGAB';
export function pitchMidi(pitch) {
  const m = /^([A-G])([#bn]?)([0-8])$/.exec(pitch);
  if (!m) throw new Error('Use a note such as C4, F#4, Bb4 or Bn4, or R for a rest.');
  const midi = (+m[3]+1)*12 + NATURAL[m[1]] + (m[2]==='#'?1:m[2]==='b'?-1:0);
  if(midi<21 || midi>108) throw new Error('Choose a pitch between A0 and C8.');
  return midi;
}
export function solfa(pitch, tonic='C', system='movable') {
  if(pitch==='R') return 'rest';
  pitchMidi(pitch);
  const syllables=['do','re','mi','fa','sol','la','ti'];
  if(system==='fixed') return syllables[LETTERS.indexOf(pitch[0])] + (pitch[1]==='#'?' ♯':pitch[1]==='b'?' ♭':pitch[1]==='n'?' ♮':'');
  const naturalMarker=pitch[1]==='n'?' ♮':'';
  const degree=(LETTERS.indexOf(pitch[0])-LETTERS.indexOf(tonic[0])+7)%7;
  const semitones=(pitchMidi(pitch)-pitchMidi(tonic+'4')+120)%12;
  let alteration=semitones-[0,2,4,5,7,9,11][degree];
  if(alteration>6) alteration-=12;
  if(alteration< -6) alteration+=12;
  if(alteration===0) return syllables[degree]+naturalMarker;
  if(alteration===1) return ['di','ri','mi ♯','fi','si','li','ti ♯'][degree]+naturalMarker;
  if(alteration===-1) return ['do ♭','ra','me','fa ♭','se','le','te'][degree]+naturalMarker;
  return syllables[degree]+(alteration>0?' ♯♯':' ♭♭')+naturalMarker;
}
// Note values in crotchet units. Triplets (three in the time of two) are the only tuplets supported; they are stored as
// exact fractions so three triplet quavers add up to one crotchet, and drawn with the note value they are written as.
export const TRIPLET_BEATS=[1/6,1/3,2/3,4/3];
const TRIPLET_WRITTEN=[.25,.5,1,2],TRIPLET_TEXT=['1/6','1/3','2/3','4/3'];
export const NOTE_BEATS=[.25,.5,.75,1,1.5,2,3,4,6,8,...TRIPLET_BEATS];
export function canonicalBeats(value){if(!Number.isFinite(value))return undefined;return NOTE_BEATS.find(beats=>Math.abs(beats-value)<.01);}
const tripletIndex=beats=>TRIPLET_BEATS.findIndex(triplet=>Math.abs(triplet-beats)<1e-9);
export const isTriplet=beats=>tripletIndex(beats)>=0;
export function writtenBeats(beats){const index=tripletIndex(beats);return index>=0?TRIPLET_WRITTEN[index]:beats;}
// Consecutive triplet notes form one bracket group, which closes once the group lands back on the semiquaver grid
// (three triplet quavers = one crotchet, a triplet crotchet + a triplet quaver = one crotchet, and so on).
export function tripletGroups(notes){
  const groups=[];let current=null,sum=0;
  notes.forEach((note,index)=>{
    if(!isTriplet(note.beats)){current=null;sum=0;return;}
    if(!current){current={start:index,end:index};groups.push(current);sum=0;}
    current.end=index;sum+=note.beats;
    if(Math.abs(sum*4-Math.round(sum*4))<1e-6){current=null;sum=0;}
  });
  return groups;
}
// D.C. / D.S. jumps. at: the bar whose end carries the instruction. segno: where D.S. returns to. fine: the bar the
// second time through ends on. toCoda: the bar whose end jumps to the coda the second time. coda: the coda's first bar.
export const JUMP_TYPES={dc:'D.C.','dc-fine':'D.C. al Fine','dc-coda':'D.C. al Coda',ds:'D.S.','ds-fine':'D.S. al Fine','ds-coda':'D.S. al Coda'};
function cleanJumps(value){
  if(value==null||typeof value!=='object'||!Object.hasOwn(JUMP_TYPES,value.type))return null;
  const bar=n=>Number.isInteger(n)&&n>=1&&n<=4096?n:null;
  const jumps={type:value.type,at:bar(value.at)};
  if(value.type.startsWith('ds'))jumps.segno=bar(value.segno);
  if(value.type.endsWith('fine'))jumps.fine=bar(value.fine);
  if(value.type.endsWith('coda')){jumps.toCoda=bar(value.toCoda);jumps.coda=bar(value.coda);}
  return jumps;
}
// Why a jump can't be played as set, or '' when it can.
export function jumpProblem(jumps,count){
  if(!jumps)return '';
  const ok=n=>Number.isInteger(n)&&n>=1&&n<=count,name=JUMP_TYPES[jumps.type];
  if(!ok(jumps.at))return `Choose the bar where ${name} is written.`;
  const target=jumps.type.startsWith('ds')?jumps.segno:1;
  if(jumps.type.startsWith('ds')&&(!ok(jumps.segno)||jumps.segno>jumps.at))return 'The segno has to come before the D.S.';
  if(jumps.type.endsWith('fine')&&(!ok(jumps.fine)||jumps.fine<target||jumps.fine>jumps.at))return `Fine has to be between bar ${target} and the ${name}.`;
  if(jumps.type.endsWith('coda')){
    if(!ok(jumps.toCoda)||jumps.toCoda<target||jumps.toCoda>jumps.at)return `“To Coda” has to be between bar ${target} and the ${name}.`;
    if(!ok(jumps.coda)||jumps.coda<=jumps.at)return `The coda has to start after the ${name}.`;
  }
  return '';
}
// Bar numbers as printed: with a pickup, the short first bar is unnumbered and the first full bar is bar 1.
export function barLabel(score,measure){return score?.pickup?(measure===1?'pickup':String(measure-1)):String(measure);}
// The order bars are played in. Repeats play twice (body, first ending, body, second ending). After a D.C./D.S. the
// music goes back without taking repeats again (body once, then the second ending) and ends at Fine, or jumps from
// "To Coda" to the coda, or plays on to the instruction bar.
export function playbackMeasures(count,repeatSections=[],jumps=null){
  const valid=n=>Number.isInteger(n)&&n>=1&&n<=count;
  const sorted=[...repeatSections].sort((a,b)=>a.start-b.start);
  let previousEnd=0;
  sorted.forEach((section,index)=>{
    const {start,end,hasEndings,firstStart,firstEnd,secondStart,secondEnd}=section;
    if(!valid(start)||!valid(end)||start>end||start<=previousEnd)throw new Error(`Check repeat ${index+1}: sections must use valid, non-overlapping measures.`);
    if(hasEndings&&(!valid(firstStart)||!valid(firstEnd)||!valid(secondStart)||!valid(secondEnd)||firstStart!==end+1||firstEnd<firstStart||secondStart!==firstEnd+1||secondEnd<secondStart))throw new Error(`Check the first and second endings for repeat ${index+1}. They should follow the repeat section in order.`);
    previousEnd=hasEndings?secondEnd:end;
  });
  const range=(from,to)=>Array.from({length:Math.max(0,to-from+1)},(_,i)=>from+i);
  const expand=(from,to,takeRepeats)=>{
    const bars=[];let bar=from;
    while(bar<=to){
      const section=sorted.find(item=>item.start===bar&&(item.hasEndings?item.secondEnd:item.end)<=to);
      if(!section){bars.push(bar++);continue;}
      const body=range(section.start,section.end);
      if(section.hasEndings)bars.push(...body,...(takeRepeats?[...range(section.firstStart,section.firstEnd),...body]:[]),...range(section.secondStart,section.secondEnd));
      else bars.push(...body,...(takeRepeats?body:[]));
      bar=(section.hasEndings?section.secondEnd:section.end)+1;
    }
    return bars;
  };
  if(!jumps)return expand(1,count,true);
  const problem=jumpProblem(jumps,count);
  if(problem)throw new Error(problem);
  const target=jumps.type.startsWith('ds')?jumps.segno:1,first=expand(1,jumps.at,true);
  if(jumps.type.endsWith('fine'))return [...first,...expand(target,jumps.fine,false)];
  if(jumps.type.endsWith('coda'))return [...first,...expand(target,jumps.toCoda,false),...expand(jumps.coda,count,true)];
  return [...first,...expand(target,jumps.at,false)];
}
export function validateScore(value) {
  if(!value || typeof value!=='object' || Array.isArray(value)) throw new Error('The score must be an object.');
  if(typeof value.title!=='string' || value.title.length>160) throw new Error('Invalid score title.');
  if(!TONICS.includes(value.tonic) || !['major','minor'].includes(value.mode)) throw new Error('Choose a supported key and mode.');
  if(!['2/4','3/4','4/4','6/8'].includes(value.meter)) throw new Error('Supported meters: 2/4, 3/4, 4/4 and 6/8.');
  if(!Array.isArray(value.notes) || !value.notes.length || value.notes.length>512) throw new Error('A score needs between 1 and 512 notes or rests.');
  const notes=value.notes.map(n=>{
    if(!n || typeof n.pitch!=='string') throw new Error('Every note needs a pitch.');
    if(n.pitch!=='R') pitchMidi(n.pitch);
    const beats=canonicalBeats(n.beats);
    if(beats===undefined) throw new Error('Unsupported note duration.');
    return {pitch:n.pitch,beats,...(n.tie===true?{tie:true}:{}),...(n.bar!==undefined?{bar:n.bar}:{})};
  });
  normalizeBars(notes);
  // A tie joins two notes of the same pitch; anything else (a rest, a changed pitch, the last note) loses its tie.
  notes.forEach((note,index)=>{const next=notes[index+1];if(note.tie&&!(next&&note.pitch!=='R'&&next.pitch!=='R'&&pitchMidi(note.pitch)===pitchMidi(next.pitch)))delete note.tie;});
  if(value.dynamics!==undefined&&(!Array.isArray(value.dynamics)||value.dynamics.length>256))throw new Error('Dynamic markings must be a list of up to 256 events.');
  const dynamics=(value.dynamics||[]).map(dynamic=>{
    if(!dynamic||!Number.isFinite(dynamic.at)||dynamic.at<0||typeof dynamic.mark!=='string'||!DYNAMIC_MARKS.includes(dynamic.mark.toLowerCase()))throw new Error('Each dynamic marking needs a supported mark and a non-negative score position.');
    return {at:dynamic.at,mark:dynamic.mark.toLowerCase()};
  }).sort((a,b)=>a.at-b.at);
  // Printed line breaks: bar numbers that start a new system on the source page (MusicXML <print new-system>).
  const systemBreaks=Array.isArray(value.systemBreaks)?[...new Set(value.systemBreaks.filter(bar=>Number.isInteger(bar)&&bar>1&&bar<=4096))].sort((a,b)=>a-b).slice(0,512):[];
  // A pickup (anacrusis) needs bars from the source score: the short first bar is then shown unnumbered.
  const barCount=notes.every(n=>Number.isInteger(n.bar))?new Set(notes.map(n=>n.bar)).size:0;
  const pickup=value.pickup===true&&barCount>1;
  return {title:value.title.trim()||'Untitled melody',tonic:value.tonic,mode:value.mode,meter:value.meter,notes,dynamics,systemBreaks,pickup,jumps:cleanJumps(value.jumps),clef:['treble','bass','alto','unknown'].includes(value.clef)?value.clef:'treble',instrument:typeof value.instrument==='string'&&value.instrument.length<=60?value.instrument:'concert pitch'};
}
// Source bar numbers: notes imported from MusicXML keep the bar they were written in (note.bar), so bar numbers,
// repeats and the staff follow the original score even when a misread rhythm makes a bar too long or too short.
// Notes without a bar (typed in, or inserted next to others) join the previous note's bar. Bar numbers are never
// renumbered: a bar whose notes are all deleted (or swallowed by a tied note) is skipped, and later bars keep the
// numbers printed on the original score.
export function normalizeBars(notes) {
  if(!notes.some(n=>Number.isInteger(n.bar)&&n.bar>=1)){for(const n of notes)delete n.bar;return notes;}
  const firstKnown=notes.find(n=>Number.isInteger(n.bar)&&n.bar>=1).bar;
  let previous=null;
  for(const n of notes){
    if(Number.isInteger(n.bar)&&n.bar>=1&&(previous===null||n.bar>=previous))previous=n.bar;
    n.bar=previous??firstKnown;
  }
  return notes;
}
// Typed melodies: "C4:1 D4:1 | E4:2" — a "|" token is a barline. Without any "|", bars are counted from the meter.
export function parseMelody(text) {
  if(typeof text!=='string'||text.length>6000) throw new Error('The melody is too long.');
  const tokens=text.trim().split(/\s+/).filter(Boolean),withBars=tokens.includes('|'),notes=[];
  let bar=1;
  for(const token of tokens){
    if(token==='|'){if(notes.length&&notes.at(-1).bar===bar)bar++;continue;}
    const match=/^([A-G](?:#|b|n)?[0-8]|R)(?::(\d+(?:\.\d+)?|\d+\/\d+))?(~)?$/.exec(token);
    if(!match) throw new Error(`Could not read “${token.slice(0,30)}”. Try C4:1, Bn4:1, C4:1/3 (triplet), C4:1~ (tied) or R:1.`);
    const [top,bottom]=(match[2]||'1').split('/').map(Number);
    const note={pitch:match[1],beats:bottom?top/bottom:top};
    if(match[3])note.tie=true;
    if(withBars)note.bar=bar;
    notes.push(note);
  }
  return notes;
}
// Writes notes back as editor text, with "|" between source bars when the score has them.
export function melodyText(notes) {
  return notes.map((n,i)=>`${i&&Number.isInteger(n.bar)&&n.bar!==notes[i-1].bar?'| ':''}${n.pitch}:${isTriplet(n.beats)?TRIPLET_TEXT[tripletIndex(n.beats)]:n.beats}${n.tie?'~':''}`).join(' ');
}
// Measure number and beat of every note. With source bars, each bar starts where its first note starts and a bar
// may be shorter or longer than the meter; otherwise bars are counted from the meter.
export function measureInfo(notes,meter) {
  if(notes.length&&notes.every(n=>Number.isInteger(n.bar))){
    let time=0,barStart=0,current=null;
    return notes.map(n=>{if(n.bar!==current){current=n.bar;barStart=time;}const result={measure:n.bar,beat:time-barStart+1};time+=n.beats;return result;});
  }
  const [numerator,denominator]=meter.split('/').map(Number), length=numerator*4/denominator;
  let time=0;
  return notes.map(n=>{const result={measure:Math.floor((time+1e-8)/length)+1,beat:time%length+1};time+=n.beats;return result;});
}
// Start time (in crotchets from the beginning) of each measure, and the measure/offset at a given time.
export function measureStarts(notes,meter) {
  const info=measureInfo(notes,meter),starts=[];let time=0;
  notes.forEach((n,i)=>{const index=info[i].measure-1;if(starts[index]===undefined)starts[index]=time;time+=n.beats;});
  return starts;
}
export function measureAt(notes,meter,at) {
  const starts=measureStarts(notes,meter);let index=0;
  for(let i=0;i<starts.length;i++)if(starts[i]!==undefined&&starts[i]<=at+1e-8)index=i;
  return {measure:index+1,offset:Math.max(0,at-(starts[index]??0))};
}
export function multipleMeasureRests(count,measureLength) {
  const supportedDurations=[.25,.5,.75,1,1.5,2,3,4,6,8];
  if(!Number.isInteger(count)||count<1||count>512)throw new Error('A multiple-measure rest must span between 1 and 512 measures.');
  if(!supportedDurations.includes(measureLength))throw new Error('This meter needs an unsupported full-measure rest duration in the practice preview.');
  return Array.from({length:count},()=>({pitch:'R',beats:measureLength}));
}
const BRASS_FINGERINGS=['open','2','1','1+2','2+3','1+3','1+2+3'];
const FIFTHS={C:0,G:1,D:2,A:3,E:4,B:5,'F#':6,'C#':7,F:-1,Bb:-2,Eb:-3,Ab:-4,Db:-5,Gb:-6,Cb:-7};
export function keyFifths(tonic,mode){const fifths=FIFTHS[tonic];return mode==='minor'?fifths-3:fifths;}
const XML_DURATIONS={0.25:['16th',0],0.5:['eighth',0],0.75:['eighth',1],1:['quarter',0],1.5:['quarter',1],2:['half',0],3:['half',1],4:['whole',0],6:['whole',1],8:['breve',0]};
const XML_CLEFS={treble:['G',2],bass:['F',4],alto:['C',3]};
const xmlEsc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const DYNAMIC_VELOCITY={pppp:12,ppp:20,pp:32,p:48,mp:64,mf:80,f:96,ff:112,fff:120,ffff:127,sf:104,sfp:48,sfpp:32,sfz:112,sffz:120,fp:48,pf:48,rfz:112,fz:112,n:0};
export function dynamicVelocity(mark){if(typeof mark!=='string'||!Object.hasOwn(DYNAMIC_VELOCITY,mark.toLowerCase()))throw new Error('Unsupported dynamic marking.');return DYNAMIC_VELOCITY[mark.toLowerCase()];}
export function scoreToMusicXml(value,repeatSections=[]) {
  const score=validateScore(value),[beats,beatType]=score.meter.split('/'),clef=XML_CLEFS[score.clef];
  // Semiquavers need 4 divisions per crotchet; triplets need 3, so a score with triplets uses 12.
  const divisions=score.notes.some(note=>isTriplet(note.beats))?12:4;
  const tripletEdges=new Map();for(const group of tripletGroups(score.notes)){tripletEdges.set(group.start,'start');tripletEdges.set(group.end,tripletEdges.get(group.end)==='start'?'single':'stop');}
  const attributes=`<attributes><divisions>${divisions}</divisions><key><fifths>${keyFifths(score.tonic,score.mode)}</fifths><mode>${score.mode}</mode></key><time><beats>${beats}</beats><beat-type>${beatType}</beat-type></time>${clef?`<clef><sign>${clef[0]}</sign><line>${clef[1]}</line></clef>`:''}</attributes>`;
  const locations=measureInfo(score.notes,score.meter),measures=[];
  score.notes.forEach((note,i)=>{(measures[locations[i].measure-1] ||= []).push(note);});
  const noteXml=(note,index)=>{
    const [type,dots]=XML_DURATIONS[writtenBeats(note.beats)],tiedFrom=index>0&&score.notes[index-1].tie;
    const ties=`${tiedFrom?'<tie type="stop"/>':''}${note.tie?'<tie type="start"/>':''}`;
    const triplet=isTriplet(note.beats)?'<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>':'';
    const edge=tripletEdges.get(index),tuplet=edge==='single'?'<tuplet type="start"/><tuplet type="stop"/>':edge?`<tuplet type="${edge}"/>`:'';
    const tied=`${tiedFrom?'<tied type="stop"/>':''}${note.tie?'<tied type="start"/>':''}`,notations=tied||tuplet?`<notations>${tied}${tuplet}</notations>`:'';
    const common=`<duration>${Math.round(note.beats*divisions)}</duration>${ties}<type>${type}</type>${dots?'<dot/>':''}${triplet}${notations}`;
    if(note.pitch==='R')return `<note><rest/>${common}</note>`;
    const m=/^([A-G])([#bn]?)(\d)$/.exec(note.pitch),alter=m[2]==='#'?1:m[2]==='b'?-1:0;
    return `<note><pitch><step>${m[1]}</step>${alter?`<alter>${alter}</alter>`:''}<octave>${m[3]}</octave></pitch>${m[2]==='n'?'<accidental>natural</accidental>':''}${common}</note>`;
  };
  // D.C./D.S. markings, written as words plus the playback <sound> attributes MusicXML readers follow.
  const jumpXml=Array.from({length:measures.length},()=>({start:'',end:''}));
  const jumps=score.jumps,inRange=n=>Number.isInteger(n)&&n>=1&&n<=measures.length;
  const words=(text,soundAttrs='',placement='above')=>`<direction placement="${placement}"><direction-type><words>${xmlEsc(text)}</words></direction-type>${soundAttrs?`<sound ${soundAttrs}/>`:''}</direction>`;
  if(jumps&&inRange(jumps.at)){
    if(inRange(jumps.segno))jumpXml[jumps.segno-1].start+='<direction placement="above"><direction-type><segno/></direction-type><sound segno="segno"/></direction>';
    if(inRange(jumps.coda))jumpXml[jumps.coda-1].start+='<direction placement="above"><direction-type><coda/></direction-type><sound coda="coda"/></direction>';
    if(inRange(jumps.fine))jumpXml[jumps.fine-1].end+=words('Fine','fine="yes"');
    if(inRange(jumps.toCoda))jumpXml[jumps.toCoda-1].end+=words('To Coda','tocoda="coda"');
    jumpXml[jumps.at-1].end+=words(JUMP_TYPES[jumps.type],jumps.type.startsWith('ds')?'dalsegno="segno"':'dacapo="yes"');
  }
  const measureExtras=Array.from({length:measures.length},()=>[]);
  if(Array.isArray(repeatSections)){
    for(const section of repeatSections){
      if(Number.isInteger(section.start)&&section.start>=1&&section.start<=measures.length){
        measureExtras[section.start-1].push('<barline location="left"><bar-style>heavy-light</bar-style><repeat direction="forward"/></barline>');
      }
      if(Number.isInteger(section.end)&&section.end>=1&&section.end<=measures.length){
        measureExtras[section.end-1].push('<barline location="right"><bar-style>light-heavy</bar-style><repeat direction="backward"/></barline>');
      }
      if(section.hasEndings){
        if(Number.isInteger(section.firstStart)&&section.firstStart>=1&&section.firstStart<=measures.length){
          measureExtras[section.firstStart-1].push('<barline location="left"><ending number="1" type="start">1.</ending></barline>');
        }
        if(Number.isInteger(section.firstEnd)&&section.firstEnd>=1&&section.firstEnd<=measures.length){
          measureExtras[section.firstEnd-1].push('<barline location="right"><ending number="1" type="stop">1.</ending></barline>');
        }
        if(Number.isInteger(section.secondStart)&&section.secondStart>=1&&section.secondStart<=measures.length){
          measureExtras[section.secondStart-1].push('<barline location="left"><ending number="2" type="start">2.</ending></barline>');
        }
        if(Number.isInteger(section.secondEnd)&&section.secondEnd>=1&&section.secondEnd<=measures.length){
          measureExtras[section.secondEnd-1].push('<barline location="right"><ending number="2" type="discontinue">2.</ending></barline>');
        }
      }
    }
  }
  // Dynamics are placed by the real start of each bar, so a short pickup or a misread bar does not shift them.
  const barStarts=measureStarts(score.notes,score.meter),barStart=index=>barStarts[index]??0;
  const dynamicEvents=score.dynamics.map(dynamic=>({measure:measureAt(score.notes,score.meter,dynamic.at).measure,at:dynamic.at,mark:dynamic.mark}));
  const measureXml=measures.map((notes,index)=>{
    const opening=(score.systemBreaks.includes(index+1)?'<print new-system="yes"/>':'')+(index===0?attributes:'');
    const extras=measureExtras[index].join('');
    const firstNote=locations.findIndex(location=>location.measure===index+1);
    let cursor=0,dynamicIndex=0,body='';
    const events=dynamicEvents.filter(event=>event.measure===index+1).sort((a,b)=>a.at-b.at);
    const direction=(event,offset)=>`<direction placement="below"><direction-type><dynamics><${event.mark}/></dynamics></direction-type>${offset?`<offset>${Math.round(offset*divisions)}</offset>`:''}<sound dynamics="${DYNAMIC_VELOCITY[event.mark]}"/></direction>`;
    for(let i=0;i<notes.length;i++){
      const noteIndex=firstNote+i,noteStart=locations[noteIndex].beat-1;
      while(dynamicIndex<events.length&&events[dynamicIndex].at<=barStart(index)+noteStart+1e-8){
        const event=events[dynamicIndex++];
        body+=direction(event,event.at-(barStart(index)+cursor));
      }
      body+=noteXml(notes[i],noteIndex);cursor+=notes[i].beats;
    }
    while(dynamicIndex<events.length){const event=events[dynamicIndex++];body+=direction(event,event.at-(barStart(index)+cursor));}
    // A pickup bar is measure 0 and marked implicit, so other programs number the first full bar 1 as printed.
    const number=score.pickup?index:index+1,implicit=score.pickup&&index===0?' implicit="yes"':'';
    return `    <measure number="${number}"${implicit}>${opening}${jumpXml[index]?.start||''}${body}${jumpXml[index]?.end||''}${extras}</measure>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
  <work><work-title>${xmlEsc(score.title)}</work-title></work>
  <part-list><score-part id="P1"><part-name>${xmlEsc(score.instrument)}</part-name></score-part></part-list>
  <part id="P1">
${measureXml}
  </part>
</score-partwise>
`;
}
export function brassPartials(fundamentalMidi,{from=2,to=8}={}) {
  if(!Number.isFinite(fundamentalMidi)) throw new Error('A numeric fundamental pitch is required.');
  return Array.from({length:to-from+1},(_,i)=>{const number=from+i;return {number,written:Math.round(fundamentalMidi+12*Math.log2(number))};});
}
export function brassFingering(writtenMidi,fundamentalMidi) {
  if(!Number.isFinite(writtenMidi)||!Number.isFinite(fundamentalMidi)) throw new Error('Numeric pitches are required.');
  let best=null;
  for(const partial of brassPartials(fundamentalMidi,{from:2,to:16})){
    const offset=Math.round(partial.written-writtenMidi);
    if(offset<0||offset>6) continue;
    const error=Math.abs(partial.written-offset-writtenMidi);
    if(!best||error<best.error) best={offset,partial:partial.number,error};
  }
  if(!best){
    const nearest=brassPartials(fundamentalMidi,{from:2,to:16}).reduce((a,b)=>Math.abs(b.written-writtenMidi)<Math.abs(a.written-writtenMidi)?b:a);
    best={offset:Math.max(0,Math.min(6,Math.round(nearest.written-writtenMidi))),partial:nearest.number,error:Infinity};
  }
  return {...best,label:BRASS_FINGERINGS[best.offset]};
}
// Fingering reference for a written pitch. Only charts that are actually modelled are returned;
// other instruments get type 'none' rather than an invented fingering.
export function instrumentReference(instrument,writtenMidi) {
  if(!instrument||!Number.isFinite(writtenMidi))throw new Error('A valid instrument and pitch are required.');
  if(instrument.mechanism==='valved'||instrument.mechanism==='slide'){
    const play=brassFingering(writtenMidi,instrument.fundamental||34);
    return {type:instrument.mechanism,value:instrument.mechanism==='valved'?play.label:String(play.offset+1)};
  }
  if(instrument.mechanism==='sax'){
    const chart=saxFingering(writtenMidi);
    return chart?{type:'sax',value:chart.label,chart}:{type:'none',value:'Outside the standard saxophone range'};
  }
  const chart=woodwindChart(instrument);
  if(chart){
    const play=chart==='flute'?fluteFingering(writtenMidi,{piccolo:instrument.id==='piccolo'}):clarinetFingering(writtenMidi);
    return play?{type:chart,value:play.label,chart:play}:{type:'none',value:`Outside the charted ${chart} range`};
  }
  return {type:'none',value:'Fingering chart not added yet'};
}
// Standard saxophone fingerings by written pitch; identical for soprano, alto, tenor and baritone.
// left/right list pressed main keys (1 = index finger); extras are pinky, palm and side keys.
const SAX_LOW={58:[[1,2,3],[1,2,3],['low B♭ (left pinky)']],59:[[1,2,3],[1,2,3],['low B (left pinky)']],60:[[1,2,3],[1,2,3],['low C (right pinky)']],61:[[1,2,3],[1,2,3],['low C♯ (left pinky)']],
  62:[[1,2,3],[1,2,3],[]],63:[[1,2,3],[1,2,3],['E♭ (right pinky)']],64:[[1,2,3],[1,2],[]],65:[[1,2,3],[1],[]],66:[[1,2,3],[2],[]],67:[[1,2,3],[],[]],68:[[1,2,3],[],['G♯ (left pinky)']],
  69:[[1,2],[],[]],70:[[1],[],['bis key']],71:[[1],[],[]],72:[[2],[],[]],73:[[],[],[]]};
const SAX_PALM={86:['palm D'],87:['palm D','palm E♭'],88:['palm D','palm E♭','side E'],89:['palm D','palm E♭','palm F','side E']};
export function saxFingering(writtenMidi){
  if(!Number.isInteger(writtenMidi))return null;
  let left,right,extras,octave=false;
  if(SAX_LOW[writtenMidi])[left,right,extras]=SAX_LOW[writtenMidi];
  else if(SAX_LOW[writtenMidi-12]&&writtenMidi>=74){[left,right,extras]=SAX_LOW[writtenMidi-12];octave=true;}
  else if(SAX_PALM[writtenMidi]){left=[];right=[];extras=SAX_PALM[writtenMidi];octave=true;}
  else return null;
  const parts=[left.length?`L ${left.join(' ')}`:'',right.length?`R ${right.join(' ')}`:'',...extras].filter(Boolean);
  return {left,right,extras,octave,label:`${octave?'Octave + ':''}${parts.length?parts.join(' · '):'open (no keys)'}`};
}
// Converts MusicXML repeat barlines and ending brackets into practice repeat sections.
// Internal model: measures start..end are the repeated body; the first ending (firstStart..firstEnd) follows it and
// carries the printed end-repeat sign; the second ending (secondStart..secondEnd) is played the second time instead.
// On a printed part the end-repeat sign sits at the end of the first ending, so end is derived as firstStart-1.
// An end-repeat with no readable start sign goes back to the beginning, or to just after the previous repeat
// (standard practice); inferredStart records that measure so it is never engraved as a printed start sign.
export function repeatSectionsFromMeasureMarkers(markers) {
  if(!Array.isArray(markers))throw new Error('Repeat markers must be an array.');
  const sections=[];
  let open=null,resumeAt=1,awaitingSecond=null;
  const blank=(start,inferred)=>({start,end:start,...(inferred?{inferredStart:start}:{}),hasEndings:false,firstStart:null,firstEnd:null,secondStart:null,secondEnd:null});
  const close=section=>{if(Number.isInteger(section.secondEnd)||!section.hasEndings)resumeAt=Math.max(resumeAt,(section.secondEnd??section.firstEnd??section.end)+1);};
  for(const marker of markers){
    const number=Number(marker.number);
    if(!Number.isInteger(number)||number<1)throw new Error('Repeat measures need positive measure numbers.');
    const endings=(marker.endings||[marker.ending].filter(Boolean)).map(item=>({number:Number(item.number),type:item.type==='start'?'start':'stop'}));
    if(marker.forward){open=blank(number,false);if(awaitingSecond&&!Number.isInteger(awaitingSecond.secondStart))awaitingSecond=null;}
    for(const ending of endings.filter(item=>item.type==='start')){
      if(ending.number===1){
        if(!open)open=blank(Math.min(resumeAt,number),true);
        open.hasEndings=true;open.firstStart=number;open.firstEnd=number;
      }else if(ending.number===2&&awaitingSecond){
        awaitingSecond.secondStart=number;awaitingSecond.secondEnd=number;
      }
    }
    if(marker.backward){
      if(!open)open=blank(Math.min(resumeAt,number),true);
      if(open.hasEndings&&open.firstStart<=number){open.firstEnd=number;open.end=open.firstStart-1;}
      else{open.hasEndings=false;open.firstStart=open.firstEnd=null;open.end=number;}
      sections.push(open);awaitingSecond=open.hasEndings?open:null;close(open);open=null;
    }
    for(const ending of endings.filter(item=>item.type==='stop')){
      if(ending.number===1&&open?.hasEndings)open.firstEnd=number;
      if(ending.number===2&&awaitingSecond&&Number.isInteger(awaitingSecond.secondStart)){awaitingSecond.secondEnd=number;close(awaitingSecond);awaitingSecond=null;}
    }
  }
  return sections.filter(section=>{
    if(section.start>section.end)return false;
    if(!section.hasEndings)return true;
    // A printed first ending implies a second ending right after it; default it to one measure when the reader missed its bracket.
    if(!Number.isInteger(section.secondStart)){section.secondStart=section.firstEnd+1;section.secondEnd=section.secondStart;}
    return section.firstStart===section.end+1&&section.firstEnd>=section.firstStart&&section.secondStart===section.firstEnd+1&&section.secondEnd>=section.secondStart;
  });
}
// Keeps a repeat section consistent after one of its measures is edited: the first ending always follows the body,
// the second ending always follows the first, and every range stays at least one measure long.
export function normalizeRepeatSection(section,field,count) {
  const clamp=n=>Math.max(1,Math.min(count,Math.round(Number(n)||1)));
  for(const key of ['start','end','firstStart','firstEnd','secondStart','secondEnd'])if(section[key]!=null)section[key]=clamp(section[key]);
  const span=(from,to)=>Number.isInteger(section[from])&&Number.isInteger(section[to])?Math.max(1,section[to]-section[from]+1):1;
  if(!section.hasEndings){
    section.firstStart=section.firstEnd=section.secondStart=section.secondEnd=null;
    if(section.start>section.end){if(field==='end')section.start=section.end;else section.end=section.start;}
    return section;
  }
  const firstLength=span('firstStart','firstEnd'),secondLength=span('secondStart','secondEnd');
  const placeFirst=()=>{section.firstStart=section.end+1;section.firstEnd=section.firstStart+firstLength-1;};
  const placeSecond=()=>{section.secondStart=section.firstEnd+1;section.secondEnd=section.secondStart+secondLength-1;};
  if(field==='start'){if(section.start>section.end)section.end=section.start;placeFirst();placeSecond();}
  else if(field==='firstStart'){section.end=section.firstStart-1;if(section.end<section.start)section.start=section.end;if(section.firstEnd<section.firstStart)section.firstEnd=section.firstStart;placeSecond();}
  else if(field==='firstEnd'){if(section.firstEnd<section.firstStart)section.firstEnd=section.firstStart;placeSecond();}
  else if(field==='secondStart'){section.firstEnd=Math.max(section.firstStart,section.secondStart-1);section.secondStart=section.firstEnd+1;if(section.secondEnd<section.secondStart)section.secondEnd=section.secondStart;}
  else if(field==='secondEnd'){if(section.secondEnd<section.secondStart)section.secondEnd=section.secondStart;}
  else{if(section.end<section.start)section.start=section.end;placeFirst();placeSecond();}
  if(section.start<1||section.end<section.start||section.secondEnd>count){section.hasEndings=false;return normalizeRepeatSection(section,null,count);}
  return section;
}
export function stepPitch(pitch,direction=1) {
  const m=/^([A-G])([#bn]?)([0-8])$/.exec(pitch);
  if(!m) throw new Error('Only written pitches can be stepped; rests stay rests.');
  const letters='CDEFGAB',index=letters.indexOf(m[1]),up=direction>=0;
  const nextLetter=letters[(index+(up?1:6))%7],octave=Number(m[3])+(up&&m[1]==='B'?1:!up&&m[1]==='C'?-1:0);
  if(octave<0||octave>8) throw new Error('That step leaves the supported pitch range (A0 to C8).');
  return `${nextLetter}${m[2]}${octave}`;
}
// Moves a written pitch by staff steps (lines and spaces), keeping its accidental. A drag uses the distance
// moved, so it works the same whether the note was grabbed by its head or its stem.
export function dragPitch(pitch,steps,clef='treble') {
  const m=/^([A-G])([#bn]?)([0-8])$/.exec(pitch);
  if(!m) throw new Error('Only written pitches can be dragged; rests stay rests.');
  const letters='CDEFGAB',from=letters.indexOf(m[1])+7*Number(m[3]),bottom=clef==='bass'?18:clef==='alto'?24:30;
  // Stay within the ledger lines the staff has room for, unless the note already started beyond them.
  const to=Math.max(Math.min(bottom-7,from),Math.min(Math.max(bottom+12,from),from+Math.round(steps)));
  return `${letters[to%7]}${m[2]}${Math.floor(to/7)}`;
}
const TITLE_INSTRUMENT=/^(?:(?:\d+(?:st|nd|rd|th)?|solo|first|second|third|bass|tenor|alto|soprano|baritone|french|english|contra|piccolo|[a-g](?:b|#|♭|♯| ?flat)?)\s+)*(?:piccolo|flute|oboe|clarinet|bassoon|contrabassoon|sax|saxophone|trumpet|cornet|flugelhorn|horn|trombone|euphonium|baritone|tuba|sousaphone|bass|voice|violin|viola|cello|piano|percussion|drums?|timpani|conductor|score)s?(?:\s+(?:in\s+)?[a-g](?:b|#|♭|♯| ?flat)?)?(?:\s+(?:\d+|i{1,3}|iv))?(?:\s+(?:treble|bass) clef)?$/i;
const TITLE_CREDIT=/^(?:arr|arranged|arranger|comp|composed|composer|words|lyrics|lyricist|music|transcribed|trans|edited|ed|by|copyright|©|\(c\)|page|www|http)\b|^©|\barr\s*[.:;]|\barranged by\b/i;
const TITLE_TEMPO=/^(?:largo|lento|adagio|andante|andantino|moderato|allegretto|allegro|vivace|presto|maestoso|marcia|tempo|rit|swing|slowly|fast)\b|[♩♪=]\s*\d+|\bbpm\b/i;
// Chooses the printed title from the text above the first staff: the largest lettering that isn't an
// instrument name, credit or tempo mark, preferring centred text. Lines are {text,x,y,w,h} on a page of `width`.
export function pickTitle(lines,width) {
  const tidy=text=>String(text||'').replace(/\s+/g,' ').replace(/^[\s\-–—_.,:;|]+|[\s\-–—_,:;|]+$/g,'');
  const usable=(Array.isArray(lines)?lines:[]).map(line=>({...line,text:tidy(line?.text)})).filter(line=>line.text&&[line.x,line.y,line.w,line.h].every(Number.isFinite)&&line.h>0).sort((a,b)=>a.x-b.x);
  // Text readers split a title at wide gaps; rejoin neighbours of the same size on the same row.
  const rows=[];
  for(const line of usable){
    const left=rows.find(row=>{const gap=line.x-(row.x+row.w),size=Math.max(row.h,line.h);return Math.min(row.h,line.h)/size>.75&&Math.abs(row.y+row.h/2-line.y-line.h/2)<size*.4&&gap>-size*.5&&gap<size*1.2;});
    if(left){left.text+=` ${line.text}`;const top=Math.min(left.y,line.y);left.h=Math.max(left.y+left.h,line.y+line.h)-top;left.y=top;left.w=line.x+line.w-left.x;}
    else rows.push({...line});
  }
  const titles=rows.filter(({text})=>(text.match(/\p{L}/gu)||[]).length>=2&&!TITLE_INSTRUMENT.test(text.replace(/[.,:()]/g,' ').replace(/\s+/g,' ').trim())&&!TITLE_CREDIT.test(text)&&!TITLE_TEMPO.test(text));
  if(!titles.length)return '';
  const tallest=Math.max(...titles.map(row=>row.h)),score=row=>row.h/tallest+(width>0?.35*(1-Math.min(1,Math.abs(row.x+row.w/2-width/2)/(width/2))):0);
  return titles.reduce((best,row)=>score(row)>score(best)?row:best).text.slice(0,80);
}
// A file name can stand in for a title the reader could not see, unless it is a camera or scanner name.
export function titleFromFilename(name) {
  const text=String(name||'').replace(/\.[a-z0-9]{2,9}$/i,'').replace(/-crop$/i,'').replace(/[_\-.]+/g,' ').replace(/\s+/g,' ').trim();
  if((text.match(/\p{L}/gu)||[]).length<3||/\d{5,}/.test(text)||/^(?:img|image|dsc|dcim|pxl|photo|picture|pic|scan|scanned|screenshot|whatsapp|document|doc|untitled|download|file|page|camera|homr|solfa studio)\b/i.test(text))return '';
  return (text===text.toLowerCase()?text[0].toUpperCase()+text.slice(1):text).slice(0,80);
}
// Puts a title into MusicXML, so the downloaded file carries the same title as the screen.
export function withWorkTitle(xml,title) {
  const safe=String(title).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])),tag=`<work-title>${safe}</work-title>`;
  if(/<work-title\b/.test(xml))return xml.replace(/<work-title\b[^>]*?(?:\/>|>[\s\S]*?<\/work-title>)/,()=>tag);
  return xml.replace(/<score-partwise\b[^>]*>(?:\s*<work\s*\/>)?/,open=>`${open.replace(/\s*<work\s*\/>$/,'')}<work>${tag}</work>`);
}
export function cycleAccidental(pitch) {
  const m=/^([A-G])([#bn]?)([0-8])$/.exec(pitch);
  if(!m) throw new Error('Only written pitches change accidentals; rests stay rests.');
  const next={'':'b',b:'#',n:'#','#':''}[m[2]];
  return `${m[1]}${next}${m[3]}`;
}
const SCALE_STEPS={major:[0,2,4,5,7,9,11],minor:[0,2,3,5,7,8,10]};
// Ascending scale spelled from the tonic letter, so each letter appears once per octave (F# major has E#, not F).
// Throws when a note would need a double accidental, which the pitch format cannot express.
export function scalePitches(tonic,mode,startOctave,octaves=1){
  if(!TONICS.includes(tonic)||!SCALE_STEPS[mode])throw new Error('Choose a supported key and mode.');
  if(!Number.isInteger(startOctave)||![1,2].includes(octaves))throw new Error('Choose a start octave and one or two octaves.');
  const tonicMidi=pitchMidi(`${tonic}${startOctave}`),tonicIndex=LETTERS.indexOf(tonic[0]);
  return Array.from({length:octaves*7+1},(_,degree)=>{
    const letterIndex=tonicIndex+degree,letter=LETTERS[letterIndex%7],octave=startOctave+Math.floor(letterIndex/7);
    const target=tonicMidi+SCALE_STEPS[mode][degree%7]+12*Math.floor(degree/7);
    const alteration=target-((octave+1)*12+NATURAL[letter]);
    if(Math.abs(alteration)>1)throw new Error(`${tonic} ${mode} needs double accidentals. Choose its enharmonic key.`);
    const pitch=`${letter}${alteration===1?'#':alteration===-1?'b':''}${octave}`;
    pitchMidi(pitch);
    return pitch;
  });
}
// Practical written range for the three-valve or seven-position fingering model:
// from partial 2 lowered six semitones up to partial 8 (partial 12 for horn, which plays higher in its series).
// Flute and clarinet: the basic (first-listed) fingerings of The Woodwind Fingering Guide charts
// (wfg.woodwind.org/flute/fl_bas_1-3.html, wfg.woodwind.org/clarinet/cl_bas_1-2.html), by written pitch.
// Flute: [thumb 'B'|'Bb'|'', left fingers, G♯ key, right fingers, right pinky key, trill key].
const FLUTE_CHART={
  60:['B',[1,2,3],0,[1,2,3],'C',''],61:['B',[1,2,3],0,[1,2,3],'C♯',''],62:['B',[1,2,3],0,[1,2,3],'',''],63:['B',[1,2,3],0,[1,2,3],'D♯',''],
  64:['B',[1,2,3],0,[1,2],'D♯',''],65:['B',[1,2,3],0,[1],'D♯',''],66:['B',[1,2,3],0,[3],'D♯',''],67:['B',[1,2,3],0,[],'D♯',''],
  68:['B',[1,2,3],1,[],'D♯',''],69:['B',[1,2],0,[],'D♯',''],70:['B',[1],0,[1],'D♯',''],71:['B',[1],0,[],'D♯',''],
  72:['',[1],0,[],'D♯',''],73:['',[],0,[],'D♯',''],74:['B',[2,3],0,[1,2,3],'',''],75:['B',[2,3],0,[1,2,3],'D♯',''],
  76:['B',[1,2,3],0,[1,2],'D♯',''],77:['B',[1,2,3],0,[1],'D♯',''],78:['B',[1,2,3],0,[3],'D♯',''],79:['B',[1,2,3],0,[],'D♯',''],
  80:['B',[1,2,3],1,[],'D♯',''],81:['B',[1,2],0,[],'D♯',''],82:['B',[1],0,[1],'D♯',''],83:['B',[1],0,[],'D♯',''],
  84:['',[1],0,[],'D♯',''],85:['',[],0,[],'D♯',''],86:['B',[2,3],0,[],'D♯',''],87:['B',[1,2,3],1,[1,2,3],'D♯',''],
  88:['B',[1,2],0,[1,2],'D♯',''],89:['B',[1,3],0,[1],'D♯',''],90:['B',[1,3],0,[3],'D♯',''],91:['',[1,2,3],0,[],'D♯',''],
  92:['',[2,3],1,[],'D♯',''],93:['B',[2],0,[1],'D♯',''],94:['B',[],0,[1],'','D trill'],95:['B',[1,3],0,[],'','D♯ trill'],
  96:['',[1,2,3],1,[1],'','']
};
// Clarinet: [thumb hole closed, register key, left fingers, left side key, left pinky key, right fingers, right pinky key, side key].
const CLARINET_CHART={
  52:[1,0,[1,2,3],'','E/B',[1,2,3],'',''],53:[1,0,[1,2,3],'','',[1,2,3],'F/C',''],54:[1,0,[1,2,3],'','F♯/C♯',[1,2,3],'',''],55:[1,0,[1,2,3],'','',[1,2,3],'',''],
  56:[1,0,[1,2,3],'','',[1,2,3],'A♭/E♭',''],57:[1,0,[1,2,3],'','',[1,2],'',''],58:[1,0,[1,2,3],'','',[1],'',''],59:[1,0,[1,2,3],'','',[2],'',''],
  60:[1,0,[1,2,3],'','',[],'',''],61:[1,0,[1,2,3],'','C♯/G♯',[],'',''],62:[1,0,[1,2],'','',[],'',''],63:[1,0,[1,2],'','',[],'','E♭/B♭ side key'],
  64:[1,0,[1],'','',[],'',''],65:[1,0,[],'','',[],'',''],66:[0,0,[1],'','',[],'',''],67:[0,0,[],'','',[],'',''],
  68:[0,0,[],'G♯','',[],'',''],69:[0,0,[],'A','',[],'',''],70:[0,1,[],'A','',[],'',''],71:[1,1,[1,2,3],'','E/B',[1,2,3],'',''],
  72:[1,1,[1,2,3],'','',[1,2,3],'F/C',''],73:[1,1,[1,2,3],'','F♯/C♯',[1,2,3],'',''],74:[1,1,[1,2,3],'','',[1,2,3],'',''],75:[1,1,[1,2,3],'','',[1,2,3],'A♭/E♭',''],
  76:[1,1,[1,2,3],'','',[1,2],'',''],77:[1,1,[1,2,3],'','',[1],'',''],78:[1,1,[1,2,3],'','',[2],'',''],79:[1,1,[1,2,3],'','',[],'',''],
  80:[1,1,[1,2,3],'','C♯/G♯',[],'',''],81:[1,1,[1,2],'','',[],'',''],82:[1,1,[1,2],'','',[],'','E♭/B♭ side key'],83:[1,1,[1],'','',[],'',''],
  84:[1,1,[],'','',[],'','']
};
export function fluteFingering(writtenMidi,{piccolo=false}={}){
  const entry=FLUTE_CHART[writtenMidi];
  if(!entry||(piccolo&&writtenMidi<62))return null;
  const [thumb,left,gSharp,right,pinky,trill]=entry,extras=[...(gSharp?['G♯ key (left pinky)']:[]),...(pinky?[`${pinky} key (right pinky)`]:[]),...(trill?[`${trill} key`]:[])];
  const parts=[thumb?`Thumb ${thumb}`:'',left.length?`L ${left.join(' ')}`:'',right.length?`R ${right.join(' ')}`:'',...extras].filter(Boolean);
  return {thumb,left,right,extras,label:parts.length?parts.join(' · '):'All open'};
}
export function clarinetFingering(writtenMidi){
  const entry=CLARINET_CHART[writtenMidi];
  if(!entry)return null;
  const [thumb,register,left,side,leftPinky,right,rightPinky,sideKey]=entry;
  const extras=[...(side?[`${side} key (left side)`]:[]),...(leftPinky?[`${leftPinky} key (left pinky)`]:[]),...(rightPinky?[`${rightPinky} key (right pinky)`]:[]),...(sideKey?[sideKey]:[])];
  const parts=[thumb?'Thumb':'',register?'Register key':'',left.length?`L ${left.join(' ')}`:'',right.length?`R ${right.join(' ')}`:'',...extras].filter(Boolean);
  return {thumb:Boolean(thumb),register:Boolean(register),left,right,extras,label:parts.length?parts.join(' · '):'All open (open G)'};
}
const WOODWIND_CHARTS={piccolo:'flute',flute:'flute','alto-flute':'flute','clarinet-bb':'clarinet','clarinet-a':'clarinet','bass-clarinet-bb':'clarinet'};
export function woodwindChart(instrument){return WOODWIND_CHARTS[instrument?.id]||null;}
export function brassRange(instrument){
  if(instrument?.mechanism==='sax')return {low:58,high:89};
  if(woodwindChart(instrument)==='flute')return {low:instrument.id==='piccolo'?62:60,high:96};
  if(woodwindChart(instrument)==='clarinet')return {low:52,high:84};
  if(!instrument||!['valved','slide'].includes(instrument.mechanism)||!Number.isFinite(instrument.fundamental))throw new Error('Choose a brass instrument or saxophone.');
  const topPartial=/horn-f$/.test(instrument.id)?12:8;
  return {low:instrument.fundamental+6,high:Math.round(instrument.fundamental+12*Math.log2(topPartial))};
}
export function scaleStartOctaves(instrument,tonic,mode,octaves=1){
  const {low,high}=brassRange(instrument),result=[];
  for(let octave=0;octave<=7;octave++){
    let pitches;try{pitches=scalePitches(tonic,mode,octave,octaves);}catch{continue;}
    const midis=pitches.map(pitchMidi);
    if(midis[0]>=low&&midis.at(-1)<=high)result.push(octave);
  }
  return result;
}
// YIN pitch detection (de Cheveigné & Kawahara, 2002) for one monophonic voice.
// Returns {frequency, clarity} or null when the frame is too quiet or has no clear pitch.
export function detectPitch(samples,sampleRate,{minFrequency=30,maxFrequency=1600,threshold=.15,minRms=.008}={}){
  if(!samples||!Number.isFinite(sampleRate)||sampleRate<=0)throw new Error('Audio samples and a sample rate are required.');
  let rate=sampleRate,x=samples;
  // Halve the rate on 44.1/48 kHz input: four times less work, and brass fundamentals stay far below Nyquist.
  if(sampleRate>=32000){const half=new Float32Array(samples.length>>1);for(let i=0;i<half.length;i++)half[i]=(samples[2*i]+samples[2*i+1])/2;x=half;rate=sampleRate/2;}
  let energy=0;for(let i=0;i<x.length;i++)energy+=x[i]*x[i];
  if(Math.sqrt(energy/x.length)<minRms)return null;
  const window=x.length>>1,tauMax=Math.min(window-1,Math.floor(rate/minFrequency)),tauMin=Math.max(2,Math.floor(rate/maxFrequency));
  if(tauMax<=tauMin)return null;
  const normalized=new Float32Array(tauMax+1);normalized[0]=1;
  let runningSum=0;
  for(let tau=1;tau<=tauMax;tau++){
    let sum=0;for(let j=0;j<window;j++){const delta=x[j]-x[j+tau];sum+=delta*delta;}
    runningSum+=sum;normalized[tau]=runningSum?sum*tau/runningSum:1;
  }
  let tau=-1;
  for(let t=tauMin;t<=tauMax;t++){
    if(normalized[t]<threshold){while(t+1<=tauMax&&normalized[t+1]<normalized[t])t++;tau=t;break;}
  }
  if(tau<0)return null;
  const before=normalized[tau-1],at=normalized[tau],after=tau+1<=tauMax?normalized[tau+1]:at,curve=before+after-2*at;
  const refined=curve>0?tau+(before-after)/(2*curve):tau;
  return {frequency:rate/refined,clarity:Math.max(0,Math.min(1,1-at))};
}
// Nearest equal-tempered MIDI note and the offset in cents for a frequency.
export function frequencyToNote(frequency,a4=440){
  if(!Number.isFinite(frequency)||frequency<=0||!Number.isFinite(a4)||a4<=0)throw new Error('A positive frequency and reference pitch are required.');
  const exact=69+12*Math.log2(frequency/a4),midi=Math.round(exact);
  return {midi,cents:Math.round((exact-midi)*100)};
}
// Spell a MIDI note as a pitch string, with flats for flat keys and sharps otherwise.
export function midiToPitch(midi,preferFlats=false){
  if(!Number.isInteger(midi))throw new Error('A whole MIDI note number is required.');
  const names=preferFlats?['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B']:['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  return names[(midi%12+12)%12]+(Math.floor(midi/12)-1);
}
export function keyPrefersFlats(tonic,mode='major'){return keyFifths(tonic,mode)<0;}
