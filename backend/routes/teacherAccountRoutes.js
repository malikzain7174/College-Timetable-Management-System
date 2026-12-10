const express = require("express");
const { HttpError } = require("../lib/httpError");
const router=express.Router();
const service=()=>{
  if(process.env.DB_PROVIDER!=="postgres")throw new HttpError(501,"Teacher account management requires PostgreSQL.");
  return require("../postgres/teacherAccountService");
};
router.get("/",async(req,res)=>res.json({data:await service().listAccounts()}));
router.post("/",async(req,res)=>res.status(201).json({data:await service().createAccount(req.body)}));
router.patch("/:id",async(req,res)=>res.json({data:await service().changeAccount(req.params.id,req.body)}));
module.exports=router;
