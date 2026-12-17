import {inflateRawSync} from 'node:zlib';

export function extractMusicXml(buffer){
  const end=findEndOfCentralDirectory(buffer);
  const entries=new Map();
  let cursor=buffer.readUInt32LE(end+16),xmlPath=null;
  const count=buffer.readUInt16LE(end+10);
  for(let i=0;i<count;i++){
    if(buffer.readUInt32LE(cursor)!==0x02014b50)throw new Error('Invalid MusicXML archive.');
    const method=buffer.readUInt16LE(cursor+10),compressedSize=buffer.readUInt32LE(cursor+20),size=buffer.readUInt32LE(cursor+24),nameLength=buffer.readUInt16LE(cursor+28),extraLength=buffer.readUInt16LE(cursor+30),commentLength=buffer.readUInt16LE(cursor+32),localOffset=buffer.readUInt32LE(cursor+42);
    const name=buffer.subarray(cursor+46,cursor+46+nameLength).toString('utf8');
    if(name.startsWith('/')||name.split(/[\\/]/).includes('..'))throw new Error('Unsafe path in MusicXML archive.');
    if(size>10_000_000)throw new Error('MusicXML document is too large.');
    const localName=buffer.readUInt16LE(localOffset+26),localExtra=buffer.readUInt16LE(localOffset+28),start=localOffset+30+localName+localExtra,endData=start+compressedSize;
    if(endData>buffer.length)throw new Error('Truncated MusicXML archive.');
    const packed=buffer.subarray(start,endData);
    if(name.toLowerCase()==='meta-inf/container.xml'||name.toLowerCase().endsWith('.musicxml')||name.toLowerCase().endsWith('.xml'))entries.set(name,method===0?packed:method===8?inflateRawSync(packed):null);
    cursor+=46+nameLength+extraLength+commentLength;
  }
  const container=[...entries].find(([name])=>name.toLowerCase()==='meta-inf/container.xml')?.[1]?.toString('utf8');
  xmlPath=container?.match(/<rootfile\b[^>]*\bfull-path=["']([^"']+)["']/i)?.[1];
  const chosen=xmlPath&&entries.get(xmlPath)||[...entries].find(([name])=>/\.(?:musicxml|xml)$/i.test(name)&&!name.toLowerCase().endsWith('container.xml'))?.[1];
  if(!chosen)throw new Error('MusicXML archive does not contain a readable score.');
  return chosen.toString('utf8');
}

function findEndOfCentralDirectory(buffer){
  for(let i=buffer.length-22;i>=Math.max(0,buffer.length-65_557);i--)if(buffer.readUInt32LE(i)===0x06054b50)return i;
  throw new Error('Invalid MusicXML archive.');
}
