import test from 'node:test';
import assert from 'node:assert/strict';
import {dragPitch,pickTitle,titleFromFilename,withWorkTitle} from '../public/music.js';
const line=(text,x,y,w,h)=>({text,x,y,w,h});

test('the printed title wins over shorter credits and instrument names',()=>{
  const page=[line('Trombone 1',150,145,85,20),line('MEELE NI YAA',358,110,247,36),line('A.N.Quaye',685,140,80,20),line('Arr. by; F. O. Osei-Marboah',565,165,230,22)];
  assert.equal(pickTitle(page,960),'MEELE NI YAA');
  assert.equal(pickTitle([line('Ode to Joy',630,150,330,70),line('Trumpet in Bb',125,280,205,32),line('L. van Beethoven',1210,275,255,32)],1588),'Ode to Joy');
});

test('a title split at a wide gap is rejoined, and empty pages give no title',()=>{
  assert.equal(pickTitle([line('to Joy',480,100,150,40),line('Ode',380,102,80,40)],1000),'Ode to Joy');
  assert.equal(pickTitle([line('Trumpet in B♭',100,100,200,40),line('2nd Trombone',100,160,200,40),line('Allegro',100,200,90,40),line('♩ = 88',100,260,90,40),line('12',5,5,9,40)],1000),'');
  assert.equal(pickTitle(undefined,0),'');
  assert.equal(pickTitle([line('Trumpet Voluntary',300,100,400,50),line('Horn in F',20,180,90,20)],1000),'Trumpet Voluntary');
});

test('only meaningful file names stand in for a title',()=>{
  assert.equal(titleFromFilename('ode-to-joy-crop.jpg'),'Ode to joy');
  assert.equal(titleFromFilename('Abide With Me.pdf'),'Abide With Me');
  for(const name of ['IMG_2041.jpg','PXL_20261215_1.jpg','WhatsApp Image 2026.jpeg','scan.pdf','1765812345678.png','a1.png',''])assert.equal(titleFromFilename(name),'',name);
});

test('the title is written into MusicXML safely',()=>{
  assert.equal(withWorkTitle('<score-partwise version="4.0"><work><work-title>A N Quaye</work-title></work>','Rock & Roll $1'),'<score-partwise version="4.0"><work><work-title>Rock &amp; Roll $1</work-title></work>');
  assert.match(withWorkTitle('<score-partwise><work><work-title /></work><part/>','Song'),/<work><work-title>Song<\/work-title><\/work><part\/>/);
  assert.match(withWorkTitle('<score-partwise version="4.0"><part-list/>','Song'),/^<score-partwise version="4\.0"><work><work-title>Song<\/work-title><\/work><part-list\/>/);
});

test('dragging moves by the distance dragged and keeps the accidental',()=>{
  assert.equal(dragPitch('C5',2),'E5');assert.equal(dragPitch('C5',-1),'B4');
  assert.equal(dragPitch('Bb4',1.2),'Cb5');assert.equal(dragPitch('C5',.3),'C5');
  assert.equal(dragPitch('D3',3,'bass'),'G3');
  assert.equal(dragPitch('C5',40),'C6');assert.equal(dragPitch('C7',1),'C7');
  assert.throws(()=>dragPitch('R',1));
});
