import Api from "@/lib/api";
import api from "@/lib/xior";
import prisma from "@/db/prisma";
import { HttpError } from "@/lib/error";
import { Request, Response, NextFunction } from "express";
class AllocationController extends Api {
    private httpError = new HttpError()

    public async listAllAllocationsByNodeId(req: Request, res: Response, next: NextFunction) {
        try {
            const { node_uuid } = req.params as { node_uuid: string };

            const node = await prisma.nodes.findUnique({
                where: { uuid: node_uuid },
                select: {
                    id: true,
                    domain: true,
                    host: true,
                    port: true,
                    api_key: true,
                }
            });

            if (!node) {
                return next(this.httpError.notFound("Node not found"));
            }

            const allocations = await prisma.allocations.findMany({
                where: { node_id: node.id }
            });

            const servers = await api(
                node.domain ? node.domain : `${node.host}:${node.port}`,
                node.api_key || undefined
            ).get(`/servers/node/${node.id}`);

            const allocations_with_servers = allocations?.map((allocation) => {
                const server = servers?.data?.data?.servers.find((server: any) => server.allocation_id === allocation.id);

                return {
                    ...allocation,
                    server: server ? server : null,
                }
            });

            const data = {
                node_uuid: node_uuid,
                allocations: allocations_with_servers
            }

            this.success(res, data, "listAllAllocationsByNodeId Routes");
        } catch (error: any) {
            const statusCode = error?.response?.status || 500;
            const errorMessage = error?.response?.data?.message || error?.message || "Unknown error";

            if (statusCode === 401) {
                return next(this.httpError.unauthorized(errorMessage));
            } else if (statusCode === 404) {
                return next(this.httpError.notFound(errorMessage));
            }

            next(this.httpError.internalServerError(errorMessage));
        }
    }

    public async getAllocationById(req: Request, res: Response, next: NextFunction) {
        try {
            const { uuid } = req.params as { uuid: string };

            const allocation = await prisma.allocations.findUnique({
                where: { uuid: uuid },
            });

            if (!allocation) {
                return next(this.httpError.notFound("Allocation not found"));
            }

            const data = {
                allocation: allocation,
            }

            this.success(res, data, "getAllocationById Route");
        } catch (error) {
            next(this.httpError.internalServerError(error instanceof Error ? error.message : "Unknown error"));
        }
    }

    public async disconnectAllocationFromServer(req: Request, res: Response, next: NextFunction) {
        try {
            const { id } = req.body;

            const allocation = await prisma.allocations.findUnique({
                where: { id: id },
            });

            if (!allocation) {
                return next(this.httpError.notFound("Allocation not found"));
            }

            await prisma.allocations.update({
                where: { id: id },
                data: {
                    server_id: null,
                    server_name: null,
                },
            });

            const data = {
                message: "Allocation disconnected from server successfully",
            }

            this.success(res, data, "disconnectAllocationFromServer Route");
        } catch (error) {
            next(this.httpError.internalServerError(error instanceof Error ? error.message : "Unknown error"));
        }
    }

    public async createAllocation(req: Request, res: Response, next: NextFunction) {
        try {
            const { node_uuid, ip } = req.body;

            const node = await prisma.nodes.findUnique({
                where: { uuid: node_uuid },
            });

            if (!node) {
                return next(this.httpError.notFound("Node not found"));
            }

            const allocation = await prisma.allocations.create({
                data: {
                    ip: ip,
                    node: {
                        connect: { id: node.id }
                    },
                },
            });

            const data = {
                allocation: allocation,
            }

            this.success(res, data, "createAllocation Route");
        } catch (error) {
            next(this.httpError.internalServerError(error instanceof Error ? error.message : "Unknown error"));
        }
    }

    public async deleteAllocation(req: Request, res: Response, next: NextFunction) {
        try {
            const { uuid } = req.params as { uuid: string };

            const allocation = await prisma.allocations.findUnique({
                where: { uuid: uuid },
                select: {
                    id: true,
                    node: {
                        select: {
                            uuid: true,
                            domain: true,
                            host: true,
                            port: true,
                            api_key: true,
                        }
                    }
                }
            });

            if (!allocation) {
                return next(this.httpError.notFound("Allocation not found"));
            }

            const servers = await api(
                allocation.node.domain ? allocation.node.domain : `${allocation.node.host}:${allocation.node.port}`,
                allocation.node.api_key || undefined
            ).get(`/servers/allocation/${allocation.id}`);

            const server = servers.data.data.server.allocation_id === allocation.id

            if (server) {
                return next(this.httpError.conflict("Allocation is currently in use by a server"));
            }


            await prisma.allocations.delete({
                where: { id: allocation.id },
            });

            const data = {
                message: "Allocation deleted successfully",
            }

            this.success(res, data, "deleteAllocation Route");
        } catch (error: any) {
            const statusCode = error?.response?.status || 500;
            const errorMessage = error?.response?.data?.message || error?.message || "Unknown error";

            if (statusCode === 401) {
                return next(this.httpError.unauthorized(errorMessage));
            } else if (statusCode === 404) {
                return next(this.httpError.notFound(errorMessage));
            }

            next(this.httpError.internalServerError(errorMessage));
        }
    }
}

export default AllocationController;