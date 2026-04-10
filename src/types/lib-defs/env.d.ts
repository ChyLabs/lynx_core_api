
declare global {
    namespace NodeJS {
        interface ProcessEnv {
            PORT: string;
            VERSION: string;
            BASEROUTE: string;

            DATABASE_URL: string;
            DATABASE_HOST: string;
            DATABASE_PORT: string;
            DATABASE_USER: string;
            DATABASE_PASSWORD: string;
            DATABASE_NAME: string;

            REDIS_URL: string;
            REDIS_HOST: string;
            REDIS_PORT: string;
            REDIS_USER: string;
            REDIS_PASSWORD: string;
            
            ENC_KEY_SECRET: string;
            CIPHER_KEY_SECRET: string;
            API_KEY_SECRET: string;
            API_KEY: string;
            NODE_ENV: string;

            API_BASE_URL: string;
            WHITELIST: string;
        }
    }
}

export { };