const express=require("express");
const {HttpError}=require("../lib/httpError");
const router=express.Router();
const service=()=>{
  if(process.env.DB_PROVIDER!=="postgres")throw new HttpError(501,"Academic operations require PostgreSQL.");
  return require("../postgres/academicOperationsService");
};
router.get("/events/:sessionId",async(req,res)=>res.json({data:await service().listEvents(req.params.sessionId)}));
router.post("/events",async(req,res)=>res.status(201).json({data:await service().createEvent(req.body)}));
router.patch("/events/:id/cancel",async(req,res)=>{await service().cancelEvent(req.params.id);res.json({success:true});});
router.get("/substitutes/:sessionId",async(req,res)=>res.json({data:await service().substituteSuggestions(req.params.sessionId,req.query.date,req.query.teacherId)}));
router.get("/duties/:sessionId",async(req,res)=>res.json({data:await service().listDuties(require("../lib/httpError").positiveId(req.params.sessionId,"academic session"))}));
router.post("/duties",async(req,res)=>res.status(201).json({data:await service().assignSubstitute(req.body)}));
router.patch("/duties/:id/cancel",async(req,res)=>{await service().cancelDuty(req.params.id);res.json({success:true});});
module.exports=router;
