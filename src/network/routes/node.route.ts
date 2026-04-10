import { authMiddleware } from "@/middleware/auth";
import { apiKeyMiddleware } from "@/middleware/apiKey";
import NodeController from "../controllers/node.controller";
import { Response, Request, NextFunction, Router } from "express";

const node: Router = Router();
const nodeController = new NodeController();

node
    .route("/list")
    .get((req: Request, res: Response, next: NextFunction) =>
        nodeController.listAllNodes(req, res, next))

node
    .route("/:uuid")
    .get((req: Request, res: Response, next: NextFunction) =>
        nodeController.getNodeById(req, res, next))

node
    .route("/location/:location_code")
    .get((req: Request, res: Response, next: NextFunction) =>
        nodeController.getNodesByLocation(req, res, next))

node
    .route("/create")
    .post((req: Request, res: Response, next: NextFunction) =>
        nodeController.createNode(req, res, next))

node
    .route("/update/:uuid")
    .patch((req: Request, res: Response, next: NextFunction) =>
        nodeController.updateNode(req, res, next))

node
    .route("/delete/:uuid")
    .delete((req: Request, res: Response, next: NextFunction) =>
        nodeController.deleteNode(req, res, next))

node
    .route("/api-token/create/:uuid")
    .patch((req: Request, res: Response, next: NextFunction) =>
        nodeController.createNodeApiToken(req, res, next))

export default node;