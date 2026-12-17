import {measureInfo,keyFifths,measureAt,solfa,isTriplet,writtenBeats,tripletGroups,barLabel,JUMP_TYPES} from './music.js';
const LETTERS='CDEFGAB';
const CLEF_STEP={treble:30,bass:18,alto:24},CLEF_GLYPH={treble:'𝄞',bass:'𝄢',alto:'𝄡'},CLEF_PAD={treble:40,bass:34,alto:36};
// Standard key-signature staff positions: order of sharps F C G D A E B, flats B E A D G C F.
const KEY_POS={
  treble:{sharps:[['F',5],['C',5],['G',5],['D',5],['A',4],['E',5],['B',4]],flats:[['B',4],['E',5],['A',4],['D',5],['G',4],['C',5],['F',4]]},
  bass:{sharps:[['F',3],['C',3],['G',3],['D',3],['A',2],['E',3],['B',2]],flats:[['B',2],['E',3],['A',2],['D',3],['G',2],['C',3],['F',2]]},
  alto:{sharps:[['F',4],['C',4],['G',4],['D',4],['A',3],['E',4],['B',3]],flats:[['B',3],['E',4],['A',3],['D',4],['G',3],['C',4],['F',3]]}
};
const REST_TEXT={0.25:'𝄿',0.5:'𝄾',0.75:'𝄾',1:'𝄽',1.5:'𝄽'};
const DOTTED=[0.75,1.5,3,6];
const NOTE_VALUE={0.25:'Semiquaver',0.5:'Quaver',0.75:'Dotted quaver',1:'Crotchet',1.5:'Dotted crotchet',2:'Minim',3:'Dotted minim',4:'Semibreve',6:'Dotted semibreve',8:'Breve'};
const valueName=beats=>isTriplet(beats)?`Triplet ${NOTE_VALUE[writtenBeats(beats)].toLowerCase()}`:NOTE_VALUE[beats]||`${beats} crotchets`;
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const diatonicStep=(letter,octave)=>octave*7+LETTERS.indexOf(letter);
const slotWidth=beats=>24+13*beats;
// labels: 'movable' or 'fixed' print that solfa under each note, 'pitch' prints the pitch name, 'none' prints nothing. Rests are never labelled.
export function engrave(score,{selected=-1,repeatSections=[],labels='movable'}={}){
  const notes=score.notes,clef=['treble','bass','alto'].includes(score.clef)?score.clef:'treble';
  const bottomRef=CLEF_STEP[clef],rowHeight=140,staffTop=34,staffHeight=40,budget=780;
  const yOf=(letter,octave,bottom)=>bottom-(diatonicStep(letter,octave)-bottomRef)*5;
  const fifths=keyFifths(score.tonic,score.mode),keyCount=Math.abs(fifths)<=7?Math.abs(fifths):0;
  const meter=score.meter,locations=measureInfo(notes,meter),beatUnit=meter==='6/8'?1.5:1;
  const measureLength=Number(meter.split('/')[0])*4/Number(meter.split('/')[1]);
  const measures=[];
  notes.forEach((n,i)=>(measures[locations[i].measure-1]||=[]).push({...n,index:i,offset:locations[i].beat-1}));
  // Beam groups: consecutive durations shorter than a beat inside the same beat window.
  const beamGroup=new Array(notes.length).fill(-1),groups=[];
  measures.forEach((members,m)=>{
    let current=null,lastWindow=-1;
    for(const note of members){
      const short=note.pitch!=='R'&&writtenBeats(note.beats)<1,window=Math.floor(note.offset/beatUnit+1e-6);
      if(short&&current&&window===lastWindow)current.members.push(note);
      else{current=short?{members:[note],m,window}:null;if(short)groups.push(current);}
      lastWindow=window;
      if(short)note.group=groups.length-1;
    }
  });
  groups.forEach((g,id)=>{if(g.members.length>=2)g.members.forEach(n=>{beamGroup[n.index]=id;});});
  // Measure and system layout.
  const widths=measures.map(members=>12+members.reduce((s,n)=>s+slotWidth(n.beats),0)+10);
  const headerWidth=keyCount*10+(26)+CLEF_PAD[clef];
  // Lines follow the printed page when the source recorded its system breaks; otherwise they wrap at the width budget.
  const rows=[[]],used=row=>row.reduce((s,m)=>s+widths[m],0),printedBreaks=new Set(score.systemBreaks||[]);
  measures.forEach((_,m)=>{const row=rows[rows.length-1],newLine=printedBreaks.size?printedBreaks.has(m+1):(used(row)+widths[m]+(row.length?16:0))>budget;if(row.length&&newLine)rows.push([]);rows[rows.length-1].push(m);});
  const width=Math.max(...rows.map(row=>headerWidth+20+row.reduce((s,mm)=>s+widths[mm]+16,0)))+8,height=rows.length*rowHeight+6;
  let svg=`<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Staff transcription with key and time signatures; accidentals are shown on every affected note">`;
  const measureBoxes=new Array(measures.length),noteGeom=new Array(notes.length),rowRight=width-15;
  rows.forEach((row,r)=>{
    const top=r*rowHeight+staffTop,bottom=top+staffHeight;
    for(let l=0;l<5;l++)svg+=`<line x1="15" y1="${top+l*10}" x2="${width-15}" y2="${top+l*10}" stroke="#c7cec0" stroke-width="1"/>`;
    svg+=`<text x="20" y="${bottom+4}" font-size="57" fill="#506045" font-family="serif">${CLEF_GLYPH[clef]}</text>`;
    let headerEnd=20+CLEF_PAD[clef];
    if(keyCount){
      const set=fifths>0?KEY_POS[clef].sharps:KEY_POS[clef].flats,mark=fifths>0?'♯':'♭';
      for(let k=0;k<keyCount;k++)svg+=`<text class="key-sig" x="${headerEnd+k*10}" y="${yOf(set[k][0],set[k][1],bottom)+6}" font-size="20" fill="#34482b">${mark}</text>`;
      headerEnd+=keyCount*10;
    }
    if(r===0){svg+=`<text class="time-sig" x="${headerEnd+11}" y="${top+18}" text-anchor="middle" font-size="25" font-weight="600" font-family="serif" fill="#34482b">${meter.split('/')[0]}</text><text class="time-sig" x="${headerEnd+11}" y="${top+38}" text-anchor="middle" font-size="25" font-weight="600" font-family="serif" fill="#34482b">${meter.split('/')[1]}</text>`;headerEnd+=26;}
    let mx=headerEnd;
    for(const m of row){
      const members=measures[m],groupGeom=new Map();
      measureBoxes[m]={row:r,left:mx,right:mx+widths[m],top,bottom};
      svg+=`<rect class="measure-hit" data-measure="${m+1}" x="${mx}" y="${top-14}" width="${widths[m]}" height="${bottom-top+28}" fill="transparent"/>`;
      svg+=`<g class="measure-number" data-measure="${m+1}" tabindex="0" role="button" aria-label="${score.pickup&&m===0?'Pickup bar':`Measure ${barLabel(score,m+1)}`}">${score.pickup&&m===0?'':`<text x="${mx+2}" y="${top-6}" font-size="9" fill="#7a896b">${barLabel(score,m+1)}</text>`}</g>`;
      for(const dynamic of score.dynamics||[]){
        const placed=measureAt(notes,meter,dynamic.at);
        if(placed.measure!==m+1)continue;
        const eventBeat=placed.offset;
        let eventX=mx+12,beatCursor=0;
        for(const note of members){
          const noteWidth=slotWidth(note.beats);
          if(eventBeat<=beatCursor+note.beats+1e-8){
            const fraction=Math.max(0,Math.min(1,(eventBeat-beatCursor)/note.beats));eventX+=fraction<1e-8?noteWidth/2:noteWidth*fraction;
            break;
          }
          eventX+=noteWidth;beatCursor+=note.beats;
        }
        svg+=`<text class="dynamic-mark" x="${eventX}" y="${bottom+64}" text-anchor="middle" font-family="Georgia,serif" font-size="14" font-style="italic" font-weight="700" fill="#14161a" aria-label="${esc(dynamic.mark)} dynamic marking at measure ${m+1}">${esc(dynamic.mark)}</text>`;
      }
      // Only repeat signs that are on the score are engraved: an inferred start (no printed forward repeat) gets a drag handle but no barline.
      const repeatStart=repeatSections.some(section=>section.start===m+1&&section.inferredStart!==section.start);
      // The end-repeat sign is printed at the end of the first ending when there is one.
      const repeatEnd=repeatSections.some(section=>(section.hasEndings?section.firstEnd:section.end)===m+1);
      if(repeatStart){
        svg+=`<g class="repeat-bar repeat-bar-start" data-measure="${m+1}" aria-label="Repeat start at measure ${m+1}"><line x1="${mx+3}" y1="${top}" x2="${mx+3}" y2="${bottom}" stroke="#34482b" stroke-width="1.2"/><line x1="${mx+7}" y1="${top}" x2="${mx+7}" y2="${bottom}" stroke="#34482b" stroke-width="3.2"/><circle cx="${mx+12}" cy="${top+13}" r="2.2" fill="#34482b"/><circle cx="${mx+12}" cy="${bottom-13}" r="2.2" fill="#34482b"/></g>`;
      }
      let x=mx+12;
      for(const note of members){
        const cx=x+slotWidth(note.beats)/2;x+=slotWidth(note.beats);
        const isCurrent=note.index===selected,shape=writtenBeats(note.beats);
        noteGeom[note.index]={cx,row:r,top,bottom,yy:null,down:false};
        svg+=`<g class="staff-note" data-note="${note.index}" data-measure="${m+1}" tabindex="0" role="button" aria-label="Note ${note.index+1}: ${esc(note.pitch)}, ${valueName(note.beats)}${note.tie?', tied to the next note':''}">`;
        svg+=`<rect class="note-halo" x="${cx-17}" y="${top-13}" width="34" height="66" rx="8" fill="${isCurrent?'#f3e0a8':'transparent'}"/>`;
        if(note.pitch==='R'){
          if(shape===2||shape===3)svg+=`<rect class="rest" x="${cx-6.5}" y="${top+15}" width="13" height="5" fill="#33462b"/>`;
          else if(shape===4||shape===6)svg+=`<rect class="rest" x="${cx-6.5}" y="${top+10}" width="13" height="5" fill="#33462b"/>`;
          else if(shape===8)svg+=`<rect class="rest" x="${cx-5}" y="${top+12}" width="10" height="16" fill="#33462b"/><line x1="${cx-5}" y1="${top+8}" x2="${cx-5}" y2="${top+32}" stroke="#33462b" stroke-width="1.4"/><line x1="${cx+5}" y1="${top+8}" x2="${cx+5}" y2="${top+32}" stroke="#33462b" stroke-width="1.4"/>`;
          else svg+=`<text class="rest" x="${cx}" y="${top+30}" text-anchor="middle" font-family="serif" font-size="26" fill="#33462b">${REST_TEXT[shape]||'𝄽'}</text>`;
          if(shape===3)svg+=`<circle cx="${cx+13}" cy="${top+13}" r="2.2" fill="#33462b"/>`;
          else if(shape===6)svg+=`<circle cx="${cx+13}" cy="${top+18}" r="2.2" fill="#33462b"/>`;
          else if(shape===0.75||shape===1.5)svg+=`<circle cx="${cx+13}" cy="${top+17}" r="2.2" fill="#33462b"/>`;
        }else{
          const m=/^([A-G])([#bn]?)(\d)$/.exec(note.pitch);
          let yy=bottom-(diatonicStep(m[1],Number(m[3]))-bottomRef)*5,shift=0;
          while(yy<top-14){yy+=35;shift++;}
          while(yy>bottom+18){yy-=35;shift--;}
          if(shift)svg+=`<text x="${cx}" y="${top-14}" text-anchor="middle" font-size="9" fill="#7a896b">${shift>0?'+':''}${shift} oct</text>`;
          for(let ly=bottom+10;ly<=yy;ly+=10)svg+=`<line class="ledger" x1="${cx-12}" x2="${cx+12}" y1="${ly}" y2="${ly}" stroke="#69775e"/>`;
          for(let ly=top-10;ly>=yy;ly-=10)svg+=`<line class="ledger" x1="${cx-12}" x2="${cx+12}" y1="${ly}" y2="${ly}" stroke="#69775e"/>`;
          if(note.pitch[1]==='#'||note.pitch[1]==='b'||note.pitch[1]==='n')svg+=`<text x="${cx-20}" y="${yy+5}" font-size="19" fill="#34482b">${note.pitch[1]==='#'?'♯':note.pitch[1]==='b'?'♭':'♮'}</text>`;
          if(beamGroup[note.index]>=0){if(!groupGeom.has(note.group))groupGeom.set(note.group,[]);groupGeom.get(note.group).push({cx,yy,beats:shape});}
          if(beamGroup[note.index]<0){
            const down=yy<=top+20,stemX=down?cx-6.4:cx+6.4,stemEnd=down?yy+32:yy-32;
            if(shape<4)svg+=`<line class="stem" x1="${stemX}" y1="${yy}" x2="${stemX}" y2="${stemEnd}" stroke="#34482b" stroke-width="1.7"/>`;
            if(shape<1)svg+=`<path d="M${stemX} ${stemEnd}q15 ${down?-7:7} 6 ${down?-17:17}" stroke="#34482b" fill="none" stroke-width="2"/>`;
            if(shape===0.25)svg+=`<path d="M${stemX} ${stemEnd+(down?9:-9)}q15 ${down?-7:7} 6 ${down?-17:17}" stroke="#34482b" fill="none" stroke-width="2"/>`;
          }
          const hollow=shape>=2;noteGeom[note.index].yy=yy;noteGeom[note.index].down=yy<=top+20;
          svg+=`<ellipse cx="${cx}" cy="${yy}" rx="7" ry="4.6" transform="rotate(-18 ${cx} ${yy})" fill="${hollow?'white':'#34482b'}" stroke="#34482b" stroke-width="1.8"/>`;
          if(DOTTED.includes(shape))svg+=`<circle cx="${cx+14}" cy="${yy%10===top%10?yy-5:yy}" r="2.2" fill="#34482b"/>`;
        }
        const held=note.index>0&&notes[note.index-1].tie;
        const label=note.pitch==='R'||labels==='none'?'':held?'–':labels==='pitch'?note.pitch:solfa(note.pitch,score.tonic,labels);
        svg+=`${label?`<text class="note-label" x="${cx}" y="${bottom+42}" text-anchor="middle" font-size="13" font-weight="600" fill="#34482b">${esc(label)}</text>`:''}</g>`;
      }
      for(const group of groupGeom.values()){
        const down=group.filter(p=>p.yy<=top+20).length*2>=group.length,px=p=>down?p.cx-6.4:p.cx+6.4;
        const x0=px(group[0]),x1=px(group[group.length-1]),run=Math.max(x1-x0,1);
        let y0=group[0].yy+(down?32:-32),y1=group[group.length-1].yy+(down?32:-32);
        const maxDy=Math.max(10,run*0.3);
        if(y1-y0>maxDy)y1=y0+maxDy;
        if(y0-y1>maxDy)y0=y1+maxDy;
        const beamY=x=>y0+(y1-y0)*(x-x0)/run,oy=down?6:-6;
        for(const p of group)svg+=`<line class="stem" x1="${px(p)}" y1="${p.yy}" x2="${px(p)}" y2="${beamY(px(p))}" stroke="#34482b" stroke-width="1.7"/>`;
        svg+=`<polygon class="beam" points="${x0},${y0} ${x1},${y1} ${x1},${y1+3.6} ${x0},${y0+3.6}" fill="#34482b"/>`;
        for(let k=0;k<group.length;k++){
          if(group[k].beats!==0.25)continue;
          const prev=group[k-1],next=group[k+1];
          if(next&&next.beats===0.25){
            const a=px(group[k]),b=px(next);
            svg+=`<polygon points="${a},${beamY(a)+oy} ${b},${beamY(b)+oy} ${b},${beamY(b)+oy+3.6} ${a},${beamY(a)+oy+3.6}" fill="#34482b"/>`;
          }else if(!prev||prev.beats!==0.25){
            const a=px(group[k]),b=a+(k===group.length-1?-15:15);
            svg+=`<polygon points="${a},${beamY(a)+oy} ${b},${beamY(b)+oy} ${b},${beamY(b)+oy+3.6} ${a},${beamY(a)+oy+3.6}" fill="#34482b"/>`;
          }
        }
      }
      const last=members[members.length-1],barX=mx+widths[m]-6;
      svg+=`<line class="barline" x1="${barX}" y1="${top}" x2="${barX}" y2="${bottom}" stroke="#9da992"/>`;
      if(repeatEnd){
        svg+=`<g class="repeat-bar repeat-bar-end" data-measure="${m+1}" aria-label="Repeat end at measure ${m+1}"><circle cx="${barX-10}" cy="${top+13}" r="2.2" fill="#34482b"/><circle cx="${barX-10}" cy="${bottom-13}" r="2.2" fill="#34482b"/><line x1="${barX-5}" y1="${top}" x2="${barX-5}" y2="${bottom}" stroke="#34482b" stroke-width="3.2"/><line x1="${barX-1}" y1="${top}" x2="${barX-1}" y2="${bottom}" stroke="#34482b" stroke-width="1.2"/></g>`;
      }
      mx+=widths[m]+16;
      if(m===row[row.length-1]&&m===measures.length-1)svg+=`<line class="barline barline-final" x1="${barX+4}" y1="${top}" x2="${barX+4}" y2="${bottom}" stroke="#506045" stroke-width="3.5"/>`;
    }
  });
  // Ties curve away from the stems, from one notehead to the next; across a line break they become two half ties.
  const ink='#34482b';
  notes.forEach((note,index)=>{
    const a=noteGeom[index],b=noteGeom[index+1];
    if(!note.tie||!a||!b||a.yy==null||b.yy==null)return;
    const dir=a.down?-1:1,arc=(x1,x2,y)=>`<path class="tie" d="M${x1} ${y} Q${(x1+x2)/2} ${y+dir*Math.min(12,4+(x2-x1)/8)} ${x2} ${y}" fill="none" stroke="${ink}" stroke-width="1.7" stroke-linecap="round"/>`;
    if(a.row===b.row)svg+=arc(a.cx+6,b.cx-6,a.yy+dir*7);
    else svg+=arc(a.cx+6,rowRight-4,a.yy+dir*7)+arc(b.cx-34,b.cx-6,b.yy+dir*7);
  });
  // Triplets: a "3" over each group, with a bracket unless the whole group is beamed together.
  for(const group of tripletGroups(notes)){
    const members=[];for(let i=group.start;i<=group.end;i++)if(noteGeom[i])members.push({...noteGeom[i],index:i});
    for(const row of [...new Set(members.map(p=>p.row))]){
      const part=members.filter(p=>p.row===row),top=part[0].top,lowest=Math.min(...part.map(p=>p.yy??top+20));
      const stemsUp=part.some(p=>p.yy!=null&&!p.down),y=Math.max(top-30,Math.min(top-8,lowest-(stemsUp?40:16))),x0=part[0].cx-9,x1=part[part.length-1].cx+9,mid=(x0+x1)/2;
      const beamed=part.length>1&&part.every(p=>beamGroup[p.index]>=0&&beamGroup[p.index]===beamGroup[part[0].index]);
      svg+=`<g class="triplet" aria-label="Triplet">${beamed?'':`<path d="M${x0} ${y+5}V${y}H${mid-7}M${mid+7} ${y}H${x1}V${y+5}" fill="none" stroke="${ink}" stroke-width="1.2"/>`}<text x="${mid}" y="${y+4}" text-anchor="middle" font-family="Georgia,serif" font-size="12" font-style="italic" font-weight="700" fill="${ink}">3</text></g>`;
    }
  }
  // D.C. / D.S. instructions, segno, Fine, To Coda and the coda sign, above the staff like a printed part.
  const jumps=score.jumps;
  if(jumps){
    const box=n=>Number.isInteger(n)?measureBoxes[n-1]:null,dark='#14161a';
    const words=(x,y,content,anchor='end')=>`<text class="jump-mark" x="${x}" y="${y}" text-anchor="${anchor}" font-family="Georgia,serif" font-size="12" font-style="italic" font-weight="700" fill="${dark}">${esc(content)}</text>`;
    const coda=(x,y)=>`<g class="coda-sign" aria-label="Coda sign" fill="none" stroke="${dark}" stroke-width="1.6"><ellipse cx="${x}" cy="${y}" rx="4.5" ry="5.5"/><line x1="${x-9}" y1="${y}" x2="${x+9}" y2="${y}"/><line x1="${x}" y1="${y-9}" x2="${x}" y2="${y+9}"/></g>`;
    const segno=(x,y)=>`<g class="segno-sign" aria-label="Segno"><text x="${x}" y="${y+6}" text-anchor="middle" font-family="Georgia,serif" font-size="19" font-style="italic" fill="${dark}">S</text><line x1="${x-6}" y1="${y+7}" x2="${x+6}" y2="${y-7}" stroke="${dark}" stroke-width="1.4"/><circle cx="${x-6}" cy="${y+1}" r="1.5" fill="${dark}"/><circle cx="${x+6}" cy="${y-1}" r="1.5" fill="${dark}"/></g>`;
    const at=box(jumps.at);
    if(at)svg+=words(at.right-8,at.top-22,JUMP_TYPES[jumps.type]);
    const sign=box(jumps.segno);if(sign)svg+=segno(sign.left+10,sign.top-21);
    const fine=box(jumps.fine);if(fine&&jumps.fine!==jumps.at)svg+=words(fine.right-8,fine.top-22,'Fine');
    const toCoda=box(jumps.toCoda);if(toCoda&&jumps.toCoda!==jumps.at)svg+=words(toCoda.right-26,toCoda.top-22,'To Coda')+coda(toCoda.right-14,toCoda.top-26);
    const codaStart=box(jumps.coda);if(codaStart)svg+=coda(codaStart.left+10,codaStart.top-26)+words(codaStart.left+24,codaStart.top-22,'Coda','start');
  }
  // Like a printed part: repeat barlines plus 1./2. ending brackets. Each repeat endpoint gets a small drag handle above its barline instead of a bracket over every system.
  const handle=(measure,side,index,endpoint,label)=>{
    const box=measureBoxes[measure-1];if(!box)return '';
    const x=side==='start'?box.left+5:box.right-3,y=box.top-9;
    return `<circle class="repeat-handle" cx="${x}" cy="${y}" r="4.5" data-repeat="${index}" data-endpoint="${endpoint}" tabindex="0" role="button" aria-label="${esc(label)}"><title>${esc(label)} (drag to move)</title></circle>`;
  };
  repeatSections.forEach((section,index)=>{
    const drawEnding=(start,end,label,kind,startKey,endKey)=>{
      if(!Number.isInteger(start)||!Number.isInteger(end)||start<1||end<start||end>measureBoxes.length)return;
      for(let row=0;row<rows.length;row++){
        const inRow=rows[row].filter(m=>m+1>=start&&m+1<=end);
        if(!inRow.length)continue;
        const first=inRow[0],last=inRow[inRow.length-1],a=measureBoxes[first],b=measureBoxes[last],y=a.top-19;
        const left=a.left+3,right=b.right-5,closed=kind==='first-ending'&&last+1===end;
        svg+=`<g class="repeat-score-mark ${kind}" aria-label="${esc(label)} ending: measures ${start} through ${end}"><path d="M${left} ${y+7}V${y}H${right}${closed?`V${y+7}`:''}"/>${first+1===start?`<text x="${left+16}" y="${y+11}">${esc(label)}</text>`:''}`;
        if(first+1===start)svg+=`<circle class="repeat-handle" cx="${left}" cy="${y}" r="4" data-repeat="${index}" data-endpoint="${startKey}" tabindex="0" role="button" aria-label="Move ${esc(label)} ending start"/>`;
        if(last+1===end)svg+=`<circle class="repeat-handle" cx="${right}" cy="${y}" r="4" data-repeat="${index}" data-endpoint="${endKey}" tabindex="0" role="button" aria-label="Move ${esc(label)} ending end"/>`;
        svg+='</g>';
      }
    };
    svg+=handle(section.start,'start',index,'start',`Repeat ${index+1} start, measure ${section.start}`);
    if(!section.hasEndings)svg+=handle(section.end,'end',index,'end',`Repeat ${index+1} end, measure ${section.end}`);
    if(section.hasEndings){drawEnding(section.firstStart,section.firstEnd,'1.','first-ending','firstStart','firstEnd');drawEnding(section.secondStart,section.secondEnd,'2.','second-ending','secondStart','secondEnd');}
  });
  return svg+'</svg>';
}
