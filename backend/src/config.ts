import "dotenv/config";

export const config = {
  port: Number(process.env.PORT || 7071),
  corsOrigin: process.env.CORS_ORIGIN || "http://localhost:5173",
  sql: {
    server: process.env.AZURE_SQL_SERVER,
    database: process.env.AZURE_SQL_DATABASE,
    user: process.env.AZURE_SQL_USER,
    password: process.env.AZURE_SQL_PASSWORD
  },
  storage: {
    connectionString: process.env.AZURE_STORAGE_CONNECTION_STRING,
    account: process.env.AZURE_STORAGE_ACCOUNT,
    container: process.env.AZURE_STORAGE_CONTAINER || "evidencias"
  },
  entra: {
    tenantId: process.env.ENTRA_TENANT_ID,
    clientId: process.env.ENTRA_CLIENT_ID_API,
    jwksUri: process.env.ENTRA_JWKS_URI
  },
  agentTokenSecret: process.env.AGENT_TOKEN_SECRET
};
