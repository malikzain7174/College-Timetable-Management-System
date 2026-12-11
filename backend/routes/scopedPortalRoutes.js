"use strict";
const router=require("express").Router();
const {HttpError}=require("../lib/httpError");
router.use((req,res,next)=>{if(process.env.DB_PROVIDER!=="postgres")return next(new HttpError(501,"Scoped portals require PostgreSQL."));next();});
const service=require("../postgres/scopedPortalService");
router.get("/",async(req,res)=>res.json({data:await service.list()}));
router.post("/",async(req,res)=>res.status(201).json({data:await service.create(req.body)}));
router.put("/:id",async(req,res)=>res.json({data:await service.change(req.params.id,req.body)}));
module.exports=router;
