// QR Code Model 2, version 6, low error correction, byte mode, mask 0.
// Suitable for URLs of up to 134 UTF-8 bytes.
const SIZE = 41;
const DATA = 136;
const ECC = 18;
function multiply(a,b) {
  let z=0;
  for(let i=7;i>=0;i--) {
    z=(z<<1)^((z>>>7)*0x11d);
    z^=((b>>>i)&1)*a;
  }
  return z;
}
function remainder(data) {
  const divisor=new Uint8Array(ECC);
  divisor[ECC-1]=1;
  let root=1;
  for(let i=0;i<ECC;i++) {
    for(let j=0;j<ECC;j++) {
      divisor[j]=multiply(divisor[j],root);
      if(j+1<ECC) divisor[j]^=divisor[j+1];
    }
    root=multiply(root,2);
  }
  const result=new Uint8Array(ECC);
  for(const byte of data) {
    const factor=byte^result[0];
    result.copyWithin(0,1);
    result[ECC-1]=0;
    for(let i=0;i<ECC;i++) result[i]^=multiply(divisor[i],factor);
  }
  return result;
}
export function qrMatrix(value) {
  const input=Buffer.from(value,'utf8');
  if(input.length>134) throw new Error('QR link is too long. Configure a shorter public URL.');
  const bits=[];
  const add=(v,n)=>{for(let i=n-1;i>=0;i--) bits.push((v>>>i)&1);};
  add(4,4); add(input.length,8);
  for(const b of input) add(b,8);
  add(0,Math.min(4,DATA*8-bits.length));
  while(bits.length%8) bits.push(0);
  const words=[];
  for(let i=0;i<bits.length;i+=8) words.push(bits.slice(i,i+8).reduce((a,b)=>a*2+b,0));
  const firstPadding=words.length;
  while(words.length<DATA) words.push((words.length-firstPadding)%2===0?0xec:0x11);
  const blocks=[words.slice(0,68),words.slice(68)];
  const errors=blocks.map(remainder);
  const code=[];
  for(let i=0;i<68;i++) code.push(blocks[0][i],blocks[1][i]);
  for(let i=0;i<ECC;i++) code.push(errors[0][i],errors[1][i]);
  const m=Array.from({length:SIZE},()=>Array(SIZE).fill(false));
  const marked=Array.from({length:SIZE},()=>Array(SIZE).fill(false));
  function set(x,y,black) {
    if(x>=0&&y>=0&&x<SIZE&&y<SIZE) {m[y][x]=!!black;marked[y][x]=true;}
  }
  function finder(cx,cy) {
    for(let dy=-4;dy<=4;dy++) for(let dx=-4;dx<=4;dx++) {
      const d=Math.max(Math.abs(dx),Math.abs(dy));
      set(cx+dx,cy+dy,d!==2&&d!==4);
    }
  }
  for(let i=0;i<SIZE;i++) {set(6,i,i%2===0);set(i,6,i%2===0);}
  finder(3,3); finder(SIZE-4,3); finder(3,SIZE-4);
  for(let dy=-2;dy<=2;dy++) for(let dx=-2;dx<=2;dx++) set(34+dx,34+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1);
  const format=0x77c4;
  const f=i=>(format>>>i)&1;
  for(let i=0;i<=5;i++) set(8,i,f(i));
  set(8,7,f(6));set(8,8,f(7));set(7,8,f(8));
  for(let i=9;i<15;i++) set(14-i,8,f(i));
  for(let i=0;i<8;i++) set(SIZE-1-i,8,f(i));
  for(let i=8;i<15;i++) set(8,SIZE-15+i,f(i));
  set(8,SIZE-8,true);
  let index=0;
  for(let right=SIZE-1;right>=1;right-=2) {
    if(right===6) right=5;
    for(let vert=0;vert<SIZE;vert++) {
      const y=((right+1)&2)===0?SIZE-1-vert:vert;
      for(let dx=0;dx<2;dx++) {
        const x=right-dx;
        if(marked[y][x]) continue;
        const bit=index<code.length*8?((code[index>>>3]>>>(7-(index&7)))&1):0;
        m[y][x]=Boolean(bit^((x+y)%2===0?1:0));
        index++;
      }
    }
  }
  return m;
}
export function qrSvg(value) {
  const matrix=qrMatrix(value);
  let path='';
  for(let y=0;y<SIZE;y++) for(let x=0;x<SIZE;x++) if(matrix[y][x]) path+=`M${x+4},${y+4}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 49 49" shape-rendering="crispEdges"><rect width="49" height="49" fill="white"/><path d="${path}" fill="#111"/></svg>`;
}
