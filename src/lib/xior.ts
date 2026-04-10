import xior from "xior";

const api = (AGENT_API_URL: string, nodeApiKey?: string) => {
    const headers: Record<string, string> = {
        "Content-Type": "application/json",
    };

    if (nodeApiKey) {
        headers["X-Node-Api-Key"] = nodeApiKey;
    }

    return xior.create({
        baseURL: `${AGENT_API_URL}/api/v1`,
        headers,
        withCredentials: false,
    })
}

export default api;