// Render with the phone's fonts so the currency and local menu names print
// as displayed, without a separate font download or external receipt service.
const width = 420;
const height = 595;
const scale = 3;

function receiptPages(cafe, {bill,table}, money) {
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale,scale);
  const pages = [];
  const green = '#254837';
  const muted = '#56655c';
  const paidAt = new Date(bill.paid_at.replace(' ','T')+'Z').toLocaleString('en-GB',{
    timeZone:cafe.timeZone, dateStyle:'medium', timeStyle:'short'
  });

  function label(text,x,y,size=11,bold=false,align='left',color=green,max=364){
    ctx.fillStyle=color;
    ctx.textAlign=align;
    ctx.font=(bold?'bold ':'')+size+'px Arial, sans-serif';
    ctx.fillText(text,x,y,max);
  }
  function rule(y){
    ctx.fillStyle='#d5ded6';
    ctx.fillRect(28,y,364,0.8);
  }
  function beginPage(){
    ctx.fillStyle='white';
    ctx.fillRect(0,0,width,height);
    ctx.fillStyle=green;
    ctx.fillRect(0,0,width,7);
    label(cafe.name,28,44,21,true,'left',green,280);
    label('PAID',392,43,12,true,'right');
    label(cafe.address,28,63,10,false,'left',muted);
    rule(79);
    label('Bill #'+bill.id+'   ·   Table '+table,28,101,11,true,'left',green,190);
    label(paidAt,392,101,10,false,'right',muted,165);
    label('ITEM',28,132,9,true);
    label('QTY',235,132,9,true,'right');
    label('PRICE',306,132,9,true,'right');
    label('AMOUNT',392,132,9,true,'right');
    rule(141);
  }
  function finishPage(){
    rule(551);
    label('Thank you for visiting!',28,574,10,true);
    label('Page '+(pages.length+1),392,574,9,false,'right',muted);
    const binary=atob(canvas.toDataURL('image/jpeg',0.96).split(',')[1]);
    pages.push(Uint8Array.from(binary,char=>char.charCodeAt(0)));
  }
  beginPage();
  let y=164;
  for(const [index,item] of bill.items.entries()){
    const lines=[''];
    ctx.font='11px Arial, sans-serif';
    for(const word of item.name.split(/\s+/)){
      let line=lines.at(-1);
      if(line && ctx.measureText(line+' '+word).width>176){
        lines.push('');
        line='';
      }
      lines[lines.length-1]=line?line+' '+word:word;
    }
    const rowHeight=25+14*(lines.length-1);
    const reserve=index===bill.items.length-1 ? 66 : 0;
    if(y+rowHeight+reserve>545){
      finishPage();
      beginPage();
      y=164;
    }
    lines.forEach((line,i)=>label(line,28,y+14*i,11,false,'left',green,176));
    label(item.quantity,235,y,11,false,'right');
    label(money(item.price),306,y,11,false,'right',muted,65);
    label(money(item.total),392,y,11,true,'right',green,80);
    y+=rowHeight;
    rule(y-16);
  }
  ctx.fillStyle='#edf3eb';
  ctx.fillRect(28,y-5,364,40);
  label('Total paid',38,y+20,14,true);
  label(money(bill.total),382,y+20,16,true,'right',green,210);
  label('Paid via '+bill.method,28,y+54,11,false,'left',muted);
  finishPage();
  return pages;
}

// Each PDF page uses one JPEG image. Track byte offsets for the PDF index.
function makePdf(pages){
  const chunks=[];
  const offsets=[0];
  const encoder=new TextEncoder();
  let length=0;
  function append(value){
    const bytes=typeof value==='string'?encoder.encode(value):value;
    chunks.push(bytes);
    length+=bytes.length;
  }
  function object(body,stream){
    const id=offsets.length;
    offsets.push(length);
    append(`${id} 0 obj\n<< ${body}`);
    if(stream){
      append(` /Length ${stream.length} >>\nstream\n`);
      append(stream);
      append('\nendstream');
    }else append(' >>');
    append('\nendobj\n');
  }
  append('%PDF-1.4\n%âãÏÓ\n');
  object('/Type /Catalog /Pages 2 0 R');
  const kids=pages.map((_,i)=>(3+i*3)+' 0 R').join(' ');
  object(`/Type /Pages /Count ${pages.length} /Kids [${kids}]`);
  for(const jpg of pages){
    const page=offsets.length;
    object(`/Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}]
      /Resources << /XObject << /Receipt ${page+1} 0 R >> >> /Contents ${page+2} 0 R`);
    object(`/Type /XObject /Subtype /Image /Width ${width*scale} /Height ${height*scale}
      /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`,jpg);
    object('',encoder.encode(`q ${width} 0 0 ${height} 0 0 cm /Receipt Do Q`));
  }
  const start=length;
  append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for(const offset of offsets.slice(1))append(String(offset).padStart(10,'0')+' 00000 n \n');
  append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(chunks,{type:'application/pdf'});
}

export function downloadReceipt(cafe,guest,money){
  const pdf=makePdf(receiptPages(cafe,guest,money));
  const link=document.createElement('a');
  link.href=URL.createObjectURL(pdf);
  link.download='Bill-'+guest.bill.id+'.pdf';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}
