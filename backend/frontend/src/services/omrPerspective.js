export async function correctSheetPerspective(image,aspectRatio){
 if(!Number.isFinite(aspectRatio)||aspectRatio<0.25||aspectRatio>4)throw Error("Select a calibrated sheet template first.");
 const module=await import("@techstark/opencv-js");
 const cv=await (module.default??module);
 if(typeof cv.Mat!=="function")throw Error("OpenCV initialization failed.");
 const objects=[];
 const keep=m=>{objects.push(m);return m;};
 try{
  const src=keep(cv.matFromImageData(image)),small=keep(new cv.Mat()),gray=keep(new cv.Mat()),edges=keep(new cv.Mat());
  const scale=Math.min(1,1200/Math.max(image.width,image.height));
  cv.resize(src,small,new cv.Size(Math.round(image.width*scale),Math.round(image.height*scale)),0,0,cv.INTER_AREA);
  cv.cvtColor(small,gray,cv.COLOR_RGBA2GRAY);
  cv.GaussianBlur(gray,gray,new cv.Size(5,5),0);
  cv.Canny(gray,edges,50,150);
  const contours=keep(new cv.MatVector()),hierarchy=keep(new cv.Mat());
  cv.findContours(edges,contours,hierarchy,cv.RETR_EXTERNAL,cv.CHAIN_APPROX_SIMPLE);
  let best=null,bestArea=0;
  for(let i=0;i<contours.size();i++){
   const contour=contours.get(i),poly=new cv.Mat();
   try{
    cv.approxPolyDP(contour,poly,0.02*cv.arcLength(contour,true),true);
    if(poly.rows!==4||!cv.isContourConvex(poly))continue;
    const area=Math.abs(cv.contourArea(poly));
    if(area<small.cols*small.rows*0.55||area<=bestArea)continue;
    const points=Array.from({length:4},(_,j)=>({x:poly.data32S[j*2]/scale,y:poly.data32S[j*2+1]/scale}));
    const sums=[...points].sort((a,b)=>a.x+a.y-b.x-b.y);
    const diffs=[...points].sort((a,b)=>a.y-a.x-(b.y-b.x));
    const ordered=[sums[0],diffs[0],sums[3],diffs[3]];
    if(new Set(ordered).size!==4)continue;
    best=ordered;bestArea=area;
   }finally{poly.delete();contour.delete();}
  }
  if(!best)throw Error("No reliable outer sheet boundary found. Use a straight scan with all four paper edges visible.");
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const observed=(distance(best[0],best[1])+distance(best[3],best[2]))/(distance(best[0],best[3])+distance(best[1],best[2]));
  if(Math.abs(observed/aspectRatio-1)>0.25)throw Error("Detected sheet orientation or shape does not match the template. Rotate manually before correcting.");
  const h=Math.round(Math.min(3000,3000/aspectRatio,Math.sqrt(8000000/aspectRatio),Math.max(distance(best[0],best[3]),distance(best[1],best[2]))));
  const w=Math.round(h*aspectRatio);
  const from=keep(cv.matFromArray(4,1,cv.CV_32FC2,best.flatMap(p=>[p.x,p.y])));
  const to=keep(cv.matFromArray(4,1,cv.CV_32FC2,[0,0,w-1,0,w-1,h-1,0,h-1]));
  const transform=keep(cv.getPerspectiveTransform(from,to)),out=keep(new cv.Mat());
  cv.warpPerspective(src,out,transform,new cv.Size(w,h),cv.INTER_LINEAR,cv.BORDER_CONSTANT,new cv.Scalar(255,255,255,255));
  return new ImageData(new Uint8ClampedArray(out.data),w,h);
 }finally{for(const m of objects.reverse())m.delete();}
}
