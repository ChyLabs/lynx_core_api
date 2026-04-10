import Api from "@/lib/api";
import prisma from "@/db/prisma";
import { HttpError } from "@/lib/error";
import { encryptNodeKey } from "@/lib/nodeApiKey";
import { Allocations, Nodes } from "@prisma/client";
import { Request, Response, NextFunction } from "express";
import appConfig from "@/config";

class NodeController extends Api {
    private httpError = new HttpError()

    private generateAgentConfig(node: Nodes, encryptedApiKey: string): string {


        return `# Lynx Agent API Configuration
# Generated for node: ${node.name}

server:
  port: "8080"
  env: "production" 
  api_base_route: "/api/v1"

backend:
  # Core API URL - automatically configured from node settings
  api_url: "${appConfig.API_BASE_URL}/${appConfig.BASEROUTE}/${appConfig.VERSION}"

database:
  # Production path (change to ./data/agent.db for development)
  path: "/var/lynx/data/agent.db"
  redis: 
    addr: "${appConfig.REDIS_HOST}:${appConfig.REDIS_PORT}"
    username: "${appConfig.REDIS_USER}"
    password: "${appConfig.REDIS_PASSWORD}"

security:
  api_key_secret: "${appConfig.API_KEY_SECRET}"

cors:
  allowed_origins: "${appConfig.API_BASE_URL}"

lxc:
  bridge: "lxcbr0"
`;
    }

    public async listAllNodes(req: Request, res: Response, next: NextFunction) {
        try {
            const nodes = await prisma.nodes.findMany({
                select: {
                    id: true,
                    uuid: true,
                    name: true,
                    description: true,
                    location: true,
                    location_code: true,
                    host: true,
                    port: true,
                    memory: true,
                    domain: true,
                    api_key: true,
                    config: true,
                    disk: true,
                    cpu: true,
                    created_at: true,
                    updated_at: true,
                }
            });

            const data = {
                nodes: nodes
            }

            this.success(res, data, "listAllNodes Routes");
        } catch (error) {
            next(this.httpError.internalServerError(error instanceof Error ? error.message : "Unknown error"));
        }
    }

    public async getNodeById(req: Request, res: Response, next: NextFunction) {
        try {
            const { uuid } = req.params as { uuid: string };

            const node = await prisma.nodes.findUnique({
                where: { uuid: uuid },
                select: {
                    id: true,
                    uuid: true,
                    name: true,
                    description: true,
                    location: true,
                    location_code: true,
                    host: true,
                    port: true,
                    domain: true,
                    api_key: true,
                    config: true,
                    memory: true,
                    disk: true,
                    cpu: true,
                    created_at: true,
                    updated_at: true,
                }
            })

            if (!node) {
                return next(this.httpError.notFound("Node not found"));
            }

            const data = {
                node: node
            }

            this.success(res, data, "getNodeById Routes");
        } catch (error) {
            next(this.httpError.internalServerError(error instanceof Error ? error.message : "Unknown error"));
        }
    }

    public async getNodesByLocation(req: Request, res: Response, next: NextFunction) {
        try {
            const { location_code } = req.params as { location_code: string };

            const nodes = await prisma.nodes.findMany({
                where: { location_code: location_code },
                select: {
                    id: true,
                    uuid: true,
                    name: true,
                    description: true,
                    location: true,
                    location_code: true,
                    host: true,
                    port: true,
                    domain: true,
                    config: true,
                    memory: true,
                    disk: true,
                    cpu: true,
                    created_at: true,
                    updated_at: true,
                }
            });

            if (nodes.length === 0) {
                return next(this.httpError.notFound("No nodes found for the specified location"));
            }

            const data = {
                nodes: nodes,
                origin: location_code
            }

            this.success(res, data, "getNodesByLocation Routes");
        } catch (error) {
            next(this.httpError.internalServerError(error instanceof Error ? error.message : "Unknown error"));
        }
    }

    public async createNode(req: Request, res: Response, next: NextFunction) {
        try {
            const { nodes, allocations } = req.body as {
                nodes: Nodes;
                allocations: Allocations[];
            };

            const new_node = await prisma.$transaction(async (tx) => {

                const node = await tx.nodes.create({
                    data: {
                        name: nodes.name,
                        description: nodes.description,
                        location: nodes.location,
                        location_code: nodes.location_code,
                        host: nodes.host,
                        port: nodes.port,
                        domain: nodes.domain,
                        memory: nodes.memory,
                        disk: nodes.disk,
                        cpu: nodes.cpu,
                    },
                });

                const allocs = await Promise.all(allocations.map((allocation) => {
                    return tx.allocations.create({
                        data: {
                            node: {
                                connect: {
                                    id: node.id
                                }
                            },
                            ip: allocation.ip,
                        }
                    })
                }))

                return {
                    node: node,
                    allocations: allocs
                }
            });

            const data = {
                node: new_node.node,
                allocations: new_node.allocations,
                message: "Node created successfully",
                next_steps: {
                    step_1: "Install lynx_agent binary on the node machine",
                    step_2: "Get machine ID: cat /etc/machine-id",
                    step_3: `Register machine ID: POST /api/v1/nodes/${new_node.node.uuid}/api-token with body: { "machine_id": "..." }`,
                    step_4: "The registration response will include the complete config.yml file for the agent"
                }
            }

            this.created(res, data, "createNode Routes");
        } catch (error) {
            next(this.httpError.internalServerError(error instanceof Error ? error.message : "Unknown error"));
        }
    }

    public async updateNode(req: Request, res: Response, next: NextFunction) {
        try {
            const { uuid } = req.params as { uuid: string };

            const { nodes } = req.body as {
                nodes: Nodes;
            };

            const node = await prisma.nodes.findUnique({
                where: { uuid: uuid }
            })

            if (!node) {
                return next(this.httpError.notFound("Node not found"));
            }

            const updated_node = await prisma.nodes.update({
                where: { id: node.id },
                data: {
                    name: nodes.name ? nodes.name : node.name,
                    description: nodes.description ? nodes.description : node.description,
                    location: nodes.location ? nodes.location : node.location,
                    location_code: nodes.location_code ? nodes.location_code : node.location_code,
                    domain: nodes.domain ? nodes.domain : node.domain,
                    host: nodes.host ? nodes.host : node.host,
                    port: nodes.port ? nodes.port : node.port,
                    memory: nodes.memory ? nodes.memory : node.memory,
                    disk: nodes.disk ? nodes.disk : node.disk,
                    cpu: nodes.cpu ? nodes.cpu : node.cpu,
                }
            })

            const data = {
                node: updated_node,
                message: "Node updated successfully"
            }

            this.success(res, data, "updateNode Routes");
        } catch (error) {
            next(this.httpError.internalServerError(error instanceof Error ? error.message : "Unknown error"));
        }
    }

    public async deleteNode(req: Request, res: Response, next: NextFunction) {
        try {
            const { uuid } = req.params as { uuid: string };

            const node = await prisma.nodes.findUnique({
                where: { uuid: uuid }
            });

            if (!node) {
                return next(this.httpError.notFound("Node not found"));
            }

            const allocations = await prisma.allocations.findMany({
                where: { node_id: node.id }
            });

            if (allocations.length > 0) {
                return next(this.httpError.conflict("Node has allocations. Please delete the allocations first before deleting the node"));
            }

            await prisma.nodes.delete({
                where: { id: node.id }
            });

            const data = {
                message: "Node deleted successfully"
            }

            this.success(res, data, "deleteNode Routes");
        } catch (error) {
            next(this.httpError.internalServerError(error instanceof Error ? error.message : "Unknown error"));
        }
    }

    public async createNodeApiToken(req: Request, res: Response, next: NextFunction) {
        try {
            const { uuid } = req.params as { uuid: string };
            const { machine_id } = req.body as { machine_id: string };

            if (!machine_id) {
                return next(this.httpError.badRequest("machine_id is required. Get it from /etc/machine-id on the node."));
            }

            const node = await prisma.nodes.findUnique({
                where: { uuid: uuid }
            });

            if (!node) {
                return next(this.httpError.notFound("Node not found"));
            }

            const encryptedApiKey = encryptNodeKey(machine_id);

            const agentConfig = this.generateAgentConfig(node, encryptedApiKey);

            const updatedNode = await prisma.nodes.update({
                where: { id: node.id },
                data: {
                    api_key: encryptedApiKey,
                    config: agentConfig
                }
            });

            const data = {
                node_id: updatedNode.id,
                node_name: updatedNode.name,
                machine_id: machine_id,
                encrypted_api_key: encryptedApiKey,
                agent_config: agentConfig,
                message: "Node API key registered successfully. Save 'agent_config' to /var/lynx/config.yml on the agent machine."
            }

            this.created(res, data, "createNodeApiToken Routes");
        } catch (error) {
            next(this.httpError.internalServerError(error instanceof Error ? error.message : "Unknown error"));
        }
    }
}

export default NodeController;