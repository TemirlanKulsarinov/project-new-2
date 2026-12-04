import { spawn, spawnSync } from "node:child_process";

function supabase(args, showProgress = false) {
  const result = spawnSync("supabase", args, {
    encoding: "utf8",
    stdio: showProgress ? ["ignore", "ignore", "inherit"] : "pipe",
  });
  if (result.error?.code === "ENOENT") {
    throw new Error("Установите Supabase CLI и запустите Docker перед npm run dev:local.");
  }
  if (result.status !== 0) {
    if (result.stderr) process.stderr.write(result.stderr);
    throw new Error(`Команда supabase ${args[0]} завершилась ошибкой.`);
  }
  return result.stdout;
}

try {
  // CLI applies the migrations when it initializes the local database.
  supabase(["start"], true);
  const settings = Object.fromEntries(
    [...supabase(["status", "-o", "env"]).matchAll(/^(\w+)="?([^"\r\n]+)"?$/gm)]
      .map(([, key, value]) => [key, value])
  );
  const publicKey = settings.PUBLISHABLE_KEY || settings.ANON_KEY;
  const apiUrl = settings.API_URL || settings.SUPABASE_URL;
  if (!apiUrl || !publicKey) {
    throw new Error("Supabase CLI не вернул URL API или публичный ключ.");
  }

  const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", ...process.argv.slice(2)], {
    stdio: "inherit",
    env: {
      ...process.env,
      NEXT_PUBLIC_SUPABASE_URL: apiUrl,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: publicKey,
    },
  });
  app.on("exit", (code) => { process.exitCode = code ?? 0; });
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => app.kill(signal));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
