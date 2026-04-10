import Api from "@/lib/api";
import prisma from "@/db/prisma";
import { Bcrypt } from "@/lib/bcrypt";
import { HttpError } from "@/lib/error";
import { Request, Response, NextFunction } from "express";

class UserController extends Api {
    private httpError = new HttpError();
    private bcrypt = new Bcrypt();

    public async listAllUsers(req: Request, res: Response, next: NextFunction) {
        try {
            const users = await prisma.users.findMany({
                select: {
                    id: true,
                    uuid: true,
                    user_name: true,
                    first_name: true,
                    last_name: true,
                    email: true,
                    role: {
                        select: { name: true }
                    },
                    created_at: true,
                    updated_at: true,
                }
            });

            const data = { users };
            this.success(res, data, "listAllUsers Routes");
        } catch (error) {
            next(this.httpError.internalServerError(error instanceof Error ? error.message : "Unknown error"));
        }
    }

    public async getUserById(req: Request, res: Response, next: NextFunction) {
        try {
            const { user_uuid } = req.params as { user_uuid: string };

            const user = await prisma.users.findUnique({
                where: { uuid: user_uuid },
                select: {
                    id: true,
                    user_name: true,
                    first_name: true,
                    last_name: true,
                    email: true,
                    role: {
                        select: { name: true }
                    },
                    created_at: true,
                    updated_at: true,
                }
            });

            if (!user) {
                return next(this.httpError.notFound("User not found"));
            }

            const data = { user };
            this.success(res, data, "getUserById Routes");
        } catch (error) {
            next(this.httpError.internalServerError(error instanceof Error ? error.message : "Unknown error"));
        }
    }

    public async updateUser(req: Request, res: Response, next: NextFunction) {
        try {
            const { user_uuid } = req.params as { user_uuid: string };
            const { first_name, last_name, user_name, email, password } = req.body as {
                first_name?: string;
                last_name?: string;
                user_name?: string;
                email?: string;
                password?: string;
            };

            const existing = await prisma.users.findUnique({
                where: { uuid: user_uuid }
            });

            if (!existing) {
                return next(this.httpError.notFound("User not found"));
            }

            const updateData: {
                first_name?: string;
                last_name?: string;
                user_name?: string;
                email?: string;
                password?: string;
            } = {};

            if (first_name !== undefined) updateData.first_name = first_name;
            if (last_name !== undefined) updateData.last_name = last_name;
            if (user_name !== undefined) updateData.user_name = user_name;
            if (email !== undefined) updateData.email = email;
            if (password && password.length > 0) {
                updateData.password = await this.bcrypt.hash(password);
            }

            const user = await prisma.users.update({
                where: { id: existing.id },
                data: updateData,
                select: {
                    id: true,
                    user_name: true,
                    first_name: true,
                    last_name: true,
                    email: true,
                    role: {
                        select: { name: true }
                    },
                    created_at: true,
                    updated_at: true,
                }
            });

            const data = {
                user: user
            };
            this.success(res, data, "User updated successfully");
        } catch (error: any) {
            if (error?.code === "P2002") {
                const field = error?.meta?.target?.[0] as string | undefined;
                if (field === "user_name") {
                    return next(this.httpError.conflict("Username is already taken"));
                }
                if (field === "email") {
                    return next(this.httpError.conflict("Email is already in use"));
                }
            }
            next(this.httpError.internalServerError(error instanceof Error ? error.message : "Unknown error"));
        }
    }
}

export default UserController;
