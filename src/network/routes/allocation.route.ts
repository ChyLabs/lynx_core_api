import { authMiddleware } from "@/middleware/auth";
import { apiKeyMiddleware } from "@/middleware/apiKey";
import { Response, Request, NextFunction, Router } from "express";
import AllocationController from "../controllers/allocation.controller";

const allocation: Router = Router();
const allocationController = new AllocationController();

allocation
    .route("/list/:node_uuid")
    .get((req: Request, res: Response, next: NextFunction) =>
        allocationController.listAllAllocationsByNodeId(req, res, next))

allocation
    .route("/:uuid")
    .get((req: Request, res: Response, next: NextFunction) =>
        allocationController.getAllocationById(req, res, next))

allocation
    .route("/disconnect")
    .patch((req: Request, res: Response, next: NextFunction) =>
        allocationController.disconnectAllocationFromServer(req, res, next))

allocation
    .route("/create")
    .post((req: Request, res: Response, next: NextFunction) =>
        allocationController.createAllocation(req, res, next))

allocation
    .route("/delete/:uuid")
    .delete((req: Request, res: Response, next: NextFunction) =>
        allocationController.deleteAllocation(req, res, next))


export default allocation;