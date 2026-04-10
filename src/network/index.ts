import auth from "./routes/auth.route";
import node from "./routes/node.route";
import { baseRouter } from "@/lib/baseRouter";
import server from "./routes/server.route";
import allocation from "./routes/allocation.route";
import user from "./routes/user.route";

class AppRouter extends baseRouter {
    protected initRoutes(): void {
        this.router.use("/node", node);
        this.router.use("/server", server);
        this.router.use("/allocation", allocation);
        this.router.use("/auth", auth);
        this.router.use("/user", user);
    }
}

export default AppRouter