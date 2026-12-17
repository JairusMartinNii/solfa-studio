// Opens compressed MusicXML (.mxl, a zip file) in the browser, with the limits the app uses for plain files.
const MAX_XML=10_000_000;
const text=bytes=>new TextDecoder().decode(bytes);
async function inflate(packed){
  if(typeof DecompressionStream==='undefined')throw new Error('This browser cannot open compressed MusicXML. Export the score as uncompressed MusicXML and try again.');
  const reader=new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(),chunks=[];let size=0;
  for(;;){
    const {done,value}=await reader.read();if(done)break;
    size+=value.length;if(size>MAX_XML){reader.cancel().catch(()=>{});throw new Error('This MusicXML score is too large to open.');}
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}
export const isMxl=bytes=>bytes[0]===0x50&&bytes[1]===0x4b&&bytes[2]===3&&bytes[3]===4;
export async function readMxl(bytes){
  const broken=()=>new Error('This compressed MusicXML file is damaged.');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),files=new Map();
  try{
    let end=bytes.length-22;while(end>=0&&view.getUint32(end,true)!==0x06054b50)end--;
    if(end<0)throw broken();
    let at=view.getUint32(end+16,true);
    for(let i=0,count=view.getUint16(end+10,true);i<count;i++){
      if(view.getUint32(at,true)!==0x02014b50)throw broken();
      const nameLength=view.getUint16(at+28,true),local=view.getUint32(at+42,true),size=view.getUint32(at+20,true);
      const start=local+30+view.getUint16(local+26,true)+view.getUint16(local+28,true);
      if(start+size>bytes.length)throw broken();
      files.set(text(bytes.subarray(at+46,at+46+nameLength)),{method:view.getUint16(at+10,true),packed:bytes.subarray(start,start+size)});
      at+=46+nameLength+view.getUint16(at+30,true)+view.getUint16(at+32,true);
    }
  }catch{throw broken();}
  const open=async name=>{
    const file=files.get(name);if(!file)return '';
    if(file.method===0){if(file.packed.length>MAX_XML)throw new Error('This MusicXML score is too large to open.');return text(file.packed);}
    if(file.method!==8)throw broken();
    try{return text(await inflate(file.packed));}catch(error){throw error instanceof TypeError?broken():error;}
  };
  const listed=(await open('META-INF/container.xml')).match(/<rootfile\b[^>]*\bfull-path=["']([^"']+)["']/i)?.[1];
  const name=files.has(listed)?listed:[...files.keys()].find(key=>/\.(musicxml|xml)$/i.test(key)&&!key.startsWith('META-INF/'));
  if(!name)throw new Error('No score was found in this compressed MusicXML file.');
  return open(name);
}
export async function readMusicXmlFile(file){
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(isMxl(bytes))return readMxl(bytes);
  const utf16=bytes[0]===0xff&&bytes[1]===0xfe?'utf-16le':bytes[0]===0xfe&&bytes[1]===0xff?'utf-16be':'utf-8';
  return new TextDecoder(utf16).decode(bytes);
}
