import test from 'node:test';
import assert from 'node:assert/strict';
import {fluteFingering,clarinetFingering,INSTRUMENTS,DYNAMIC_MARKS,dynamicVelocity,instrumentReference,pitchMidi,solfa,parseMelody,validateScore,measureInfo,multipleMeasureRests,brassPartials,brassFingering,repeatSectionsFromMeasureMarkers,scoreToMusicXml,stepPitch,cycleAccidental,scalePitches,brassRange,scaleStartOctaves,saxFingering,LEGACY_INSTRUMENTS,detectPitch,frequencyToNote,midiToPitch,keyPrefersFlats,normalizeRepeatSection} from '../public/music.js';
const fixture={title:'Test brass part',tonic:'C',mode:'major',meter:'4/4',notes:parseMelody('E4 F4 G4')};
test('scientific pitch notation preserves enharmonic boundaries',()=>{
  assert.equal(pitchMidi('C4'),60);assert.equal(pitchMidi('A4'),69);
  assert.equal(pitchMidi('B#3'),60);assert.equal(pitchMidi('Cb4'),59);
  for(const bad of ['H4','C','C9','C#-1','<script>'])assert.throws(()=>pitchMidi(bad));
});
test('movable do respects tonic spelling and altered scale degrees',()=>{
  assert.deepEqual(['G4','A4','B4','C5','D5','E5','F#5'].map(n=>solfa(n,'G')),['do','re','mi','fa','sol','la','ti']);
  assert.equal(solfa('Eb4','C'),'me');assert.equal(solfa('D#4','C'),'ri');
  assert.equal(solfa('Bb4','Bb'),'do');assert.equal(solfa('Cb4','Cb'),'do');
  assert.deepEqual(['A4','B4','C5','D5','E5','F5','G5'].map(n=>solfa(n,'A')),['do','re','me','fa','sol','le','te']);
  assert.equal(solfa('R'),'rest');assert.equal(solfa('G4','G','fixed'),'sol');assert.equal(solfa('F#4','C','fixed'),'fa ♯');
});
test('rhythms and rests validate without silently accepting invalid tokens',()=>{
  const notes=parseMelody('C4:0.5 D4:0.5 R:1 E4:2');assert.equal(notes.reduce((s,n)=>s+n.beats,0),4);
  assert.equal(validateScore({...fixture,notes}).notes[2].pitch,'R');
  assert.throws(()=>validateScore({...fixture,notes:parseMelody('C4:0')}));
  assert.throws(()=>parseMelody('C4 rubbish'));
  assert.throws(()=>validateScore({...fixture,notes:[]}));
  assert.throws(()=>validateScore({...fixture,notes:[{pitch:'C4',beats:NaN}]}));
});
test('compound meter uses quarter-note units and changes measures correctly',()=>{
  assert.deepEqual(measureInfo(parseMelody('C4:1.5 D4:1.5 E4:1.5'),'6/8').map(n=>n.measure),[1,1,2]);
  assert.equal(fixture.notes.reduce((s,n)=>s+n.beats,0),3);
});
test('multiple-measure rests expand to full measures and keep following notes in place',()=>{
  const notes=[...multipleMeasureRests(2,3),{pitch:'C4',beats:1}];
  assert.deepEqual(notes.slice(0,2),[{pitch:'R',beats:3},{pitch:'R',beats:3}]);
  assert.equal(measureInfo(notes,'6/8')[2].measure,3);
  assert.throws(()=>multipleMeasureRests(513,4));
  assert.throws(()=>multipleMeasureRests(2,5));
});
test('brass partials follow the true harmonic series',()=>{
  assert.deepEqual(brassPartials(48).map(p=>p.written),[60,67,72,76,79,82,84]);
  assert.deepEqual(brassPartials(34).map(p=>p.written),[46,53,58,62,65,68,70]);
  assert.deepEqual(brassPartials(22).map(p=>p.written),[34,41,46,50,53,56,58]);
  assert.equal(brassPartials(48)[6].number,8);
});
test('valve and slide suggestions follow standard brass fingerings',()=>{
  assert.deepEqual(brassFingering(60,48),{offset:0,partial:2,error:0,label:'open'});
  assert.equal(brassFingering(71,48).label,'2');
  assert.equal(brassFingering(70,48).label,'1');
  assert.equal(brassFingering(69,48).label,'1+2');
  assert.equal(brassFingering(68,48).label,'2+3');
  assert.equal(brassFingering(62,48).label,'1+3');
  assert.equal(brassFingering(61,48).label,'1+2+3');
  assert.equal(brassFingering(62,34).offset,0);
  assert.equal(brassFingering(60,34).offset,2);
  assert.equal(brassFingering(71,48).partial,4);
});
test('MusicXML export writes valid structure, keys and note data',()=>{
  const xml=scoreToMusicXml({...fixture,tonic:'Bb',clef:'treble',instrument:'Trumpet in B♭',notes:parseMelody('Bb4:1 C5:0.5 R:1.5 F#4:2')});
  assert.match(xml,/<work-title>Test brass part<\/work-title>/);
  assert.match(xml,/<part-name>Trumpet in B♭<\/part-name>/);
  assert.match(xml,/<fifths>-2<\/fifths><mode>major<\/mode>/);
  assert.match(xml,/<clef><sign>G<\/sign><line>2<\/line><\/clef>/);
  assert.match(xml,/<measure number="1"><attributes><divisions>4<\/divisions>/);
  assert.match(xml,/<step>B<\/step><alter>-1<\/alter><octave>4<\/octave><\/pitch><duration>4<\/duration><type>quarter<\/type>/);
  assert.match(xml,/<step>C<\/step><octave>5<\/octave><\/pitch><duration>2<\/duration><type>eighth<\/type>/);
  assert.match(xml,/<rest\/><duration>6<\/duration><type>quarter<\/type><dot\/>/);
  assert.match(xml,/<step>F<\/step><alter>1<\/alter><octave>4<\/octave><\/pitch><duration>8<\/duration><type>half<\/type>/);
  const noClef=scoreToMusicXml({...fixture,clef:'unknown'});
  assert.doesNotMatch(noClef,/<clef>/);
  assert.match(scoreToMusicXml({...fixture,title:'A & B <check>'}),/<work-title>A &amp; B &lt;check&gt;<\/work-title>/);
  assert.throws(()=>scoreToMusicXml({...fixture,tonic:'H'}));
});
test('MusicXML export preserves repeat barlines and endings',()=>{
  const section={start:1,end:2,hasEndings:true,firstStart:3,firstEnd:4,secondStart:5,secondEnd:6};
  const xml=scoreToMusicXml({...fixture,meter:'4/4',notes:Array.from({length:24},()=>({pitch:'C4',beats:1}))},[section]);
  assert.match(xml,/repeat direction="forward"/);
  assert.match(xml,/repeat direction="backward"/);
  assert.match(xml,/ending number="1" type="start">1.<\/ending>/);
  assert.match(xml,/ending number="2" type="discontinue">2.<\/ending>/);
});
test('dynamic markings validate, export at their score position, and map to playback levels',()=>{
  const score=validateScore({...fixture,dynamics:[{at:1.5,mark:'MF'},{at:2,mark:'p'}]});
  assert.deepEqual(score.dynamics,[{at:1.5,mark:'mf'},{at:2,mark:'p'}]);
  assert.equal(dynamicVelocity('mf'),80);assert.equal(dynamicVelocity('p'),48);
  assert.ok(DYNAMIC_MARKS.includes('mf'));
  assert.throws(()=>validateScore({...fixture,dynamics:[{at:-1,mark:'mf'}]}));
  assert.throws(()=>validateScore({...fixture,dynamics:[{at:1,mark:'loud'}]}));
  const xml=scoreToMusicXml({...fixture,dynamics:score.dynamics});
  assert.match(xml,/<dynamics><mf\/><\/dynamics>/);
  assert.match(xml,/<dynamics><p\/><\/dynamics>/);
  assert.match(xml,/<offset>-2<\/offset>/);
});
test('catalog keeps only brass and woodwinds, with clef-specific low brass',()=>{
  const ids=INSTRUMENTS.map(instrument=>instrument.id),groups=new Set(INSTRUMENTS.map(instrument=>instrument.group));
  assert.deepEqual([...groups],['General','Brass','Woodwinds']);
  for(const id of ['clarinet-bb','alto-sax-eb','tenor-sax-bb','oboe','bassoon','flute','trumpet-bb','cornet-bb','french-horn-f','tenor-trombone','tenor-trombone-treble','euphonium-treble','euphonium-bass','baritone-treble','tuba-eb-treble','tuba-bb-treble','tuba-bb','tuba-eb','tuba-c'])assert.ok(ids.includes(id),`missing ${id}`);
  for(const id of ['violin','piano','timpani','harp','snare'])assert.ok(!ids.includes(id),`${id} should be removed`);
  for(const instrument of INSTRUMENTS)assert.ok(['treble','bass'].includes(instrument.clef),instrument.id);
  assert.equal(LEGACY_INSTRUMENTS['euphonium-bb'],'euphonium-treble');
});
test('only charted instruments get fingerings; others say so instead of inventing one',()=>{
  const byId=id=>INSTRUMENTS.find(instrument=>instrument.id===id);
  assert.equal(instrumentReference(byId('clarinet-bb'),62).type,'clarinet');
  assert.equal(instrumentReference(byId('flute'),62).type,'flute');
  // Oboe and bassoon are not charted yet, so they say so rather than invent a fingering.
  assert.equal(instrumentReference(byId('oboe'),62).type,'none');
  assert.equal(instrumentReference(byId('bassoon'),50).type,'none');
  assert.equal(instrumentReference(byId('clarinet-bb'),90).type,'none','above the charted clarinet range');
  assert.equal(instrumentReference(byId('alto-sax-eb'),62).type,'sax');
  assert.equal(instrumentReference(byId('euphonium-treble'),62).type,'valved');
});
test('saxophone chart covers written B♭3 to F6 with octave and palm keys',()=>{
  assert.deepEqual(saxFingering(62),{left:[1,2,3],right:[1,2,3],extras:[],octave:false,label:'L 1 2 3 · R 1 2 3'});
  assert.equal(saxFingering(67).label,'L 1 2 3');
  assert.equal(saxFingering(73).label,'open (no keys)');
  assert.equal(saxFingering(74).label,'Octave + L 1 2 3 · R 1 2 3');
  assert.equal(saxFingering(85).label,'Octave + open (no keys)');
  assert.equal(saxFingering(58).extras[0],'low B♭ (left pinky)');
  assert.deepEqual(saxFingering(89).extras,['palm D','palm E♭','palm F','side E']);
  assert.equal(saxFingering(57),null);assert.equal(saxFingering(90),null);
  for(let midi=58;midi<=89;midi++)assert.ok(saxFingering(midi),`no fingering for ${midi}`);
});
test('repeat markers follow printed MusicXML: the end-repeat sign sits inside the first ending',()=>{
  const bars=(n,extra)=>Array.from({length:n},(_,i)=>({number:i+1,forward:false,backward:false,endings:[],...(extra[i+1]||{})}));
  // Layout of the trombone sample: |: 17 ... |1. 40 :|2. 41 | |: 42 ... |1. 49 50 :|2. 51 52 ||
  const sections=repeatSectionsFromMeasureMarkers(bars(52,{
    17:{forward:true},
    40:{backward:true,endings:[{number:1,type:'start'},{number:1,type:'stop'}]},
    41:{endings:[{number:2,type:'start'},{number:2,type:'stop'}]},
    42:{forward:true},
    49:{endings:[{number:1,type:'start'}]},
    50:{backward:true,endings:[{number:1,type:'stop'}]},
    51:{endings:[{number:2,type:'start'}]},
    52:{endings:[{number:2,type:'stop'}]}
  }));
  assert.deepEqual(sections,[
    {start:17,end:39,hasEndings:true,firstStart:40,firstEnd:40,secondStart:41,secondEnd:41},
    {start:42,end:48,hasEndings:true,firstStart:49,firstEnd:50,secondStart:51,secondEnd:52}
  ]);
  // Plain repeats.
  assert.deepEqual(repeatSectionsFromMeasureMarkers([{number:2,forward:true,backward:false},{number:5,forward:false,backward:true}]),
    [{start:2,end:5,hasEndings:false,firstStart:null,firstEnd:null,secondStart:null,secondEnd:null}]);
  assert.deepEqual(repeatSectionsFromMeasureMarkers([{number:1,forward:false,backward:false},{number:3,forward:false,backward:true}]),
    [{start:1,end:3,inferredStart:1,hasEndings:false,firstStart:null,firstEnd:null,secondStart:null,secondEnd:null}]);
  // A first ending whose second-ending bracket was not read still gets a one-measure second ending.
  assert.deepEqual(repeatSectionsFromMeasureMarkers(bars(8,{1:{forward:true},4:{backward:true,endings:[{number:1,type:'start'},{number:1,type:'stop'}]}})),
    [{start:1,end:3,hasEndings:true,firstStart:4,firstEnd:4,secondStart:5,secondEnd:5}]);
  // The legacy single `ending` field still works.
  assert.equal(repeatSectionsFromMeasureMarkers([{number:1,forward:true},{number:3,backward:true,ending:{number:1,type:'start'}},{number:4,ending:{number:2,type:'start'}}])[0].secondStart,4);
});
test('editing one repeat measure keeps the body, first ending and second ending in order',()=>{
  const fresh=()=>({start:17,end:39,hasEndings:true,firstStart:40,firstEnd:40,secondStart:41,secondEnd:41});
  let s=fresh();s.firstStart=38;normalizeRepeatSection(s,'firstStart',52);
  assert.deepEqual(s,{start:17,end:37,hasEndings:true,firstStart:38,firstEnd:40,secondStart:41,secondEnd:41});
  s=fresh();s.end=30;normalizeRepeatSection(s,'end',52);
  assert.deepEqual(s,{start:17,end:30,hasEndings:true,firstStart:31,firstEnd:31,secondStart:32,secondEnd:32});
  s=fresh();s.secondEnd=43;normalizeRepeatSection(s,'secondEnd',52);assert.equal(s.secondEnd,43);
  s=fresh();s.secondStart=43;normalizeRepeatSection(s,'secondStart',52);
  assert.deepEqual([s.firstStart,s.firstEnd,s.secondStart,s.secondEnd],[40,42,43,43]);
  s=fresh();s.end=51;normalizeRepeatSection(s,'end',52); // no room for endings any more
  assert.deepEqual([s.start,s.end,s.hasEndings,s.firstStart],[17,51,false,null]);
  s={start:10,end:12,hasEndings:false};s.start=20;normalizeRepeatSection(s,'start',52);assert.deepEqual([s.start,s.end],[20,20]);
});
test('end-repeats with no readable start sign repeat from after the previous repeat, not from measure 1',()=>{
  // homr's reading of the trombone sample: end-repeat signs at 41 and 51, both start signs missed.
  const markers=Array.from({length:52},(_,i)=>({number:i+1,forward:false,backward:i+1===41||i+1===51}));
  const sections=repeatSectionsFromMeasureMarkers(markers);
  assert.deepEqual(sections.map(({start,end,inferredStart})=>({start,end,inferredStart})),[{start:1,end:41,inferredStart:1},{start:42,end:51,inferredStart:42}]);
  // A printed start sign is never marked as inferred.
  const printed=repeatSectionsFromMeasureMarkers([{number:17,forward:true},{number:41,backward:true},{number:43,forward:true},{number:51,backward:true}]);
  assert.deepEqual(printed.map(({start,end,inferredStart})=>({start,end,inferredStart})),[{start:17,end:41,inferredStart:undefined},{start:43,end:51,inferredStart:undefined}]);
});
test('per-note helpers step diatonically and cycle accidentals without breaking spelling',()=>{
  assert.equal(stepPitch('B4',1),'C5');assert.equal(stepPitch('C4',-1),'B3');
  assert.equal(stepPitch('C#4',1),'D#4');assert.equal(stepPitch('G4',-1),'F4');
  assert.equal(stepPitch('Bb3',1),'Cb4');assert.equal(stepPitch('E5',-1),'D5');
  assert.throws(()=>stepPitch('C0',-1));assert.throws(()=>stepPitch('R'));
  assert.equal(cycleAccidental('F4'),'Fb4');assert.equal(cycleAccidental('Fb4'),'F#4');assert.equal(cycleAccidental('F#4'),'F4');
  assert.equal(cycleAccidental('Bb4'),'B#4');assert.throws(()=>cycleAccidental('R'));
  pitchMidi(cycleAccidental(stepPitch('Bb4',1)));
});
test('scales are spelled from the tonic letter with one letter per degree',()=>{
  assert.deepEqual(scalePitches('C','major',4),['C4','D4','E4','F4','G4','A4','B4','C5']);
  assert.deepEqual(scalePitches('F#','major',3),['F#3','G#3','A#3','B3','C#4','D#4','E#4','F#4']);
  assert.deepEqual(scalePitches('Cb','major',4),['Cb4','Db4','Eb4','Fb4','Gb4','Ab4','Bb4','Cb5']);
  assert.deepEqual(scalePitches('A','minor',3),['A3','B3','C4','D4','E4','F4','G4','A4']);
  assert.equal(scalePitches('Bb','major',2,2).length,15);
  assert.equal(scalePitches('Bb','major',2,2).at(-1),'Bb4');
  assert.deepEqual(scalePitches('C','minor',4).map(pitch=>solfa(pitch,'C')),['do','re','me','fa','sol','le','te','do']);
  assert.throws(()=>scalePitches('Db','minor',4),/double accidentals/);
  assert.throws(()=>scalePitches('H','major',4));
});
test('brass ranges and start octaves keep scales playable on the fingering model',()=>{
  const byId=id=>INSTRUMENTS.find(item=>item.id===id);
  assert.deepEqual(brassRange(byId('trumpet-bb')),{low:54,high:84});
  assert.deepEqual(brassRange(byId('tenor-trombone')),{low:40,high:70});
  assert.deepEqual(scaleStartOctaves(byId('trumpet-bb'),'C','major'),[4,5]);
  assert.deepEqual(scaleStartOctaves(byId('tenor-trombone'),'Bb','major',2),[2]);
  assert.deepEqual(scaleStartOctaves(byId('tenor-trombone'),'C','major',2),[]);
  assert.deepEqual(brassRange(byId('flute')),{low:60,high:96});
  assert.deepEqual(brassRange(byId('clarinet-bb')),{low:52,high:84});
  assert.throws(()=>brassRange(byId('oboe')));
});
test('euphonium, tuba and trombone fingerings follow the clef their part is written in',()=>{
  const byId=id=>INSTRUMENTS.find(item=>item.id===id),ref=(id,midi)=>instrumentReference(byId(id),midi).value;
  // Treble-clef brass-band parts finger like a trumpet: written C4 open, D4 1+3, E4 1+2.
  for(const id of ['euphonium-treble','baritone-treble','tuba-eb-treble','tuba-bb-treble','trumpet-bb']){assert.equal(ref(id,60),'open',id);assert.equal(ref(id,62),'1+3',id);assert.equal(ref(id,64),'1+2',id);}
  // Bass-clef concert parts: B♭ instruments open on B♭ and F, E♭ tuba on E♭ and B♭, C tuba on C and G.
  assert.equal(ref('euphonium-bass',46),'open');assert.equal(ref('euphonium-bass',53),'open');assert.equal(ref('euphonium-bass',48),'1+3');
  assert.equal(ref('tuba-bb',34),'open');assert.equal(ref('tuba-bb',41),'open');
  assert.equal(ref('tuba-eb',39),'open');assert.equal(ref('tuba-eb',46),'open');
  assert.equal(ref('tuba-c',36),'open');assert.equal(ref('tuba-c',43),'open');
  // Treble trombone: written C4 sounds B♭2 in 1st position; written D4 sounds C3 in 6th.
  assert.equal(ref('tenor-trombone-treble',60),'1');assert.equal(ref('tenor-trombone-treble',62),'6');
  assert.equal(ref('tenor-trombone',48),'6');
  assert.equal(ref('french-horn-f',60),'open');
});
const synth=(frequency,{sampleRate=48000,length=4096,harmonics=[1],noise=0,amplitude=.4}={})=>{
  const samples=new Float32Array(length);let seed=7;
  for(let i=0;i<length;i++){let value=0;harmonics.forEach((weight,h)=>{value+=weight*Math.sin(2*Math.PI*frequency*(h+1)*i/sampleRate);});seed=(seed*16807)%2147483647;samples[i]=amplitude*value/harmonics.length+noise*(seed/2147483647-.5);}
  return samples;
};
test('pitch detection finds brass fundamentals across the range',()=>{
  for(const frequency of [41.2,58.27,116.54,233.08,440,466.16,987.77]){
    const brassy=synth(frequency,{harmonics:[1,.9,.8,.6,.45,.3,.2],noise:.02});
    const result=detectPitch(brassy,48000);
    assert.ok(result,`no pitch at ${frequency}`);
    assert.ok(Math.abs(1200*Math.log2(result.frequency/frequency))<5,`${frequency} read as ${result.frequency}`);
  }
  // A weak fundamental with strong upper partials must not jump up an octave.
  const weakFundamental=detectPitch(synth(110,{harmonics:[.35,1,.9,.7,.5],sampleRate:44100}),44100);
  assert.ok(Math.abs(1200*Math.log2(weakFundamental.frequency/110))<5);
  assert.equal(detectPitch(new Float32Array(4096),48000),null);
  assert.equal(detectPitch(synth(440,{amplitude:0,noise:.3}),48000),null);
});
test('frequencies map to the nearest note with cents and key-aware spelling',()=>{
  assert.deepEqual(frequencyToNote(440),{midi:69,cents:0});
  assert.deepEqual(frequencyToNote(445),{midi:69,cents:20});
  assert.deepEqual(frequencyToNote(452),{midi:69,cents:47});assert.deepEqual(frequencyToNote(455),{midi:70,cents:-42});
  assert.deepEqual(frequencyToNote(442,442),{midi:69,cents:0});
  assert.equal(midiToPitch(70,true),'Bb4');assert.equal(midiToPitch(70),'A#4');assert.equal(midiToPitch(60),'C4');
  assert.equal(keyPrefersFlats('F'),true);assert.equal(keyPrefersFlats('D'),false);assert.equal(keyPrefersFlats('D','minor'),true);
  assert.throws(()=>frequencyToNote(0));
});
test('source bar numbers survive misread rhythms instead of shifting every later bar',async()=>{
  const {measureInfo,normalizeBars,parseMelody,melodyText,measureAt,measureStarts,validateScore}=await import('../public/music.js');
  // homr reads a 4-beat whole rest in each of the first two 2/4 bars; counting beats would turn them into four bars.
  const notes=[{pitch:'R',beats:4,bar:1},{pitch:'R',beats:4,bar:2},{pitch:'G3',beats:1,bar:3},{pitch:'G3',beats:1,bar:3},{pitch:'F3',beats:2,bar:4}];
  assert.deepEqual(measureInfo(notes,'2/4').map(l=>l.measure),[1,2,3,3,4]);
  assert.deepEqual(measureInfo(notes,'2/4').map(l=>l.beat),[1,1,1,2,1]);
  assert.deepEqual(measureInfo(notes.map(({bar,...n})=>n),'2/4').map(l=>l.measure),[1,3,5,5,6]); // the old drift
  assert.deepEqual(measureStarts(notes,'2/4'),[0,4,8,10]);
  assert.deepEqual(measureAt(notes,'2/4',9),{measure:3,offset:1});
  // Inserted notes without a bar join the previous note's bar; deleted bars are not renumbered.
  const edited=normalizeBars([{pitch:'C4',beats:1,bar:5},{pitch:'R',beats:1},{pitch:'D4',beats:1,bar:7}]);
  assert.deepEqual(edited.map(n=>n.bar),[5,5,7]);
  // validateScore keeps bars; the editor text round-trips them with "|".
  const score=validateScore({title:'T',tonic:'C',mode:'major',meter:'2/4',notes});
  assert.equal(melodyText(score.notes),'R:4 | R:4 | G3:1 G3:1 | F3:2');
  assert.deepEqual(parseMelody(melodyText(score.notes)).map(n=>n.bar),[1,2,3,3,4]);
  assert.equal(parseMelody('C4:1 D4:1').some(n=>'bar' in n),false);
});
test('printed system breaks are kept, cleaned and exported',()=>{
  const base={title:'T',tonic:'C',mode:'major',meter:'2/4',notes:parseMelody('C4:2 D4:2 E4:2 F4:2')};
  assert.deepEqual(validateScore({...base,systemBreaks:[3,3,1,'2',2.5,-4,2]}).systemBreaks,[2,3]);
  assert.deepEqual(validateScore(base).systemBreaks,[]);
  const xml=scoreToMusicXml({...base,systemBreaks:[3]});
  assert.match(xml,/<measure number="3"><print new-system="yes"\/>/);
  assert.equal((xml.match(/<print /g)||[]).length,1);
});

test('flute chart: standard Boehm fingerings by written pitch',()=>{
  assert.equal(fluteFingering(60).label,'Thumb B · L 1 2 3 · R 1 2 3 · C key (right pinky)');
  assert.equal(fluteFingering(62).label,'Thumb B · L 1 2 3 · R 1 2 3','low D leaves the D♯ key closed');
  assert.equal(fluteFingering(66).label,'Thumb B · L 1 2 3 · R 3 · D♯ key (right pinky)','F♯ uses the right ring finger');
  assert.equal(fluteFingering(70).label,'Thumb B · L 1 · R 1 · D♯ key (right pinky)');
  assert.equal(fluteFingering(73).label,'D♯ key (right pinky)');
  assert.equal(fluteFingering(74).label,'Thumb B · L 2 3 · R 1 2 3','middle D lifts the left index finger');
  assert.equal(fluteFingering(96).label,'L 1 2 3 · R 1 · G♯ key (left pinky)');
  assert.equal(fluteFingering(59),null);assert.equal(fluteFingering(97),null);
  assert.equal(fluteFingering(60,{piccolo:true}),null,'the piccolo has no low C');
});
test('clarinet chart: chalumeau, throat tones and clarion by written pitch',()=>{
  assert.equal(clarinetFingering(52).label,'Thumb · L 1 2 3 · R 1 2 3 · E/B key (left pinky)');
  assert.equal(clarinetFingering(67).label,'All open (open G)');
  assert.equal(clarinetFingering(69).label,'A key (left side)');
  assert.equal(clarinetFingering(70).label,'Register key · A key (left side)');
  assert.equal(clarinetFingering(71).label,'Thumb · Register key · L 1 2 3 · R 1 2 3 · E/B key (left pinky)');
  assert.equal(clarinetFingering(84).label,'Thumb · Register key');
  assert.equal(clarinetFingering(51),null);assert.equal(clarinetFingering(85),null);
});
