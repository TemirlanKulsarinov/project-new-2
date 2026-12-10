export async function messenger<T>(query = "", body?: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/messenger${query}`, {
    signal, cache: "no-store",
    ...(body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? "Не удалось связаться с сервером.");
  return response.json();
}
