import Api from "@/lib/api";
import api from "@/lib/xior";
import prisma from "@/db/prisma";
import { HttpError } from "@/lib/error";
import { Request, Response, NextFunction } from "express";

class ServerController extends Api {
    private httpError = new HttpError()

    public async listAllServers(req: Request, res: Response, next: NextFunction) {
        try {
            const nodes = await prisma.nodes.findMany({
                select: {
                    id: true,
                    uuid: true,
                    domain: true,
                    host: true,
                    port: true,
                    api_key: true,
                }
            });

            const nodesWithApiKey = nodes.filter(node => node.api_key);

            const nodeIdToUuidMap = new Map(nodes.map(node => [node.id, node.uuid]));

            const server_promises = nodesWithApiKey.map(async (node) => {
                try {
                    const response = await api(
                        node.domain ? node.domain : `${node.host}:${node.port}`,
                        node.api_key || undefined
                    ).get(`/servers/list`);

                    return {
                        node_id: node.id,
                        servers: response.data.data.servers || [],
                    };
                } catch (error) {
                    // Node unreachable or error, return empty servers list
                    return {
                        node_id: node.id,
                        servers: [],
                    };
                }
            });

            const response = await Promise.all(server_promises);

            const _servers = response.flatMap(response =>
                response.servers.map(server => ({
                    ...server,
                    node_uuid: nodeIdToUuidMap.get(server.node_id),
                }))
            );

            const uniqueServers = Array.from(
                new Map(_servers.map(server => [server.id, server])).values()
            );

            const allocation_ids = uniqueServers.map(server => server.allocation_id).filter(Boolean);

            const allocations = await prisma.allocations.findMany({
                where: {
                    id: { in: allocation_ids }
                },
                select: {
                    id: true,
                    ip: true,
                    server_id: true,
                    server_name: true,
                }
            });

            const allocation_map = new Map(allocations.map(alloc => [alloc.id, alloc]));

            const servers = uniqueServers.map(server => ({
                ...server,
                allocation: server.allocation_id ? allocation_map.get(server.allocation_id) : null,
            })).sort((a, b) => {
                const dateA = new Date(a.created_at || 0).getTime();
                const dateB = new Date(b.created_at || 0).getTime();
                return dateB - dateA;
            });

            const data = {
                servers: servers,
                total: servers.length,
                nodes_queried: nodes.length,
            };

            this.success(res, data, "listAllServers Routes");
        } catch (error) {

            console.log(error)
            const statusCode = error?.response?.status || 500;
            const errorMessage = error?.response?.data?.message || "Unknown error";

            if (statusCode === 401) {
                return next(this.httpError.unauthorized(errorMessage));
            } else if (statusCode === 404) {
                return next(this.httpError.notFound(errorMessage));
            }

            next(this.httpError.internalServerError(errorMessage));
        }
    }

    public async listAllServersByUserId(req: Request, res: Response, next: NextFunction) {
        try {
            const { id } = req.user as { id: string };

            const nodes = await prisma.nodes.findMany({
                select: {
                    id: true,
                    uuid: true,
                    domain: true,
                    host: true,
                    port: true,
                    api_key: true,
                }
            });

            const nodesWithApiKey = nodes.filter(node => node.api_key);

            const nodeIdToUuidMap = new Map(nodes.map(node => [node.id, node.uuid]));

            const owned_server_promises = nodesWithApiKey.map(async (node) => {
                const response = await api(
                    node.domain ? node.domain : `${node.host}:${node.port}`,
                    node.api_key || undefined
                ).get(`/servers/user/${id}`);

                return {
                    node_id: node.id,
                    servers: response.data.data.servers || [],
                };
            });

            const all_server_promises = nodesWithApiKey.map(async (node) => {
                const response = await api(
                    node.domain ? node.domain : `${node.host}:${node.port}`,
                    node.api_key || undefined
                ).get(`/servers/list`);

                return {
                    node_uuid: node.uuid,
                    servers: response.data.data.servers || [],
                };
            });

            const server_permissions = await prisma.serverPermission.findMany({
                where: {
                    user_id: id,
                    can_view: true,
                },
                select: {
                    server_id: true,
                }
            });

            const permitted_server_ids = server_permissions.map(perm => perm.server_id);

            const [owned_response, all_servers_response] = await Promise.all([
                Promise.all(owned_server_promises),
                Promise.all(all_server_promises)
            ]);

            // Build ID->UUID and ID->node_uuid mapping
            const serverIdToUuidMap = new Map();
            const serverIdToNodeUuidMap = new Map();

            all_servers_response.forEach(response => {
                response.servers.forEach(server => {
                    serverIdToUuidMap.set(server.id, server.uuid);
                    serverIdToNodeUuidMap.set(server.id, response.node_uuid);
                });
            });

            // Fetch permitted servers using UUID
            const permitted_server_promises = permitted_server_ids.map(async (server_id) => {
                const server_uuid = serverIdToUuidMap.get(server_id);
                const node_uuid = serverIdToNodeUuidMap.get(server_id);

                if (!server_uuid || !node_uuid) {
                    return null; // Server not found or node offline
                }

                const node = nodesWithApiKey.find(n => n.uuid === node_uuid);
                if (!node) return null;

                try {
                    const response = await api(
                        node.domain ? node.domain : `${node.host}:${node.port}`,
                        node.api_key || undefined
                    ).get(`/servers/${server_uuid}`);

                    if (response.data.data.server) {
                        return {
                            ...response.data.data.server,
                            node_uuid: node.uuid,
                        };
                    }
                } catch (error) {
                    return null;
                }
                return null;
            });

            const permitted_servers = await Promise.all(permitted_server_promises);

            const owned_servers_raw = owned_response.flatMap(response =>
                response.servers.map(server => ({
                    ...server,
                    node_uuid: nodeIdToUuidMap.get(server.node_id),
                }))
            );

            const unique_owned_servers = Array.from(
                new Map(owned_servers_raw.map(server => [server.id, server])).values()
            );

            const shared_servers_raw = permitted_servers.filter(server => server !== null);

            const owned_server_ids = new Set(unique_owned_servers.map(server => server.id));

            const shared_servers_filtered = shared_servers_raw.filter(server => !owned_server_ids.has(server.id));

            const all_allocation_ids = [
                ...unique_owned_servers.map(server => server.allocation_id),
                ...shared_servers_filtered.map(server => server.allocation_id)
            ].filter(Boolean);

            const allocations = await prisma.allocations.findMany({
                where: {
                    id: { in: all_allocation_ids }
                },
                select: {
                    id: true,
                    ip: true,
                    server_id: true,
                    server_name: true,
                }
            });

            const allocation_map = new Map(allocations.map(alloc => [alloc.id, alloc]));

            const owned_servers = unique_owned_servers.map(server => ({
                ...server,
                allocation: server.allocation_id ? allocation_map.get(server.allocation_id) : null,
            })).sort((a, b) => {
                const dateA = new Date(a.created_at || 0).getTime();
                const dateB = new Date(b.created_at || 0).getTime();
                return dateB - dateA;
            });

            const shared_servers = shared_servers_filtered.map(server => ({
                ...server,
                allocation: server.allocation_id ? allocation_map.get(server.allocation_id) : null,
            })).sort((a, b) => {
                const dateA = new Date(a.created_at || 0).getTime();
                const dateB = new Date(b.created_at || 0).getTime();
                return dateB - dateA;
            });

            const data = {
                owned_servers: owned_servers,
                shared_servers: shared_servers,
                total: owned_servers.length + shared_servers.length,
                nodes_queried: nodes.length,
            };

            this.success(res, data, "listAllServersByUserId Routes");
        } catch (error) {

            console.log(error)
            const statusCode = error?.response?.status || 500;
            const errorMessage = error?.response?.data?.message || "Unknown error";

            if (statusCode === 401) {
                return next(this.httpError.unauthorized(errorMessage));
            } else if (statusCode === 404) {
                return next(this.httpError.notFound(errorMessage));
            }

            next(this.httpError.internalServerError(errorMessage));
        }
    }

    public async listAllServersByNodeId(req: Request, res: Response, next: NextFunction) {
        try {
            const { node_uuid } = req.params as { node_uuid: string, server_uuid: string };

            const node = await prisma.nodes.findUnique({
                where: { uuid: node_uuid },
                select: {
                    id: true,
                    api_key: true,
                    domain: true,
                    host: true,
                    port: true,
                }
            });

            if (!node) {
                return next(this.httpError.notFound("Node not found"));
            }

            const servers = await api(
                node.domain ? node.domain : `${node.host}:${node.port}`,
                node.api_key || undefined
            ).get(`/servers/node/${node.id}`);

            const data = {
                servers: servers.data.data.servers,
            }

            this.success(res, data, "listAllServersByNodeId Routes");
        } catch (error) {

        }
    }

    public async getServerById(req: Request, res: Response, next: NextFunction) {
        try {
            const { id } = req.user as { id: string };
            const { server_uuid } = req.params as { server_uuid: string };

            const nodes = await prisma.nodes.findMany({
                select: {
                    id: true,
                    uuid: true,
                    domain: true,
                    host: true,
                    port: true,
                    api_key: true,
                }
            });

            const server_permission = await prisma.serverPermission.findFirst({
                where: {
                    user_id: id,
                    server_id: server_uuid,
                },
            })

            if (server_permission?.can_view === false) {
                return next(this.httpError.forbidden("You don't have permission to view this server"));
            }

            const nodesWithApiKey = nodes.filter(node => node.api_key);

            const server_promises = nodesWithApiKey.map(async (node) => {
                try {
                    const response = await api(
                        node.domain ? node.domain : `${node.host}:${node.port}`,
                        node.api_key || undefined
                    ).get(`/servers/${server_uuid}`);

                    return {
                        server: response.data.data.server,
                        node: {
                            id: node.id,
                            uuid: node.uuid,
                            domain: node.domain,
                        }
                    };
                } catch (error) {
                    // Server not found on this node, return null
                    return null;
                }
            });

            const response = await Promise.all(server_promises);

            const _server = response
                .filter((res): res is NonNullable<typeof res> => res !== null && res.server !== undefined)
                .map(res => ({ ...res.server, node: res.node }));

            if (_server.length === 0) {
                return next(this.httpError.notFound("Server not found"));
            }

            const data = {
                server: _server[0]
            }

            this.success(res, data, "Server retrieved successfully");
        } catch (error) {
            console.log(error)
            const statusCode = error?.response?.status || 500;
            const errorMessage = error?.response?.data?.message || "Unknown error";

            if (statusCode === 401) {
                return next(this.httpError.unauthorized(errorMessage));
            } else if (statusCode === 404) {
                return next(this.httpError.notFound(errorMessage));
            }

            next(this.httpError.internalServerError(errorMessage));
        }
    }

    public async startServer(req: Request, res: Response, next: NextFunction) {
        try {
            const { id } = req.user as { id: string };
            const { server_uuid, node_uuid } = req.params as { server_uuid: string, node_uuid: string };

            const nodes = await prisma.nodes.findMany({
                select: {
                    id: true,
                    uuid: true,
                    domain: true,
                    host: true,
                    port: true,
                    api_key: true,
                }
            });


            const nodesWithApiKey = nodes.filter(node => node.api_key);

            const server_promises = nodesWithApiKey.map(async (node) => {
                try {
                    const response = await api(
                        node.domain ? node.domain : `${node.host}:${node.port}`,
                        node.api_key || undefined
                    ).get(`/servers/${server_uuid}`);

                    return {
                        server: response.data.data.server,
                        node: {
                            id: node.id,
                            uuid: node.uuid,
                            domain: node.domain,
                        }
                    };
                } catch (error) {
                    return null;
                }
            });

            const response = await Promise.all(server_promises);

            const _server = response
                .filter((res): res is NonNullable<typeof res> => res !== null && res.server !== undefined)
                .map(res => ({ ...res.server, node: res.node }));

            if (_server.length === 0) {
                return next(this.httpError.notFound("Server not found"));
            }

            const server_permission = await prisma.serverPermission.findFirst({
                where: {
                    user_id: id,
                    server_id: _server[0].id,
                },
            })

            const node = await prisma.nodes.findUnique({
                where: { uuid: node_uuid },
                select: {
                    domain: true,
                    host: true,
                    port: true,
                    api_key: true,
                }
            })

            if (!node) {
                return next(this.httpError.notFound("Node not found"));
            }

            if (!node.api_key) {
                return next(this.httpError.badRequest("Node API key not configured. Please register the node's machine ID"));
            }

            if (server_permission?.can_view === false) {
                return next(this.httpError.forbidden("You don't have permission to view this server"));
            }

            if (server_permission?.can_start === false) {
                return next(this.httpError.forbidden("You don't have permission to start this server"));
            }

            const start = await api(
                node.domain ? node.domain : `${node.host}:${node.port}`,
                node.api_key || undefined
            ).patch(`/servers/start/${server_uuid}`);

            await prisma.activityLogs.create({
                data: {
                    action: "start_server",
                    server_id: _server[0].id,
                    ip: req.ip as string,
                    user: {
                        connect: { id: id }
                    }
                }
            })

            const data = {
                server: start.data.data,
            }

            this.success(res, data, "Server started successfully");
        } catch (error) {
            const statusCode = error?.response?.status || 500;
            const errorMessage = error.response.data.message || "Unknown error";

            if (statusCode === 401) {
                return next(this.httpError.unauthorized(errorMessage));
            } else if (statusCode === 404) {
                return next(this.httpError.notFound(errorMessage));
            }

            next(this.httpError.internalServerError(errorMessage));
        }
    }

    public async stopServer(req: Request, res: Response, next: NextFunction) {
        try {
            const { id } = req.user as { id: string };
            const { server_uuid, node_uuid } = req.params as { server_uuid: string, node_uuid: string };

            const nodes = await prisma.nodes.findMany({
                select: {
                    id: true,
                    uuid: true,
                    domain: true,
                    host: true,
                    port: true,
                    api_key: true,
                }
            });

            const nodesWithApiKey = nodes.filter(node => node.api_key);

            const server_promises = nodesWithApiKey.map(async (node) => {
                try {
                    const response = await api(
                        node.domain ? node.domain : `${node.host}:${node.port}`,
                        node.api_key || undefined
                    ).get(`/servers/${server_uuid}`);

                    return {
                        server: response.data.data.server,
                        node: {
                            id: node.id,
                            uuid: node.uuid,
                            domain: node.domain,
                        }
                    };
                } catch (error) {
                    return null;
                }
            });

            const response = await Promise.all(server_promises);

            const _server = response
                .filter((res): res is NonNullable<typeof res> => res !== null && res.server !== undefined)
                .map(res => ({ ...res.server, node: res.node }));

            if (_server.length === 0) {
                return next(this.httpError.notFound("Server not found"));
            }

            const server_permission = await prisma.serverPermission.findFirst({
                where: {
                    user_id: id,
                    server_id: _server[0].id,
                },
            })

            const node = await prisma.nodes.findUnique({
                where: { uuid: node_uuid },
                select: {
                    domain: true,
                    host: true,
                    port: true,
                    api_key: true,
                }
            })

            if (!node) {
                return next(this.httpError.notFound("Node not found"));
            }

            if (!node.api_key) {
                return next(this.httpError.badRequest("Node API key not configured. Please register the node's machine ID"));
            }

            if (server_permission?.can_view === false) {
                return next(this.httpError.forbidden("You don't have permission to view this server"));
            }

            if (server_permission?.can_stop === false) {
                return next(this.httpError.forbidden("You don't have permission to stop this server"));
            }

            const stop = await api(
                node.domain ? node.domain : `${node.host}:${node.port}`,
                node.api_key || undefined
            ).patch(`/servers/stop/${server_uuid}`);

            await prisma.activityLogs.create({
                data: {
                    action: "stop_server",
                    server_id: _server[0].id,
                    ip: req.ip as string,
                    user: {
                        connect: { id: id }
                    }
                }
            })

            const data = {
                server: stop.data.data,
            }

            this.success(res, data, "Server stopped successfully");
        } catch (error) {
            console.log(error)
            const statusCode = error?.response?.status || 500;
            const errorMessage = error.response.data.message || "Unknown error";

            if (statusCode === 401) {
                return next(this.httpError.unauthorized(errorMessage));
            } else if (statusCode === 404) {
                return next(this.httpError.notFound(errorMessage));
            }

            next(this.httpError.internalServerError(errorMessage));
        }
    }

    public async restartServer(req: Request, res: Response, next: NextFunction) {
        try {
            const { id } = req.user as { id: string };
            const { server_uuid, node_uuid } = req.params as { server_uuid: string, node_uuid: string };

            const nodes = await prisma.nodes.findMany({
                select: {
                    id: true,
                    uuid: true,
                    domain: true,
                    host: true,
                    port: true,
                    api_key: true,
                }
            });

            const nodesWithApiKey = nodes.filter(node => node.api_key);

            const server_promises = nodesWithApiKey.map(async (node) => {
                try {
                    const response = await api(
                        node.domain ? node.domain : `${node.host}:${node.port}`,
                        node.api_key || undefined
                    ).get(`/servers/${server_uuid}`);

                    return {
                        server: response.data.data.server,
                        node: {
                            id: node.id,
                            uuid: node.uuid,
                            domain: node.domain,
                        }
                    };
                } catch (error) {
                    return null;
                }
            });

            const response = await Promise.all(server_promises);

            const _server = response
                .filter((res): res is NonNullable<typeof res> => res !== null && res.server !== undefined)
                .map(res => ({ ...res.server, node: res.node }));

            if (_server.length === 0) {
                return next(this.httpError.notFound("Server not found"));
            }

            const server_permission = await prisma.serverPermission.findFirst({
                where: {
                    user_id: id,
                    server_id: _server[0].id,
                },
            })

            const node = await prisma.nodes.findUnique({
                where: { uuid: node_uuid },
                select: {
                    domain: true,
                    host: true,
                    port: true,
                    api_key: true,
                }
            })

            if (!node) {
                return next(this.httpError.notFound("Node not found"));
            }

            if (!node.api_key) {
                return next(this.httpError.badRequest("Node API key not configured. Please register the node's machine ID"));
            }

            if (server_permission?.can_view === false) {
                return next(this.httpError.forbidden("You don't have permission to view this server"));
            }

            if (server_permission?.can_restart === false) {
                return next(this.httpError.forbidden("You don't have permission to restart this server"));
            }

            const restart = await api(
                node.domain ? node.domain : `${node.host}:${node.port}`,
                node.api_key || undefined
            ).patch(`/servers/restart/${server_uuid}`);

            await prisma.activityLogs.create({
                data: {
                    action: "restart_server",
                    server_id: _server[0].id,
                    ip: req.ip as string,
                    user: {
                        connect: { id: id }
                    }
                }
            })

            const data = {
                server: restart.data.data,
            }

            this.success(res, data, "Server restarted successfully");
        } catch (error) {
            const statusCode = error?.response?.status || 500;
            const errorMessage = error.response.data.message || "Unknown error";

            if (statusCode === 401) {
                return next(this.httpError.unauthorized(errorMessage));
            } else if (statusCode === 404) {
                return next(this.httpError.notFound(errorMessage));
            }

            next(this.httpError.internalServerError(errorMessage));
        }
    }

    public async createServer(req: Request, res: Response, next: NextFunction) {
        try {
            const { id } = req.user as { id: string };
            const { node_uuid, allocation_uuid, user_uuid, password, name, release, archi, distro, memory, cpu, disk } = req.body;

            if (!node_uuid || !allocation_uuid || !user_uuid || !password || !name || !release || !archi || !distro || !memory || !cpu || !disk) {
                return next(this.httpError.badRequest("Missing required fields"));
            }

            const node = await prisma.nodes.findUnique({
                where: { uuid: node_uuid },
                select: {
                    id: true,
                    domain: true,
                    host: true,
                    port: true,
                    api_key: true,
                    memory: true,
                    disk: true,
                    used_memory: true,
                    used_disk: true
                }
            });

            if (!node) {
                return next(this.httpError.notFound("Node not found"));
            }

            if (!node.api_key) {
                return next(this.httpError.badRequest("Node API key not configured. Please register the node's machine ID"));
            }

            if (node.used_memory + memory > node.memory) {
                return next(this.httpError.badRequest("Not enough memory available on the node"));
            }

            if (node.used_disk + disk > node.disk) {
                return next(this.httpError.badRequest("Not enough disk space available on the node"));
            }

            const user = await prisma.users.findUnique({
                where: { uuid: user_uuid },
                select: {
                    id: true,
                }
            });

            if (!user) {
                return next(this.httpError.notFound("User not found"));
            }

            const allocation = await prisma.allocations.findUnique({
                where: { uuid: allocation_uuid },
            });

            if (!allocation) {
                return next(this.httpError.notFound("Allocation not found"));
            }

            const provision = await api(
                node.domain ? node.domain : `${node.host}:${node.port}`,
                node.api_key || undefined
            ).post("/servers/provision", {
                name: name,
                release: release,
                archi: archi,
                distro: distro,
                password: password,
                node_id: node.id,
                user_id: user.id,
                memory: memory,
                cpu: cpu,
                disk: disk,
                allocation_ip: allocation.ip,
                allocation_id: allocation.id,
            });

            const server_id: string = provision.data.data.id;
            const server_name: string = provision.data.data.name;
            const server_memory: string = provision.data.data.memory;
            const server_cpu: number = provision.data.data.cpu;
            const server_disk = provision.data.data.disk;
            const server_status = provision.data.data.status || 'INSTALLING';

            await prisma.$transaction(async (tx) => {
                // Create server permission for admin (the creator)
                await tx.serverPermission.create({
                    data: {
                        server_id: server_id,
                        user_id: id,
                        can_view: true,
                        can_start: true,
                        can_stop: true,
                        can_restart: true,
                        can_backup: true
                    }
                })

                // Create server permission for the owner (if different from admin)
                if (user.id !== id) {
                    await tx.serverPermission.create({
                        data: {
                            server_id: server_id,
                            user_id: user.id,
                            can_view: true,
                            can_start: true,
                            can_stop: true,
                            can_restart: true,
                            can_backup: true
                        }
                    })
                }

                await tx.nodes.update({
                    where: { id: node.id },
                    data: {
                        used_memory: { increment: parseInt(server_memory) },
                        used_disk: { increment: parseInt(server_disk) },
                    }
                })

                await tx.allocations.update({
                    where: { id: allocation.id },
                    data: {
                        node: { connect: { id: node.id } },
                        server_id: server_id,
                        server_name: server_name,
                    }
                })
            })

            const data = {
                server_id: server_id,
                server_name: server_name,
                memory: server_memory,
                cpu: server_cpu,
                disk: server_disk,
                allocation: allocation.ip,
                status: server_status,
            }

            this.created(res, data, "Server creation started - installation in progress");
        } catch (error: any) {
            console.log("Error creating server:", error?.response?.data || error.message);
            const statusCode = error?.response?.status || 500;
            const errorMessage = error.response.data.message || "Unknown error";

            if (statusCode === 401) {
                return next(this.httpError.unauthorized(errorMessage));
            } else if (statusCode === 404) {
                return next(this.httpError.notFound(errorMessage));
            }

            next(this.httpError.internalServerError(errorMessage));
        }
    }

    public async updateServer(req: Request, res: Response, next: NextFunction) {
        try {
            const { id } = req.user as { id: string };
            const { node_uuid, server_uuid } = req.params as { node_uuid: string, server_uuid: string };
            const { name, memory, cpu } = req.body as { name?: string, memory?: number, cpu?: number };

            const node = await prisma.nodes.findUnique({
                where: { uuid: node_uuid },
                select: {
                    id: true,
                    api_key: true,
                    domain: true,
                    host: true,
                    memory: true,
                    disk: true,
                    used_memory: true,
                    port: true,
                }
            });

            if (!node) {
                return next(this.httpError.notFound("Node not found"));
            }

            if (!node.api_key) {
                return next(this.httpError.badRequest("Node API key not configured. Please register the node's machine ID"));
            }

            let old_memory = 0;
            let server_id = ""

            if (memory) {
                const current_server = await api(
                    node.domain ? node.domain : `${node.host}:${node.port}`,
                    node.api_key || undefined
                ).get(`/servers/${server_uuid}`);

                old_memory = parseInt(current_server.data.data.server.memory);
                server_id = current_server.data.data.server.id;

                const memory_delta = memory - old_memory;
                const new_used_memory = node.used_memory + memory_delta;

                if (new_used_memory > node.memory) {
                    return next(this.httpError.badRequest("Not enough memory available on the node"));
                }
            }

            const updated_server = await api(
                node.domain ? node.domain : `${node.host}:${node.port}`,
                node.api_key || undefined
            ).patch(`/servers/update/${server_uuid}`, {
                name: name,
                memory: memory,
                cpu: cpu,
            });

            if (memory) {
                const memory_delta = memory - old_memory;

                await prisma.nodes.update({
                    where: { id: node.id },
                    data: {
                        used_memory: { increment: memory_delta }
                    }
                });
            }

            await prisma.activityLogs.create({
                data: {
                    action: "update_server",
                    server_id: server_id,
                    ip: req.ip as string,
                    user: {
                        connect: { id: id }
                    }
                }
            })

            const data = {
                server: updated_server.data.data,
            }

            this.success(res, data, "Server updated and restarted successfully");
        } catch (error) {
            console.log("Error update server:", error.response.data);
            const statusCode = error?.response?.status || 500;
            const errorMessage = error.response.data.message || "Unknown error";

            if (statusCode === 401) {
                return next(this.httpError.unauthorized(errorMessage));
            } else if (statusCode === 404) {
                return next(this.httpError.notFound(errorMessage));
            }

            next(this.httpError.internalServerError(errorMessage));
        }
    }

    public async deleteServer(req: Request, res: Response, next: NextFunction) {
        try {
            const { node_uuid, server_uuid } = req.params as { node_uuid: string, server_uuid: string };

            const node = await prisma.nodes.findUnique({
                where: { uuid: node_uuid },
                select: {
                    id: true,
                    api_key: true,
                    domain: true,
                    host: true,
                    port: true,
                }
            });

            if (!node) {
                return next(this.httpError.notFound("Node not found"));
            }

            const deleted_server = await api(
                node.domain ? node.domain : `${node.host}:${node.port}`,
                node.api_key || undefined
            ).delete(`/servers/delete/${server_uuid}`);

            const server_id = deleted_server.data.data.id;
            const memory = deleted_server.data.data.memory;
            const disk = deleted_server.data.data.disk;

            await prisma.$transaction(async (tx) => {
                await tx.nodes.update({
                    where: { id: node.id },
                    data: {
                        used_memory: { decrement: parseInt(memory) },
                        used_disk: { decrement: parseInt(disk) },
                    }
                })

                await prisma.allocations.updateMany({
                    where: { server_id: server_id },
                    data: {
                        server_id: null,
                        server_name: null,
                    }
                })

                await tx.serverPermission.deleteMany({
                    where: { server_id: server_id }
                })
            })

            const data = {
                server: deleted_server.data.data,
            }

            this.success(res, data, "Server deleted successfully");
        } catch (error: any) {
            console.log("Error deleting server:", error);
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

    public async listAllServerPermissionsByServerId(req: Request, res: Response, next: NextFunction) {
        try {
            const { server_uuid } = req.params as { server_uuid: string };

            const nodes = await prisma.nodes.findMany({
                select: {
                    id: true,
                    uuid: true,
                    domain: true,
                    host: true,
                    port: true,
                    api_key: true,
                }
            });

            const nodesWithApiKey = nodes.filter(node => node.api_key);

            const server_promises = nodesWithApiKey.map(async (node) => {
                try {
                    const response = await api(
                        node.domain ? node.domain : `${node.host}:${node.port}`,
                        node.api_key || undefined
                    ).get(`/servers/${server_uuid}`);

                    return {
                        server: response.data.data.server,
                        node: {
                            id: node.id,
                            uuid: node.uuid,
                            domain: node.domain,
                        }
                    };
                } catch (error) {
                    // Server not found on this node
                    return null;
                }
            });

            const response = await Promise.all(server_promises);

            const _server = response
                .filter((res): res is NonNullable<typeof res> => res !== null && res.server !== undefined)
                .map(res => ({ ...res.server, node: res.node }));

            if (_server.length === 0) {
                return next(this.httpError.notFound("Server not found"));
            }

            const server_permissions = await prisma.serverPermission.findMany({
                where: { server_id: _server[0]?.id },
                select: {
                    user_id: true,
                    can_view: true,
                    can_start: true,
                    can_stop: true,
                    can_restart: true,
                    can_backup: true,
                }
            })

            const data = {
                server_permissions: server_permissions,
            }

            this.success(res, data, "Server permissions retrieved successfully");
        } catch (error: any) {
            const statusCode = error?.response?.status || 500;
            const errorMessage = error.response.data.message || "Unknown error";

            if (statusCode === 401) {
                return next(this.httpError.unauthorized(errorMessage));
            } else if (statusCode === 404) {
                return next(this.httpError.notFound(errorMessage));
            }

            next(this.httpError.internalServerError(errorMessage));
        }
    }

    public async createServerPermission(req: Request, res: Response, next: NextFunction) {
        try {
            const { server_uuid } = req.params as { server_uuid: string };

            const { user_uuid, can_view, can_start, can_stop, can_restart, can_backup } = req.body as
                { user_uuid: string, can_view: boolean, can_start: boolean, can_stop: boolean, can_restart: boolean, can_backup: boolean };

            const user = await prisma.users.findUnique({
                where: { uuid: user_uuid },
                select: { id: true }
            })

            if (!user) {
                return next(this.httpError.notFound("User not found"));
            }

            const nodes = await prisma.nodes.findMany({
                select: {
                    id: true,
                    uuid: true,
                    domain: true,
                    host: true,
                    port: true,
                    api_key: true,
                }
            });

            const nodesWithApiKey = nodes.filter(node => node.api_key);

            const server_promises = nodesWithApiKey.map(async (node) => {
                try {
                    const response = await api(
                        node.domain ? node.domain : `${node.host}:${node.port}`,
                        node.api_key || undefined
                    ).get(`/servers/${server_uuid}`);

                    return {
                        server: response.data.data.server,
                        node: {
                            id: node.id,
                            uuid: node.uuid,
                            domain: node.domain,
                        }
                    };
                } catch (error) {
                    // Server not found on this node
                    return null;
                }
            });

            const response = await Promise.all(server_promises);

            const _server = response
                .filter((res): res is NonNullable<typeof res> => res !== null && res.server !== undefined)
                .map(res => ({ ...res.server, node: res.node }));

            if (_server.length === 0) {
                return next(this.httpError.notFound("Server not found"));
            }

            const server_permission = await prisma.serverPermission.create({
                data: {
                    server_id: _server[0]?.id,
                    user_id: user.id,
                    can_view: can_view,
                    can_start: can_start,
                    can_stop: can_stop,
                    can_restart: can_restart,
                    can_backup: can_backup,
                }
            })

            const data = {
                server_permission: server_permission,
                message: "Server permission created successfully"
            }

            this.created(res, data, "Server permission created successfully");
        } catch (error: any) {
            const statusCode = error?.response?.status || 500;
            const errorMessage = error.response.data.message || "Unknown error";

            if (statusCode === 401) {
                return next(this.httpError.unauthorized(errorMessage));
            } else if (statusCode === 404) {
                return next(this.httpError.notFound(errorMessage));
            }

            next(this.httpError.internalServerError(errorMessage));
        }
    }

    public async listServerLogs(req: Request, res: Response, next: NextFunction) {
        try {
            const { server_uuid } = req.params as { server_uuid: string };

            const nodes = await prisma.nodes.findMany({
                select: {
                    id: true,
                    uuid: true,
                    domain: true,
                    host: true,
                    port: true,
                    api_key: true,
                }
            });

            const nodesWithApiKey = nodes.filter(node => node.api_key);

            const server_promises = nodesWithApiKey.map(async (node) => {
                try {
                    const response = await api(
                        node.domain ? node.domain : `${node.host}:${node.port}`,
                        node.api_key || undefined
                    ).get(`/servers/${server_uuid}`);

                    return {
                        server: response.data.data.server,
                        node: {
                            id: node.id,
                            uuid: node.uuid,
                            domain: node.domain,
                        }
                    };
                } catch (error) {
                    // Server not found on this node
                    return null;
                }
            });

            const response = await Promise.all(server_promises);

            const _server = response
                .filter((res): res is NonNullable<typeof res> => res !== null && res.server !== undefined)
                .map(res => ({ ...res.server, node: res.node }));

            if (_server.length === 0) {
                return next(this.httpError.notFound("Server not found"));
            }

            const logs = await prisma.activityLogs.findMany({
                where: { server_id: _server[0].id },
                include: {
                    user: {
                        select: {
                            user_name: true,
                        }
                    }
                },
                orderBy: { created_at: "desc" },
                take: 100,
            });

            const data = {
                logs: logs,
            }

            this.success(res, data, "listServerLogs Routes");
        } catch (error) {
            const statusCode = error?.response?.status || 500;
            const errorMessage = error.response.data.message || "Unknown error";

            if (statusCode === 401) {
                return next(this.httpError.unauthorized(errorMessage));
            } else if (statusCode === 404) {
                return next(this.httpError.notFound(errorMessage));
            }

            next(this.httpError.internalServerError(errorMessage));
        }
    }
}

export default ServerController;