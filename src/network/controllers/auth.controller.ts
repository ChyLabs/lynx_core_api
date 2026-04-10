import Api from "@/lib/api";
import prisma from "@/db/prisma";
import appConfig from "@/config";
import { Bcrypt } from "@/lib/bcrypt";
import { HttpError } from "@/lib/error";
import { CipherToken } from "@/lib/token";
import { Request, Response, NextFunction } from "express";

class AuthController extends Api {
    private bcrypt = new Bcrypt()
    private httpError = new HttpError()
    private cipherToken = new CipherToken(appConfig.ENC_KEY_SECRET, appConfig.CIPHER_KEY_SECRET);

    public async login(req: Request, res: Response, next: NextFunction) {
        try {
            const { email, password } = await req.body;

            const user = await prisma.users.findFirst({
                where: { email: email }
            })

            if (!user) {
                return next(this.httpError.notFound("User Not Found"))
            }

            const passwordMatch = await this.bcrypt.compare(password, user.password);

            if (!passwordMatch) {
                return next(this.httpError.unauthorized("Invalid Credentials"));
            }

            const encryptToken = await this.cipherToken.encrypt({
                id: user.id,
                uuid: user.uuid,
                name: user.user_name as string,
                email: user.email as string,
                expiresAt: Date.now() + 1000 * 60 * 60 * 24 * 30,
                issuedAt: Date.now()
            })

            const data = {
                token: encryptToken
            }

            this.success(res, data, "Login Route")
        } catch (error) {
            next(error)
        }
    }

    public async register(req: Request, res: Response, next: NextFunction) {
        try {
            const { user_name, first_name, last_name, email, password } = await req.body;

            const user = await prisma.users.findUnique({
                where: { email: email }
            })

            if (user) {
                return next(this.httpError.conflict("Account is already taken"));
            }

            const passwordHashed = await this.bcrypt.hash(password);

            const role = await prisma.roles.findFirst({
                where: { name: "USER" }
            })

            await prisma.users.create({
                data: {
                    user_name: user_name,
                    first_name: first_name,
                    last_name: last_name,
                    email: email,
                    role: {
                        connect: {
                            id: role?.id
                        }
                    },
                    password: passwordHashed
                }
            })

            const data = {
                message: "Account Created"
            }

            this.created(res, data, "Register Route")
        } catch (error) {
            next(error)
        }
    }

    public async sessionToken(req: Request, res: Response, next: NextFunction) {
        try {
            const user = await prisma.users.findUnique({
                where: { uuid: req.user.uuid },
                select: {
                    user_name: true,
                    email: true,
                    role: {
                        select: {
                            name: true
                        }
                    },
                }
            })

            const data = {
                user: user
            }

            this.success(res, data, "SessionToken")
        } catch (error) {
            next(error)
        }
    }
}

export default AuthController;