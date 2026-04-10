import { authMiddleware } from "@/middleware/auth";
import { apiKeyMiddleware } from "@/middleware/apiKey";
import ServerController from "../controllers/server.controller";
import { Response, Request, NextFunction, Router } from "express";

const server: Router = Router();
const serverController = new ServerController();

server
    .route("/list")
    .get(authMiddleware, (req: Request, res: Response, next: NextFunction) =>
        serverController.listAllServers(req, res, next))

server
    .route("/user/list")
    .get(authMiddleware, (req: Request, res: Response, next: NextFunction) =>
        serverController.listAllServersByUserId(req, res, next))

server
    .route("/list/:node_uuid")
    .get((req: Request, res: Response, next: NextFunction) =>
        serverController.listAllServersByNodeId(req, res, next))

server
    .route("/:server_uuid")
    .get(authMiddleware, (req: Request, res: Response, next: NextFunction) =>
        serverController.getServerById(req, res, next))

server
    .route("/create")
    .post(authMiddleware, (req: Request, res: Response, next: NextFunction) =>
        serverController.createServer(req, res, next))

server
    .route("/update/:node_uuid/:server_uuid")
    .patch(authMiddleware, (req: Request, res: Response, next: NextFunction) =>
        serverController.updateServer(req, res, next))

server
    .route("/start/:node_uuid/:server_uuid")
    .patch(authMiddleware, (req: Request, res: Response, next: NextFunction) =>
        serverController.startServer(req, res, next))

server
    .route("/restart/:node_uuid/:server_uuid")
    .patch(authMiddleware, (req: Request, res: Response, next: NextFunction) =>
        serverController.restartServer(req, res, next))

server
    .route("/stop/:node_uuid/:server_uuid")
    .patch(authMiddleware, (req: Request, res: Response, next: NextFunction) =>
        serverController.stopServer(req, res, next))

server
    .route("/delete/:node_uuid/:server_uuid")
    .delete(authMiddleware, (req: Request, res: Response, next: NextFunction) =>
        serverController.deleteServer(req, res, next))

server.route("/permissions/:server_uuid")
    .get(authMiddleware, (req: Request, res: Response, next: NextFunction) =>
        serverController.listAllServerPermissionsByServerId(req, res, next))

server.route("/:server_uuid/permissions/create")
    .post(authMiddleware, (req: Request, res: Response, next: NextFunction) =>
        serverController.createServerPermission(req, res, next))

server.route("/:server_uuid/logs")
    .get(authMiddleware, (req: Request, res: Response, next: NextFunction) =>
        serverController.listServerLogs(req, res, next))

export default server;