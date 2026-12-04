import { MongoClient, type Db } from "mongodb";
import { getConfig } from "./config";

// Conexión singleton a MongoDB.
//
// En desarrollo, Next.js recarga los módulos en cada cambio; en producción (Vercel), una misma
// instancia de función atiende muchas peticiones seguidas. En ambos casos, abrir un MongoClient por
// petición agotaría las conexiones (el plan gratuito de Atlas admite 500). Por eso la promesa de
// conexión se guarda en `globalThis`, que sobrevive a las recargas, y se reutiliza.

const globalForMongo = globalThis as typeof globalThis & {
  _mongoClientPromise?: Promise<MongoClient>;
};

function getClient(): Promise<MongoClient> {
  if (!globalForMongo._mongoClientPromise) {
    const { MONGODB_URI } = getConfig();
    globalForMongo._mongoClientPromise = new MongoClient(MONGODB_URI, {
      // Falla en 5 s si MongoDB no responde, en lugar de los 30 s por defecto.
      serverSelectionTimeoutMS: 5000,
    })
      .connect()
      .catch((error: unknown) => {
        // Si la conexión falla, se descarta la promesa para reintentar en la próxima petición.
        globalForMongo._mongoClientPromise = undefined;
        throw error;
      });
  }
  return globalForMongo._mongoClientPromise;
}

export async function getDb(): Promise<Db> {
  const client = await getClient();
  return client.db(getConfig().MONGODB_DB);
}

// Cierra la conexión (la usan los tests y los scripts al terminar; la app la mantiene abierta).
export async function closeMongoClient(): Promise<void> {
  const clientPromise = globalForMongo._mongoClientPromise;
  globalForMongo._mongoClientPromise = undefined;
  if (clientPromise) await (await clientPromise).close();
}
