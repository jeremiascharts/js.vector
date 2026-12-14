import {zlibSync} from 'fflate';
export type FixtureName='circle'|'rectangle'|'curves'|'star'|'letter'|'logo'|'multicolor'|'transparency'|'noise'|'lowres'|'overlap'|'tiny'|'asymmetric'|'multilayer';
export const fixtureNames:FixtureName[]=['circle','rectangle','curves','star','letter','logo','multicolor','transparency','noise','lowres','overlap','tiny','asymmetric','multilayer'];
export function fixture(name:FixtureName,size=128){const width=name==='lowres'?32:size,height=width,data=new Uint8ClampedArray(width*height*4);let rng=12345;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){const u=x/width,v=y/height,dx=u-.5,dy=v-.5,r=Math.hypot(dx,dy);let color:number[]|undefined;
 if(name==='circle'&&r<.32)color=[15,80,60];
 if(name==='rectangle'&&u>.15&&u<.85&&v>.2&&v<.7)color=[15,80,60];
 if(name==='curves'&&Math.abs(v-(.5+Math.sin(u*6.28)*.2))<.06&&u>.1&&u<.9)color=[15,80,60];
 if(name==='star'&&r<.23+.12*Math.cos(Math.atan2(dy,dx)*5))color=[222,166,50];
 if(['letter','transparency','lowres'].includes(name)&&r>.18&&r<.36)color=[15,80,60];
 if(name==='logo'&&((u>.15&&u<.3&&v>.15&&v<.85)||(v>.7&&v<.85&&u>.15&&u<.8)))color=[0,0,0];
 if(['multicolor','multilayer','overlap'].includes(name)){if((u-.4)**2+(v-.4)**2<.1)color=[15,80,60];if(u>.4&&u<.85&&v>.4&&v<.8)color=[222,166,50];if(name==='multilayer'&&r<.09)color=[201,62,65];}
 if(name==='noise'){rng=(Math.imul(rng,1664525)+1013904223)>>>0;if(r<.32||rng%17===0)color=[15,80,60];}
 if(name==='tiny'){if(r>.2&&r<.3||(u>.85&&u<.875&&v>.1&&v<.125))color=[15,80,60];}
 if(name==='asymmetric'&&(u>.1&&u<.3&&v>.15&&v<.8||u>.3&&u<.7&&v>.6&&v<.8))color=[15,80,60];
 if(color){const i=(y*width+x)*4;data.set([...color,255],i);}}
 return {data,width,height};
}
function crc(data:Uint8Array){let c=0xffffffff;for(const b of data){c^=b;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;}
function chunk(name:string,data:Uint8Array){const b=new Uint8Array(data.length+12),v=new DataView(b.buffer);v.setUint32(0,data.length);b.set(new TextEncoder().encode(name),4);b.set(data,8);v.setUint32(b.length-4,crc(b.slice(4,-4)));return b;}
export function png(f:ReturnType<typeof fixture>){const header=new Uint8Array(13),v=new DataView(header.buffer);v.setUint32(0,f.width);v.setUint32(4,f.height);header[8]=8;header[9]=6;const raw=new Uint8Array((f.width*4+1)*f.height);for(let y=0;y<f.height;y++)raw.set(f.data.slice(y*f.width*4,(y+1)*f.width*4),y*(f.width*4+1)+1);const parts=[new Uint8Array([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',zlibSync(raw)),chunk('IEND',new Uint8Array())];const out=new Uint8Array(parts.reduce((n,b)=>n+b.length,0));let p=0;parts.forEach(b=>{out.set(b,p);p+=b.length;});return out;}
