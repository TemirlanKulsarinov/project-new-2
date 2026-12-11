import { Client } from "pg";

type ChatEvent = {account: number; peer?: number; group?: number};
type Listener = {signal: (event: ChatEvent)=>void; end: ()=>void};
const listeners = new Map<number, Set<Listener>>();
let connection: Client | undefined;
let opening: Promise<void> | undefined;

async function listen() {
  const client = new Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:5000,keepAlive:true});
  const disconnect = () => {
    if (connection !== client) return;
    connection = undefined;
    for (const subscribers of listeners.values()) for (const listener of [...subscribers]) listener.end();
  };
  client.on("error",disconnect);
  client.on("end",disconnect);
  client.on("notification",({payload}) => {
    if (!payload) return;
    try {
      const event: ChatEvent = JSON.parse(payload);
      for (const listener of listeners.get(event.account) ?? []) listener.signal(event);
    } catch {}
  });
  try {
    await client.connect();
    connection = client;
    await client.query("LISTEN secretspace_chat");
    if (connection !== client) throw new Error("Chat listener disconnected");
  } catch (error) {
    if (connection === client) connection = undefined;
    await client.end().catch(() => {});
    throw error;
  }
}

export async function subscribeChat(account: number, listener: Listener) {
  if (opening || !connection) {
    opening ??= listen().finally(() => { opening = undefined; });
    await opening;
  }
  const subscribers = listeners.get(account) ?? new Set<Listener>();
  listeners.set(account,subscribers);
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
    if (!subscribers.size) listeners.delete(account);
  };
}
