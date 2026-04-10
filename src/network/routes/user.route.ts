import { authMiddleware } from "@/middleware/auth";
import UserController from "../controllers/user.controller";
import { Response, Request, NextFunction, Router } from "express";

const user: Router = Router();
const userController = new UserController();

user
    .route("/list")
    .get((req: Request, res: Response, next: NextFunction) =>
        userController.listAllUsers(req, res, next))

user
    .route("/:user_uuid")
    .get(authMiddleware, (req: Request, res: Response, next: NextFunction) =>
        userController.getUserById(req, res, next))

user
    .route("/update/:user_uuid")
    .patch(authMiddleware, (req: Request, res: Response, next: NextFunction) =>
        userController.updateUser(req, res, next))

export default user;
