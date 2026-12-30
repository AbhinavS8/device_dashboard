// The parts of the API that the simulator uses

type DeviceSummary = { id: string; name: string };
export type Credentials = { username: string; password: string };

export async function connectToApi(apiUrl: string, email: string, password: string) {
  let cookie = "";

  async function request(method: string, path: string, body?: object) {
    return await fetch(`${apiUrl}/api/v1${path}`, {
      method,
      headers: { "content-type": "application/json", cookie },
      body: body ? JSON.stringify(body) : null,
    });
  }

  // Like request, but any answer other than 2xx is an error.
  async function call(method: string, path: string, body?: object): Promise<unknown> {
    const res = await request(method, path, body);
    if (!res.ok) throw new Error(`${method} ${path} failed: ${res.status} ${await res.text()}`);
    return await res.json();
  }

  let login = await request("POST", "/auth/login", { email, password });
  if (login.status === 401) {
    // First run: this user doesn't exist yet.
    await call("POST", "/auth/register", { email, password, displayName: "Demo user" });
    login = await request("POST", "/auth/login", { email, password });
  }
  if (!login.ok) throw new Error(`login failed: ${login.status} ${await login.text()}`);
  // Keep only "token=...", without the settings that follow it. Browsers do this for you.
  cookie = login.headers.getSetCookie()[0]?.split(";")[0] ?? "";

  return {
    // Creates the device, or gives it a new password if it's already there.
    getCredentials: async (deviceName: string): Promise<Credentials> => {
      const search = encodeURIComponent(deviceName);
      const list = (await call("GET", `/devices?limit=100&search=${search}`)) as {
        data: DeviceSummary[];
      };
      const existing = list.data.find((device) => device.name === deviceName);

      const res = existing
        ? await call("POST", `/devices/${existing.id}/credentials/rotate`)
        : await call("POST", "/devices", { name: deviceName });
      return (res as { credentials: Credentials }).credentials;
    },
  };
}
