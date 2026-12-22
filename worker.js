export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const asset = await env.ASSETS.fetch(request);
    if (asset.status !== 404) return asset;

    if (url.pathname === "/portal" || url.pathname.startsWith("/portal/")) {
      const portal = new URL("/portal/index.html", url.origin);
      return env.ASSETS.fetch(new Request(portal, request));
    }

    return asset;
  },
};
