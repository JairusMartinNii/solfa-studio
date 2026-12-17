import test from 'node:test';
import assert from 'node:assert/strict';
import {engrave} from '../public/engraving.js';
import {keyFifths,validateScore,parseMelody,scoreToMusicXml} from '../public/music.js';
const engraveOf=(text,over={})=>engrave(validateScore({title:'T',tonic:'C',mode:'major',meter:'4/4',notes:parseMelody(text),...over}));
const count=(svg,needle)=>(svg.match(new RegExp(needle,'g'))||[]).length;
const stemRise=svg=>{const m=/<line class="stem" x1="[-\d.]+" y1="([-\d.]+)" x2="[^"]+" y2="([-\d.]+)"/.exec(svg);assert.ok(m,'expected a stem');return Number(m[1])-Number(m[2]);};

test('key signatures follow the circle of fifths for major and minor',()=>{
  assert.equal(keyFifths('D','major'),2);assert.equal(keyFifths('Bb','major'),-2);
  assert.equal(keyFifths('A','minor'),0);assert.equal(keyFifths('D','minor'),-1);assert.equal(keyFifths('G','minor'),-2);
  const dMajor=engraveOf('E4 F#4 G4',{tonic:'D'});
  assert.equal(count(dMajor,'class="key-sig"'),2);assert.match(dMajor,/♯/);
  const bbMajor=engraveOf('F4 G4 A4',{tonic:'Bb'});
  assert.equal(count(bbMajor,'class="key-sig"'),2);assert.match(bbMajor,/♭/);
  assert.doesNotMatch(engraveOf('E4 F4 G4',{tonic:'A',mode:'minor'}),/class="key-sig"/);
  // Cb minor would need ten flats; outside the drawn range the engraver omits the signature.
  assert.doesNotMatch(engraveOf('E4 F4 G4',{tonic:'Cb',mode:'minor'}),/class="key-sig"/);
  const base={title:'T',tonic:'A',mode:'minor',meter:'4/4',notes:parseMelody('A4')};
  assert.match(scoreToMusicXml(base),/<fifths>0<\/fifths><mode>minor<\/mode>/);
  assert.match(scoreToMusicXml({...base,tonic:'D'}),/<fifths>-1<\/fifths><mode>minor<\/mode>/);
  assert.match(scoreToMusicXml({...base,tonic:'G'}),/<fifths>-2<\/fifths><mode>minor<\/mode>/);
});

test('the time signature appears on the first system only, clefs on every system',()=>{
  const svg=engraveOf(Array.from({length:32},()=>'C5:1').join(' '));
  assert.equal(count(svg,'class="time-sig"'),2);
  assert.equal(count(svg,'𝄞'),2);
  assert.match(engraveOf('C5:1',{clef:'bass'}),/𝄢/);
  assert.match(engraveOf('C5:1',{clef:'alto'}),/𝄡/);
  assert.match(svg,/font-size="9" fill="#7a896b">5<\/text>/);
});

test('eighths beam within beat windows; lone short notes keep flags',()=>{
  const compound=engraveOf('C5:0.5 D5:0.5 E5:0.5 C5:0.5 D5:0.5 E5:0.5',{meter:'6/8'});
  assert.equal(count(compound,'<polygon class="beam"'),2);
  const simple=engraveOf('C5:0.5 D5:0.5 E5:0.5 F5:0.5');
  assert.equal(count(simple,'<polygon class="beam"'),2);
  const lone=engraveOf('C5:0.5 D5:1');
  assert.equal(count(lone,'<polygon'),0);
  assert.match(lone,/class="stem"/);
  assert.match(lone,/<path d="M/);
  const sixteenths=engraveOf('C5:0.25 D5:0.25 E5:1');
  assert.equal(count(sixteenths,'<polygon'),2);
  const stubbed=engraveOf('C5:0.25 D5:0.5 E5:0.5 F5:0.5');
  assert.equal(count(stubbed,'<polygon class="beam"'),1);
  assert.equal(count(stubbed,'<polygon'),2);
  assert.match(stubbed,/<path d="M/);
});

test('stems follow pitch position and rests use proper glyphs including dotted forms',()=>{
  assert.ok(stemRise(engraveOf('G4:1'))>0,'low notes stem up');
  assert.ok(stemRise(engraveOf('B4:1'))<0,'middle-line and higher notes stem down');
  assert.match(engraveOf('R:4'),/<rect class="rest" x="[-\d.]+" y="44"/);
  assert.match(engraveOf('R:2'),/<rect class="rest" x="[-\d.]+" y="49"/);
  assert.match(engraveOf('R:8'),/class="rest"[^>]*width="10" height="16"/);
  assert.match(engraveOf('R:1'),/𝄽/);
  assert.match(engraveOf('R:0.5'),/𝄾/);
  assert.match(engraveOf('R:0.25'),/𝄿/);
  const dottedHalf=engraveOf('R:3');
  assert.match(dottedHalf,/<rect class="rest" x="[-\d.]+" y="49"/);assert.match(dottedHalf,/<circle/);
  const dottedWhole=engraveOf('R:6');
  assert.match(dottedWhole,/<rect class="rest" x="[-\d.]+" y="44"/);assert.match(dottedWhole,/<circle/);
  const dottedQuarter=engraveOf('R:1.5');
  assert.match(dottedQuarter,/𝄽/);assert.match(dottedQuarter,/<circle/);
  const dottedEighth=engraveOf('R:0.75');
  assert.match(dottedEighth,/𝄾/);assert.match(dottedEighth,/<circle/);
});

test('ledger lines and octave displacement keep extreme pitches readable',()=>{
  assert.equal(count(engraveOf('A5:1'),'class="ledger"'),1);
  assert.equal(count(engraveOf('F5:1'),'class="ledger"'),0);
  assert.equal(count(engraveOf('C4:1'),'class="ledger"'),1);
  assert.match(engraveOf('C8:1'),/>[+]3 oct</);
});

test('measures get barlines, a final barline and interactive note groups',()=>{
  const svg=engraveOf('C5:1 D5:1 E5:1 F5:1 G5:1 A5:1 B5:1 C6:1');
  assert.equal(count(svg,'class="barline"'),2);
  assert.equal(count(svg,'class="barline barline-final"'),1);
  assert.match(svg,/font-size="9" fill="#7a896b">2<\/text>/);
  assert.equal(count(svg,'data-note="'),8);
  assert.match(svg,/aria-label="Note 1: C5, Crotchet"/);
});
test('repeat barlines and first/second ending brackets are engraved',()=>{
  const section={start:1,end:2,hasEndings:true,firstStart:3,firstEnd:4,secondStart:5,secondEnd:6};
  const repeatSvg=engrave(validateScore({title:'T',tonic:'C',mode:'major',meter:'2/4',notes:parseMelody('C4:1 D4:1 E4:1 F4:1 G4:1 A4:1 B4:1 C5:1 D5:1 E5:1 F5:1 G5:1 A5:1')}),{repeatSections:[section]});
  assert.match(repeatSvg,/repeat-bar-start/);
  assert.match(repeatSvg,/repeat-bar-end/);
  assert.match(repeatSvg,/first-ending/);
  assert.match(repeatSvg,/second-ending/);
  assert.match(repeatSvg,/Repeat 1/);
});
test('repeats are engraved only where the score has them: no brackets over whole systems, no invented start sign',()=>{
  const score=validateScore({title:'T',tonic:'C',mode:'major',meter:'2/4',notes:parseMelody('C4:1 D4:1 E4:1 F4:1 G4:1 A4:1 B4:1 C5:1 D5:1 E5:1 F5:1 G5:1')});
  const inferred=engrave(score,{repeatSections:[{start:1,end:4,inferredStart:1,hasEndings:false}]});
  assert.doesNotMatch(inferred,/repeat-bar-start/);
  assert.equal((inferred.match(/repeat-bar-end/g)||[]).length,1);
  assert.doesNotMatch(inferred,/repeat-range/);
  assert.equal((inferred.match(/class="repeat-handle"/g)||[]).length,2);
  // Once the start is moved off the inferred measure it is a real repeat sign again.
  assert.match(engrave(score,{repeatSections:[{start:2,end:4,inferredStart:1,hasEndings:false}]}),/repeat-bar-start/);
});
test('with endings, the end-repeat sign is engraved at the end of the first ending',()=>{
  const score=validateScore({title:'T',tonic:'C',mode:'major',meter:'2/4',notes:parseMelody('C4:2 D4:2 E4:2 F4:2 G4:2 A4:2')});
  const svg=engrave(score,{repeatSections:[{start:1,end:3,hasEndings:true,firstStart:4,firstEnd:5,secondStart:6,secondEnd:6}]});
  assert.match(svg,/repeat-bar-end" data-measure="5"/);
  assert.doesNotMatch(svg,/repeat-bar-end" data-measure="3"/);
});
test('dynamic markings are shown below the corresponding staff measure',()=>{
  const score=validateScore({title:'T',tonic:'C',mode:'major',meter:'4/4',notes:parseMelody('C4:1 D4:1 E4:1 F4:1 G4:1'),dynamics:[{at:0,mark:'mf'},{at:4,mark:'p'}]});
  const svg=engrave(score);
  assert.match(svg,/class="dynamic-mark"[^>]*>mf<\/text>/);
  assert.match(svg,/class="dynamic-mark"[^>]*>p<\/text>/);
});

test('the selected note is highlighted and every duration is accepted',()=>{
  const melody=parseMelody('C4:0.25 D4:0.5 E4:0.75 F4:1 G4:1.5 A4:2 B4:3 C5:4 D5:6 E5:8');
  const svg=engrave(validateScore({title:'T',tonic:'C',mode:'major',meter:'4/4',notes:melody}),{selected:2});
  assert.equal(count(svg,'#f3e0a8'),1);
  assert.equal(count(svg,'data-note="'),10);
});
test('the staff numbers bars from the source score, not from counted beats',()=>{
  const score=validateScore({title:'T',tonic:'C',mode:'major',meter:'2/4',notes:[{pitch:'R',beats:4,bar:1},{pitch:'C4',beats:1,bar:2},{pitch:'D4',beats:1,bar:2},{pitch:'E4',beats:2,bar:3}]});
  const svg=engrave(score);
  assert.match(svg,/data-note="1" data-measure="2"/);
  assert.match(svg,/data-note="3" data-measure="3"/);
  assert.doesNotMatch(svg,/data-measure="4"/);
});
test('notes are labelled with solfa by default, never with a label under rests',()=>{
  const score=validateScore({title:'T',tonic:'Bb',mode:'major',meter:'4/4',notes:parseMelody('Bb3:1 Eb4:1 R:1 F4:1')});
  const labels=svg=>[...svg.matchAll(/class="note-label"[^>]*>([^<]*)</g)].map(m=>m[1]);
  assert.deepEqual(labels(engrave(score)),['do','fa','sol']);
  assert.deepEqual(labels(engrave(score,{labels:'fixed'})),['ti ♭','mi ♭','fa']);
  assert.deepEqual(labels(engrave(score,{labels:'pitch'})),['Bb3','Eb4','F4']);
  assert.deepEqual(labels(engrave(score,{labels:'none'})),[]);
});
test('printed system breaks decide where each line starts',()=>{
  const notes=Array.from({length:12},(_,i)=>({pitch:'C5',beats:2,bar:i+1}));
  const base={title:'T',tonic:'C',mode:'major',meter:'2/4',notes};
  const printed=engrave(validateScore({...base,systemBreaks:[4,9]}));
  assert.equal(count(printed,'𝄞'),3,'three printed lines');
  const lineOf=(svg,bar)=>Number(new RegExp(`class="measure-hit" data-measure="${bar}" x="[0-9.]+" y="([0-9.]+)"`).exec(svg)[1]);
  assert.equal(lineOf(printed,3),lineOf(printed,1));
  assert.ok(lineOf(printed,4)>lineOf(printed,3));
  assert.equal(lineOf(printed,8),lineOf(printed,4));
  assert.ok(lineOf(printed,9)>lineOf(printed,8));
  // Without printed breaks the lines wrap at the width budget instead.
  assert.equal(count(engrave(validateScore(base)),'𝄞'),2);
});
