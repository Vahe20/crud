import { Client } from 'pg';

export function createDatabaseReadinessCheck(connectionString: string) {
  const probeUrl = new URL(connectionString);
  // pg gives connection-string options precedence over client defaults.
  probeUrl.searchParams.delete('query_timeout');
  probeUrl.searchParams.delete('statement_timeout');
  let pending: Promise<boolean> | undefined;

  async function check() {
    let client: Client | undefined;
    try {
      client = new Client({
        connectionString: probeUrl.href,
        connectionTimeoutMillis: 1000,
        query_timeout: 1000,
        statement_timeout: 1000,
      });
      // A socket can fail between the query completing and the connection closing.
      client.on('error', () => {});
      await client.connect();
      await client.query('SELECT 1');
      return true;
    } catch {
      return false;
    } finally {
      await client?.end();
    }
  }

  return () => {
    pending ??= check().finally(() => {
      pending = undefined;
    });
    return pending;
  };
}
