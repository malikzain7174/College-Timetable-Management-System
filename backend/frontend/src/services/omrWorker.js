import {analyzeImage,refineTemplateAlignment} from "./omrRecognition.js";
import {detectHsscLayout,analyzeHssc} from "./omrHssc.js";
import {recognizeRollNumber} from "./omrRollNumber.js";
self.onmessage=({data})=>{
 try{
  const {image,template,count,registration,grid,operation}=data;
  if(operation==="roll"){self.postMessage({result:recognizeRollNumber(image,grid)});return;}
  if(operation==="hssc"){const aligned=registration??detectHsscLayout(image);self.postMessage({result:{registration:aligned,observations:analyzeHssc(image,aligned.template)}});return;}
  if(operation!=="answers")throw Error("Unknown OMR operation.");
  const aligned=registration??refineTemplateAlignment(image,template);
  self.postMessage({result:{registration:aligned,observations:analyzeImage(image,aligned.template,count)}});
 }catch(error){self.postMessage({error:error.message});}
};
