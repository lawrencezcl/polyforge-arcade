/**
 * Response helpers. Every API answer is JSON with `nosniff` and a
 * restrictive CSP, and carries no CORS headers — the API is same-origin
 * only, so browsers block all cross-origin reads.
 */

/** Headers attached to every API response. */
export function securityHeaders(extra: Record<string, string> = {}): HeadersInit {
  return {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    ...extra,
  };
}

export function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: securityHeaders(headers) });
}

export function errorResponse(
  status: number,
  message: string,
  headers: Record<string, string> = {}
): Response {
  return jsonResponse({ error: message }, status, headers);
}

/** 204 for CORS-less preflight answers. */
export function optionsResponse(methods: string): Response {
  return new Response(null, {
    status: 204,
    headers: {
      Allow: methods,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    },
  });
}
