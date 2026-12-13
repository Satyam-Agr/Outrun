const TRACKER_API_BASE = "/tracker/api";

async function parseErrorMessage(res) {
  try {
    const body = await res.json();
    if (body && typeof body.error === "string") return body.error;
  } catch {
    // Ignore non-JSON error body
  }
  return `Request failed (${res.status})`;
}

export async function connectSession({ apiToken, label }) {
  const res = await fetch(`${TRACKER_API_BASE}/connect`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(label ? { label } : {}),
  });

  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }

  return res.json();
}

export async function pushLocation({ sessionToken, payload }) {
  const res = await fetch(`${TRACKER_API_BASE}/location`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const err = new Error(await parseErrorMessage(res));
    err.status = res.status;
    throw err;
  }

  return res.json();
}

export async function disconnectSession({ sessionToken, keepalive = false }) {
  try {
    await fetch(`${TRACKER_API_BASE}/disconnect`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${sessionToken}`,
      },
      keepalive,
    });
  } catch {
    // Best-effort disconnect; DO alarm handles fallback expiry
  }
}
