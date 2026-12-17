import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMelody,melodyText,validateScore,measureInfo,scoreToMusicXml,canonicalBeats,isTriplet,writtenBeats,tripletGroups,barLabel,playbackMeasures,jumpProblem} from '../public/music.js';
import {engrave} from '../public/engraving.js';
const base={title:'T',tonic:'C',mode:'major',meter:'4/4'};
const count=(text,needle)=>(text.match(new RegExp(needle,'g'))||[]).length;

test('triplets: three in the time of two, typed as fractions and stored exactly',()=>{
  assert.equal(canonicalBeats(.333),1/3);
  assert.equal(canonicalBeats(.7),undefined);
  const notes=parseMelody('C4:1/3 D4:1/3 E4:1/3 F4:1 G4:2/3 A4:1/3 B4:1 C5:1');
  const score=validateScore({...base,notes});
  assert.ok(isTriplet(score.notes[0].beats));
  assert.equal(writtenBeats(1/3),.5);assert.equal(writtenBeats(2/3),1);assert.equal(writtenBeats(1),1);
  assert.deepEqual(measureInfo(score.notes,'4/4').map(item=>item.measure),[1,1,1,1,1,1,1,2]);
  assert.equal(melodyText(score.notes),'C4:1/3 D4:1/3 E4:1/3 F4:1 G4:2/3 A4:1/3 B4:1 C5:1');
  assert.deepEqual(tripletGroups(score.notes),[{start:0,end:2},{start:4,end:5}]);
});

test('triplets export with 12 divisions, time modification and tuplet brackets',()=>{
  const xml=scoreToMusicXml({...base,notes:parseMelody('C4:1/3 D4:1/3 E4:1/3 F4:1 G4:2')});
  assert.match(xml,/<divisions>12<\/divisions>/);
  assert.match(xml,/<step>C<\/step><octave>4<\/octave><\/pitch><duration>4<\/duration><type>eighth<\/type><time-modification><actual-notes>3<\/actual-notes><normal-notes>2<\/normal-notes><\/time-modification><notations><tuplet type="start"\/><\/notations>/);
  assert.equal(count(xml,'<tuplet type="stop"/>'),1);
  assert.match(xml,/<step>F<\/step><octave>4<\/octave><\/pitch><duration>12<\/duration><type>quarter<\/type>/);
  // Scores without triplets keep 4 divisions.
  assert.match(scoreToMusicXml({...base,notes:parseMelody('C4 D4')}),/<divisions>4<\/divisions>/);
});

test('ties join two notes of the same pitch and survive export',()=>{
  const score=validateScore({...base,notes:parseMelody('G4:2~ G4:1 A4:1~ B4:1 C5:1~')});
  assert.equal(score.notes[0].tie,true);
  assert.equal(score.notes[2].tie,undefined,'a tie to a different pitch is dropped');
  assert.equal(score.notes[4].tie,undefined,'the last note cannot be tied');
  assert.equal(melodyText(score.notes),'G4:2~ G4:1 A4:1 B4:1 C5:1');
  // Enharmonic spellings of one pitch can be tied.
  assert.equal(validateScore({...base,notes:parseMelody('F#4:1~ Gb4:1')}).notes[0].tie,true);
  const xml=scoreToMusicXml(score);
  assert.match(xml,/<duration>8<\/duration><tie type="start"\/><type>half<\/type><notations><tied type="start"\/><\/notations>/);
  assert.match(xml,/<duration>4<\/duration><tie type="stop"\/><type>quarter<\/type><notations><tied type="stop"\/><\/notations>/);
});

test('a pickup bar is unnumbered and exported as measure 0',()=>{
  const notes=[{pitch:'G4',beats:1,bar:1},{pitch:'C5',beats:4,bar:2},{pitch:'D5',beats:4,bar:3}];
  const score=validateScore({...base,notes,pickup:true});
  assert.equal(score.pickup,true);
  assert.equal(barLabel(score,1),'pickup');assert.equal(barLabel(score,2),'1');assert.equal(barLabel(score,3),'2');
  assert.equal(barLabel({pickup:false},3),'3');
  // Without bars from the source there is no pickup to mark.
  assert.equal(validateScore({...base,notes:parseMelody('G4 C5'),pickup:true}).pickup,false);
  const xml=scoreToMusicXml(score);
  assert.match(xml,/<measure number="0" implicit="yes">/);
  assert.match(xml,/<measure number="1">/);assert.match(xml,/<measure number="2">/);
  const svg=engrave(score);
  assert.match(svg,/aria-label="Pickup bar"/);
  assert.match(svg,/data-measure="2"[^>]*aria-label="Measure 1"><text[^>]*>1<\/text>/);
});

test('repeats play twice; after D.C. they play once with the second ending',()=>{
  const repeat=[{start:2,end:3,hasEndings:true,firstStart:4,firstEnd:4,secondStart:5,secondEnd:5}];
  assert.deepEqual(playbackMeasures(6,repeat),[1,2,3,4,2,3,5,6]);
  assert.deepEqual(playbackMeasures(6,repeat,{type:'dc',at:6}),[1,2,3,4,2,3,5,6, 1,2,3,5,6]);
  assert.deepEqual(playbackMeasures(6,[],{type:'dc-fine',at:6,fine:3}),[1,2,3,4,5,6,1,2,3]);
  assert.deepEqual(playbackMeasures(8,[],{type:'ds-fine',at:6,segno:3,fine:4}),[1,2,3,4,5,6,3,4]);
  // D.S. al Coda: back to the sign, then from "To Coda" to the coda, which runs to the end.
  assert.deepEqual(playbackMeasures(8,[],{type:'ds-coda',at:6,segno:2,toCoda:4,coda:7}),[1,2,3,4,5,6,2,3,4,7,8]);
  assert.deepEqual(playbackMeasures(6,[],{type:'dc-coda',at:5,toCoda:2,coda:6}),[1,2,3,4,5,1,2,6]);
});

test('impossible jumps are explained instead of played',()=>{
  assert.equal(jumpProblem(null,8),'');
  assert.match(jumpProblem({type:'ds',at:3,segno:5},8),/segno/);
  assert.match(jumpProblem({type:'dc-coda',at:8,toCoda:4,coda:8},8),/coda has to start after/);
  assert.match(jumpProblem({type:'dc-fine',at:6,fine:7},8),/Fine has to be between/);
  assert.throws(()=>playbackMeasures(8,[],{type:'ds',at:3,segno:5}),/segno/);
  // Unknown instructions are dropped when a score is loaded.
  assert.equal(validateScore({...base,notes:parseMelody('C4'),jumps:{type:'da-capo-forever',at:1}}).jumps,null);
});

test('the staff draws ties, held-note dashes, triplet numbers and jump marks',()=>{
  const score=validateScore({...base,notes:parseMelody('G4:2~ G4:2 | C5:1/3 D5:1/3 E5:1/3 F5:1 G5:2 | C5:4 | C5:4'),jumps:{type:'ds-fine',at:4,segno:2,fine:3}});
  const svg=engrave(score);
  assert.equal(count(svg,'class="tie"'),1);
  const labels=[...svg.matchAll(/class="note-label"[^>]*>([^<]*)</g)].map(m=>m[1]);
  assert.equal(labels[0],'sol');assert.equal(labels[1],'–','a held note shows a dash, not its syllable again');
  assert.equal(count(svg,'class="triplet"'),1);
  assert.match(svg,/class="triplet"[^>]*>(?!<path)<text[^>]*>3<\/text>/,'a beamed triplet shows only the number');
  assert.match(svg,/class="jump-mark"[^>]*>D\.S\. al Fine</);
  assert.match(svg,/class="jump-mark"[^>]*>Fine</);
  assert.match(svg,/class="segno-sign"/);
  // A tie across a line break is drawn as two halves.
  const broken=engrave(validateScore({...base,notes:parseMelody('C5:4 | C5:4 | C5:4 | C5:4~ | C5:4'),systemBreaks:[5]}));
  assert.equal(count(broken,'class="tie"'),2);
});
