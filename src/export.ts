import type {VectorDoc,CutResult,CutSettings} from './types';
import {flatten,fmt} from './geometry';
import svgpath from 'svgpath';
export function physicalDoc(doc:VectorDoc,width:number):VectorDoc{const scale=width/doc.width;return {width,height:doc.height*scale,paths:doc.paths.map(p=>({...p,d:svgpath(p.d).scale(scale).round(4).toString()}))};}
export function svgDocument(doc:VectorDoc,outline=false,mirrored=false){
 return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(doc.width)}mm" height="${fmt(doc.height)}mm" viewBox="0 0 ${fmt(doc.width)} ${fmt(doc.height)}"><title>js.vector${mirrored?' — MIRRORED / ESPEJADO':''}</title><desc>Local processing. Verify dimensions and test cut before production.${mirrored?' Already mirrored: disable mirror in cutter software.':''}</desc>${doc.paths.map(p=>`<path d="${p.d}" fill="${outline?'none':p.color}"${outline?' stroke="'+p.color+'" stroke-width="0.1"':''} fill-rule="nonzero"/>`).join('')}</svg>`;
}
export function dxfDocument(doc:VectorDoc,tolerance=.1){
 const pairs:(string|number)[]=[];const put=(...p:(string|number)[])=>pairs.push(...p);
 put(0,'SECTION',2,'HEADER',9,'$ACADVER',1,'AC1014',9,'$INSUNITS',70,4,9,'$MEASUREMENT',70,1,9,'$EXTMIN',10,0,20,0,30,0,9,'$EXTMAX',10,doc.width,20,doc.height,30,0,0,'ENDSEC');
 const colors=[...new Set(doc.paths.map(p=>p.color))];
 put(0,'SECTION',2,'TABLES',0,'TABLE',2,'LAYER',70,colors.length);
 colors.forEach((c,i)=>put(0,'LAYER',100,'AcDbSymbolTableRecord',100,'AcDbLayerTableRecord',2,'COLOR_'+c.slice(1),70,0,62,i%7+1,6,'CONTINUOUS'));
 put(0,'ENDTAB',0,'ENDSEC',0,'SECTION',2,'ENTITIES');const seen=new Set<string>();
 for(const path of doc.paths)for(const r of flatten(path.d,tolerance)){
  if(r.points.length<3)continue;const points=r.points.map(p=>[Number(fmt(p.X)),Number(fmt(doc.height-p.Y))]);
  const sorted=points.map(p=>p.join(',')).sort().join(';');if(seen.has(sorted))continue;seen.add(sorted);
  put(0,'LWPOLYLINE',100,'AcDbEntity',8,'COLOR_'+path.color.slice(1),100,'AcDbPolyline',90,points.length,70,r.closed?1:0);
  for(const [x,y] of points)put(10,x,20,y);
 }
 put(0,'ENDSEC',0,'EOF');return pairs.join('\n')+'\n';
}
export async function pdfDocument(doc:VectorDoc){
 const {PDFDocument,rgb}=await import('pdf-lib');const pdf=await PDFDocument.create();const k=72/25.4;const page=pdf.addPage([doc.width*k,doc.height*k]);
 for(const p of doc.paths){const [r,g,b]=[1,3,5].map(i=>parseInt(p.color.slice(i,i+2),16)/255);page.drawSvgPath(p.d,{x:0,y:doc.height*k,scale:k,color:rgb(r,g,b),borderWidth:0});}
 pdf.setTitle('js.vector');pdf.setProducer('js.vector — local browser export');return pdf.save();
}
export function download(data:BlobPart,name:string,type:string){const blob=new Blob([data],{type});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
export function loadImage(url:string){return new Promise<HTMLImageElement>((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(new Error('image'));image.src=url;});}
export function createCanvas(width:number,height:number){if(width*height>32_000_000||width>16384||height>16384)throw new Error('rasterBudget');const canvas=document.createElement('canvas');canvas.width=Math.ceil(width);canvas.height=Math.ceil(height);return canvas;}
export async function pngDocument(doc:VectorDoc,dpi:number){const canvas=createCanvas(doc.width/25.4*dpi,doc.height/25.4*dpi);const image=await loadImage('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svgDocument(doc)));canvas.getContext('2d')!.drawImage(image,0,0,canvas.width,canvas.height);return canvasPng(canvas,dpi);}
function crc32(data:Uint8Array){let c=0xffffffff;for(const byte of data){c^=byte;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;}
export function pngDpi(bytes:Uint8Array,dpi:number){
 const parts:Uint8Array[]=[bytes.slice(0,8)];let at=8;while(at+12<=bytes.length){const v=new DataView(bytes.buffer,bytes.byteOffset+at);const len=v.getUint32(0),type=new TextDecoder().decode(bytes.slice(at+4,at+8));if(type!=='pHYs')parts.push(bytes.slice(at,at+len+12));at+=len+12;if(type==='IHDR'){
 const chunk=new Uint8Array(21);const view=new DataView(chunk.buffer);view.setUint32(0,9);chunk.set(new TextEncoder().encode('pHYs'),4);view.setUint32(8,Math.round(dpi/0.0254));view.setUint32(12,Math.round(dpi/.0254));chunk[16]=1;view.setUint32(17,crc32(chunk.slice(4,17)));parts.push(chunk);
 }}const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let pos=0;parts.forEach(p=>{out.set(p,pos);pos+=p.length;});return out;
}
export async function canvasPng(canvas:HTMLCanvasElement,dpi:number){const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('rasterBudget')),'image/png'));const bytes=pngDpi(new Uint8Array(await blob.arrayBuffer()),dpi);canvas.width=canvas.height=1;return bytes;}
export async function printPng(imageUrl:string,result:CutResult,s:CutSettings,dpi:number,whiteBorder:boolean){
 const canvas=createCanvas(s.sheetW/25.4*dpi,s.sheetH/25.4*dpi),ctx=canvas.getContext('2d')!;const k=dpi/25.4;ctx.scale(k,k);
 if(whiteBorder){ctx.fillStyle='#ffffff';for(const p of result.doc.paths)ctx.fill(new Path2D(p.d),'nonzero');}
 const image=await loadImage(imageUrl);const h=s.width*image.height/image.width;
 for(const p of result.positions){ctx.save();ctx.translate(p.x+result.designW/2,p.y+result.designH/2);ctx.rotate(s.rotation*Math.PI/180);ctx.scale(s.mirror?-1:1,1);ctx.drawImage(image,-s.width/2,-h/2,s.width,h);ctx.restore();}
 return canvasPng(canvas,dpi);
}
export async function printPdf(bytes:Uint8Array,width:number,height:number){const {PDFDocument}=await import('pdf-lib');const pdf=await PDFDocument.create();const page=pdf.addPage([width*72/25.4,height*72/25.4]);const png=await pdf.embedPng(bytes);page.drawImage(png,{x:0,y:0,width:page.getWidth(),height:page.getHeight()});return pdf.save();}
export async function zipDocument(doc:VectorDoc,settings:CutSettings,info:string,print?:Uint8Array){const {zipSync,strToU8}=await import('fflate');const files:Record<string,Uint8Array>={'design.svg':strToU8(svgDocument(doc,false,settings.mirror)),'cut.dxf':strToU8(dxfDocument(doc,settings.tolerance)),'README.txt':strToU8(info)};
 for(const color of new Set(doc.paths.filter(p=>!p.role).map(p=>p.color))){const layer={...doc,paths:doc.paths.filter(p=>p.color===color||p.role)};files['layers/'+color.slice(1)+'.svg']=strToU8(svgDocument(layer,false,settings.mirror));files['layers/'+color.slice(1)+'.dxf']=strToU8(dxfDocument(layer,settings.tolerance));}if(print)files['print.png']=print;return zipSync(files,{level:6});}
